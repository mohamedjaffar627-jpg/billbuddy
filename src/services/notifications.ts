import { and, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  bills,
  notificationLogs,
  notificationPreferences,
  profiles,
  subscriptions,
} from '../db/schema.ts';
import {
  daysBetweenDates,
  formatMoney,
  getTodayInTimezone,
} from '../shared/dateAndFinance.ts';

function getSenderEmail(): string | undefined {
  return process.env.SEND_FROM_EMAIL || process.env.RESEND_FROM_EMAIL;
}

export function isEmailDeliveryConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && getSenderEmail());
}

async function sendResendEmail(to: string, subject: string, htmlText: string): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = getSenderEmail();
  if (!apiKey || !from) return false;

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [to],
        subject,
        text: htmlText,
      }),
    });
    return response.ok;
  } catch (err) {
    console.error('Email delivery error:', err);
    return false;
  }
}

export async function syncNotificationsForUser(uid: string) {
  const [profile] = await db.select().from(profiles).where(eq(profiles.uid, uid)).limit(1);
  if (!profile) return [];

  const [prefs] = await db
    .select()
    .from(notificationPreferences)
    .where(eq(notificationPreferences.userId, uid))
    .limit(1);

  const inAppEnabled = prefs?.inAppEnabled ?? true;
  const dueTodayAlert = prefs?.dueTodayAlert ?? true;
  const overdueAlert = prefs?.overdueAlert ?? true;
  const subRenewalAlert = prefs?.subscriptionRenewalAlert ?? true;
  const emailEnabled = prefs?.emailEnabled ?? false;

  const todayYmd = getTodayInTimezone(profile.timezone);

  const unpaidBills = await db
    .select()
    .from(bills)
    .where(and(eq(bills.userId, uid), eq(bills.isDeleted, false), eq(bills.status, 'unpaid')));

  const candidateLogs: Array<{
    userId: string;
    billId: number | null;
    subscriptionId: number | null;
    alertType: string;
    channel: string;
    title: string;
    message: string;
    dedupeKey: string;
  }> = [];

  for (const bill of unpaidBills) {
    const diff = daysBetweenDates(todayYmd, bill.dueDate);
    const formattedAmt = formatMoney(bill.amountCents, bill.currency);

    if (diff < 0 && overdueAlert) {
      const overdueDays = Math.abs(diff);
      candidateLogs.push({
        userId: uid,
        billId: bill.id,
        subscriptionId: null,
        alertType: 'overdue',
        channel: 'in_app',
        title: `Overdue: ${bill.name}`,
        message: `${bill.name} (${formattedAmt}) was due ${overdueDays} day${overdueDays === 1 ? '' : 's'} ago on ${bill.dueDate}.`,
        dedupeKey: `bill:${bill.id}:${bill.dueDate}:overdue:${todayYmd}`,
      });
    } else if (diff === 0 && dueTodayAlert) {
      candidateLogs.push({
        userId: uid,
        billId: bill.id,
        subscriptionId: null,
        alertType: 'due_today',
        channel: 'in_app',
        title: `Due today: ${bill.name}`,
        message: `${bill.name} (${formattedAmt}) is due today (${bill.dueDate}).`,
        dedupeKey: `bill:${bill.id}:${bill.dueDate}:due_today`,
      });
    } else if (diff > 0 && diff <= bill.reminderDaysBefore) {
      candidateLogs.push({
        userId: uid,
        billId: bill.id,
        subscriptionId: null,
        alertType: 'upcoming',
        channel: 'in_app',
        title: `Upcoming bill: ${bill.name}`,
        message: `${bill.name} (${formattedAmt}) is due in ${diff} day${diff === 1 ? '' : 's'} on ${bill.dueDate}.`,
        dedupeKey: `bill:${bill.id}:${bill.dueDate}:upcoming:${todayYmd}`,
      });
    }
  }

  const activeSubs = await db
    .select()
    .from(subscriptions)
    .where(eq(subscriptions.userId, uid));

  for (const sub of activeSubs) {
    if (sub.status === 'cancelled') continue;
    if (!subRenewalAlert) continue;

    const diff = daysBetweenDates(todayYmd, sub.nextRenewalDate);
    const formattedAmt = formatMoney(sub.amountCents, sub.currency);
    if (diff >= 0 && diff <= sub.reminderDaysBefore) {
      const cancelHint =
        sub.status === 'cancel_planned'
          ? ' Marked for cancellation—remember to cancel with the provider before renewal.'
          : '';
      candidateLogs.push({
        userId: uid,
        billId: null,
        subscriptionId: sub.id,
        alertType: 'renewal',
        channel: 'in_app',
        title:
          sub.status === 'cancel_planned'
            ? `Cancel reminder: ${sub.serviceName}`
            : `Renewal upcoming: ${sub.serviceName}`,
        message: `${sub.serviceName} (${formattedAmt}) renews ${diff === 0 ? 'today' : `in ${diff} day${diff === 1 ? '' : 's'}`} (${sub.nextRenewalDate}).${cancelHint}`,
        dedupeKey: `sub:${sub.id}:${sub.nextRenewalDate}:renewal:${todayYmd}`,
      });
    }
  }

  if (inAppEnabled && candidateLogs.length > 0) {
    const inserted = await db
      .insert(notificationLogs)
      .values(candidateLogs)
      .onConflictDoNothing({
        target: [notificationLogs.userId, notificationLogs.dedupeKey],
      })
      .returning();

    if (emailEnabled && isEmailDeliveryConfigured() && inserted.length > 0 && profile.email) {
      const digest = inserted.map((l) => `- ${l.title}: ${l.message}`).join('\n');
      await sendResendEmail(
        profile.email,
        `BillBuddy Reminders (${inserted.length})`,
        `Here are your latest BillBuddy payment and renewal alerts:\n\n${digest}\n\nOpen BillBuddy to review and mark payments.`,
      );
    }
  }

  return db
    .select()
    .from(notificationLogs)
    .where(eq(notificationLogs.userId, uid))
    .orderBy(desc(notificationLogs.createdAt))
    .limit(50);
}
