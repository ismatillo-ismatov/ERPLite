import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  Hash,
  Info,
  Plus,
  Printer,
  Search,
  ShoppingCart,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { getCustomers } from '../../../api/customers';
import FormattedNumberInput from '../../../components/FormattedNumberInput';
import Modal from '../../../components/Modal';
import PrintPreviewModal from '../../../components/print/PrintPreviewModal';
import { buildCashReceiptHtml } from '../../../components/print/CashReceiptTemplate';
import { createCashSale, getPosProducts } from '../../../api/sales';
import { useAuth } from '../../../context/AuthContext';
import { useCompany } from '../../../context/CompanyContext';
import { useToast } from '../../../context/ToastContext';
import { formatMoney, formatNumber, parseApiError } from '../../../utils/format';
import CustomerFormModal from '../../customers/components/CustomerFormModal';
import BelowCostConfirmModal from './BelowCostConfirmModal';
import SerialPickerModal from './SerialPickerModal';
import {
  fromTiyinToDecimalString,
  fromTiyinToInputString,
  PAYMENT_METHODS,
  toTiyin,
} from './salesConstants';

function createPaymentRow(method = 'CASH', amount = '') {
  return {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    method,
    amount,
    reference: '',
  };
}

export default function PosTab({ warehouses, onSaleCreated }) {
  const toast = useToast();
  const { hasPermission } = useAuth();
  const { company, refreshCompany } = useCompany();
  const canApproveDiscount = hasPermission('sales.approve_discount');
  const canManageCustomers = hasPermission('customers.manage');

  // Warehouse & products
  const [warehouseId, setWarehouseId] = useState('');
  const [products, setProducts] = useState([]);
  const [productsLoading, setProductsLoading] = useState(false);
  const [productSearch, setProductSearch] = useState('');

  // Customer picker (optional, default: null = "Chakana mijoz")
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [customerQuery, setCustomerQuery] = useState('');
  const [customerResults, setCustomerResults] = useState([]);
  const [customerDropdownOpen, setCustomerDropdownOpen] = useState(false);
  const [customerSearching, setCustomerSearching] = useState(false);
  const [newCustomerModalOpen, setNewCustomerModalOpen] = useState(false);
  const customerBoxRef = useRef(null);

  // Cart items:
  // { product_id, name, sku, is_serialized, cash_price, stock_quantity, units, unit_id, quantity, serials: [{id, serial_number}] }
  const [cart, setCart] = useState([]);

  // Serial picker modal
  const [serialModal, setSerialModal] = useState({
    open: false,
    product: null,
    initialSelected: [],
  });

  // Discount & note
  const [discountInput, setDiscountInput] = useState('');
  const [discountReason, setDiscountReason] = useState('');
  const [note, setNote] = useState('');

  // Split payments
  const [payments, setPayments] = useState(() => [createPaymentRow('CASH', '')]);
  const [isPaymentAutoSynced, setIsPaymentAutoSynced] = useState(true);

  // Submission & below-cost modal
  const [submitting, setSubmitting] = useState(false);
  const [belowCostState, setBelowCostState] = useState({
    open: false,
    info: null,
    pendingPayload: null,
  });
  const [completedSaleModal, setCompletedSaleModal] = useState(null);
  const [printSale, setPrintSale] = useState(null);

  // Auto-select first warehouse
  useEffect(() => {
    if (!warehouseId && warehouses.length > 0) {
      setWarehouseId(String(warehouses[0].id));
    }
  }, [warehouses, warehouseId]);

  const loadProducts = useCallback(async (whId) => {
    if (!whId) {
      setProducts([]);
      return;
    }
    setProductsLoading(true);
    try {
      const list = await getPosProducts({ warehouse: whId });
      setProducts(list);
    } catch (err) {
      toast.error(parseApiError(err, 'Mahsulotlarni yuklashda xatolik'));
    } finally {
      setProductsLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadProducts(warehouseId);
  }, [warehouseId, loadProducts]);

  // Customer search debounce
  useEffect(() => {
    if (!customerDropdownOpen) return;
    let active = true;
    const timer = setTimeout(async () => {
      setCustomerSearching(true);
      try {
        const res = await getCustomers({
          search: customerQuery.trim() || undefined,
          is_active: true,
        });
        if (active) setCustomerResults(res.results || []);
      } catch {
        if (active) setCustomerResults([]);
      } finally {
        if (active) setCustomerSearching(false);
      }
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [customerQuery, customerDropdownOpen]);

  // Close customer dropdown on outside click
  useEffect(() => {
    const handleClick = (e) => {
      if (customerBoxRef.current && !customerBoxRef.current.contains(e.target)) {
        setCustomerDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  const handleWarehouseChange = (nextWhId) => {
    if (nextWhId === warehouseId) return;
    setWarehouseId(nextWhId);
    setCart([]);
    setDiscountInput('');
    setDiscountReason('');
    setPayments([createPaymentRow('CASH', '')]);
    setIsPaymentAutoSynced(true);
  };

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.sku && p.sku.toLowerCase().includes(q)) ||
        (p.category_name && p.category_name.toLowerCase().includes(q))
    );
  }, [products, productSearch]);

  const addProductToCart = (prod) => {
    const stockNum = Number(prod.stock_quantity || 0);
    if (stockNum <= 0) {
      toast.error(`"${prod.name}" ushbu omborda qolmagan`);
      return;
    }

    if (prod.is_serialized) {
      const existing = cart.find((item) => item.product_id === prod.product_id);
      setSerialModal({
        open: true,
        product: prod,
        initialSelected: existing?.serials || [],
      });
      return;
    }

    setCart((prev) => {
      const idx = prev.findIndex((item) => item.product_id === prod.product_id);
      if (idx >= 0) {
        const next = [...prev];
        const cur = next[idx];
        const nextQty = Number(cur.quantity || 0) + 1;
        if (nextQty > stockNum) {
          toast.error(`Omborda faqat ${formatNumber(stockNum)} ${prod.base_unit_short_name} mavjud`);
          return prev;
        }
        next[idx] = { ...cur, quantity: String(nextQty) };
        return next;
      }
      return [
        ...prev,
        {
          product_id: prod.product_id,
          name: prod.name,
          sku: prod.sku,
          is_serialized: false,
          cash_price: prod.cash_price,
          stock_quantity: prod.stock_quantity,
          units: prod.units || [],
          unit_id: prod.base_unit_id,
          quantity: '1',
          serials: [],
        },
      ];
    });
  };

  const handleSerialsConfirmed = (prod, selectedSerials) => {
    setCart((prev) => {
      const idx = prev.findIndex((item) => item.product_id === prod.product_id);
      if (selectedSerials.length === 0) {
        return idx >= 0 ? prev.filter((item) => item.product_id !== prod.product_id) : prev;
      }
      const nextItem = {
        product_id: prod.product_id,
        name: prod.name,
        sku: prod.sku,
        is_serialized: true,
        cash_price: prod.cash_price,
        stock_quantity: prod.stock_quantity,
        units: prod.units || [],
        unit_id: prod.base_unit_id,
        quantity: String(selectedSerials.length),
        serials: selectedSerials,
      };
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = nextItem;
        return next;
      }
      return [...prev, nextItem];
    });
  };

  const updateCartItem = (productId, patch) => {
    setCart((prev) =>
      prev.map((item) => (item.product_id === productId ? { ...item, ...patch } : item))
    );
  };

  const removeCartItem = (productId) => {
    setCart((prev) => prev.filter((item) => item.product_id !== productId));
  };

  // Calculations in integer tiyin
  const cartSummary = useMemo(() => {
    let subtotalTiyin = 0;
    const itemTotals = {};

    for (const item of cart) {
      const unitObj = item.units?.find((u) => Number(u.id) === Number(item.unit_id));
      const factor = unitObj ? Number(unitObj.conversion_factor || 1) : 1;
      const basePriceTiyin = toTiyin(item.cash_price);
      const unitPriceTiyin = Math.round(basePriceTiyin * factor);
      const qty = item.is_serialized ? item.serials.length : Number(item.quantity || 0);
      const lineTiyin = qty > 0 ? Math.round(qty * unitPriceTiyin) : 0;
      itemTotals[item.product_id] = { unitPriceTiyin, lineTiyin };
      subtotalTiyin += lineTiyin;
    }

    const discountTiyin = Math.max(0, toTiyin(discountInput));
    const totalTiyin = Math.max(0, subtotalTiyin - discountTiyin);
    const paidTiyin = payments.reduce((acc, p) => acc + Math.max(0, toTiyin(p.amount)), 0);
    const remainingTiyin = totalTiyin - paidTiyin;

    return {
      itemTotals,
      subtotalTiyin,
      discountTiyin,
      totalTiyin,
      paidTiyin,
      remainingTiyin,
    };
  }, [cart, discountInput, payments]);

  // Auto-sync single payment row with total amount when not manually overridden
  useEffect(() => {
    if (!isPaymentAutoSynced) return;
    const nextAmount =
      cartSummary.totalTiyin > 0
        ? fromTiyinToInputString(cartSummary.totalTiyin)
        : '';
    setPayments((prev) => {
      if (prev.length !== 1) return prev;
      if (prev[0].amount === nextAmount) return prev;
      return [{ ...prev[0], amount: nextAmount }];
    });
  }, [isPaymentAutoSynced, cartSummary.totalTiyin]);

  const handleAddPaymentRow = () => {
    const used = new Set(payments.map((p) => p.method));
    const lastMethod = payments[payments.length - 1]?.method;
    const nextMethod =
      PAYMENT_METHODS.find((m) => !used.has(m.value))?.value ||
      PAYMENT_METHODS.find((m) => m.value !== lastMethod)?.value ||
      'CASH';
    const prefill =
      cartSummary.remainingTiyin > 0
        ? fromTiyinToInputString(cartSummary.remainingTiyin)
        : '';
    setIsPaymentAutoSynced(false);
    setPayments((prev) => [...prev, createPaymentRow(nextMethod, prefill)]);
  };

  const handleFillRemaining = () => {
    if (cartSummary.totalTiyin <= 0) return;

    let nextPayments;
    if (payments.length === 0) {
      nextPayments = [
        createPaymentRow('CASH', fromTiyinToInputString(cartSummary.totalTiyin)),
      ];
    } else {
      // If there's an empty/zero row, fill that one; otherwise adjust the last row by remaining
      const emptyIdx = payments.findIndex((p) => toTiyin(p.amount) === 0);
      const targetIdx = emptyIdx >= 0 ? emptyIdx : payments.length - 1;
      const othersSum = payments.reduce(
        (acc, p, idx) =>
          idx === targetIdx ? acc : acc + Math.max(0, toTiyin(p.amount)),
        0
      );
      const needed = Math.max(0, cartSummary.totalTiyin - othersSum);
      nextPayments = payments.map((p, idx) =>
        idx === targetIdx
          ? { ...p, amount: fromTiyinToInputString(needed) }
          : p
      );
    }

    setPayments(nextPayments);
    if (
      nextPayments.length === 1 &&
      toTiyin(nextPayments[0].amount) === cartSummary.totalTiyin
    ) {
      setIsPaymentAutoSynced(true);
    }
  };

  const updatePaymentRow = (key, patch) => {
    if ('amount' in patch) {
      setIsPaymentAutoSynced(false);
    }
    setPayments((prev) => prev.map((p) => (p.key === key ? { ...p, ...patch } : p)));
  };

  const removePaymentRow = (key) => {
    if (payments.length <= 1) return;
    const next = payments.filter((p) => p.key !== key);
    if (next.length === 1) {
      const remainingAmountTiyin = toTiyin(next[0].amount);
      if (remainingAmountTiyin === 0) {
        const nextAmount =
          cartSummary.totalTiyin > 0
            ? fromTiyinToInputString(cartSummary.totalTiyin)
            : '';
        setPayments([{ ...next[0], amount: nextAmount }]);
        setIsPaymentAutoSynced(true);
        return;
      }
      if (
        cartSummary.totalTiyin > 0 &&
        remainingAmountTiyin === cartSummary.totalTiyin
      ) {
        setPayments(next);
        setIsPaymentAutoSynced(true);
        return;
      }
    }
    setPayments(next);
  };

  const handleClearCart = () => {
    setCart([]);
    setPayments([createPaymentRow('CASH', '')]);
    setIsPaymentAutoSynced(true);
  };

  const resetForm = () => {
    setCart([]);
    setSelectedCustomer(null);
    setCustomerQuery('');
    setDiscountInput('');
    setDiscountReason('');
    setNote('');
    setPayments([createPaymentRow('CASH', '')]);
    setIsPaymentAutoSynced(true);
  };

  const submitSalePayload = async (payload) => {
    setSubmitting(true);
    try {
      const created = await createCashSale(payload);
      setBelowCostState({ open: false, info: null, pendingPayload: null });
      if (created.status === 'PENDING_DISCOUNT') {
        toast.success(
          `Savdo ${created.sale_number} chegirma tasdig'iga yuborildi (Admin tasdiqlagach yakunlanadi)`
        );
      } else {
        toast.success(`Savdo ${created.sale_number} muvaffaqiyatli yakunlandi!`);
        if (created.status === 'COMPLETED') {
          setCompletedSaleModal(created);
        }
      }
      resetForm();
      loadProducts(warehouseId);
      onSaleCreated?.(created);
    } catch (err) {
      const respData = err?.response?.data;
      if (
        err?.response?.status === 400 &&
        respData &&
        respData.code === 'BELOW_COST_CONFIRMATION_REQUIRED'
      ) {
        setBelowCostState({
          open: true,
          info: respData,
          pendingPayload: payload,
        });
      } else {
        toast.error(parseApiError(err, 'Savdoni rasmiylashtirishda xatolik'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!warehouseId) {
      toast.error('Ombor tanlang');
      return;
    }
    if (cart.length === 0) {
      toast.error('Savatga kamida 1 ta mahsulot qo‘shing');
      return;
    }
    if (cartSummary.discountTiyin > cartSummary.subtotalTiyin) {
      toast.error("Chegirma jami summadan katta bo'lishi mumkin emas");
      return;
    }
    if (cartSummary.discountTiyin > 0 && !discountReason.trim()) {
      toast.error('Chegirma kiritilganda sababini yozish majburiy');
      return;
    }

    const activePayments = payments
      .filter((p) => toTiyin(p.amount) > 0)
      .map((p) => ({
        method: p.method,
        amount: fromTiyinToDecimalString(toTiyin(p.amount)),
        reference: (p.reference || '').trim(),
      }));

    if (cartSummary.totalTiyin > 0 && activePayments.length === 0) {
      toast.error("Kamida 1 ta to'lov usuli va summasini kiriting");
      return;
    }
    if (cartSummary.remainingTiyin !== 0) {
      toast.error(
        `To'lovlar yig'indisi jami summaga teng bo'lishi kerak (Qoldiq: ${formatMoney(
          cartSummary.remainingTiyin / 100
        )})`
      );
      return;
    }

    const itemsPayload = [];
    for (const item of cart) {
      if (item.is_serialized) {
        if (item.serials.length === 0) {
          toast.error(`"${item.name}" uchun IMEI tanlang`);
          return;
        }
        itemsPayload.push({
          product: item.product_id,
          unit: item.unit_id,
          quantity: String(item.serials.length),
          serial_ids: item.serials.map((s) => s.id),
        });
      } else {
        const qtyNum = Number(item.quantity || 0);
        if (qtyNum <= 0) {
          toast.error(`"${item.name}" miqdori 0 dan katta bo'lishi kerak`);
          return;
        }
        itemsPayload.push({
          product: item.product_id,
          unit: item.unit_id,
          quantity: String(item.quantity).trim(),
          serial_ids: [],
        });
      }
    }

    const payload = {
      warehouse: Number(warehouseId),
      customer: selectedCustomer ? selectedCustomer.id : null,
      items: itemsPayload,
      payments: activePayments,
      discount_amount: fromTiyinToDecimalString(cartSummary.discountTiyin),
      discount_reason: discountReason.trim(),
      note: note.trim(),
      allow_below_cost: false,
    };

    await submitSalePayload(payload);
  };

  return (
    <form onSubmit={handleSubmit} className="grid grid-cols-1 xl:grid-cols-12 gap-4">
      {/* Left column: Warehouse, Customer, Product Catalog, Cart */}
      <div className="xl:col-span-7 space-y-4">
        {/* Warehouse & Customer Card */}
        <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3.5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {/* Warehouse */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Ombor <span className="text-red-500">*</span>
              </label>
              <select
                value={warehouseId}
                onChange={(e) => handleWarehouseChange(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              >
                {warehouses.length === 0 ? (
                  <option value="">Ruxsat etilgan ombor yo&apos;q</option>
                ) : (
                  warehouses.map((wh) => (
                    <option key={wh.id} value={wh.id}>
                      {wh.branch_name} — {wh.name}
                    </option>
                  ))
                )}
              </select>
            </div>

            {/* Customer */}
            <div ref={customerBoxRef} className="relative">
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold text-slate-700">
                  Mijoz (ixtiyoriy)
                </label>
                {canManageCustomers && (
                  <button
                    type="button"
                    onClick={() => setNewCustomerModalOpen(true)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:text-blue-700"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    <span>+ Yangi mijoz</span>
                  </button>
                )}
              </div>

              {selectedCustomer ? (
                <div className="flex items-center justify-between rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-sm">
                  <div className="min-w-0">
                    <div className="font-medium text-slate-900 truncate">
                      {selectedCustomer.full_name}
                    </div>
                    <div className="font-mono text-[11px] text-slate-600">
                      {selectedCustomer.phone}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCustomer(null);
                      setCustomerQuery('');
                    }}
                    className="rounded p-1 text-slate-400 hover:bg-blue-100 hover:text-slate-700"
                    title="Chakana mijozga qaytarish"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={customerQuery}
                    onFocus={() => setCustomerDropdownOpen(true)}
                    onChange={(e) => {
                      setCustomerQuery(e.target.value);
                      setCustomerDropdownOpen(true);
                    }}
                    placeholder="Chakana mijoz (qidirish uchun yozing)..."
                    className="w-full rounded-md border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                </div>
              )}

              {customerDropdownOpen && !selectedCustomer && (
                <div className="absolute z-30 mt-1 max-h-56 w-full overflow-y-auto rounded-md border border-slate-200 bg-white shadow-lg">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCustomer(null);
                      setCustomerDropdownOpen(false);
                    }}
                    className="flex w-full items-center justify-between border-b border-slate-100 px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <span>Chakana mijoz (mijozsiz)</span>
                    <span className="text-[10px] text-slate-400">Standart</span>
                  </button>
                  {customerSearching ? (
                    <div className="px-3 py-3 text-center text-xs text-slate-500">
                      Qidirilmoqda...
                    </div>
                  ) : customerResults.length === 0 ? (
                    <div className="px-3 py-3 text-center text-xs text-slate-500">
                      Mijoz topilmadi
                    </div>
                  ) : (
                    customerResults.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          setSelectedCustomer(c);
                          setCustomerDropdownOpen(false);
                        }}
                        className="flex w-full items-center justify-between px-3 py-2 text-left text-xs hover:bg-blue-50"
                      >
                        <div>
                          <div className="font-medium text-slate-900">{c.full_name}</div>
                          <div className="font-mono text-[11px] text-slate-500">
                            {c.phone}
                            {c.passport_series_number ? ` · ${c.passport_series_number}` : ''}
                          </div>
                        </div>
                        {c.is_blacklisted && (
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                            Qora ro&apos;yxat
                          </span>
                        )}
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Blacklisted customer amber warning */}
          {selectedCustomer?.is_blacklisted && (
            <div className="flex items-start gap-2.5 rounded-md border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
              <div>
                <span className="font-semibold">
                  Ogohlantirish: Ushbu mijoz qora ro&apos;yxatda!
                </span>
                {selectedCustomer.blacklist_reason && (
                  <span> Sabab: {selectedCustomer.blacklist_reason}.</span>
                )}{' '}
                Naqd savdoga ruxsat beriladi, lekin to&apos;liq to&apos;lovni qabul qilganingizga
                ishonch hosil qiling.
              </div>
            </div>
          )}
        </div>

        {/* Product Catalog Card */}
        <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900">
              Mahsulot qo&apos;shish (Faol Naqd narxli)
            </h3>
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
                placeholder="Mahsulot nomi yoki SKU..."
                className="w-full rounded-md border border-slate-300 py-1.5 pl-8 pr-3 text-xs focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
          </div>

          <div className="max-h-64 overflow-y-auto rounded-md border border-slate-200 divide-y divide-slate-100">
            {productsLoading ? (
              <div className="p-6 text-center text-xs text-slate-500">
                Mahsulotlar yuklanmoqda...
              </div>
            ) : filteredProducts.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                Faol Naqd narxiga ega mahsulot topilmadi.
              </div>
            ) : (
              filteredProducts.map((prod) => {
                const stockNum = Number(prod.stock_quantity || 0);
                const inCart = cart.find((c) => c.product_id === prod.product_id);
                return (
                  <div
                    key={prod.product_id}
                    className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-slate-50"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-medium text-xs text-slate-900 truncate">
                          {prod.name}
                        </span>
                        {prod.is_serialized && (
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                            IMEI
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-2">
                        {prod.sku && <span className="font-mono">{prod.sku}</span>}
                        <span
                          className={`font-medium ${
                            stockNum > 0 ? 'text-emerald-700' : 'text-red-600'
                          }`}
                        >
                          Qoldiq: {formatNumber(prod.stock_quantity)} {prod.base_unit_short_name}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <span className="text-xs font-semibold text-slate-900">
                        {formatMoney(prod.cash_price)}
                      </span>
                      <button
                        type="button"
                        disabled={stockNum <= 0}
                        onClick={() => addProductToCart(prod)}
                        className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium transition ${
                          stockNum <= 0
                            ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                            : inCart
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100'
                              : 'bg-blue-600 text-white hover:bg-blue-700'
                        }`}
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>
                          {prod.is_serialized
                            ? inCart
                              ? `IMEI (${inCart.serials.length})`
                              : 'IMEI tanlash'
                            : inCart
                              ? `Savatda (${inCart.quantity})`
                              : "Qo'shish"}
                        </span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Cart Items Card */}
        <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 inline-flex items-center gap-1.5">
              <ShoppingCart className="h-4 w-4 text-blue-600" />
              <span>Savat ({cart.length})</span>
            </h3>
            {cart.length > 0 && (
              <button
                type="button"
                onClick={handleClearCart}
                className="text-xs text-red-600 hover:text-red-700"
              >
                Tozalash
              </button>
            )}
          </div>

          {cart.length === 0 ? (
            <div className="rounded-md border border-dashed border-slate-200 py-8 text-center text-xs text-slate-400">
              Savat bo&apos;sh. Yuqoridagi ro&apos;yxatdan mahsulot qo&apos;shing.
            </div>
          ) : (
            <div className="space-y-2.5">
              {cart.map((item) => {
                const totals = cartSummary.itemTotals[item.product_id] || {
                  unitPriceTiyin: 0,
                  lineTiyin: 0,
                };
                return (
                  <div
                    key={item.product_id}
                    className="rounded-md border border-slate-200 bg-slate-50/70 p-3 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900">
                          {item.name}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Narx: {formatMoney(totals.unitPriceTiyin / 100)} · Omborda:{' '}
                          {formatNumber(item.stock_quantity)}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        {item.is_serialized ? (
                          <button
                            type="button"
                            onClick={() => {
                              const prod = products.find(
                                (p) => p.product_id === item.product_id
                              );
                              setSerialModal({
                                open: true,
                                product: prod || item,
                                initialSelected: item.serials,
                              });
                            }}
                            className="inline-flex items-center gap-1 rounded border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-100"
                          >
                            <Hash className="h-3.5 w-3.5" />
                            <span>{item.serials.length} ta IMEI</span>
                          </button>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <FormattedNumberInput
                              allowDecimal={true}
                              min={0.001}
                              value={item.quantity}
                              onChange={(val) =>
                                updateCartItem(item.product_id, {
                                  quantity: val,
                                })
                              }
                              className="w-20 rounded border border-slate-300 bg-white px-2 py-1 text-xs text-right focus:border-blue-500 focus:outline-none"
                            />
                            {item.units?.length > 1 ? (
                              <select
                                value={item.unit_id}
                                onChange={(e) =>
                                  updateCartItem(item.product_id, {
                                    unit_id: Number(e.target.value),
                                  })
                                }
                                className="rounded border border-slate-300 bg-white px-2 py-1 text-xs focus:border-blue-500 focus:outline-none"
                              >
                                {item.units.map((u) => (
                                  <option key={u.id} value={u.id}>
                                    {u.short_name}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span className="text-xs text-slate-500">
                                {item.units?.[0]?.short_name || ''}
                              </span>
                            )}
                          </div>
                        )}

                        <div className="w-28 text-right text-xs font-bold text-slate-900">
                          {formatMoney(totals.lineTiyin / 100)}
                        </div>

                        <button
                          type="button"
                          onClick={() => removeCartItem(item.product_id)}
                          className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          aria-label="O'chirish"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {item.is_serialized && item.serials.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-1">
                        {item.serials.map((s) => (
                          <span
                            key={s.id}
                            className="inline-flex items-center gap-1 rounded border border-blue-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-700"
                          >
                            {s.serial_number}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Right column: Summary, Discount, Split Payment, Submit */}
      <div className="xl:col-span-5 space-y-4">
        {/* Discount Card */}
        <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">Chegirma va Izoh</h3>

          {!canApproveDiscount && (
            <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <Info className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
              <span>
                Chegirma kiritilsa, savdo Admin tasdig&apos;idan keyin yakunlanadi va
                ombordan yechiladi.
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Chegirma summasi (so&apos;m)
              </label>
              <FormattedNumberInput
                allowDecimal={false}
                min={0}
                value={discountInput}
                onChange={setDiscountInput}
                placeholder="0"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Chegirma sababi{' '}
                {cartSummary.discountTiyin > 0 && <span className="text-red-500">*</span>}
              </label>
              <input
                type="text"
                value={discountReason}
                onChange={(e) => setDiscountReason(e.target.value)}
                placeholder="Masalan: Doimiy mijoz"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Savdo izohi (ixtiyoriy)
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Qo'shimcha izoh..."
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>
        </div>

        {/* Split Payment Card */}
        <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900 inline-flex items-center gap-1.5">
              <CreditCard className="h-4 w-4 text-blue-600" />
              <span>To&apos;lov usullari (Aralash to&apos;lov)</span>
            </h3>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleFillRemaining}
                className="rounded border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
              >
                Qolganini to&apos;ldirish
              </button>
              <button
                type="button"
                onClick={handleAddPaymentRow}
                className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Plus className="h-3 w-3" />
                <span>To&apos;lov usuli qo&apos;shish</span>
              </button>
            </div>
          </div>

          <div className="space-y-2">
            {payments.map((row) => (
              <div
                key={row.key}
                className="grid grid-cols-12 gap-2 items-center rounded-md border border-slate-200 bg-slate-50/60 p-2"
              >
                <select
                  value={row.method}
                  onChange={(e) => updatePaymentRow(row.key, { method: e.target.value })}
                  className="col-span-4 rounded border border-slate-300 bg-white px-2 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>

                <FormattedNumberInput
                  allowDecimal={false}
                  min={0}
                  value={row.amount}
                  onChange={(val) => updatePaymentRow(row.key, { amount: val })}
                  placeholder="Summa"
                  className="col-span-4 rounded border border-slate-300 bg-white px-2 py-1.5 text-xs text-right font-medium focus:border-blue-500 focus:outline-none"
                />

                <input
                  type="text"
                  value={row.reference}
                  onChange={(e) =>
                    updatePaymentRow(row.key, { reference: e.target.value })
                  }
                  placeholder="Chek / Ref"
                  className={`${
                    payments.length > 1 ? 'col-span-3' : 'col-span-4'
                  } rounded border border-slate-300 bg-white px-2 py-1.5 text-xs focus:border-blue-500 focus:outline-none`}
                />

                {payments.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removePaymentRow(row.key)}
                    className="col-span-1 flex justify-center rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                    aria-label="To'lov qatorini o'chirish"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>

          {/* Summary & Remaining indicator */}
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-slate-600">Oraliq summa:</span>
              <span className="font-medium text-slate-900">
                {formatMoney(cartSummary.subtotalTiyin / 100)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Chegirma:</span>
              <span className="font-medium text-amber-700">
                {cartSummary.discountTiyin > 0 ? '-' : ''}
                {formatMoney(cartSummary.discountTiyin / 100)}
              </span>
            </div>
            <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-bold">
              <span className="text-slate-900">Jami to&apos;lov:</span>
              <span className="text-blue-700">
                {formatMoney(cartSummary.totalTiyin / 100)}
              </span>
            </div>

            <div className="flex items-center justify-between border-t border-slate-200 pt-2">
              <span className="text-slate-600">
                Kiritilgan to&apos;lov: {formatMoney(cartSummary.paidTiyin / 100)}
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                  cartSummary.remainingTiyin === 0
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-red-100 text-red-700'
                }`}
              >
                {cartSummary.remainingTiyin === 0 && (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                )}
                Qoldiq: {formatMoney(cartSummary.remainingTiyin / 100)}
              </span>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting || cart.length === 0 || !warehouseId}
            className="w-full rounded-md bg-blue-600 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {submitting
              ? 'Rasmiylashtirilmoqda...'
              : cartSummary.discountTiyin > 0 && !canApproveDiscount
                ? "Chegirma tasdig'iga yuborish"
                : 'Savdoni yakunlash'}
          </button>
        </div>
      </div>

      {/* Modals */}
      <SerialPickerModal
        isOpen={serialModal.open}
        onClose={() => setSerialModal({ open: false, product: null, initialSelected: [] })}
        warehouseId={warehouseId}
        product={serialModal.product}
        initialSelectedSerials={serialModal.initialSelected}
        onConfirm={(selected) => handleSerialsConfirmed(serialModal.product, selected)}
      />

      <CustomerFormModal
        isOpen={newCustomerModalOpen}
        customer={null}
        onClose={() => setNewCustomerModalOpen(false)}
        onSaved={(created) => {
          setSelectedCustomer(created);
          setCustomerDropdownOpen(false);
        }}
      />

      <BelowCostConfirmModal
        isOpen={belowCostState.open}
        onClose={() =>
          setBelowCostState({ open: false, info: null, pendingPayload: null })
        }
        info={belowCostState.info}
        submitting={submitting}
        onConfirm={() => {
          if (belowCostState.pendingPayload) {
            submitSalePayload({
              ...belowCostState.pendingPayload,
              allow_below_cost: true,
            });
          }
        }}
      />

      {/* Completed sale quick print modal (only for COMPLETED sales) */}
      <Modal
        isOpen={Boolean(completedSaleModal)}
        onClose={() => setCompletedSaleModal(null)}
        title="Savdo muvaffaqiyatli yakunlandi"
        maxWidth="max-w-md"
      >
        {completedSaleModal && (
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3.5">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600 mt-0.5" />
              <div className="text-sm text-emerald-950">
                <div className="font-semibold">
                  Chek № <span className="font-mono">{completedSaleModal.sale_number}</span>
                </div>
                <div className="mt-1 text-xs text-emerald-800">
                  Mijoz: <strong>{completedSaleModal.customer_name || 'Chakana mijoz'}</strong>
                </div>
                <div className="mt-0.5 text-xs text-emerald-800">
                  Jami to&apos;lov:{' '}
                  <strong className="text-sm">
                    {formatMoney(completedSaleModal.total_amount)}
                  </strong>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setCompletedSaleModal(null)}
                className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Yopish
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = completedSaleModal;
                  setCompletedSaleModal(null);
                  if (!company) refreshCompany();
                  setPrintSale(target);
                }}
                className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <Printer className="h-4 w-4" />
                <span>Chekni chop etish</span>
              </button>
            </div>
          </div>
        )}
      </Modal>

      <PrintPreviewModal
        isOpen={Boolean(printSale)}
        onClose={() => setPrintSale(null)}
        title={printSale ? `Kassa cheki — ${printSale.sale_number}` : 'Kassa cheki'}
        defaultPageSize="80mm"
        renderBodyHtml={() => buildCashReceiptHtml(printSale, company)}
      />
    </form>
  );
}
