import { useEffect, useState } from 'react';
import { Building2, ReceiptText, Save } from 'lucide-react';
import { getCompanySettings, updateCompanySettings } from '../../../api/settings';
import { useCompany } from '../../../context/CompanyContext';
import { useToast } from '../../../context/ToastContext';
import { formatDateTime, parseApiError } from '../../../utils/format';

const EMPTY_FORM = {
  company_name: 'ERPLite',
  legal_name: '',
  phone: '',
  address: '',
  inn: '',
  receipt_header: '',
  receipt_footer: 'Xaridingiz uchun rahmat!',
  contract_terms: '',
};

export default function CompanyTab({ canManage }) {
  const toast = useToast();
  const { setCompany } = useCompany();

  const [form, setForm] = useState(EMPTY_FORM);
  const [meta, setMeta] = useState({ updated_by_name: null, updated_at: null });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    getCompanySettings()
      .then((data) => {
        if (!active) return;
        setForm({
          company_name: data.company_name ?? 'ERPLite',
          legal_name: data.legal_name ?? '',
          phone: data.phone ?? '',
          address: data.address ?? '',
          inn: data.inn ?? '',
          receipt_header: data.receipt_header ?? '',
          receipt_footer: data.receipt_footer ?? '',
          contract_terms: data.contract_terms ?? '',
        });
        setMeta({
          updated_by_name: data.updated_by_name,
          updated_at: data.updated_at,
        });
        setCompany(data);
      })
      .catch((err) => {
        if (!active) return;
        toast.error(parseApiError(err, "Kompaniya sozlamalarini yuklashda xatolik"));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [setCompany, toast]);

  const handleChange = (field) => (e) => {
    setForm((prev) => ({ ...prev, [field]: e.target.value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canManage) return;
    if (!form.company_name.trim()) {
      toast.error("Do'kon / brend nomi bo'sh bo'lishi mumkin emas");
      return;
    }

    setSaving(true);
    try {
      const updated = await updateCompanySettings(form);
      setCompany(updated);
      setMeta({
        updated_by_name: updated.updated_by_name,
        updated_at: updated.updated_at,
      });
      toast.success("Kompaniya va chek sozlamalari saqlandi");
    } catch (err) {
      toast.error(parseApiError(err, "Sozlamalarni saqlashda xatolik"));
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
        Yuklanmoqda...
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      {/* Left: Form */}
      <form
        onSubmit={handleSubmit}
        className="lg:col-span-2 rounded-lg border border-slate-200 bg-white shadow-sm overflow-hidden"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-blue-600" />
            <h3 className="text-sm font-semibold text-slate-900">
              Kompaniya profili va Chek sozlamalari
            </h3>
          </div>
          {meta.updated_at && (
            <span className="text-[11px] text-slate-400">
              Oxirgi o&apos;zgarish: {formatDateTime(meta.updated_at)}
              {meta.updated_by_name ? ` (${meta.updated_by_name})` : ''}
            </span>
          )}
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Do&apos;kon / brend nomi <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                disabled={!canManage}
                value={form.company_name}
                onChange={handleChange('company_name')}
                placeholder="ERPLite"
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Yuridik nomi (shartnoma uchun)
              </label>
              <input
                type="text"
                disabled={!canManage}
                value={form.legal_name}
                onChange={handleChange('legal_name')}
                placeholder="Masalan: BARAKA SAVDO MCHJ"
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Telefon raqami
              </label>
              <input
                type="text"
                disabled={!canManage}
                value={form.phone}
                onChange={handleChange('phone')}
                placeholder="+998 90 123 45 67"
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                STIR (INN)
              </label>
              <input
                type="text"
                disabled={!canManage}
                value={form.inn}
                onChange={handleChange('inn')}
                placeholder="309123456"
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Manzil
            </label>
            <input
              type="text"
              disabled={!canManage}
              value={form.address}
              onChange={handleChange('address')}
              placeholder="Farg'ona shahri, Mustaqillik ko'chasi 12"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Chek sarlavhasi (yuqori matn)
              </label>
              <input
                type="text"
                disabled={!canManage}
                value={form.receipt_header}
                onChange={handleChange('receipt_header')}
                placeholder="Xush kelibsiz!"
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Chek pastki matni
              </label>
              <input
                type="text"
                disabled={!canManage}
                value={form.receipt_footer}
                onChange={handleChange('receipt_footer')}
                placeholder="Xaridingiz uchun rahmat!"
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Nasiya shartnomasi standart shartlari
            </label>
            <textarea
              rows={5}
              disabled={!canManage}
              value={form.contract_terms}
              onChange={handleChange('contract_terms')}
              placeholder="Penyasiz muddatli to'lov qoidalari..."
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
            />
          </div>

          <div className="flex items-center justify-end border-t border-slate-100 pt-4">
            <button
              type="submit"
              disabled={!canManage || saving}
              className="inline-flex items-center gap-2 rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              <span>{saving ? 'Saqlanmoqda...' : 'Saqlash'}</span>
            </button>
          </div>
        </div>
      </form>

      {/* Right: Live Receipt Preview */}
      <div className="rounded-lg border border-slate-200 bg-white shadow-sm overflow-hidden flex flex-col">
        <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-3.5">
          <ReceiptText className="h-4 w-4 text-slate-600" />
          <h3 className="text-sm font-semibold text-slate-900">
            Chek ko&apos;rinishi (jonli)
          </h3>
        </div>

        <div className="flex-1 bg-slate-100/80 p-5 flex items-start justify-center">
          <div className="w-full max-w-[290px] rounded-md border border-slate-200 bg-white p-4 font-mono text-xs text-slate-800 shadow-sm">
            <div className="text-center space-y-1">
              <div className="text-sm font-bold uppercase tracking-wide text-slate-900">
                {form.company_name.trim() || 'ERPLite'}
              </div>
              {form.legal_name.trim() && (
                <div className="text-[10px] text-slate-500">{form.legal_name.trim()}</div>
              )}
              {form.receipt_header.trim() && (
                <div className="text-[11px] font-medium text-slate-700 pt-0.5">
                  {form.receipt_header.trim()}
                </div>
              )}
              {form.address.trim() && (
                <div className="text-[11px] text-slate-600">{form.address.trim()}</div>
              )}
              {form.phone.trim() && (
                <div className="text-[11px] text-slate-600">Tel: {form.phone.trim()}</div>
              )}
              {form.inn.trim() && (
                <div className="text-[10px] text-slate-500">STIR: {form.inn.trim()}</div>
              )}
            </div>

            <div className="my-3 border-t border-dashed border-slate-300" />

            <div className="space-y-1 text-[11px]">
              <div className="flex justify-between text-slate-500">
                <span>Chek №:</span>
                <span>CS-20261228-0001</span>
              </div>
              <div className="flex justify-between text-slate-500">
                <span>Sana:</span>
                <span>28.12.2026 11:15</span>
              </div>
            </div>

            <div className="my-3 border-t border-dashed border-slate-300" />

            <div className="space-y-2 text-[11px]">
              <div>
                <div className="font-semibold text-slate-900">Samsung Galaxy A55</div>
                <div className="flex justify-between text-slate-600">
                  <span>1 Dn × 4 500 000</span>
                  <span className="font-semibold text-slate-900">4 500 000</span>
                </div>
              </div>
              <div>
                <div className="font-semibold text-slate-900">G&apos;ilof (Silikon)</div>
                <div className="flex justify-between text-slate-600">
                  <span>1 Dn × 50 000</span>
                  <span className="font-semibold text-slate-900">50 000</span>
                </div>
              </div>
            </div>

            <div className="my-3 border-t border-dashed border-slate-300" />

            <div className="flex justify-between text-xs font-bold text-slate-900">
              <span>JAMI:</span>
              <span>4 550 000 so&apos;m</span>
            </div>
            <div className="mt-1 flex justify-between text-[11px] text-slate-600">
              <span>To&apos;lov (Naqd):</span>
              <span>4 550 000 so&apos;m</span>
            </div>

            <div className="my-3 border-t border-dashed border-slate-300" />

            <div className="text-center text-[11px] font-medium text-slate-700">
              {form.receipt_footer.trim() || 'Xaridingiz uchun rahmat!'}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
