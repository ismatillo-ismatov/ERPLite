import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, RotateCcw, Send, XCircle } from 'lucide-react';
import { confirmEncashment, getEncashments } from '../../../api/finance';
import Pagination from '../../../components/Pagination';
import { useToast } from '../../../context/ToastContext';
import { formatDateTime, formatMoney, parseApiError } from '../../../utils/format';
import {
  ENCASHMENT_STATUS_META,
  PAYMENT_METHOD_BADGE_CLASSES,
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHODS,
} from '../financeConstants';
import RejectEncashmentModal from './RejectEncashmentModal';

export default function EncashmentsTab({
  selectedBranch,
  refreshTrigger,
  canManageCash,
  canConfirmEncashment,
  onOpenEncashment,
  onDataChanged,
}) {
  const toast = useToast();
  const [items, setItems] = useState([]);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);

  const [statusFilter, setStatusFilter] = useState('');
  const [method, setMethod] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [confirmingId, setConfirmingId] = useState(null);
  const [rejectTarget, setRejectTarget] = useState(null);

  useEffect(() => {
    setPage(1);
  }, [selectedBranch, statusFilter, method, dateFrom, dateTo]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const params = { page };
      if (selectedBranch) params.branch = selectedBranch;
      if (statusFilter) params.status = statusFilter;
      if (method) params.method = method;
      if (dateFrom) params.date_from = dateFrom;
      if (dateTo) params.date_to = dateTo;

      const res = await getEncashments(params);
      setItems(res.results || []);
      setCount(res.count || 0);
    } catch (err) {
      toast.error(parseApiError(err, 'Inkassatsiyalarni yuklashda xatolik'));
    } finally {
      setLoading(false);
    }
  }, [page, selectedBranch, statusFilter, method, dateFrom, dateTo, toast]);

  useEffect(() => {
    loadData();
  }, [loadData, refreshTrigger]);

  const handleConfirm = async (enc) => {
    setConfirmingId(enc.id);
    try {
      await confirmEncashment(enc.id);
      toast.success(
        `Inkassatsiya ${enc.encashment_number} (${formatMoney(enc.amount)}) qabul qilindi`
      );
      onDataChanged?.();
    } catch (err) {
      toast.error(parseApiError(err, 'Inkassatsiyani tasdiqlashda xatolik'));
    } finally {
      setConfirmingId(null);
    }
  };

  const resetFilters = () => {
    setStatusFilter('');
    setMethod('');
    setDateFrom('');
    setDateTo('');
  };

  return (
    <div className="rounded-lg border border-slate-200 bg-white">
      {/* Filters */}
      <div className="border-b border-slate-200 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Inkassatsiya so&apos;rovlari (2 bosqichli tasdiqlash)
            </h2>
            <p className="text-xs text-slate-500">
              Filial yuborgan inkassatsiya Buxgalter yoki Admin qabul qilgandan so&apos;ng
              kassadan yechiladi.
            </p>
          </div>
          {canManageCash && (
            <button
              type="button"
              onClick={onOpenEncashment}
              className="inline-flex items-center gap-1.5 rounded-md bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-700"
            >
              <Send className="h-3.5 w-3.5" />
              <span>Inkassatsiya yuborish</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-blue-500 focus:outline-none"
          >
            <option value="">Barcha holatlar</option>
            <option value="PENDING">Tasdiq kutilmoqda</option>
            <option value="CONFIRMED">Qabul qilindi</option>
            <option value="REJECTED">Rad etildi</option>
          </select>

          <select
            value={method}
            onChange={(e) => setMethod(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-blue-500 focus:outline-none"
          >
            <option value="">Barcha usullar</option>
            {PAYMENT_METHODS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            aria-label="Sanadan"
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-blue-500 focus:outline-none"
          />

          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            aria-label="Sanagacha"
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-blue-500 focus:outline-none"
          />

          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Tozalash</span>
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-slate-200 text-sm">
          <thead className="bg-slate-50 text-left text-xs font-semibold text-slate-600">
            <tr>
              <th className="px-4 py-3">№</th>
              <th className="px-4 py-3">Sana</th>
              <th className="px-4 py-3">Filial</th>
              <th className="px-4 py-3">Usul</th>
              <th className="px-4 py-3 text-right">Summa</th>
              <th className="px-4 py-3">Holat</th>
              <th className="px-4 py-3">Yuborgan</th>
              <th className="px-4 py-3">Tasdiqlagan / Sabab</th>
              <th className="px-4 py-3">Izoh</th>
              {canConfirmEncashment && <th className="px-4 py-3 text-right">Amallar</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td
                  colSpan={canConfirmEncashment ? 10 : 9}
                  className="px-4 py-10 text-center text-xs text-slate-500"
                >
                  Yuklanmoqda...
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td
                  colSpan={canConfirmEncashment ? 10 : 9}
                  className="px-4 py-10 text-center text-xs text-slate-500"
                >
                  Inkassatsiya yozuvlari topilmadi.
                </td>
              </tr>
            ) : (
              items.map((enc) => {
                const statusMeta = ENCASHMENT_STATUS_META[enc.status] || {
                  label: enc.status_display,
                  badgeClass: 'border-slate-200 bg-slate-50 text-slate-700',
                };
                return (
                  <tr key={enc.id} className="hover:bg-slate-50">
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-semibold text-slate-800">
                      {enc.encashment_number}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">
                      {formatDateTime(enc.created_at)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs font-medium text-slate-800">
                      {enc.branch_name}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span
                        className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                          PAYMENT_METHOD_BADGE_CLASSES[enc.method] ||
                          'border-slate-200 bg-slate-50 text-slate-700'
                        }`}
                      >
                        {PAYMENT_METHOD_LABELS[enc.method] || enc.method_display}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-semibold text-slate-900">
                      {formatMoney(enc.amount)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${statusMeta.badgeClass}`}
                      >
                        {statusMeta.label}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-700">
                      {enc.created_by_name || '—'}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {enc.confirmed_by_name ? (
                        <div>
                          <div className="font-medium text-slate-800">
                            {enc.confirmed_by_name}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {formatDateTime(enc.confirmed_at)}
                          </div>
                          {enc.rejection_reason && (
                            <div className="mt-0.5 text-[11px] text-red-600">
                              Sabab: {enc.rejection_reason}
                            </div>
                          )}
                        </div>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="max-w-[200px] px-4 py-3 text-xs text-slate-600">
                      <div className="truncate" title={enc.note || ''}>
                        {enc.note || '—'}
                      </div>
                    </td>
                    {canConfirmEncashment && (
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        {enc.status === 'PENDING' ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={confirmingId === enc.id}
                              onClick={() => handleConfirm(enc)}
                              className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span>Qabul qildim</span>
                            </button>
                            <button
                              type="button"
                              disabled={confirmingId === enc.id}
                              onClick={() => setRejectTarget(enc)}
                              className="inline-flex items-center gap-1 rounded-md bg-red-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              <span>Rad etish</span>
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <Pagination page={page} count={count} onPageChange={setPage} />

      <RejectEncashmentModal
        isOpen={Boolean(rejectTarget)}
        encashment={rejectTarget}
        onClose={() => setRejectTarget(null)}
        onRejected={onDataChanged}
      />
    </div>
  );
}
