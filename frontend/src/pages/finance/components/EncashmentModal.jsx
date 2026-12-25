import { useEffect, useMemo, useState } from 'react';
import { createEncashment } from '../../../api/finance';
import FormattedNumberInput from '../../../components/FormattedNumberInput';
import Modal from '../../../components/Modal';
import { useToast } from '../../../context/ToastContext';
import { formatMoney, parseApiError } from '../../../utils/format';
import {
  getCashboxBalanceByMethod,
  getPendingEncashmentByMethod,
  PAYMENT_METHODS,
} from '../financeConstants';

export default function EncashmentModal({
  isOpen,
  onClose,
  cashboxes,
  defaultBranchId,
  canViewAllBranches,
  onSuccess,
}) {
  const toast = useToast();
  const [branchId, setBranchId] = useState('');
  const [method, setMethod] = useState('CASH');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const initialBranch =
      defaultBranchId || (cashboxes.length > 0 ? String(cashboxes[0].branch) : '');
    setBranchId(String(initialBranch));
    setMethod('CASH');
    setAmount('');
    setNote('');
  }, [isOpen, defaultBranchId, cashboxes]);

  const activeCashbox = useMemo(
    () => cashboxes.find((cb) => String(cb.branch) === String(branchId)) || cashboxes[0],
    [cashboxes, branchId]
  );

  const currentBalance = getCashboxBalanceByMethod(activeCashbox, method);
  const pendingAmount = getPendingEncashmentByMethod(activeCashbox, method);
  const availableAmount = Math.max(0, currentBalance - pendingAmount);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!amount || Number(amount) <= 0) {
      toast.error("Inkassatsiya summasi 0 dan katta bo'lishi kerak");
      return;
    }
    if (canViewAllBranches && !branchId) {
      toast.error('Filialni tanlang');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        method,
        amount,
        note: note.trim(),
      };
      if (branchId) payload.branch = Number(branchId);

      await createEncashment(payload);
      toast.success("Inkassatsiya so'rovi yuborildi (Buxgalter/Admin tasdig'ini kutmoqda)");
      onSuccess?.();
      onClose?.();
    } catch (err) {
      toast.error(parseApiError(err, 'Inkassatsiya yuborishda xatolik'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Inkassatsiya yuborish">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          Inkassatsiya yuborilganda kassa balansi darhol yechilmaydi. Buxgalter yoki Admin
          &quot;Qabul qildim&quot; tugmasini bosgandan so&apos;ng balansdan yechiladi.
        </div>

        {canViewAllBranches && (
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Filial <span className="text-red-500">*</span>
            </label>
            <select
              required
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            >
              <option value="">Filialni tanlang</option>
              {cashboxes.map((cb) => (
                <option key={cb.branch} value={cb.branch}>
                  {cb.branch_name}
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            To&apos;lov usuli <span className="text-red-500">*</span>
          </label>
          <select
            value={method}
            onChange={(e) => setMethod(e.target.value)}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
          >
            {PAYMENT_METHODS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        </div>

        {activeCashbox && (
          <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs space-y-1">
            <div className="flex justify-between">
              <span className="text-slate-500">Joriy kassa qoldig&apos;i:</span>
              <span className="font-semibold text-slate-800">
                {formatMoney(currentBalance)}
              </span>
            </div>
            {pendingAmount > 0 && (
              <div className="flex justify-between">
                <span className="text-amber-700">Tasdiq kutilayotgan inkassatsiya:</span>
                <span className="font-semibold text-amber-800">
                  {formatMoney(pendingAmount)}
                </span>
              </div>
            )}
            <div className="flex justify-between border-t border-slate-200 pt-1">
              <span className="font-medium text-slate-700">Yuborish mumkin:</span>
              <button
                type="button"
                onClick={() => availableAmount > 0 && setAmount(String(availableAmount))}
                className="font-bold text-blue-700 hover:underline"
              >
                {formatMoney(availableAmount)}
              </button>
            </div>
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Inkassatsiya summasi (so&apos;m) <span className="text-red-500">*</span>
          </label>
          <FormattedNumberInput
            value={amount}
            onChange={setAmount}
            allowDecimal
            min={0.01}
            required
            placeholder="Summani kiriting"
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-semibold focus:border-blue-500 focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Izoh (ixtiyoriy)
          </label>
          <textarea
            rows={2}
            maxLength={255}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Masalan: Kunlik tushum topshirildi"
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
            className="rounded-md bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
          >
            {submitting ? 'Yuborilmoqda...' : 'Inkassatsiya yuborish'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
