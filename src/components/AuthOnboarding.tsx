import React, { useState } from 'react';
import {
  BellRing,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  ShieldCheck,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo.tsx';
import { COMMON_TIMEZONES, SUPPORTED_CURRENCIES } from '../shared/constants.ts';
import { apiRequest } from '../lib/api.ts';
import type { Profile } from '../types/billbuddy.ts';

interface AuthScreenProps {
  onPasswordAuthSuccess: (token: string) => Promise<void>;
  onGoogleSignIn: () => Promise<void>;
  authError: string | null;
  clearAuthError: () => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  onPasswordAuthSuccess,
  onGoogleSignIn,
  authError,
  clearAuthError,
}) => {
  const [mode, setMode] = useState<'signin' | 'signup' | 'reset'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [resetStep, setResetStep] = useState<'request' | 'confirm'>('request');
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const detectedTz = (() => {
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      return tz || 'Asia/Kolkata';
    } catch {
      return 'Asia/Kolkata';
    }
  })();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setInfoMsg(null);
    clearAuthError();

    const cleanEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setLocalError('Please enter a valid email address.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'signup') {
        if (password.length < 8) {
          setLocalError('Password must be at least 8 characters long.');
          setSubmitting(false);
          return;
        }
        const res = await apiRequest<{ token: string; profile: Profile }>('/api/auth/register', {
          method: 'POST',
          skipAuth: true,
          body: JSON.stringify({
            email: cleanEmail,
            password,
            displayName: displayName.trim() || undefined,
            timezone: detectedTz,
            currency: detectedTz === 'Asia/Kolkata' ? 'INR' : 'USD',
          }),
        });
        await onPasswordAuthSuccess(res.token);
      } else if (mode === 'signin') {
        if (!password) {
          setLocalError('Please enter your password.');
          setSubmitting(false);
          return;
        }
        const res = await apiRequest<{ token: string; profile: Profile }>('/api/auth/login', {
          method: 'POST',
          skipAuth: true,
          body: JSON.stringify({ email: cleanEmail, password }),
        });
        await onPasswordAuthSuccess(res.token);
      } else if (mode === 'reset') {
        if (resetStep === 'request') {
          const res = await apiRequest<{ sent?: boolean; message?: string }>(
            '/api/auth/request-password-reset',
            {
              method: 'POST',
              skipAuth: true,
              body: JSON.stringify({ email: cleanEmail }),
            },
          );
          setInfoMsg(res.message || 'Check your inbox for a password reset token.');
          setResetStep('confirm');
        } else {
          if (!resetToken.trim() || newPassword.length < 8) {
            setLocalError('Enter your reset token and a new password (8+ characters).');
            setSubmitting(false);
            return;
          }
          const res = await apiRequest<{ message: string }>('/api/auth/confirm-password-reset', {
            method: 'POST',
            skipAuth: true,
            body: JSON.stringify({ token: resetToken.trim(), newPassword }),
          });
          setInfoMsg(res.message);
          setMode('signin');
          setPassword('');
        }
      }
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogle = async () => {
    setLocalError(null);
    setInfoMsg(null);
    clearAuthError();
    setSubmitting(true);
    try {
      await onGoogleSignIn();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const activeError = localError || authError;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <div className="mx-auto flex min-h-screen max-w-6xl flex-col justify-center px-4 py-8 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
          {/* Left column: Clear product introduction */}
          <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-7 sm:p-10 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
            <div>
              <div className="flex items-center gap-3">
                <BrandLogo size={40} />
                <div>
                  <span className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                    BillBuddy
                  </span>
                  <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                    Never miss a payment again.
                  </p>
                </div>
              </div>

              <h1 className="mt-8 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl dark:text-white" style={{ textWrap: 'balance' }}>
                Keep every household bill and subscription renewal on schedule.
              </h1>
              <p className="mt-4 max-w-xl text-base leading-relaxed text-slate-600 dark:text-slate-300">
                Track electricity, rent, internet, insurance, and streaming renewals in one quiet ledger. Calculate accurate monthly totals in your timezone without storing banking passwords or card numbers.
              </p>

              <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                  <CalendarClock className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                  <h2 className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">
                    Smart recurring schedule
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    Handles month-end dates and leap years automatically when you mark a bill paid.
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                  <BellRing className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                  <h2 className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">
                    Timely due-date reminders
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    Due-today alerts, overdue warnings, and subscription cancellation reminders.
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                  <CreditCard className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                  <h2 className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">
                    Subscription cost clarity
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    See monthly and annualized renewal totals across streaming and cloud plans.
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                  <ShieldCheck className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                  <h2 className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">
                    Private audit ledger
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    Your payment history stays intact even if you edit or remove future bills.
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-8 border-t border-slate-100 pt-5 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
              Free plan includes 5 active bills & 2 subscriptions · Premium starts at ₹39/month
            </div>
          </div>

          {/* Right column: Auth form */}
          <div className="flex flex-col justify-center rounded-2xl border border-slate-200 bg-white p-7 sm:p-9 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => {
                  setMode('signin');
                  setLocalError(null);
                  setInfoMsg(null);
                }}
                className={`flex-1 rounded-md py-2 text-xs font-semibold transition-colors ${
                  mode === 'signin'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setLocalError(null);
                  setInfoMsg(null);
                }}
                className={`flex-1 rounded-md py-2 text-xs font-semibold transition-colors ${
                  mode === 'signup'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                Create Account
              </button>
            </div>

            <h2 className="mt-6 text-xl font-bold text-slate-900 dark:text-white">
              {mode === 'signin'
                ? 'Welcome back'
                : mode === 'signup'
                  ? 'Create your BillBuddy account'
                  : 'Reset your password'}
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {mode === 'signin'
                ? 'Sign in to view your upcoming bills and payment history.'
                : mode === 'signup'
                  ? 'No card numbers or banking logins required.'
                  : 'Recover access to your email-password account.'}
            </p>

            {activeError && (
              <div
                role="alert"
                className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300"
              >
                {activeError}
              </div>
            )}

            {infoMsg && (
              <div
                role="status"
                className="mt-4 flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{infoMsg}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              {mode === 'signup' && (
                <div>
                  <label
                    htmlFor="auth-name"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Name (optional)
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Alex Rivera"
                    autoComplete="name"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="auth-email"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Email address
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  autoComplete="email"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              {mode !== 'reset' && (
                <div>
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="auth-password"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Password
                    </label>
                    {mode === 'signin' && (
                      <button
                        type="button"
                        onClick={() => {
                          setMode('reset');
                          setResetStep('request');
                          setLocalError(null);
                        }}
                        className="text-xs font-medium text-emerald-700 hover:underline dark:text-emerald-400"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <input
                    id="auth-password"
                    type="password"
                    required
                    minLength={mode === 'signup' ? 8 : 1}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'signup' ? 'Minimum 8 characters' : 'Enter your password'}
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
              )}

              {mode === 'reset' && resetStep === 'confirm' && (
                <>
                  <div>
                    <label
                      htmlFor="reset-token"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Reset token
                    </label>
                    <input
                      id="reset-token"
                      type="text"
                      required
                      value={resetToken}
                      onChange={(e) => setResetToken(e.target.value)}
                      placeholder="Paste token from email"
                      className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="reset-new-password"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      New password
                    </label>
                    <input
                      id="reset-new-password"
                      type="password"
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Minimum 8 characters"
                      className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                </>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="min-h-[44px] w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-60"
              >
                {submitting
                  ? 'Please wait...'
                  : mode === 'signin'
                    ? 'Sign In'
                    : mode === 'signup'
                      ? 'Create Account'
                      : resetStep === 'request'
                        ? 'Send Reset Link'
                        : 'Update Password'}
              </button>

              {mode === 'reset' && (
                <button
                  type="button"
                  onClick={() => {
                    setMode('signin');
                    setLocalError(null);
                  }}
                  className="w-full text-center text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                >
                  Back to Sign In
                </button>
              )}
            </form>

            <div className="my-5 flex items-center gap-3">
              <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
              <span className="text-xs text-slate-400">or</span>
              <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
            </div>

            <button
              type="button"
              onClick={handleGoogle}
              disabled={submitting}
              className="flex min-h-[44px] w-full items-center justify-center gap-2.5 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                />
              </svg>
              Continue with Google
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

interface OnboardingSetupProps {
  profile: Profile;
  onComplete: (settings: {
    currency: string;
    timezone: string;
    defaultReminderDays: number;
    dueTodayAlert: boolean;
    overdueAlert: boolean;
  }) => Promise<void>;
}

export const OnboardingSetup: React.FC<OnboardingSetupProps> = ({ profile, onComplete }) => {
  const browserTz = (() => {
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      return COMMON_TIMEZONES.includes(tz as (typeof COMMON_TIMEZONES)[number]) ? tz : profile.timezone;
    } catch {
      return profile.timezone;
    }
  })();

  const [currency, setCurrency] = useState(profile.currency || 'INR');
  const [timezone, setTimezone] = useState(browserTz || 'Asia/Kolkata');
  const [defaultReminderDays, setDefaultReminderDays] = useState(3);
  const [dueTodayAlert, setDueTodayAlert] = useState(true);
  const [overdueAlert, setOverdueAlert] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await onComplete({
        currency,
        timezone,
        defaultReminderDays,
        dueTodayAlert,
        overdueAlert,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save preferences.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-12 dark:bg-slate-950">
      <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-7 sm:p-9 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-3">
          <BrandLogo size={36} />
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">
              Set up your workspace
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Takes 15 seconds · You can change these anytime in Settings
            </p>
          </div>
        </div>

        {error && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-5">
          <div>
            <label
              htmlFor="onboard-currency"
              className="block text-sm font-medium text-slate-800 dark:text-slate-200"
            >
              Preferred Currency
            </label>
            <select
              id="onboard-currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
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
              htmlFor="onboard-timezone"
              className="block text-sm font-medium text-slate-800 dark:text-slate-200"
            >
              Your Timezone
            </label>
            <select
              id="onboard-timezone"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              {COMMON_TIMEZONES.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Used to compute accurate due-today and overdue dates in your local calendar.
            </p>
          </div>

          <div>
            <label
              htmlFor="onboard-reminder-days"
              className="block text-sm font-medium text-slate-800 dark:text-slate-200"
            >
              Default Reminder Timing
            </label>
            <select
              id="onboard-reminder-days"
              value={defaultReminderDays}
              onChange={(e) => setDefaultReminderDays(Number(e.target.value))}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              <option value={1}>1 day before due date</option>
              <option value={3}>3 days before due date</option>
              <option value={5}>5 days before due date</option>
              <option value={7}>7 days before due date</option>
            </select>
          </div>

          <div className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
            <label className="flex items-center justify-between gap-4">
              <span className="text-sm text-slate-700 dark:text-slate-300">
                Notify me on payment due dates
              </span>
              <input
                type="checkbox"
                checked={dueTodayAlert}
                onChange={(e) => setDueTodayAlert(e.target.checked)}
                className="h-4 w-4 accent-emerald-600"
              />
            </label>
            <label className="flex items-center justify-between gap-4">
              <span className="text-sm text-slate-700 dark:text-slate-300">
                Alert me about overdue unpaid bills
              </span>
              <input
                type="checkbox"
                checked={overdueAlert}
                onChange={(e) => setOverdueAlert(e.target.checked)}
                className="h-4 w-4 accent-emerald-600"
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            {saving ? 'Saving preferences...' : 'Enter BillBuddy Dashboard'}
          </button>
        </form>
      </div>
    </div>
  );
};
