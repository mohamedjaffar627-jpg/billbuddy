import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express, { type Request, type Response } from 'express';
import { and, desc, eq } from 'drizzle-orm';
import { db } from './src/db/index.ts';
import {
  authCredentials,
  bills,
  notificationLogs,
  notificationPreferences,
  paymentRecords,
  profiles,
  subscriptions,
  userEntitlements,
} from './src/db/schema.ts';
import {
  hashPassword,
  hashResetToken,
  signSessionToken,
  verifyPassword,
} from './src/lib/authCrypto.ts';
import { adminAuth } from './src/lib/firebase-admin.ts';
import {
  ensureUserBaselineRecords,
  requireAuth,
  type AuthRequest,
} from './src/middleware/auth.ts';
import {
  createBillForUser,
  createSubscriptionForUser,
  getEffectiveEntitlement,
  listUserSnapshot,
  markBillPaidForUser,
  ServiceError,
} from './src/services/billService.ts';
import {
  isEmailDeliveryConfigured,
  syncNotificationsForUser,
} from './src/services/notifications.ts';
import {
  activateDemoPlan,
  createRazorpayOrder,
  downgradeToFreePlan,
  getPaymentProviderStatus,
  verifyAndActivateRazorpayPayment,
} from './src/services/payments.ts';
import { PLANS, SUPPORTED_CURRENCIES } from './src/shared/constants.ts';
import {
  computeNextDueDate,
  isValidTimezone,
  toMinorUnits,
  validateBillPayload,
  validateSubscriptionPayload,
} from './src/shared/dateAndFinance.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));

function parsePositiveId(raw: string): number | null {
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) return null;
  return n;
}

function handleError(res: Response, err: unknown, fallbackMessage: string) {
  if (err instanceof ServiceError) {
    return res.status(err.statusCode).json({ error: err.message, code: err.code });
  }
  console.error(fallbackMessage, err);
  return res.status(500).json({ error: fallbackMessage });
}

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, service: 'billbuddy' });
});

// ---------------------------------------------------------------------------
// Authentication routes (Email + Password)
// ---------------------------------------------------------------------------
app.post('/api/auth/register', async (req: Request, res: Response) => {
  try {
    const emailRaw = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const displayName =
      typeof req.body?.displayName === 'string' && req.body.displayName.trim()
        ? req.body.displayName.trim().slice(0, 60)
        : null;
    const currency =
      typeof req.body?.currency === 'string' &&
      SUPPORTED_CURRENCIES.some((c) => c.code === req.body.currency.toUpperCase())
        ? req.body.currency.toUpperCase()
        : 'INR';
    const timezone =
      typeof req.body?.timezone === 'string' && isValidTimezone(req.body.timezone)
        ? req.body.timezone
        : 'Asia/Kolkata';

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailRaw)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    }

    const [existingProfile] = await db
      .select({ uid: profiles.uid })
      .from(profiles)
      .where(eq(profiles.email, emailRaw))
      .limit(1);

    if (existingProfile) {
      return res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
    }

    const uid = `usr_${crypto.randomUUID()}`;
    const passwordHash = await hashPassword(password);

    await db.transaction(async (tx) => {
      await tx.insert(profiles).values({
        uid,
        email: emailRaw,
        displayName,
        currency,
        timezone,
        theme: 'light',
        onboardingCompleted: false,
      });
      await tx.insert(authCredentials).values({
        uid,
        email: emailRaw,
        passwordHash,
      });
      await tx.insert(notificationPreferences).values({ userId: uid });
      await tx.insert(userEntitlements).values({
        userId: uid,
        plan: 'free',
        status: 'active',
        provider: 'none',
      });
    });

    const token = signSessionToken(uid, emailRaw);
    const [profile] = await db.select().from(profiles).where(eq(profiles.uid, uid)).limit(1);

    return res.status(201).json({ token, profile });
  } catch (err) {
    return handleError(res, err, 'Unable to create account right now. Please try again.');
  }
});

