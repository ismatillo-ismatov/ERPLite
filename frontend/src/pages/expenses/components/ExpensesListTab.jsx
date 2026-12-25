import { useCallback, useEffect, useState } from 'react';
import { Ban, Plus, RotateCcw, Search } from 'lucide-react';
import { getExpenses } from '../../../api/finance';
import Pagination from '../../../components/Pagination';
import { useToast } from '../../../context/ToastContext';
import { formatDate, formatMoney, parseApiError } from '../../../utils/format';
import {
  EXPENSE_STATUS_META,
  PAYMENT_METHOD_BADGE_CLASSES,
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHODS,
} from '../../finance/financeConstants';
import CancelExpenseModal from './CancelExpenseModal';
import ExpenseFormModal from './ExpenseFormModal';

export default function ExpensesListTab({
  branches,
  cashboxes,
  categories,
  selectedBranch,
  onBranchChange,
  canViewAllBranches,
  canViewExpenses,
  canCreateExpense,
  canCancelExpense,
  defaultBranchId,
  refreshTrigger,
  onDataChanged,
}) {
  const toast = useToast();
  const [items, setItems] = useState([]);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);

  const [categoryId, setCategoryId] = useState('');
  const [method, setMethod] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');

  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [cancelTarget, setCancelTarget] = useState(null);

  useEffect(() => {
    setPage(1);
  }, [selectedBranch, categoryId, method, statusFilter, dateFrom, dateTo, search]);

  const loadData = useCallback(async () => {
    if (!canViewExpenses) return;
    setLoading(true);
    try {
      const params = { page };
      if (selectedBranch) params.branch = selectedBranch;
      if (categoryId) params.category = categoryId;
      if (method) params.method = method;
      if (statusFilter) params.status = statusFilter;
      if (dateFrom) params.date_from = dateFrom;
      if (dateTo) params.date_to = dateTo;
      if (search) params.search = search;

      const res = await getExpenses(params);
      setItems(res.results || []);
      setCount(res.count || 0);
    } catch (err) {
      toast.error(parseApiError(err, 'Xarajatlarni yuklashda xatolik'));
    } finally {
      setLoading(false);
    }
  }, [
    canViewExpenses,
    page,
    selectedBranch,
    categoryId,
    method,
    statusFilter,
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
    if (canViewAllBranches) onBranchChange?.('');
    setCategoryId('');
    setMethod('');
    setStatusFilter('');
    setDateFrom('');
    setDateTo('');
    setSearchInput('');
    setSearch('');
  };

  return (
    <div className="rounded-lg border border-slate-200 bg-white">
      {/* Header & Filters */}
      <div className="border-b border-slate-200 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {canViewExpenses ? (
            <form
              onSubmit={handleSearchSubmit}
              className="flex items-center gap-2 flex-1 min-w-[220px] max-w-md"
            >
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Raqam, tavsif, kategoriya yoki xodim..."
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
          ) : (
            <div className="text-sm font-semibold text-slate-800">Yangi xarajat kiritish</div>
          )}

          {canCreateExpense && (
            <button
              type="button"
              onClick={() => setCreateModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" />
              <span>Yangi xarajat</span>
            </button>
          )}
        </div>

        {canViewExpenses && (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-7">
            {canViewAllBranches && (
              <select
                value={selectedBranch}
                onChange={(e) => onBranchChange?.(e.target.value)}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-blue-500 focus:outline-none"
              >
                <option value="">Barcha filiallar</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            )}

            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-blue-500 focus:outline-none"
            >
              <option value="">Barcha kategoriyalar</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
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
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-blue-500 focus:outline-none"
            >
              <option value="">Barcha holatlar</option>
              <option value="ACTIVE">Faol</option>
              <option value="CANCELLED">Bekor qilingan</option>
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
        )}
      </div>

      {/* Table */}
      {canViewExpenses ? (
        <>
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">№</th>
                  <th className="px-4 py-3">Sana</th>
                  <th className="px-4 py-3">Filial</th>
                  <th className="px-4 py-3">Kategoriya</th>
                  <th className="px-4 py-3">Usul</th>
                  <th className="px-4 py-3 text-right">Summa</th>
                  <th className="px-4 py-3">Holat</th>
                  <th className="px-4 py-3">Xodim</th>
                  <th className="px-4 py-3">Tavsif</th>
                  {canCancelExpense && <th className="px-4 py-3 text-right">Amallar</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td
                      colSpan={canCancelExpense ? 10 : 9}
                      className="px-4 py-10 text-center text-xs text-slate-500"
                    >
                      Yuklanmoqda...
                    </td>
                  </tr>
                ) : items.length === 0 ? (
                  <tr>
                    <td
                      colSpan={canCancelExpense ? 10 : 9}
                      className="px-4 py-10 text-center text-xs text-slate-500"
                    >
                      Xarajatlar topilmadi.
                    </td>
                  </tr>
                ) : (
                  items.map((exp) => {
                    const statusMeta = EXPENSE_STATUS_META[exp.status] || {
                      label: exp.status_display,
                      badgeClass: 'border-slate-200 bg-slate-50 text-slate-700',
                    };
                    const isCancelled = exp.status === 'CANCELLED';
                    return (
                      <tr
                        key={exp.id}
                        className={`hover:bg-slate-50 ${isCancelled ? 'opacity-65' : ''}`}
                      >
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-semibold text-slate-800">
                          {exp.expense_number}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">
                          {formatDate(exp.expense_date)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-xs font-medium text-slate-800">
                          {exp.branch_name}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-xs font-medium text-slate-800">
                          {exp.category_name}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <span
                            className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                              PAYMENT_METHOD_BADGE_CLASSES[exp.method] ||
                              'border-slate-200 bg-slate-50 text-slate-700'
                            }`}
                          >
                            {PAYMENT_METHOD_LABELS[exp.method] || exp.method_display}
                          </span>
                        </td>
                        <td
                          className={`whitespace-nowrap px-4 py-3 text-right font-semibold ${
                            isCancelled ? 'line-through text-slate-500' : 'text-red-600'
                          }`}
                        >
                          {formatMoney(exp.amount)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <span
                            className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${statusMeta.badgeClass}`}
                          >
                            {statusMeta.label}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-700">
                          {exp.created_by_name || '—'}
                        </td>
                        <td className="max-w-xs px-4 py-3 text-xs text-slate-600">
                          <div className="truncate" title={exp.description}>
                            {exp.description}
                          </div>
                          {isCancelled && exp.cancel_reason && (
                            <div className="mt-0.5 text-[11px] text-red-600">
                              Bekor qilingan ({exp.cancelled_by_name}): {exp.cancel_reason}
                            </div>
                          )}
                        </td>
                        {canCancelExpense && (
                          <td className="whitespace-nowrap px-4 py-3 text-right">
                            {exp.status === 'ACTIVE' ? (
                              <button
                                type="button"
                                onClick={() => setCancelTarget(exp)}
                                className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-100"
                              >
                                <Ban className="h-3.5 w-3.5" />
                                <span>Bekor qilish</span>
                              </button>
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
        </>
      ) : (
        <div className="px-4 py-10 text-center text-xs text-slate-500">
          Xarajatlar ro&apos;yxatini ko&apos;rish ruxsati yo&apos;q. Yangi xarajat kiritish uchun
          yuqoridagi tugmadan foydalaning.
        </div>
      )}

      <ExpenseFormModal
        isOpen={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        branches={branches}
        cashboxes={cashboxes}
        categories={categories}
        defaultBranchId={defaultBranchId}
        canViewAllBranches={canViewAllBranches}
        onCreated={onDataChanged}
      />

      <CancelExpenseModal
        isOpen={Boolean(cancelTarget)}
        expense={cancelTarget}
        onClose={() => setCancelTarget(null)}
        onCancelled={onDataChanged}
      />
    </div>
  );
}
