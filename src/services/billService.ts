import { and, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  bills,
  paymentRecords,
  subscriptions,
  userEntitlements,
} from '../db/schema.ts';
import { FREE_PLAN_LIMITS, type PlanId } from '../shared/constants.ts';
import { computeNextDueDate } from '../shared/dateAndFinance.ts';

export interface EffectiveEntitlement {
  plan: PlanId;
  isPremium: boolean;
  status: string;
  provider: string;
  isDemoMode: boolean;
  currentPeriodEnd: Date | null;
  limits: {
    maxActiveBills: number | null;
    maxActiveSubscriptions: number | null;
    allowCustomReminderDays: boolean;
    allowExportReports: boolean;
    allowAdvancedAnalytics: boolean;
  };
}

export async function getEffectiveEntitlement(uid: string): Promise<EffectiveEntitlement> {
  const [row] = await db
    .select()
    .from(userEntitlements)
    .where(eq(userEntitlements.userId, uid))
    .limit(1);

  const now = new Date();
  const isPeriodActive =
    !row?.currentPeriodEnd || row.currentPeriodEnd.getTime() > now.getTime();
  const isPremium =
    Boolean(row) &&
    (row.plan === 'premium_monthly' || row.plan === 'premium_yearly') &&
    row.status === 'active' &&
    isPeriodActive;

  if (isPremium && row) {
    return {
      plan: row.plan as PlanId,
      isPremium: true,
      status: row.status,
      provider: row.provider,
      isDemoMode: row.isDemoMode,
      currentPeriodEnd: row.currentPeriodEnd,
      limits: {
        maxActiveBills: null,
        maxActiveSubscriptions: null,
        allowCustomReminderDays: true,
        allowExportReports: true,
        allowAdvancedAnalytics: true,
      },
    };
  }

  return {
    plan: 'free',
    isPremium: false,
    status: row?.status ?? 'active',
    provider: row?.provider ?? 'none',
    isDemoMode: row?.isDemoMode ?? false,
    currentPeriodEnd: row?.currentPeriodEnd ?? null,
    limits: {
      maxActiveBills: FREE_PLAN_LIMITS.maxActiveBills,
      maxActiveSubscriptions: FREE_PLAN_LIMITS.maxActiveSubscriptions,
      allowCustomReminderDays: FREE_PLAN_LIMITS.allowCustomReminderDays,
      allowExportReports: FREE_PLAN_LIMITS.allowExportReports,
      allowAdvancedAnalytics: FREE_PLAN_LIMITS.allowAdvancedAnalytics,
    },
  };
}

export class ServiceError extends Error {
  statusCode: number;
  code: string;

