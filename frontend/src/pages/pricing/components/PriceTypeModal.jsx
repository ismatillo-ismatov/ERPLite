import { useEffect, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import Modal from '../../../components/Modal';
import { createPriceType, updatePriceType } from '../../../api/pricing';
import { parseApiError } from '../../../utils/format';

export default function PriceTypeModal({ isOpen, onClose, priceType = null, onSuccess }) {
  const isEditing = Boolean(priceType);

  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [isDefault, setIsDefault] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    if (priceType) {
      setName(priceType.name || '');
      setCode(priceType.code || '');
      setDescription(priceType.description || '');
      setIsDefault(Boolean(priceType.is_default));
      setIsActive(Boolean(priceType.is_active));
    } else {
      setName('');
      setCode('');
      setDescription('');
      setIsDefault(false);
      setIsActive(true);
    }
    setFormError('');
  }, [isOpen, priceType]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');

    const payload = {
      name: name.trim(),
      code: code.trim().toUpperCase().replace(/\s+/g, '_'),
      description: description.trim(),
      is_default: isDefault,
      is_active: isActive,
    };

    if (!payload.name || !payload.code) {
      setFormError('Nomi va kodi kiritilishi shart');
      return;
    }

    setSubmitting(true);
    try {
      const saved = isEditing
        ? await updatePriceType(priceType.id, payload)
        : await createPriceType(payload);
      onSuccess?.(saved, isEditing);
      onClose?.();
    } catch (err) {
      setFormError(parseApiError(err, 'Narx turini saqlashda xatolik'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? 'Narx turini tahrirlash' : 'Yangi narx turi'}
      maxWidth="max-w-md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Nomi <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Masalan: Korporativ"
            disabled={submitting}
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            required
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Kodi <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            maxLength={50}
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="Masalan: CORPORATE"
            disabled={submitting}
            className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            required
          />
        </div>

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

        <div className="flex flex-col gap-2 pt-1">
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={isDefault}
              onChange={(e) => setIsDefault(e.target.checked)}
              disabled={submitting}
              className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span>Asosiy narx turi (default)</span>
          </label>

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
