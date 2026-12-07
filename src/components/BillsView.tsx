import React, { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  CheckCircle2,
  Edit3,
  History,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { BILL_CATEGORIES, RECURRENCE_OPTIONS } from '../shared/constants.ts';
import { daysBetweenDates, formatDueDate, formatMoney, getTodayInTimezone } from '../shared/dateAndFinance.ts';
import type { Bill, EffectiveEntitlement, Profile } from '../types/billbuddy.ts';

interface BillsViewProps {
  profile: Profile;
  bills: Bill[];
  entitlement: EffectiveEntitlement;
  onAddBill: () => void;
  onEditBill: (bill: Bill) => void;
  onDeleteBill: (bill: Bill) => void;
  onMarkPaid: (bill: Bill) => void;
  onViewHistory: (billNameFilter?: string) => void;
  onOpenPricing: () => void;
}

export const BillsView: React.FC<BillsViewProps> = ({
  profile,
  bills,
  entitlement,
  onAddBill,
  onEditBill,
  onDeleteBill,
  onMarkPaid,
  onViewHistory,
  onOpenPricing,
}) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState<'all' | 'unpaid' | 'overdue' | 'paid'>('all');
  const [sortBy, setSortBy] = useState<'due_asc' | 'due_desc' | 'amt_desc' | 'amt_asc'>('due_asc');

  const todayYmd = getTodayInTimezone(profile.timezone);
  const activeUnpaidCount = useMemo(
    () => bills.filter((b) => !b.isDeleted && b.status === 'unpaid').length,
    [bills],
  );
  const limitMax = entitlement.limits.maxActiveBills;
  const atLimit = limitMax !== null && activeUnpaidCount >= limitMax;

  const filteredBills = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bills
      .filter((b) => !b.isDeleted)
      .filter((b) => {
        if (categoryFilter !== 'All' && b.category !== categoryFilter) return false;
        if (statusFilter === 'paid' && b.status !== 'paid') return false;
        if (statusFilter === 'unpaid' && b.status !== 'unpaid') return false;
        if (statusFilter === 'overdue' && (b.status !== 'unpaid' || b.dueDate >= todayYmd)) {
          return false;
        }
        if (q) {
          const hay = `${b.name} ${b.providerName ?? ''} ${b.notes ?? ''} ${b.category}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        switch (sortBy) {
          case 'due_asc':
            return a.dueDate.localeCompare(b.dueDate);
          case 'due_desc':
            return b.dueDate.localeCompare(a.dueDate);
          case 'amt_desc':
            return b.amountCents - a.amountCents;
          case 'amt_asc':
            return a.amountCents - b.amountCents;
        }
      });
  }, [bills, categoryFilter, search, sortBy, statusFilter, todayYmd]);

  const recurrenceLabel = (val: string) =>
    RECURRENCE_OPTIONS.find((r) => r.value === val)?.label ?? val;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Bills & Due Dates
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {activeUnpaidCount} active unpaid bill{activeUnpaidCount === 1 ? '' : 's'}
            {limitMax !== null ? ` (${activeUnpaidCount} of ${limitMax} Free limit)` : ' · Unlimited'}
          </p>
        </div>

        <button
          type="button"
          onClick={atLimit ? onOpenPricing : onAddBill}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          {atLimit ? 'Upgrade for More Bills' : 'Add Bill'}
        </button>
      </div>

      {atLimit && (
        <div className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-amber-900/60 dark:bg-amber-950/30">
          <div className="text-sm text-amber-900 dark:text-amber-200">
            You have reached the Free plan limit of {limitMax} active unpaid bills. Mark a bill paid to free a slot, or upgrade to Premium for unlimited bills.
          </div>
          <button
            type="button"
            onClick={onOpenPricing}
            className="min-h-[38px] rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-700 whitespace-nowrap shrink-0"
          >
            View Plans (₹39/mo)
          </button>
        </div>
      )}

      {/* Search, filters, sort */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="relative md:col-span-5">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search bills, providers, or notes..."
              aria-label="Search bills"
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <div className="md:col-span-3">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter by category"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              <option value="All">All Categories</option>
              {BILL_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-4 flex items-center gap-2">
            <ArrowUpDown className="h-4 w-4 shrink-0 text-slate-400" />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              aria-label="Sort bills"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              <option value="due_asc">Due Date (Earliest First)</option>
              <option value="due_desc">Due Date (Latest First)</option>
              <option value="amt_desc">Amount (High to Low)</option>
              <option value="amt_asc">Amount (Low to High)</option>
            </select>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 w-fit dark:bg-slate-800">
          {(['all', 'unpaid', 'overdue', 'paid'] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                statusFilter === status
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
              }`}
            >
              {status}
            </button>
          ))}
        </div>
      </div>

      {/* Empty state or list */}
      {filteredBills.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
          <p className="text-base font-semibold text-slate-900 dark:text-white">
            {bills.length === 0 ? 'No bills added yet' : 'No bills match your filters'}
          </p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {bills.length === 0
              ? 'Add your first utility, rent, or recurring bill to start tracking due dates.'
              : 'Try clearing your search query or switching the status filter.'}
          </p>
          {bills.length === 0 && (
            <button
              type="button"
              onClick={onAddBill}
              className="mt-4 inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              <Plus className="h-4 w-4" />
              Add Your First Bill
            </button>
          )}
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          {/* Desktop table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
                  <th className="px-5 py-3">Bill & Provider</th>
                  <th className="px-4 py-3">Due Date</th>
                  <th className="px-4 py-3">Recurrence</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm dark:divide-slate-800">
                {filteredBills.map((bill) => {
                  const diff = daysBetweenDates(todayYmd, bill.dueDate);
                  const isOverdue = bill.status === 'unpaid' && diff < 0;
                  const isDueToday = bill.status === 'unpaid' && diff === 0;

                  return (
                    <tr
                      key={bill.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                    >
                      <td className="px-5 py-3.5">
                        <p className="font-semibold text-slate-900 dark:text-white">{bill.name}</p>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {bill.category}
                          {bill.providerName ? ` · ${bill.providerName}` : ''}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 text-slate-700 dark:text-slate-300">
                        <span>{formatDueDate(bill.dueDate)}</span>
                        {bill.status === 'unpaid' && (
                          <span className="block text-xs text-slate-400">
                            {isOverdue
                              ? `${Math.abs(diff)}d overdue`
                              : isDueToday
                                ? 'Today'
                                : `In ${diff}d`}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-slate-600 dark:text-slate-300">
                        {recurrenceLabel(bill.recurrence)}
                      </td>
                      <td className="px-4 py-3.5">
                        {bill.status === 'paid' ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Paid
                          </span>
                        ) : isOverdue ? (
                          <span className="text-xs font-semibold text-red-600 dark:text-red-400">
                            Overdue
                          </span>
                        ) : isDueToday ? (
                          <span className="text-xs font-semibold text-amber-600 dark:text-amber-400">
                            Due Today
                          </span>
                        ) : (
                          <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                            Upcoming
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                        {formatMoney(bill.amountCents, bill.currency)}
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center justify-end gap-1.5">
                          {bill.status === 'unpaid' && (
                            <button
                              type="button"
                              onClick={() => onMarkPaid(bill)}
                              className="rounded-md border border-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 whitespace-nowrap dark:border-emerald-500 dark:text-emerald-400 dark:hover:bg-emerald-950/50"
                            >
                              Mark Paid
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onViewHistory(bill.name)}
                            title="View payment history"
                            aria-label={`View payment history for ${bill.name}`}
                            className="flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                          >
                            <History className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onEditBill(bill)}
                            title="Edit bill"
                            aria-label={`Edit ${bill.name}`}
                            className="flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteBill(bill)}
                            title="Delete bill"
                            aria-label={`Delete ${bill.name}`}
                            className="flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-red-50 hover:text-red-600 dark:text-slate-400 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="divide-y divide-slate-100 md:hidden dark:divide-slate-800">
            {filteredBills.map((bill) => {
              const diff = daysBetweenDates(todayYmd, bill.dueDate);
              const isOverdue = bill.status === 'unpaid' && diff < 0;

              return (
                <div key={bill.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 dark:text-white">{bill.name}</p>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {bill.category} · {formatDueDate(bill.dueDate)} · {recurrenceLabel(bill.recurrence)}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-white">
                        {formatMoney(bill.amountCents, bill.currency)}
                      </p>
                      <p
                        className={`mt-0.5 text-xs font-medium ${
                          bill.status === 'paid'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : isOverdue
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {bill.status === 'paid'
                          ? 'Paid'
                          : isOverdue
                            ? `Overdue (${Math.abs(diff)}d)`
                            : diff === 0
                              ? 'Due today'
                              : `In ${diff}d`}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2">
                    {bill.status === 'unpaid' && (
                      <button
                        type="button"
                        onClick={() => onMarkPaid(bill)}
                        className="min-h-[40px] flex-1 rounded-lg border border-emerald-600 px-3 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 dark:border-emerald-500 dark:text-emerald-400"
                      >
                        Mark Paid
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onEditBill(bill)}
                      className="min-h-[40px] rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteBill(bill)}
                      className="min-h-[40px] rounded-lg border border-slate-200 px-3 text-xs font-medium text-red-600 dark:border-slate-700 dark:text-red-400"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
