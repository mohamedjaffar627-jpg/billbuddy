import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import {
  BILL_CATEGORIES,
  RECURRENCE_OPTIONS,
  SUPPORTED_CURRENCIES,
} from '../shared/constants.ts';
import { fromMinorUnits, validateBillPayload } from '../shared/dateAndFinance.ts';
import type { Bill } from '../types/billbuddy.ts';

interface BillModalProps {
  open: boolean;
  editingBill: Bill | null;
  defaultCurrency: string;
  defaultReminderDays: number;
  allowCustomReminderDays: boolean;
  todayYmd: string;
  onClose: () => void;
  onSave: (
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
  ) => Promise<void>;
}

export const BillModal: React.FC<BillModalProps> = ({
  open,
  editingBill,
  defaultCurrency,
  defaultReminderDays,
  allowCustomReminderDays,
  todayYmd,
  onClose,
  onSave,
}) => {
  const [name, setName] = useState('');
  const [category, setCategory] = useState<string>('Electricity');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState(defaultCurrency);
  const [dueDate, setDueDate] = useState(todayYmd);
  const [recurrence, setRecurrence] = useState<string>('monthly');
  const [reminderDaysBefore, setReminderDaysBefore] = useState<number>(defaultReminderDays);
  const [providerName, setProviderName] = useState('');
  const [notes, setNotes] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingBill) {
      setName(editingBill.name);
      setCategory(editingBill.category);
      setAmount(String(fromMinorUnits(editingBill.amountCents, editingBill.currency)));
      setCurrency(editingBill.currency);
      setDueDate(editingBill.dueDate);
      setRecurrence(editingBill.recurrence);
      setReminderDaysBefore(editingBill.reminderDaysBefore);
      setProviderName(editingBill.providerName ?? '');
      setNotes(editingBill.notes ?? '');
      setIdempotencyKey('');
    } else {
      setName('');
      setCategory('Electricity');
      setAmount('');
      setCurrency(defaultCurrency);
      setDueDate(todayYmd);
      setRecurrence('monthly');
      setReminderDaysBefore(defaultReminderDays);
      setProviderName('');
      setNotes('');
      setIdempotencyKey(
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random()}`,
      );
    }
    setFieldErrors({});
    setSubmitError(null);
    setSaving(false);
  }, [open, editingBill, defaultCurrency, defaultReminderDays, todayYmd]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    const validation = validateBillPayload({
      name,
      category,
      amount,
      currency,
      dueDate,
      recurrence,
      reminderDaysBefore,
      providerName,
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
      await onSave(
        {
          name: name.trim(),
          category,
          amount,
          currency,
          dueDate,
          recurrence,
          reminderDaysBefore,
          providerName: providerName.trim(),
          notes: notes.trim(),
          idempotencyKey: editingBill ? undefined : idempotencyKey,
        },
        editingBill?.id,
      );
      onClose();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Unable to save bill.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-0 sm:items-center sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bill-modal-title"
    >
      <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-2xl border border-slate-200 bg-white p-6 shadow-xl sm:max-w-lg sm:rounded-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
          <div>
            <h2 id="bill-modal-title" className="text-lg font-bold text-slate-900 dark:text-white">
              {editingBill ? 'Edit Bill' : 'Add New Bill'}
            </h2>
            {editingBill && editingBill.recurrence !== 'one_time' && (
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Editing only updates this bill occurrence and preserves past payment history.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {submitError && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
          >
            {submitError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="bill-name"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Bill Name *
            </label>
            <input
              id="bill-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. BESCOM Electricity, Home Rent, Airtel Fiber"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            {fieldErrors.name && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">{fieldErrors.name}</p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="bill-category"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Category *
              </label>
              <select
                id="bill-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                {BILL_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
              {fieldErrors.category && (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                  {fieldErrors.category}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="bill-provider"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Provider Name (optional)
              </label>
              <input
                id="bill-provider"
                type="text"
                value={providerName}
                onChange={(e) => setProviderName(e.target.value)}
                placeholder="e.g. Tata Power, ACT Fibernet"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="bill-amount"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Amount *
              </label>
              <input
                id="bill-amount"
                type="number"
                step="0.01"
                min="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm tabular-nums text-slate-900 focus:border-emerald-600 focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
              {fieldErrors.amount && (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">{fieldErrors.amount}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="bill-currency"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Currency *
              </label>
              <select
                id="bill-currency"
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                {SUPPORTED_CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} ({c.symbol.trim()})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="bill-due-date"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Due Date *
              </label>
              <input
                id="bill-due-date"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
              {fieldErrors.dueDate && (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                  {fieldErrors.dueDate}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="bill-recurrence"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Recurrence *
              </label>
              <select
                id="bill-recurrence"
                value={recurrence}
                onChange={(e) => setRecurrence(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                {RECURRENCE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="bill-reminder"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Reminder Schedule
            </label>
            {allowCustomReminderDays ? (
              <div className="mt-1 flex items-center gap-2">
                <input
                  id="bill-reminder"
                  type="number"
                  min={0}
                  max={30}
                  value={reminderDaysBefore}
                  onChange={(e) => setReminderDaysBefore(Number(e.target.value))}
                  className="w-24 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-emerald-600 focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  days before due date (0–30)
                </span>
              </div>
            ) : (
              <select
                id="bill-reminder"
                value={reminderDaysBefore}
                onChange={(e) => setReminderDaysBefore(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value={1}>1 day before due date</option>
                <option value={3}>3 days before due date (Standard)</option>
                <option value={7}>7 days before due date</option>
              </select>
            )}
            {fieldErrors.reminderDaysBefore && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                {fieldErrors.reminderDaysBefore}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="bill-notes"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Notes (optional)
            </label>
            <textarea
              id="bill-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Consumer number, meter reference, or reminder note"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="min-h-[42px] rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[42px] rounded-lg bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {saving ? 'Saving...' : editingBill ? 'Save Changes' : 'Save Bill'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
