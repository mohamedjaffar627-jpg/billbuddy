import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const profiles = pgTable(
  'profiles',
  {
    uid: text('uid').primaryKey(),
    email: text('email').notNull().unique(),
    displayName: text('display_name'),
    currency: text('currency').notNull().default('INR'),
    timezone: text('timezone').notNull().default('Asia/Kolkata'),
    theme: text('theme').notNull().default('light'),
    onboardingCompleted: boolean('onboarding_completed').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('profiles_email_idx').on(table.email)],
);

export const authCredentials = pgTable('auth_credentials', {
  uid: text('uid')
    .primaryKey()
    .references(() => profiles.uid, { onDelete: 'cascade' }),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  resetTokenHash: text('reset_token_hash'),
  resetTokenExpiresAt: timestamp('reset_token_expires_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const bills = pgTable(
  'bills',
  {
    id: serial('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => profiles.uid, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    category: text('category').notNull(),
    amountCents: integer('amount_cents').notNull(),
    currency: text('currency').notNull().default('INR'),
    dueDate: text('due_date').notNull(), // YYYY-MM-DD in user's calendar
    recurrence: text('recurrence').notNull().default('monthly'),
    anchorDay: integer('anchor_day'),
    status: text('status').notNull().default('unpaid'), // unpaid | paid
    reminderDaysBefore: integer('reminder_days_before').notNull().default(3),
    providerName: text('provider_name'),
    notes: text('notes'),
    parentBillId: integer('parent_bill_id'),
    idempotencyKey: text('idempotency_key'),
    isDeleted: boolean('is_deleted').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('bills_user_due_idx').on(table.userId, table.dueDate),
    index('bills_user_status_idx').on(table.userId, table.status, table.isDeleted),
    uniqueIndex('bills_user_idempotency_idx').on(table.userId, table.idempotencyKey),
  ],
);

export const paymentRecords = pgTable(
  'payment_records',
  {
    id: serial('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => profiles.uid, { onDelete: 'cascade' }),
    billId: integer('bill_id').references(() => bills.id, { onDelete: 'set null' }),
    billNameSnapshot: text('bill_name_snapshot').notNull(),
    categorySnapshot: text('category_snapshot').notNull(),
    dueDateSnapshot: text('due_date_snapshot').notNull(),
    amountCents: integer('amount_cents').notNull(),
    currency: text('currency').notNull().default('INR'),
    paidAt: timestamp('paid_at', { withTimezone: true }).defaultNow().notNull(),
    paymentMethod: text('payment_method'),
    transactionRef: text('transaction_ref'),
    notes: text('notes'),
    idempotencyKey: text('idempotency_key'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('payment_records_user_paid_idx').on(table.userId, table.paidAt),
    uniqueIndex('payment_records_bill_unique_idx').on(table.userId, table.billId),
  ],
);

export const subscriptions = pgTable(
  'subscriptions',
  {
    id: serial('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => profiles.uid, { onDelete: 'cascade' }),
    serviceName: text('service_name').notNull(),
    category: text('category').notNull().default('Streaming'),
    amountCents: integer('amount_cents').notNull(),
    currency: text('currency').notNull().default('INR'),
    billingCycle: text('billing_cycle').notNull().default('monthly'),
    nextRenewalDate: text('next_renewal_date').notNull(), // YYYY-MM-DD
    anchorDay: integer('anchor_day'),
    reminderDaysBefore: integer('reminder_days_before').notNull().default(3),
    status: text('status').notNull().default('active'), // active | cancel_planned | cancelled
    cancellationNotes: text('cancellation_notes'),
    cancellationUrl: text('cancellation_url'),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('subscriptions_user_renewal_idx').on(table.userId, table.nextRenewalDate)],
);

export const notificationPreferences = pgTable('notification_preferences', {
  userId: text('user_id')
    .primaryKey()
    .references(() => profiles.uid, { onDelete: 'cascade' }),
  inAppEnabled: boolean('in_app_enabled').notNull().default(true),
  emailEnabled: boolean('email_enabled').notNull().default(false),
  pushEnabled: boolean('push_enabled').notNull().default(false),
  defaultReminderDays: integer('default_reminder_days').notNull().default(3),
  dueTodayAlert: boolean('due_today_alert').notNull().default(true),
  overdueAlert: boolean('overdue_alert').notNull().default(true),
  subscriptionRenewalAlert: boolean('subscription_renewal_alert').notNull().default(true),
  quietHoursStart: text('quiet_hours_start'),
  quietHoursEnd: text('quiet_hours_end'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const notificationLogs = pgTable(
  'notification_logs',
  {
    id: serial('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => profiles.uid, { onDelete: 'cascade' }),
    billId: integer('bill_id').references(() => bills.id, { onDelete: 'set null' }),
    subscriptionId: integer('subscription_id').references(() => subscriptions.id, {
      onDelete: 'set null',
    }),
    alertType: text('alert_type').notNull(), // upcoming | due_today | overdue | renewal
    channel: text('channel').notNull().default('in_app'),
    title: text('title').notNull(),
    message: text('message').notNull(),
    status: text('status').notNull().default('unread'), // unread | read | dismissed | failed
    dedupeKey: text('dedupe_key').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('notification_logs_user_created_idx').on(table.userId, table.createdAt),
    uniqueIndex('notification_logs_user_dedupe_idx').on(table.userId, table.dedupeKey),
  ],
);

export const userEntitlements = pgTable('user_entitlements', {
  userId: text('user_id')
    .primaryKey()
    .references(() => profiles.uid, { onDelete: 'cascade' }),
  plan: text('plan').notNull().default('free'), // free | premium_monthly | premium_yearly
  status: text('status').notNull().default('active'), // active | cancelled | expired
  provider: text('provider').notNull().default('none'), // none | razorpay | stripe | demo_preview
  providerSubscriptionId: text('provider_subscription_id'),
  providerPaymentId: text('provider_payment_id'),
  isDemoMode: boolean('is_demo_mode').notNull().default(false),
  currentPeriodStart: timestamp('current_period_start', { withTimezone: true }),
  currentPeriodEnd: timestamp('current_period_end', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const profilesRelations = relations(profiles, ({ many, one }) => ({
  bills: many(bills),
  paymentRecords: many(paymentRecords),
  subscriptions: many(subscriptions),
  notificationPreferences: one(notificationPreferences, {
    fields: [profiles.uid],
    references: [notificationPreferences.userId],
  }),
  notificationLogs: many(notificationLogs),
  entitlement: one(userEntitlements, {
    fields: [profiles.uid],
    references: [userEntitlements.userId],
  }),
}));

export const billsRelations = relations(bills, ({ one, many }) => ({
  profile: one(profiles, {
    fields: [bills.userId],
    references: [profiles.uid],
  }),
  paymentRecords: many(paymentRecords),
}));

export const paymentRecordsRelations = relations(paymentRecords, ({ one }) => ({
  profile: one(profiles, {
    fields: [paymentRecords.userId],
    references: [profiles.uid],
  }),
  bill: one(bills, {
    fields: [paymentRecords.billId],
    references: [bills.id],
  }),
}));

export const subscriptionsRelations = relations(subscriptions, ({ one }) => ({
  profile: one(profiles, {
    fields: [subscriptions.userId],
    references: [profiles.uid],
  }),
}));
