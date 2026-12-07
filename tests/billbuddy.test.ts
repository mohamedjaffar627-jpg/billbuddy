import { describe, expect, it } from 'vitest';
import {
  hashPassword,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from '../src/lib/authCrypto.ts';
import { isEmailDeliveryConfigured } from '../src/services/notifications.ts';
import { getPaymentProviderStatus } from '../src/services/payments.ts';
import {
  calculateMonthlySummary,
  computeNextDueDate,
  estimateSubscriptionCosts,
  getDaysInMonth,
  getTodayInTimezone,
  getYmdInTimezone,
  isLeapYear,
  toMinorUnits,
  validateBillPayload,
  validateSubscriptionPayload,
} from '../src/shared/dateAndFinance.ts';

describe('Authentication & Session Security', () => {
  it('hashes and verifies passwords with scrypt and rejects wrong passwords', async () => {
    const hash = await hashPassword('StrongPass!2026');
    expect(hash).toContain(':');
    expect(await verifyPassword('StrongPass!2026', hash)).toBe(true);
    expect(await verifyPassword('WrongPass!2026', hash)).toBe(false);
  });

  it('signs and verifies session tokens and rejects tampered or expired tokens', () => {
    const token = signSessionToken('usr_123', 'user@example.com', 60_000);
    const verified = verifySessionToken(token);
    expect(verified).not.toBeNull();
    expect(verified?.uid).toBe('usr_123');
    expect(verified?.email).toBe('user@example.com');

    // Tamper payload
    const tampered = `${token.slice(0, -3)}xxx`;
    expect(verifySessionToken(tampered)).toBeNull();

    // Expired token
    const expired = signSessionToken('usr_123', 'user@example.com', -1000);
    expect(verifySessionToken(expired)).toBeNull();
  });
});

describe('Bill & Subscription Validation', () => {
  it('validates bill inputs and rejects zero/negative amounts or invalid dates', () => {
    const valid = validateBillPayload({
      name: 'BESCOM Electricity',
      category: 'Electricity',
      amount: '1450.50',
      currency: 'INR',
      dueDate: '2026-05-31',
      recurrence: 'monthly',
      reminderDaysBefore: 3,
      providerName: 'BESCOM',
      notes: 'Home meter',
    });
    expect(valid.ok).toBe(true);
    expect(valid.data?.amountCents).toBe(145050);
    expect(valid.data?.anchorDay).toBe(31);

    const invalid = validateBillPayload({
      name: 'X',
      category: 'InvalidCat',
      amount: -50,
      currency: 'INR',
      dueDate: '2026-02-30',
      recurrence: 'monthly',
    });
    expect(invalid.ok).toBe(false);
    expect(invalid.errors.name).toBeDefined();
    expect(invalid.errors.category).toBeDefined();
    expect(invalid.errors.amount).toBeDefined();
    expect(invalid.errors.dueDate).toBeDefined();
  });

  it('blocks unsafe javascript: URLs in subscription cancellation URL', () => {
    const bad = validateSubscriptionPayload({
      serviceName: 'Netflix',
      category: 'Streaming',
      amount: 649,
      currency: 'INR',
      billingCycle: 'monthly',
      nextRenewalDate: '2026-06-15',
      cancellationUrl: 'javascript:alert(1)',
    });
    expect(bad.ok).toBe(false);
    expect(bad.errors.cancellationUrl).toBeDefined();
  });
});

describe('Recurring Bill Dates, Month-End Clamping & Leap Years', () => {
  it('identifies leap years and days in month accurately', () => {
    expect(isLeapYear(2024)).toBe(true);
    expect(isLeapYear(2100)).toBe(false);
    expect(isLeapYear(2000)).toBe(true);
    expect(getDaysInMonth(2024, 2)).toBe(29);
    expect(getDaysInMonth(2026, 2)).toBe(28);
  });

  it('preserves month-end anchor day across February and short months', () => {
    // Non-leap year: Jan 31 -> Feb 28 -> Mar 31 -> Apr 30
    const feb26 = computeNextDueDate('2026-01-31', 'monthly', 31);
    expect(feb26).toBe('2026-02-28');
    const mar26 = computeNextDueDate(feb26!, 'monthly', 31);
    expect(mar26).toBe('2026-03-31');
    const apr26 = computeNextDueDate(mar26!, 'monthly', 31);
    expect(apr26).toBe('2026-04-30');

    // Leap year: Jan 31, 2024 -> Feb 29, 2024 -> Mar 31, 2024
    const feb24 = computeNextDueDate('2024-01-31', 'monthly', 31);
    expect(feb24).toBe('2024-02-29');
    const mar24 = computeNextDueDate(feb24!, 'monthly', 31);
    expect(mar24).toBe('2024-03-31');
  });

  it('handles yearly leap-day recurrence and weekly/quarterly cycles', () => {
    expect(computeNextDueDate('2024-02-29', 'yearly', 29)).toBe('2025-02-28');
    expect(computeNextDueDate('2027-02-28', 'yearly', 29)).toBe('2028-02-29');
    expect(computeNextDueDate('2026-11-30', 'quarterly', 30)).toBe('2027-02-28');
    expect(computeNextDueDate('2026-03-01', 'weekly')).toBe('2026-03-08');
    expect(computeNextDueDate('2026-03-01', 'one_time')).toBeNull();
  });
});

describe('Timezone Handling & Monthly Expense Calculations', () => {
  it('resolves local calendar dates accurately across timezones', () => {
    // 2026-06-01T20:00:00Z is June 2 in Asia/Kolkata (+05:30) and June 1 in America/Los_Angeles (-07:00)
    const utcMoment = new Date('2026-06-01T20:00:00.000Z');
    expect(getTodayInTimezone('Asia/Kolkata', utcMoment)).toBe('2026-06-02');
    expect(getTodayInTimezone('America/Los_Angeles', utcMoment)).toBe('2026-06-01');
    expect(getYmdInTimezone(utcMoment, 'Asia/Kolkata')).toBe('2026-06-02');
  });

  it('computes upcoming, due this month, paid this month, and overdue totals accurately', () => {
    const now = new Date('2026-06-15T10:00:00.000Z'); // 2026-06-15 in Asia/Kolkata
    const bills = [
      {
        id: 1,
        name: 'Rent',
        category: 'Rent',
        amountCents: toMinorUnits(15000, 'INR'),
        currency: 'INR',
        dueDate: '2026-06-10', // Overdue
        recurrence: 'monthly',
        status: 'unpaid',
        reminderDaysBefore: 3,
      },
      {
        id: 2,
        name: 'Internet',
        category: 'Internet',
        amountCents: toMinorUnits(999, 'INR'),
        currency: 'INR',
        dueDate: '2026-06-15', // Due today (upcoming)
        recurrence: 'monthly',
        status: 'unpaid',
        reminderDaysBefore: 3,
      },
      {
        id: 3,
        name: 'Electricity',
        category: 'Electricity',
        amountCents: toMinorUnits(2200, 'INR'),
        currency: 'INR',
        dueDate: '2026-06-05', // Paid
        recurrence: 'monthly',
        status: 'paid',
        reminderDaysBefore: 3,
      },
      {
        id: 4,
        name: 'Insurance',
        category: 'Insurance',
        amountCents: toMinorUnits(5000, 'INR'),
        currency: 'INR',
        dueDate: '2026-07-02', // Next month upcoming
        recurrence: 'yearly',
        status: 'unpaid',
        reminderDaysBefore: 7,
      },
    ];

    const payments = [
      {
        id: 10,
        billId: 3,
        billNameSnapshot: 'Electricity',
        categorySnapshot: 'Electricity',
        dueDateSnapshot: '2026-06-05',
        amountCents: toMinorUnits(2200, 'INR'),
        currency: 'INR',
        paidAt: '2026-06-05T08:00:00.000Z',
      },
    ];

    const summary = calculateMonthlySummary(bills, payments, 'Asia/Kolkata', 'INR', now);
    expect(summary.monthPrefix).toBe('2026-06');
    expect(summary.overdueMinor).toBe(1500000);
    expect(summary.overdueCount).toBe(1);
    expect(summary.dueTodayCount).toBe(1);
    expect(summary.totalUpcomingMinor).toBe(99900 + 500000);
    expect(summary.upcomingCount).toBe(2);
    expect(summary.dueThisMonthMinor).toBe(1500000 + 99900 + 220000);
    expect(summary.paidThisMonthMinor).toBe(220000);
    expect(summary.paidThisMonthCount).toBe(1);
  });

  it('estimates monthly and annual subscription costs excluding cancelled plans', () => {
    const subs = [
      {
        id: 1,
        serviceName: 'Netflix',
        category: 'Streaming',
        amountCents: 64900,
        currency: 'INR',
        billingCycle: 'monthly',
        nextRenewalDate: '2026-06-20',
        status: 'active',
      },
      {
        id: 2,
        serviceName: 'Amazon Prime',
        category: 'Streaming',
        amountCents: 149900,
        currency: 'INR',
        billingCycle: 'yearly',
        nextRenewalDate: '2026-10-01',
        status: 'cancel_planned',
      },
      {
        id: 3,
        serviceName: 'Old App',
        category: 'Software',
        amountCents: 50000,
        currency: 'INR',
        billingCycle: 'monthly',
        nextRenewalDate: '2026-06-01',
        status: 'cancelled',
      },
    ];

    const est = estimateSubscriptionCosts(subs, 'INR');
    expect(est.activeCount).toBe(2);
    expect(est.cancelPlannedCount).toBe(1);
    // 64900 + Math.round(149900 / 12) = 64900 + 12492 = 77392
    expect(est.monthlyMinor).toBe(77392);
    expect(est.annualMinor).toBe(77392 * 12);
  });
});

describe('Optional External Integrations (Zero-Config MVP)', () => {
  it('defaults safely to disabled email and demo subscription mode when env vars are unset', () => {
    const prevResend = process.env.RESEND_API_KEY;
    const prevSendFrom = process.env.SEND_FROM_EMAIL;
    const prevResendFrom = process.env.RESEND_FROM_EMAIL;
    const prevRzpId = process.env.RAZORPAY_KEY_ID;
    const prevRzpSecret = process.env.RAZORPAY_KEY_SECRET;

    delete process.env.RESEND_API_KEY;
    delete process.env.SEND_FROM_EMAIL;
    delete process.env.RESEND_FROM_EMAIL;
    delete process.env.RAZORPAY_KEY_ID;
    delete process.env.RAZORPAY_KEY_SECRET;

    expect(isEmailDeliveryConfigured()).toBe(false);
    expect(getPaymentProviderStatus()).toEqual({
      provider: 'demo',
      configured: false,
      razorpayKeyId: null,
    });

    if (prevResend !== undefined) process.env.RESEND_API_KEY = prevResend;
    if (prevSendFrom !== undefined) process.env.SEND_FROM_EMAIL = prevSendFrom;
    if (prevResendFrom !== undefined) process.env.RESEND_FROM_EMAIL = prevResendFrom;
    if (prevRzpId !== undefined) process.env.RAZORPAY_KEY_ID = prevRzpId;
    if (prevRzpSecret !== undefined) process.env.RAZORPAY_KEY_SECRET = prevRzpSecret;
  });
});
