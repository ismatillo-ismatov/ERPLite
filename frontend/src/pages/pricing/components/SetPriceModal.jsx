import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, AlertTriangle, ShieldAlert } from 'lucide-react';
import Modal from '../../../components/Modal';
import FormattedNumberInput from '../../../components/FormattedNumberInput';
import { setProductPrice } from '../../../api/pricing';
import {
  calculateMarkupPrice,
  formatMoney,
  formatNumber,
  parseApiError,
} from '../../../utils/format';

export default function SetPriceModal({
  isOpen,
  onClose,
  product,
  priceTypes = [],
  markupCategories = [],
  initialPriceTypeId = null,
  onSuccess,
}) {
  const [priceTypeId, setPriceTypeId] = useState('');
  const [markupCategoryId, setMarkupCategoryId] = useState('');
  const [price, setPrice] = useState('');
  const [isManualPrice, setIsManualPrice] = useState(true);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [isForbiddenError, setIsForbiddenError] = useState(false);
  const [belowCostWarning, setBelowCostWarning] = useState(null);

  useEffect(() => {
    if (!isOpen || !product) return;
    const defaultType =
      priceTypes.find((pt) => pt.id === initialPriceTypeId) ||
      priceTypes.find((pt) => pt.is_default) ||
      priceTypes[0];
    const selectedId = defaultType ? String(defaultType.id) : '';
    setPriceTypeId(selectedId);

    const existing = selectedId ? product.prices?.[selectedId] : null;
    setPrice(existing ? String(Number(existing.price)) : '');
    setMarkupCategoryId(
      existing?.markup_category_id ? String(existing.markup_category_id) : ''
    );
    setIsManualPrice(true);
    setNote('');
    setFormError('');
    setIsForbiddenError(false);
    setBelowCostWarning(null);
  }, [isOpen, product, priceTypes, initialPriceTypeId]);

  const currentTypePrice = useMemo(() => {
    if (!product || !priceTypeId) return null;
    return product.prices?.[String(priceTypeId)] || null;
  }, [product, priceTypeId]);

  const selectedMarkupCategory = useMemo(
    () => markupCategories.find((mc) => String(mc.id) === String(markupCategoryId)) || null,
    [markupCategories, markupCategoryId]
  );

  const previewMargin = useMemo(() => {
    const refCost = Number(product?.reference_cost ?? 0);
    const entered = Number(price);
    if (!price || Number.isNaN(entered) || entered <= 0 || refCost <= 0) {
      return null;
    }
    const pct = ((entered - refCost) / refCost) * 100;
    return {
      pct,
      isBelow: entered < refCost,
    };
  }, [price, product]);

  const handlePriceTypeChange = (nextId) => {
    setPriceTypeId(nextId);
    const existing = product?.prices?.[String(nextId)];
    setPrice(existing ? String(Number(existing.price)) : '');
    setMarkupCategoryId(
      existing?.markup_category_id ? String(existing.markup_category_id) : ''
    );
    setIsManualPrice(true);
    setFormError('');
    setIsForbiddenError(false);
    setBelowCostWarning(null);
  };

  const handleMarkupCategoryChange = (nextCatId) => {
    setMarkupCategoryId(nextCatId);
    setFormError('');
    setIsForbiddenError(false);
    setBelowCostWarning(null);

    if (!nextCatId) {
      setIsManualPrice(true);
      return;
    }

    const cat = markupCategories.find((mc) => String(mc.id) === String(nextCatId));
    if (cat && product) {
      const computed = calculateMarkupPrice(product.reference_cost, cat.percentage);
      if (computed !== null) {
        setPrice(String(computed));
        setIsManualPrice(false);
      } else {
        setPrice('');
        setIsManualPrice(false);
      }
    }
  };

  const handlePriceChange = (val) => {
    setPrice(val);
    setIsManualPrice(true);
    setFormError('');
    setIsForbiddenError(false);
    setBelowCostWarning(null);
  };

  const submitPrice = async (allowBelowCost = false) => {
    if (!product) return;
    setFormError('');
    setIsForbiddenError(false);

    if (!priceTypeId) {
      setFormError('Narx turini tanlang');
      return;
    }

    const trimmedPrice = String(price).trim();
    const useAutoMarkup = Boolean(markupCategoryId) && !isManualPrice;

    if (!useAutoMarkup) {
      if (!trimmedPrice || Number.isNaN(Number(trimmedPrice)) || Number(trimmedPrice) <= 0) {
        setFormError("Sotish narxi 0 dan katta bo'lishi kerak");
        return;
      }
    }

    const payload = {
      product_id: product.product_id,
      price_type_id: Number(priceTypeId),
      allow_below_cost: allowBelowCost,
      note: note.trim(),
    };

    if (markupCategoryId) {
      payload.markup_category_id = Number(markupCategoryId);
    }

    if (!useAutoMarkup && trimmedPrice) {
      payload.price = trimmedPrice;
    }

    setSubmitting(true);
    try {
      const saved = await setProductPrice(payload);
      setBelowCostWarning(null);
      onSuccess?.(saved);
      onClose?.();
    } catch (err) {
      const statusCode = err?.response?.status;
      const data = err?.response?.data;

      if (statusCode === 400 && data?.code === 'BELOW_COST_CONFIRMATION_REQUIRED') {
        setBelowCostWarning({
          detail:
            data.detail ||
            `Kiritilgan narx tan narxdan (${formatMoney(data.reference_cost)}) past. Davom etishni tasdiqlaysizmi?`,
          referenceCost: data.reference_cost,
        });
      } else if (statusCode === 403) {
        setBelowCostWarning(null);
        setIsForbiddenError(true);
        setFormError(data?.detail || 'Admin ruxsati kerak');
      } else {
        setBelowCostWarning(null);
        setFormError(parseApiError(err, 'Narxni saqlashda xatolik yuz berdi'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    submitPrice(false);
  };

  if (!product) return null;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Sotish narxini belgilash" maxWidth="max-w-lg">
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Product & Reference Cost Header */}
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-sm font-semibold text-slate-900 truncate">
                {product.product_name}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                {product.sku && <span className="font-mono">{product.sku}</span>}
                {product.category_name && <span>• {product.category_name}</span>}
                {product.is_serialized && (
                  <span className="rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700">
                    IMEI / Seriyali
                  </span>
                )}
              </div>
            </div>
            <div className="shrink-0 text-right">
              <div className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                Tayanch tan narx
              </div>
              <div className="text-sm font-semibold text-slate-900">
                {formatMoney(product.reference_cost)}
              </div>
            </div>
          </div>
        </div>

        {/* Price Type */}
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Narx turi <span className="text-red-500">*</span>
          </label>
          <select
            value={priceTypeId}
            onChange={(e) => handlePriceTypeChange(e.target.value)}
            disabled={submitting || priceTypes.length === 0}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:bg-slate-100"
            required
          >
            {priceTypes.length === 0 && (
              <option value="">Faol narx turlari mavjud emas</option>
            )}
            {priceTypes.map((pt) => (
              <option key={pt.id} value={pt.id}>
                {pt.name} ({pt.code})
              </option>
            ))}
          </select>
          <div className="mt-1 text-xs text-slate-500">
            Amaldagi narx:{' '}
            <span className="font-medium text-slate-700">
              {currentTypePrice ? formatMoney(currentTypePrice.price) : 'Belgilanmagan'}
            </span>
            {currentTypePrice?.markup_category_name && (
              <span className="ml-1.5 rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">
                {currentTypePrice.markup_category_name} (+
                {formatNumber(currentTypePrice.markup_percentage_snapshot)}%)
              </span>
            )}
          </div>
        </div>

        {/* Markup Category (Optional) */}
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Ustama toifasi (%) <span className="text-slate-400 font-normal">(ixtiyoriy)</span>
          </label>
          <select
            value={markupCategoryId}
            onChange={(e) => handleMarkupCategoryChange(e.target.value)}
            disabled={submitting}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:bg-slate-100"
          >
            <option value="">Tanlanmagan (qo&apos;lda kiritish)</option>
            {markupCategories.map((mc) => (
              <option key={mc.id} value={mc.id}>
                {mc.name} (+{formatNumber(mc.percentage)}%)
              </option>
            ))}
          </select>
          {selectedMarkupCategory && (
            <div className="mt-1 text-[11px] text-slate-500">
              {Number(product.reference_cost) > 0
                ? `Tan narx + ${formatNumber(selectedMarkupCategory.percentage)}% bo'yicha 1 000 so'mgacha yuqoriga yaxlitlandi (qo'lda o'zgartirish mumkin).`
                : "Tan narx 0 so'm bo'lgani uchun avto-narx hisoblanmadi; narxni qo'lda kiriting yoki avval kirim qiling."}
            </div>
          )}
        </div>

        {/* New Price */}
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Yangi narx (so&apos;m) {!markupCategoryId && <span className="text-red-500">*</span>}
          </label>
          <FormattedNumberInput
            allowDecimal={false}
            min={1}
            value={price}
            onChange={handlePriceChange}
            placeholder="Masalan: 1 500 000"
            disabled={submitting}
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            required={!markupCategoryId}
          />
          {previewMargin && (
            <div className="mt-1.5 flex items-center gap-2 text-xs">
              <span className="text-slate-500">Taxminiy marja:</span>
              {previewMargin.isBelow ? (
                <span className="inline-flex items-center rounded border border-red-200 bg-red-50 px-1.5 py-0.5 text-[11px] font-semibold text-red-700">
                  Zararga ({Number(previewMargin.pct.toFixed(1))}%)
                </span>
              ) : (
                <span className="inline-flex items-center rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                  +{Number(previewMargin.pct.toFixed(1))}%
                </span>
              )}
            </div>
          )}
        </div>

        {/* Note */}
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Izoh</label>
          <input
            type="text"
            maxLength={255}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Masalan: Yangi partiya narxi, aksiya..."
            disabled={submitting}
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
        </div>

        {/* 403 / Validation Error */}
        {formError && (
          <div className="flex items-start gap-2.5 rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
            {isForbiddenError ? (
              <ShieldAlert className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
            )}
            <div>
              {isForbiddenError && (
                <div className="font-semibold text-red-900 mb-0.5">Admin ruxsati kerak</div>
              )}
              <div>{formError}</div>
            </div>
          </div>
        )}

        {/* Below Cost Confirmation Box */}
        {belowCostWarning && (
          <div className="rounded-lg border border-red-300 bg-red-50 p-3.5 space-y-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="h-5 w-5 shrink-0 text-red-600 mt-0.5" />
              <div className="text-xs text-red-800 space-y-1">
                <div className="font-semibold text-red-900">
                  Diqqat! Tan narxidan past narx kiritildi
                </div>
                <p>{belowCostWarning.detail}</p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setBelowCostWarning(null)}
                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Bekor qilish
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => submitPrice(true)}
                className="rounded-md bg-red-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {submitting ? 'Saqlanmoqda...' : 'Baribir tasdiqlash'}
              </button>
            </div>
          </div>
        )}

        {/* Actions */}
        {!belowCostWarning && (
          <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-3">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Bekor qilish
            </button>
            <button
              type="submit"
              disabled={submitting || priceTypes.length === 0}
              className="rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {submitting ? 'Saqlanmoqda...' : 'Saqlash'}
            </button>
          </div>
        )}
      </form>
    </Modal>
  );
}
