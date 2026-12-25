import { useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import Modal from '../../../components/Modal';
import FormattedNumberInput from '../../../components/FormattedNumberInput';
import { cancelContract } from '../../../api/contracts';
import { useToast } from '../../../context/ToastContext';
import { formatMoney, formatNumber, parseApiError } from '../../../utils/format';
import {
  fromTiyinToDecimalString,
  fromTiyinToInputString,
  PAYMENT_METHODS,
  toTiyin,
} from './contractConstants';

export default function CancelContractModal({ isOpen, onClose, contract, onSuccess }) {
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [refundAmount, setRefundAmount] = useState('');
  const [refundMethod, setRefundMethod] = useState('CASH');
  const [submitting, setSubmitting] = useState(false);

  const paidTiyin = toTiyin(contract?.paid_amount);

  useEffect(() => {
    if (!isOpen || !contract) return;
    setReason('');
    setRefundAmount(paidTiyin > 0 ? fromTiyinToInputString(paidTiyin) : '0');
    setRefundMethod('CASH');
  }, [isOpen, contract, paidTiyin]);

  const refundTiyin = toTiyin(refundAmount);
  const invalidRefund = refundTiyin < 0 || refundTiyin > paidTiyin;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!contract) return;
    if (!reason.trim()) {
      toast.error('Bekor qilish sababini kiriting');
      return;
    }
    if (invalidRefund) {
      toast.error(
        `Qaytarish summasi 0 dan ${formatMoney(contract.paid_amount)} gacha bo'lishi kerak`
      );
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        reason: reason.trim(),
        refund_method: refundMethod,
      };
      if (paidTiyin > 0) {
        payload.refund_amount = fromTiyinToDecimalString(refundTiyin);
      } else {
        payload.refund_amount = '0.00';
      }

      const updated = await cancelContract(contract.id, payload);
      toast.success(
        `Shartnoma ${updated.contract_number} bekor qilindi va tovarlar omborga qaytarildi`
      );
      onSuccess?.(updated);
      onClose?.();
    } catch (err) {
      toast.error(parseApiError(err, 'Shartnomani bekor qilishda xatolik'));
    } finally {
      setSubmitting(false);
    }
  };

  if (!contract) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Shartnomani bekor qilish — ${contract.contract_number}`}
      maxWidth="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex items-start gap-2.5 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-900">
          <AlertTriangle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
          <div>
            <div className="font-semibold">
              Diqqat! Bu amal ortga qaytarilmaydi.
            </div>
            <p className="mt-0.5 text-red-800">
              Shartnomadagi barcha tovarlar va IMEI lar{' '}
              <strong>{contract.warehouse_name}</strong> omboriga{' '}
              <strong>IN_STOCK</strong> holatida qaytariladi.
            </p>
          </div>
        </div>

        {/* Items returning to warehouse */}
        {contract.items?.length > 0 && (
          <div className="rounded-md border border-slate-200 bg-slate-50 p-3 space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Omborga qaytadigan tovarlar
            </div>
            <ul className="space-y-1 text-xs text-slate-800">
              {contract.items.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {item.product_name}{' '}
                    <span className="text-slate-500">
                      ({formatNumber(item.quantity)} {item.unit_short_name})
                    </span>
                  </span>
                  {item.item_serials?.length > 0 && (
                    <span className="font-mono text-[11px] text-slate-600">
                      {item.item_serials.map((s) => s.serial_number).join(', ')}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Bekor qilish sababi <span className="text-red-500">*</span>
          </label>
          <textarea
            rows={2}
            required
            maxLength={255}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Masalan: Mijoz shartnomani bekor qilishni so'radi..."
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-red-500 focus:outline-none focus:ring-1 focus:ring-red-500"
          />
        </div>

        {paidTiyin > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Mijozga qaytariladigan summa (maks: {formatMoney(contract.paid_amount)})
              </label>
              <FormattedNumberInput
                value={refundAmount}
                onChange={setRefundAmount}
                allowDecimal
                min={0}
                max={paidTiyin / 100}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-semibold focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
              {invalidRefund && (
                <p className="mt-1 text-[11px] text-red-600">
                  Summa 0 dan {formatMoney(contract.paid_amount)} gacha bo&apos;lishi kerak
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Qaytarish usuli
              </label>
              <select
                value={refundMethod}
                onChange={(e) => setRefundMethod(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        ) : (
          <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
            Ushbu shartnoma bo&apos;yicha hozircha to&apos;lov qilinmagan (0 so&apos;m), qaytarish
            to&apos;lovi yaratilmaydi.
          </div>
        )}

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-3">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Yopish
          </button>
          <button
            type="submit"
            disabled={submitting || !reason.trim() || invalidRefund}
            className="rounded-md bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
          >
            {submitting ? 'Bekor qilinmoqda...' : 'Shartnomani bekor qilish'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
