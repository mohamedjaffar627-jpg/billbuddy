import React, { useMemo, useState } from 'react';
import { Download, Lock } from 'lucide-react';
import {
  addDaysToYmd,
  calculateMonthlySummary,
  formatMoney,
  getTodayInTimezone,
  getYmdInTimezone,
} from '../shared/dateAndFinance.ts';
import type { Bill, EffectiveEntitlement, PaymentRecord, Profile } from '../types/billbuddy.ts';

interface AnalyticsViewProps {
  profile: Profile;
  bills: Bill[];
  paymentRecords: PaymentRecord[];
  entitlement: EffectiveEntitlement;
  onExportCsv: () => Promise<void>;
  onOpenPricing: () => void;
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({
  profile,
  bills,
  paymentRecords,
  entitlement,
  onExportCsv,
  onOpenPricing,
}) => {
  const [granularity, setGranularity] = useState<'monthly' | 'weekly' | 'yearly'>('monthly');
  const [exporting, setExporting] = useState(false);

  const todayYmd = getTodayInTimezone(profile.timezone);
  const summary = useMemo(
    () => calculateMonthlySummary(bills, paymentRecords, profile.timezone, profile.currency),
    [bills, paymentRecords, profile.timezone, profile.currency],
  );

  // Paid vs Unpaid for current month
  const paidVsUnpaid = useMemo(() => {
    const paid = summary.paidThisMonthMinor;
    const unpaid = bills
      .filter(
        (b) =>
          !b.isDeleted &&
          b.currency === profile.currency &&
          b.status === 'unpaid' &&
          b.dueDate.startsWith(summary.monthPrefix),
      )
      .reduce((acc, b) => acc + b.amountCents, 0);
    const total = paid + unpaid;
    const paidPct = total > 0 ? Math.round((paid / total) * 100) : 0;
    return { paid, unpaid, total, paidPct };
  }, [bills, profile.currency, summary]);

  // Previous month vs Current month comparison
  const monthComparison = useMemo(() => {
    const [y, m] = todayYmd.split('-').map(Number);
    const prevTotalMonths = y * 12 + (m - 1) - 1;
    const py = Math.floor(prevTotalMonths / 12);
    const pm = ((prevTotalMonths % 12) + 12) % 12 + 1;
    const prevPrefix = `${String(py).padStart(4, '0')}-${String(pm).padStart(2, '0')}`;

    const prevPaidMinor = paymentRecords
      .filter(
        (p) =>
          p.currency === profile.currency &&
          getYmdInTimezone(p.paidAt, profile.timezone).startsWith(prevPrefix),
      )
      .reduce((acc, p) => acc + p.amountCents, 0);

    const curPaidMinor = summary.paidThisMonthMinor;
    const diffMinor = curPaidMinor - prevPaidMinor;
    const pctChange =
      prevPaidMinor > 0 ? Math.round((diffMinor / prevPaidMinor) * 100) : null;

    return { prevPrefix, prevPaidMinor, curPaidMinor, diffMinor, pctChange };
  }, [paymentRecords, profile.currency, profile.timezone, summary.paidThisMonthMinor, todayYmd]);

  // Period series based on granularity
  const periodSeries = useMemo(() => {
    if (granularity === 'weekly') {
      // Last 4 rolling 7-day windows
      const weeks = [3, 2, 1, 0].map((wIdx) => {
        const endYmd = addDaysToYmd(todayYmd, -(wIdx * 7));
        const startYmd = addDaysToYmd(endYmd, -6);
        const totalMinor = paymentRecords
          .filter((p) => {
            if (p.currency !== profile.currency) return false;
            const ymd = getYmdInTimezone(p.paidAt, profile.timezone);
            return ymd >= startYmd && ymd <= endYmd;
          })
          .reduce((acc, p) => acc + p.amountCents, 0);
        return {
          key: `${startYmd}..${endYmd}`,
          label: `${startYmd.slice(5)} to ${endYmd.slice(5)}`,
          totalMinor,
        };
      });
      return weeks;
    }

    if (granularity === 'yearly') {
      const curYear = Number(todayYmd.slice(0, 4));
      const years = [curYear - 2, curYear - 1, curYear].map((yr) => {
        const prefix = String(yr);
        const totalMinor = paymentRecords
          .filter(
            (p) =>
              p.currency === profile.currency &&
              getYmdInTimezone(p.paidAt, profile.timezone).startsWith(prefix),
          )
          .reduce((acc, p) => acc + p.amountCents, 0);
        return { key: prefix, label: prefix, totalMinor };
      });
      return years;
    }

    // Monthly (last 6 months)
    const [curY, curM] = todayYmd.split('-').map(Number);
    const items: Array<{ key: string; label: string; totalMinor: number }> = [];
    for (let offset = 5; offset >= 0; offset--) {
      const tot = curY * 12 + (curM - 1) - offset;
      const y = Math.floor(tot / 12);
      const m = ((tot % 12) + 12) % 12 + 1;
      const key = `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}`;
      const label = new Intl.DateTimeFormat('en-US', {
        month: 'short',
        year: '2-digit',
        timeZone: 'UTC',
      }).format(new Date(Date.UTC(y, m - 1, 1)));
      const totalMinor = paymentRecords
        .filter(
          (p) =>
            p.currency === profile.currency &&
            getYmdInTimezone(p.paidAt, profile.timezone).startsWith(key),
        )
        .reduce((acc, p) => acc + p.amountCents, 0);
      items.push({ key, label, totalMinor });
    }
    return items;
  }, [granularity, paymentRecords, profile.currency, profile.timezone, todayYmd]);

  const maxPeriodMinor = Math.max(...periodSeries.map((s) => s.totalMinor), 1);

  // Category-wise spending across all recorded payments
  const categoryTotals = useMemo(() => {
    const map = new Map<string, { paidMinor: number; count: number }>();
    for (const p of paymentRecords) {
      if (p.currency !== profile.currency) continue;
      const prev = map.get(p.categorySnapshot) ?? { paidMinor: 0, count: 0 };
      map.set(p.categorySnapshot, {
        paidMinor: prev.paidMinor + p.amountCents,
        count: prev.count + 1,
      });
    }
    return Array.from(map.entries())
      .map(([category, info]) => ({ category, ...info }))
      .sort((a, b) => b.paidMinor - a.paidMinor);
  }, [paymentRecords, profile.currency]);

  const totalCategoryMinor = categoryTotals.reduce((acc, c) => acc + c.paidMinor, 0);

  const handleExport = async () => {
    if (!entitlement.limits.allowExportReports) {
      onOpenPricing();
      return;
    }
    setExporting(true);
    try {
      await onExportCsv();
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Expense Analytics
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            All metrics calculated strictly from your stored bills and payment records ({profile.currency})
          </p>
        </div>

        <button
          type="button"
          onClick={handleExport}
          disabled={exporting}
          className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
        >
          {entitlement.limits.allowExportReports ? (
            <Download className="h-4 w-4 text-emerald-600" />
          ) : (
            <Lock className="h-4 w-4 text-slate-400" />
          )}
          {exporting
            ? 'Exporting...'
            : entitlement.limits.allowExportReports
              ? 'Export CSV Report'
              : 'Export CSV (Premium)'}
        </button>
      </div>

      {/* Comparison & Paid vs Unpaid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Month-over-Month Paid Comparison
          </h2>
          <div className="mt-4 grid grid-cols-2 gap-4">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                This Month ({summary.monthPrefix})
              </p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
                {formatMoney(monthComparison.curPaidMinor, profile.currency)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Last Month ({monthComparison.prevPrefix})
              </p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-600 dark:text-slate-300">
                {formatMoney(monthComparison.prevPaidMinor, profile.currency)}
              </p>
            </div>
          </div>
          <p className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-300">
            Difference:{' '}
            <span className="font-mono font-semibold tabular-nums">
              {monthComparison.diffMinor >= 0 ? '+' : '-'}
              {formatMoney(Math.abs(monthComparison.diffMinor), profile.currency)}
            </span>
            {monthComparison.pctChange !== null && (
              <span>
                {' '}
                ({monthComparison.pctChange >= 0 ? '+' : ''}
                {monthComparison.pctChange}% vs last month)
              </span>
            )}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Paid vs Unpaid Bills ({summary.monthPrefix})
          </h2>
          <div className="mt-4 flex items-center justify-between text-sm">
            <div>
              <span className="text-xs text-slate-500 dark:text-slate-400">Paid</span>
              <p className="font-mono text-xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                {formatMoney(paidVsUnpaid.paid, profile.currency)}
              </p>
            </div>
            <div className="text-right">
              <span className="text-xs text-slate-500 dark:text-slate-400">Remaining Unpaid</span>
              <p className="font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-white">
                {formatMoney(paidVsUnpaid.unpaid, profile.currency)}
              </p>
            </div>
          </div>
          <div className="mt-4 h-3 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-emerald-600 transition-all"
              style={{ width: `${paidVsUnpaid.paidPct}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            {paidVsUnpaid.total > 0
              ? `${paidVsUnpaid.paidPct}% of this month's billed amount has been marked paid.`
              : 'No bills or payments recorded for this month yet.'}
          </p>
        </div>
      </div>

      {/* Period chart */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Spending Timeline
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {granularity === 'monthly'
                ? 'Last 6 months'
                : granularity === 'weekly'
                  ? 'Last 4 weeks (7-day rolling windows)'
                  : 'Last 3 calendar years'}
            </p>
          </div>

          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 w-fit dark:bg-slate-800">
            {(['monthly', 'weekly', 'yearly'] as const).map((g) => {
              const locked = g !== 'monthly' && !entitlement.limits.allowAdvancedAnalytics;
              return (
                <button
                  key={g}
                  type="button"
                  onClick={() => {
                    if (locked) {
                      onOpenPricing();
                      return;
                    }
                    setGranularity(g);
                  }}
                  className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                    granularity === g
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                  }`}
                >
                  {g}
                  {locked && <Lock className="h-3 w-3 text-slate-400" />}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-6 space-y-3">
          {periodSeries.map((item) => {
            const widthPct =
              item.totalMinor > 0 ? Math.max(Math.round((item.totalMinor / maxPeriodMinor) * 100), 3) : 0;
            return (
              <div key={item.key} className="grid grid-cols-12 items-center gap-3">
                <span className="col-span-4 sm:col-span-3 text-xs font-medium text-slate-600 dark:text-slate-300 truncate">
                  {item.label}
                </span>
                <div className="col-span-5 sm:col-span-7 h-5 rounded-md bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-md bg-emerald-600 dark:bg-emerald-500 transition-all"
                    style={{ width: `${widthPct}%` }}
                  />
                </div>
                <span className="col-span-3 sm:col-span-2 text-right font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-white">
                  {formatMoney(item.totalMinor, profile.currency)}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Category summary table */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
          Category-wise Recorded Spend
        </h2>
        {categoryTotals.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
            No recorded payments yet. Mark bills as paid to populate category spending totals.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="py-2.5 pr-4">Category</th>
                  <th className="py-2.5 px-4 text-right">Payments</th>
                  <th className="py-2.5 px-4 text-right">Share</th>
                  <th className="py-2.5 pl-4 text-right">Total Paid</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm dark:divide-slate-800">
                {categoryTotals.map((cat) => {
                  const pct =
                    totalCategoryMinor > 0
                      ? Math.round((cat.paidMinor / totalCategoryMinor) * 100)
                      : 0;
                  return (
                    <tr key={cat.category}>
                      <td className="py-3 pr-4 font-medium text-slate-900 dark:text-white">
                        {cat.category}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {cat.count}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {pct}%
                      </td>
                      <td className="py-3 pl-4 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                        {formatMoney(cat.paidMinor, profile.currency)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
