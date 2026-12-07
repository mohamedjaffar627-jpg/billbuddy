import React, { useState } from 'react';
import { Bell, BellOff, Check, Info, Mail } from 'lucide-react';
import { formatTimestampInTimezone } from '../shared/dateAndFinance.ts';
import type {
  NotificationLogItem,
  NotificationPref,
  Profile,
} from '../types/billbuddy.ts';

interface NotificationsViewProps {
  profile: Profile;
  preferences: NotificationPref;
  notifications: NotificationLogItem[];
  emailConfigured: boolean;
  onUpdatePreferences: (prefs: Partial<NotificationPref>) => Promise<void>;
  onMarkRead: (id: number) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
}

export const NotificationsView: React.FC<NotificationsViewProps> = ({
  profile,
  preferences,
  notifications,
  emailConfigured,
  onUpdatePreferences,
  onMarkRead,
  onMarkAllRead,
}) => {
  const [defaultDays, setDefaultDays] = useState(preferences.defaultReminderDays);
  const [inAppEnabled, setInAppEnabled] = useState(preferences.inAppEnabled);
  const [emailEnabled, setEmailEnabled] = useState(preferences.emailEnabled);
  const [pushEnabled, setPushEnabled] = useState(preferences.pushEnabled);
  const [dueTodayAlert, setDueTodayAlert] = useState(preferences.dueTodayAlert);
  const [overdueAlert, setOverdueAlert] = useState(preferences.overdueAlert);
  const [subAlert, setSubAlert] = useState(preferences.subscriptionRenewalAlert);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [saveErr, setSaveErr] = useState<string | null>(null);

  const browserSupported = typeof window !== 'undefined' && 'Notification' in window;
  const [permissionState, setPermissionState] = useState<NotificationPermission | 'unsupported'>(
    browserSupported ? Notification.permission : 'unsupported',
  );

  const handleToggleBrowserPush = async (checked: boolean) => {
    if (!checked) {
      setPushEnabled(false);
      return;
    }
    if (!browserSupported) {
      setPermissionState('unsupported');
      setPushEnabled(false);
      return;
    }
    if (Notification.permission === 'granted') {
      setPermissionState('granted');
      setPushEnabled(true);
      return;
    }
    if (Notification.permission === 'denied') {
      setPermissionState('denied');
      setPushEnabled(false);
      return;
    }
    try {
      const result = await Notification.requestPermission();
      setPermissionState(result);
      setPushEnabled(result === 'granted');
    } catch {
      setPushEnabled(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveMsg(null);
    setSaveErr(null);
    try {
      await onUpdatePreferences({
        defaultReminderDays: defaultDays,
        inAppEnabled,
        emailEnabled: emailConfigured ? emailEnabled : false,
        pushEnabled,
        dueTodayAlert,
        overdueAlert,
        subscriptionRenewalAlert: subAlert,
      });
      setSaveMsg('Notification preferences saved.');
    } catch (err) {
      setSaveErr(err instanceof Error ? err.message : 'Failed to save preferences.');
    } finally {
      setSaving(false);
    }
  };

  const unreadCount = notifications.filter((n) => n.status === 'unread').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Reminders & Notifications
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Configure upcoming due-date alerts, overdue warnings, and renewal reminders
          </p>
        </div>

        {unreadCount > 0 && (
          <button
            type="button"
            onClick={onMarkAllRead}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <Check className="h-3.5 w-3.5" />
            Mark all read ({unreadCount})
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Notification feed */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Active Alerts
          </h2>

          {notifications.length === 0 ? (
            <div className="mt-5 rounded-lg border border-dashed border-slate-200 p-8 text-center dark:border-slate-800">
              <Bell className="mx-auto h-7 w-7 text-slate-400" />
              <p className="mt-2 text-sm font-medium text-slate-700 dark:text-slate-300">
                No alerts right now
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Due-date, overdue, and renewal reminders appear here automatically based on your schedule.
              </p>
            </div>
          ) : (
            <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
              {notifications.map((n) => (
                <div
                  key={n.id}
                  className={`flex items-start justify-between gap-4 py-3.5 first:pt-1 last:pb-1 ${
                    n.status === 'unread' ? '' : 'opacity-70'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs">
                      <span
                        className={`font-semibold uppercase tracking-wide ${
                          n.alertType === 'overdue'
                            ? 'text-red-600 dark:text-red-400'
                            : n.alertType === 'due_today'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {n.alertType.replace('_', ' ')}
                      </span>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                        ·
                      </span>
                      <span className="text-slate-400">
                        {formatTimestampInTimezone(n.createdAt, profile.timezone, true)}
                      </span>
                    </div>
                    <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                      {n.title}
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                      {n.message}
                    </p>
                  </div>

                  {n.status === 'unread' && (
                    <button
                      type="button"
                      onClick={() => onMarkRead(n.id)}
                      className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      Mark read
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Preferences form */}
        <form
          onSubmit={handleSave}
          className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5 space-y-5 dark:border-slate-800 dark:bg-slate-900"
        >
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Reminder Timing & Channels
          </h2>

          {saveErr && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
              {saveErr}
            </div>
          )}
          {saveMsg && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
              {saveMsg}
            </div>
          )}

          <div>
            <label
              htmlFor="notif-default-days"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Default Advance Reminder (days before due)
            </label>
            <input
              id="notif-default-days"
              type="number"
              min={0}
              max={30}
              value={defaultDays}
              onChange={(e) => setDefaultDays(Number(e.target.value))}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm tabular-nums text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <div className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
            <label className="flex items-center justify-between gap-3">
              <span className="text-sm text-slate-700 dark:text-slate-300">
                In-app alert center
              </span>
              <input
                type="checkbox"
                checked={inAppEnabled}
                onChange={(e) => setInAppEnabled(e.target.checked)}
                className="h-4 w-4 accent-emerald-600"
              />
            </label>
            <label className="flex items-center justify-between gap-3">
              <span className="text-sm text-slate-700 dark:text-slate-300">
                Payment due today alerts
              </span>
              <input
                type="checkbox"
                checked={dueTodayAlert}
                onChange={(e) => setDueTodayAlert(e.target.checked)}
                className="h-4 w-4 accent-emerald-600"
              />
            </label>
            <label className="flex items-center justify-between gap-3">
              <span className="text-sm text-slate-700 dark:text-slate-300">
                Overdue payment alerts
              </span>
              <input
                type="checkbox"
                checked={overdueAlert}
                onChange={(e) => setOverdueAlert(e.target.checked)}
                className="h-4 w-4 accent-emerald-600"
              />
            </label>
            <label className="flex items-center justify-between gap-3">
              <span className="text-sm text-slate-700 dark:text-slate-300">
                Subscription renewal reminders
              </span>
              <input
                type="checkbox"
                checked={subAlert}
                onChange={(e) => setSubAlert(e.target.checked)}
                className="h-4 w-4 accent-emerald-600"
              />
            </label>
          </div>

          {/* Browser Notification permission handling */}
          <div className="rounded-lg border border-slate-200 p-3.5 space-y-2 dark:border-slate-800">
            <label className="flex items-center justify-between gap-3">
              <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
                Browser notifications (while open)
              </span>
              <input
                type="checkbox"
                disabled={!browserSupported || permissionState === 'denied'}
                checked={pushEnabled && permissionState === 'granted'}
                onChange={(e) => handleToggleBrowserPush(e.target.checked)}
                className="h-4 w-4 accent-emerald-600"
              />
            </label>
            {permissionState === 'denied' ? (
              <p className="flex items-start gap-1.5 text-xs text-red-600 dark:text-red-400">
                <BellOff className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                Notification permission is blocked in your browser site settings. Re-enable it there to receive desktop alerts.
              </p>
            ) : !browserSupported ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Your browser does not support Web Notifications.
              </p>
            ) : (
              <p className="flex items-start gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                Alerts display while BillBuddy is open. Background push notifications when closed are not enabled without a Web Push service worker.
              </p>
            )}
          </div>

          {/* Email notification honest status */}
          <div className="rounded-lg border border-slate-200 p-3.5 space-y-2 dark:border-slate-800">
            <label className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-2 text-sm font-medium text-slate-800 dark:text-slate-200">
                <Mail className="h-4 w-4 text-slate-400" />
                Email reminders
              </span>
              <input
                type="checkbox"
                disabled={!emailConfigured}
                checked={emailConfigured && emailEnabled}
                onChange={(e) => setEmailEnabled(e.target.checked)}
                className="h-4 w-4 accent-emerald-600 disabled:opacity-40"
              />
            </label>
            {!emailConfigured && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Email delivery is optional and currently disabled. In-app reminders and browser alerts work automatically without external email keys.
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={saving}
            className="min-h-[42px] w-full rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save Preferences'}
          </button>
        </form>
      </div>
    </div>
  );
};
