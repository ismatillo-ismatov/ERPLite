import { useEffect, useState } from 'react';
import { ShieldAlert, ShieldCheck } from 'lucide-react';
import Modal from '../../../components/Modal';
import { toggleCustomerBlacklist } from '../../../api/customers';
import { useToast } from '../../../context/ToastContext';
import { parseApiError } from '../../../utils/format';

export default function BlacklistModal({ isOpen, onClose, customer, onUpdated }) {
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const isCurrentlyBlacklisted = Boolean(customer?.is_blacklisted);
  const targetState = !isCurrentlyBlacklisted;

  useEffect(() => {
    if (isOpen) {
      setReason('');
    }
  }, [isOpen, customer]);

  if (!customer) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (targetState && !reason.trim()) {
      toast.error("Qora ro'yxatga kiritish sababini kiriting");
      return;
    }

    setSubmitting(true);
    try {
      const updated = await toggleCustomerBlacklist(customer.id, {
        is_blacklisted: targetState,
        reason: targetState ? reason.trim() : '',
      });
      toast.success(
        targetState
          ? "Mijoz qora ro'yxatga kiritildi"
          : "Mijoz qora ro'yxatdan chiqarildi"
      );
      onUpdated?.(updated);
      onClose?.();
    } catch (err) {
      toast.error(parseApiError(err, "Holatni o'zgartirishda xatolik"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        targetState
          ? "Mijozni qora ro'yxatga kiritish"
          : "Mijozni qora ro'yxatdan chiqarish"
      }
      maxWidth="max-w-md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div
          className={`flex items-start gap-3 rounded-lg border p-3 text-xs ${
            targetState
              ? 'border-red-200 bg-red-50 text-red-800'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          {targetState ? (
            <ShieldAlert className="h-5 w-5 shrink-0 text-red-600 mt-0.5" />
          ) : (
            <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-600 mt-0.5" />
          )}
          <div>
            <div className="font-semibold">
              {customer.full_name} ({customer.phone})
            </div>
            {targetState ? (
              <p className="mt-1">
                Qora ro&apos;yxatdagi mijozlarga kelgusida nasiya shartnomasi tuzilmaydi,
                naqd savdoda esa ogohlantirish chiqadi.
              </p>
            ) : (
              <p className="mt-1">
                Joriy sabab: <span className="font-medium">{customer.blacklist_reason || '—'}</span>
              </p>
            )}
          </div>
        </div>

        {targetState && (
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Sababi <span className="text-red-500">*</span>
            </label>
            <textarea
              rows={3}
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Masalan: Oldingi qarzdorlikni o'z vaqtida to'lamagan"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-red-500 focus:outline-none focus:ring-1 focus:ring-red-500"
            />
          </div>
        )}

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
            className={`rounded-md px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 ${
              targetState
                ? 'bg-red-600 hover:bg-red-700'
                : 'bg-emerald-600 hover:bg-emerald-700'
            }`}
          >
            {submitting
              ? 'Bajarilmoqda...'
              : targetState
                ? "Qora ro'yxatga kiritish"
                : "Qora ro'yxatdan chiqarish"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
