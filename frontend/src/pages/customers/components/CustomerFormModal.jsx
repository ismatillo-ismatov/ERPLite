import { useEffect, useState } from 'react';
import Modal from '../../../components/Modal';
import { createCustomer, updateCustomer } from '../../../api/customers';
import { useToast } from '../../../context/ToastContext';
import { parseApiError } from '../../../utils/format';

const EMPTY_FORM = {
  full_name: '',
  phone: '',
  extra_phone: '',
  passport_series_number: '',
  pinfl: '',
  workplace: '',
  address: '',
  notes: '',
  is_active: true,
};

function normalizePhone(val) {
  return String(val || '').replace(/[\s\-()]+/g, '').trim();
}

function normalizePassport(val) {
  return String(val || '').replace(/[\s\-]+/g, '').trim().toUpperCase();
}

function normalizePinfl(val) {
  return String(val || '').replace(/\s+/g, '').trim();
}

export default function CustomerFormModal({ isOpen, onClose, customer, onSaved }) {
  const toast = useToast();
  const isEdit = Boolean(customer?.id);
  const [form, setForm] = useState(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg('');
    if (customer) {
      setForm({
        full_name: customer.full_name || '',
        phone: customer.phone || '',
        extra_phone: customer.extra_phone || '',
        passport_series_number: customer.passport_series_number || '',
        pinfl: customer.pinfl || '',
        workplace: customer.workplace || '',
        address: customer.address || '',
        notes: customer.notes || '',
        is_active: customer.is_active ?? true,
      });
    } else {
      setForm(EMPTY_FORM);
    }
  }, [isOpen, customer]);

  const handleChange = (field) => (e) => {
    const val = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setForm((prev) => ({ ...prev, [field]: val }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    const fullName = form.full_name.trim();
    const phone = normalizePhone(form.phone);
    const extraPhone = normalizePhone(form.extra_phone);
    const passport = normalizePassport(form.passport_series_number);
    const pinfl = normalizePinfl(form.pinfl);

    if (!fullName) {
      setErrorMsg("F.I.Sh kiritilishi shart");
      return;
    }
    if (!/^\+?\d{7,15}$/.test(phone)) {
      setErrorMsg("Telefon raqam formati noto'g'ri (masalan: +998901234567)");
      return;
    }
    if (extraPhone && !/^\+?\d{7,15}$/.test(extraPhone)) {
      setErrorMsg("Qo'shimcha telefon raqam formati noto'g'ri");
      return;
    }
    if (passport && !/^[A-Z]{2}\d{7}$/.test(passport)) {
      setErrorMsg("Pasport formati noto'g'ri (masalan: AA1234567)");
      return;
    }
    if (pinfl && !/^\d{14}$/.test(pinfl)) {
      setErrorMsg("JSHSHIR (PINFL) aynan 14 ta raqamdan iborat bo'lishi kerak");
      return;
    }

    const payload = {
      full_name: fullName,
      phone,
      extra_phone: extraPhone,
      passport_series_number: passport,
      pinfl,
      workplace: form.workplace.trim(),
      address: form.address.trim(),
      notes: form.notes.trim(),
    };
    if (isEdit) {
      payload.is_active = form.is_active;
    }

    setSubmitting(true);
    try {
      const saved = isEdit
        ? await updateCustomer(customer.id, payload)
        : await createCustomer(payload);
      toast.success(isEdit ? 'Mijoz ma’lumotlari yangilandi' : "Yangi mijoz qo'shildi");
      onSaved?.(saved);
      onClose?.();
    } catch (err) {
      const msg = parseApiError(err, 'Mijozni saqlashda xatolik');
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEdit ? 'Mijozni tahrirlash' : 'Yangi mijoz'}
      maxWidth="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {errorMsg && (
          <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {errorMsg}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              F.I.Sh <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              value={form.full_name}
              onChange={handleChange('full_name')}
              placeholder="Masalan: Karimov Azizbek"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Telefon raqam <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              value={form.phone}
              onChange={handleChange('phone')}
              placeholder="+998901234567"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Qo&apos;shimcha telefon
            </label>
            <input
              type="text"
              value={form.extra_phone}
              onChange={handleChange('extra_phone')}
              placeholder="+998911234567"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Pasport seriya va raqami
            </label>
            <input
              type="text"
              value={form.passport_series_number}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  passport_series_number: e.target.value.toUpperCase(),
                }))
              }
              placeholder="AA1234567 (ixtiyoriy)"
              maxLength={12}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm uppercase focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              JSHSHIR (PINFL — 14 raqam)
            </label>
            <input
              type="text"
              value={form.pinfl}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  pinfl: e.target.value.replace(/[^\d]/g, '').slice(0, 14),
                }))
              }
              placeholder="30101901234567 (ixtiyoriy)"
              maxLength={14}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Ish joyi
            </label>
            <input
              type="text"
              value={form.workplace}
              onChange={handleChange('workplace')}
              placeholder="Tashkilot / lavozim"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Manzil
            </label>
            <input
              type="text"
              value={form.address}
              onChange={handleChange('address')}
              placeholder="Yashash manzili"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Izohlar
            </label>
            <textarea
              rows={2}
              value={form.notes}
              onChange={handleChange('notes')}
              placeholder="Qo'shimcha eslatmalar..."
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          {isEdit && (
            <div className="sm:col-span-2 pt-1">
              <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.is_active}
                  onChange={handleChange('is_active')}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span>Faol mijoz (o&apos;chirilsa mijoz arxivlanadi)</span>
              </label>
            </div>
          )}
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