app.post('/api/auth/login', async (req: Request, res: Response) => {
  try {
    const emailRaw = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!emailRaw || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const [cred] = await db
      .select()
      .from(authCredentials)
      .where(eq(authCredentials.email, emailRaw))
      .limit(1);

    if (!cred) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const valid = await verifyPassword(password, cred.passwordHash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    await ensureUserBaselineRecords(cred.uid, cred.email);
    const token = signSessionToken(cred.uid, cred.email);
    const [profile] = await db.select().from(profiles).where(eq(profiles.uid, cred.uid)).limit(1);

    return res.json({ token, profile });
  } catch (err) {
    return handleError(res, err, 'Unable to sign in right now. Please try again.');
  }
});

app.post('/api/auth/request-password-reset', async (req: Request, res: Response) => {
  try {
    const emailRaw = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailRaw)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }

    const senderEmail = process.env.SEND_FROM_EMAIL || process.env.RESEND_FROM_EMAIL;
    if (!isEmailDeliveryConfigured() || !senderEmail) {
      return res.json({
        configured: false,
        sent: false,
        message:
          'Email delivery is optional and disabled in this setup, so no reset email was sent. Please sign in with Google or create a new account.',
      });
    }

    const [cred] = await db
      .select()
      .from(authCredentials)
      .where(eq(authCredentials.email, emailRaw))
      .limit(1);

    if (cred) {
      const rawToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = hashResetToken(rawToken);
      const expiresAt = new Date(Date.now() + 3600 * 1000);

      await db
        .update(authCredentials)
        .set({
          resetTokenHash: tokenHash,
          resetTokenExpiresAt: expiresAt,
        })
        .where(eq(authCredentials.uid, cred.uid));

      const appUrl = process.env.APP_URL || '';
      const resetLink = appUrl ? `${appUrl}?resetToken=${rawToken}` : rawToken;
      await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: senderEmail,
          to: [emailRaw],
          subject: 'Reset your BillBuddy password',
          text: `Use this link or token within 1 hour to reset your BillBuddy password:\n\n${resetLink}`,
        }),
      });
    }

    return res.json({
      configured: true,
      sent: true,
      message: 'If an email-password account exists for that address, a reset link has been sent.',
    });
  } catch (err) {
    return handleError(res, err, 'Unable to process password reset request.');
  }
});

app.post('/api/auth/confirm-password-reset', async (req: Request, res: Response) => {
  try {
    const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    if (!token || newPassword.length < 8) {
      return res
        .status(400)
        .json({ error: 'Valid reset token and a new password (8+ chars) are required.' });
    }

    const tokenHash = hashResetToken(token);
    const [cred] = await db
      .select()
      .from(authCredentials)
      .where(eq(authCredentials.resetTokenHash, tokenHash))
      .limit(1);

    if (!cred || !cred.resetTokenExpiresAt || cred.resetTokenExpiresAt.getTime() < Date.now()) {
      return res.status(400).json({ error: 'Reset token is invalid or has expired.' });
    }

    const passwordHash = await hashPassword(newPassword);
    await db
      .update(authCredentials)
      .set({
        passwordHash,
        resetTokenHash: null,
        resetTokenExpiresAt: null,
      })
      .where(eq(authCredentials.uid, cred.uid));

    return res.json({ ok: true, message: 'Password updated. You can now sign in.' });
  } catch (err) {
    return handleError(res, err, 'Unable to reset password.');
  }
});

// ---------------------------------------------------------------------------
// Authenticated workspace routes
// ---------------------------------------------------------------------------
app.get('/api/snapshot', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const uid = req.user!.uid;
    const notifications = await syncNotificationsForUser(uid);
    const [profileRows, prefRows, snapshot] = await Promise.all([
      db.select().from(profiles).where(eq(profiles.uid, uid)).limit(1),
      db.select().from(notificationPreferences).where(eq(notificationPreferences.userId, uid)).limit(1),
      listUserSnapshot(uid),
    ]);

    return res.json({
      profile: profileRows[0],
      notificationPreferences: prefRows[0],
      notifications,
      bills: snapshot.bills,
      paymentRecords: snapshot.paymentRecords,
      subscriptions: snapshot.subscriptions,
      entitlement: snapshot.entitlement,
      paymentStatus: getPaymentProviderStatus(),
      emailConfigured: isEmailDeliveryConfigured(),
    });
  } catch (err) {
    return handleError(res, err, 'Failed to load your BillBuddy workspace.');
  }
});

