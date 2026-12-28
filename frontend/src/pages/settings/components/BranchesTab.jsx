import { useCallback, useEffect, useState } from 'react';
import { Building2, Edit3, Info, Plus } from 'lucide-react';
import { createBranch, getSettingsBranches, updateBranch } from '../../../api/settings';
import Modal from '../../../components/Modal';
import { useToast } from '../../../context/ToastContext';
import { parseApiError } from '../../../utils/format';

export default function BranchesTab({ canManage }) {
  const toast = useToast();
  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const loadBranches = useCallback(async () => {
    setLoading(true);
    try {
      const list = await getSettingsBranches();
      setBranches(list);
    } catch (err) {
      toast.error(parseApiError(err, "Filiallarni yuklashda xatolik"));
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadBranches();
  }, [loadBranches]);

  const openCreateModal = () => {
    setEditing(null);
    setName('');
    setAddress('');
    setIsActive(true);
    setModalOpen(true);
  };

  const openEditModal = (branch) => {
    setEditing(branch);
    setName(branch.name || '');
    setAddress(branch.address || '');
    setIsActive(Boolean(branch.is_active));
    setModalOpen(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error("Filial nomi kiritilishi shart");
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        name: name.trim(),
        address: address.trim(),
        is_active: isActive,
      };
      if (editing) {
        await updateBranch(editing.id, payload);
        toast.success("Filial ma'lumotlari yangilandi");
      } else {
        await createBranch(payload);
        toast.success("Yangi filial va uning kassasi yaratildi");
      }
      setModalOpen(false);
      loadBranches();
    } catch (err) {
      toast.error(parseApiError(err, "Filialni saqlashda xatolik"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <div className="flex items-center gap-2">
          <Building2 className="h-4 w-4 text-blue-600" />
          <h3 className="text-sm font-semibold text-slate-900">
            Filiallar ro&apos;yxati ({branches.length})
          </h3>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" />
            <span>Yangi filial</span>
          </button>
        )}
      </div>

      <div className="rounded-lg border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-2.5 text-left">Nomi</th>
                <th className="px-4 py-2.5 text-left">Manzil</th>
                <th className="px-4 py-2.5 text-right">Omborlar soni</th>
                <th className="px-4 py-2.5 text-center">Holati</th>
                {canManage && <th className="px-4 py-2.5 text-right">Amal</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && branches.length === 0 ? (
                <tr>
                  <td colSpan={canManage ? 5 : 4} className="px-4 py-8 text-center text-xs text-slate-500">
                    Yuklanmoqda...
                  </td>
                </tr>
              ) : branches.length === 0 ? (
                <tr>
                  <td colSpan={canManage ? 5 : 4} className="px-4 py-8 text-center text-xs text-slate-500">
                    Filiallar topilmadi
                  </td>
                </tr>
              ) : (
                branches.map((branch) => (
                  <tr
                    key={branch.id}
                    className={`hover:bg-slate-50/70 ${!branch.is_active ? 'bg-slate-50/60 opacity-75' : ''}`}
                  >
                    <td className="px-4 py-2.5 font-semibold text-slate-900">{branch.name}</td>
                    <td className="px-4 py-2.5 text-slate-600">{branch.address || '—'}</td>
                    <td className="px-4 py-2.5 text-right font-medium text-slate-800 tabular-nums">
                      {branch.warehouses_count ?? 0} ta
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      {branch.is_active ? (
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
                          onClick={() => openEditModal(branch)}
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
        title={editing ? 'Filialni tahrirlash' : 'Yangi filial qo‘shish'}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {!editing && (
            <div className="flex items-start gap-2 rounded-md border border-blue-200 bg-blue-50 px-3 py-2.5 text-xs text-blue-800">
              <Info className="h-4 w-4 shrink-0 text-blue-600 mt-0.5" />
              <span>Yangi filial ochilganda uning kassasi avtomatik yaratiladi.</span>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Filial nomi <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Masalan: Qo'qon filiali"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Manzil
            </label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Shahar, ko'cha nomi"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
            />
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
