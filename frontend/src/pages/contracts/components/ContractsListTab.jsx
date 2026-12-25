import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  FileText,
  Search,
  Wallet,
} from 'lucide-react';
import Pagination from '../../../components/Pagination';
import { getContracts } from '../../../api/contracts';
import { useToast } from '../../../context/ToastContext';
import {
  formatDate,
  formatMoney,
  formatNumber,
  parseApiError,
} from '../../../utils/format';
import ContractDetailModal from './ContractDetailModal';
import { CONTRACT_STATUS_META } from './contractConstants';

export default function ContractsListTab({
  summary,
  refreshTrigger,
  onDataChanged,
}) {
  const toast = useToast();
  const [filterMode, setFilterMode] = useState('ALL'); // ALL | ACTIVE | OVERDUE | COMPLETED | CANCELLED
  const [searchInput, setSearchInput] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [page, setPage] = useState(1);

  const [contracts, setContracts] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(false);

  const [selectedContractId, setSelectedContractId] = useState(null);

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearchTerm(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const loadContracts = useCallback(async () => {
    setLoading(true);
    try {
      const params = { page };
      if (filterMode === 'OVERDUE') {
        params.overdue_only = 'true';
      } else if (filterMode !== 'ALL') {
        params.status = filterMode;
      }
      if (searchTerm) {
        params.search = searchTerm;
      }
      const res = await getContracts(params);
      setContracts(res.results || []);
      setTotalCount(res.count || 0);
    } catch (err) {
      toast.error(parseApiError(err, "Shartnomalar ro'yxatini yuklashda xatolik"));
    } finally {
      setLoading(false);
    }
  }, [page, filterMode, searchTerm, toast]);

  useEffect(() => {
    loadContracts();
  }, [loadContracts, refreshTrigger]);

  const handleFilterChange = (nextMode) => {
    setFilterMode(nextMode);
    setPage(1);
  };

  const handleContractUpdated = () => {
    loadContracts();
    onDataChanged?.();
  };

  const overdueCount = summary?.overdue_count ?? 0;

  return (
    <div className="space-y-4">
      {/* 4 Summary Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Faol shartnomalar</span>
            <FileText className="h-4 w-4 text-blue-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {summary?.active_count ?? 0}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Jami qolgan qarz</span>
            <Wallet className="h-4 w-4 text-indigo-600" />
          </div>
          <div className="mt-2 text-xl font-bold text-slate-900">
            {formatMoney(summary?.total_remaining_amount ?? 0)}
          </div>
        </div>

        <div
          className={`rounded-lg border p-4 ${
            overdueCount > 0
              ? 'border-red-200 bg-red-50/60'
              : 'border-slate-200 bg-white'
          }`}
        >
          <div className="flex items-center justify-between">
            <span
              className={`text-xs font-medium ${
                overdueCount > 0 ? 'text-red-700' : 'text-slate-500'
              }`}
            >
              Kechikkan shartnomalar
            </span>
            <AlertTriangle
              className={`h-4 w-4 ${overdueCount > 0 ? 'text-red-600' : 'text-slate-400'}`}
            />
          </div>
          <div
            className={`mt-2 text-2xl font-bold ${
              overdueCount > 0 ? 'text-red-700' : 'text-slate-900'
            }`}
          >
            {overdueCount}
          </div>
        </div>

        <div
          className={`rounded-lg border p-4 ${
            Number(summary?.total_overdue_amount || 0) > 0
              ? 'border-red-200 bg-red-50/60'
              : 'border-slate-200 bg-white'
          }`}
        >
          <div className="flex items-center justify-between">
            <span
              className={`text-xs font-medium ${
                Number(summary?.total_overdue_amount || 0) > 0
                  ? 'text-red-700'
                  : 'text-slate-500'
              }`}
            >
              Kechikkan qarz summasi
            </span>
            <AlertTriangle
              className={`h-4 w-4 ${
                Number(summary?.total_overdue_amount || 0) > 0
                  ? 'text-red-600'
                  : 'text-slate-400'
              }`}
            />
          </div>
          <div
            className={`mt-2 text-xl font-bold ${
              Number(summary?.total_overdue_amount || 0) > 0
                ? 'text-red-700'
                : 'text-slate-900'
            }`}
          >
            {formatMoney(summary?.total_overdue_amount ?? 0)}
          </div>
        </div>
      </div>

      {/* Filters + Search + Table */}
      <div className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'ALL', label: 'Barchasi' },
              { id: 'ACTIVE', label: 'Faol' },
              { id: 'OVERDUE', label: 'Kechikkanlar', badge: overdueCount },
              { id: 'COMPLETED', label: 'Yopilgan' },
              { id: 'CANCELLED', label: 'Bekor qilingan' },
            ].map((pill) => {
              const active = filterMode === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => handleFilterChange(pill.id)}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? pill.id === 'OVERDUE'
                        ? 'bg-red-600 text-white'
                        : 'bg-blue-600 text-white'
                      : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span>{pill.label}</span>
                  {pill.id === 'OVERDUE' && pill.badge > 0 && (
                    <span
                      className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold ${
                        active ? 'bg-white text-red-700' : 'bg-red-600 text-white'
                      }`}
                    >
                      {pill.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="CN-..., mijoz, telefon, IMEI..."
              className="w-full rounded-md border border-slate-300 py-1.5 pl-9 pr-3 text-xs focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">Shartnoma №</th>
                <th className="px-4 py-3">Sana</th>
                <th className="px-4 py-3">Mijoz</th>
                <th className="px-4 py-3">Tarif</th>
                <th className="px-4 py-3 text-right">Jami summa</th>
                <th className="px-4 py-3 text-right">To&apos;langan</th>
                <th className="px-4 py-3 text-right">Qolgan qarz</th>
                <th className="px-4 py-3">Keyingi to&apos;lov</th>
                <th className="px-4 py-3">Holat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-xs text-slate-500">
                    Yuklanmoqda...
                  </td>
                </tr>
              ) : contracts.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-xs text-slate-500">
                    Shartnomalar topilmadi.
                  </td>
                </tr>
              ) : (
                contracts.map((c) => {
                  const sMeta = CONTRACT_STATUS_META[c.status] || {
                    label: c.status_display || c.status,
                    className: 'border-slate-200 bg-slate-50 text-slate-700',
                  };
                  const isOverdue = c.status === 'ACTIVE' && c.is_overdue;
                  return (
                    <tr
                      key={c.id}
                      onClick={() => setSelectedContractId(c.id)}
                      className={`cursor-pointer transition ${
                        isOverdue ? 'bg-red-50/40 hover:bg-red-50' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-blue-700 whitespace-nowrap">
                        {c.contract_number}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">
                        {formatDate(c.contract_date)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-xs font-semibold text-slate-900">
                          {c.customer_name}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500">
                          {c.customer_phone}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700 whitespace-nowrap">
                        <div className="font-medium">{c.tariff_name}</div>
                        <div className="text-[11px] text-slate-500">
                          {c.months_snapshot} oy (+{formatNumber(c.markup_percentage_snapshot)}%)
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right text-xs font-semibold text-slate-900 whitespace-nowrap">
                        {formatMoney(c.total_amount)}
                      </td>
                      <td className="px-4 py-3 text-right text-xs font-medium text-emerald-700 whitespace-nowrap">
                        {formatMoney(c.paid_amount)}
                      </td>
                      <td className="px-4 py-3 text-right text-xs font-bold text-slate-900 whitespace-nowrap">
                        {formatMoney(c.remaining_amount)}
                      </td>
                      <td className="px-4 py-3 text-xs whitespace-nowrap">
                        {c.next_due_date ? (
                          <div>
                            <div
                              className={
                                isOverdue ? 'font-semibold text-red-700' : 'text-slate-700'
                              }
                            >
                              {formatDate(c.next_due_date)}
                            </div>
                            {c.next_due_amount && (
                              <div className="text-[11px] text-slate-500">
                                {formatMoney(c.next_due_amount)}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {isOverdue ? (
                          <span className="inline-flex rounded-full border border-red-300 bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-800">
                            Kechikkan ({c.overdue_days} kun)
                          </span>
                        ) : (
                          <span
                            className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${sMeta.className}`}
                          >
                            {sMeta.label}
                          </span>
                        )}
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
          count={totalCount}
          pageSize={20}
          onPageChange={setPage}
        />
      </div>

      <ContractDetailModal
        isOpen={Boolean(selectedContractId)}
        onClose={() => setSelectedContractId(null)}
        contractId={selectedContractId}
        onContractUpdated={handleContractUpdated}
      />
    </div>
  );
}