app.patch('/api/me', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const uid = req.user!.uid;
    const updates: Partial<{
      displayName: string | null;
      currency: string;
      timezone: string;
      theme: string;
      onboardingCompleted: boolean;
      updatedAt: Date;
    }> = { updatedAt: new Date() };

    if (req.body?.displayName !== undefined) {
      const name = typeof req.body.displayName === 'string' ? req.body.displayName.trim() : '';
      updates.displayName = name ? name.slice(0, 60) : null;
    }

    if (req.body?.currency !== undefined) {
      const cur = typeof req.body.currency === 'string' ? req.body.currency.toUpperCase() : '';
      if (!SUPPORTED_CURRENCIES.some((c) => c.code === cur)) {
        return res.status(400).json({ error: 'Unsupported currency.' });
      }
      updates.currency = cur;
    }

    if (req.body?.timezone !== undefined) {
      const tz = typeof req.body.timezone === 'string' ? req.body.timezone : '';
      if (!isValidTimezone(tz)) {
        return res.status(400).json({ error: 'Invalid IANA timezone.' });
      }
      updates.timezone = tz;
    }

    if (req.body?.theme !== undefined) {
      if (req.body.theme !== 'light' && req.body.theme !== 'dark') {
        return res.status(400).json({ error: 'Theme must be light or dark.' });
      }
      updates.theme = req.body.theme;
    }

    if (req.body?.onboardingCompleted !== undefined) {
      updates.onboardingCompleted = Boolean(req.body.onboardingCompleted);
    }

    const [updated] = await db
      .update(profiles)
      .set(updates)
      .where(eq(profiles.uid, uid))
      .returning();

    return res.json({ profile: updated });
  } catch (err) {
    return handleError(res, err, 'Failed to update profile settings.');
  }
});

// ---------------------------------------------------------------------------
// Bills CRUD + Mark Paid
// ---------------------------------------------------------------------------
app.post('/api/bills', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const uid = req.user!.uid;
    const validation = validateBillPayload(req.body ?? {});
    if (!validation.ok || !validation.data) {
      return res.status(400).json({ error: 'Please fix the highlighted fields.', errors: validation.errors });
    }

    const idempotencyKey =
      typeof req.body?.idempotencyKey === 'string' && req.body.idempotencyKey.trim()
        ? req.body.idempotencyKey.trim().slice(0, 80)
        : undefined;

    const result = await createBillForUser(uid, validation.data, idempotencyKey);
    await syncNotificationsForUser(uid);

    return res.status(result.deduplicated ? 200 : 201).json(result);
  } catch (err) {
    return handleError(res, err, 'Failed to create bill.');
  }
});

app.patch('/api/bills/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const uid = req.user!.uid;
    const billId = parsePositiveId(req.params.id);
    if (!billId) {
      return res.status(400).json({ error: 'Invalid bill ID.' });
    }

    const validation = validateBillPayload(req.body ?? {});
    if (!validation.ok || !validation.data) {
      return res.status(400).json({ error: 'Please fix the highlighted fields.', errors: validation.errors });
    }

    const [existing] = await db
      .select()
      .from(bills)
      .where(and(eq(bills.id, billId), eq(bills.userId, uid), eq(bills.isDeleted, false)))
      .limit(1);

    if (!existing) {
      return res.status(404).json({ error: 'Bill not found.' });
    }

    const [updated] = await db
      .update(bills)
      .set({
        name: validation.data.name,
        category: validation.data.category,
        amountCents: validation.data.amountCents,
        currency: validation.data.currency,
        dueDate: validation.data.dueDate,
        recurrence: validation.data.recurrence,
        anchorDay: validation.data.anchorDay,
        reminderDaysBefore: validation.data.reminderDaysBefore,
        providerName: validation.data.providerName,
        notes: validation.data.notes,
        updatedAt: new Date(),
      })
      .where(and(eq(bills.id, billId), eq(bills.userId, uid)))
      .returning();

    await syncNotificationsForUser(uid);
    return res.json({ bill: updated });
  } catch (err) {
    return handleError(res, err, 'Failed to update bill.');
  }
});

