import React, { useMemo, useState } from 'react';
import {
  Bell,
  CalendarClock,
  ExternalLink,
  Info,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import {
  SUBSCRIPTION_CYCLES,
  SUPPORTED_CURRENCIES,
} from '../shared/constants.ts';
import {
  daysBetweenDates,
  estimateSubscriptionCosts,
  formatDueDate,
  formatMoney,
  fromMinorUnits,
  getTodayInTimezone,
  validateSubscriptionPayload,
} from '../shared/dateAndFinance.ts';
import type { EffectiveEntitlement, Profile, SubscriptionItem } from '../types/billbuddy.ts';

interface SubscriptionsViewProps {
  profile: Profile;
  subscriptions: SubscriptionItem[];
  entitlement: EffectiveEntitlement;
  onSaveSubscription: (payload: Record<string, unknown>, editingId?: number) => Promise<void>;
  onMarkRenewed: (sub: SubscriptionItem) => Promise<void>;
  onDeleteSubscription: (sub: SubscriptionItem) => void;
  onOpenPricing: () => void;
}

const PRESET_SERVICES = [
  { name: 'Netflix', category: 'Streaming' },
  { name: 'Spotify', category: 'Streaming' },
  { name: 'Google One', category: 'Cloud Storage' },
  { name: 'iCloud+', category: 'Cloud Storage' },
  { name: 'Amazon Prime', category: 'Streaming' },
];

export const SubscriptionsView: React.FC<SubscriptionsViewProps> = ({
  profile,
  subscriptions,
  entitlement,
  onSaveSubscription,
  onMarkRenewed,
  onDeleteSubscription,
  onOpenPricing,
}) => {
  const todayYmd = getTodayInTimezone(profile.timezone);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSub, setEditingSub] = useState<SubscriptionItem | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const [serviceName, setServiceName] = useState('');
  const [category, setCategory] = useState('Streaming');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState(profile.currency);
  const [billingCycle, setBillingCycle] = useState('monthly');
  const [nextRenewalDate, setNextRenewalDate] = useState(todayYmd);
  const [reminderDaysBefore, setReminderDaysBefore] = useState(3);
  const [status, setStatus] = useState<'active' | 'cancel_planned' | 'cancelled'>('active');
  const [cancellationNotes, setCancellationNotes] = useState('');
  const [cancellationUrl, setCancellationUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const estimates = useMemo(
    () => estimateSubscriptionCosts(subscriptions, profile.currency),
    [subscriptions, profile.currency],
  );

  const limitMax = entitlement.limits.maxActiveSubscriptions;
  const atLimit = limitMax !== null && estimates.activeCount >= limitMax;

  const openAddModal = (preset?: { name: string; category: string }) => {
    if (atLimit) {
      onOpenPricing();
      return;
    }
    setEditingSub(null);
    setServiceName(preset?.name ?? '');
    setCategory(preset?.category ?? 'Streaming');
    setAmount('');
    setCurrency(profile.currency);
    setBillingCycle('monthly');
    setNextRenewalDate(todayYmd);
    setReminderDaysBefore(3);
    setStatus('active');
    setCancellationNotes('');
    setCancellationUrl('');
    setNotes('');
    setFieldErrors({});
    setSubmitError(null);
    setModalOpen(true);
  };

  const openEditModal = (sub: SubscriptionItem) => {
    setEditingSub(sub);
    setServiceName(sub.serviceName);
    setCategory(sub.category);
    setAmount(String(fromMinorUnits(sub.amountCents, sub.currency)));
    setCurrency(sub.currency);
    setBillingCycle(sub.billingCycle);
    setNextRenewalDate(sub.nextRenewalDate);
    setReminderDaysBefore(sub.reminderDaysBefore);
    setStatus(sub.status);
    setCancellationNotes(sub.cancellationNotes ?? '');
    setCancellationUrl(sub.cancellationUrl ?? '');
    setNotes(sub.notes ?? '');
    setFieldErrors({});
    setSubmitError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    const validation = validateSubscriptionPayload({
      serviceName,
      category,
      amount,
      currency,
      billingCycle,
      nextRenewalDate,
      reminderDaysBefore,
      status,
      cancellationNotes,
      cancellationUrl,
      notes,
    });

    if (!validation.ok) {
      setFieldErrors(validation.errors);
      return;
    }

    setFieldErrors({});
    setSubmitError(null);
    setSaving(true);
    try {
      await onSaveSubscription(
        {
          serviceName: serviceName.trim(),
          category: category.trim(),
          amount,
          currency,
          billingCycle,
          nextRenewalDate,
          reminderDaysBefore,
          status,
          cancellationNotes: cancellationNotes.trim(),
          cancellationUrl: cancellationUrl.trim(),
          notes: notes.trim(),
        },
        editingSub?.id,
      );
      setModalOpen(false);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Unable to save subscription.');
    } finally {
      setSaving(false);
    }
  };

  const handleRenew = async (sub: SubscriptionItem) => {
    setBusyId(sub.id);
    try {
      await onMarkRenewed(sub);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Subscription Tracker
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Track streaming, cloud storage, and software renewals ·{' '}
            {limitMax !== null
              ? `${estimates.activeCount} of ${limitMax} Free limit`
              : `${estimates.activeCount} active`}
          </p>
        </div>

        <button
          type="button"
          onClick={() => openAddModal()}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          {atLimit ? 'Upgrade for More Subscriptions' : 'Add Subscription'}
        </button>
      </div>

      {/* Cost summary cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Estimated Monthly Cost
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {formatMoney(estimates.monthlyMinor, profile.currency)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Normalized across {estimates.activeCount} active subscription
            {estimates.activeCount === 1 ? '' : 's'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Estimated Annual Cost
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {formatMoney(estimates.annualMinor, profile.currency)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Projected 12-month renewal spend
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Cancellation Watchlist
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-amber-600 dark:text-amber-400">
            {estimates.cancelPlannedCount}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Subscriptions flagged to cancel before renewal
          </p>
        </div>
      </div>

      {/* Honest cancellation disclaimer */}
      <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 text-xs leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
        <span>
          BillBuddy sends advance renewal and cancellation reminders, and links to your saved cancellation page when provided. BillBuddy does not connect to external accounts or automatically cancel third-party subscriptions on your behalf.
        </span>
      </div>

      {/* Quick preset buttons */}
      {!atLimit && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Quick add:</span>
          {PRESET_SERVICES.map((p) => (
            <button
              key={p.name}
              type="button"
              onClick={() => openAddModal(p)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-emerald-600 hover:text-emerald-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-emerald-500"
            >
              + {p.name}
            </button>
          ))}
        </div>
      )}

      {subscriptions.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
          <CalendarClock className="mx-auto h-8 w-8 text-slate-400" />
          <h2 className="mt-3 text-base font-semibold text-slate-900 dark:text-white">
            No subscriptions tracked yet
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Add Netflix, Spotify, cloud storage, or software renewals to estimate annual costs and avoid unwanted charges.
          </p>
          <button
            type="button"
            onClick={() => openAddModal()}
            className="mt-4 inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            <Plus className="h-4 w-4" />
            Add Subscription
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {subscriptions.map((sub) => {
            const diff = daysBetweenDates(todayYmd, sub.nextRenewalDate);
            const isCancelPlanned = sub.status === 'cancel_planned';
            const isCancelled = sub.status === 'cancelled';

            return (
              <div
                key={sub.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="truncate text-base font-semibold text-slate-900 dark:text-white">
                        {sub.serviceName}
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {sub.category} · {sub.billingCycle} ·{' '}
                        <span
                          className={
                            isCancelPlanned
                              ? 'font-semibold text-amber-600 dark:text-amber-400'
                              : isCancelled
                                ? 'text-slate-400'
                                : 'font-semibold text-emerald-700 dark:text-emerald-400'
                          }
                        >
                          {isCancelPlanned
                            ? 'Planned to Cancel'
                            : isCancelled
                              ? 'Cancelled'
                              : 'Active'}
                        </span>
                      </p>
                    </div>
                    <span className="font-mono text-base font-semibold tabular-nums text-slate-900 dark:text-white shrink-0">
                      {formatMoney(sub.amountCents, sub.currency)}
                    </span>
                  </div>

                  {!isCancelled && (
                    <div className="mt-4 flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                      <span>Next renewal: {formatDueDate(sub.nextRenewalDate)}</span>
                      <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                        <Bell className="h-3.5 w-3.5" />
                        {diff < 0
                          ? `Passed (${Math.abs(diff)}d ago)`
                          : diff === 0
                            ? 'Renews today'
                            : `In ${diff}d (${sub.reminderDaysBefore}d reminder)`}
                      </span>
                    </div>
                  )}

                  {sub.cancellationNotes && (
                    <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
                      Cancellation note: {sub.cancellationNotes}
                    </p>
                  )}
                </div>

                <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3.5 dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    {!isCancelled && (
                      <button
                        type="button"
                        disabled={busyId === sub.id}
                        onClick={() => handleRenew(sub)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-600 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50 dark:border-emerald-500 dark:text-emerald-400 dark:hover:bg-emerald-950/50"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        {busyId === sub.id ? 'Logging...' : 'Log Renewal'}
                      </button>
                    )}
                    {sub.cancellationUrl && (
                      <a
                        href={sub.cancellationUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        Provider page
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEditModal(sub)}
                      className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteSubscription(sub)}
                      aria-label={`Delete ${sub.serviceName}`}
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add/Edit Subscription Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-0 sm:items-center sm:p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sub-modal-title"
        >
          <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-2xl border border-slate-200 bg-white p-6 shadow-xl sm:max-w-lg sm:rounded-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
              <h2 id="sub-modal-title" className="text-lg font-bold text-slate-900 dark:text-white">
                {editingSub ? 'Edit Subscription' : 'Add Subscription'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {submitError && (
              <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                {submitError}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Service Name *
                  </label>
                  <input
                    type="text"
                    value={serviceName}
                    onChange={(e) => setServiceName(e.target.value)}
                    placeholder="e.g. Netflix, Spotify, iCloud+"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                  {fieldErrors.serviceName && (
                    <p className="mt-1 text-xs text-red-600">{fieldErrors.serviceName}</p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Category
                  </label>
                  <input
                    type="text"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    placeholder="Streaming, Cloud, Software..."
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Amount *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="199"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm tabular-nums text-slate-900 focus:border-emerald-600 focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                  {fieldErrors.amount && (
                    <p className="mt-1 text-xs text-red-600">{fieldErrors.amount}</p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Currency
                  </label>
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    {SUPPORTED_CURRENCIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Billing Cycle
                  </label>
                  <select
                    value={billingCycle}
                    onChange={(e) => setBillingCycle(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    {SUBSCRIPTION_CYCLES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Next Renewal Date *
                  </label>
                  <input
                    type="date"
                    value={nextRenewalDate}
                    onChange={(e) => setNextRenewalDate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                  {fieldErrors.nextRenewalDate && (
                    <p className="mt-1 text-xs text-red-600">{fieldErrors.nextRenewalDate}</p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Remind Before (days)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={30}
                    value={reminderDaysBefore}
                    onChange={(e) => setReminderDaysBefore(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 font-mono text-sm tabular-nums text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Status
                  </label>
                  <select
                    value={status}
                    onChange={(e) =>
                      setStatus(e.target.value as 'active' | 'cancel_planned' | 'cancelled')
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    <option value="active">Active</option>
                    <option value="cancel_planned">Plan to Cancel</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Provider Cancellation URL (optional)
                </label>
                <input
                  type="url"
                  value={cancellationUrl}
                  onChange={(e) => setCancellationUrl(e.target.value)}
                  placeholder="https://www.netflix.com/cancelplan"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
                {fieldErrors.cancellationUrl && (
                  <p className="mt-1 text-xs text-red-600">{fieldErrors.cancellationUrl}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Cancellation Reminder Notes (optional)
                </label>
                <input
                  type="text"
                  value={cancellationNotes}
                  onChange={(e) => setCancellationNotes(e.target.value)}
                  placeholder="e.g. Cancel before trial ends on the 28th"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  disabled={saving}
                  className="min-h-[42px] rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[42px] rounded-lg bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  {saving ? 'Saving...' : editingSub ? 'Save Changes' : 'Save Subscription'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
