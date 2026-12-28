import { useCallback, useEffect, useState } from 'react';
import { Edit3, Plus, Warehouse } from 'lucide-react';
import {
  createWarehouse,
  getSettingsBranches,
  getSettingsWarehouses,
  updateWarehouse,
} from '../../../api/settings';
import Modal from '../../../components/Modal';
import { useToast } from '../../../context/ToastContext';
import { parseApiError } from '../../../utils/format';

const WAREHOUSE_TYPES = [
  { value: 'MAIN', label: 'Asosiy ombor' },
  { value: 'SHOWROOM', label: "Do'kon / Vitrina" },
  { value: 'DEFECT', label: 'Brak / Qaytarilgan' },
];

const WAREHOUSE_TYPE_LABELS = Object.fromEntries(
  WAREHOUSE_TYPES.map((t) => [t.value, t.label])
);

export default function WarehousesTab({ canManage }) {
  const toast = useToast();
  const [warehouses, setWarehouses] = useState([]);
  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [branchId, setBranchId] = useState('');
  const [name, setName] = useState('');
  const [warehouseType, setWarehouseType] = useState('MAIN');
  const [isActive, setIsActive] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [whList, brList] = await Promise.all([
        getSettingsWarehouses(),
        getSettingsBranches(),
      ]);
      setWarehouses(whList);
      setBranches(brList);
    } catch (err) {
      toast.error(parseApiError(err, "Omborlarni yuklashda xatolik"));
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openCreateModal = () => {
    setEditing(null);
    const firstActive = branches.find((b) => b.is_active) || branches[0];
    setBranchId(firstActive ? String(firstActive.id) : '');
    setName('');
    setWarehouseType('MAIN');
    setIsActive(true);
    setModalOpen(true);
  };

  const openEditModal = (wh) => {
    setEditing(wh);
    setBranchId(String(wh.branch || ''));
    setName(wh.name || '');
    setWarehouseType(wh.warehouse_type || 'MAIN');
    setIsActive(Boolean(wh.is_active));
    setModalOpen(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!branchId) {
      toast.error("Filial tanlanishi shart");
      return;
    }
    if (!name.trim()) {
      toast.error("Ombor nomi kiritilishi shart");
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        branch: Number(branchId),
        name: name.trim(),
        warehouse_type: warehouseType,
        is_active: isActive,
      };
      if (editing) {
        await updateWarehouse(editing.id, payload);
        toast.success("Ombor ma'lumotlari yangilandi");
      } else {
        await createWarehouse(payload);
        toast.success("Yangi ombor qo'shildi");
      }
      setModalOpen(false);
      loadData();
    } catch (err) {
      toast.error(parseApiError(err, "Omborni saqlashda xatolik"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <div className="flex items-center gap-2">
          <Warehouse className="h-4 w-4 text-blue-600" />
          <h3 className="text-sm font-semibold text-slate-900">
            Omborlar ro&apos;yxati ({warehouses.length})
          </h3>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" />
            <span>Yangi ombor</span>
          </button>
        )}
      </div>

      <div className="rounded-lg border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-2.5 text-left">Ombor nomi</th>
                <th className="px-4 py-2.5 text-left">Filial</th>
                <th className="px-4 py-2.5 text-left">Turi</th>
                <th className="px-4 py-2.5 text-center">Holati</th>
                {canManage && <th className="px-4 py-2.5 text-right">Amal</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && warehouses.length === 0 ? (
                <tr>
                  <td colSpan={canManage ? 5 : 4} className="px-4 py-8 text-center text-xs text-slate-500">
                    Yuklanmoqda...
                  </td>
                </tr>
              ) : warehouses.length === 0 ? (
                <tr>
                  <td colSpan={canManage ? 5 : 4} className="px-4 py-8 text-center text-xs text-slate-500">
                    Omborlar topilmadi
                  </td>
                </tr>
              ) : (
                warehouses.map((wh) => (
                  <tr
                    key={wh.id}
                    className={`hover:bg-slate-50/70 ${!wh.is_active ? 'bg-slate-50/60 opacity-75' : ''}`}
                  >
                    <td className="px-4 py-2.5 font-semibold text-slate-900">{wh.name}</td>
                    <td className="px-4 py-2.5 text-slate-700">{wh.branch_name || '—'}</td>
                    <td className="px-4 py-2.5 text-slate-600">
                      {WAREHOUSE_TYPE_LABELS[wh.warehouse_type] || wh.warehouse_type}
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      {wh.is_active ? (
                        <span className="inline-flex rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                          Faol
                        </span>
                      ) : (
                        <span className="inline-flex rounded-full bg-slate-200 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                          Nofaol
                        </span>
                      )}
                    </td>
                    {canManage && (
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => openEditModal(wh)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          <span>Tahrirlash</span>
                        </button>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Omborni tahrirlash' : 'Yangi ombor qo‘shish'}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Filial <span className="text-red-500">*</span>
            </label>
            <select
              required
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
            >
              <option value="">Filialni tanlang</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} {!b.is_active ? '(Nofaol)' : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Ombor nomi <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Masalan: Asosiy ombor"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Ombor turi
            </label>
            <select
              value={warehouseType}
              onChange={(e) => setWarehouseType(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
            >
              {WAREHOUSE_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700 select-none">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span>Faol holatda</span>
          </label>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Bekor qilish
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-md bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {submitting ? 'Saqlanmoqda...' : 'Saqlash'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
