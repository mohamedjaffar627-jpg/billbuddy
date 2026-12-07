import React, { useState } from 'react';
import { Download, Moon, Sun, Trash2, X } from 'lucide-react';
import { COMMON_TIMEZONES, SUPPORTED_CURRENCIES } from '../shared/constants.ts';
import type { EffectiveEntitlement, Profile } from '../types/billbuddy.ts';

interface SettingsViewProps {
  profile: Profile;
  entitlement: EffectiveEntitlement;
  onUpdateProfile: (updates: {
    displayName?: string;
    currency?: string;
    timezone?: string;
    theme?: 'light' | 'dark';
  }) => Promise<void>;
  onExportJson: () => Promise<void>;
  onExportCsv: () => Promise<void>;
  onRequestDeleteAccount: () => void;
  onOpenNotifications: () => void;
  onOpenPricing: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  profile,
  entitlement,
  onUpdateProfile,
  onExportJson,
  onExportCsv,
  onRequestDeleteAccount,
  onOpenNotifications,
  onOpenPricing,
}) => {
  const [displayName, setDisplayName] = useState(profile.displayName ?? '');
  const [currency, setCurrency] = useState(profile.currency);
  const [timezone, setTimezone] = useState(profile.timezone);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [legalModal, setLegalModal] = useState<'privacy' | 'terms' | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    setErr(null);
    try {
      await onUpdateProfile({
        displayName: displayName.trim(),
        currency,
        timezone,
      });
      setMsg('Profile & localization settings saved.');
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Settings
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Manage your profile, currency, timezone, appearance, and account data
        </p>
      </div>

      {/* Profile & Preferences */}
      <form
        onSubmit={handleSave}
        className="rounded-xl border border-slate-200 bg-white p-6 space-y-5 dark:border-slate-800 dark:bg-slate-900"
      >
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
          Profile & Regional Defaults
        </h2>

        {err && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
            {err}
          </div>
        )}
        {msg && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
            {msg}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="set-name"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Display Name
            </label>
            <input
              id="set-name"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Your name"
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Email Address
            </label>
            <input
              type="email"
              value={profile.email}
              disabled
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400"
            />
          </div>

          <div>
            <label
              htmlFor="set-currency"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Preferred Currency
            </label>
            <select
              id="set-currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              {SUPPORTED_CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} ({c.symbol.trim()}) — {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="set-timezone"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Timezone
            </label>
            <select
              id="set-timezone"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              {COMMON_TIMEZONES.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="min-h-[42px] rounded-lg bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>

      {/* Appearance & Notification Shortcut */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">Appearance</h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Switch between Light and Dark theme
          </p>
          <div className="mt-4 flex items-center gap-2">
            <button
              type="button"
              onClick={() => onUpdateProfile({ theme: 'light' })}
              className={`flex flex-1 min-h-[42px] items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                profile.theme === 'light'
                  ? 'border-emerald-600 bg-emerald-50 text-emerald-700'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Sun className="h-4 w-4" />
              Light
            </button>
            <button
              type="button"
              onClick={() => onUpdateProfile({ theme: 'dark' })}
              className={`flex flex-1 min-h-[42px] items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                profile.theme === 'dark'
                  ? 'border-emerald-500 bg-emerald-950/60 text-emerald-300'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Moon className="h-4 w-4" />
              Dark
            </button>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col justify-between dark:border-slate-800 dark:bg-slate-900">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Notification Preferences
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Adjust advance reminder days, overdue alerts, and browser push settings.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenNotifications}
            className="mt-4 min-h-[42px] rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Configure Notifications
          </button>
        </div>
      </div>

      {/* Data Export */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">Data Export</h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Download a complete backup of your bills, subscriptions, and payment audit ledger.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={onExportJson}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            <Download className="h-4 w-4" />
            Export JSON Backup
          </button>
          <button
            type="button"
            onClick={entitlement.limits.allowExportReports ? onExportCsv : onOpenPricing}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            <Download className="h-4 w-4 text-emerald-600" />
            {entitlement.limits.allowExportReports
              ? 'Export CSV Report'
              : 'Export CSV Report (Premium)'}
          </button>
        </div>
      </div>

      {/* Legal & Danger Zone */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Privacy & Terms
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              BillBuddy never stores card numbers, CVV codes, or bank passwords.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setLegalModal('privacy')}
              className="text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
            >
              Privacy Policy
            </button>
            <button
              type="button"
              onClick={() => setLegalModal('terms')}
              className="text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
            >
              Terms of Service
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-semibold text-red-700 dark:text-red-400">
              Delete Account
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Permanently deletes your profile, bills, subscriptions, and payment history.
            </p>
          </div>
          <button
            type="button"
            onClick={onRequestDeleteAccount}
            className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg border border-red-300 px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 whitespace-nowrap shrink-0 dark:border-red-900/60 dark:text-red-400 dark:hover:bg-red-950/40"
          >
            <Trash2 className="h-4 w-4" />
            Delete Account
          </button>
        </div>
      </div>

      {/* Privacy & Terms Modal */}
      {legalModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                {legalModal === 'privacy' ? 'BillBuddy Privacy Policy' : 'BillBuddy Terms of Service'}
              </h3>
              <button
                type="button"
                onClick={() => setLegalModal(null)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {legalModal === 'privacy' ? (
                <>
                  <p>
                    BillBuddy collects only the account email, display name (optional), regional currency/timezone preferences, and bill/subscription records you explicitly create.
                  </p>
                  <p>
                    We never ask for, store, or process credit card numbers, CVV codes, or internet banking passwords. Marking a bill paid records an accounting entry solely in your private ledger.
                  </p>
                  <p>
                    You may export your complete dataset or permanently delete your account and all associated records at any time from Settings.
                  </p>
                </>
              ) : (
                <>
                  <p>
                    BillBuddy is a personal bill and subscription tracking assistant. Reminders are informational aids and do not execute payments or cancel third-party services automatically.
                  </p>
                  <p>
                    Free accounts include up to 5 active unpaid bills and 2 active subscriptions. Premium Monthly (₹39/month) and Yearly (₹299/year) plans unlock unlimited tracking and report exports.
                  </p>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
