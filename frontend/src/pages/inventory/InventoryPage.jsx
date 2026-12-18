import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDownUp,
  Barcode,
  Boxes,
  History,
  Package,
  Plus,
  RefreshCw,
  Search,
} from 'lucide-react';
import {
  getAllCategories,
  getAllProducts,
  getAllUnits,
  getAllWarehouses,
  getMovements,
  getProducts,
  getSerialNumbers,
  getStocks,
} from '../../api/inventory';
import { useToast } from '../../context/ToastContext';
import Pagination from '../../components/Pagination';
import MovementModal from './components/MovementModal';
import ProductModal from './components/ProductModal';
import {
  formatDateTime,
  formatMoney,
  formatNumber,
  parseApiError,
} from '../../utils/format';

const TABS = [
  { id: 'stocks', label: 'Qoldiqlar', icon: Boxes },
  { id: 'products', label: 'Mahsulotlar', icon: Package },
  { id: 'movements', label: 'Harakatlar tarixi', icon: History },
  { id: 'serials', label: 'IMEI / Seriyalar', icon: Barcode },
];

const REASON_LABELS = {
  PURCHASE: 'Xarid',
  SALE: 'Sotish',
  RETURN: 'Qaytarish',
  ADJUSTMENT: 'Tuzatish',
  TRANSFER: "Ko'chirish",
};

