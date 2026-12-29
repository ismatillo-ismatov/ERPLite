import { useCallback, useEffect, useState } from 'react';
import { Eye, Filter, RefreshCw, RotateCcw, Search } from 'lucide-react';
import { getAuditBranches, getAuditLogs } from '../../../api/audit';
import Modal from '../../../components/Modal';
import Pagination from '../../../components/Pagination';
import { useAuth } from '../../../context/AuthContext';
import { useToast } from '../../../context/ToastContext';
import { formatDateTime, parseApiError } from '../../../utils/format';

const MODULE_OPTIONS = [
  { value: '', label: 'Barcha modullar' },
  { value: 'ACCOUNTS', label: 'Xodimlar va Huquqlar' },
  { value: 'SETTINGS', label: 'Sozlamalar' },
  { value: 'INVENTORY', label: 'Ombor' },
  { value: 'PRICING', label: 'Sotish narxlari' },
  { value: 'CUSTOMERS', label: 'Mijozlar' },
  { value: 'SALES', label: 'Naqd savdo' },
  { value: 'CONTRACTS', label: 'Shartnomalar' },
  { value: 'FINANCE', label: 'Kassa va Xarajatlar' },
  { value: 'BACKUP', label: 'Zaxira nusxa (Backup)' },
];

const MODULE_BADGE_STYLES = {
  ACCOUNTS: 'bg-purple-50 text-purple-700 border-purple-200',
  SETTINGS: 'bg-slate-100 text-slate-700 border-slate-200',
  INVENTORY: 'bg-cyan-50 text-cyan-700 border-cyan-200',
  PRICING: 'bg-amber-50 text-amber-700 border-amber-200',
  CUSTOMERS: 'bg-pink-50 text-pink-700 border-pink-200',
  SALES: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  CONTRACTS: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  FINANCE: 'bg-blue-50 text-blue-700 border-blue-200',
  BACKUP: 'bg-teal-50 text-teal-700 border-teal-200',
};

const ACTION_LABELS = {
  PRICE_SET: 'Narx belgilandi',
  MARKUP_RECALCULATED: 'Ustama qayta hisoblandi',
  DISCOUNT_APPROVED: 'Chegirma tasdiqlandi',
  DISCOUNT_REJECTED: 'Chegirma rad etildi',
  SALE_RETURNED: 'Vozvrat (qaytarish)',
  CONTRACT_CREATED: 'Shartnoma tuzildi',
  CONTRACT_CANCELLED: 'Shartnoma bekor qilindi',
  ENCASHMENT_CONFIRMED: 'Inkassatsiya tasdiqlandi',
  ENCASHMENT_REJECTED: 'Inkassatsiya rad etildi',
  EXPENSE_CREATED: 'Xarajat yaratildi',
  EXPENSE_CANCELLED: 'Xarajat bekor qilindi',
  MANUAL_CASH_TX: "Qo'lda kassa amaliyoti",
  INVENTORY_COUNT_APPLIED: 'Ombor sanog‘i tasdiqlandi',
  STOCK_ADJUSTED: 'Qoldiq tuzatildi',
  CUSTOMER_BLACKLIST_TOGGLED: "Qora ro'yxat holati",
  ROLE_CHANGED: 'Lavozim / Ruxsatlar',
  USER_CHANGED: 'Xodim o‘zgartirildi',
  COMPANY_SETTINGS_UPDATED: 'Kompaniya sozlamalari',
  BACKUP_CREATED: 'Backup yaratildi',
};

function formatAuditValue(val) {
  if (val === null || val === undefined || val === '') return '—';
  if (typeof val === 'boolean') return val ? 'Ha' : "Yo'q";
  if (Array.isArray(val)) {
    if (val.length === 0) return '— (bo‘sh)';
    return val.map((item) => (typeof item === 'object' ? JSON.stringify(item) : String(item))).join(', ');
  }
  if (typeof val === 'object') {
    return JSON.stringify(val, null, 2);
  }
  return String(val);
}

