import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Bell,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  Crown,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Receipt,
  RefreshCw,
  Settings,
  X,
} from 'lucide-react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { AnalyticsView } from './components/AnalyticsView.tsx';
import { AuthScreen, OnboardingSetup } from './components/AuthOnboarding.tsx';
import { BillModal } from './components/BillModal.tsx';
import { BillsView } from './components/BillsView.tsx';
import { BrandLogo } from './components/BrandLogo.tsx';
import { ConfirmDialog } from './components/ConfirmDialog.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { HistoryView } from './components/HistoryView.tsx';
import { NotificationsView } from './components/NotificationsView.tsx';
import { PayBillModal } from './components/PayBillModal.tsx';
import { PricingView } from './components/PricingView.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { DashboardSkeleton } from './components/Skeletons.tsx';
import { SubscriptionsView } from './components/SubscriptionsView.tsx';
import { apiRequest, setAuthTokenGetter } from './lib/api.ts';
import { auth, googleAuthProvider } from './lib/firebase.ts';
import type { PlanId } from './shared/constants.ts';
import { getTodayInTimezone } from './shared/dateAndFinance.ts';
import type {
  Bill,
  NotificationPref,
  SubscriptionItem,
  WorkspaceSnapshot,
} from './types/billbuddy.ts';

