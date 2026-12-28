import { useCallback, useEffect, useState } from 'react';
import { AlertOctagon, Search, X } from 'lucide-react';
import { getDebtorsReport } from '../../../api/reports';
import { useToast } from '../../../context/ToastContext';
import { formatDate, formatMoney, parseApiError } from '../../../utils/format';

const BUCKET_STYLES = {
  '1_7': {
    idle: 'border-amber-200 bg-amber-50/40 hover:bg-amber-50',
    active: 'border-amber-500 bg-amber-50 ring-2 ring-amber-500/30',
    badge: 'bg-amber-100 text-amber-800',
  },
  '8_30': {
    idle: 'border-orange-200 bg-orange-50/40 hover:bg-orange-50',
    active: 'border-orange-500 bg-orange-50 ring-2 ring-orange-500/30',
    badge: 'bg-orange-100 text-orange-800',
  },
  '31_60': {
    idle: 'border-rose-200 bg-rose-50/40 hover:bg-rose-50',
    active: 'border-rose-500 bg-rose-50 ring-2 ring-rose-500/30',
    badge: 'bg-rose-100 text-rose-800',
  },
  '60_plus': {
    idle: 'border-red-300 bg-red-50/50 hover:bg-red-50',
    active: 'border-red-600 bg-red-50 ring-2 ring-red-600/30',
    badge: 'bg-red-100 text-red-800',
  },
};

export default function DebtorsTab({
  branchId,
  selectedBucket,
  onBucketChange,
  search,
  onSearchChange,
  refreshTick,
}) {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const params = {};
      if (branchId) params.branch = branchId;
      if (selectedBucket) params.bucket = selectedBucket;
      if (search.trim()) params.search = search.trim();
      const res = await getDebtorsReport(params);
      setData(res);
    } catch (err) {
      toast.error(parseApiError(err, "Qarzdorlar tahlilini yuklashda xatolik"));
    } finally {
      setLoading(false);
    }
  }, [branchId, selectedBucket, search, toast]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadData();
    }, 200);
    return () => clearTimeout(timer);
  }, [loadData, refreshTick]);

  const buckets = data?.buckets || [];
  const items = data?.items || [];
  const summary = data?.summary;

  return (
    <div className="space-y-4">
      {/* 4 Aging Bucket Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {buckets.map((b) => {
          const style = BUCKET_STYLES[b.key] || BUCKET_STYLES['1_7'];
          const isSelected = selectedBucket === b.key;
          return (
            <button
              key={b.key}
              type="button"
              onClick={() => onBucketChange(isSelected ? '' : b.key)}
              className={`rounded-lg border p-4 text-left transition ${
                isSelected ? style.active : style.idle
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className={`rounded px-2 py-0.5 text-xs font-bold ${style.badge}`}>
                  {b.label}
                </span>
                <span className="text-xs font-semibold text-slate-600">
                  {b.count} ta shartnoma
                </span>
              </div>
              <p className="mt-3 text-lg font-bold text-slate-900 tabular-nums">
                {formatMoney(b.overdue_amount)}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {isSelected ? 'Filtr faol (bekor qilish uchun bosing)' : 'Filtrlash uchun bosing'}
              </p>
            </button>
          );
        })}
      </div>

      {/* Search & active filter bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Shartnoma №, mijoz ismi yoki telefon..."
            className="w-full rounded-md border border-slate-300 bg-white py-1.5 pl-9 pr-8 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
          />
          {search && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              className="absolute right-2 top-2 text-slate-400 hover:text-slate-600"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-3 text-xs text-slate-600">
          {selectedBucket && (
            <button
              type="button"
              onClick={() => onBucketChange('')}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-slate-50 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100"
            >
              <X className="h-3.5 w-3.5" />
              Barcha guruhlar
            </button>
          )}
          <span>
            Jami: <strong>{summary?.total_count ?? 0}</strong> ta qarzdor
          </span>
        </div>
      </div>

      {/* Debtors Table */}
      <div className="rounded-lg border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-2.5 text-left">Shartnoma №</th>
                <th className="px-4 py-2.5 text-left">Filial</th>
                <th className="px-4 py-2.5 text-left">Mijoz</th>
                <th className="px-4 py-2.5 text-left">Telefon</th>
                <th className="px-4 py-2.5 text-left">Eng eski muddat</th>
                <th className="px-4 py-2.5 text-right">Kechikish</th>
                <th className="px-4 py-2.5 text-right">Kechikkan summa</th>
                <th className="px-4 py-2.5 text-right">Qoldiq qarz</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && !data ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-xs text-slate-500">
                    Yuklanmoqda...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-xs text-slate-500">
                    Muddati o&apos;tgan qarzdor shartnomalar topilmadi
                  </td>
                </tr>
              ) : (
                items.map((row) => {
                  const style = BUCKET_STYLES[row.bucket] || BUCKET_STYLES['1_7'];
                  return (
                    <tr key={row.contract_id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 font-mono text-xs font-semibold text-blue-700">
                        {row.contract_number}
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">{row.branch_name}</td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-1.5">
                          <span className="font-medium text-slate-900">{row.customer_name}</span>
                          {row.is_blacklisted && (
                            <span
                              title="Qora ro'yxatda"
                              className="inline-flex items-center gap-0.5 rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-semibold text-red-700"
                            >
                              <AlertOctagon className="h-3 w-3" />
                              Qora ro&apos;yxat
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap">
                        {row.customer_phone}
                      </td>
                      <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap">
                        {formatDate(row.oldest_due_date)}
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        <span
                          className={`inline-flex items-center rounded px-2 py-0.5 text-xs font-semibold ${style.badge}`}
                        >
                          {row.overdue_days} kun
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold text-red-700 tabular-nums whitespace-nowrap">
                        {formatMoney(row.overdue_amount)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-medium text-slate-900 tabular-nums whitespace-nowrap">
                        {formatMoney(row.remaining_amount)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {items.length > 0 && (
              <tfoot className="bg-slate-100 font-bold text-slate-900">
                <tr>
                  <td colSpan={6} className="px-4 py-2.5">
                    JAMI ({summary?.total_count ?? items.length} ta shartnoma)
                  </td>
                  <td className="px-4 py-2.5 text-right text-red-700 tabular-nums whitespace-nowrap">
                    {formatMoney(summary?.total_overdue_amount ?? 0)}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums whitespace-nowrap">
                    {formatMoney(summary?.total_remaining_amount ?? 0)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
}
