import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, AlertTriangle } from 'lucide-react';
import Modal from '../../../components/Modal';
import FormattedNumberInput from '../../../components/FormattedNumberInput';
import { createMarkupCategory, updateMarkupCategory } from '../../../api/pricing';
import { parseApiError } from '../../../utils/format';

export default function MarkupCategoryModal({
  isOpen,
  onClose,
  markupCategory = null,
  onSuccess,
}) {
  const isEditing = Boolean(markupCategory);

  const [name, setName] = useState('');
  const [percentage, setPercentage] = useState('');
  const [description, setDescription] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    if (markupCategory) {
      setName(markupCategory.name || '');
      setPercentage(
        markupCategory.percentage !== undefined && markupCategory.percentage !== null
          ? String(Number(markupCategory.percentage))
          : ''
      );
      setDescription(markupCategory.description || '');
      setIsActive(Boolean(markupCategory.is_active));
    } else {
      setName('');
      setPercentage('');
      setDescription('');
      setIsActive(true);
    }
    setFormError('');
  }, [isOpen, markupCategory]);

  const isPercentageChanged = useMemo(() => {
    if (!isEditing || !markupCategory) return false;
    const orig = Number(markupCategory.percentage);
    const next = Number(percentage);
    if (percentage === '' || Number.isNaN(next)) return false;
    return orig !== next;
  }, [isEditing, markupCategory, percentage]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');

    const cleanedName = name.trim();
    const cleanedPct = String(percentage).trim();

    if (!cleanedName) {
      setFormError('Toifa nomi kiritilishi shart');
      return;
    }
    if (cleanedPct === '' || Number.isNaN(Number(cleanedPct)) || Number(cleanedPct) < 0) {
      setFormError("Ustama foizi 0 yoki undan katta bo'lishi kerak");
      return;
    }

    const payload = {
      name: cleanedName,
      percentage: cleanedPct,
      description: description.trim(),
      is_active: isActive,
    };

    setSubmitting(true);
    try {
      const saved = isEditing
        ? await updateMarkupCategory(markupCategory.id, payload)
        : await createMarkupCategory(payload);
      onSuccess?.(saved, isEditing, isPercentageChanged);
      onClose?.();
    } catch (err) {
      setFormError(parseApiError(err, 'Ustama toifasini saqlashda xatolik'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? 'Ustama toifasini tahrirlash' : 'Yangi ustama toifasi'}
      maxWidth="max-w-md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Toifa nomi <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            maxLength={50}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Masalan: A, B, D, VIP..."
            disabled={submitting}
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            required
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Ustama foizi (%) <span className="text-red-500">*</span>
          </label>
          <FormattedNumberInput
            allowDecimal={true}
            min={0}
            max={9999.99}
            value={percentage}
            onChange={setPercentage}
            placeholder="Masalan: 10"
            disabled={submitting}
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            required
          />
        </div>

        {isPercentageChanged && (
          <div className="flex items-start gap-2.5 rounded-md border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
            <span>
              Bu toifaga biriktirilgan barcha mahsulotlar narxi avtomatik qayta hisoblanadi
            </span>
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Tavsif</label>
          <input
            type="text"
            maxLength={255}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Qisqacha izoh..."
            disabled={submitting}
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
        </div>

        <div className="pt-1">
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              disabled={submitting}
              className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span>Faol</span>
          </label>
        </div>

        {formError && (
          <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
            <span>{formError}</span>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-3">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Bekor qilish
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {submitting ? 'Saqlanmoqda...' : 'Saqlash'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
