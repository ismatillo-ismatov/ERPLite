import { useCallback, useEffect, useState } from 'react';
import { ArrowDownUp, RotateCcw, Search, Send } from 'lucide-react';
import { getCashTransactions } from '../../../api/finance';
import Pagination from '../../../components/Pagination';
import { useToast } from '../../../context/ToastContext';
import { formatDateTime, formatMoney, parseApiError } from '../../../utils/format';
import {
  DIRECTION_OPTIONS,
  PAYMENT_METHOD_BADGE_CLASSES,
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHODS,
  SOURCE_TYPE_OPTIONS,
} from '../financeConstants';

export default function TransactionsTab({
  selectedBranch,
  refreshTrigger,
  canManageCash,
  onOpenManual,
  onOpenEncashment,
}) {
  const toast = useToast();
  const [items, setItems] = useState([]);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);

  const [direction, setDirection] = useState('');
  const [method, setMethod] = useState('');
  const [sourceType, setSourceType] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');

  useEffect(() => {
    setPage(1);
  }, [selectedBranch, direction, method, sourceType, dateFrom, dateTo, search]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const params = { page };
      if (selectedBranch) params.branch = selectedBranch;
      if (direction) params.direction = direction;
      if (method) params.method = method;
      if (sourceType) params.source_type = sourceType;
      if (dateFrom) params.date_from = dateFrom;
      if (dateTo) params.date_to = dateTo;
      if (search) params.search = search;

      const res = await getCashTransactions(params);
      setItems(res.results || []);
      setCount(res.count || 0);
    } catch (err) {
      toast.error(parseApiError(err, 'Kassa harakatlarini yuklashda xatolik'));
    } finally {
      setLoading(false);
    }
  }, [
    page,
    selectedBranch,
    direction,
    method,
    sourceType,
    dateFrom,
    dateTo,
    search,
    toast,
  ]);

  useEffect(() => {
    loadData();
  }, [loadData, refreshTrigger]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setSearch(searchInput.trim());
  };

  const resetFilters = () => {
    setDirection('');
    setMethod('');
    setSourceType('');
    setDateFrom('');
    setDateTo('');
    setSearchInput('');
    setSearch('');
  };

  return (
    <div className="rounded-lg border border-slate-200 bg-white">
      {/* Filters Header */}
      <div className="border-b border-slate-200 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <form onSubmit={handleSearchSubmit} className="flex items-center gap-2 flex-1 min-w-[220px] max-w-md">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Raqam, izoh, hujjat yoki xodim bo'yicha..."
                className="w-full rounded-md border border-slate-300 py-1.5 pl-9 pr-3 text-sm focus:border-blue-500 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="rounded-md border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              Qidirish
            </button>
          </form>

          {canManageCash && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onOpenEncashment}
                className="inline-flex items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Inkassatsiya yuborish</span>
              </button>
              <button
                type="button"
                onClick={onOpenManual}
                className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <ArrowDownUp className="h-3.5 w-3.5" />
                <span>Qo&apos;lda kirim / chiqim</span>
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-6">
          <select
            value={direction}
            onChange={(e) => setDirection(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-blue-500 focus:outline-none"
          >
            <option value="">Barcha yo&apos;nalishlar</option>
            {DIRECTION_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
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

          <select
            value={sourceType}
            onChange={(e) => setSourceType(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-blue-500 focus:outline-none"
          >
            <option value="">Barcha manbalar</option>
            {SOURCE_TYPE_OPTIONS.map((opt) => (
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
              <th className="px-4 py-3">Manba</th>
              <th className="px-4 py-3">Usul</th>
              <th className="px-4 py-3 text-right">Kirim / Chiqim</th>
              <th className="px-4 py-3 text-right">Keyingi qoldiq</th>
              <th className="px-4 py-3">Xodim</th>
              <th className="px-4 py-3">Izoh</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={9} className="px-4 py-10 text-center text-xs text-slate-500">
                  Yuklanmoqda...
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-10 text-center text-xs text-slate-500">
                  Kassa harakatlari topilmadi.
                </td>
              </tr>
            ) : (
              items.map((tx) => {
                const isIn = tx.direction === 'IN';
                return (
                  <tr key={tx.id} className="hover:bg-slate-50">
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-semibold text-slate-800">
                      {tx.transaction_number}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">
                      {formatDateTime(tx.created_at)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs font-medium text-slate-800">
                      {tx.branch_name}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-700">
                      <div>{tx.source_type_display}</div>
                      {(tx.cash_sale_number ||
                        tx.contract_number ||
                        tx.expense_number ||
                        tx.encashment_number) && (
                        <div className="font-mono text-[11px] text-slate-400">
                          {tx.cash_sale_number ||
                            tx.contract_number ||
                            tx.expense_number ||
                            tx.encashment_number}
                        </div>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span
                        className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                          PAYMENT_METHOD_BADGE_CLASSES[tx.method] ||
                          'border-slate-200 bg-slate-50 text-slate-700'
                        }`}
                      >
                        {PAYMENT_METHOD_LABELS[tx.method] || tx.method_display}
                      </span>
                    </td>
                    <td
                      className={`whitespace-nowrap px-4 py-3 text-right font-semibold ${
                        isIn ? 'text-emerald-600' : 'text-red-600'
                      }`}
                    >
                      {isIn ? '+' : '-'}
                      {formatMoney(tx.amount)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right text-xs font-medium text-slate-700">
                      {formatMoney(tx.balance_after)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-700">
                      {tx.created_by_name || '—'}
                    </td>
                    <td className="max-w-xs px-4 py-3 text-xs text-slate-600">
                      <div className="truncate" title={tx.description || ''}>
                        {tx.description || '—'}
                      </div>
                      {tx.reference && (
                        <div className="text-[11px] text-slate-400">Ref: {tx.reference}</div>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <Pagination page={page} count={count} onPageChange={setPage} />
    </div>
  );
}
