import { useEffect, useState } from 'react';
import { cancelExpense } from '../../../api/finance';
import Modal from '../../../components/Modal';
import { useToast } from '../../../context/ToastContext';
import { formatMoney, parseApiError } from '../../../utils/format';

export default function CancelExpenseModal({ isOpen, expense, onClose, onCancelled }) {
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) setReason('');
  }, [isOpen]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!reason.trim()) {
      toast.error('Bekor qilish sababini kiriting');
      return;
    }

    setSubmitting(true);
    try {
      await cancelExpense(expense.id, { reason: reason.trim() });
      toast.success(
        `Xarajat ${expense.expense_number} bekor qilindi va mablag' kassaga qaytarildi`
      );
      onCancelled?.();
      onClose?.();
    } catch (err) {
      toast.error(parseApiError(err, 'Xarajatni bekor qilishda xatolik'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Xarajatni bekor qilish">
      {expense && (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            Xarajat bekor qilinganda {formatMoney(expense.amount)} ({expense.method_display})
            avtomatik ravishda filial kassasiga qaytariladi.
          </div>

          <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs space-y-1">
            <div className="flex justify-between">
              <span className="text-slate-500">Hujjat:</span>
              <span className="font-mono font-semibold text-slate-800">
                {expense.expense_number}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Kategoriya:</span>
              <span className="font-medium text-slate-800">{expense.category_name}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Summa:</span>
              <span className="font-bold text-red-600">{formatMoney(expense.amount)}</span>
            </div>
            <div className="text-slate-600 pt-1 border-t border-slate-200">
              {expense.description}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Bekor qilish sababi <span className="text-red-500">*</span>
            </label>
            <textarea
              rows={3}
              required
              maxLength={255}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Masalan: Xato summa kiritilgan"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Yopish
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-md bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
            >
              {submitting ? 'Bekor qilinmoqda...' : 'Xarajatni bekor qilish'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
