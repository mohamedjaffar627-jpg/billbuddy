import React, { useEffect, useState } from 'react';
import { ShieldCheck, X } from 'lucide-react';
import { PAYMENT_METHODS } from '../shared/constants.ts';
import { formatDueDate, formatMoney, fromMinorUnits } from '../shared/dateAndFinance.ts';
import type { Bill } from '../types/billbuddy.ts';

interface PayBillModalProps {
  bill: Bill | null;
  todayYmd: string;
  onClose: () => void;
  onConfirmPay: (
    billId: number,
    payload: {
      amount: string;
      paidAt: string;
      paymentMethod: string;
      transactionRef: string;
      notes: string;
      idempotencyKey: string;
    },
  ) => Promise<void>;
}

export const PayBillModal: React.FC<PayBillModalProps> = ({
  bill,
  todayYmd,
  onClose,
  onConfirmPay,
}) => {
  const [amount, setAmount] = useState('');
  const [paidDate, setPaidDate] = useState(todayYmd);
  const [paymentMethod, setPaymentMethod] = useState<string>('UPI');
  const [transactionRef, setTransactionRef] = useState('');
  const [notes, setNotes] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!bill) return;
    setAmount(String(fromMinorUnits(bill.amountCents, bill.currency)));
    setPaidDate(todayYmd);
    setPaymentMethod('UPI');
    setTransactionRef('');
    setNotes('');
    setError(null);
    setSubmitting(false);
    setIdempotencyKey(
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `pay-${bill.id}-${Date.now()}`,
    );
  }, [bill, todayYmd]);

  if (!bill) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const parsed = Number(amount);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setError('Enter a valid paid amount greater than 0.');
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const paidIso = new Date(`${paidDate}T12:00:00`).toISOString();
      await onConfirmPay(bill.id, {
        amount,
        paidAt: paidIso,
        paymentMethod,
        transactionRef: transactionRef.trim(),
        notes: notes.trim(),
        idempotencyKey,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record payment.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-0 sm:items-center sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pay-bill-title"
    >
      <div className="w-full rounded-t-2xl border border-slate-200 bg-white p-6 shadow-xl sm:max-w-md sm:rounded-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
          <div>
            <h2 id="pay-bill-title" className="text-lg font-bold text-slate-900 dark:text-white">
              Record Payment
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {bill.name} · Due {formatDueDate(bill.dueDate)} ·{' '}
              {formatMoney(bill.amountCents, bill.currency)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>
            Marking a bill paid records an entry in your ledger only. It does not initiate a real bank transfer or charge any card.
          </span>
        </div>

        {error && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="pay-amount"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Amount Paid ({bill.currency}) *
              </label>
              <input
                id="pay-amount"
                type="number"
                step="0.01"
                min="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm tabular-nums text-slate-900 focus:border-emerald-600 focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
            <div>
              <label
                htmlFor="pay-date"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Payment Date *
              </label>
              <input
                id="pay-date"
                type="date"
                value={paidDate}
                onChange={(e) => setPaidDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="pay-method"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Payment Method (optional)
            </label>
            <select
              id="pay-method"
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="pay-ref"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Transaction Reference (optional)
            </label>
            <input
              id="pay-ref"
              type="text"
              value={transactionRef}
              onChange={(e) => setTransactionRef(e.target.value)}
              placeholder="e.g. UPI Ref 43291088 (never enter card numbers)"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <div>
            <label
              htmlFor="pay-notes"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Notes (optional)
            </label>
            <input
              id="pay-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional receipt note"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          {bill.recurrence !== 'one_time' && (
            <p className="text-xs text-emerald-700 dark:text-emerald-400">
              Because this is a {bill.recurrence} bill, the next occurrence will automatically be scheduled when you confirm.
            </p>
          )}

          <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="min-h-[42px] rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[42px] rounded-lg bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {submitting ? 'Recording...' : 'Confirm Mark as Paid'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
