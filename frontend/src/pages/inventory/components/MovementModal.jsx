import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Plus, X, Barcode } from 'lucide-react';
import Modal from '../../../components/Modal';
import FormattedNumberInput from '../../../components/FormattedNumberInput';
import { createMovement } from '../../../api/inventory';
import { getAllMarkupCategories } from '../../../api/pricing';
import { useToast } from '../../../context/ToastContext';
import {
  calculateMarkupPrice,
  formatMoney,
  formatNumber,
  parseApiError,
} from '../../../utils/format';

const REASONS_BY_TYPE = {
  IN: [
    { value: 'PURCHASE', label: 'Xarid' },
    { value: 'RETURN', label: 'Qaytarish' },
    { value: 'ADJUSTMENT', label: 'Tuzatish / Inventarizatsiya' },
  ],
  OUT: [
    { value: 'SALE', label: 'Sotish' },
    { value: 'ADJUSTMENT', label: 'Tuzatish / Inventarizatsiya' },
    { value: 'RETURN', label: 'Qaytarish' },
  ],
};

const DEFAULT_REASON_BY_TYPE = {
  IN: 'PURCHASE',
  OUT: 'SALE',
};

export default function MovementModal({
  isOpen,
  onClose,
  warehouses,
  products,
  units,
  onSuccess,
}) {
  const toast = useToast();

  const [warehouse, setWarehouse] = useState('');
  const [product, setProduct] = useState('');
  const [unit, setUnit] = useState('');
  const [movementType, setMovementType] = useState('IN');
  const [reason, setReason] = useState(DEFAULT_REASON_BY_TYPE.IN);
  const [quantity, setQuantity] = useState('');
  const [unitCost, setUnitCost] = useState('');
  const [markupCategoryId, setMarkupCategoryId] = useState('');
  const [markupCategories, setMarkupCategories] = useState([]);
  const [note, setNote] = useState('');

  // Serialized IMEI chips state
  const [imeiInput, setImeiInput] = useState('');
  const [serialList, setSerialList] = useState([]);
  const [imeiWarning, setImeiWarning] = useState('');

  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const selectedProduct = useMemo(
    () => products.find((p) => String(p.id) === String(product)) || null,
    [products, product]
  );

  const isSerialized = Boolean(selectedProduct?.is_serialized);

  const unitMap = useMemo(
    () => Object.fromEntries((units || []).map((u) => [String(u.id), u])),
    [units]
  );

  const availableUnits = useMemo(() => {
    if (!selectedProduct) return [];

    const baseId = selectedProduct.base_unit;
    const baseFallback = unitMap[String(baseId)];
    const baseShort =
      selectedProduct.base_unit_short_name || baseFallback?.short_name || '';
    const baseName =
      selectedProduct.base_unit_name || baseFallback?.name || baseShort;

    const result = [
      {
        id: baseId,
        name: baseName,
        short_name: baseShort,
        conversion_factor: null,
        isBase: true,
      },
    ];

    if (selectedProduct.is_serialized) {
      return result;
    }

    const seenIds = new Set([String(baseId)]);
    const productUnits = Array.isArray(selectedProduct.units)
      ? selectedProduct.units
      : [];

    for (const pu of productUnits) {
      const uid = pu.unit;
      if (uid === undefined || uid === null || seenIds.has(String(uid))) continue;
      seenIds.add(String(uid));
      const fallback = unitMap[String(uid)];
      result.push({
        id: uid,
        name: pu.unit_name || fallback?.name || '',
        short_name: pu.unit_short_name || fallback?.short_name || '',
        conversion_factor: pu.conversion_factor,
        base_short_name: baseShort,
        isBase: false,
      });
    }

    return result;
  }, [selectedProduct, unitMap]);

  const reasonOptions = REASONS_BY_TYPE[movementType] || REASONS_BY_TYPE.IN;

  // Reset form when modal opens
  useEffect(() => {
    if (!isOpen) return;
    setWarehouse(warehouses[0] ? String(warehouses[0].id) : '');
    setProduct('');
    setUnit('');
    setMovementType('IN');
    setReason(DEFAULT_REASON_BY_TYPE.IN);
    setQuantity('');
    setUnitCost('');
    setMarkupCategoryId('');
    setNote('');
    setImeiInput('');
    setSerialList([]);
    setImeiWarning('');
    setError('');
  }, [isOpen, warehouses]);

  // Load active markup categories when modal opens
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    getAllMarkupCategories({ is_active: 'true' })
      .then((list) => {
        if (!cancelled) setMarkupCategories(list);
      })
      .catch(() => {
        if (!cancelled) setMarkupCategories([]);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  const isPurchaseIn = movementType === 'IN' && reason === 'PURCHASE';

  const selectedMarkupCategory = useMemo(
    () => markupCategories.find((mc) => String(mc.id) === String(markupCategoryId)) || null,
    [markupCategories, markupCategoryId]
  );

  const autoSellPricePreview = useMemo(() => {
    if (!isPurchaseIn || !selectedMarkupCategory) return null;
    return calculateMarkupPrice(unitCost, selectedMarkupCategory.percentage);
  }, [isPurchaseIn, selectedMarkupCategory, unitCost]);

  // Auto-select base_unit when product changes (or clear when unselected)
  useEffect(() => {
    if (selectedProduct) {
      setUnit(String(selectedProduct.base_unit));
      if (!selectedProduct.is_serialized) {
        setSerialList([]);
        setImeiInput('');
        setImeiWarning('');
      }
    } else {
      setUnit('');
      setSerialList([]);
      setImeiInput('');
      setImeiWarning('');
    }
  }, [selectedProduct]);

  const handleMovementTypeChange = (nextType) => {
    setMovementType(nextType);
    setReason(DEFAULT_REASON_BY_TYPE[nextType]);
    if (nextType !== 'IN') {
      setMarkupCategoryId('');
    }
    setError('');
  };

  const addSerialsFromText = (rawText) => {
    setImeiWarning('');
    const parts = rawText
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (parts.length === 0) return;

    const existing = new Set(serialList);
    const added = [];
    const duplicates = [];

    for (const part of parts) {
      if (existing.has(part)) {
        duplicates.push(part);
      } else {
        existing.add(part);
        added.push(part);
      }
    }

    if (added.length > 0) {
      setSerialList((prev) => [...prev, ...added]);
    }
    if (duplicates.length > 0) {
      setImeiWarning(`Takroriy IMEI kiritilmadi: ${duplicates.join(', ')}`);
    }
    setImeiInput('');
  };

  const handleImeiKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      addSerialsFromText(imeiInput);
    }
  };

  const handleImeiPaste = (e) => {
    const pasted = e.clipboardData.getData('text');
    if (pasted && /[\n,;]/.test(pasted)) {
      e.preventDefault();
      addSerialsFromText(pasted);
    }
  };

  const removeSerial = (sn) => {
    setSerialList((prev) => prev.filter((item) => item !== sn));
    setImeiWarning('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    // If user typed something in IMEI input without pressing Enter, add it first
    let finalSerials = serialList;
    if (isSerialized && imeiInput.trim()) {
      const parts = imeiInput
        .split(/[\n,;]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const existing = new Set(serialList);
      const merged = [...serialList];
      for (const p of parts) {
        if (!existing.has(p)) {
          existing.add(p);
          merged.push(p);
        }
      }
      finalSerials = merged;
      setSerialList(merged);
      setImeiInput('');
    }

    if (!warehouse) {
      setError('Omborni tanlang');
      return;
    }
    if (!product) {
      setError('Mahsulotni tanlang');
      return;
    }
    if (!unit) {
      setError("O'lchov birligini tanlang");
      return;
    }

    if (isSerialized) {
      if (finalSerials.length === 0) {
        setError('Seriyali mahsulot uchun kamida 1 ta IMEI / seriya raqamini kiriting');
        return;
      }
    } else if (!quantity || Number(quantity) <= 0) {
      setError("Miqdor 0 dan katta bo'lishi kerak");
      return;
    }

    const payload = {
      warehouse: Number(warehouse),
      product: Number(product),
      unit: Number(unit),
      movement_type: movementType,
      reason,
      quantity: isSerialized ? String(finalSerials.length) : String(quantity).trim(),
      unit_cost: unitCost !== '' ? String(unitCost).trim() : '0.00',
      note: note.trim(),
    };

    if (isSerialized) {
      payload.serial_numbers = finalSerials;
    }

    if (isPurchaseIn && markupCategoryId) {
      payload.markup_category_id = Number(markupCategoryId);
    }

    setSubmitting(true);
    try {
      await createMovement(payload);
      toast.success(
        movementType === 'IN'
          ? 'Kirim muvaffaqiyatli amalga oshirildi'
          : 'Chiqim muvaffaqiyatli amalga oshirildi'
      );
      onSuccess?.();
      onClose?.();
    } catch (err) {
      const msg = parseApiError(err, 'Harakatni saqlashda xatolik yuz berdi');
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Kirim / Chiqim qilish"
      maxWidth="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-800"
          >
            <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Movement Type Toggle */}
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Harakat turi *
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => handleMovementTypeChange('IN')}
              className={`rounded-md border px-3 py-2 text-xs font-semibold ${
                movementType === 'IN'
                  ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                  : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              Kirim (IN)
            </button>
            <button
              type="button"
              onClick={() => handleMovementTypeChange('OUT')}
              className={`rounded-md border px-3 py-2 text-xs font-semibold ${
                movementType === 'OUT'
                  ? 'border-red-600 bg-red-50 text-red-800'
                  : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              Chiqim (OUT)
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Ombor *</label>
            <select
              value={warehouse}
              onChange={(e) => setWarehouse(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              <option value="">Omborni tanlang</option>
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Sababi *</label>
            <select
              value={reason}
              onChange={(e) => {
                const nextReason = e.target.value;
                setReason(nextReason);
                if (nextReason !== 'PURCHASE') {
                  setMarkupCategoryId('');
                }
              }}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              {reasonOptions.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-slate-700">Mahsulot *</label>
            <select
              value={product}
              onChange={(e) => setProduct(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              <option value="">Mahsulotni tanlang</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {p.sku ? ` (${p.sku})` : ''}
                  {p.is_serialized ? ' [IMEI]' : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              O&apos;lchov birligi *
            </label>
            <select
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              disabled={!selectedProduct || isSerialized}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none disabled:bg-slate-100 disabled:text-slate-500"
            >
              {!selectedProduct ? (
                <option value="">Avval mahsulotni tanlang</option>
              ) : (
                availableUnits.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.short_name})
                    {!u.isBase && u.conversion_factor
                      ? ` = ${formatNumber(u.conversion_factor)} ${u.base_short_name || ''}`
                      : ''}
                  </option>
                ))
              )}
            </select>
          </div>
        </div>

        {/* Serialized IMEI entry section */}
        {isSerialized && (
          <div className="rounded-md border border-blue-200 bg-blue-50/50 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-900">
                <Barcode className="h-4 w-4 text-blue-600" />
                <span>IMEI / Seriya raqamlari *</span>
              </div>
              <span className="rounded bg-blue-100 px-2 py-0.5 text-xs font-semibold text-blue-800">
                Jami: {serialList.length} ta
              </span>
            </div>

            <div className="flex items-start gap-2">
              <textarea
                rows={2}
                value={imeiInput}
                onChange={(e) => setImeiInput(e.target.value)}
                onKeyDown={handleImeiKeyDown}
                onPaste={handleImeiPaste}
                placeholder="IMEI raqamini kiriting va Enter bosing (yoki har qatorda bittadan nusxalab qo'ying)"
                className="flex-1 resize-none rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => addSerialsFromText(imeiInput)}
                className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-3 py-2 text-xs font-medium text-white hover:bg-blue-700"
              >
                <Plus className="h-3.5 w-3.5" />
                Qo&apos;shish
              </button>
            </div>

            {imeiWarning && (
              <p className="text-xs font-medium text-amber-700">{imeiWarning}</p>
            )}

            {serialList.length > 0 ? (
              <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto pt-1">
                {serialList.map((sn) => (
                  <span
                    key={sn}
                    className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs text-slate-800"
                  >
                    {sn}
                    <button
                      type="button"
                      onClick={() => removeSerial(sn)}
                      className="text-slate-400 hover:text-red-600"
                      aria-label={`${sn} o'chirish`}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Seriyali mahsulot faqat asosiy birlikda yuritiladi; miqdor kiritilgan IMEI lar soniga avtomatik tenglashadi.
              </p>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Miqdor *
            </label>
            <FormattedNumberInput
              allowDecimal={true}
              min={0}
              value={isSerialized ? String(serialList.length) : quantity}
              onChange={setQuantity}
              readOnly={isSerialized}
              placeholder="Masalan: 10"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none read-only:bg-slate-100 read-only:text-slate-600"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Tan narx (so&apos;m){movementType === 'OUT' ? ' (ixtiyoriy)' : ''}
            </label>
            <FormattedNumberInput
              allowDecimal={false}
              min={0}
              value={unitCost}
              onChange={setUnitCost}
              placeholder="Masalan: 120 000"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>
        </div>

        {isPurchaseIn && (
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Ustama toifasi (%){' '}
              <span className="font-normal text-slate-400">(ixtiyoriy)</span>
            </label>
            <select
              value={markupCategoryId}
              onChange={(e) => setMarkupCategoryId(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              <option value="">Tanlanmagan (sotish narxi o&apos;zgarmaydi)</option>
              {markupCategories.map((mc) => (
                <option key={mc.id} value={mc.id}>
                  {mc.name} (+{formatNumber(mc.percentage)}%)
                </option>
              ))}
            </select>
            {autoSellPricePreview !== null && (
              <div className="mt-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800">
                Avtomatik sotish narxi (Naqd):{' '}
                <span className="font-semibold">{formatMoney(autoSellPricePreview)}</span>
              </div>
            )}
          </div>
        )}

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">Izoh</label>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={255}
            placeholder="Ixtiyoriy izoh..."
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
          />
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Bekor qilish
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-md bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {submitting ? 'Saqlanmoqda...' : 'Saqlash'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