app.delete('/api/bills/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const uid = req.user!.uid;
    const billId = parsePositiveId(req.params.id);
    if (!billId) {
      return res.status(400).json({ error: 'Invalid bill ID.' });
    }

    const [deleted] = await db
      .update(bills)
      .set({ isDeleted: true, updatedAt: new Date() })
      .where(and(eq(bills.id, billId), eq(bills.userId, uid), eq(bills.isDeleted, false)))
      .returning();

    if (!deleted) {
      return res.status(404).json({ error: 'Bill not found.' });
    }

    return res.json({ ok: true, id: billId });
  } catch (err) {
    return handleError(res, err, 'Failed to delete bill.');
  }
});

app.post('/api/bills/:id/pay', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const uid = req.user!.uid;
    const billId = parsePositiveId(req.params.id);
    if (!billId) {
      return res.status(400).json({ error: 'Invalid bill ID.' });
    }

    const [billRow] = await db
      .select()
      .from(bills)
      .where(and(eq(bills.id, billId), eq(bills.userId, uid), eq(bills.isDeleted, false)))
      .limit(1);

    if (!billRow) {
      return res.status(404).json({ error: 'Bill not found.' });
    }

    let amountCents: number | undefined;
    if (req.body?.amount !== undefined && req.body?.amount !== null && req.body?.amount !== '') {
      try {
        amountCents = toMinorUnits(req.body.amount, billRow.currency);
      } catch {
        return res.status(400).json({ error: 'Payment amount must be greater than 0.' });
      }
    }

    let paidAt: Date | undefined;
    if (typeof req.body?.paidAt === 'string' && req.body.paidAt.trim()) {
      const parsedDate = new Date(req.body.paidAt);
      if (Number.isNaN(parsedDate.getTime())) {
        return res.status(400).json({ error: 'Invalid payment date.' });
      }
      paidAt = parsedDate;
    }

    const paymentMethod =
      typeof req.body?.paymentMethod === 'string' && req.body.paymentMethod.trim()
        ? req.body.paymentMethod.trim().slice(0, 60)
        : null;
    const transactionRef =
      typeof req.body?.transactionRef === 'string' && req.body.transactionRef.trim()
        ? req.body.transactionRef.trim().slice(0, 80)
        : null;
    const notes =
      typeof req.body?.notes === 'string' && req.body.notes.trim()
        ? req.body.notes.trim().slice(0, 300)
        : null;
    const idempotencyKey =
      typeof req.body?.idempotencyKey === 'string' && req.body.idempotencyKey.trim()
        ? req.body.idempotencyKey.trim().slice(0, 80)
        : null;

    const result = await markBillPaidForUser(uid, billId, {
      amountCents,
      paidAt,
      paymentMethod,
      transactionRef,
      notes,
      idempotencyKey,
    });

    await syncNotificationsForUser(uid);
    return res.json(result);
  } catch (err) {
    return handleError(res, err, 'Failed to record payment.');
  }
});

// ---------------------------------------------------------------------------
// Subscriptions CRUD + Advance Renewal
// ---------------------------------------------------------------------------
app.post('/api/subscriptions', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const uid = req.user!.uid;
    const validation = validateSubscriptionPayload(req.body ?? {});
    if (!validation.ok || !validation.data) {
      return res.status(400).json({ error: 'Please fix the highlighted fields.', errors: validation.errors });
    }

    const created = await createSubscriptionForUser(uid, validation.data);
    await syncNotificationsForUser(uid);
    return res.status(201).json({ subscription: created });
  } catch (err) {
    return handleError(res, err, 'Failed to add subscription.');
  }
});