function renderDataColumn(data, otherData, side) {
  if (!data || (typeof data === 'object' && Object.keys(data).length === 0)) {
    return (
      <div className="rounded-md border border-dashed border-slate-200 bg-slate-50 px-3 py-6 text-center text-xs text-slate-400">
        Ma&apos;lumot yo&apos;q
      </div>
    );
  }

  if (typeof data !== 'object' || Array.isArray(data)) {
    return (
      <pre className="overflow-x-auto rounded-md border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 whitespace-pre-wrap break-words">
        {JSON.stringify(data, null, 2)}
      </pre>
    );
  }

  const keys = Object.keys(data);
  return (
    <div className="divide-y divide-slate-100 rounded-md border border-slate-200 bg-white">
      {keys.map((key) => {
        const value = data[key];
        const otherVal =
          otherData && typeof otherData === 'object' ? otherData[key] : undefined;
        const isChanged =
          otherData !== null &&
          otherData !== undefined &&
          JSON.stringify(value) !== JSON.stringify(otherVal);

        let rowBg = '';
        if (isChanged) {
          rowBg = side === 'before' ? 'bg-red-50/70' : 'bg-emerald-50/70';
        }

        return (
          <div key={key} className={`px-3 py-2 text-xs ${rowBg}`}>
            <div className="font-mono text-[11px] font-semibold text-slate-500">
              {key}
            </div>
            <div className="mt-0.5 break-words whitespace-pre-wrap text-slate-900">
              {formatAuditValue(value)}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function AuditLogsTab() {
  const { user } = useAuth();
  const { showError } = useToast();
  const canViewAllBranches = Boolean(user?.can_view_all_branches);

  const [logs, setLogs] = useState([]);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [branches, setBranches] = useState([]);

  const [moduleFilter, setModuleFilter] = useState('');
  const [branchFilter, setBranchFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');

  const [selectedLog, setSelectedLog] = useState(null);

  useEffect(() => {
    if (!canViewAllBranches) return;
    let active = true;
    getAuditBranches()
      .then((list) => {
        if (active) setBranches(list);
      })
      .catch(() => {
        // Branch filter is optional
      });
    return () => {
      active = false;
    };
  }, [canViewAllBranches]);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getAuditLogs({
        page,
        module: moduleFilter,
        branch: branchFilter,
        date_from: dateFrom,
        date_to: dateTo,
        search: appliedSearch,
      });
      setLogs(Array.isArray(data?.results) ? data.results : []);
      setCount(Number(data?.count || 0));
    } catch (err) {
      showError(parseApiError(err, "Audit jurnalini yuklab bo'lmadi"));
    } finally {
      setLoading(false);
    }
  }, [page, moduleFilter, branchFilter, dateFrom, dateTo, appliedSearch, showError]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setPage(1);
    setAppliedSearch(searchInput.trim());
  };

  const handleResetFilters = () => {
    setModuleFilter('');
    setBranchFilter('');
    setDateFrom('');
    setDateTo('');
    setSearchInput('');
    setAppliedSearch('');
    setPage(1);
  };

  const hasActiveFilters = Boolean(
    moduleFilter || branchFilter || dateFrom || dateTo || appliedSearch
  );

  return (
    <div className="space-y-4">
      {/* Filters */}
      <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs">
        <form
          onSubmit={handleSearchSubmit}
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6"
        >
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Modul
            </label>
            <select
              value={moduleFilter}
              onChange={(e) => {
                setModuleFilter(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
            >
              {MODULE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {canViewAllBranches && (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                Filial
              </label>
              <select
                value={branchFilter}
                onChange={(e) => {
                  setBranchFilter(e.target.value);
                  setPage(1);
                }}
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
              >
                <option value="">Barcha filiallar</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Dan
            </label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Gacha
            </label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div className={canViewAllBranches ? 'lg:col-span-2' : 'lg:col-span-3'}>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Qidiruv (hujjat №, izoh, xodim)
            </label>
            <div className="flex gap-1.5">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Masalan: CS-2026..., iPhone, admin"
                  className="w-full rounded-md border border-slate-300 bg-white py-2 pl-8 pr-2.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-3 py-2 text-xs font-medium text-white hover:bg-blue-700"
              >
                <Filter className="h-3.5 w-3.5" />
                Qidirish
              </button>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  title="Filtrlarni tozalash"
                  className="inline-flex items-center rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-600 hover:bg-slate-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={loadLogs}
                title="Yangilash"
                className="inline-flex items-center rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-600 hover:bg-slate-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
            <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Sana / Vaqt</th>
                <th className="px-4 py-3">Xodim</th>
                <th className="px-4 py-3">Filial</th>
                <th className="px-4 py-3">Modul</th>
                <th className="px-4 py-3">Amal</th>
                <th className="px-4 py-3">Hujjat / Obyekt</th>
                <th className="px-4 py-3">Izoh</th>
                <th className="px-4 py-3 text-right">Tafsilot</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                    Yuklanmoqda...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                    Audit yozuvlari topilmadi
                  </td>
                </tr>
              ) : (
                logs.map((log) => {
                  const badgeStyle =
                    MODULE_BADGE_STYLES[log.module] ||
                    'bg-slate-100 text-slate-700 border-slate-200';
                  return (
                    <tr key={log.id} className="hover:bg-slate-50/70">
                      <td className="whitespace-nowrap px-4 py-3 font-medium text-slate-700">
                        {formatDateTime(log.created_at)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-800">
                        {log.actor_name || 'Tizim'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                        {log.branch_name || 'Umumiy'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${badgeStyle}`}
                        >
                          {log.module_display || log.module}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <div className="font-medium text-slate-800">
                          {ACTION_LABELS[log.action] || log.action}
                        </div>
                        <div className="font-mono text-[10px] text-slate-400">
                          {log.action}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-800">
                          {log.entity_label || '—'}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {log.entity_type}
                          {log.entity_id ? ` #${log.entity_id}` : ''}
                        </div>
                      </td>
                      <td className="max-w-xs px-4 py-3 text-slate-700">
                        <div className="line-clamp-2">{log.summary}</div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedLog(log)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Tafsilot
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          page={page}
          count={count}
          pageSize={30}
          onPageChange={setPage}
        />
      </div>

      {/* Detail Modal */}
      <Modal
        isOpen={Boolean(selectedLog)}
        onClose={() => setSelectedLog(null)}
        title="Audit yozuvi tafsilotlari"
        maxWidth="max-w-3xl"
      >
        {selectedLog && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs sm:grid-cols-2">
              <div>
                <span className="text-slate-500">Sana / Vaqt:</span>{' '}
                <span className="font-medium text-slate-900">
                  {formatDateTime(selectedLog.created_at)}
                </span>
              </div>
              <div>
                <span className="text-slate-500">Xodim:</span>{' '}
                <span className="font-medium text-slate-900">
                  {selectedLog.actor_name || 'Tizim'}
                </span>
              </div>
              <div>
                <span className="text-slate-500">Filial:</span>{' '}
                <span className="font-medium text-slate-900">
                  {selectedLog.branch_name || 'Umumiy'}
                </span>
              </div>
              <div>
                <span className="text-slate-500">Modul / Amal:</span>{' '}
                <span className="font-medium text-slate-900">
                  {selectedLog.module_display || selectedLog.module} ·{' '}
                  {ACTION_LABELS[selectedLog.action] || selectedLog.action}
                </span>
              </div>
              <div>
                <span className="text-slate-500">Hujjat / Obyekt:</span>{' '}
                <span className="font-medium text-slate-900">
                  {selectedLog.entity_label || selectedLog.entity_type}
                  {selectedLog.entity_id ? ` (#${selectedLog.entity_id})` : ''}
                </span>
              </div>
              <div>
                <span className="text-slate-500">IP manzil:</span>{' '}
                <span className="font-mono font-medium text-slate-900">
                  {selectedLog.ip_address || '—'}
                </span>
              </div>
              <div className="sm:col-span-2">
                <span className="text-slate-500">Izoh:</span>{' '}
                <span className="font-medium text-slate-900">
                  {selectedLog.summary}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-red-700">
                  Oldin (Before)
                </h4>
                {renderDataColumn(
                  selectedLog.before_data,
                  selectedLog.after_data,
                  'before'
                )}
              </div>
              <div>
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-emerald-700">
                  Keyin (After)
                </h4>
                {renderDataColumn(
                  selectedLog.after_data,
                  selectedLog.before_data,
                  'after'
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
