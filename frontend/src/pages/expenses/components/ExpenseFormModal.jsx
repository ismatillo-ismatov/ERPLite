import { useEffect, useMemo, useState } from 'react';
import { createExpense } from '../../../api/finance';
import FormattedNumberInput from '../../../components/FormattedNumberInput';
import Modal from '../../../components/Modal';
import { useToast } from '../../../context/ToastContext';
import { formatMoney, parseApiError } from '../../../utils/format';
import { getCashboxBalanceByMethod, PAYMENT_METHODS } from '../../finance/financeConstants';

function getTodayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export default function ExpenseFormModal({
  isOpen,
  onClose,
  branches,
  cashboxes,
  categories,
  defaultBranchId,
  canViewAllBranches,
  onCreated,
}) {
  const toast = useToast();
  const activeCategories = useMemo(
    () => categories.filter((c) => c.is_active),
    [categories]
  );

  const [branchId, setBranchId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [method, setMethod] = useState('CASH');
  const [amount, setAmount] = useState('');
  const [expenseDate, setExpenseDate] = useState(getTodayIso);
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const initialBranch =
      defaultBranchId ||
      (branches.length > 0 ? String(branches[0].id) : '') ||
      (cashboxes.length > 0 ? String(cashboxes[0].branch) : '');
    setBranchId(String(initialBranch));
    setCategoryId(activeCategories.length > 0 ? String(activeCategories[0].id) : '');
    setMethod('CASH');
    setAmount('');
    setExpenseDate(getTodayIso());
    setDescription('');
  }, [isOpen, defaultBranchId, branches, cashboxes, activeCategories]);

  const activeCashbox = useMemo(
    () => cashboxes.find((cb) => String(cb.branch) === String(branchId)) || cashboxes[0],
    [cashboxes, branchId]
  );

  const currentBalance = activeCashbox
    ? getCashboxBalanceByMethod(activeCashbox, method)
    : null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!categoryId) {
      toast.error('Xarajat kategoriyasini tanlang');
      return;
    }
    if (!amount || Number(amount) <= 0) {
      toast.error("Xarajat summasi 0 dan katta bo'lishi kerak");
      return;
    }
    if (!description.trim()) {
      toast.error('Xarajat tavsifini kiriting');
      return;
    }
    if (canViewAllBranches && !branchId) {
      toast.error('Filialni tanlang');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        category: Number(categoryId),
        method,
        amount,
        expense_date: expenseDate || undefined,
        description: description.trim(),
      };
      if (branchId) payload.branch = Number(branchId);

      await createExpense(payload);
      toast.success('Xarajat muvaffaqiyatli kiritildi va kassadan yechildi');
      onCreated?.();
      onClose?.();
    } catch (err) {
      toast.error(parseApiError(err, 'Xarajat kiritishda xatolik'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Yangi xarajat kiritish">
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
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Kategoriya <span className="text-red-500">*</span>
          </label>
          <select
            required
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
          >
            <option value="">Kategoriyani tanlang</option>
            {activeCategories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Xarajat sanasi <span className="text-red-500">*</span>
            </label>
            <input
              type="date"
              required
              value={expenseDate}
              onChange={(e) => setExpenseDate(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            />
          </div>
        </div>

        {currentBalance !== null && (
          <div className="flex items-center justify-between rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs">
            <span className="text-blue-800">
              Joriy kassa qoldig&apos;i ({activeCashbox.branch_name} —{' '}
              {PAYMENT_METHODS.find((m) => m.value === method)?.shortLabel}):
            </span>
            <span className="font-bold text-blue-900">{formatMoney(currentBalance)}</span>
          </div>
        )}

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
            placeholder="Masalan: 150 000"
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-semibold focus:border-blue-500 focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Tavsif <span className="text-red-500">*</span>
          </label>
          <textarea
            rows={3}
            required
            maxLength={255}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Xarajat nima uchun qilinganini yozing..."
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
            className="rounded-md bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {submitting ? 'Saqlanmoqda...' : 'Xarajatni saqlash'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
