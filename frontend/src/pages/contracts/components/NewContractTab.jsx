import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  CreditCard,
  Edit2,
  Hash,
  Plus,
  Search,
  ShoppingCart,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { getCustomers } from '../../../api/customers';
import { createContract, getContractProducts } from '../../../api/contracts';
import FormattedNumberInput from '../../../components/FormattedNumberInput';
import { useAuth } from '../../../context/AuthContext';
import { useToast } from '../../../context/ToastContext';
import {
  calculateMarkupPrice,
  formatDate,
  formatMoney,
  formatNumber,
  parseApiError,
} from '../../../utils/format';
import CustomerFormModal from '../../customers/components/CustomerFormModal';
import ContractSerialPickerModal from './ContractSerialPickerModal';
import {
  buildSchedulePreview,
  fromTiyinToDecimalString,
  fromTiyinToInputString,
  getTodayIsoDate,
  PAYMENT_METHODS,
  toTiyin,
} from './contractConstants';

function createPaymentRow(method = 'CASH', amount = '') {
  return {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    method,
    amount,
    reference: '',
  };
}

export default function NewContractTab({
  warehouses,
  tariffs,
  onContractCreated,
}) {
  const toast = useToast();
  const { hasPermission } = useAuth();
  const canManageCustomers = hasPermission('customers.manage');

  const activeTariffs = useMemo(
    () => (tariffs || []).filter((t) => t.is_active),
    [tariffs]
  );

  // Warehouse, date & products
  const [warehouseId, setWarehouseId] = useState('');
  const [contractDate, setContractDate] = useState(() => getTodayIsoDate());
  const [products, setProducts] = useState([]);
  const [productsLoading, setProductsLoading] = useState(false);
  const [productSearch, setProductSearch] = useState('');

  // Mandatory Customer picker
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [customerQuery, setCustomerQuery] = useState('');
  const [customerResults, setCustomerResults] = useState([]);
  const [customerDropdownOpen, setCustomerDropdownOpen] = useState(false);
  const [customerSearching, setCustomerSearching] = useState(false);
  const [customerModalState, setCustomerModalState] = useState({
    open: false,
    customer: null,
  });
  const customerBoxRef = useRef(null);

  // Guarantor & Note
  const [guarantorName, setGuarantorName] = useState('');
  const [guarantorPhone, setGuarantorPhone] = useState('');
  const [note, setNote] = useState('');

  // Cart items
  const [cart, setCart] = useState([]);
  const [serialModal, setSerialModal] = useState({
    open: false,
    product: null,
    initialSelected: [],
  });

  // Tariff & Down Payment
  const [selectedTariffId, setSelectedTariffId] = useState('');
  const [downPaymentInput, setDownPaymentInput] = useState('');
  const [downPayments, setDownPayments] = useState(() => [createPaymentRow('CASH', '')]);
  const [isDownPaymentAutoSynced, setIsDownPaymentAutoSynced] = useState(true);

  const [submitting, setSubmitting] = useState(false);

  // Auto-select first warehouse
  useEffect(() => {
    if (!warehouseId && warehouses.length > 0) {
      setWarehouseId(String(warehouses[0].id));
    }
  }, [warehouses, warehouseId]);

  // Auto-select first active tariff
  useEffect(() => {
    if (
      activeTariffs.length > 0 &&
      !activeTariffs.some((t) => String(t.id) === String(selectedTariffId))
    ) {
      setSelectedTariffId(String(activeTariffs[0].id));
    }
  }, [activeTariffs, selectedTariffId]);

  const loadProducts = useCallback(
    async (whId) => {
      if (!whId) {
        setProducts([]);
        return;
      }
      setProductsLoading(true);
      try {
        const list = await getContractProducts({ warehouse: whId });
        setProducts(list);
      } catch (err) {
        toast.error(parseApiError(err, 'Mahsulotlarni yuklashda xatolik'));
      } finally {
        setProductsLoading(false);
      }
    },
    [toast]
  );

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
  };

  // Customer eligibility validation for credit
  const customerEligibilityIssues = useMemo(() => {
    if (!selectedCustomer) return [];
    const issues = [];
    if (!selectedCustomer.is_active) {
      issues.push('Mijoz faol holatda emas (arxivlangan).');
    }
    if (selectedCustomer.is_blacklisted) {
      issues.push(
        `Mijoz qora ro'yxatda${
          selectedCustomer.blacklist_reason
            ? ` (Sabab: ${selectedCustomer.blacklist_reason})`
            : ''
        }. Nasiyaga savdo qilish taqiqlangan.`
      );
    }
    if (!String(selectedCustomer.passport_series_number || '').trim()) {
      issues.push(
        "Mijozning pasport seriya va raqami kiritilmagan. Nasiya shartnomasi uchun pasport majburiy."
      );
    }
    return issues;
  }, [selectedCustomer]);

  const isCustomerBlocked = customerEligibilityIssues.length > 0;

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
          toast.error(
            `Omborda faqat ${formatNumber(stockNum)} ${prod.base_unit_short_name} mavjud`
          );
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

  const selectedTariff = useMemo(
    () => activeTariffs.find((t) => String(t.id) === String(selectedTariffId)) || null,
    [activeTariffs, selectedTariffId]
  );

  // Live Financial Calculation & Schedule Preview
  const calc = useMemo(() => {
    let baseCashTiyin = 0;
    const itemTotals = {};

    for (const item of cart) {
      const unitObj = item.units?.find((u) => Number(u.id) === Number(item.unit_id));
      const factor = unitObj ? Number(unitObj.conversion_factor || 1) : 1;
      const basePriceTiyin = toTiyin(item.cash_price);
      const unitPriceTiyin = Math.round(basePriceTiyin * factor);
      const qty = item.is_serialized ? item.serials.length : Number(item.quantity || 0);
      const lineTiyin = qty > 0 ? Math.round(qty * unitPriceTiyin) : 0;
      itemTotals[item.product_id] = { unitPriceTiyin, lineTiyin };
      baseCashTiyin += lineTiyin;
    }

    let totalTiyin = 0;
    if (baseCashTiyin > 0 && selectedTariff) {
      const baseCashDecimal = fromTiyinToDecimalString(baseCashTiyin);
      const totalRoundedSum = calculateMarkupPrice(
        baseCashDecimal,
        selectedTariff.markup_percentage
      );
      totalTiyin = totalRoundedSum !== null ? totalRoundedSum * 100 : 0;
    }

    const markupTiyin = Math.max(0, totalTiyin - baseCashTiyin);
    const downPaymentTiyin = Math.max(0, toTiyin(downPaymentInput));
    const downPaymentTooHigh = totalTiyin > 0 && downPaymentTiyin >= totalTiyin;
    const financedTiyin =
      totalTiyin > 0 && !downPaymentTooHigh ? totalTiyin - downPaymentTiyin : 0;

    const downPaymentsSumTiyin = downPayments.reduce(
      (acc, p) => acc + Math.max(0, toTiyin(p.amount)),
      0
    );
    const downPaymentRemainingTiyin = downPaymentTiyin - downPaymentsSumTiyin;

    const schedulePreview =
      financedTiyin > 0 && selectedTariff
        ? buildSchedulePreview(financedTiyin, selectedTariff.months, contractDate)
        : [];

    return {
      itemTotals,
      baseCashTiyin,
      markupTiyin,
      totalTiyin,
      downPaymentTiyin,
      downPaymentTooHigh,
      financedTiyin,
      downPaymentsSumTiyin,
      downPaymentRemainingTiyin,
      schedulePreview,
    };
  }, [cart, selectedTariff, downPaymentInput, downPayments, contractDate]);

  // Auto-sync single down payment row when down_payment changes
  useEffect(() => {
    if (!isDownPaymentAutoSynced) return;
    const nextAmount =
      calc.downPaymentTiyin > 0 ? fromTiyinToInputString(calc.downPaymentTiyin) : '';
    setDownPayments((prev) => {
      if (prev.length !== 1) return prev;
      if (prev[0].amount === nextAmount) return prev;
      return [{ ...prev[0], amount: nextAmount }];
    });
  }, [isDownPaymentAutoSynced, calc.downPaymentTiyin]);

  const handleDownPaymentChange = (val) => {
    setDownPaymentInput(val);
    if (toTiyin(val) === 0) {
      setDownPayments([createPaymentRow('CASH', '')]);
      setIsDownPaymentAutoSynced(true);
    }
  };

  const handleAddDownPaymentRow = () => {
    const used = new Set(downPayments.map((p) => p.method));
    const nextMethod =
      PAYMENT_METHODS.find((m) => !used.has(m.value))?.value || 'CARD';
    const prefill =
      calc.downPaymentRemainingTiyin > 0
        ? fromTiyinToInputString(calc.downPaymentRemainingTiyin)
        : '';
    setIsDownPaymentAutoSynced(false);
    setDownPayments((prev) => [...prev, createPaymentRow(nextMethod, prefill)]);
  };

  const handleFillDownPaymentRemaining = () => {
    if (calc.downPaymentTiyin <= 0) return;
    const emptyIdx = downPayments.findIndex((p) => toTiyin(p.amount) === 0);
    const targetIdx = emptyIdx >= 0 ? emptyIdx : downPayments.length - 1;
    const othersSum = downPayments.reduce(
      (acc, p, idx) =>
        idx === targetIdx ? acc : acc + Math.max(0, toTiyin(p.amount)),
      0
    );
    const needed = Math.max(0, calc.downPaymentTiyin - othersSum);
    const next = downPayments.map((p, idx) =>
      idx === targetIdx ? { ...p, amount: fromTiyinToInputString(needed) } : p
    );
    setDownPayments(next);
    if (next.length === 1 && toTiyin(next[0].amount) === calc.downPaymentTiyin) {
      setIsDownPaymentAutoSynced(true);
    }
  };

  const updateDownPaymentRow = (key, patch) => {
    if ('amount' in patch) setIsDownPaymentAutoSynced(false);
    setDownPayments((prev) =>
      prev.map((p) => (p.key === key ? { ...p, ...patch } : p))
    );
  };

  const removeDownPaymentRow = (key) => {
    if (downPayments.length <= 1) return;
    const next = downPayments.filter((p) => p.key !== key);
    if (next.length === 1 && toTiyin(next[0].amount) === 0) {
      setDownPayments([
        {
          ...next[0],
          amount:
            calc.downPaymentTiyin > 0
              ? fromTiyinToInputString(calc.downPaymentTiyin)
              : '',
        },
      ]);
      setIsDownPaymentAutoSynced(true);
      return;
    }
    setDownPayments(next);
  };

  const resetForm = () => {
    setCart([]);
    setSelectedCustomer(null);
    setCustomerQuery('');
    setGuarantorName('');
    setGuarantorPhone('');
    setNote('');
    setDownPaymentInput('');
    setDownPayments([createPaymentRow('CASH', '')]);
    setIsDownPaymentAutoSynced(true);
    setContractDate(getTodayIsoDate());
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!warehouseId) {
      toast.error('Ombor tanlang');
      return;
    }
    if (!selectedCustomer) {
      toast.error('Nasiya shartnomasi uchun mijoz tanlash majburiy');
      return;
    }
    if (isCustomerBlocked) {
      toast.error(customerEligibilityIssues[0]);
      return;
    }
    if (!selectedTariff) {
      toast.error('Muddat tarifini tanlang');
      return;
    }
    if (cart.length === 0) {
      toast.error("Kamida 1 ta mahsulot qo'shing");
      return;
    }
    if (calc.downPaymentTooHigh) {
      toast.error(
        "Boshlang'ich to'lov umumiy summaga teng yoki undan katta bo'lsa, Naqd savdo bo'limidan foydalaning"
      );
      return;
    }

    let downPaymentsPayload = [];
    if (calc.downPaymentTiyin > 0) {
      downPaymentsPayload = downPayments
        .filter((p) => toTiyin(p.amount) > 0)
        .map((p) => ({
          method: p.method,
          amount: fromTiyinToDecimalString(toTiyin(p.amount)),
          reference: (p.reference || '').trim(),
        }));

      if (downPaymentsPayload.length === 0) {
        toast.error("Boshlang'ich to'lov usulini va summasini kiriting");
        return;
      }
      if (calc.downPaymentRemainingTiyin !== 0) {
        toast.error(
          `Boshlang'ich to'lov qatorlari yig'indisi boshlang'ich to'lov summasiga teng bo'lishi kerak`
        );
        return;
      }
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
      customer: selectedCustomer.id,
      tariff: selectedTariff.id,
      contract_date: contractDate || undefined,
      items: itemsPayload,
      down_payment: fromTiyinToDecimalString(calc.downPaymentTiyin),
      down_payments: downPaymentsPayload,
      guarantor_name: guarantorName.trim(),
      guarantor_phone: guarantorPhone.trim(),
      note: note.trim(),
    };

    setSubmitting(true);
    try {
      const created = await createContract(payload);
      toast.success(`Shartnoma ${created.contract_number} muvaffaqiyatli rasmiylashtirildi!`);
      resetForm();
      loadProducts(warehouseId);
      onContractCreated?.(created);
    } catch (err) {
      toast.error(parseApiError(err, 'Shartnomani rasmiylashtirishda xatolik'));
    } finally {
      setSubmitting(false);
    }
  };

  const canSubmit =
    !submitting &&
    Boolean(warehouseId) &&
    Boolean(selectedCustomer) &&
    !isCustomerBlocked &&
    Boolean(selectedTariff) &&
    cart.length > 0 &&
    calc.totalTiyin > 0 &&
    !calc.downPaymentTooHigh &&
    (calc.downPaymentTiyin === 0 || calc.downPaymentRemainingTiyin === 0);

  return (
    <form onSubmit={handleSubmit} className="grid grid-cols-1 xl:grid-cols-12 gap-4">
      {/* LEFT COLUMN: Warehouse, Customer, Guarantor, Products, Cart */}
      <div className="xl:col-span-7 space-y-4">
        {/* Warehouse, Date & Mandatory Customer */}
        <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3.5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            <div className="md:col-span-2">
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

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Shartnoma sanasi
              </label>
              <input
                type="date"
                value={contractDate}
                onChange={(e) => setContractDate(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
          </div>

          {/* Mandatory Customer Picker */}
          <div ref={customerBoxRef} className="relative">
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-semibold text-slate-700">
                Mijoz <span className="text-red-500">*</span>{' '}
                <span className="font-normal text-slate-500">(majburiy, pasport bilan)</span>
              </label>
              {canManageCustomers && (
                <button
                  type="button"
                  onClick={() => setCustomerModalState({ open: true, customer: null })}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:text-blue-700"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  <span>+ Yangi mijoz</span>
                </button>
              )}
            </div>

            {selectedCustomer ? (
              <div
                className={`flex items-center justify-between rounded-md border px-3 py-2 text-sm ${
                  isCustomerBlocked
                    ? 'border-red-300 bg-red-50'
                    : 'border-emerald-200 bg-emerald-50/70'
                }`}
              >
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900 truncate">
                    {selectedCustomer.full_name}
                  </div>
                  <div className="font-mono text-[11px] text-slate-600 flex flex-wrap gap-2">
                    <span>{selectedCustomer.phone}</span>
                    <span>
                      Pasport:{' '}
                      <strong>
                        {selectedCustomer.passport_series_number || 'KIRITILMAGAN'}
                      </strong>
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  {canManageCustomers && (
                    <button
                      type="button"
                      onClick={() =>
                        setCustomerModalState({ open: true, customer: selectedCustomer })
                      }
                      className="rounded p-1.5 text-slate-500 hover:bg-white hover:text-blue-600"
                      title="Mijoz ma'lumotlarini tahrirlash"
                    >
                      <Edit2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCustomer(null);
                      setCustomerQuery('');
                    }}
                    className="rounded p-1.5 text-slate-400 hover:bg-white hover:text-slate-700"
                    title="Mijozni almashtirish"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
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
                  placeholder="Mijoz ismi, telefon yoki pasport bo'yicha qidiring..."
                  className="w-full rounded-md border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>
            )}

            {customerDropdownOpen && !selectedCustomer && (
              <div className="absolute z-30 mt-1 max-h-56 w-full overflow-y-auto rounded-md border border-slate-200 bg-white shadow-lg">
                {customerSearching ? (
                  <div className="px-3 py-3 text-center text-xs text-slate-500">
                    Qidirilmoqda...
                  </div>
                ) : customerResults.length === 0 ? (
                  <div className="px-3 py-3 text-center text-xs text-slate-500">
                    Mijoz topilmadi
                  </div>
                ) : (
                  customerResults.map((c) => {
                    const hasPassport = Boolean(String(c.passport_series_number || '').trim());
                    return (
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
                            {hasPassport ? ` · ${c.passport_series_number}` : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          {!hasPassport && (
                            <span className="rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-semibold text-red-700">
                              Pasport yo&apos;q
                            </span>
                          )}
                          {c.is_blacklisted && (
                            <span className="rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                              Qora ro&apos;yxat
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>

          {/* Red Blocking Alert for Blacklisted / Missing Passport */}
          {isCustomerBlocked && (
            <div className="flex items-start gap-2.5 rounded-md border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs text-red-900">
              <AlertTriangle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
              <div className="space-y-1">
                <div className="font-bold text-red-800">
                  Ushbu mijozga shartnoma tuzib bo&apos;lmaydi!
                </div>
                <ul className="list-disc pl-4 space-y-0.5">
                  {customerEligibilityIssues.map((msg, idx) => (
                    <li key={idx}>{msg}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {/* Optional Guarantor & Note */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Kafil F.I.Sh (ixtiyoriy)
              </label>
              <input
                type="text"
                maxLength={150}
                value={guarantorName}
                onChange={(e) => setGuarantorName(e.target.value)}
                placeholder="Kafil ismi va familiyasi"
                className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Kafil telefoni (ixtiyoriy)
              </label>
              <input
                type="text"
                maxLength={30}
                value={guarantorPhone}
                onChange={(e) => setGuarantorPhone(e.target.value)}
                placeholder="+998901234567"
                className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Izoh (ixtiyoriy)
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Shartnoma bo'yicha qo'shimcha izoh..."
              className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>
        </div>

        {/* Product Catalog */}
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

          <div className="max-h-60 overflow-y-auto rounded-md border border-slate-200 divide-y divide-slate-100">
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
                              ? `Tanlangan (${inCart.quantity})`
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

        {/* Selected Cart Items */}
        <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 inline-flex items-center gap-1.5">
              <ShoppingCart className="h-4 w-4 text-blue-600" />
              <span>Shartnoma mahsulotlari ({cart.length})</span>
            </h3>
            {cart.length > 0 && (
              <button
                type="button"
                onClick={() => setCart([])}
                className="text-xs text-red-600 hover:text-red-700"
              >
                Tozalash
              </button>
            )}
          </div>

          {cart.length === 0 ? (
            <div className="rounded-md border border-dashed border-slate-200 py-8 text-center text-xs text-slate-400">
              Mahsulot tanlanmagan. Yuqoridagi ro&apos;yxatdan qo&apos;shing.
            </div>
          ) : (
            <div className="space-y-2.5">
              {cart.map((item) => {
                const totals = calc.itemTotals[item.product_id] || {
                  unitPriceTiyin: 0,
                  lineTiyin: 0,
                };
                return (
                  <div
                    key={item.product_id}
                    className="rounded-md border border-slate-200 bg-slate-50/70 p-3 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-slate-900">
                          {item.name}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Naqd narxi: {formatMoney(totals.unitPriceTiyin / 100)}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-slate-900">
                          {formatMoney(totals.lineTiyin / 100)}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeCartItem(item.product_id)}
                          className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {item.is_serialized ? (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap gap-1">
                          {item.serials.map((sn) => (
                            <span
                              key={sn.id}
                              className="inline-flex items-center gap-1 rounded bg-white border border-blue-200 px-1.5 py-0.5 font-mono text-[10px] text-blue-800"
                            >
                              <Hash className="h-2.5 w-2.5" />
                              {sn.serial_number}
                            </span>
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setSerialModal({
                              open: true,
                              product: item,
                              initialSelected: item.serials,
                            })
                          }
                          className="text-[11px] font-semibold text-blue-600 hover:text-blue-700"
                        >
                          IMEI tahrirlash ({item.serials.length})
                        </button>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] text-slate-500 mb-0.5">
                            Miqdor (qoldiq: {formatNumber(item.stock_quantity)})
                          </label>
                          <FormattedNumberInput
                            value={item.quantity}
                            onChange={(val) =>
                              updateCartItem(item.product_id, { quantity: val })
                            }
                            allowDecimal
                            min={0.001}
                            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-slate-500 mb-0.5">
                            Birlik
                          </label>
                          <select
                            value={item.unit_id}
                            onChange={(e) =>
                              updateCartItem(item.product_id, {
                                unit_id: Number(e.target.value),
                              })
                            }
                            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                          >
                            {item.units.map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.name} ({u.short_name})
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* RIGHT COLUMN: Tariff, Down Payment, Live Calc & Schedule Preview */}
      <div className="xl:col-span-5 space-y-4">
        {/* Tariff Picker */}
        <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">
            1. Muddat tarifini tanlang <span className="text-red-500">*</span>
          </h3>
          {activeTariffs.length === 0 ? (
            <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
              Faol nasiya tariflari topilmadi. Avval Tariflar bo&apos;limidan tarif yarating.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {activeTariffs.map((t) => {
                const selected = String(t.id) === String(selectedTariffId);
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedTariffId(String(t.id))}
                    className={`rounded-lg border p-3 text-left transition ${
                      selected
                        ? 'border-blue-600 bg-blue-50 ring-1 ring-blue-600'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <div className="text-xs font-bold text-slate-900">{t.name}</div>
                    <div className="mt-1 flex items-center justify-between text-[11px]">
                      <span className="text-slate-600">{t.months} oy</span>
                      <span className="font-bold text-blue-700">
                        +{formatNumber(t.markup_percentage)}%
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Down Payment (Optional, 0 allowed) + Split Payments */}
        <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              2. Boshlang&apos;ich to&apos;lov (ixtiyoriy)
            </h3>
            <span className="text-[11px] text-slate-500">0 so&apos;m bo&apos;lishi mumkin</span>
          </div>

          <div>
            <FormattedNumberInput
              value={downPaymentInput}
              onChange={handleDownPaymentChange}
              allowDecimal
              min={0}
              placeholder="0 so'm (boshlang'ich to'lovsiz)"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-bold text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          {calc.downPaymentTooHigh && (
            <div className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-xs font-medium text-red-800">
              Boshlang&apos;ich to&apos;lov umumiy summaga teng yoki undan katta bo&apos;lsa,{' '}
              <strong>Naqd savdo</strong> bo&apos;limidan foydalaning.
            </div>
          )}

          {calc.downPaymentTiyin > 0 && !calc.downPaymentTooHigh && (
            <div className="space-y-2.5 border-t border-slate-100 pt-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5">
                  <CreditCard className="h-3.5 w-3.5 text-slate-500" />
                  <span>Boshlang&apos;ich to&apos;lov usullari</span>
                </span>
                <div className="flex items-center gap-2">
                  {calc.downPaymentRemainingTiyin !== 0 && (
                    <button
                      type="button"
                      onClick={handleFillDownPaymentRemaining}
                      className="text-[11px] font-semibold text-emerald-700 hover:text-emerald-800"
                    >
                      Qoldiqni to&apos;ldirish
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleAddDownPaymentRow}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:text-blue-700"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Usul qo&apos;shish</span>
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                {downPayments.map((row) => (
                  <div
                    key={row.key}
                    className="grid grid-cols-12 gap-1.5 items-center"
                  >
                    <select
                      value={row.method}
                      onChange={(e) =>
                        updateDownPaymentRow(row.key, { method: e.target.value })
                      }
                      className="col-span-4 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
                    >
                      {PAYMENT_METHODS.map((m) => (
                        <option key={m.value} value={m.value}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                    <div className="col-span-4">
                      <FormattedNumberInput
                        value={row.amount}
                        onChange={(val) =>
                          updateDownPaymentRow(row.key, { amount: val })
                        }
                        allowDecimal
                        min={0}
                        placeholder="Summa"
                        className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-xs font-semibold focus:border-blue-500 focus:outline-none"
                      />
                    </div>
                    <input
                      type="text"
                      value={row.reference}
                      onChange={(e) =>
                        updateDownPaymentRow(row.key, { reference: e.target.value })
                      }
                      placeholder="Chek №"
                      className="col-span-3 rounded-md border border-slate-300 px-2 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={downPayments.length <= 1}
                      onClick={() => removeDownPaymentRow(row.key)}
                      className="col-span-1 flex justify-center rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-30"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between text-xs pt-1">
                <span className="text-slate-600">To&apos;lovlar farqi:</span>
                {calc.downPaymentRemainingTiyin === 0 ? (
                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Mos (0 so&apos;m)
                  </span>
                ) : (
                  <span className="font-semibold text-red-600">
                    {formatMoney(calc.downPaymentRemainingTiyin / 100)}
                  </span>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Live Calculation & Schedule Preview */}
        <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3.5">
          <h3 className="text-sm font-semibold text-slate-900">
            3. Jonli hisob-kitob va Grafik Preview
          </h3>

          <div className="space-y-2 rounded-md border border-slate-200 bg-slate-50 p-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-600">Asosiy naqd summa:</span>
              <span className="font-semibold text-slate-900">
                {formatMoney(calc.baseCashTiyin / 100)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600">
                Ustama (
                {selectedTariff
                  ? `+${formatNumber(selectedTariff.markup_percentage)}%`
                  : '—'}
                ):
              </span>
              <span className="font-semibold text-indigo-700">
                +{formatMoney(calc.markupTiyin / 100)}
              </span>
            </div>
            <div className="flex items-center justify-between border-t border-slate-200 pt-2">
              <span className="font-semibold text-slate-900">
                Jami shartnoma summasi{' '}
                <span className="font-normal text-[10px] text-slate-500">
                  (1 000 so&apos;mga yaxlitlangan)
                </span>
                :
              </span>
              <span className="text-base font-bold text-blue-700">
                {formatMoney(calc.totalTiyin / 100)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600">Boshlang&apos;ich to&apos;lov:</span>
              <span className="font-semibold text-emerald-700">
                -{formatMoney(calc.downPaymentTiyin / 100)}
              </span>
            </div>
            <div className="flex items-center justify-between border-t border-slate-200 pt-2">
              <span className="font-semibold text-slate-900">Grafik qarz summasi:</span>
              <span className="text-sm font-bold text-slate-900">
                {formatMoney(calc.financedTiyin / 100)}
              </span>
            </div>
          </div>

          {/* Month-by-month preview */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <Calendar className="h-3.5 w-3.5 text-blue-600" />
              <span>Oyma-oy to&apos;lov jadvali (keyingi oydan boshlab)</span>
            </div>
            {calc.schedulePreview.length === 0 ? (
              <div className="rounded-md border border-dashed border-slate-200 py-6 text-center text-xs text-slate-400">
                Mahsulot va tarif tanlanganda grafik avtomatik hisoblanadi.
              </div>
            ) : (
              <div className="max-h-60 overflow-y-auto rounded-md border border-slate-200">
                <table className="min-w-full divide-y divide-slate-100 text-xs">
                  <thead className="bg-slate-50 sticky top-0 text-left font-semibold text-slate-600">
                    <tr>
                      <th className="px-3 py-2">Oy</th>
                      <th className="px-3 py-2">To&apos;lov sanasi</th>
                      <th className="px-3 py-2 text-right">Summa</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {calc.schedulePreview.map((row) => (
                      <tr key={row.installment_number}>
                        <td className="px-3 py-1.5 font-medium text-slate-800">
                          {row.installment_number}-oy
                        </td>
                        <td className="px-3 py-1.5 text-slate-600">
                          {formatDate(row.due_date)}
                        </td>
                        <td className="px-3 py-1.5 text-right font-semibold text-slate-900">
                          {formatMoney(row.planned_tiyin / 100)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={!canSubmit}
            className="w-full rounded-md bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:bg-slate-300 disabled:cursor-not-allowed transition"
          >
            {submitting
              ? 'Rasmiylashtirilmoqda...'
              : 'Shartnomani rasmiylashtirish'}
          </button>
        </div>
      </div>

      {/* Serial Picker Modal */}
      <ContractSerialPickerModal
        isOpen={serialModal.open}
        onClose={() =>
          setSerialModal({ open: false, product: null, initialSelected: [] })
        }
        warehouseId={warehouseId}
        product={serialModal.product}
        initialSelectedSerials={serialModal.initialSelected}
        onConfirm={(selected) => {
          if (serialModal.product) {
            handleSerialsConfirmed(serialModal.product, selected);
          }
        }}
      />

      {/* Quick Create / Edit Customer Modal */}
      <CustomerFormModal
        isOpen={customerModalState.open}
        onClose={() => setCustomerModalState({ open: false, customer: null })}
        customer={customerModalState.customer}
        onSaved={(saved) => {
          if (saved) {
            setSelectedCustomer(saved);
            setCustomerDropdownOpen(false);
          }
        }}
      />
    </form>
  );
}
