import { useEffect, useMemo, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import Modal from '../../../components/Modal';
import FormattedNumberInput from '../../../components/FormattedNumberInput';
import { getCashSale, returnCashSale } from '../../../api/sales';
import { useToast } from '../../../context/ToastContext';
import { formatMoney, formatNumber, parseApiError } from '../../../utils/format';
import { PAYMENT_METHODS, toTiyin } from './salesConstants';

export default function SaleReturnModal({ isOpen, onClose, saleId, onReturned }) {
  const toast = useToast();
  const [sale, setSale] = useState(null);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Per sale_item_id state: { qty: string, serialIds: number[] }
  const [selections, setSelections] = useState({});
  const [refundMethod, setRefundMethod] = useState('CASH');
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (!isOpen || !saleId) return;
    let active = true;
    setLoading(true);
    setReason('');
    setRefundMethod('CASH');

    getCashSale(saleId)
      .then((detail) => {
        if (!active) return;
        setSale(detail);
        const init = {};
        for (const item of detail.items || []) {
          init[item.id] = { qty: '0', serialIds: [] };
        }
        setSelections(init);
        if (detail.payments?.length > 0) {
          setRefundMethod(detail.payments[0].method);
        }
      })
      .catch((err) => {
        if (active) toast.error(parseApiError(err, 'Savdo tafsilotlarini yuklashda xatolik'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isOpen, saleId, toast]);

  const toggleSerial = (saleItemId, serialNumberId) => {
    setSelections((prev) => {
      const cur = prev[saleItemId] || { qty: '0', serialIds: [] };
      const exists = cur.serialIds.includes(serialNumberId);
      const nextIds = exists
        ? cur.serialIds.filter((id) => id !== serialNumberId)
        : [...cur.serialIds, serialNumberId];
      return {
        ...prev,
        [saleItemId]: { qty: String(nextIds.length), serialIds: nextIds },
      };
    });
  };

  const setItemQty = (saleItemId, val) => {
    setSelections((prev) => ({
      ...prev,
      [saleItemId]: { ...(prev[saleItemId] || { serialIds: [] }), qty: val },
    }));
  };

  const selectAllRemaining = () => {
    if (!sale) return;
    const next = {};
    for (const item of sale.items || []) {
      const rem = Number(item.remaining_quantity || 0);
      if (item.is_serialized) {
        const unreturnedIds = (item.item_serials || [])
          .filter((s) => !s.is_returned)
          .map((s) => s.serial_number_id);
        next[item.id] = {
          qty: String(unreturnedIds.length),
          serialIds: unreturnedIds,
        };
      } else {
        next[item.id] = {
          qty: rem > 0 ? String(Number(rem.toFixed(3))) : '0',
          serialIds: [],
        };
      }
    }
    setSelections(next);
  };

  const estimatedRefund = useMemo(() => {
    if (!sale) return 0;
    const subtotalTiyin = toTiyin(sale.subtotal_amount);
    const totalTiyin = toTiyin(sale.total_amount);
    const alreadyRefundedTiyin = (sale.returns || []).reduce(
      (acc, r) => acc + toTiyin(r.refund_amount),
      0
    );
    const maxRefundable = Math.max(0, totalTiyin - alreadyRefundedTiyin);

    let grossTiyin = 0;
    let allReturned = true;

    for (const item of sale.items || []) {
      const sel = selections[item.id] || { qty: '0', serialIds: [] };
      const q = item.is_serialized ? sel.serialIds.length : Number(sel.qty || 0);
      const rem = Number(item.remaining_quantity || 0);
      if (q > 0) {
        grossTiyin += Math.round(q * toTiyin(item.unit_price));
      }
      if (q < rem - 1e-6) {
        allReturned = false;
      }
    }

    if (grossTiyin === 0) return 0;
    if (allReturned) return maxRefundable / 100;
    if (subtotalTiyin <= 0) return 0;
    const proportional = Math.round((grossTiyin * totalTiyin) / subtotalTiyin);
    return Math.min(proportional, maxRefundable) / 100;
  }, [sale, selections]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!sale) return;
    if (!reason.trim()) {
      toast.error('Qaytarish sababini kiriting');
      return;
    }

    const itemsPayload = [];
    for (const item of sale.items || []) {
      const sel = selections[item.id];
      if (!sel) continue;
      if (item.is_serialized) {
        if (sel.serialIds.length > 0) {
          itemsPayload.push({
            sale_item_id: item.id,
            quantity: String(sel.serialIds.length),
            serial_ids: sel.serialIds,
          });
        }
      } else {
        const q = Number(sel.qty || 0);
        if (q > 0) {
          itemsPayload.push({
            sale_item_id: item.id,
            quantity: String(sel.qty).trim(),
            serial_ids: [],
          });
        }
      }
    }

    if (itemsPayload.length === 0) {
      toast.error('Qaytarish uchun kamida 1 ta mahsulot tanlang');
      return;
    }

    setSubmitting(true);
    try {
      const updated = await returnCashSale(sale.id, {
        items: itemsPayload,
        refund_method: refundMethod,
        reason: reason.trim(),
      });
      toast.success(`Vozvrat muvaffaqiyatli rasmiylashtirildi (${sale.sale_number})`);
      onReturned?.(updated);
      onClose?.();
    } catch (err) {
      toast.error(parseApiError(err, 'Vozvrat bajarishda xatolik'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={sale ? `Tovarni qaytarish (Vozvrat) — ${sale.sale_number}` : 'Vozvrat'}
      maxWidth="max-w-2xl"
    >
      {loading || !sale ? (
        <div className="py-10 text-center text-sm text-slate-500">Yuklanmoqda...</div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
            <div>
              Ombor: <strong>{sale.warehouse_name}</strong> · Mijoz:{' '}
              <strong>{sale.customer_name}</strong>
            </div>
            <button
              type="button"
              onClick={selectAllRemaining}
              className="rounded border border-blue-200 bg-blue-50 px-2.5 py-1 font-medium text-blue-700 hover:bg-blue-100"
            >
              Hammasini tanlash
            </button>
          </div>

          <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
            {(sale.items || []).map((item) => {
              const remaining = Number(item.remaining_quantity || 0);
              const sel = selections[item.id] || { qty: '0', serialIds: [] };
              const disabled = remaining <= 0;

              return (
                <div
                  key={item.id}
                  className={`rounded-md border p-3 ${
                    disabled
                      ? 'border-slate-200 bg-slate-50 opacity-60'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-medium text-slate-900">
                        {item.product_name}
                      </div>
                      <div className="text-xs text-slate-500">
                        Sotilgan: {formatNumber(item.quantity)} {item.unit_short_name} ·
                        Qaytarilgan: {formatNumber(item.returned_quantity)} · Qolgan:{' '}
                        <strong className="text-slate-800">
                          {formatNumber(item.remaining_quantity)}
                        </strong>{' '}
                        · Narx: {formatMoney(item.unit_price)}
                      </div>
                    </div>

                    {!item.is_serialized && !disabled && (
                      <div className="flex items-center gap-2">
                        <label className="text-xs text-slate-600">Qaytarish:</label>
                        <FormattedNumberInput
                          allowDecimal={true}
                          min={0}
                          max={remaining}
                          value={sel.qty}
                          onChange={(val) => setItemQty(item.id, val)}
                          className="w-24 rounded-md border border-slate-300 px-2.5 py-1 text-sm text-right focus:border-blue-500 focus:outline-none"
                        />
                        <span className="text-xs text-slate-500">
                          {item.unit_short_name}
                        </span>
                      </div>
                    )}
                  </div>

                  {item.is_serialized && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {(item.item_serials || []).map((s) => {
                        const checked = sel.serialIds.includes(s.serial_number_id);
                        return (
                          <button
                            key={s.id}
                            type="button"
                            disabled={s.is_returned}
                            onClick={() => toggleSerial(item.id, s.serial_number_id)}
                            className={`inline-flex items-center gap-1.5 rounded border px-2 py-1 font-mono text-xs transition ${
                              s.is_returned
                                ? 'border-slate-200 bg-slate-100 text-slate-400 line-through cursor-not-allowed'
                                : checked
                                  ? 'border-blue-600 bg-blue-600 text-white'
                                  : 'border-slate-300 bg-white text-slate-700 hover:border-blue-400'
                            }`}
                          >
                            <span>{s.serial_number}</span>
                            {s.is_returned && (
                              <span className="font-sans text-[10px]">(qaytarilgan)</span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Qaytarish to&apos;lov usuli <span className="text-red-500">*</span>
              </label>
              <select
                value={refundMethod}
                onChange={(e) => setRefundMethod(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="rounded-md border border-indigo-200 bg-indigo-50 px-3 py-2 flex flex-col justify-center">
              <div className="text-[11px] text-indigo-700">
                Taxminiy qaytariladigan summa (chegirma ulushi bilan)
              </div>
              <div className="text-base font-bold text-indigo-900">
                {formatMoney(estimatedRefund)}
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Qaytarish sababi <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Masalan: Mijoz fikridan qaytdi / mahsulot mos kelmadi"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-3">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Bekor qilish
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{submitting ? 'Qaytarilmoqda...' : 'Vozvratni tasdiqlash'}</span>
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
