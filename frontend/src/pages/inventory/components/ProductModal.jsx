import { useEffect, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import Modal from '../../../components/Modal';
import FormattedNumberInput from '../../../components/FormattedNumberInput';
import { createProduct } from '../../../api/inventory';
import { useToast } from '../../../context/ToastContext';
import { parseApiError } from '../../../utils/format';

export default function ProductModal({
  isOpen,
  onClose,
  categories,
  units,
  onSuccess,
}) {
  const toast = useToast();

  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [baseUnit, setBaseUnit] = useState('');
  const [sku, setSku] = useState('');
  const [minStock, setMinStock] = useState('0');
  const [isSerialized, setIsSerialized] = useState(false);

  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setName('');
    setCategory(categories[0] ? String(categories[0].id) : '');
    setBaseUnit(units[0] ? String(units[0].id) : '');
    setSku('');
    setMinStock('0');
    setIsSerialized(false);
    setError('');
  }, [isOpen, categories, units]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!name.trim()) {
      setError('Mahsulot nomini kiriting');
      return;
    }
    if (!category) {
      setError('Kategoriyani tanlang');
      return;
    }
    if (!baseUnit) {
      setError("Asosiy o'lchov birligini tanlang");
      return;
    }

    const payload = {
      name: name.trim(),
      category: Number(category),
      base_unit: Number(baseUnit),
      sku: sku.trim() ? sku.trim() : null,
      min_stock: minStock !== '' ? String(minStock).trim() : '0',
      is_serialized: isSerialized,
    };

    setSubmitting(true);
    try {
      await createProduct(payload);
      toast.success("Yangi mahsulot qo'shildi");
      onSuccess?.();
      onClose?.();
    } catch (err) {
      const msg = parseApiError(err, "Mahsulot qo'shishda xatolik yuz berdi");
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Yangi mahsulot">
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-800"
          >
            <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Mahsulot nomi *
          </label>
          <input
            type="text"
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Masalan: iPhone 15 Pro 256GB"
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Kategoriya *
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              <option value="">Kategoriyani tanlang</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Asosiy o&apos;lchov birligi *
            </label>
            <select
              value={baseUnit}
              onChange={(e) => setBaseUnit(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              <option value="">Birlikni tanlang</option>
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} ({u.short_name})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              SKU / Artikul
            </label>
            <input
              type="text"
              value={sku}
              onChange={(e) => setSku(e.target.value)}
              placeholder="Masalan: IPH-15P-256"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Minimal qoldiq
            </label>
            <FormattedNumberInput
              allowDecimal={true}
              min={0}
              value={minStock}
              onChange={setMinStock}
              placeholder="0"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>
        </div>

        <label className="flex items-start gap-2.5 rounded-md border border-slate-200 bg-slate-50 px-3 py-2.5 cursor-pointer">
          <input
            type="checkbox"
            checked={isSerialized}
            onChange={(e) => setIsSerialized(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
          />
          <div>
            <div className="text-xs font-medium text-slate-900">
              Seriyali mahsulot (IMEI / Seriya raqami)
            </div>
            <div className="text-[11px] text-slate-500">
              Har bir dona alohida IMEI yoki seriya raqami bilan kirim-chiqim qilinadi.
            </div>
          </div>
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
            className="rounded-md bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {submitting ? 'Saqlanmoqda...' : 'Saqlash'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