const SERIAL_STATUS_META = {
  IN_STOCK: { label: 'Omborda', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  RESERVED: { label: 'Band qilingan', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  SOLD: { label: 'Sotilgan', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
  LOST: { label: "Yo'qolgan", cls: 'bg-red-50 text-red-700 border-red-200' },
  DEFECT: { label: 'Nuqsonli', cls: 'bg-orange-50 text-orange-700 border-orange-200' },
};

export default function InventoryPage() {
  const toast = useToast();
  const [activeTab, setActiveTab] = useState('stocks');

  // Shared reference lists
  const [warehouses, setWarehouses] = useState([]);
  const [categories, setCategories] = useState([]);
  const [units, setUnits] = useState([]);
  const [allProducts, setAllProducts] = useState([]);

  // Lookup maps (fallback in case API returns raw IDs)
  const warehouseMap = useMemo(
    () => Object.fromEntries(warehouses.map((w) => [w.id, w])),
    [warehouses]
  );
  const categoryMap = useMemo(
    () => Object.fromEntries(categories.map((c) => [c.id, c])),
    [categories]
  );
  const unitMap = useMemo(
    () => Object.fromEntries(units.map((u) => [u.id, u])),
    [units]
  );
  const productMap = useMemo(
    () => Object.fromEntries(allProducts.map((p) => [p.id, p])),
    [allProducts]
  );

  // Modals
  const [movementModalOpen, setMovementModalOpen] = useState(false);
  const [productModalOpen, setProductModalOpen] = useState(false);

  // Tab 1: Stocks state
  const [stocksData, setStocksData] = useState({ count: 0, results: [] });
  const [stocksLoading, setStocksLoading] = useState(false);
  const [stockFilters, setStockFilters] = useState({
    warehouse: '',
    category: '',
    search: '',
    page: 1,
  });

  // Tab 2: Products state
  const [productsData, setProductsData] = useState({ count: 0, results: [] });
  const [productsLoading, setProductsLoading] = useState(false);
  const [productFilters, setProductFilters] = useState({
    category: '',
    search: '',
    page: 1,
  });

  // Tab 3: Movements state
  const [movementsData, setMovementsData] = useState({ count: 0, results: [] });
  const [movementsLoading, setMovementsLoading] = useState(false);
  const [movementFilters, setMovementFilters] = useState({
    search: '',
    page: 1,
  });

  // Tab 4: SerialNumbers state
  const [serialsData, setSerialsData] = useState({ count: 0, results: [] });
  const [serialsLoading, setSerialsLoading] = useState(false);
  const [serialFilters, setSerialFilters] = useState({
    search: '',
    status: '',
    page: 1,
  });

  const loadReferences = useCallback(async () => {
    try {
      const [whs, cats, uns, prods] = await Promise.all([
        getAllWarehouses(),
        getAllCategories(),
        getAllUnits(),
        getAllProducts(),
      ]);
      setWarehouses(whs);
      setCategories(cats);
      setUnits(uns);
      setAllProducts(prods);
    } catch (err) {
      toast.error(parseApiError(err, "Ma'lumotnomalarni yuklashda xatolik"));
    }
  }, [toast]);

  useEffect(() => {
    loadReferences();
  }, [loadReferences]);

  // Fetch Stocks
  const fetchStocks = useCallback(async () => {
    setStocksLoading(true);
    try {
      const params = { page: stockFilters.page };
      if (stockFilters.warehouse) params.warehouse = stockFilters.warehouse;
      if (stockFilters.category) params.category = stockFilters.category;
      if (stockFilters.search.trim()) params.search = stockFilters.search.trim();
      const data = await getStocks(params);
      setStocksData(data);
    } catch (err) {
      toast.error(parseApiError(err, 'Qoldiqlarni yuklashda xatolik'));
    } finally {
      setStocksLoading(false);
    }
  }, [stockFilters, toast]);

  // Fetch Products
  const fetchProducts = useCallback(async () => {
    setProductsLoading(true);
    try {
      const params = { page: productFilters.page };
      if (productFilters.category) params.category = productFilters.category;
      if (productFilters.search.trim()) params.search = productFilters.search.trim();
      const data = await getProducts(params);
      setProductsData(data);
    } catch (err) {
      toast.error(parseApiError(err, 'Mahsulotlarni yuklashda xatolik'));
    } finally {
      setProductsLoading(false);
    }
  }, [productFilters, toast]);

  // Fetch Movements
  const fetchMovements = useCallback(async () => {
    setMovementsLoading(true);
    try {
      const params = { page: movementFilters.page };
      if (movementFilters.search.trim()) params.search = movementFilters.search.trim();
      const data = await getMovements(params);
      setMovementsData(data);
    } catch (err) {
      toast.error(parseApiError(err, 'Harakatlar tarixini yuklashda xatolik'));
    } finally {
      setMovementsLoading(false);
    }
  }, [movementFilters, toast]);

  // Fetch Serials
  const fetchSerials = useCallback(async () => {
    setSerialsLoading(true);
    try {
      const params = { page: serialFilters.page };
      if (serialFilters.status) params.status = serialFilters.status;
      if (serialFilters.search.trim()) params.search = serialFilters.search.trim();
      const data = await getSerialNumbers(params);
      setSerialsData(data);
    } catch (err) {
      toast.error(parseApiError(err, 'IMEI ro‘yxatini yuklashda xatolik'));
    } finally {
      setSerialsLoading(false);
    }
  }, [serialFilters, toast]);

  useEffect(() => {
    if (activeTab === 'stocks') fetchStocks();
  }, [activeTab, fetchStocks]);

  useEffect(() => {
    if (activeTab === 'products') fetchProducts();
  }, [activeTab, fetchProducts]);

  useEffect(() => {
    if (activeTab === 'movements') fetchMovements();
  }, [activeTab, fetchMovements]);

  useEffect(() => {
    if (activeTab === 'serials') fetchSerials();
  }, [activeTab, fetchSerials]);

  const handleMovementSuccess = () => {
    fetchStocks();
    if (activeTab === 'movements') fetchMovements();
    if (activeTab === 'serials') fetchSerials();
  };

  const handleProductSuccess = () => {
    loadReferences();
    fetchProducts();
  };

  const currentRefresh = () => {
    if (activeTab === 'stocks') fetchStocks();
    else if (activeTab === 'products') fetchProducts();
    else if (activeTab === 'movements') fetchMovements();
    else if (activeTab === 'serials') fetchSerials();
  };

  const pageTotalValue = useMemo(() => {
    return stocksData.results.reduce((sum, row) => {
      const q = Number(row.quantity) || 0;
      const c = Number(row.avg_cost) || 0;
      return sum + q * c;
    }, 0);
  }, [stocksData.results]);

  return (
    <div className="space-y-4">
      {/* Tabs & Primary Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-200/70 p-1">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={currentRefresh}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Yangilash</span>
          </button>

          {activeTab === 'products' ? (
            <button
              type="button"
              onClick={() => setProductModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Yangi mahsulot</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setMovementModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
            >
              <ArrowDownUp className="h-3.5 w-3.5" />
              <span>Kirim / Chiqim qilish</span>
            </button>
          )}
        </div>
      </div>

      {/* TAB 1: QOLDIQLAR (STOCKS) */}
      {activeTab === 'stocks' && (
        <div className="space-y-3">
          {/* Filters */}
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white p-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={stockFilters.search}
                onChange={(e) =>
                  setStockFilters((prev) => ({ ...prev, search: e.target.value, page: 1 }))
                }
                placeholder="Mahsulot nomi yoki SKU bo'yicha qidirish..."
                className="w-full rounded-md border border-slate-300 bg-white py-1.5 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <select
              value={stockFilters.warehouse}
              onChange={(e) =>
                setStockFilters((prev) => ({ ...prev, warehouse: e.target.value, page: 1 }))
              }
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 focus:border-blue-600 focus:outline-none"
            >
              <option value="">Barcha omborlar</option>
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>

            <select
              value={stockFilters.category}
              onChange={(e) =>
                setStockFilters((prev) => ({ ...prev, category: e.target.value, page: 1 }))
              }
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 focus:border-blue-600 focus:outline-none"
            >
              <option value="">Barcha kategoriyalar</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            <div className="ml-auto text-xs text-slate-500">
              Sahifa jami:{' '}
              <span className="font-semibold text-slate-900">
                {formatMoney(pageTotalValue)}
              </span>
            </div>
          </div>

          {/* Table */}
          <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Mahsulot</th>
                    <th className="px-4 py-3">Ombor</th>
                    <th className="px-4 py-3 text-right">Qoldiq</th>
                    <th className="px-4 py-3">O&apos;lchov birligi</th>
                    <th className="px-4 py-3 text-right">O&apos;rtacha tan narx</th>
                    <th className="px-4 py-3 text-right">Jami summa</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  {stocksLoading ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                        Yuklanmoqda...
                      </td>
                    </tr>
                  ) : stocksData.results.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                        Qoldiqlar topilmadi
                      </td>
                    </tr>
                  ) : (
                    stocksData.results.map((row) => {
                      const prod = productMap[row.product];
                      const wh = warehouseMap[row.warehouse];
                      const unitObj = prod ? unitMap[prod.base_unit] : null;
                      const prodName = row.product_name || prod?.name || `#${row.product}`;
                      const prodSku = row.product_sku ?? prod?.sku;
                      const isSer = row.is_serialized ?? prod?.is_serialized;
                      const whName = row.warehouse_name || wh?.name || `#${row.warehouse}`;
                      const unitShort = row.unit_short_name || unitObj?.short_name || '—';
                      const qty = Number(row.quantity) || 0;
                      const avgCost = Number(row.avg_cost) || 0;
                      const total = qty * avgCost;

                      return (
                        <tr key={row.id} className="hover:bg-slate-50">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <span className="font-medium text-slate-900">{prodName}</span>
                              {isSer && (
                                <span className="rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">
                                  IMEI
                                </span>
                              )}
                            </div>
                            {prodSku && (
                              <div className="text-xs text-slate-400 font-mono">{prodSku}</div>
                            )}
                          </td>
                          <td className="px-4 py-3 text-slate-700">{whName}</td>
                          <td className="px-4 py-3 text-right font-semibold tabular-nums text-slate-900">
                            {formatNumber(row.quantity)}
                          </td>
                          <td className="px-4 py-3 text-slate-600">{unitShort}</td>
                          <td className="px-4 py-3 text-right tabular-nums text-slate-700">
                            {formatMoney(row.avg_cost)}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold tabular-nums text-slate-900">
                            {formatMoney(total)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            <Pagination
              page={stockFilters.page}
              count={stocksData.count}
              onPageChange={(page) => setStockFilters((prev) => ({ ...prev, page }))}
            />
          </div>
        </div>
      )}

      {/* TAB 2: MAHSULOTLAR (PRODUCTS) */}
      {activeTab === 'products' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white p-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={productFilters.search}
                onChange={(e) =>
                  setProductFilters((prev) => ({ ...prev, search: e.target.value, page: 1 }))
                }
                placeholder="Mahsulot nomi yoki SKU qidirish..."
                className="w-full rounded-md border border-slate-300 bg-white py-1.5 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <select
              value={productFilters.category}
              onChange={(e) =>
                setProductFilters((prev) => ({ ...prev, category: e.target.value, page: 1 }))
              }
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 focus:border-blue-600 focus:outline-none"
            >
              <option value="">Barcha kategoriyalar</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Nomi</th>
                    <th className="px-4 py-3">SKU</th>
                    <th className="px-4 py-3">Kategoriya</th>
                    <th className="px-4 py-3">Asosiy birlik</th>
                    <th className="px-4 py-3 text-right">Min. qoldiq</th>
                    <th className="px-4 py-3">Hisob turi</th>
                    <th className="px-4 py-3">Holati</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  {productsLoading ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                        Yuklanmoqda...
                      </td>
                    </tr>
                  ) : productsData.results.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                        Mahsulotlar topilmadi
                      </td>
                    </tr>
                  ) : (
                    productsData.results.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-medium text-slate-900">{p.name}</td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-600">
                          {p.sku || '—'}
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          {p.category_name || categoryMap[p.category]?.name || `#${p.category}`}
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          {p.base_unit_short_name ||
                            unitMap[p.base_unit]?.short_name ||
                            `#${p.base_unit}`}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-slate-700">
                          {formatNumber(p.min_stock)}
                        </td>
                        <td className="px-4 py-3">
                          {p.is_serialized ? (
                            <span className="inline-flex rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700">
                              Seriyali (IMEI)
                            </span>
                          ) : (
                            <span className="inline-flex rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-600">
                              Oddiy
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {p.is_active ? (
                            <span className="inline-flex rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
                              Faol
                            </span>
                          ) : (
                            <span className="inline-flex rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">
                              Nofaol
                            </span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <Pagination
              page={productFilters.page}
              count={productsData.count}
              onPageChange={(page) => setProductFilters((prev) => ({ ...prev, page }))}
            />
          </div>
        </div>
      )}

      {/* TAB 3: HARAKATLAR TARIXI (STOCK MOVEMENTS) */}
      {activeTab === 'movements' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white p-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={movementFilters.search}
                onChange={(e) =>
                  setMovementFilters((prev) => ({ ...prev, search: e.target.value, page: 1 }))
                }
                placeholder="Mahsulot, IMEI yoki izoh bo'yicha qidirish..."
                className="w-full rounded-md border border-slate-300 bg-white py-1.5 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Sana / vaqt</th>
                    <th className="px-4 py-3">Ombor</th>
                    <th className="px-4 py-3">Mahsulot</th>
                    <th className="px-4 py-3">Turi</th>
                    <th className="px-4 py-3">Sababi</th>
                    <th className="px-4 py-3 text-right">Miqdor</th>
                    <th className="px-4 py-3 text-right">Tan narx</th>
                    <th className="px-4 py-3">IMEI</th>
                    <th className="px-4 py-3">Xodim</th>
                    <th className="px-4 py-3">Izoh</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  {movementsLoading ? (
                    <tr>
                      <td colSpan={10} className="px-4 py-8 text-center text-slate-400">
                        Yuklanmoqda...
                      </td>
                    </tr>
                  ) : movementsData.results.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="px-4 py-8 text-center text-slate-400">
                        Harakatlar tarixi topilmadi
                      </td>
                    </tr>
                  ) : (
                    movementsData.results.map((m) => {
                      const isIn = m.movement_type === 'IN';
                      const unitShort =
                        m.unit_short_name || unitMap[m.unit]?.short_name || '';
                      return (
                        <tr key={m.id} className="hover:bg-slate-50">
                          <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600 tabular-nums">
                            {formatDateTime(m.created_at)}
                          </td>
                          <td className="px-4 py-3 text-slate-700">
                            {m.warehouse_name || warehouseMap[m.warehouse]?.name || `#${m.warehouse}`}
                          </td>
                          <td className="px-4 py-3 font-medium text-slate-900">
                            {m.product_name || productMap[m.product]?.name || `#${m.product}`}
                          </td>
                          <td className="px-4 py-3">
                            {isIn ? (
                              <span className="inline-flex rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">
                                IN · Kirim
                              </span>
                            ) : (
                              <span className="inline-flex rounded border border-red-200 bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-700">
                                OUT · Chiqim
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-slate-700">
                            {REASON_LABELS[m.reason] || m.reason}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums text-slate-900">
                            {formatNumber(m.quantity)}{' '}
                            <span className="font-normal text-xs text-slate-500">{unitShort}</span>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-slate-700">
                            {formatMoney(m.unit_cost)}
                          </td>
                          <td className="px-4 py-3 font-mono text-xs text-slate-700">
                            {m.serial_number_value ? (
                              <span className="rounded bg-slate-100 px-1.5 py-0.5">
                                {m.serial_number_value}
                              </span>
                            ) : m.serial_number ? (
                              `#${m.serial_number}`
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-700">
                            {m.created_by_username || `#${m.created_by}`}
                          </td>
                          <td className="max-w-[200px] truncate px-4 py-3 text-xs text-slate-500" title={m.note}>
                            {m.note || '—'}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            <Pagination
              page={movementFilters.page}
              count={movementsData.count}
              onPageChange={(page) => setMovementFilters((prev) => ({ ...prev, page }))}
            />
          </div>
        </div>
      )}

      {/* TAB 4: IMEI / SERIYALAR (SERIAL NUMBERS) */}
      {activeTab === 'serials' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white p-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={serialFilters.search}
                onChange={(e) =>
                  setSerialFilters((prev) => ({ ...prev, search: e.target.value, page: 1 }))
                }
                placeholder="IMEI / seriya raqami yoki mahsulot bo'yicha qidirish..."
                className="w-full rounded-md border border-slate-300 bg-white py-1.5 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <select
              value={serialFilters.status}
              onChange={(e) =>
                setSerialFilters((prev) => ({ ...prev, status: e.target.value, page: 1 }))
              }
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 focus:border-blue-600 focus:outline-none"
            >
              <option value="">Barcha holatlar</option>
              <option value="IN_STOCK">Omborda (IN_STOCK)</option>
              <option value="RESERVED">Band qilingan (RESERVED)</option>
              <option value="SOLD">Sotilgan (SOLD)</option>
              <option value="LOST">Yo&apos;qolgan (LOST)</option>
              <option value="DEFECT">Nuqsonli (DEFECT)</option>
            </select>
          </div>

          <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3">IMEI / Seriya</th>
                    <th className="px-4 py-3">Mahsulot</th>
                    <th className="px-4 py-3">Ombor</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Kirim narxi</th>
                    <th className="px-4 py-3">Yangilangan vaqt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  {serialsLoading ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                        Yuklanmoqda...
                      </td>
                    </tr>
                  ) : serialsData.results.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                        IMEI / seriya raqamlari topilmadi
                      </td>
                    </tr>
                  ) : (
                    serialsData.results.map((sn) => {
                      const statusMeta = SERIAL_STATUS_META[sn.status] || {
                        label: sn.status,
                        cls: 'bg-slate-100 text-slate-700 border-slate-200',
                      };
                      return (
                        <tr key={sn.id} className="hover:bg-slate-50">
                          <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900">
                            {sn.serial_number}
                          </td>
                          <td className="px-4 py-3 font-medium text-slate-900">
                            {sn.product_name || productMap[sn.product]?.name || `#${sn.product}`}
                          </td>
                          <td className="px-4 py-3 text-slate-700">
                            {sn.warehouse
                              ? sn.warehouse_name || warehouseMap[sn.warehouse]?.name || `#${sn.warehouse}`
                              : '—'}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex rounded border px-2 py-0.5 text-xs font-medium ${statusMeta.cls}`}
                            >
                              {statusMeta.label}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-slate-700">
                            {formatMoney(sn.cost_price)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600 tabular-nums">
                            {formatDateTime(sn.updated_at)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            <Pagination
              page={serialFilters.page}
              count={serialsData.count}
              onPageChange={(page) => setSerialFilters((prev) => ({ ...prev, page }))}
            />
          </div>
        </div>
      )}

      {/* Modals */}
      <MovementModal
        isOpen={movementModalOpen}
        onClose={() => setMovementModalOpen(false)}
        warehouses={warehouses}
        products={allProducts}
        units={units}
        onSuccess={handleMovementSuccess}
      />

      <ProductModal
        isOpen={productModalOpen}
        onClose={() => setProductModalOpen(false)}
        categories={categories}
        units={units}
        onSuccess={handleProductSuccess}
      />
    </div>
  );
}
