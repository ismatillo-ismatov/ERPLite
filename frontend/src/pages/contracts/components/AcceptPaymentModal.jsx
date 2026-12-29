import { useEffect, useMemo, useState } from 'react';
import { CreditCard, Plus, Trash2 } from 'lucide-react';
import Modal from '../../../components/Modal';
import FormattedNumberInput from '../../../components/FormattedNumberInput';
import { acceptContractPayment } from '../../../api/contracts';
import { useToast } from '../../../context/ToastContext';
import { formatMoney, parseApiError } from '../../../utils/format';
import {
  fromTiyinToDecimalString,
  fromTiyinToInputString,
  PAYMENT_METHODS,
  toTiyin,
} from './contractConstants';

function createPaymentRow(method = 'CASH', amount = '') {
  return {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    method,
    amount,
    reference: '',
  };
}

export default function AcceptPaymentModal({ isOpen, onClose, contract, onSuccess }) {
  const toast = useToast();
  const [payments, setPayments] = useState(() => [createPaymentRow('CASH', '')]);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const remainingTiyin = toTiyin(contract?.remaining_amount);
  const nextDueTiyin = toTiyin(contract?.next_due_amount);

  useEffect(() => {
    if (!isOpen || !contract) return;
    const defaultFill = nextDueTiyin > 0 ? fromTiyinToInputString(nextDueTiyin) : '';
    setPayments([createPaymentRow('CASH', defaultFill)]);
    setNote('');
  }, [isOpen, contract, nextDueTiyin]);

  const incomingTiyin = useMemo(
    () => payments.reduce((acc, p) => acc + Math.max(0, toTiyin(p.amount)), 0),
    [payments]
  );

  const exceedsRemaining = incomingTiyin > remainingTiyin;
  const afterRemainingTiyin = Math.max(0, remainingTiyin - incomingTiyin);

  const handleQuickFill = (targetTiyin) => {
    if (targetTiyin <= 0) return;
    const method = payments[0]?.method || 'CASH';
    setPayments([createPaymentRow(method, fromTiyinToInputString(targetTiyin))]);
  };

  const handleAddRow = () => {
    const used = new Set(payments.map((p) => p.method));
    const nextMethod =
      PAYMENT_METHODS.find((m) => !used.has(m.value))?.value || 'CARD';
    setPayments((prev) => [...prev, createPaymentRow(nextMethod, '')]);
  };

  const updateRow = (key, patch) => {
    setPayments((prev) => prev.map((p) => (p.key === key ? { ...p, ...patch } : p)));
  };

  const removeRow = (key) => {
    if (payments.length <= 1) return;
    setPayments((prev) => prev.filter((p) => p.key !== key));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!contract) return;

    const validRows = payments
      .filter((p) => toTiyin(p.amount) > 0)
      .map((p) => ({
        method: p.method,
        amount: fromTiyinToDecimalString(toTiyin(p.amount)),
        reference: (p.reference || '').trim(),
      }));

    if (validRows.length === 0) {
      toast.error("Kamida 1 ta to'lov summasini kiriting");
      return;
    }
    if (exceedsRemaining) {
      toast.error(
        `To'lov summasi qolgan qarzdan (${formatMoney(contract.remaining_amount)}) oshib ketdi`
      );
      return;
    }

    setSubmitting(true);
    const prevPaymentIds = new Set((contract.payments || []).map((p) => p.id));
    try {
      const updated = await acceptContractPayment(contract.id, {
        payments: validRows,
        note: note.trim(),
      });
      const addedPayments = (updated.payments || []).filter(
        (p) => !prevPaymentIds.has(p.id)
      );
      const receiptPayments =
        addedPayments.length > 0
          ? addedPayments
          : (updated.payments || []).slice(-validRows.length);
      toast.success(
        updated.status === 'COMPLETED'
          ? `Shartnoma ${updated.contract_number} to'liq yopildi!`
          : `To'lov muvaffaqiyatli qabul qilindi`
      );
      onSuccess?.(updated, receiptPayments);
      onClose?.();
    } catch (err) {
      toast.error(parseApiError(err, "To'lovni qabul qilishda xatolik"));
    } finally {
      setSubmitting(false);
    }
  };

  if (!contract) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`To'lov qabul qilish — ${contract.contract_number}`}
      maxWidth="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Contract debt info */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 rounded-md border border-slate-200 bg-slate-50 p-3 text-xs">
          <div>
            <div className="text-slate-500">Mijoz</div>
            <div className="font-semibold text-slate-900 truncate">
              {contract.customer_name}
            </div>
          </div>
          <div>
            <div className="text-slate-500">Keyingi oylik qoldig&apos;i</div>
            <div className="font-semibold text-blue-700">
              {contract.next_due_amount ? formatMoney(contract.next_due_amount) : '—'}
            </div>
          </div>
          <div>
            <div className="text-slate-500">Jami qolgan qarz</div>
            <div className="font-bold text-slate-900">
              {formatMoney(contract.remaining_amount)}
            </div>
          </div>
        </div>

        {/* Quick fill buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {nextDueTiyin > 0 && (
            <button
              type="button"
              onClick={() => handleQuickFill(nextDueTiyin)}
              className="rounded-md border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
            >
              Keyingi oylikni to&apos;ldirish ({formatMoney(contract.next_due_amount)})
            </button>
          )}
          {remainingTiyin > 0 && (
            <button
              type="button"
              onClick={() => handleQuickFill(remainingTiyin)}
              className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
            >
              To&apos;liq yopish ({formatMoney(contract.remaining_amount)})
            </button>
          )}
        </div>

        {/* Split payment rows */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5">
              <CreditCard className="h-3.5 w-3.5 text-slate-500" />
              <span>To&apos;lov usullari (Aralash to&apos;lov)</span>
            </label>
            <button
              type="button"
              onClick={handleAddRow}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Usul qo&apos;shish</span>
            </button>
          </div>

          <div className="space-y-2">
            {payments.map((row) => (
              <div
                key={row.key}
                className="grid grid-cols-1 sm:grid-cols-12 gap-2 rounded-md border border-slate-200 bg-white p-2.5"
              >
                <div className="sm:col-span-4">
                  <select
                    value={row.method}
                    onChange={(e) => updateRow(row.key, { method: e.target.value })}
                    className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-4">
                  <FormattedNumberInput
                    value={row.amount}
                    onChange={(val) => updateRow(row.key, { amount: val })}
                    allowDecimal
                    min={0}
                    placeholder="Summa (so'm)"
                    className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                </div>
                <div className="sm:col-span-3">
                  <input
                    type="text"
                    value={row.reference}
                    onChange={(e) => updateRow(row.key, { reference: e.target.value })}
                    placeholder="Chek / Tranzaksiya"
                    className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                </div>
                <div className="sm:col-span-1 flex items-center justify-end">
                  <button
                    type="button"
                    disabled={payments.length <= 1}
                    onClick={() => removeRow(row.key)}
                    className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-30"
                    title="Qatorni o'chirish"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Summary & validation */}
        <div
          className={`rounded-md border px-3 py-2.5 text-xs space-y-1 ${
            exceedsRemaining
              ? 'border-red-300 bg-red-50 text-red-800'
              : 'border-slate-200 bg-slate-50 text-slate-700'
          }`}
        >
          <div className="flex items-center justify-between">
            <span>Qabul qilinayotgan summa:</span>
            <strong className="text-sm">{formatMoney(incomingTiyin / 100)}</strong>
          </div>
          {exceedsRemaining ? (
            <div className="font-semibold text-red-700">
              Xatolik: To&apos;lov summasi qolgan qarzdan oshib ketdi! (Penya hisoblanmaydi)
            </div>
          ) : (
            <div className="flex items-center justify-between text-slate-600">
              <span>To&apos;lovdan keyingi qoldiq qarz:</span>
              <strong
                className={afterRemainingTiyin === 0 ? 'text-emerald-700' : 'text-slate-900'}
              >
                {formatMoney(afterRemainingTiyin / 100)}
                {afterRemainingTiyin === 0 && incomingTiyin > 0 ? ' (Yopiladi)' : ''}
              </strong>
            </div>
          )}
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Izoh (ixtiyoriy)
          </label>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={255}
            placeholder="Masalan: Aprel oyi to'lovi..."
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
            disabled={submitting || incomingTiyin <= 0 || exceedsRemaining}
            className="rounded-md bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {submitting ? 'Saqlanmoqda...' : "To'lovni tasdiqlash"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
