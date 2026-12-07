import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { userEntitlements } from '../db/schema.ts';
import { PLANS, type PlanId } from '../shared/constants.ts';
import { ServiceError } from './billService.ts';

export function getPaymentProviderStatus() {
  const hasRazorpay = Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
  return {
    provider: hasRazorpay ? 'razorpay' : 'demo',
    configured: hasRazorpay,
    razorpayKeyId: hasRazorpay ? process.env.RAZORPAY_KEY_ID : null,
  };
}

export async function createRazorpayOrder(uid: string, planId: 'premium_monthly' | 'premium_yearly') {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) {
    throw new ServiceError('Payment gateway is not configured on this server.', 503, 'PAYMENT_NOT_CONFIGURED');
  }

  const plan = PLANS[planId];
  const amountPaise = plan.priceInr * 100;
  const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');

  const response = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: amountPaise,
      currency: 'INR',
      receipt: `bb_${uid.slice(0, 12)}_${Date.now()}`,
      notes: { uid, planId },
    }),
  });

  if (!response.ok) {
    throw new ServiceError('Unable to initialize payment order with Razorpay.', 502, 'GATEWAY_ERROR');
  }

  const order = (await response.json()) as { id: string; amount: number; currency: string };
  return {
    orderId: order.id,
    amount: order.amount,
    currency: order.currency,
    keyId,
    planId,
  };
}

export async function verifyAndActivateRazorpayPayment(
  uid: string,
  params: {
    planId: 'premium_monthly' | 'premium_yearly';
    razorpayOrderId: string;
    razorpayPaymentId: string;
    razorpaySignature: string;
  },
) {
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keySecret) {
    throw new ServiceError('Payment gateway secret is not configured.', 503, 'PAYMENT_NOT_CONFIGURED');
  }

  const expectedSignature = crypto
    .createHmac('sha256', keySecret)
    .update(`${params.razorpayOrderId}|${params.razorpayPaymentId}`)
    .digest('hex');

  const actualBuf = Buffer.from(params.razorpaySignature, 'utf8');
  const expectedBuf = Buffer.from(expectedSignature, 'utf8');
  if (actualBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(actualBuf, expectedBuf)) {
    throw new ServiceError('Payment signature verification failed.', 400, 'INVALID_SIGNATURE');
  }

  const now = new Date();
  const periodEnd = new Date(now);
  periodEnd.setDate(periodEnd.getDate() + (params.planId === 'premium_yearly' ? 365 : 30));

  const [updated] = await db
    .insert(userEntitlements)
    .values({
      userId: uid,
      plan: params.planId,
      status: 'active',
      provider: 'razorpay',
      providerPaymentId: params.razorpayPaymentId,
      providerSubscriptionId: params.razorpayOrderId,
      isDemoMode: false,
      currentPeriodStart: now,
      currentPeriodEnd: periodEnd,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: userEntitlements.userId,
      set: {
        plan: params.planId,
        status: 'active',
        provider: 'razorpay',
        providerPaymentId: params.razorpayPaymentId,
        providerSubscriptionId: params.razorpayOrderId,
        isDemoMode: false,
        currentPeriodStart: now,
        currentPeriodEnd: periodEnd,
        updatedAt: now,
      },
    })
    .returning();

  return updated;
}

export async function activateDemoPlan(uid: string, planId: PlanId) {
  const providerStatus = getPaymentProviderStatus();
  if (providerStatus.configured) {
    throw new ServiceError(
      'Demo activation is disabled when a live payment gateway is configured.',
      403,
      'DEMO_DISABLED',
    );
  }

  const now = new Date();
  const periodEnd =
    planId === 'free'
      ? null
      : new Date(now.getTime() + (planId === 'premium_yearly' ? 365 : 30) * 86400000);

  const [updated] = await db
    .insert(userEntitlements)
    .values({
      userId: uid,
      plan: planId,
      status: 'active',
      provider: planId === 'free' ? 'none' : 'demo_preview',
      isDemoMode: planId !== 'free',
      currentPeriodStart: planId === 'free' ? null : now,
      currentPeriodEnd: periodEnd,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: userEntitlements.userId,
      set: {
        plan: planId,
        status: 'active',
        provider: planId === 'free' ? 'none' : 'demo_preview',
        isDemoMode: planId !== 'free',
        currentPeriodStart: planId === 'free' ? null : now,
        currentPeriodEnd: periodEnd,
        updatedAt: now,
      },
    })
    .returning();

  return updated;
}

export async function downgradeToFreePlan(uid: string) {
  const [updated] = await db
    .update(userEntitlements)
    .set({
      plan: 'free',
      status: 'active',
      provider: 'none',
      isDemoMode: false,
      currentPeriodStart: null,
      currentPeriodEnd: null,
      updatedAt: new Date(),
    })
    .where(eq(userEntitlements.userId, uid))
    .returning();

  return updated;
}