  constructor(message: string, statusCode = 400, code = 'BAD_REQUEST') {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export async function createBillForUser(
  uid: string,
  data: {
    name: string;
    category: string;
    amountCents: number;
    currency: string;
    dueDate: string;
    recurrence: string;
    anchorDay: number;
    reminderDaysBefore: number;
    providerName: string | null;
    notes: string | null;
  },
  idempotencyKey?: string,
) {
  if (idempotencyKey) {
    const [existing] = await db
      .select()
      .from(bills)
      .where(and(eq(bills.userId, uid), eq(bills.idempotencyKey, idempotencyKey)))
      .limit(1);
    if (existing) {
      return { bill: existing, deduplicated: true };
    }
  }

  const entitlement = await getEffectiveEntitlement(uid);
  if (entitlement.limits.maxActiveBills !== null) {
    const activeBills = await db
      .select({ id: bills.id })
      .from(bills)
      .where(and(eq(bills.userId, uid), eq(bills.isDeleted, false), eq(bills.status, 'unpaid')));

    if (activeBills.length >= entitlement.limits.maxActiveBills) {
      throw new ServiceError(
        `Free plan allows up to ${entitlement.limits.maxActiveBills} active unpaid bills. Upgrade to Premium for unlimited bills.`,
        403,
        'PLAN_LIMIT_REACHED',
      );
    }
  }

  const [created] = await db
    .insert(bills)
    .values({
      userId: uid,
      name: data.name,
      category: data.category,
      amountCents: data.amountCents,
      currency: data.currency,
      dueDate: data.dueDate,
      recurrence: data.recurrence,
      anchorDay: data.anchorDay,
      status: 'unpaid',
      reminderDaysBefore: data.reminderDaysBefore,
      providerName: data.providerName,
      notes: data.notes,
      idempotencyKey: idempotencyKey ?? null,
    })
    .returning();

  return { bill: created, deduplicated: false };
}

export async function markBillPaidForUser(
  uid: string,
  billId: number,
  options: {
    amountCents?: number;
    paidAt?: Date;
    paymentMethod?: string | null;
    transactionRef?: string | null;
    notes?: string | null;
    idempotencyKey?: string | null;
  },
) {
  return db.transaction(async (tx) => {
    const [bill] = await tx
      .select()
      .from(bills)
      .where(and(eq(bills.id, billId), eq(bills.userId, uid), eq(bills.isDeleted, false)))
      .limit(1);

    if (!bill) {
      throw new ServiceError('Bill not found.', 404, 'NOT_FOUND');
    }

    const [existingPayment] = await tx
      .select()
      .from(paymentRecords)
      .where(and(eq(paymentRecords.userId, uid), eq(paymentRecords.billId, billId)))
      .limit(1);

    if (bill.status === 'paid' || existingPayment) {
      return {
        bill,
        paymentRecord: existingPayment ?? null,
        nextOccurrence: null,
        alreadyPaid: true,
      };
    }

    const [updatedBill] = await tx
      .update(bills)
      .set({
        status: 'paid',
        updatedAt: new Date(),
      })
      .where(and(eq(bills.id, billId), eq(bills.userId, uid)))
      .returning();

    const paidAmountCents =
      options.amountCents && options.amountCents > 0 ? options.amountCents : bill.amountCents;

    const [paymentRecord] = await tx
      .insert(paymentRecords)
      .values({
        userId: uid,
        billId: bill.id,
        billNameSnapshot: bill.name,
        categorySnapshot: bill.category,
        dueDateSnapshot: bill.dueDate,
        amountCents: paidAmountCents,
        currency: bill.currency,
        paidAt: options.paidAt ?? new Date(),
        paymentMethod: options.paymentMethod ?? null,
        transactionRef: options.transactionRef ?? null,
        notes: options.notes ?? null,
        idempotencyKey: options.idempotencyKey ?? null,
      })
      .onConflictDoNothing({
        target: [paymentRecords.userId, paymentRecords.billId],
      })
      .returning();

    let nextOccurrence = null;
    if (bill.recurrence !== 'one_time') {
      const nextDueDate = computeNextDueDate(bill.dueDate, bill.recurrence, bill.anchorDay);
      if (nextDueDate) {
        const [existingNext] = await tx
          .select()
          .from(bills)
          .where(
            and(
              eq(bills.userId, uid),
              eq(bills.parentBillId, bill.id),
              eq(bills.dueDate, nextDueDate),
              eq(bills.isDeleted, false),
            ),
          )
          .limit(1);

        if (!existingNext) {
          const [createdNext] = await tx
            .insert(bills)
            .values({
              userId: uid,
              name: bill.name,
              category: bill.category,
              amountCents: bill.amountCents,
              currency: bill.currency,
              dueDate: nextDueDate,
              recurrence: bill.recurrence,
              anchorDay: bill.anchorDay ?? Number(bill.dueDate.split('-')[2]),
              status: 'unpaid',
              reminderDaysBefore: bill.reminderDaysBefore,
              providerName: bill.providerName,
              notes: bill.notes,
              parentBillId: bill.id,
            })
            .returning();
          nextOccurrence = createdNext;
        } else {
          nextOccurrence = existingNext;
        }
      }
    }

    return {
      bill: updatedBill,
      paymentRecord: paymentRecord ?? null,
      nextOccurrence,
      alreadyPaid: false,
    };
  });
}

export async function createSubscriptionForUser(
  uid: string,
  data: {
    serviceName: string;
    category: string;
    amountCents: number;
    currency: string;
    billingCycle: string;
    nextRenewalDate: string;
    anchorDay: number;
    reminderDaysBefore: number;
    status: string;
    cancellationNotes: string | null;
    cancellationUrl: string | null;
    notes: string | null;
  },
) {
  const entitlement = await getEffectiveEntitlement(uid);
  if (entitlement.limits.maxActiveSubscriptions !== null) {
    const existing = await db
      .select({ id: subscriptions.id, status: subscriptions.status })
      .from(subscriptions)
      .where(eq(subscriptions.userId, uid));

    const activeCount = existing.filter((s) => s.status !== 'cancelled').length;
    if (activeCount >= entitlement.limits.maxActiveSubscriptions) {
      throw new ServiceError(
        `Free plan supports up to ${entitlement.limits.maxActiveSubscriptions} active subscriptions. Upgrade to Premium for unlimited subscription tracking.`,
        403,
        'PLAN_LIMIT_REACHED',
      );
    }
  }

  const [created] = await db
    .insert(subscriptions)
    .values({
      userId: uid,
      serviceName: data.serviceName,
      category: data.category,
      amountCents: data.amountCents,
      currency: data.currency,
      billingCycle: data.billingCycle,
      nextRenewalDate: data.nextRenewalDate,
      anchorDay: data.anchorDay,
      reminderDaysBefore: data.reminderDaysBefore,
      status: data.status,
      cancellationNotes: data.cancellationNotes,
      cancellationUrl: data.cancellationUrl,
      notes: data.notes,
    })
    .returning();

  return created;
}

export async function listUserSnapshot(uid: string) {
  const [userBills, userPayments, userSubs, entitlement] = await Promise.all([
    db
      .select()
      .from(bills)
      .where(and(eq(bills.userId, uid), eq(bills.isDeleted, false)))
      .orderBy(bills.dueDate),
    db
      .select()
      .from(paymentRecords)
      .where(eq(paymentRecords.userId, uid))
      .orderBy(desc(paymentRecords.paidAt)),
    db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.userId, uid))
      .orderBy(subscriptions.nextRenewalDate),
    getEffectiveEntitlement(uid),
  ]);

  return {
    bills: userBills,
    paymentRecords: userPayments,
    subscriptions: userSubs,
    entitlement,
  };
}
