import {
  BILL_CATEGORIES,
  RECURRENCE_OPTIONS,
  SUBSCRIPTION_CYCLES,
  SUPPORTED_CURRENCIES,
  type BillCategory,
  type RecurrenceType,
  type SubscriptionCycle,
} from './constants.ts';

export interface BillLike {
  id: number;
  name: string;
  category: string;
  amountCents: number;
  currency: string;
  dueDate: string;
  recurrence: string;
  anchorDay?: number | null;
  status: string;
  reminderDaysBefore: number;
  isDeleted?: boolean;
}

export interface PaymentRecordLike {
  id: number;
  billId?: number | null;
  billNameSnapshot: string;
  categorySnapshot: string;
  dueDateSnapshot: string;
  amountCents: number;
  currency: string;
  paidAt: string | Date;
}

export interface SubscriptionLike {
  id: number;
  serviceName: string;
  category: string;
  amountCents: number;
  currency: string;
  billingCycle: string;
  nextRenewalDate: string;
  status: string;
}

const VALID_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export function isValidTimezone(tz: string): boolean {
  if (!tz || typeof tz !== 'string') return false;
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function isValidYmd(ymd: string): boolean {
  if (!VALID_DATE_REGEX.test(ymd)) return false;
  const [y, m, d] = ymd.split('-').map(Number);
  if (m < 1 || m > 12) return false;
  const maxDay = getDaysInMonth(y, m);
  return d >= 1 && d <= maxDay;
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function getDaysInMonth(year: number, month1to12: number): number {
  switch (month1to12) {
    case 2:
      return isLeapYear(year) ? 29 : 28;
    case 4:
    case 6:
    case 9:
    case 11:
      return 30;
    default:
      return 31;
  }
}

export function getTodayInTimezone(timezone: string, now: Date = new Date()): string {
  const safeTz = isValidTimezone(timezone) ? timezone : 'UTC';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: safeTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);

  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function getYmdInTimezone(dateInput: string | Date, timezone: string): string {
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (Number.isNaN(d.getTime())) {
    return getTodayInTimezone(timezone);
  }
  return getTodayInTimezone(timezone, d);
}

export function formatTimestampInTimezone(
  dateInput: string | Date,
  timezone: string,
  includeTime = true,
): string {
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (Number.isNaN(d.getTime())) return String(dateInput);
  const safeTz = isValidTimezone(timezone) ? timezone : 'UTC';

  return new Intl.DateTimeFormat('en-IN', {
    timeZone: safeTz,
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    ...(includeTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  }).format(d);
}

export function formatDueDate(ymd: string): string {
  if (!isValidYmd(ymd)) return ymd;
  const [y, m, d] = ymd.split('-').map(Number);
  const utcDate = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'UTC',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(utcDate);
}

export function daysBetweenDates(fromYmd: string, toYmd: string): number {
  const [y1, m1, d1] = fromYmd.split('-').map(Number);
  const [y2, m2, d2] = toYmd.split('-').map(Number);
  const ms1 = Date.UTC(y1, m1 - 1, d1);
  const ms2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((ms2 - ms1) / 86400000);
}

export function addDaysToYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function addMonthsToYmd(ymd: string, monthsToAdd: number, anchorDay?: number | null): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const targetDay = anchorDay && anchorDay >= 1 && anchorDay <= 31 ? anchorDay : d;

  const totalMonths = y * 12 + (m - 1) + monthsToAdd;
  const newYear = Math.floor(totalMonths / 12);
  const newMonth0 = ((totalMonths % 12) + 12) % 12;
  const newMonth = newMonth0 + 1;

  const maxDayInNewMonth = getDaysInMonth(newYear, newMonth);
  const clampedDay = Math.min(targetDay, maxDayInNewMonth);

  return `${String(newYear).padStart(4, '0')}-${String(newMonth).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

export function computeNextDueDate(
  currentDueDate: string,
  recurrence: RecurrenceType | string,
  anchorDay?: number | null,
): string | null {
  if (!isValidYmd(currentDueDate)) {
    throw new Error(`Invalid due date: ${currentDueDate}`);
  }
  const originalDay = anchorDay ?? Number(currentDueDate.split('-')[2]);

  switch (recurrence) {
    case 'one_time':
      return null;
    case 'weekly':
      return addDaysToYmd(currentDueDate, 7);
    case 'monthly':
      return addMonthsToYmd(currentDueDate, 1, originalDay);
    case 'quarterly':
      return addMonthsToYmd(currentDueDate, 3, originalDay);
    case 'yearly':
      return addMonthsToYmd(currentDueDate, 12, originalDay);
    default:
      return null;
  }
}

export function getCurrencyMeta(currencyCode: string) {
  return (
    SUPPORTED_CURRENCIES.find((c) => c.code === currencyCode) ?? {
      code: currencyCode || 'INR',
      symbol: currencyCode ? `${currencyCode} ` : '₹',
      name: currencyCode || 'Indian Rupee',
      minorDigits: 2,
    }
  );
}

export function getMinorFactor(currencyCode: string): number {
  const meta = getCurrencyMeta(currencyCode);
  return meta.minorDigits === 0 ? 1 : 100;
}

export function toMinorUnits(amount: number | string, currencyCode = 'INR'): number {
  const parsed = typeof amount === 'string' ? Number(amount.trim()) : amount;
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error('Amount must be greater than zero.');
  }
  const factor = getMinorFactor(currencyCode);
  return Math.round(parsed * factor);
}

export function fromMinorUnits(amountMinor: number, currencyCode = 'INR'): number {
  const factor = getMinorFactor(currencyCode);
  return amountMinor / factor;
}

export function formatMoney(amountMinor: number, currencyCode = 'INR'): string {
  const meta = getCurrencyMeta(currencyCode);
  const major = fromMinorUnits(amountMinor, currencyCode);
  try {
    return new Intl.NumberFormat(currencyCode === 'INR' ? 'en-IN' : 'en-US', {
      style: 'currency',
      currency: meta.code,
      minimumFractionDigits: meta.minorDigits === 0 ? 0 : major % 1 === 0 ? 0 : 2,
      maximumFractionDigits: meta.minorDigits,
    }).format(major);
  } catch {
    return `${meta.symbol}${major.toFixed(meta.minorDigits)}`;
  }
}

export interface MonthlyExpenseSummary {
  monthPrefix: string;
  totalUpcomingMinor: number;
  upcomingCount: number;
  dueThisMonthMinor: number;
  dueThisMonthCount: number;
  paidThisMonthMinor: number;
  paidThisMonthCount: number;
  overdueMinor: number;
  overdueCount: number;
  dueTodayCount: number;
}

export function calculateMonthlySummary(
  billsList: BillLike[],
  paymentsList: PaymentRecordLike[],
  timezone: string,
  primaryCurrency: string,
  now: Date = new Date(),
): MonthlyExpenseSummary {
  const todayYmd = getTodayInTimezone(timezone, now);
  const monthPrefix = todayYmd.slice(0, 7);

  const activeBills = billsList.filter((b) => !b.isDeleted);
  // Filter by primary currency if multiple currencies exist, or include all if matching
  const matchingBills = activeBills.filter((b) => b.currency === primaryCurrency);
  const billsForSum = matchingBills.length > 0 || activeBills.length === 0 ? matchingBills : activeBills;

  let totalUpcomingMinor = 0;
  let upcomingCount = 0;
  let dueThisMonthMinor = 0;
  let dueThisMonthCount = 0;
  let overdueMinor = 0;
  let overdueCount = 0;
  let dueTodayCount = 0;

  for (const bill of billsForSum) {
    if (bill.dueDate.startsWith(monthPrefix)) {
      dueThisMonthMinor += bill.amountCents;
      dueThisMonthCount += 1;
    }

    if (bill.status !== 'paid') {
      if (bill.dueDate < todayYmd) {
        overdueMinor += bill.amountCents;
        overdueCount += 1;
      } else {
        totalUpcomingMinor += bill.amountCents;
        upcomingCount += 1;
        if (bill.dueDate === todayYmd) {
          dueTodayCount += 1;
        }
      }
    }
  }

  let paidThisMonthMinor = 0;
  let paidThisMonthCount = 0;
  for (const payment of paymentsList) {
    if (matchingBills.length > 0 && payment.currency !== primaryCurrency) continue;
    const paidYmd = getYmdInTimezone(payment.paidAt, timezone);
    if (paidYmd.startsWith(monthPrefix)) {
      paidThisMonthMinor += payment.amountCents;
      paidThisMonthCount += 1;
    }
  }

  return {
    monthPrefix,
    totalUpcomingMinor,
    upcomingCount,
    dueThisMonthMinor,
    dueThisMonthCount,
    paidThisMonthMinor,
    paidThisMonthCount,
    overdueMinor,
    overdueCount,
    dueTodayCount,
  };
}

export function estimateSubscriptionCosts(
  subs: SubscriptionLike[],
  primaryCurrency: string,
): { monthlyMinor: number; annualMinor: number; activeCount: number; cancelPlannedCount: number } {
  const activeSubs = subs.filter(
    (s) => s.status !== 'cancelled' && (s.currency === primaryCurrency || subs.every((x) => x.currency !== primaryCurrency)),
  );

  let monthlyMinor = 0;
  let cancelPlannedCount = 0;

  for (const sub of activeSubs) {
    if (sub.status === 'cancel_planned') {
      cancelPlannedCount += 1;
    }
    switch (sub.billingCycle) {
      case 'weekly':
        monthlyMinor += Math.round((sub.amountCents * 52) / 12);
        break;
      case 'monthly':
        monthlyMinor += sub.amountCents;
        break;
      case 'quarterly':
        monthlyMinor += Math.round(sub.amountCents / 3);
        break;
      case 'yearly':
        monthlyMinor += Math.round(sub.amountCents / 12);
        break;
      default:
        monthlyMinor += sub.amountCents;
    }
  }

  return {
    monthlyMinor,
    annualMinor: monthlyMinor * 12,
    activeCount: activeSubs.length,
    cancelPlannedCount,
  };
}

export interface ValidationResult<T> {
  ok: boolean;
  errors: Record<string, string>;
  data?: T;
}

export function validateBillPayload(input: {
  name?: unknown;
  category?: unknown;
  amount?: unknown;
  currency?: unknown;
  dueDate?: unknown;
  recurrence?: unknown;
  reminderDaysBefore?: unknown;
  providerName?: unknown;
  notes?: unknown;
}): ValidationResult<{
  name: string;
  category: BillCategory;
  amountCents: number;
  currency: string;
  dueDate: string;
  recurrence: RecurrenceType;
  anchorDay: number;
  reminderDaysBefore: number;
  providerName: string | null;
  notes: string | null;
}> {
  const errors: Record<string, string> = {};

  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (!name || name.length < 2 || name.length > 80) {
    errors.name = 'Bill name must be between 2 and 80 characters.';
  }

  const category = typeof input.category === 'string' ? input.category : '';
  if (!BILL_CATEGORIES.includes(category as BillCategory)) {
    errors.category = 'Select a valid bill category.';
  }

  const currency = typeof input.currency === 'string' ? input.currency.toUpperCase() : 'INR';
  if (!SUPPORTED_CURRENCIES.some((c) => c.code === currency)) {
    errors.currency = 'Select a supported currency.';
  }

  let amountCents = 0;
  const rawAmount = typeof input.amount === 'string' ? Number(input.amount) : Number(input.amount);
  if (!Number.isFinite(rawAmount) || rawAmount <= 0 || rawAmount > 10000000) {
    errors.amount = 'Enter a valid amount greater than 0.';
  } else {
    amountCents = toMinorUnits(rawAmount, currency);
  }

  const dueDate = typeof input.dueDate === 'string' ? input.dueDate.trim() : '';
  if (!isValidYmd(dueDate)) {
    errors.dueDate = 'Enter a valid due date (YYYY-MM-DD).';
  }

  const recurrence = typeof input.recurrence === 'string' ? input.recurrence : 'monthly';
  if (!RECURRENCE_OPTIONS.some((r) => r.value === recurrence)) {
    errors.recurrence = 'Select a valid recurrence frequency.';
  }

  const reminderDaysRaw =
    input.reminderDaysBefore === undefined || input.reminderDaysBefore === null
      ? 3
      : Number(input.reminderDaysBefore);
  if (!Number.isInteger(reminderDaysRaw) || reminderDaysRaw < 0 || reminderDaysRaw > 30) {
    errors.reminderDaysBefore = 'Reminder lead time must be between 0 and 30 days.';
  }

  const providerName =
    typeof input.providerName === 'string' && input.providerName.trim().length > 0
      ? input.providerName.trim().slice(0, 80)
      : null;

  const notes =
    typeof input.notes === 'string' && input.notes.trim().length > 0
      ? input.notes.trim().slice(0, 500)
      : null;

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  const anchorDay = Number(dueDate.split('-')[2]);

  return {
    ok: true,
    errors: {},
    data: {
      name,
      category: category as BillCategory,
      amountCents,
      currency,
      dueDate,
      recurrence: recurrence as RecurrenceType,
      anchorDay,
      reminderDaysBefore: reminderDaysRaw,
      providerName,
      notes,
    },
  };
}

export function validateSubscriptionPayload(input: {
  serviceName?: unknown;
  category?: unknown;
  amount?: unknown;
  currency?: unknown;
  billingCycle?: unknown;
  nextRenewalDate?: unknown;
  reminderDaysBefore?: unknown;
  status?: unknown;
  cancellationNotes?: unknown;
  cancellationUrl?: unknown;
  notes?: unknown;
}): ValidationResult<{
  serviceName: string;
  category: string;
  amountCents: number;
  currency: string;
  billingCycle: SubscriptionCycle;
  nextRenewalDate: string;
  anchorDay: number;
  reminderDaysBefore: number;
  status: 'active' | 'cancel_planned' | 'cancelled';
  cancellationNotes: string | null;
  cancellationUrl: string | null;
  notes: string | null;
}> {
  const errors: Record<string, string> = {};

  const serviceName = typeof input.serviceName === 'string' ? input.serviceName.trim() : '';
  if (!serviceName || serviceName.length < 2 || serviceName.length > 80) {
    errors.serviceName = 'Service name must be between 2 and 80 characters.';
  }

  const category = typeof input.category === 'string' && input.category.trim() ? input.category.trim() : 'Streaming';
  const currency = typeof input.currency === 'string' ? input.currency.toUpperCase() : 'INR';
  if (!SUPPORTED_CURRENCIES.some((c) => c.code === currency)) {
    errors.currency = 'Select a supported currency.';
  }

  let amountCents = 0;
  const rawAmount = typeof input.amount === 'string' ? Number(input.amount) : Number(input.amount);
  if (!Number.isFinite(rawAmount) || rawAmount <= 0 || rawAmount > 10000000) {
    errors.amount = 'Enter a valid amount greater than 0.';
  } else {
    amountCents = toMinorUnits(rawAmount, currency);
  }

  const billingCycle = typeof input.billingCycle === 'string' ? input.billingCycle : 'monthly';
  if (!SUBSCRIPTION_CYCLES.some((c) => c.value === billingCycle)) {
    errors.billingCycle = 'Select a valid billing cycle.';
  }

  const nextRenewalDate =
    typeof input.nextRenewalDate === 'string' ? input.nextRenewalDate.trim() : '';
  if (!isValidYmd(nextRenewalDate)) {
    errors.nextRenewalDate = 'Enter a valid renewal date (YYYY-MM-DD).';
  }

  const reminderDaysRaw =
    input.reminderDaysBefore === undefined || input.reminderDaysBefore === null
      ? 3
      : Number(input.reminderDaysBefore);
  if (!Number.isInteger(reminderDaysRaw) || reminderDaysRaw < 0 || reminderDaysRaw > 30) {
    errors.reminderDaysBefore = 'Reminder days must be between 0 and 30.';
  }

  const statusRaw = typeof input.status === 'string' ? input.status : 'active';
  const status =
    statusRaw === 'cancel_planned' || statusRaw === 'cancelled' ? statusRaw : 'active';

  let cancellationUrl: string | null = null;
  if (typeof input.cancellationUrl === 'string' && input.cancellationUrl.trim().length > 0) {
    const rawUrl = input.cancellationUrl.trim();
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        errors.cancellationUrl = 'Cancellation URL must start with https:// or http://.';
      } else {
        cancellationUrl = parsed.toString();
      }
    } catch {
      errors.cancellationUrl = 'Enter a valid URL starting with https:// or http://.';
    }
  }

  const cancellationNotes =
    typeof input.cancellationNotes === 'string' && input.cancellationNotes.trim().length > 0
      ? input.cancellationNotes.trim().slice(0, 300)
      : null;

  const notes =
    typeof input.notes === 'string' && input.notes.trim().length > 0
      ? input.notes.trim().slice(0, 500)
      : null;

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    errors: {},
    data: {
      serviceName,
      category,
      amountCents,
      currency,
      billingCycle: billingCycle as SubscriptionCycle,
      nextRenewalDate,
      anchorDay: Number(nextRenewalDate.split('-')[2]),
      reminderDaysBefore: reminderDaysRaw,
      status,
      cancellationNotes,
      cancellationUrl,
      notes,
    },
  };
}
