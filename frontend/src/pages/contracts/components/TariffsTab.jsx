import { useState } from 'react';
import { Edit2, Plus } from 'lucide-react';
import { updateInstallmentTariff } from '../../../api/contracts';
import { useToast } from '../../../context/ToastContext';
import { formatNumber, parseApiError } from '../../../utils/format';
import TariffFormModal from './TariffFormModal';

export default function TariffsTab({ tariffs, loading, onRefresh }) {
  const toast = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTariff, setEditingTariff] = useState(null);
  const [togglingId, setTogglingId] = useState(null);

  const openCreate = () => {
    setEditingTariff(null);
    setModalOpen(true);
  };

  const openEdit = (tariff) => {
    setEditingTariff(tariff);
    setModalOpen(true);
  };

  const handleToggleActive = async (tariff) => {
    setTogglingId(tariff.id);
    try {
      await updateInstallmentTariff(tariff.id, { is_active: !tariff.is_active });
      toast.success(
        tariff.is_active ? `"${tariff.name}" faolsizlantirildi` : `"${tariff.name}" faollashtirildi`
      );
      onRefresh?.();
    } catch (err) {
      toast.error(parseApiError(err, 'Tarif holatini o‘zgartirishda xatolik'));
    } finally {
      setTogglingId(null);
    }
  };

  return (
    <div className="rounded-lg border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Nasiya tariflari</h2>
          <p className="text-xs text-slate-500">
            Tariflarni o&apos;chirish mumkin emas; keraksiz tarifni faolsizlantirib qo&apos;ying.
            O&apos;zgarishlar avvalgi shartnomalarga ta&apos;sir qilmaydi.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" />
          <span>Yangi tarif</span>
        </button>
      </div>

      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-slate-200 text-sm">
          <thead className="bg-slate-50 text-left text-xs font-semibold text-slate-600">
            <tr>
              <th className="px-4 py-3">Nomi</th>
              <th className="px-4 py-3">Muddat (oy)</th>
              <th className="px-4 py-3">Ustama foizi (%)</th>
              <th className="px-4 py-3">Tavsif</th>
              <th className="px-4 py-3">Holati</th>
              <th className="px-4 py-3 text-right">Amallar</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-xs text-slate-500">
                  Yuklanmoqda...
                </td>
              </tr>
            ) : tariffs.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-xs text-slate-500">
                  Tariflar mavjud emas.
                </td>
              </tr>
            ) : (
              tariffs.map((t) => (
                <tr key={t.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-medium text-slate-900">{t.name}</td>
                  <td className="px-4 py-3 text-slate-700">{t.months} oy</td>
                  <td className="px-4 py-3 font-semibold text-blue-700">
                    +{formatNumber(t.markup_percentage)}%
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500">{t.description || '—'}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                        t.is_active
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                          : 'border-slate-300 bg-slate-100 text-slate-600'
                      }`}
                    >
                      {t.is_active ? 'Faol' : 'Nofaol'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openEdit(t)}
                        className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                        <span>Tahrirlash</span>
                      </button>
                      <button
                        type="button"
                        disabled={togglingId === t.id}
                        onClick={() => handleToggleActive(t)}
                        className={`rounded border px-2.5 py-1 text-xs font-medium ${
                          t.is_active
                            ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                            : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                        }`}
                      >
                        {t.is_active ? 'Faolsizlantirish' : 'Faollashtirish'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <TariffFormModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        tariff={editingTariff}
        onSaved={onRefresh}
      />
    </div>
  );
}