app.patch('/api/subscriptions/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const uid = req.user!.uid;
    const subId = parsePositiveId(req.params.id);
    if (!subId) {
      return res.status(400).json({ error: 'Invalid subscription ID.' });
    }

    const validation = validateSubscriptionPayload(req.body ?? {});
    if (!validation.ok || !validation.data) {
      return res.status(400).json({ error: 'Please fix the highlighted fields.', errors: validation.errors });
    }

    const [updated] = await db
      .update(subscriptions)
      .set({
        serviceName: validation.data.serviceName,
        category: validation.data.category,
        amountCents: validation.data.amountCents,
        currency: validation.data.currency,
        billingCycle: validation.data.billingCycle,
        nextRenewalDate: validation.data.nextRenewalDate,
        anchorDay: validation.data.anchorDay,
        reminderDaysBefore: validation.data.reminderDaysBefore,
        status: validation.data.status,
        cancellationNotes: validation.data.cancellationNotes,
        cancellationUrl: validation.data.cancellationUrl,
        notes: validation.data.notes,
        updatedAt: new Date(),
      })
      .where(and(eq(subscriptions.id, subId), eq(subscriptions.userId, uid)))
      .returning();

    if (!updated) {
      return res.status(404).json({ error: 'Subscription not found.' });
    }

    await syncNotificationsForUser(uid);
    return res.json({ subscription: updated });
  } catch (err) {
    return handleError(res, err, 'Failed to update subscription.');
  }
});

app.post('/api/subscriptions/:id/mark-renewed', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const uid = req.user!.uid;
    const subId = parsePositiveId(req.params.id);
    if (!subId) {
      return res.status(400).json({ error: 'Invalid subscription ID.' });
    }

    const [sub] = await db
      .select()
      .from(subscriptions)
      .where(and(eq(subscriptions.id, subId), eq(subscriptions.userId, uid)))
      .limit(1);

    if (!sub) {
      return res.status(404).json({ error: 'Subscription not found.' });
    }

    const nextDate = computeNextDueDate(sub.nextRenewalDate, sub.billingCycle, sub.anchorDay);
    if (!nextDate) {
      return res.status(400).json({ error: 'Cannot advance renewal date for this billing cycle.' });
    }

    const result = await db.transaction(async (tx) => {
      const [updatedSub] = await tx
        .update(subscriptions)
        .set({ nextRenewalDate: nextDate, updatedAt: new Date() })
        .where(and(eq(subscriptions.id, subId), eq(subscriptions.userId, uid)))
        .returning();

      const [paymentRecord] = await tx
        .insert(paymentRecords)
        .values({
          userId: uid,
          billId: null,
          billNameSnapshot: `${sub.serviceName} (Renewal)`,
          categorySnapshot: sub.category,
          dueDateSnapshot: sub.nextRenewalDate,
          amountCents: sub.amountCents,
          currency: sub.currency,
          paidAt: new Date(),
          paymentMethod:
            typeof req.body?.paymentMethod === 'string' && req.body.paymentMethod.trim()
              ? req.body.paymentMethod.trim().slice(0, 60)
              : 'Auto-Debit',
          transactionRef:
            typeof req.body?.transactionRef === 'string' && req.body.transactionRef.trim()
              ? req.body.transactionRef.trim().slice(0, 80)
              : null,
          notes: 'Subscription renewal logged',
        })
        .returning();

      return { subscription: updatedSub, paymentRecord };
    });

    await syncNotificationsForUser(uid);
    return res.json(result);
  } catch (err) {
    return handleError(res, err, 'Failed to log subscription renewal.');
  }
});

