import type { PlanId } from '../shared/constants.ts';

export interface Profile {
  uid: string;
  email: string;
  displayName: string | null;
  currency: string;
  timezone: string;
  theme: 'light' | 'dark';
  onboardingCompleted: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Bill {
  id: number;
  userId: string;
  name: string;
  category: string;
  amountCents: number;
  currency: string;
  dueDate: string;
  recurrence: 'one_time' | 'weekly' | 'monthly' | 'quarterly' | 'yearly';
  anchorDay: number | null;
  status: 'unpaid' | 'paid';
  reminderDaysBefore: number;
  providerName: string | null;
  notes: string | null;
  parentBillId: number | null;
  isDeleted: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentRecord {
  id: number;
  userId: string;
  billId: number | null;
  billNameSnapshot: string;
  categorySnapshot: string;
  dueDateSnapshot: string;
  amountCents: number;
  currency: string;
  paidAt: string;
  paymentMethod: string | null;
  transactionRef: string | null;
  notes: string | null;
  createdAt: string;
}

export interface SubscriptionItem {
  id: number;
  userId: string;
  serviceName: string;
  category: string;
  amountCents: number;
  currency: string;
  billingCycle: 'weekly' | 'monthly' | 'quarterly' | 'yearly';
  nextRenewalDate: string;
  anchorDay: number | null;
  reminderDaysBefore: number;
  status: 'active' | 'cancel_planned' | 'cancelled';
  cancellationNotes: string | null;
  cancellationUrl: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationPref {
  userId: string;
  inAppEnabled: boolean;
  emailEnabled: boolean;
  pushEnabled: boolean;
  defaultReminderDays: number;
  dueTodayAlert: boolean;
  overdueAlert: boolean;
  subscriptionRenewalAlert: boolean;
  updatedAt: string;
}

export interface NotificationLogItem {
  id: number;
  userId: string;
  billId: number | null;
  subscriptionId: number | null;
  alertType: 'upcoming' | 'due_today' | 'overdue' | 'renewal';
  channel: string;
  title: string;
  message: string;
  status: 'unread' | 'read' | 'dismissed' | 'failed';
  createdAt: string;
}

export interface EffectiveEntitlement {
  plan: PlanId;
  isPremium: boolean;
  status: string;
  provider: string;
  isDemoMode: boolean;
  currentPeriodEnd: string | null;
  limits: {
    maxActiveBills: number | null;
    maxActiveSubscriptions: number | null;
    allowCustomReminderDays: boolean;
    allowExportReports: boolean;
    allowAdvancedAnalytics: boolean;
  };
}

export interface PaymentGatewayStatus {
  provider: 'razorpay' | 'demo';
  configured: boolean;
  razorpayKeyId: string | null;
}

export interface WorkspaceSnapshot {
  profile: Profile;
  notificationPreferences: NotificationPref;
  notifications: NotificationLogItem[];
  bills: Bill[];
  paymentRecords: PaymentRecord[];
  subscriptions: SubscriptionItem[];
  entitlement: EffectiveEntitlement;
  paymentStatus: PaymentGatewayStatus;
  emailConfigured: boolean;
}
