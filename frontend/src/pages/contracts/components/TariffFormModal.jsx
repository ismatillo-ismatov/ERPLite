import { useEffect, useState } from 'react';
import Modal from '../../../components/Modal';
import FormattedNumberInput from '../../../components/FormattedNumberInput';
import {
  createInstallmentTariff,
  updateInstallmentTariff,
} from '../../../api/contracts';
import { useToast } from '../../../context/ToastContext';
import { parseApiError } from '../../../utils/format';

export default function TariffFormModal({ isOpen, onClose, tariff, onSaved }) {
  const toast = useToast();
  const isEdit = Boolean(tariff?.id);
  const [name, setName] = useState('');
  const [months, setMonths] = useState('');
  const [markupPercentage, setMarkupPercentage] = useState('');
  const [description, setDescription] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (tariff) {
      setName(tariff.name || '');
      setMonths(String(tariff.months ?? ''));
      setMarkupPercentage(
        tariff.markup_percentage !== undefined && tariff.markup_percentage !== null
          ? String(Number(tariff.markup_percentage))
          : ''
      );
      setDescription(tariff.description || '');
      setIsActive(tariff.is_active ?? true);
    } else {
      setName('');
      setMonths('');
      setMarkupPercentage('');
      setDescription('');
      setIsActive(true);
    }
  }, [isOpen, tariff]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const cleanedName = name.trim();
    const parsedMonths = parseInt(months, 10);
    if (!cleanedName) {
      toast.error('Tarif nomini kiriting');
      return;
    }
    if (!parsedMonths || parsedMonths <= 0) {
      toast.error("Muddat (oylar soni) 0 dan katta bo'lishi kerak");
      return;
    }
    if (markupPercentage === '' || Number(markupPercentage) < 0) {
      toast.error("Ustama foizi 0 yoki undan katta bo'lishi kerak");
      return;
    }

    const payload = {
      name: cleanedName,
      months: parsedMonths,
      markup_percentage: String(markupPercentage).trim(),
      description: description.trim(),
      is_active: isActive,
    };

    setSubmitting(true);
    try {
      const saved = isEdit
        ? await updateInstallmentTariff(tariff.id, payload)
        : await createInstallmentTariff(payload);
      toast.success(isEdit ? 'Tarif yangilandi' : "Yangi tarif qo'shildi");
      onSaved?.(saved);
      onClose?.();
    } catch (err) {
      toast.error(parseApiError(err, 'Tarifni saqlashda xatolik'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEdit ? 'Tarifni tahrirlash' : 'Yangi nasiya tarifi'}
      maxWidth="max-w-md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Tarif nomi <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            required
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Masalan: 9 oylik"
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Muddat (oy) <span className="text-red-500">*</span>
            </label>
            <FormattedNumberInput
              value={months}
              onChange={setMonths}
              min={1}
              max={60}
              required
              placeholder="Masalan: 6"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-semibold focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Ustama foizi (%) <span className="text-red-500">*</span>
            </label>
            <FormattedNumberInput
              value={markupPercentage}
              onChange={setMarkupPercentage}
              allowDecimal
              min={0}
              max={500}
              required
              placeholder="Masalan: 24"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-semibold focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Tavsif (ixtiyoriy)
          </label>
          <input
            type="text"
            maxLength={255}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Qisqacha izoh..."
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
        </div>

        <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={isActive}
            onChange={(e) => setIsActive(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
          />
          <span>Faol tarif (yangi shartnomalarda ko&apos;rinadi)</span>
        </label>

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
            className="rounded-md bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {submitting ? 'Saqlanmoqda...' : isEdit ? 'Saqlash' : "Qo'shish"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
