export const BILL_CATEGORIES = [
  'Electricity',
  'Internet',
  'Mobile',
  'Rent',
  'Streaming',
  'Insurance',
  'Water',
  'Other',
] as const;

export type BillCategory = (typeof BILL_CATEGORIES)[number];

export const RECURRENCE_OPTIONS = [
  { value: 'one_time', label: 'One-time' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'quarterly', label: 'Quarterly' },
  { value: 'yearly', label: 'Yearly' },
] as const;

export type RecurrenceType = (typeof RECURRENCE_OPTIONS)[number]['value'];

export const SUBSCRIPTION_CYCLES = [
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'quarterly', label: 'Quarterly' },
  { value: 'yearly', label: 'Yearly' },
] as const;

export type SubscriptionCycle = (typeof SUBSCRIPTION_CYCLES)[number]['value'];

export const SUPPORTED_CURRENCIES = [
  { code: 'INR', symbol: '₹', name: 'Indian Rupee', minorDigits: 2 },
  { code: 'USD', symbol: '$', name: 'US Dollar', minorDigits: 2 },
  { code: 'EUR', symbol: '€', name: 'Euro', minorDigits: 2 },
  { code: 'GBP', symbol: '£', name: 'British Pound', minorDigits: 2 },
  { code: 'AED', symbol: 'AED ', name: 'UAE Dirham', minorDigits: 2 },
  { code: 'SGD', symbol: 'S$', name: 'Singapore Dollar', minorDigits: 2 },
  { code: 'CAD', symbol: 'C$', name: 'Canadian Dollar', minorDigits: 2 },
  { code: 'AUD', symbol: 'A$', name: 'Australian Dollar', minorDigits: 2 },
  { code: 'JPY', symbol: '¥', name: 'Japanese Yen', minorDigits: 0 },
] as const;

export type CurrencyCode = (typeof SUPPORTED_CURRENCIES)[number]['code'];

export const COMMON_TIMEZONES = [
  'Asia/Kolkata',
  'UTC',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Dubai',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Australia/Sydney',
] as const;

export const PAYMENT_METHODS = [
  'UPI',
  'Bank Transfer',
  'Card (Manual Log)',
  'Auto-Debit',
  'Cash',
  'Other',
] as const;

export const FREE_PLAN_LIMITS = {
  maxActiveBills: 5,
  maxActiveSubscriptions: 2,
  allowCustomReminderDays: false,
  allowExportReports: false,
  allowAdvancedAnalytics: false,
} as const;

export const PLANS = {
  free: {
    id: 'free',
    name: 'Free',
    audience: 'For personal essentials',
    priceInr: 0,
    cadence: 'Forever free',
    maxActiveBills: 5,
    maxActiveSubscriptions: 2,
  },
  premium_monthly: {
    id: 'premium_monthly',
    name: 'Premium Monthly',
    audience: 'For active households',
    priceInr: 39,
    cadence: '₹39 / month',
    maxActiveBills: null,
    maxActiveSubscriptions: null,
  },
  premium_yearly: {
    id: 'premium_yearly',
    name: 'Premium Yearly',
    audience: 'Best value · Save 36%',
    priceInr: 299,
    cadence: '₹299 / year',
    maxActiveBills: null,
    maxActiveSubscriptions: null,
  },
} as const;

export type PlanId = keyof typeof PLANS;
