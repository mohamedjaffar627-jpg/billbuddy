import React, { useState } from 'react';
import { Check, Info, ShieldCheck } from 'lucide-react';
import { FREE_PLAN_LIMITS, PLANS, type PlanId } from '../shared/constants.ts';
import type { EffectiveEntitlement, PaymentGatewayStatus, Profile } from '../types/billbuddy.ts';

interface PricingViewProps {
  profile: Profile;
  entitlement: EffectiveEntitlement;
  paymentStatus: PaymentGatewayStatus;
  onDemoActivate: (planId: PlanId) => Promise<void>;
  onStartRazorpayCheckout: (planId: 'premium_monthly' | 'premium_yearly') => Promise<void>;
  onDowngradeFree: () => Promise<void>;
}

export const PricingView: React.FC<PricingViewProps> = ({
  entitlement,
  paymentStatus,
  onDemoActivate,
  onStartRazorpayCheckout,
  onDowngradeFree,
}) => {
  const [busyPlan, setBusyPlan] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleSelectPlan = async (planId: 'premium_monthly' | 'premium_yearly') => {
    setBusyPlan(planId);
    setError(null);
    setSuccess(null);
    try {
      if (paymentStatus.configured) {
        await onStartRazorpayCheckout(planId);
        setSuccess('Payment verified and Premium access activated.');
      } else {
        await onDemoActivate(planId);
        setSuccess('Demo preview Premium activated. No real charge was made.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update subscription plan.');
    } finally {
      setBusyPlan(null);
    }
  };

  const handleDowngrade = async () => {
    setBusyPlan('free');
    setError(null);
    setSuccess(null);
    try {
      await onDowngradeFree();
      setSuccess('Switched back to the Free plan.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to switch plan.');
    } finally {
      setBusyPlan(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Plans & Billing
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Transparent limits with server-verified access control
        </p>
      </div>

      {/* Payment Mode Notice */}
      {!paymentStatus.configured ? (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
          <Info className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
          <div>
            <p className="font-semibold">Demo Subscription Mode Active</p>
            <p className="mt-0.5 text-xs leading-relaxed">
              No external payment gateway is connected. You can activate Monthly (₹39) or Yearly (₹299) preview mode below to test all Premium features without entering card details or creating any real charges.
            </p>
          </div>
        </div>
      ) : (
        <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <div>
            <p className="font-semibold">Live Checkout Enabled (Razorpay)</p>
            <p className="mt-0.5 text-xs">
              All payments are verified cryptographically on our server before activating Premium access.
            </p>
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {success && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
          {success}
        </div>
      )}

      {/* Plan cards */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Free Plan */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {PLANS.free.audience}
            </p>
            <h2 className="mt-1 text-xl font-bold text-slate-900 dark:text-white">Free Plan</h2>
            <p className="mt-3 font-mono text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
              ₹0
              <span className="ml-1.5 font-sans text-xs font-normal text-slate-500">
                / forever
              </span>
            </p>

            <ul className="mt-6 space-y-2.5 text-sm text-slate-600 dark:text-slate-300">
              <li className="flex items-start gap-2">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                Up to {FREE_PLAN_LIMITS.maxActiveBills} active unpaid bills
              </li>
              <li className="flex items-start gap-2">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                Up to {FREE_PLAN_LIMITS.maxActiveSubscriptions} active subscriptions
              </li>
              <li className="flex items-start gap-2">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                Basic monthly spending summary
              </li>
              <li className="flex items-start gap-2">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                Standard reminders (1, 3, or 7 days)
              </li>
            </ul>
          </div>

          <div className="mt-6 border-t border-slate-100 pt-4 dark:border-slate-800">
            {entitlement.plan === 'free' ? (
              <div className="rounded-lg bg-slate-100 py-2.5 text-center text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                Current Active Plan
              </div>
            ) : (
              <button
                type="button"
                disabled={busyPlan !== null}
                onClick={handleDowngrade}
                className="min-h-[42px] w-full rounded-lg border border-slate-300 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {busyPlan === 'free' ? 'Switching...' : 'Switch to Free'}
              </button>
            )}
          </div>
        </div>

        {/* Premium Monthly */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div>
            <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
              {PLANS.premium_monthly.audience}
            </p>
            <h2 className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
              Premium Monthly
            </h2>
            <p className="mt-3 font-mono text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
              ₹39
              <span className="ml-1.5 font-sans text-xs font-normal text-slate-500">
                / month
              </span>
            </p>

            <ul className="mt-6 space-y-2.5 text-sm text-slate-600 dark:text-slate-300">
              <li className="flex items-start gap-2">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                Unlimited active bills & recurring schedules
              </li>
              <li className="flex items-start gap-2">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                Unlimited subscription renewal tracking
              </li>
              <li className="flex items-start gap-2">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                Custom reminder schedules (0–30 days)
              </li>
              <li className="flex items-start gap-2">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                Weekly & yearly expense analytics
              </li>
              <li className="flex items-start gap-2">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                CSV financial report exports
              </li>
            </ul>
          </div>

          <div className="mt-6 border-t border-slate-100 pt-4 dark:border-slate-800">
            {entitlement.plan === 'premium_monthly' ? (
              <div className="rounded-lg bg-emerald-50 py-2.5 text-center text-xs font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                Active {entitlement.isDemoMode ? '(Demo Preview)' : ''}
              </div>
            ) : (
              <button
                type="button"
                disabled={busyPlan !== null}
                onClick={() => handleSelectPlan('premium_monthly')}
                className="min-h-[42px] w-full rounded-lg bg-emerald-600 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {busyPlan === 'premium_monthly'
                  ? 'Activating...'
                  : paymentStatus.configured
                    ? 'Subscribe ₹39/month'
                    : 'Try Monthly Preview (Demo Mode)'}
              </button>
            )}
          </div>
        </div>

        {/* Premium Yearly */}
        <div className="flex flex-col justify-between rounded-2xl border-2 border-emerald-600 bg-white p-6 dark:border-emerald-500 dark:bg-slate-900">
          <div>
            <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              {PLANS.premium_yearly.audience}
            </p>
            <h2 className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
              Premium Yearly
            </h2>
            <p className="mt-3 font-mono text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
              ₹299
              <span className="ml-1.5 font-sans text-xs font-normal text-slate-500">
                / year (₹24.92/mo)
              </span>
            </p>

            <ul className="mt-6 space-y-2.5 text-sm text-slate-600 dark:text-slate-300">
              <li className="flex items-start gap-2">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                All Premium Monthly features included
              </li>
              <li className="flex items-start gap-2">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                Save ₹169 annually vs monthly billing
              </li>
              <li className="flex items-start gap-2">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                Full-year audit ledger & CSV exports
              </li>
            </ul>
          </div>

          <div className="mt-6 border-t border-slate-100 pt-4 dark:border-slate-800">
            {entitlement.plan === 'premium_yearly' ? (
              <div className="rounded-lg bg-emerald-50 py-2.5 text-center text-xs font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                Active {entitlement.isDemoMode ? '(Demo Preview)' : ''}
              </div>
            ) : (
              <button
                type="button"
                disabled={busyPlan !== null}
                onClick={() => handleSelectPlan('premium_yearly')}
                className="min-h-[42px] w-full rounded-lg bg-emerald-600 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {busyPlan === 'premium_yearly'
                  ? 'Activating...'
                  : paymentStatus.configured
                    ? 'Subscribe ₹299/year'
                    : 'Try Yearly Preview (Demo Mode)'}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Concrete comparison table */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
          Plan Limits & Billing Terms
        </h3>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="py-2 pr-4">Capability</th>
                <th className="py-2 px-4">Free</th>
                <th className="py-2 px-4">Premium Monthly (₹39)</th>
                <th className="py-2 pl-4">Premium Yearly (₹299)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700 dark:divide-slate-800 dark:text-slate-300">
              <tr>
                <td className="py-2.5 pr-4 font-medium">Active unpaid bills</td>
                <td className="py-2.5 px-4 font-mono tabular-nums">5 max</td>
                <td className="py-2.5 px-4">Unlimited</td>
                <td className="py-2.5 pl-4">Unlimited</td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-medium">Active subscriptions</td>
                <td className="py-2.5 px-4 font-mono tabular-nums">2 max</td>
                <td className="py-2.5 px-4">Unlimited</td>
                <td className="py-2.5 pl-4">Unlimited</td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-medium">Reminder lead time</td>
                <td className="py-2.5 px-4">1, 3, or 7 days</td>
                <td className="py-2.5 px-4">Custom (0–30 days)</td>
                <td className="py-2.5 pl-4">Custom (0–30 days)</td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-medium">Analytics periods</td>
                <td className="py-2.5 px-4">Monthly summary</td>
                <td className="py-2.5 px-4">Weekly, Monthly, Yearly</td>
                <td className="py-2.5 pl-4">Weekly, Monthly, Yearly</td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-medium">Report export</td>
                <td className="py-2.5 px-4">JSON backup</td>
                <td className="py-2.5 px-4">JSON + CSV report</td>
                <td className="py-2.5 pl-4">JSON + CSV report</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
          Billing terms: Paid plans grant 30 days (Monthly) or 365 days (Yearly) of Premium access upon server-side payment verification. You may downgrade to Free anytime; your stored payment history remains intact.
        </p>
      </div>
    </div>
  );
};
