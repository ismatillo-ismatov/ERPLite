import { useEffect, useState } from 'react';
import Modal from '../../../components/Modal';
import { rejectCashSaleDiscount } from '../../../api/sales';
import { useToast } from '../../../context/ToastContext';
import { formatMoney, parseApiError } from '../../../utils/format';

export default function RejectDiscountModal({ isOpen, onClose, sale, onRejected }) {
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) setReason('');
  }, [isOpen, sale]);

  if (!sale) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!reason.trim()) {
      toast.error('Rad etish sababini kiriting');
      return;
    }
    setSubmitting(true);
    try {
      const updated = await rejectCashSaleDiscount(sale.id, { reason: reason.trim() });
      toast.success(`Savdo ${sale.sale_number} rad etildi`);
      onRejected?.(updated);
      onClose?.();
    } catch (err) {
      toast.error(parseApiError(err, 'Savdoni rad etishda xatolik'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Chegirmani rad etish — ${sale.sale_number}`}
      maxWidth="max-w-md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs space-y-1">
          <div>
            Mijoz: <strong className="text-slate-900">{sale.customer_name}</strong>
          </div>
          <div>
            Chegirma:{' '}
            <strong className="text-amber-700">{formatMoney(sale.discount_amount)}</strong>
            {sale.discount_reason ? ` (${sale.discount_reason})` : ''}
          </div>
          <div>
            Jami summa: <strong className="text-slate-900">{formatMoney(sale.total_amount)}</strong>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Rad etish sababi <span className="text-red-500">*</span>
          </label>
          <textarea
            rows={3}
            required
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Masalan: Chegirma me'yordan ortiq"
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-red-500 focus:outline-none focus:ring-1 focus:ring-red-500"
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
            className="rounded-md bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
          >
            {submitting ? 'Rad etilmoqda...' : 'Rad etish'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