app.delete('/api/subscriptions/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const uid = req.user!.uid;
    const subId = parsePositiveId(req.params.id);
    if (!subId) {
      return res.status(400).json({ error: 'Invalid subscription ID.' });
    }

    const deleted = await db
      .delete(subscriptions)
      .where(and(eq(subscriptions.id, subId), eq(subscriptions.userId, uid)))
      .returning();

    if (deleted.length === 0) {
      return res.status(404).json({ error: 'Subscription not found.' });
    }

    return res.json({ ok: true, id: subId });
  } catch (err) {
    return handleError(res, err, 'Failed to delete subscription.');
  }
});

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------
app.patch('/api/notifications/preferences', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const uid = req.user!.uid;
    const defaultReminderDays = Number(req.body?.defaultReminderDays ?? 3);
    if (!Number.isInteger(defaultReminderDays) || defaultReminderDays < 0 || defaultReminderDays > 30) {
      return res.status(400).json({ error: 'Default reminder days must be between 0 and 30.' });
    }

    const emailEnabled = isEmailDeliveryConfigured() ? Boolean(req.body?.emailEnabled) : false;

    const [updated] = await db
      .insert(notificationPreferences)
      .values({
        userId: uid,
        inAppEnabled: req.body?.inAppEnabled !== undefined ? Boolean(req.body.inAppEnabled) : true,
        emailEnabled,
        pushEnabled: Boolean(req.body?.pushEnabled),
        defaultReminderDays,
        dueTodayAlert: req.body?.dueTodayAlert !== undefined ? Boolean(req.body.dueTodayAlert) : true,
        overdueAlert: req.body?.overdueAlert !== undefined ? Boolean(req.body.overdueAlert) : true,
        subscriptionRenewalAlert:
          req.body?.subscriptionRenewalAlert !== undefined
            ? Boolean(req.body.subscriptionRenewalAlert)
            : true,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: notificationPreferences.userId,
        set: {
          inAppEnabled: req.body?.inAppEnabled !== undefined ? Boolean(req.body.inAppEnabled) : true,
          emailEnabled,
          pushEnabled: Boolean(req.body?.pushEnabled),
          defaultReminderDays,
          dueTodayAlert: req.body?.dueTodayAlert !== undefined ? Boolean(req.body.dueTodayAlert) : true,
          overdueAlert: req.body?.overdueAlert !== undefined ? Boolean(req.body.overdueAlert) : true,
          subscriptionRenewalAlert:
            req.body?.subscriptionRenewalAlert !== undefined
              ? Boolean(req.body.subscriptionRenewalAlert)
              : true,
          updatedAt: new Date(),
        },
      })
      .returning();

    return res.json({ notificationPreferences: updated });
  } catch (err) {
    return handleError(res, err, 'Failed to update notification preferences.');
  }
});

app.post('/api/notifications/:id/read', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const uid = req.user!.uid;
    const notifId = parsePositiveId(req.params.id);
    if (!notifId) {
      return res.status(400).json({ error: 'Invalid notification ID.' });
    }

    const [updated] = await db
      .update(notificationLogs)
      .set({ status: 'read' })
      .where(and(eq(notificationLogs.id, notifId), eq(notificationLogs.userId, uid)))
      .returning();

    if (!updated) {
      return res.status(404).json({ error: 'Notification not found.' });
    }
    return res.json({ notification: updated });
  } catch (err) {
    return handleError(res, err, 'Failed to mark notification read.');
  }
});

app.post('/api/notifications/read-all', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const uid = req.user!.uid;
    await db
      .update(notificationLogs)
      .set({ status: 'read' })
      .where(and(eq(notificationLogs.userId, uid), eq(notificationLogs.status, 'unread')));
    return res.json({ ok: true });
  } catch (err) {
    return handleError(res, err, 'Failed to mark notifications read.');
  }
});

// ---------------------------------------------------------------------------
// Billing & Premium Subscriptions (Verified Server-Side)
// ---------------------------------------------------------------------------
app.get('/api/billing/status', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const entitlement = await getEffectiveEntitlement(req.user!.uid);
    return res.json({
      entitlement,
      paymentStatus: getPaymentProviderStatus(),
      plans: PLANS,
    });
  } catch (err) {
    return handleError(res, err, 'Failed to fetch billing status.');
  }
});

app.post('/api/billing/razorpay/order', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const planId = req.body?.planId;
    if (planId !== 'premium_monthly' && planId !== 'premium_yearly') {
      return res.status(400).json({ error: 'Invalid premium plan selected.' });
    }
    const order = await createRazorpayOrder(req.user!.uid, planId);
    return res.json(order);
  } catch (err) {
    return handleError(res, err, 'Failed to initiate payment order.');
  }
});

app.post('/api/billing/razorpay/verify', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { planId, razorpayOrderId, razorpayPaymentId, razorpaySignature } = req.body ?? {};
    if (
      (planId !== 'premium_monthly' && planId !== 'premium_yearly') ||
      typeof razorpayOrderId !== 'string' ||
      typeof razorpayPaymentId !== 'string' ||
      typeof razorpaySignature !== 'string'
    ) {
      return res.status(400).json({ error: 'Missing required Razorpay verification parameters.' });
    }

    await verifyAndActivateRazorpayPayment(req.user!.uid, {
      planId,
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
    });
    const entitlement = await getEffectiveEntitlement(req.user!.uid);
    return res.json({ entitlement });
  } catch (err) {
    return handleError(res, err, 'Payment verification failed.');
  }
});

