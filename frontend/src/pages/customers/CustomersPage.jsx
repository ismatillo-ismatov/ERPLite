import { useCallback, useEffect, useState } from 'react';
import {
  Ban,
  Edit3,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { getCustomers } from '../../api/customers';
import Pagination from '../../components/Pagination';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { formatDateTime, parseApiError } from '../../utils/format';
import BlacklistModal from './components/BlacklistModal';
import CustomerFormModal from './components/CustomerFormModal';

export default function CustomersPage() {
  const toast = useToast();
  const { hasPermission } = useAuth();
  const canManage = hasPermission('customers.manage');
  const canBlacklist = hasPermission('customers.blacklist');

  const [data, setData] = useState({ count: 0, results: [] });
  const [loading, setLoading] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [filters, setFilters] = useState({
    search: '',
    onlyBlacklisted: false,
    activeFilter: 'all', // 'all' | 'active' | 'archived'
    page: 1,
  });

  const [formModal, setFormModal] = useState({ open: false, customer: null });
  const [blacklistModal, setBlacklistModal] = useState({ open: false, customer: null });

  const loadCustomers = useCallback(async () => {
    setLoading(true);
    try {
      const params = { page: filters.page };
      if (filters.search) params.search = filters.search;
      if (filters.onlyBlacklisted) params.is_blacklisted = true;
      if (filters.activeFilter === 'active') params.is_active = true;
      if (filters.activeFilter === 'archived') params.is_active = false;
      const res = await getCustomers(params);
      setData(res);
    } catch (err) {
      toast.error(parseApiError(err, "Mijozlar ro'yxatini yuklashda xatolik"));
    } finally {
      setLoading(false);
    }
  }, [filters, toast]);

  useEffect(() => {
    loadCustomers();
  }, [loadCustomers]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setFilters((prev) =>
        prev.search === searchInput.trim()
          ? prev
          : { ...prev, search: searchInput.trim(), page: 1 }
      );
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  return (
    <div className="space-y-4">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[240px]">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="F.I.Sh, telefon, pasport yoki JSHSHIR bo'yicha qidirish..."
              className="w-full rounded-md border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          <button
            type="button"
            onClick={() =>
              setFilters((prev) => ({
                ...prev,
                onlyBlacklisted: !prev.onlyBlacklisted,
                page: 1,
              }))
            }
            className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-xs font-medium transition ${
              filters.onlyBlacklisted
                ? 'border-red-300 bg-red-50 text-red-700'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Ban className="h-3.5 w-3.5" />
            <span>Qora ro&apos;yxatdagilar</span>
          </button>

          <select
            value={filters.activeFilter}
            onChange={(e) =>
              setFilters((prev) => ({
                ...prev,
                activeFilter: e.target.value,
                page: 1,
              }))
            }
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none"
          >
            <option value="all">Barcha holatlar</option>
            <option value="active">Faqat faol</option>
            <option value="archived">Arxivlangan</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadCustomers}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Yangilash</span>
          </button>

          {canManage && (
            <button
              type="button"
              onClick={() => setFormModal({ open: true, customer: null })}
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" />
              <span>Yangi mijoz</span>
            </button>
          )}
        </div>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">F.I.Sh</th>
                <th className="px-4 py-3">Telefon</th>
                <th className="px-4 py-3">Pasport / JSHSHIR</th>
                <th className="px-4 py-3">Ish joyi</th>
                <th className="px-4 py-3">Holat</th>
                {(canManage || canBlacklist) && (
                  <th className="px-4 py-3 text-right">Amallar</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {loading && data.results.length === 0 ? (
                <tr>
                  <td
                    colSpan={canManage || canBlacklist ? 6 : 5}
                    className="px-4 py-10 text-center text-sm text-slate-500"
                  >
                    Yuklanmoqda...
                  </td>
                </tr>
              ) : data.results.length === 0 ? (
                <tr>
                  <td
                    colSpan={canManage || canBlacklist ? 6 : 5}
                    className="px-4 py-12 text-center"
                  >
                    <Users className="mx-auto h-8 w-8 text-slate-300" />
                    <div className="mt-2 text-sm font-medium text-slate-700">
                      Mijozlar topilmadi
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Qidiruv so&apos;rovini o&apos;zgartiring yoki yangi mijoz qo&apos;shing.
                    </p>
                  </td>
                </tr>
              ) : (
                data.results.map((c) => (
                  <tr
                    key={c.id}
                    className={`hover:bg-slate-50 ${!c.is_active ? 'opacity-65' : ''}`}
                  >
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{c.full_name}</div>
                      {c.address && (
                        <div className="text-xs text-slate-500 truncate max-w-[240px]">
                          {c.address}
                        </div>
                      )}
                      {c.is_blacklisted && c.blacklist_reason && (
                        <div className="mt-0.5 text-[11px] text-red-600">
                          Sabab: {c.blacklist_reason}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="font-mono text-xs font-medium text-slate-900">
                        {c.phone}
                      </div>
                      {c.extra_phone && (
                        <div className="font-mono text-[11px] text-slate-500">
                          {c.extra_phone}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="font-mono text-xs text-slate-800">
                        {c.passport_series_number || '—'}
                      </div>
                      {c.pinfl && (
                        <div className="font-mono text-[11px] text-slate-500">
                          JSHSHIR: {c.pinfl}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-xs text-slate-700 max-w-[200px] truncate">
                        {c.workplace || '—'}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {formatDateTime(c.created_at)}
                      </div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {c.is_blacklisted ? (
                          <span className="inline-flex items-center rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700">
                            Qora ro&apos;yxat
                          </span>
                        ) : c.is_active ? (
                          <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                            Faol
                          </span>
                        ) : null}
                        {!c.is_active && (
                          <span className="inline-flex items-center rounded-full border border-slate-300 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                            Arxiv
                          </span>
                        )}
                      </div>
                    </td>
                    {(canManage || canBlacklist) && (
                      <td className="px-4 py-3 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {canManage && (
                            <button
                              type="button"
                              onClick={() => setFormModal({ open: true, customer: c })}
                              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                              <span>Tahrirlash</span>
                            </button>
                          )}
                          {canBlacklist && (
                            <button
                              type="button"
                              onClick={() => setBlacklistModal({ open: true, customer: c })}
                              className={`inline-flex items-center gap-1 rounded border px-2.5 py-1 text-xs font-medium ${
                                c.is_blacklisted
                                  ? 'border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                  : 'border-red-300 bg-red-50 text-red-700 hover:bg-red-100'
                              }`}
                            >
                              {c.is_blacklisted ? (
                                <>
                                  <ShieldCheck className="h-3.5 w-3.5" />
                                  <span>Chiqarish</span>
                                </>
                              ) : (
                                <>
                                  <Ban className="h-3.5 w-3.5" />
                                  <span>Qora ro&apos;yxat</span>
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          page={filters.page}
          count={data.count}
          onPageChange={(nextPage) =>
            setFilters((prev) => ({ ...prev, page: nextPage }))
          }
        />
      </div>

      <CustomerFormModal
        isOpen={formModal.open}
        customer={formModal.customer}
        onClose={() => setFormModal({ open: false, customer: null })}
        onSaved={() => loadCustomers()}
      />

      <BlacklistModal
        isOpen={blacklistModal.open}
        customer={blacklistModal.customer}
        onClose={() => setBlacklistModal({ open: false, customer: null })}
        onUpdated={() => loadCustomers()}
      />
    </div>
  );
}