type NavTab =
  | 'dashboard'
  | 'bills'
  | 'subscriptions'
  | 'analytics'
  | 'history'
  | 'notifications'
  | 'pricing'
  | 'settings';

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [passwordToken, setPasswordToken] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const [snapshot, setSnapshot] = useState<WorkspaceSnapshot | null>(null);
  const [loadingSnapshot, setLoadingSnapshot] = useState(false);
  const [snapshotError, setSnapshotError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [historyFilter, setHistoryFilter] = useState('');
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);

  const [billModalOpen, setBillModalOpen] = useState(false);
  const [editingBill, setEditingBill] = useState<Bill | null>(null);
  const [payingBill, setPayingBill] = useState<Bill | null>(null);

  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    description: string;
    confirmLabel: string;
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [confirmLoading, setConfirmLoading] = useState(false);

  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const notifiedIdsRef = useRef<Set<number>>(new Set());

  const showToast = useCallback((message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  // Keep API client token getter synchronized in memory
  useEffect(() => {
    if (passwordToken) {
      setAuthTokenGetter(async () => passwordToken);
    } else if (firebaseUser) {
      setAuthTokenGetter(async () => firebaseUser.getIdToken());
    } else {
      setAuthTokenGetter(async () => null);
    }
  }, [firebaseUser, passwordToken]);

  const isAuthenticated = Boolean(passwordToken || firebaseUser);

  const loadSnapshot = useCallback(async () => {
    if (!isAuthenticated) return;
    setLoadingSnapshot(true);
    setSnapshotError(null);
    try {
      const data = await apiRequest<WorkspaceSnapshot>('/api/snapshot');
      setSnapshot(data);
    } catch (err) {
      setSnapshotError(
        err instanceof Error ? err.message : 'Unable to load your BillBuddy workspace.',
      );
    } finally {
      setLoadingSnapshot(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (isAuthenticated) {
      loadSnapshot();
    } else {
      setSnapshot(null);
      setSnapshotError(null);
    }
  }, [isAuthenticated, loadSnapshot]);

  // Sync light/dark theme class on <html>
  useEffect(() => {
    const isDark = snapshot?.profile?.theme === 'dark';
    document.documentElement.classList.toggle('dark', Boolean(isDark));
  }, [snapshot?.profile?.theme]);

  // Show subtle browser notification if permitted and enabled
  useEffect(() => {
    if (!snapshot?.notificationPreferences?.pushEnabled) return;
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission !== 'granted') return;

    const unread = snapshot.notifications.filter(
      (n) => n.status === 'unread' && !notifiedIdsRef.current.has(n.id),
    );
    if (unread.length > 0) {
      const first = unread[0];
      notifiedIdsRef.current.add(first.id);
      try {
        new Notification(first.title, { body: first.message });
      } catch {
        // Ignore browser notification errors in restricted contexts
      }
    }
  }, [snapshot]);

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setPasswordToken(null);
    await signInWithPopup(auth, googleAuthProvider);
  };

  const handlePasswordAuthSuccess = async (token: string) => {
    if (firebaseUser) {
      await signOut(auth).catch(() => {});
    }
    setPasswordToken(token);
  };

  const handleSignOut = async () => {
    setPasswordToken(null);
    setSnapshot(null);
    setActiveTab('dashboard');
    setMobileMoreOpen(false);
    document.documentElement.classList.remove('dark');
    if (firebaseUser) {
      await signOut(auth).catch(() => {});
    }
  };

  const handleCompleteOnboarding = async (settings: {
    currency: string;
    timezone: string;
    defaultReminderDays: number;
    dueTodayAlert: boolean;
    overdueAlert: boolean;
  }) => {
    await apiRequest('/api/me', {
      method: 'PATCH',
      body: JSON.stringify({
        currency: settings.currency,
        timezone: settings.timezone,
        onboardingCompleted: true,
      }),
    });
    await apiRequest('/api/notifications/preferences', {
      method: 'PATCH',
      body: JSON.stringify({
        defaultReminderDays: settings.defaultReminderDays,
        dueTodayAlert: settings.dueTodayAlert,
        overdueAlert: settings.overdueAlert,
        inAppEnabled: true,
        subscriptionRenewalAlert: true,
      }),
    });
    await loadSnapshot();
    showToast('Workspace ready. Welcome to BillBuddy!');
  };

  const handleSaveBill = async (
    payload: {
      name: string;
      category: string;
      amount: string;
      currency: string;
      dueDate: string;
      recurrence: string;
      reminderDaysBefore: number;
      providerName: string;
      notes: string;
      idempotencyKey?: string;
    },
    editingId?: number,
  ) => {
    if (editingId) {
      await apiRequest(`/api/bills/${editingId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      showToast('Bill updated.');
    } else {
      await apiRequest('/api/bills', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      showToast('Bill added.');
    }
    await loadSnapshot();
  };

  const handleDeleteBill = (bill: Bill) => {
    setConfirmState({
      open: true,
      title: `Delete "${bill.name}"?`,
      description:
        'This removes the bill from your active schedule. Any historical payment records for this bill will remain safely preserved in Payment History.',
      confirmLabel: 'Delete Bill',
      onConfirm: async () => {
        await apiRequest(`/api/bills/${bill.id}`, { method: 'DELETE' });
        await loadSnapshot();
        showToast('Bill deleted. Payment history preserved.');
      },
    });
  };

  const handleConfirmPay = async (
    billId: number,
    payload: {
      amount: string;
      paidAt: string;
      paymentMethod: string;
      transactionRef: string;
      notes: string;
      idempotencyKey: string;
    },
  ) => {
    const res = await apiRequest<{ alreadyPaid?: boolean; nextOccurrence?: Bill | null }>(
      `/api/bills/${billId}/pay`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
    await loadSnapshot();
    if (res.alreadyPaid) {
      showToast('Payment was already recorded for this bill.');
    } else if (res.nextOccurrence) {
      showToast(`Payment recorded. Next due date scheduled for ${res.nextOccurrence.dueDate}.`);
    } else {
      showToast('Payment recorded in your ledger.');
    }
  };

  const handleSaveSubscription = async (
    payload: Record<string, unknown>,
    editingId?: number,
  ) => {
    if (editingId) {
      await apiRequest(`/api/subscriptions/${editingId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      showToast('Subscription updated.');
    } else {
      await apiRequest('/api/subscriptions', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      showToast('Subscription added.');
    }
    await loadSnapshot();
  };

  const handleMarkRenewed = async (sub: SubscriptionItem) => {
    try {
      await apiRequest(`/api/subscriptions/${sub.id}/mark-renewed`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      await loadSnapshot();
      showToast(`${sub.serviceName} renewal logged and next date updated.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to log renewal.', 'error');
    }
  };

  const handleDeleteSubscription = (sub: SubscriptionItem) => {
    setConfirmState({
      open: true,
      title: `Remove "${sub.serviceName}"?`,
      description:
        'Removing this subscription deletes it from your tracker. Remember to cancel directly with the service provider if you still have an active billing plan.',
      confirmLabel: 'Remove Subscription',
      onConfirm: async () => {
        await apiRequest(`/api/subscriptions/${sub.id}`, { method: 'DELETE' });
        await loadSnapshot();
        showToast('Subscription removed.');
      },
    });
  };

  const handleUpdateNotificationPrefs = async (prefs: Partial<NotificationPref>) => {
    await apiRequest('/api/notifications/preferences', {
      method: 'PATCH',
      body: JSON.stringify(prefs),
    });
    await loadSnapshot();
  };

  const handleMarkNotificationRead = async (id: number) => {
    await apiRequest(`/api/notifications/${id}/read`, { method: 'POST' });
    await loadSnapshot();
  };

  const handleMarkAllNotificationsRead = async () => {
    await apiRequest('/api/notifications/read-all', { method: 'POST' });
    await loadSnapshot();
  };

  const handleUpdateProfile = async (updates: {
    displayName?: string;
    currency?: string;
    timezone?: string;
    theme?: 'light' | 'dark';
  }) => {
    await apiRequest('/api/me', {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
    await loadSnapshot();
  };

  const handleExportJson = async () => {
    try {
      const data = await apiRequest<unknown>('/api/export?format=json');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'billbuddy-backup.json';
      a.click();
      URL.revokeObjectURL(url);
      showToast('JSON backup downloaded.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Export failed.', 'error');
    }
  };

  const handleExportCsv = async () => {
    try {
      const token = passwordToken || (firebaseUser ? await firebaseUser.getIdToken() : null);
      const res = await fetch('/api/export?format=csv', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'CSV export failed.');
      }
      const csvText = await res.text();
      const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'billbuddy-report.csv';
      a.click();
      URL.revokeObjectURL(url);
      showToast('CSV financial report downloaded.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Export failed.', 'error');
    }
  };

  const handleDemoActivate = async (planId: PlanId) => {
    await apiRequest('/api/billing/demo-activate', {
      method: 'POST',
      body: JSON.stringify({ planId }),
    });
    await loadSnapshot();
  };

  const handleDowngradeFree = async () => {
    await apiRequest('/api/billing/downgrade', { method: 'POST' });
    await loadSnapshot();
  };

  const handleStartRazorpayCheckout = async (planId: 'premium_monthly' | 'premium_yearly') => {
    const order = await apiRequest<{
      orderId: string;
      amount: number;
      currency: string;
      keyId: string;
    }>('/api/billing/razorpay/order', {
      method: 'POST',
      body: JSON.stringify({ planId }),
    });

    await new Promise<void>((resolve, reject) => {
      const existingScript = document.querySelector('script[src*="checkout.razorpay.com"]');
      const launch = () => {
        const Rzp = (window as unknown as { Razorpay?: new (opts: Record<string, unknown>) => { open: () => void } }).Razorpay;
        if (!Rzp) {
          reject(new Error('Razorpay checkout failed to load.'));
          return;
        }
        const rzp = new Rzp({
          key: order.keyId,
          amount: order.amount,
          currency: order.currency,
          name: 'BillBuddy',
          description: planId === 'premium_yearly' ? 'Premium Yearly (₹299/yr)' : 'Premium Monthly (₹39/mo)',
          order_id: order.orderId,
          handler: async (resp: {
            razorpay_order_id: string;
            razorpay_payment_id: string;
            razorpay_signature: string;
          }) => {
            try {
              await apiRequest('/api/billing/razorpay/verify', {
                method: 'POST',
                body: JSON.stringify({
                  planId,
                  razorpayOrderId: resp.razorpay_order_id,
                  razorpayPaymentId: resp.razorpay_payment_id,
                  razorpaySignature: resp.razorpay_signature,
                }),
              });
              await loadSnapshot();
              resolve();
            } catch (err) {
              reject(err);
            }
          },
          modal: {
            ondismiss: () => reject(new Error('Checkout cancelled.')),
          },
        });
        rzp.open();
      };

      if (existingScript) {
        launch();
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.onload = launch;
      script.onerror = () => reject(new Error('Unable to load Razorpay script.'));
      document.body.appendChild(script);
    });
  };

  const handleRequestDeleteAccount = () => {
    setConfirmState({
      open: true,
      title: 'Delete your BillBuddy account?',
      description:
        'This action is permanent and will immediately erase your profile, bills, subscriptions, notification logs, and payment history. Export a backup first if needed.',
      confirmLabel: 'Delete Permanently',
      onConfirm: async () => {
        await apiRequest('/api/account', { method: 'DELETE' });
        await handleSignOut();
      },
    });
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 p-6 dark:bg-slate-950">
        <div className="mx-auto max-w-6xl">
          <DashboardSkeleton />
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <AuthScreen
        onPasswordAuthSuccess={handlePasswordAuthSuccess}
        onGoogleSignIn={handleGoogleSignIn}
        authError={authError}
        clearAuthError={() => setAuthError(null)}
      />
    );
  }

  if (loadingSnapshot && !snapshot) {
    return (
      <div className="min-h-screen bg-slate-50 p-6 dark:bg-slate-950">
        <div className="mx-auto max-w-6xl">
          <DashboardSkeleton />
        </div>
      </div>
    );
  }

  if (snapshotError && !snapshot) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4 dark:bg-slate-950">
        <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center dark:border-slate-800 dark:bg-slate-900">
          <h1 className="text-lg font-bold text-slate-900 dark:text-white">
            Unable to load workspace
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{snapshotError}</p>
          <div className="mt-5 flex justify-center gap-3">
            <button
              type="button"
              onClick={loadSnapshot}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              <RefreshCw className="h-4 w-4" />
              Retry
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="min-h-[42px] rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!snapshot) return null;

  if (!snapshot.profile.onboardingCompleted) {
    return <OnboardingSetup profile={snapshot.profile} onComplete={handleCompleteOnboarding} />;
  }

  const todayYmd = getTodayInTimezone(snapshot.profile.timezone);
  const unreadNotifs = snapshot.notifications.filter((n) => n.status === 'unread').length;

  const navItems: Array<{
    id: NavTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    count?: number;
  }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'bills', label: 'Bills', icon: Receipt },
    { id: 'subscriptions', label: 'Subscriptions', icon: CalendarClock },
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
    { id: 'history', label: 'Payment History', icon: History },
    { id: 'notifications', label: 'Notifications', icon: Bell, count: unreadNotifs },
    { id: 'pricing', label: 'Pricing', icon: Crown },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const openQuickAddBill = () => {
    if (
      snapshot.entitlement.limits.maxActiveBills !== null &&
      snapshot.bills.filter((b) => !b.isDeleted && b.status === 'unpaid').length >=
        snapshot.entitlement.limits.maxActiveBills
    ) {
      setActiveTab('pricing');
      showToast('Free plan allows 5 active unpaid bills. Upgrade for unlimited bills.', 'error');
      return;
    }
    setEditingBill(null);
    setBillModalOpen(true);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <div className="flex min-h-screen">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:border-r lg:border-slate-200 lg:bg-white dark:lg:border-slate-800 dark:lg:bg-slate-900">
          <div className="flex h-16 items-center gap-2.5 border-b border-slate-100 px-5 dark:border-slate-800">
            <BrandLogo size={32} />
            <div className="min-w-0">
              <span className="block font-display text-base font-bold tracking-tight text-slate-900 dark:text-white">
                BillBuddy
              </span>
              <span className="block truncate text-[11px] text-slate-500 dark:text-slate-400">
                Never miss a payment again
              </span>
            </div>
          </div>

          <nav className="flex-1 space-y-1 p-3" aria-label="Primary navigation">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id !== 'history') setHistoryFilter('');
                    setActiveTab(item.id);
                  }}
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {item.count !== undefined && item.count > 0 && (
                    <span className="font-mono text-xs font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="border-t border-slate-100 p-4 dark:border-slate-800">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                {snapshot.profile.displayName || snapshot.profile.email}
              </p>
              <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                {snapshot.entitlement.isPremium
                  ? snapshot.entitlement.isDemoMode
                    ? 'Premium (Demo Preview)'
                    : 'Premium Active'
                  : 'Free Plan'}
              </p>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="mt-3 flex w-full items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </aside>

        {/* Main Content Area */}
        <div className="flex min-w-0 flex-1 flex-col pb-20 lg:pb-0">
          {/* Top Bar */}
          <header className="sticky top-0 z-30 flex h-14 lg:h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white/95 px-4 backdrop-blur-xs sm:px-6 dark:border-slate-800 dark:bg-slate-900/95">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="lg:hidden">
                <BrandLogo size={28} />
              </div>
              <span className="font-display text-base font-bold text-slate-900 truncate dark:text-white lg:hidden">
                BillBuddy
              </span>
              <span className="hidden lg:inline text-sm font-semibold text-slate-700 dark:text-slate-200">
                {navItems.find((i) => i.id === activeTab)?.label}
              </span>
            </div>

            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setActiveTab('notifications')}
                aria-label={`Open notifications (${unreadNotifs} unread)`}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Bell className="h-4 w-4" />
                {unreadNotifs > 0 && (
                  <span className="font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                    {unreadNotifs}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={openQuickAddBill}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 whitespace-nowrap shrink-0"
              >
                <Plus className="h-4 w-4" />
                <span>Add Bill</span>
              </button>
            </div>
          </header>

          <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
            {snapshotError && (
              <div className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                <span>{snapshotError}</span>
                <button
                  type="button"
                  onClick={loadSnapshot}
                  className="rounded-md border border-red-300 px-3 py-1 text-xs font-semibold hover:bg-red-100"
                >
                  Retry
                </button>
              </div>
            )}

            {activeTab === 'dashboard' && (
              <DashboardView
                profile={snapshot.profile}
                bills={snapshot.bills}
                paymentRecords={snapshot.paymentRecords}
                notifications={snapshot.notifications}
                onQuickAddBill={openQuickAddBill}
                onMarkPaid={(bill) => setPayingBill(bill)}
                onDismissNotification={handleMarkNotificationRead}
                onNavigate={(tab) => setActiveTab(tab)}
              />
            )}

            {activeTab === 'bills' && (
              <BillsView
                profile={snapshot.profile}
                bills={snapshot.bills}
                entitlement={snapshot.entitlement}
                onAddBill={openQuickAddBill}
                onEditBill={(bill) => {
                  setEditingBill(bill);
                  setBillModalOpen(true);
                }}
                onDeleteBill={handleDeleteBill}
                onMarkPaid={(bill) => setPayingBill(bill)}
                onViewHistory={(nameFilter) => {
                  setHistoryFilter(nameFilter ?? '');
                  setActiveTab('history');
                }}
                onOpenPricing={() => setActiveTab('pricing')}
              />
            )}

            {activeTab === 'subscriptions' && (
              <SubscriptionsView
                profile={snapshot.profile}
                subscriptions={snapshot.subscriptions}
                entitlement={snapshot.entitlement}
                onSaveSubscription={handleSaveSubscription}
                onMarkRenewed={handleMarkRenewed}
                onDeleteSubscription={handleDeleteSubscription}
                onOpenPricing={() => setActiveTab('pricing')}
              />
            )}

            {activeTab === 'analytics' && (
              <AnalyticsView
                profile={snapshot.profile}
                bills={snapshot.bills}
                paymentRecords={snapshot.paymentRecords}
                entitlement={snapshot.entitlement}
                onExportCsv={handleExportCsv}
                onOpenPricing={() => setActiveTab('pricing')}
              />
            )}

            {activeTab === 'history' && (
              <HistoryView
                profile={snapshot.profile}
                paymentRecords={snapshot.paymentRecords}
                initialSearch={historyFilter}
              />
            )}

            {activeTab === 'notifications' && (
              <NotificationsView
                profile={snapshot.profile}
                preferences={snapshot.notificationPreferences}
                notifications={snapshot.notifications}
                emailConfigured={snapshot.emailConfigured}
                onUpdatePreferences={handleUpdateNotificationPrefs}
                onMarkRead={handleMarkNotificationRead}
                onMarkAllRead={handleMarkAllNotificationsRead}
              />
            )}

            {activeTab === 'pricing' && (
              <PricingView
                profile={snapshot.profile}
                entitlement={snapshot.entitlement}
                paymentStatus={snapshot.paymentStatus}
                onDemoActivate={handleDemoActivate}
                onStartRazorpayCheckout={handleStartRazorpayCheckout}
                onDowngradeFree={handleDowngradeFree}
              />
            )}

            {activeTab === 'settings' && (
              <SettingsView
                profile={snapshot.profile}
                entitlement={snapshot.entitlement}
                onUpdateProfile={handleUpdateProfile}
                onExportJson={handleExportJson}
                onExportCsv={handleExportCsv}
                onRequestDeleteAccount={handleRequestDeleteAccount}
                onOpenNotifications={() => setActiveTab('notifications')}
                onOpenPricing={() => setActiveTab('pricing')}
              />
            )}
          </main>
        </div>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-40 grid h-16 grid-cols-5 border-t border-slate-200 bg-white/95 backdrop-blur-xs lg:hidden dark:border-slate-800 dark:bg-slate-900/95"
      >
        {(
          [
            { id: 'dashboard', label: 'Home', icon: LayoutDashboard },
            { id: 'bills', label: 'Bills', icon: Receipt },
            { id: 'subscriptions', label: 'Subs', icon: CreditCard },
            { id: 'analytics', label: 'Stats', icon: BarChart3 },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id && !mobileMoreOpen;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setMobileMoreOpen(false);
                setActiveTab(tab.id);
              }}
              className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
                active
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span>{tab.label}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setMobileMoreOpen((v) => !v)}
          className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
            mobileMoreOpen ||
            activeTab === 'history' ||
            activeTab === 'notifications' ||
            activeTab === 'pricing' ||
            activeTab === 'settings'
              ? 'text-emerald-700 dark:text-emerald-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Menu className="h-5 w-5" />
          <span>More</span>
        </button>
      </nav>

      {/* Mobile More Bottom Sheet */}
      {mobileMoreOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-slate-950/50 lg:hidden"
          onClick={() => setMobileMoreOpen(false)}
        >
          <div
            className="w-full rounded-t-2xl border-t border-slate-200 bg-white p-5 pb-8 dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <span className="text-sm font-bold text-slate-900 dark:text-white">
                More Workspace Tools
              </span>
              <button
                type="button"
                onClick={() => setMobileMoreOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400"
                aria-label="Close menu"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 space-y-1">
              {(
                [
                  { id: 'history', label: 'Payment History', icon: History },
                  { id: 'notifications', label: `Notifications (${unreadNotifs})`, icon: Bell },
                  { id: 'pricing', label: 'Plans & Pricing', icon: Crown },
                  { id: 'settings', label: 'Settings', icon: Settings },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMoreOpen(false);
                    }}
                    className="flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={handleSignOut}
                className="flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30"
              >
                <LogOut className="h-4 w-4" />
                Sign Out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      <BillModal
        open={billModalOpen}
        editingBill={editingBill}
        defaultCurrency={snapshot.profile.currency}
        defaultReminderDays={snapshot.notificationPreferences.defaultReminderDays}
        allowCustomReminderDays={snapshot.entitlement.limits.allowCustomReminderDays}
        todayYmd={todayYmd}
        onClose={() => {
          setBillModalOpen(false);
          setEditingBill(null);
        }}
        onSave={handleSaveBill}
      />

      <PayBillModal
        bill={payingBill}
        todayYmd={todayYmd}
        onClose={() => setPayingBill(null)}
        onConfirmPay={handleConfirmPay}
      />

      <ConfirmDialog
        open={Boolean(confirmState?.open)}
        title={confirmState?.title ?? ''}
        description={confirmState?.description ?? ''}
        confirmLabel={confirmState?.confirmLabel ?? 'Confirm'}
        destructive
        loading={confirmLoading}
        onCancel={() => setConfirmState(null)}
        onConfirm={async () => {
          if (!confirmState) return;
          setConfirmLoading(true);
          try {
            await confirmState.onConfirm();
            setConfirmState(null);
          } catch (err) {
            showToast(err instanceof Error ? err.message : 'Action failed.', 'error');
          } finally {
            setConfirmLoading(false);
          }
        }}
      />

      {/* Toast Feedback */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-20 right-4 z-50 flex max-w-sm items-center gap-2.5 rounded-xl border px-4 py-3 text-sm font-medium shadow-lg lg:bottom-6 ${
            toast.type === 'error'
              ? 'border-red-200 bg-red-50 text-red-800 dark:border-red-900/60 dark:bg-red-950 dark:text-red-200'
              : 'border-emerald-200 bg-white text-slate-900 dark:border-emerald-900/60 dark:bg-slate-900 dark:text-white'
          }`}
        >
          <CheckCircle2
            className={`h-4 w-4 shrink-0 ${
              toast.type === 'error' ? 'text-red-600' : 'text-emerald-600'
            }`}
          />
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}
