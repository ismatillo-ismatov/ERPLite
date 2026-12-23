import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  RefreshCw,
  RotateCcw,
  Search,
  ShoppingBag,
  XCircle,
} from 'lucide-react';
import { approveCashSaleDiscount, getCashSales } from '../../../api/sales';
import Pagination from '../../../components/Pagination';
import { useAuth } from '../../../context/AuthContext';
import { useToast } from '../../../context/ToastContext';
import { formatDateTime, formatMoney, parseApiError } from '../../../utils/format';
import BelowCostConfirmModal from './BelowCostConfirmModal';
import RejectDiscountModal from './RejectDiscountModal';
import SaleDetailModal from './SaleDetailModal';
import SaleReturnModal from './SaleReturnModal';
import { PAYMENT_METHOD_LABEL, SALE_STATUS_META } from './salesConstants';

const STATUS_FILTERS = [
  { value: '', label: 'Barchasi' },
  { value: 'PENDING_DISCOUNT', label: 'Tasdiq kutilmoqda', showBadge: true },
  { value: 'COMPLETED', label: 'Yakunlangan' },
  { value: 'REJECTED', label: 'Rad etilgan' },
  { value: 'PARTIALLY_RETURNED', label: 'Qisman qaytarilgan' },
  { value: 'RETURNED', label: 'Qaytarilgan' },
];

