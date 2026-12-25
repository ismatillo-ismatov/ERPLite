import { useEffect, useState } from 'react';
import { createExpenseCategory, updateExpenseCategory } from '../../../api/finance';
import Modal from '../../../components/Modal';
import { useToast } from '../../../context/ToastContext';
import { parseApiError } from '../../../utils/format';

export default function ExpenseCategoryModal({ isOpen, onClose, category, onSaved }) {
  const toast = useToast();
  const isEdit = Boolean(category);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (category) {
      setName(category.name || '');
      setDescription(category.description || '');
      setIsActive(Boolean(category.is_active));
    } else {
      setName('');
      setDescription('');
      setIsActive(true);
    }
  }, [isOpen, category]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error('Kategoriya nomini kiriting');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        name: name.trim(),
        description: description.trim(),
        is_active: isActive,
      };
      if (isEdit) {
        await updateExpenseCategory(category.id, payload);
        toast.success('Kategoriya yangilandi');
      } else {
        await createExpenseCategory(payload);
        toast.success('Yangi kategoriya yaratildi');
      }
      onSaved?.();
      onClose?.();
    } catch (err) {
      toast.error(parseApiError(err, 'Kategoriyani saqlashda xatolik'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEdit ? 'Kategoriyani tahrirlash' : 'Yangi xarajat kategoriyasi'}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Nomi <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            required
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Masalan: Ijara"
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Tavsif (ixtiyoriy)
          </label>
          <textarea
            rows={2}
            maxLength={255}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Kategoriya haqida qisqacha izoh..."
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
          />
        </div>

        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={isActive}
            onChange={(e) => setIsActive(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
          />
          <span>Faol kategoriya</span>
        </label>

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
            {submitting ? 'Saqlanmoqda...' : isEdit ? 'Yangilash' : 'Yaratish'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
