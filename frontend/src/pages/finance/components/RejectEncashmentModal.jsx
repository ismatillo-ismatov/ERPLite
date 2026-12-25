import { useEffect, useState } from 'react';
import { rejectEncashment } from '../../../api/finance';
import Modal from '../../../components/Modal';
import { useToast } from '../../../context/ToastContext';
import { formatMoney, parseApiError } from '../../../utils/format';

export default function RejectEncashmentModal({
  isOpen,
  encashment,
  onClose,
  onRejected,
}) {
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) setReason('');
  }, [isOpen]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!reason.trim()) {
      toast.error('Rad etish sababini kiriting');
      return;
    }

    setSubmitting(true);
    try {
      await rejectEncashment(encashment.id, { reason: reason.trim() });
      toast.success(`Inkassatsiya ${encashment.encashment_number} rad etildi`);
      onRejected?.();
      onClose?.();
    } catch (err) {
      toast.error(parseApiError(err, 'Inkassatsiyani rad etishda xatolik'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Inkassatsiyani rad etish">
      {encashment && (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs space-y-1">
            <div className="flex justify-between">
              <span className="text-slate-500">Hujjat:</span>
              <span className="font-mono font-semibold text-slate-800">
                {encashment.encashment_number}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Filial:</span>
              <span className="font-medium text-slate-800">{encashment.branch_name}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Summa:</span>
              <span className="font-bold text-slate-900">
                {formatMoney(encashment.amount)} ({encashment.method_display})
              </span>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Rad etish sababi <span className="text-red-500">*</span>
            </label>
            <textarea
              rows={3}
              required
              maxLength={255}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Masalan: Summa noto'g'ri kiritilgan yoki pul yetib kelmadi"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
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
              className="rounded-md bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
            >
              {submitting ? 'Saqlanmoqda...' : 'Rad etish'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
