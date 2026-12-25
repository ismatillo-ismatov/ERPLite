import { useEffect, useMemo, useState } from 'react';
import { createManualCashTransaction } from '../../../api/finance';
import FormattedNumberInput from '../../../components/FormattedNumberInput';
import Modal from '../../../components/Modal';
import { useToast } from '../../../context/ToastContext';
import { formatMoney, parseApiError } from '../../../utils/format';
import { getCashboxBalanceByMethod, PAYMENT_METHODS } from '../financeConstants';

export default function ManualCashModal({
  isOpen,
  onClose,
  cashboxes,
  defaultBranchId,
  canViewAllBranches,
  onSuccess,
}) {
  const toast = useToast();
  const [branchId, setBranchId] = useState('');
  const [direction, setDirection] = useState('IN');
  const [method, setMethod] = useState('CASH');
  const [amount, setAmount] = useState('');
  const [reference, setReference] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const initialBranch =
      defaultBranchId || (cashboxes.length > 0 ? String(cashboxes[0].branch) : '');
    setBranchId(String(initialBranch));
    setDirection('IN');
    setMethod('CASH');
    setAmount('');
    setReference('');
    setDescription('');
  }, [isOpen, defaultBranchId, cashboxes]);

  const activeCashbox = useMemo(
    () => cashboxes.find((cb) => String(cb.branch) === String(branchId)) || cashboxes[0],
    [cashboxes, branchId]
  );

  const currentBalance = getCashboxBalanceByMethod(activeCashbox, method);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!amount || Number(amount) <= 0) {
      toast.error("Summa 0 dan katta bo'lishi kerak");
      return;
    }
    if (!description.trim()) {
      toast.error('Izoh kiritish majburiy');
      return;
    }
    if (canViewAllBranches && !branchId) {
      toast.error('Filialni tanlang');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        direction,
        method,
        amount,
        description: description.trim(),
        reference: reference.trim(),
      };
      if (branchId) payload.branch = Number(branchId);

      await createManualCashTransaction(payload);
      toast.success(
        direction === 'IN'
          ? "Qo'lda kirim muvaffaqiyatli qo'shildi"
          : "Qo'lda chiqim muvaffaqiyatli yozildi"
      );
      onSuccess?.();
      onClose?.();
    } catch (err) {
      toast.error(parseApiError(err, 'Kassa amaliyotini saqlashda xatolik'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Qo'lda kirim / chiqim">
      <form onSubmit={handleSubmit} className="space-y-4">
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
            Amaliyot turi <span className="text-red-500">*</span>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setDirection('IN')}
              className={`rounded-md border px-3 py-2 text-sm font-semibold transition ${
                direction === 'IN'
                  ? 'border-emerald-600 bg-emerald-50 text-emerald-700'
                  : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              + Kirim
            </button>
            <button
              type="button"
              onClick={() => setDirection('OUT')}
              className={`rounded-md border px-3 py-2 text-sm font-semibold transition ${
                direction === 'OUT'
                  ? 'border-red-600 bg-red-50 text-red-700'
                  : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              - Chiqim
            </button>
          </div>
        </div>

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
          {activeCashbox && (
            <p className="mt-1 text-xs text-slate-500">
              Joriy kassa qoldig&apos;i ({activeCashbox.branch_name}):{' '}
              <span className="font-semibold text-slate-800">
                {formatMoney(currentBalance)}
              </span>
            </p>
          )}
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Summa (so&apos;m) <span className="text-red-500">*</span>
          </label>
          <FormattedNumberInput
            value={amount}
            onChange={setAmount}
            allowDecimal
            min={0.01}
            required
            placeholder="Masalan: 500 000"
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-semibold focus:border-blue-500 focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Hujjat raqami / Reference (ixtiyoriy)
          </label>
          <input
            type="text"
            maxLength={100}
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            placeholder="Masalan: Kassa order №12"
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Izoh <span className="text-red-500">*</span>
          </label>
          <textarea
            rows={3}
            required
            maxLength={255}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Amaliyot sababi va tafsilotini kiriting..."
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
            className={`rounded-md px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 ${
              direction === 'IN'
                ? 'bg-emerald-600 hover:bg-emerald-700'
                : 'bg-red-600 hover:bg-red-700'
            }`}
          >
            {submitting
              ? 'Saqlanmoqda...'
              : direction === 'IN'
              ? 'Kirim qilish'
              : 'Chiqim qilish'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
