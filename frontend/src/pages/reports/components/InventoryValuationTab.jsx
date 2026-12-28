import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Boxes, Package, Search, Wallet, X } from 'lucide-react';
import { getInventoryValuationReport } from '../../../api/reports';
import { useToast } from '../../../context/ToastContext';
import { formatMoney, formatNumber, parseApiError } from '../../../utils/format';

export default function InventoryValuationTab({
  branchId,
  warehouses,
  categories,
  warehouseId,
  onWarehouseChange,
  categoryId,
  onCategoryChange,
  lowStockOnly,
  onLowStockOnlyChange,
  search,
  onSearchChange,
  refreshTick,
}) {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  const visibleWarehouses = useMemo(() => {
    if (!branchId) return warehouses;
    return warehouses.filter((w) => String(w.branch_id) === String(branchId));
  }, [warehouses, branchId]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const params = {};
      if (branchId) params.branch = branchId;
      if (warehouseId) params.warehouse = warehouseId;
      if (categoryId) params.category = categoryId;
      if (lowStockOnly) params.low_stock_only = 'true';
      if (search.trim()) params.search = search.trim();
      const res = await getInventoryValuationReport(params);
      setData(res);
    } catch (err) {
      toast.error(parseApiError(err, "Ombor qiymati hisobotini yuklashda xatolik"));
    } finally {
      setLoading(false);
    }
  }, [branchId, warehouseId, categoryId, lowStockOnly, search, toast]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadData();
    }, 200);
    return () => clearTimeout(timer);
  }, [loadData, refreshTick]);

  const summary = data?.summary;
  const items = data?.items || [];

  return (
    <div className="space-y-4">
      {/* Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-lg border border-blue-200 bg-gradient-to-br from-white to-blue-50/40 p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">Umumiy ombor qiymati</p>
            <Wallet className="h-4 w-4 text-blue-600" />
          </div>
          <p className="mt-1.5 text-xl font-bold text-slate-900 tabular-nums">
            {formatMoney(summary?.total_value ?? 0)}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">Pozitsiyalar soni</p>
            <Package className="h-4 w-4 text-slate-500" />
          </div>
          <p className="mt-1.5 text-xl font-bold text-slate-900 tabular-nums">
            {formatNumber(summary?.total_items_count ?? 0)}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">Umumiy qoldiq miqdori</p>
            <Boxes className="h-4 w-4 text-slate-500" />
          </div>
          <p className="mt-1.5 text-xl font-bold text-slate-900 tabular-nums">
            {formatNumber(summary?.total_quantity ?? 0)}
          </p>
        </div>

        <div
          className={`rounded-lg border p-4 shadow-sm ${
            (summary?.low_stock_count ?? 0) > 0
              ? 'border-amber-200 bg-amber-50/60'
              : 'border-slate-200 bg-white'
          }`}
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">Kam qolgan mahsulotlar</p>
            <AlertTriangle
              className={`h-4 w-4 ${
                (summary?.low_stock_count ?? 0) > 0 ? 'text-amber-600' : 'text-slate-400'
              }`}
            />
          </div>
          <p className="mt-1.5 text-xl font-bold text-slate-900 tabular-nums">
            {summary?.low_stock_count ?? 0} ta
          </p>
        </div>
      </div>

      {/* Filters Row */}
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3">
        <select
          value={warehouseId}
          onChange={(e) => onWarehouseChange(e.target.value)}
          className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
        >
          <option value="">Barcha omborlar</option>
          {visibleWarehouses.map((w) => (
            <option key={w.id} value={w.id}>
              {w.branch_name} — {w.name}
            </option>
          ))}
        </select>

        <select
          value={categoryId}
          onChange={(e) => onCategoryChange(e.target.value)}
          className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
        >
          <option value="">Barcha kategoriyalar</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        <div className="relative flex-1 min-w-[200px] max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Mahsulot nomi yoki SKU..."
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

        <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 select-none">
          <input
            type="checkbox"
            checked={lowStockOnly}
            onChange={(e) => onLowStockOnlyChange(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
          />
          <span>Faqat kam qolganlar</span>
        </label>
      </div>

      {/* Table */}
      <div className="rounded-lg border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-2.5 text-left">Filial / Ombor</th>
                <th className="px-4 py-2.5 text-left">Mahsulot</th>
                <th className="px-4 py-2.5 text-left">Kategoriya</th>
                <th className="px-4 py-2.5 text-right">Qoldiq</th>
                <th className="px-4 py-2.5 text-right">Min. qoldiq</th>
                <th className="px-4 py-2.5 text-right">O&apos;rtacha tan narx</th>
                <th className="px-4 py-2.5 text-right">Jami qiymat</th>
                <th className="px-4 py-2.5 text-center">Holat</th>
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
                    Tanlangan filtrlar bo&apos;yicha ombor qoldiqlari topilmadi
                  </td>
                </tr>
              ) : (
                items.map((row) => (
                  <tr
                    key={row.stock_id}
                    className={`hover:bg-slate-50/70 ${row.is_low_stock ? 'bg-amber-50/30' : ''}`}
                  >
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-slate-900">{row.warehouse_name}</div>
                      <div className="text-[11px] text-slate-500">{row.branch_name}</div>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-slate-900">{row.product_name}</div>
                      {row.sku && (
                        <div className="font-mono text-[11px] text-slate-500">{row.sku}</div>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">{row.category_name}</td>
                    <td className="px-4 py-2.5 text-right font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                      {formatNumber(row.quantity)} {row.unit_short_name}
                    </td>
                    <td className="px-4 py-2.5 text-right text-slate-500 tabular-nums whitespace-nowrap">
                      {formatNumber(row.min_stock_level)} {row.unit_short_name}
                    </td>
                    <td className="px-4 py-2.5 text-right text-slate-700 tabular-nums whitespace-nowrap">
                      {formatMoney(row.avg_cost)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                      {formatMoney(row.total_value)}
                    </td>
                    <td className="px-4 py-2.5 text-center whitespace-nowrap">
                      {row.is_low_stock ? (
                        <span className="inline-flex rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-700">
                          Kam qoldiq
                        </span>
                      ) : (
                        <span className="inline-flex rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                          Yetarli
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {items.length > 0 && (
              <tfoot className="bg-slate-100 font-bold text-slate-900">
                <tr>
                  <td colSpan={3} className="px-4 py-2.5">
                    JAMI ({summary?.total_items_count ?? items.length} ta pozitsiya)
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums">
                    {formatNumber(summary?.total_quantity ?? 0)}
                  </td>
                  <td colSpan={2} />
                  <td className="px-4 py-2.5 text-right tabular-nums whitespace-nowrap">
                    {formatMoney(summary?.total_value ?? 0)}
                  </td>
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
}