export default function SalesHistoryTab({
  warehouses,
  pendingCount,
  refreshTrigger,
  onDataChanged,
}) {
  const toast = useToast();
  const { hasPermission } = useAuth();
  const canApproveDiscount = hasPermission('sales.approve_discount');
  const canRefund = hasPermission('sales.refund');

  const [data, setData] = useState({ count: 0, results: [] });
  const [loading, setLoading] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [filters, setFilters] = useState({
    status: '',
    warehouse: '',
    date_from: '',
    date_to: '',
    search: '',
    page: 1,
  });

  // Modals & action states
  const [detailSaleId, setDetailSaleId] = useState(null);
  const [rejectSale, setRejectSale] = useState(null);
  const [returnSaleId, setReturnSaleId] = useState(null);
  const [approvingId, setApprovingId] = useState(null);
  const [belowCostApprove, setBelowCostApprove] = useState({
    open: false,
    sale: null,
    info: null,
  });

  const loadSales = useCallback(async () => {
    setLoading(true);
    try {
      const params = { page: filters.page };
      if (filters.status) params.status = filters.status;
      if (filters.warehouse) params.warehouse = filters.warehouse;
      if (filters.date_from) params.date_from = filters.date_from;
      if (filters.date_to) params.date_to = filters.date_to;
      if (filters.search) params.search = filters.search;

      const res = await getCashSales(params);
      setData(res);
    } catch (err) {
      toast.error(parseApiError(err, 'Savdolar tarixini yuklashda xatolik'));
    } finally {
      setLoading(false);
    }
  }, [filters, toast]);

  useEffect(() => {
    loadSales();
  }, [loadSales, refreshTrigger]);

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

  const handleApprove = async (sale, allowBelowCost = false) => {
    setApprovingId(sale.id);
    try {
      await approveCashSaleDiscount(sale.id, { allow_below_cost: allowBelowCost });
      toast.success(`Savdo ${sale.sale_number} tasdiqlandi va ombordan yechildi`);
      setBelowCostApprove({ open: false, sale: null, info: null });
      setDetailSaleId(null);
      loadSales();
      onDataChanged?.();
    } catch (err) {
      const respData = err?.response?.data;
      if (
        err?.response?.status === 400 &&
        respData &&
        respData.code === 'BELOW_COST_CONFIRMATION_REQUIRED'
      ) {
        setBelowCostApprove({ open: true, sale, info: respData });
      } else {
        toast.error(parseApiError(err, 'Chegirmani tasdiqlashda xatolik'));
      }
    } finally {
      setApprovingId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Status filter pills */}
      <div className="flex flex-wrap items-center gap-2">
        {STATUS_FILTERS.map((sf) => {
          const active = filters.status === sf.value;
          return (
            <button
              key={sf.value || 'all'}
              type="button"
              onClick={() =>
                setFilters((prev) => ({ ...prev, status: sf.value, page: 1 }))
              }
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                active
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <span>{sf.label}</span>
              {sf.showBadge && pendingCount > 0 && (
                <span
                  className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold ${
                    active
                      ? 'bg-white text-blue-700'
                      : 'bg-amber-500 text-white'
                  }`}
                >
                  {pendingCount}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Search & Filter bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-slate-200 bg-white p-3.5">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="CS-..., mijoz, telefon yoki IMEI qidirish..."
              className="w-full rounded-md border border-slate-300 bg-white py-1.5 pl-9 pr-3 text-xs focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          <select
            value={filters.warehouse}
            onChange={(e) =>
              setFilters((prev) => ({ ...prev, warehouse: e.target.value, page: 1 }))
            }
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-blue-500 focus:outline-none"
          >
            <option value="">Barcha omborlar</option>
            {warehouses.map((wh) => (
              <option key={wh.id} value={wh.id}>
                {wh.branch_name} — {wh.name}
              </option>
            ))}
          </select>

          <input
            type="date"
            value={filters.date_from}
            onChange={(e) =>
              setFilters((prev) => ({ ...prev, date_from: e.target.value, page: 1 }))
            }
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-blue-500 focus:outline-none"
            title="Boshlanish sanasi"
          />
          <input
            type="date"
            value={filters.date_to}
            onChange={(e) =>
              setFilters((prev) => ({ ...prev, date_to: e.target.value, page: 1 }))
            }
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-blue-500 focus:outline-none"
            title="Tugash sanasi"
          />
        </div>

        <button
          type="button"
          onClick={() => {
            loadSales();
            onDataChanged?.();
          }}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Yangilash</span>
        </button>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-xs">
            <thead className="bg-slate-50 text-left font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Savdo № / Sana</th>
                <th className="px-4 py-3">Ombor</th>
                <th className="px-4 py-3">Mijoz</th>
                <th className="px-4 py-3">To&apos;lovlar</th>
                <th className="px-4 py-3 text-right">Summa</th>
                <th className="px-4 py-3">Holat</th>
                <th className="px-4 py-3 text-right">Amallar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {loading && data.results.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-sm text-slate-500">
                    Yuklanmoqda...
                  </td>
                </tr>
              ) : data.results.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center">
                    <ShoppingBag className="mx-auto h-8 w-8 text-slate-300" />
                    <div className="mt-2 text-sm font-medium text-slate-700">
                      Savdolar topilmadi
                    </div>
                  </td>
                </tr>
              ) : (
                data.results.map((sale) => {
                  const statusMeta = SALE_STATUS_META[sale.status] || {
                    label: sale.status_display || sale.status,
                    className: 'border-slate-200 bg-slate-100 text-slate-700',
                  };
                  const hasDiscount = Number(sale.discount_amount) > 0;
                  return (
                    <tr key={sale.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-mono font-semibold text-slate-900">
                          {sale.sale_number}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {formatDateTime(sale.created_at)}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {sale.created_by_name}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-800">{sale.warehouse_name}</div>
                        <div className="text-[11px] text-slate-500">{sale.branch_name}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{sale.customer_name}</div>
                        {sale.customer_phone && (
                          <div className="font-mono text-[11px] text-slate-500">
                            {sale.customer_phone}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {(sale.payments || []).map((p) => (
                            <span
                              key={p.id}
                              className="inline-flex items-center rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-700"
                            >
                              {PAYMENT_METHOD_LABEL[p.method] || p.method}:{' '}
                              {formatMoney(p.amount)}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="font-bold text-slate-900">
                          {formatMoney(sale.total_amount)}
                        </div>
                        {hasDiscount && (
                          <div className="text-[11px] text-amber-700">
                            Chegirma: -{formatMoney(sale.discount_amount)}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusMeta.className}`}
                        >
                          {statusMeta.label}
                        </span>
                        {sale.is_below_cost && (
                          <div className="mt-0.5 text-[10px] font-semibold text-red-600">
                            Tan narxdan past
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDetailSaleId(sale.id)}
                            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>Ko&apos;rish</span>
                          </button>

                          {sale.status === 'PENDING_DISCOUNT' && canApproveDiscount && (
                            <>
                              <button
                                type="button"
                                disabled={approvingId === sale.id}
                                onClick={() => handleApprove(sale, false)}
                                className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2 py-1 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                <span>Tasdiqlash</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setRejectSale(sale)}
                                className="inline-flex items-center gap-1 rounded border border-red-300 bg-red-50 px-2 py-1 text-xs font-semibold text-red-700 hover:bg-red-100"
                              >
                                <XCircle className="h-3.5 w-3.5" />
                                <span>Rad etish</span>
                              </button>
                            </>
                          )}

                          {(sale.status === 'COMPLETED' ||
                            sale.status === 'PARTIALLY_RETURNED') &&
                            canRefund && (
                              <button
                                type="button"
                                onClick={() => setReturnSaleId(sale.id)}
                                className="inline-flex items-center gap-1 rounded border border-indigo-300 bg-indigo-50 px-2 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                                <span>Vozvrat</span>
                              </button>
                            )}
                        </div>
                      </td>
                    </tr>
                  );
                })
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

      {/* Modals */}
      <SaleDetailModal
        isOpen={Boolean(detailSaleId)}
        saleId={detailSaleId}
        onClose={() => setDetailSaleId(null)}
        onApprove={(sale) => handleApprove(sale, false)}
        onReject={(sale) => {
          setDetailSaleId(null);
          setRejectSale(sale);
        }}
        onOpenReturn={(sale) => {
          setDetailSaleId(null);
          setReturnSaleId(sale.id);
        }}
      />

      <RejectDiscountModal
        isOpen={Boolean(rejectSale)}
        sale={rejectSale}
        onClose={() => setRejectSale(null)}
        onRejected={() => {
          loadSales();
          onDataChanged?.();
        }}
      />

      <SaleReturnModal
        isOpen={Boolean(returnSaleId)}
        saleId={returnSaleId}
        onClose={() => setReturnSaleId(null)}
        onReturned={() => {
          loadSales();
          onDataChanged?.();
        }}
      />

      <BelowCostConfirmModal
        isOpen={belowCostApprove.open}
        onClose={() => setBelowCostApprove({ open: false, sale: null, info: null })}
        info={belowCostApprove.info}
        submitting={Boolean(approvingId)}
        confirmLabel="Tasdiqlash va ombordan yechish"
        onConfirm={() => {
          if (belowCostApprove.sale) {
            handleApprove(belowCostApprove.sale, true);
          }
        }}
      />
    </div>
  );
}
