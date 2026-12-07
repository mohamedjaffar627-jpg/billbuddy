import React, { useMemo, useState } from 'react';
import { ReceiptText, Search } from 'lucide-react';
import { formatDueDate, formatMoney, formatTimestampInTimezone } from '../shared/dateAndFinance.ts';
import type { PaymentRecord, Profile } from '../types/billbuddy.ts';

interface HistoryViewProps {
  profile: Profile;
  paymentRecords: PaymentRecord[];
  initialSearch?: string;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  profile,
  paymentRecords,
  initialSearch = '',
}) => {
  const [search, setSearch] = useState(initialSearch);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return paymentRecords;
    return paymentRecords.filter((p) => {
      const hay = `${p.billNameSnapshot} ${p.categorySnapshot} ${p.paymentMethod ?? ''} ${p.transactionRef ?? ''} ${p.notes ?? ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [paymentRecords, search]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Payment History
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Audit-friendly ledger preserved even if future bills are edited or deleted. Times shown in {profile.timezone}.
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by bill name, method, or reference..."
            aria-label="Filter payment history"
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
          <ReceiptText className="mx-auto h-8 w-8 text-slate-400" />
          <h2 className="mt-3 text-base font-semibold text-slate-900 dark:text-white">
            {paymentRecords.length === 0 ? 'No payment records yet' : 'No matching payment records'}
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Mark a bill as paid from the Dashboard or Bills tab to record an entry here.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
                  <th className="px-5 py-3">Bill / Item</th>
                  <th className="px-4 py-3">Due Date</th>
                  <th className="px-4 py-3">Paid At</th>
                  <th className="px-4 py-3">Method & Ref</th>
                  <th className="px-5 py-3 text-right">Amount Paid</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm dark:divide-slate-800">
                {filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-slate-900 dark:text-white">
                        {p.billNameSnapshot}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {p.categorySnapshot}
                        {p.notes ? ` · ${p.notes}` : ''}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 text-slate-600 dark:text-slate-300">
                      {formatDueDate(p.dueDateSnapshot)}
                    </td>
                    <td className="px-4 py-3.5 text-slate-600 dark:text-slate-300">
                      {formatTimestampInTimezone(p.paidAt, profile.timezone, true)}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-600 dark:text-slate-300">
                      <span>{p.paymentMethod || 'Manual log'}</span>
                      {p.transactionRef && (
                        <span className="block font-mono text-slate-400">
                          Ref: {p.transactionRef}
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                      {formatMoney(p.amountCents, p.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