app.post('/api/billing/demo-activate', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const planId = req.body?.planId;
    if (planId !== 'premium_monthly' && planId !== 'premium_yearly' && planId !== 'free') {
      return res.status(400).json({ error: 'Invalid plan selected.' });
    }
    await activateDemoPlan(req.user!.uid, planId);
    const entitlement = await getEffectiveEntitlement(req.user!.uid);
    return res.json({ entitlement });
  } catch (err) {
    return handleError(res, err, 'Failed to activate preview plan.');
  }
});

app.post('/api/billing/downgrade', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    await downgradeToFreePlan(req.user!.uid);
    const entitlement = await getEffectiveEntitlement(req.user!.uid);
    return res.json({ entitlement });
  } catch (err) {
    return handleError(res, err, 'Failed to switch to Free plan.');
  }
});

// ---------------------------------------------------------------------------
// Data Export & Account Deletion
// ---------------------------------------------------------------------------
app.get('/api/export', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const uid = req.user!.uid;
    const format = req.query.format === 'csv' ? 'csv' : 'json';

    const entitlement = await getEffectiveEntitlement(uid);
    if (format === 'csv' && !entitlement.limits.allowExportReports) {
      return res.status(403).json({
        error: 'CSV financial report exports require a Premium plan.',
        code: 'PREMIUM_REQUIRED',
      });
    }

    const [profileRow] = await db.select().from(profiles).where(eq(profiles.uid, uid)).limit(1);
    const snapshot = await listUserSnapshot(uid);

    if (format === 'csv') {
      const escapeCsv = (val: string | number | null | undefined) => {
        const s = val === null || val === undefined ? '' : String(val);
        return `"${s.replace(/"/g, '""')}"`;
      };
      const header = [
        'Record Type',
        'Name',
        'Category',
        'Amount',
        'Currency',
        'Due / Renewal / Paid Date',
        'Status / Method',
        'Reference',
      ].join(',');

      const billRows = snapshot.bills.map((b) =>
        [
          'Bill',
          escapeCsv(b.name),
          escapeCsv(b.category),
          (b.amountCents / 100).toFixed(2),
          b.currency,
          b.dueDate,
          b.status,
          escapeCsv(b.providerName),
        ].join(','),
      );
      const payRows = snapshot.paymentRecords.map((p) =>
        [
          'Payment',
          escapeCsv(p.billNameSnapshot),
          escapeCsv(p.categorySnapshot),
          (p.amountCents / 100).toFixed(2),
          p.currency,
          new Date(p.paidAt).toISOString(),
          escapeCsv(p.paymentMethod ?? 'Logged'),
          escapeCsv(p.transactionRef),
        ].join(','),
      );

      const csv = [header, ...billRows, ...payRows].join('\n');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="billbuddy-report.csv"');
      return res.send(csv);
    }

    return res.json({
      exportedAt: new Date().toISOString(),
      profile: profileRow,
      bills: snapshot.bills,
      paymentRecords: snapshot.paymentRecords,
      subscriptions: snapshot.subscriptions,
      entitlement: snapshot.entitlement,
    });
  } catch (err) {
    return handleError(res, err, 'Failed to export account data.');
  }
});

app.delete('/api/account', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const uid = req.user!.uid;
    const provider = req.user!.provider;

    await db.delete(profiles).where(eq(profiles.uid, uid));

    if (provider === 'firebase') {
      try {
        await adminAuth.deleteUser(uid);
      } catch (fbErr) {
        console.warn('Could not delete Firebase Auth user during account deletion:', fbErr);
      }
    }

    return res.json({ ok: true });
  } catch (err) {
    return handleError(res, err, 'Failed to delete account.');
  }
});

// ---------------------------------------------------------------------------
// Vite Dev Middleware / Production Static Server
// ---------------------------------------------------------------------------
async function startServer() {
  const port = Number(process.env.PORT) || 3000;

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        return res.sendFile(indexFile);
      }
      return res.status(404).send('Build output not found.');
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`BillBuddy server listening on port ${port}`);
  });
}

startServer();
