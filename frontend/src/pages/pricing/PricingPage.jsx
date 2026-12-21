import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Edit3,
  History,
  Layers,
  Percent,
  Plus,
  Power,
  RefreshCw,
  Search,
  Tag,
} from 'lucide-react';
import { getAllCategories, getAllProducts } from '../../api/inventory';
import {
  getAllMarkupCategories,
  getAllPriceTypes,
  getCurrentPrices,
  getPriceHistory,
  updateMarkupCategory,
  updatePriceType,
} from '../../api/pricing';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import Pagination from '../../components/Pagination';
import {
  formatDateTime,
  formatMoney,
  formatNumber,
  parseApiError,
} from '../../utils/format';
import SetPriceModal from './components/SetPriceModal';
import PriceTypeModal from './components/PriceTypeModal';
import MarkupCategoryModal from './components/MarkupCategoryModal';

const TABS = [
  { id: 'current', label: 'Joriy narxlar', icon: Tag },
  { id: 'history', label: 'Narxlar tarixi', icon: History },
  { id: 'types', label: 'Narx turlari', icon: Layers },
  { id: 'markups', label: 'Ustama toifalari (%)', icon: Percent },
];

function MarginBadge({ price, referenceCost, isBelowCost }) {
  const sell = Number(price);
  const cost = Number(referenceCost);

  if (Number.isNaN(sell)) return null;

  if (cost > 0) {
    const pct = ((sell - cost) / cost) * 100;
    const rounded = Number(pct.toFixed(1));
    if (sell < cost || isBelowCost) {
      return (
        <span className="inline-flex items-center rounded border border-red-200 bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold text-red-700">
          Zararga{rounded < 0 ? ` (${rounded}%)` : ''}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
        +{rounded}%
      </span>
    );
  }

  if (isBelowCost) {
    return (
      <span className="inline-flex items-center rounded border border-red-200 bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold text-red-700">
        Zararga
      </span>
    );
  }

  return null;
}

export default function PricingPage() {
  const toast = useToast();
  const { hasPermission } = useAuth();
  const canManage = hasPermission('pricing.manage');
  const canViewInventory = hasPermission('inventory.view');

  const [activeTab, setActiveTab] = useState('current');

  // Shared reference data
  const [priceTypes, setPriceTypes] = useState([]);
  const [typesLoading, setTypesLoading] = useState(false);
  const [markupCategories, setMarkupCategories] = useState([]);
  const [markupsLoading, setMarkupsLoading] = useState(false);
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);

  const activePriceTypes = useMemo(
    () => priceTypes.filter((pt) => pt.is_active),
    [priceTypes]
  );

  const activeMarkupCategories = useMemo(
    () => markupCategories.filter((mc) => mc.is_active),
    [markupCategories]
  );

  // Tab 1: Current Prices state
  const [currentData, setCurrentData] = useState({ count: 0, results: [] });
  const [currentLoading, setCurrentLoading] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [currentFilters, setCurrentFilters] = useState({
    search: '',
    category: '',
    page: 1,
  });

  // Tab 2: Price History state
  const [historyData, setHistoryData] = useState({ count: 0, results: [] });
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyFilters, setHistoryFilters] = useState({
    product: '',
    price_type: '',
    only_below_cost: false,
    page: 1,
  });

  // Modals
  const [setPriceState, setSetPriceState] = useState({
    open: false,
    product: null,
    priceTypeId: null,
  });
  const [priceTypeModalState, setPriceTypeModalState] = useState({
    open: false,
    priceType: null,
  });
  const [markupModalState, setMarkupModalState] = useState({
    open: false,
    markupCategory: null,
  });
  const [togglingTypeId, setTogglingTypeId] = useState(null);
  const [togglingMarkupId, setTogglingMarkupId] = useState(null);

  const loadPriceTypes = useCallback(async () => {
    setTypesLoading(true);
    try {
      const list = await getAllPriceTypes();
      setPriceTypes(list);
    } catch (err) {
      toast.error(parseApiError(err, 'Narx turlarini yuklashda xatolik'));
    } finally {
      setTypesLoading(false);
    }
  }, [toast]);

  const loadMarkupCategories = useCallback(async () => {
    setMarkupsLoading(true);
    try {
      const list = await getAllMarkupCategories();
      setMarkupCategories(list);
    } catch (err) {
      toast.error(parseApiError(err, 'Ustama toifalarini yuklashda xatolik'));
    } finally {
      setMarkupsLoading(false);
    }
  }, [toast]);

  const loadInventoryRefs = useCallback(async () => {
    if (!canViewInventory) return;
    try {
      const [cats, prods] = await Promise.all([getAllCategories(), getAllProducts()]);
      setCategories(cats);
      setProducts(prods);
    } catch {
      // Optional filters when inventory.view is unavailable
    }
  }, [canViewInventory]);

  useEffect(() => {
    loadPriceTypes();
    loadMarkupCategories();
  }, [loadPriceTypes, loadMarkupCategories]);

  useEffect(() => {
    loadInventoryRefs();
  }, [loadInventoryRefs]);

  const fetchCurrentPrices = useCallback(async () => {
    setCurrentLoading(true);
    try {
      const params = { page: currentFilters.page };
      if (currentFilters.search.trim()) params.search = currentFilters.search.trim();
      if (currentFilters.category) params.category = currentFilters.category;
      const data = await getCurrentPrices(params);
      setCurrentData(data);
    } catch (err) {
      toast.error(parseApiError(err, 'Joriy narxlarni yuklashda xatolik'));
    } finally {
      setCurrentLoading(false);
    }
  }, [currentFilters, toast]);

  const fetchHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const params = { page: historyFilters.page };
      if (historyFilters.product) params.product = historyFilters.product;
      if (historyFilters.price_type) params.price_type = historyFilters.price_type;
      if (historyFilters.only_below_cost) params.is_below_cost = 'true';
      const data = await getPriceHistory(params);
      setHistoryData(data);
    } catch (err) {
      toast.error(parseApiError(err, 'Narxlar tarixini yuklashda xatolik'));
    } finally {
      setHistoryLoading(false);
    }
  }, [historyFilters, toast]);

  useEffect(() => {
    if (activeTab === 'current') {
      fetchCurrentPrices();
    }
  }, [activeTab, fetchCurrentPrices]);

  useEffect(() => {
    if (activeTab === 'history') {
      fetchHistory();
    }
  }, [activeTab, fetchHistory]);

  const handleCurrentSearchSubmit = (e) => {
    e.preventDefault();
    setCurrentFilters((prev) => ({ ...prev, search: searchInput, page: 1 }));
  };

  const openSetPriceModal = (productRow, priceTypeId = null) => {
    setSetPriceState({
      open: true,
      product: productRow,
      priceTypeId,
    });
  };

  const handlePriceSaved = () => {
    toast.success('Sotish narxi muvaffaqiyatli saqlandi');
    fetchCurrentPrices();
    if (activeTab === 'history') {
      fetchHistory();
    }
  };

  const handlePriceTypeSaved = (_saved, isEditing) => {
    toast.success(
      isEditing ? 'Narx turi muvaffaqiyatli yangilandi' : 'Yangi narx turi yaratildi'
    );
    loadPriceTypes();
  };

  const handleTogglePriceTypeActive = async (pt) => {
    setTogglingTypeId(pt.id);
    try {
      await updatePriceType(pt.id, { is_active: !pt.is_active });
      toast.success(
        pt.is_active
          ? `"${pt.name}" narx turi faolsizlantirildi`
          : `"${pt.name}" narx turi faollashtirildi`
      );
      await loadPriceTypes();
    } catch (err) {
      toast.error(parseApiError(err, 'Narx turi holatini yangilashda xatolik'));
    } finally {
      setTogglingTypeId(null);
    }
  };

  const handleMarkupCategorySaved = (saved, isEditing, percentageChanged) => {
    const recalcCount = saved?.recalculated_count ?? 0;
    if (isEditing && (recalcCount > 0 || percentageChanged)) {
      toast.success(`${recalcCount} ta mahsulot narxi yangilandi`);
    } else {
      toast.success(
        isEditing
          ? 'Ustama toifasi muvaffaqiyatli yangilandi'
          : 'Yangi ustama toifasi yaratildi'
      );
    }
    loadMarkupCategories();
    if (recalcCount > 0) {
      fetchCurrentPrices();
      if (activeTab === 'history') {
        fetchHistory();
      }
    }
  };

  const handleToggleMarkupActive = async (mc) => {
    setTogglingMarkupId(mc.id);
    try {
      await updateMarkupCategory(mc.id, { is_active: !mc.is_active });
      toast.success(
        mc.is_active
          ? `"${mc.name}" ustama toifasi faolsizlantirildi`
          : `"${mc.name}" ustama toifasi faollashtirildi`
      );
      await loadMarkupCategories();
    } catch (err) {
      toast.error(parseApiError(err, 'Ustama toifasi holatini yangilashda xatolik'));
    } finally {
      setTogglingMarkupId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Tabs Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-2">
        <div className="flex flex-wrap items-center gap-1">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 rounded-md px-3 py-2 text-xs font-medium transition-colors ${
                  isActive
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-200/70 hover:text-slate-900'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {activeTab === 'types' && canManage && (
          <button
            type="button"
            onClick={() => setPriceTypeModalState({ open: true, priceType: null })}
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-2 text-xs font-medium text-white hover:bg-blue-700"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Yangi narx turi</span>
          </button>
        )}

        {activeTab === 'markups' && canManage && (
          <button
            type="button"
            onClick={() => setMarkupModalState({ open: true, markupCategory: null })}
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-2 text-xs font-medium text-white hover:bg-blue-700"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Yangi toifa</span>
          </button>
        )}
      </div>

      {/* TAB 1: JORIY NARXLAR */}
      {activeTab === 'current' && (
        <div className="space-y-3">
          {/* Filters */}
          <div className="flex flex-wrap items-center gap-2.5 rounded-lg border border-slate-200 bg-white p-3">
            <form
              onSubmit={handleCurrentSearchSubmit}
              className="flex flex-1 min-w-[220px] items-center gap-1.5"
            >
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Mahsulot nomi yoki SKU bo'yicha qidirish..."
                  className="w-full rounded-md border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>
              <button
                type="submit"
                className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
              >
                Qidirish
              </button>
            </form>

            {categories.length > 0 && (
              <select
                value={currentFilters.category}
                onChange={(e) =>
                  setCurrentFilters((prev) => ({
                    ...prev,
                    category: e.target.value,
                    page: 1,
                  }))
                }
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              >
                <option value="">Barcha kategoriyalar</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={fetchCurrentPrices}
              disabled={currentLoading}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${currentLoading ? 'animate-spin' : ''}`} />
              <span>Yangilash</span>
            </button>
          </div>

          {/* Main Current Prices Table */}
          <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Mahsulot</th>
                    <th className="px-4 py-3">Kategoriya</th>
                    <th className="px-4 py-3 text-right">Tan narx</th>
                    {activePriceTypes.map((pt) => (
                      <th key={pt.id} className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <span>{pt.name}</span>
                          {pt.is_default && (
                            <span className="rounded bg-blue-100 px-1 py-0.5 text-[9px] font-semibold text-blue-700 normal-case">
                              Asosiy
                            </span>
                          )}
                        </div>
                      </th>
                    ))}
                    {canManage && <th className="px-4 py-3 text-right">Amal</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {currentLoading ? (
                    <tr>
                      <td
                        colSpan={3 + activePriceTypes.length + (canManage ? 1 : 0)}
                        className="px-4 py-10 text-center text-slate-500"
                      >
                        Yuklanmoqda...
                      </td>
                    </tr>
                  ) : currentData.results.length === 0 ? (
                    <tr>
                      <td
                        colSpan={3 + activePriceTypes.length + (canManage ? 1 : 0)}
                        className="px-4 py-10 text-center text-slate-500"
                      >
                        Mahsulotlar topilmadi
                      </td>
                    </tr>
                  ) : (
                    currentData.results.map((row) => (
                      <tr key={row.product_id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-900">{row.product_name}</div>
                          <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500">
                            {row.sku && <span className="font-mono">{row.sku}</span>}
                            {row.is_serialized && (
                              <span className="rounded border border-indigo-200 bg-indigo-50 px-1 py-0.2 text-[10px] font-medium text-indigo-700">
                                IMEI
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-slate-600">{row.category_name}</td>
                        <td className="px-4 py-3 text-right font-medium text-slate-800 whitespace-nowrap">
                          {formatMoney(row.reference_cost)}
                        </td>
                        {activePriceTypes.map((pt) => {
                          const p = row.prices?.[String(pt.id)];
                          return (
                            <td
                              key={pt.id}
                              className="px-4 py-3 text-right whitespace-nowrap align-middle"
                            >
                              {p ? (
                                <div className="inline-flex flex-col items-end gap-0.5">
                                  <span
                                    className={`font-semibold ${
                                      p.is_below_cost ? 'text-red-700' : 'text-slate-900'
                                    }`}
                                  >
                                    {formatMoney(p.price)}
                                  </span>
                                  <div className="inline-flex items-center gap-1">
                                    {p.markup_category_name && (
                                      <span className="inline-flex items-center rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">
                                        {p.markup_category_name}
                                      </span>
                                    )}
                                    <MarginBadge
                                      price={p.price}
                                      referenceCost={row.reference_cost}
                                      isBelowCost={p.is_below_cost}
                                    />
                                  </div>
                                </div>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>
                          );
                        })}
                        {canManage && (
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => openSetPriceModal(row)}
                              className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100"
                            >
                              <Tag className="h-3 w-3" />
                              <span>Narx belgilash</span>
                            </button>
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <Pagination
              page={currentFilters.page}
              count={currentData.count}
              onPageChange={(page) => setCurrentFilters((prev) => ({ ...prev, page }))}
            />
          </div>
        </div>
      )}

      {/* TAB 2: NARXLAR TARIXI */}
      {activeTab === 'history' && (
        <div className="space-y-3">
          {/* History Filters */}
          <div className="flex flex-wrap items-center gap-2.5 rounded-lg border border-slate-200 bg-white p-3">
            {products.length > 0 && (
              <select
                value={historyFilters.product}
                onChange={(e) =>
                  setHistoryFilters((prev) => ({
                    ...prev,
                    product: e.target.value,
                    page: 1,
                  }))
                }
                className="min-w-[200px] rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              >
                <option value="">Barcha mahsulotlar</option>
                {products.map((prod) => (
                  <option key={prod.id} value={prod.id}>
                    {prod.name}
                    {prod.sku ? ` (${prod.sku})` : ''}
                  </option>
                ))}
              </select>
            )}

            <select
              value={historyFilters.price_type}
              onChange={(e) =>
                setHistoryFilters((prev) => ({
                  ...prev,
                  price_type: e.target.value,
                  page: 1,
                }))
              }
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            >
              <option value="">Barcha narx turlari</option>
              {priceTypes.map((pt) => (
                <option key={pt.id} value={pt.id}>
                  {pt.name}
                  {!pt.is_active ? ' (Nofaol)' : ''}
                </option>
              ))}
            </select>

            <label className="inline-flex items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={historyFilters.only_below_cost}
                onChange={(e) =>
                  setHistoryFilters((prev) => ({
                    ...prev,
                    only_below_cost: e.target.checked,
                    page: 1,
                  }))
                }
                className="h-3.5 w-3.5 rounded border-slate-300 text-red-600 focus:ring-red-500"
              />
              <span>Faqat zararga belgilanganlar</span>
            </label>

            <button
              type="button"
              onClick={fetchHistory}
              disabled={historyLoading}
              className="ml-auto inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${historyLoading ? 'animate-spin' : ''}`} />
              <span>Yangilash</span>
            </button>
          </div>

          {/* History Table */}
          <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Sana / vaqt</th>
                    <th className="px-4 py-3">Mahsulot</th>
                    <th className="px-4 py-3">Narx turi</th>
                    <th className="px-4 py-3 text-right">Narx</th>
                    <th className="px-4 py-3 text-right">Tan narx (o&apos;sha paytda)</th>
                    <th className="px-4 py-3">Holat</th>
                    <th className="px-4 py-3">Xodim</th>
                    <th className="px-4 py-3">Izoh</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {historyLoading ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                        Yuklanmoqda...
                      </td>
                    </tr>
                  ) : historyData.results.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                        Narxlar tarixi mavjud emas
                      </td>
                    </tr>
                  ) : (
                    historyData.results.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                          <div>{formatDateTime(item.valid_from)}</div>
                          <div className="text-[11px] text-slate-400">
                            → {item.valid_to ? formatDateTime(item.valid_to) : 'Hozirgacha'}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-900">{item.product_name}</div>
                          {item.product_sku && (
                            <div className="font-mono text-[11px] text-slate-500">
                              {item.product_sku}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                            {item.price_type_name}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex flex-col items-end gap-0.5">
                            <span
                              className={`font-semibold ${
                                item.is_below_cost ? 'text-red-700' : 'text-slate-900'
                              }`}
                            >
                              {formatMoney(item.price)}
                            </span>
                            {item.is_below_cost && (
                              <span className="rounded border border-red-200 bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold text-red-700">
                                Zararga
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap text-slate-700">
                          {formatMoney(item.cost_snapshot)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          {item.is_active ? (
                            <span className="inline-flex items-center rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                              Faol
                            </span>
                          ) : (
                            <span className="inline-flex items-center rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                              Arxiv
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-slate-700">
                          {item.created_by_name || '—'}
                        </td>
                        <td className="px-4 py-3 text-slate-600 max-w-[220px] truncate">
                          {item.note || '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <Pagination
              page={historyFilters.page}
              count={historyData.count}
              onPageChange={(page) => setHistoryFilters((prev) => ({ ...prev, page }))}
            />
          </div>
        </div>
      )}

      {/* TAB 3: NARX TURLARI */}
      {activeTab === 'types' && (
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                <tr>
                  <th className="px-4 py-3">Nomi</th>
                  <th className="px-4 py-3">Kodi</th>
                  <th className="px-4 py-3">Tavsif</th>
                  <th className="px-4 py-3">Holat</th>
                  <th className="px-4 py-3">Yaratilgan sana</th>
                  {canManage && <th className="px-4 py-3 text-right">Amallar</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {typesLoading ? (
                  <tr>
                    <td
                      colSpan={canManage ? 6 : 5}
                      className="px-4 py-10 text-center text-slate-500"
                    >
                      Yuklanmoqda...
                    </td>
                  </tr>
                ) : priceTypes.length === 0 ? (
                  <tr>
                    <td
                      colSpan={canManage ? 6 : 5}
                      className="px-4 py-10 text-center text-slate-500"
                    >
                      Narx turlari mavjud emas
                    </td>
                  </tr>
                ) : (
                  priceTypes.map((pt) => (
                    <tr key={pt.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-slate-900">{pt.name}</span>
                          {pt.is_default && (
                            <span className="rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">
                              Asosiy
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-700">
                          {pt.code}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{pt.description || '—'}</td>
                      <td className="px-4 py-3">
                        {pt.is_active ? (
                          <span className="inline-flex items-center rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                            Faol
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                            Nofaol
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                        {formatDateTime(pt.created_at)}
                      </td>
                      {canManage && (
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setPriceTypeModalState({ open: true, priceType: pt })
                              }
                              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              <Edit3 className="h-3 w-3" />
                              <span>Tahrirlash</span>
                            </button>
                            <button
                              type="button"
                              disabled={togglingTypeId === pt.id}
                              onClick={() => handleTogglePriceTypeActive(pt)}
                              className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium disabled:opacity-50 ${
                                pt.is_active
                                  ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                                  : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                              }`}
                            >
                              <Power className="h-3 w-3" />
                              <span>{pt.is_active ? 'Faolsizlantirish' : 'Faollashtirish'}</span>
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: USTAMA TOIFALARI (%) */}
      {activeTab === 'markups' && (
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                <tr>
                  <th className="px-4 py-3">Toifa nomi</th>
                  <th className="px-4 py-3 text-right">Foiz</th>
                  <th className="px-4 py-3">Tavsif</th>
                  <th className="px-4 py-3">Holati</th>
                  <th className="px-4 py-3">Yangilangan sana</th>
                  {canManage && <th className="px-4 py-3 text-right">Amallar</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {markupsLoading ? (
                  <tr>
                    <td
                      colSpan={canManage ? 6 : 5}
                      className="px-4 py-10 text-center text-slate-500"
                    >
                      Yuklanmoqda...
                    </td>
                  </tr>
                ) : markupCategories.length === 0 ? (
                  <tr>
                    <td
                      colSpan={canManage ? 6 : 5}
                      className="px-4 py-10 text-center text-slate-500"
                    >
                      Ustama toifalari mavjud emas
                    </td>
                  </tr>
                ) : (
                  markupCategories.map((mc) => (
                    <tr key={mc.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center rounded border border-blue-200 bg-blue-50 px-2 py-0.5 font-semibold text-blue-800">
                          {mc.name}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap font-semibold text-slate-900">
                        +{formatNumber(mc.percentage)}%
                      </td>
                      <td className="px-4 py-3 text-slate-600">{mc.description || '—'}</td>
                      <td className="px-4 py-3">
                        {mc.is_active ? (
                          <span className="inline-flex items-center rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                            Faol
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                            Nofaol
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                        {formatDateTime(mc.updated_at)}
                      </td>
                      {canManage && (
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setMarkupModalState({ open: true, markupCategory: mc })
                              }
                              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              <Edit3 className="h-3 w-3" />
                              <span>Tahrirlash</span>
                            </button>
                            <button
                              type="button"
                              disabled={togglingMarkupId === mc.id}
                              onClick={() => handleToggleMarkupActive(mc)}
                              className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium disabled:opacity-50 ${
                                mc.is_active
                                  ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                                  : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                              }`}
                            >
                              <Power className="h-3 w-3" />
                              <span>{mc.is_active ? 'Faolsizlantirish' : 'Faollashtirish'}</span>
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modals */}
      <SetPriceModal
        isOpen={setPriceState.open}
        onClose={() => setSetPriceState({ open: false, product: null, priceTypeId: null })}
        product={setPriceState.product}
        priceTypes={activePriceTypes}
        markupCategories={activeMarkupCategories}
        initialPriceTypeId={setPriceState.priceTypeId}
        onSuccess={handlePriceSaved}
      />

      <PriceTypeModal
        isOpen={priceTypeModalState.open}
        onClose={() => setPriceTypeModalState({ open: false, priceType: null })}
        priceType={priceTypeModalState.priceType}
        onSuccess={handlePriceTypeSaved}
      />

      <MarkupCategoryModal
        isOpen={markupModalState.open}
        onClose={() => setMarkupModalState({ open: false, markupCategory: null })}
        markupCategory={markupModalState.markupCategory}
        onSuccess={handleMarkupCategorySaved}
      />
    </div>
  );
}
