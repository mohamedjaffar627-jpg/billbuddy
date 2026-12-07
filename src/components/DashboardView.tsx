import React, { useMemo } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  Plus,
  ReceiptText,
} from 'lucide-react';
import {
  calculateMonthlySummary,
  daysBetweenDates,
  formatDueDate,
  formatMoney,
  formatTimestampInTimezone,
  getTodayInTimezone,
  getYmdInTimezone,
} from '../shared/dateAndFinance.ts';
import type { Bill, NotificationLogItem, PaymentRecord, Profile } from '../types/billbuddy.ts';

interface DashboardViewProps {
  profile: Profile;
  bills: Bill[];
  paymentRecords: PaymentRecord[];
  notifications?: NotificationLogItem[];
  onQuickAddBill: () => void;
  onMarkPaid: (bill: Bill) => void;
  onDismissNotification?: (id: number) => void;
  onNavigate: (tab: 'bills' | 'analytics' | 'history' | 'subscriptions' | 'notifications') => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  profile,
  bills,
  paymentRecords,
  notifications = [],
  onQuickAddBill,
  onMarkPaid,
  onDismissNotification,
  onNavigate,
}) => {
  const todayYmd = getTodayInTimezone(profile.timezone);
  const summary = useMemo(
    () => calculateMonthlySummary(bills, paymentRecords, profile.timezone, profile.currency),
    [bills, paymentRecords, profile.timezone, profile.currency],
  );

  // Last 6 months spending from real stored payment_records
  const monthlySeries = useMemo(() => {
    const [curYear, curMonth] = todayYmd.split('-').map(Number);
    const months: Array<{ key: string; label: string; totalMinor: number }> = [];

    for (let offset = 5; offset >= 0; offset--) {
      const totalMonths = curYear * 12 + (curMonth - 1) - offset;
      const y = Math.floor(totalMonths / 12);
      const m = ((totalMonths % 12) + 12) % 12 + 1;
      const key = `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}`;
      const label = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' }).format(
        new Date(Date.UTC(y, m - 1, 1)),
      );
      months.push({ key, label, totalMinor: 0 });
    }

    for (const p of paymentRecords) {
      if (p.currency !== profile.currency) continue;
      const paidYmd = getYmdInTimezone(p.paidAt, profile.timezone);
      const monthKey = paidYmd.slice(0, 7);
      const target = months.find((item) => item.key === monthKey);
      if (target) {
        target.totalMinor += p.amountCents;
      }
    }

    const maxMinor = Math.max(...months.map((m) => m.totalMinor), 1);
    return { months, maxMinor };
  }, [paymentRecords, profile.currency, profile.timezone, todayYmd]);

  // Category breakdown from current month bills + payments
  const categoryBreakdown = useMemo(() => {
    const totals = new Map<string, number>();
    const monthPrefix = todayYmd.slice(0, 7);

    for (const b of bills) {
      if (b.isDeleted || b.currency !== profile.currency) continue;
      if (b.dueDate.startsWith(monthPrefix)) {
        totals.set(b.category, (totals.get(b.category) ?? 0) + b.amountCents);
      }
    }

    if (totals.size === 0) {
      for (const p of paymentRecords) {
        if (p.currency !== profile.currency) continue;
        totals.set(p.categorySnapshot, (totals.get(p.categorySnapshot) ?? 0) + p.amountCents);
      }
    }

    const entries = Array.from(totals.entries())
      .map(([category, totalMinor]) => ({ category, totalMinor }))
      .sort((a, b) => b.totalMinor - a.totalMinor);
    const grandTotal = entries.reduce((acc, item) => acc + item.totalMinor, 0);

    return { entries, grandTotal };
  }, [bills, paymentRecords, profile.currency, todayYmd]);

  const upcomingUnpaid = useMemo(() => {
    return bills
      .filter((b) => !b.isDeleted && b.status === 'unpaid')
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
      .slice(0, 5);
  }, [bills]);

  const recentPayments = useMemo(() => paymentRecords.slice(0, 5), [paymentRecords]);

  return (
    <div className="space-y-6">
      {/* Header action strip */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Monthly Overview
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Showing totals in {profile.currency} · Timezone {profile.timezone}
          </p>
        </div>
        <button
          type="button"
          onClick={onQuickAddBill}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Quick Add Bill
        </button>
      </div>

      {/* In-app reminders strip (works without external email/push API keys) */}
      {(() => {
        const unread = notifications.filter((n) => n.status === 'unread').slice(0, 3);
        if (unread.length === 0) return null;
        return (
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
              <span className="text-xs font-semibold text-slate-900 dark:text-white">
                In-App Reminders ({notifications.filter((n) => n.status === 'unread').length})
              </span>
              <button
                type="button"
                onClick={() => onNavigate('notifications')}
                className="text-xs font-medium text-emerald-700 hover:underline dark:text-emerald-400"
              >
                Manage reminders
              </button>
            </div>
            <div className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
              {unread.map((alert) => (
                <div
                  key={alert.id}
                  className="flex items-center justify-between gap-3 py-2 first:pt-1 last:pb-0"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 dark:text-white">
                      <span
                        className={
                          alert.alertType === 'overdue'
                            ? 'text-red-600 dark:text-red-400'
                            : alert.alertType === 'due_today'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                        }
                      >
                        {alert.alertType.replace('_', ' ').toUpperCase()}
                      </span>
                      <span aria-hidden="true"> · </span>
                      <span>{alert.title}</span>
                    </p>
                    <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                      {alert.message}
                    </p>
                  </div>
                  {onDismissNotification && (
                    <button
                      type="button"
                      onClick={() => onDismissNotification(alert.id)}
                      className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      Dismiss
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        );
      })()}

      {/* 4-column KPI summary */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Total Upcoming Bills</span>
            <Clock className="h-4 w-4 text-slate-400" />
          </div>
          <p className="mt-2.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {formatMoney(summary.totalUpcomingMinor, profile.currency)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            {summary.upcomingCount} unpaid scheduled · {summary.dueTodayCount} due today
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Total Due This Month</span>
            <CalendarCheck2 className="h-4 w-4 text-slate-400" />
          </div>
          <p className="mt-2.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {formatMoney(summary.dueThisMonthMinor, profile.currency)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            {summary.dueThisMonthCount} bill{summary.dueThisMonthCount === 1 ? '' : 's'} in{' '}
            {summary.monthPrefix}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-emerald-700 dark:text-emerald-400">
            <span>Paid This Month</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="mt-2.5 font-mono text-2xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
            {formatMoney(summary.paidThisMonthMinor, profile.currency)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            {summary.paidThisMonthCount} payment{summary.paidThisMonthCount === 1 ? '' : 's'}{' '}
            recorded
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div
            className={`flex items-center justify-between text-xs font-medium ${
              summary.overdueCount > 0
                ? 'text-red-700 dark:text-red-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <span>Overdue Payments</span>
            <AlertCircle
              className={`h-4 w-4 ${
                summary.overdueCount > 0 ? 'text-red-600 dark:text-red-400' : 'text-slate-400'
              }`}
            />
          </div>
          <p
            className={`mt-2.5 font-mono text-2xl font-semibold tabular-nums ${
              summary.overdueCount > 0
                ? 'text-red-600 dark:text-red-400'
                : 'text-slate-900 dark:text-white'
            }`}
          >
            {formatMoney(summary.overdueMinor, profile.currency)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            {summary.overdueCount > 0
              ? `${summary.overdueCount} overdue bill${summary.overdueCount === 1 ? '' : 's'} need attention`
              : 'All due dates on track'}
          </p>
        </div>
      </div>

      {/* Spending chart + Category breakdown */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-2 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Monthly Paid Spending (6 Months)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Calculated directly from recorded payments in {profile.currency}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('analytics')}
              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline dark:text-emerald-400"
            >
              Full analytics
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {paymentRecords.length === 0 ? (
            <div className="mt-6 flex h-48 flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 p-4 text-center dark:border-slate-800">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                No payment records yet
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Mark a bill as paid to see your monthly spending history.
              </p>
            </div>
          ) : (
            <div className="mt-6 grid grid-cols-6 items-end gap-3 h-48 pt-6">
              {monthlySeries.months.map((m) => {
                const pct = Math.max(
                  m.totalMinor > 0 ? Math.round((m.totalMinor / monthlySeries.maxMinor) * 100) : 0,
                  m.totalMinor > 0 ? 8 : 2,
                );
                return (
                  <div key={m.key} className="flex h-full flex-col items-center justify-end gap-2">
                    <span className="font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-300">
                      {m.totalMinor > 0 ? formatMoney(m.totalMinor, profile.currency) : '—'}
                    </span>
                    <div className="flex w-full max-w-[44px] flex-1 items-end">
                      <div
                        className={`w-full rounded-t-md transition-all ${
                          m.totalMinor > 0
                            ? 'bg-emerald-600 dark:bg-emerald-500'
                            : 'bg-slate-100 dark:bg-slate-800'
                        }`}
                        style={{ height: `${pct}%` }}
                        title={`${m.label}: ${formatMoney(m.totalMinor, profile.currency)}`}
                      />
                    </div>
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      {m.label}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Category Breakdown
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            This month&apos;s scheduled & paid share
          </p>

          {categoryBreakdown.entries.length === 0 ? (
            <div className="mt-6 flex h-44 flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 p-4 text-center dark:border-slate-800">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                No categories yet
              </p>
              <button
                type="button"
                onClick={onQuickAddBill}
                className="mt-3 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Add first bill
              </button>
            </div>
          ) : (
            <div className="mt-5 space-y-4">
              {categoryBreakdown.entries.slice(0, 5).map((item) => {
                const pct =
                  categoryBreakdown.grandTotal > 0
                    ? Math.round((item.totalMinor / categoryBreakdown.grandTotal) * 100)
                    : 0;
                return (
                  <div key={item.category}>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-700 dark:text-slate-200">
                        {item.category}
                      </span>
                      <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {formatMoney(item.totalMinor, profile.currency)} · {pct}%
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className="h-full rounded-full bg-emerald-600 dark:bg-emerald-500"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Upcoming payment cards + Recent payment activity */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Upcoming & Due Payments
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('bills')}
              className="text-xs font-medium text-emerald-700 hover:underline dark:text-emerald-400"
            >
              View all bills
            </button>
          </div>

          {upcomingUnpaid.length === 0 ? (
            <div className="mt-5 rounded-lg border border-dashed border-slate-200 p-6 text-center dark:border-slate-800">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                No unpaid bills scheduled
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Add electricity, rent, internet, or insurance bills to track upcoming due dates.
              </p>
              <button
                type="button"
                onClick={onQuickAddBill}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Bill
              </button>
            </div>
          ) : (
            <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
              {upcomingUnpaid.map((bill) => {
                const diff = daysBetweenDates(todayYmd, bill.dueDate);
                const statusLabel =
                  diff < 0
                    ? `Overdue by ${Math.abs(diff)}d`
                    : diff === 0
                      ? 'Due today'
                      : `Due in ${diff}d`;

                return (
                  <div
                    key={bill.id}
                    className="flex flex-col gap-3 py-3.5 first:pt-1 last:pb-1 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                        {bill.name}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        <span>{bill.category}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{formatDueDate(bill.dueDate)}</span>
                        <span aria-hidden="true"> · </span>
                        <span
                          className={
                            diff < 0
                              ? 'font-medium text-red-600 dark:text-red-400'
                              : diff === 0
                                ? 'font-medium text-amber-600 dark:text-amber-400'
                                : 'text-slate-600 dark:text-slate-300'
                          }
                        >
                          {statusLabel}
                        </span>
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-3 sm:justify-end">
                      <span className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-white">
                        {formatMoney(bill.amountCents, bill.currency)}
                      </span>
                      <button
                        type="button"
                        onClick={() => onMarkPaid(bill)}
                        className="min-h-[38px] rounded-lg border border-emerald-600 px-3 py-1.5 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-50 whitespace-nowrap shrink-0 dark:border-emerald-500 dark:text-emerald-400 dark:hover:bg-emerald-950/50"
                      >
                        Mark Paid
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Recent Payment Activity
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="text-xs font-medium text-emerald-700 hover:underline dark:text-emerald-400"
            >
              Full history
            </button>
          </div>

          {recentPayments.length === 0 ? (
            <div className="mt-5 rounded-lg border border-dashed border-slate-200 p-6 text-center dark:border-slate-800">
              <ReceiptText className="mx-auto h-6 w-6 text-slate-400" />
              <p className="mt-2 text-sm font-medium text-slate-700 dark:text-slate-300">
                No recorded payments yet
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Completed bill and subscription payments appear here as an audit log.
              </p>
            </div>
          ) : (
            <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
              {recentPayments.map((payment) => (
                <div key={payment.id} className="flex items-center justify-between gap-4 py-3.5 first:pt-1 last:pb-1">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900 dark:text-white">
                      {payment.billNameSnapshot}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      <span>{payment.categorySnapshot}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{formatTimestampInTimezone(payment.paidAt, profile.timezone, false)}</span>
                      {payment.paymentMethod && (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span>{payment.paymentMethod}</span>
                        </>
                      )}
                    </p>
                  </div>
                  <span className="font-mono text-sm font-semibold tabular-nums text-emerald-700 dark:text-emerald-400 shrink-0">
                    {formatMoney(payment.amountCents, payment.currency)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
