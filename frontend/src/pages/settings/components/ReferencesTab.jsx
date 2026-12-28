import { useCallback, useEffect, useState } from 'react';
import { Edit3, FolderTree, Plus, Ruler } from 'lucide-react';
import {
  createCategory,
  createUnit,
  getSettingsCategories,
  getSettingsUnits,
  updateCategory,
  updateUnit,
} from '../../../api/settings';
import Modal from '../../../components/Modal';
import { useToast } from '../../../context/ToastContext';
import { parseApiError } from '../../../utils/format';

export default function ReferencesTab({ canManage }) {
  const toast = useToast();

  // Units state
  const [units, setUnits] = useState([]);
  const [unitsLoading, setUnitsLoading] = useState(false);
  const [unitModalOpen, setUnitModalOpen] = useState(false);
  const [editingUnit, setEditingUnit] = useState(null);
  const [unitName, setUnitName] = useState('');
  const [unitShortName, setUnitShortName] = useState('');
  const [unitActive, setUnitActive] = useState(true);
  const [unitSaving, setUnitSaving] = useState(false);

  // Categories state
  const [categories, setCategories] = useState([]);
  const [categoriesLoading, setCategoriesLoading] = useState(false);
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCat, setEditingCat] = useState(null);
  const [catName, setCatName] = useState('');
  const [catActive, setCatActive] = useState(true);
  const [catSaving, setCatSaving] = useState(false);

  const loadUnits = useCallback(async () => {
    setUnitsLoading(true);
    try {
      const list = await getSettingsUnits();
      setUnits(list);
    } catch (err) {
      toast.error(parseApiError(err, "O'lchov birliklarini yuklashda xatolik"));
    } finally {
      setUnitsLoading(false);
    }
  }, [toast]);

  const loadCategories = useCallback(async () => {
    setCategoriesLoading(true);
    try {
      const list = await getSettingsCategories();
      setCategories(list);
    } catch (err) {
      toast.error(parseApiError(err, "Kategoriyalarni yuklashda xatolik"));
    } finally {
      setCategoriesLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadUnits();
    loadCategories();
  }, [loadUnits, loadCategories]);

  // Unit handlers
  const openCreateUnit = () => {
    setEditingUnit(null);
    setUnitName('');
    setUnitShortName('');
    setUnitActive(true);
    setUnitModalOpen(true);
  };

  const openEditUnit = (unit) => {
    setEditingUnit(unit);
    setUnitName(unit.name || '');
    setUnitShortName(unit.short_name || '');
    setUnitActive(Boolean(unit.is_active));
    setUnitModalOpen(true);
  };

  const handleSaveUnit = async (e) => {
    e.preventDefault();
    if (!unitName.trim() || !unitShortName.trim()) {
      toast.error("Birlik nomi va qisqa nomi majburiy");
      return;
    }

    setUnitSaving(true);
    try {
      const payload = {
        name: unitName.trim(),
        short_name: unitShortName.trim(),
        is_active: unitActive,
      };
      if (editingUnit) {
        await updateUnit(editingUnit.id, payload);
        toast.success("O'lchov birligi yangilandi");
      } else {
        await createUnit(payload);
        toast.success("Yangi o'lchov birligi qo'shildi");
      }
      setUnitModalOpen(false);
      loadUnits();
    } catch (err) {
      toast.error(parseApiError(err, "O'lchov birligini saqlashda xatolik"));
    } finally {
      setUnitSaving(false);
    }
  };

  // Category handlers
  const openCreateCategory = () => {
    setEditingCat(null);
    setCatName('');
    setCatActive(true);
    setCatModalOpen(true);
  };

  const openEditCategory = (cat) => {
    setEditingCat(cat);
    setCatName(cat.name || '');
    setCatActive(Boolean(cat.is_active));
    setCatModalOpen(true);
  };

  const handleSaveCategory = async (e) => {
    e.preventDefault();
    if (!catName.trim()) {
      toast.error("Kategoriya nomi majburiy");
      return;
    }

    setCatSaving(true);
    try {
      const payload = {
        name: catName.trim(),
        is_active: catActive,
      };
      if (editingCat) {
        await updateCategory(editingCat.id, payload);
        toast.success("Kategoriya yangilandi");
      } else {
        await createCategory(payload);
        toast.success("Yangi kategoriya qo'shildi");
      }
      setCatModalOpen(false);
      loadCategories();
    } catch (err) {
      toast.error(parseApiError(err, "Kategoriyani saqlashda xatolik"));
    } finally {
      setCatSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {/* Left: Units of Measure */}
      <div className="rounded-lg border border-slate-200 bg-white shadow-sm overflow-hidden flex flex-col">
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
          <div className="flex items-center gap-2">
            <Ruler className="h-4 w-4 text-blue-600" />
            <h3 className="text-sm font-semibold text-slate-900">
              O&apos;lchov birliklari ({units.length})
            </h3>
          </div>
          {canManage && (
            <button
              type="button"
              onClick={openCreateUnit}
              className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Yangi birlik</span>
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-2.5 text-left">Nomi</th>
                <th className="px-4 py-2.5 text-left">Qisqa nomi</th>
                <th className="px-4 py-2.5 text-center">Holati</th>
                {canManage && <th className="px-4 py-2.5 text-right">Amal</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {unitsLoading && units.length === 0 ? (
                <tr>
                  <td colSpan={canManage ? 4 : 3} className="px-4 py-8 text-center text-xs text-slate-500">
                    Yuklanmoqda...
                  </td>
                </tr>
              ) : units.length === 0 ? (
                <tr>
                  <td colSpan={canManage ? 4 : 3} className="px-4 py-8 text-center text-xs text-slate-500">
                    O&apos;lchov birliklari topilmadi
                  </td>
                </tr>
              ) : (
                units.map((u) => (
                  <tr
                    key={u.id}
                    className={`hover:bg-slate-50/70 ${!u.is_active ? 'bg-slate-50/60 opacity-75' : ''}`}
                  >
                    <td className="px-4 py-2.5 font-medium text-slate-900">{u.name}</td>
                    <td className="px-4 py-2.5">
                      <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-800">
                        {u.short_name}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      {u.is_active ? (
                        <span className="inline-flex rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                          Faol
                        </span>
                      ) : (
                        <span className="inline-flex rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                          Nofaol
                        </span>
                      )}
                    </td>
                    {canManage && (
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => openEditUnit(u)}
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

      {/* Right: Product Categories */}
      <div className="rounded-lg border border-slate-200 bg-white shadow-sm overflow-hidden flex flex-col">
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
          <div className="flex items-center gap-2">
            <FolderTree className="h-4 w-4 text-blue-600" />
            <h3 className="text-sm font-semibold text-slate-900">
              Mahsulot kategoriyalari ({categories.length})
            </h3>
          </div>
          {canManage && (
            <button
              type="button"
              onClick={openCreateCategory}
              className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Yangi kategoriya</span>
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-2.5 text-left">Nomi</th>
                <th className="px-4 py-2.5 text-center">Holati</th>
                {canManage && <th className="px-4 py-2.5 text-right">Amal</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {categoriesLoading && categories.length === 0 ? (
                <tr>
                  <td colSpan={canManage ? 3 : 2} className="px-4 py-8 text-center text-xs text-slate-500">
                    Yuklanmoqda...
                  </td>
                </tr>
              ) : categories.length === 0 ? (
                <tr>
                  <td colSpan={canManage ? 3 : 2} className="px-4 py-8 text-center text-xs text-slate-500">
                    Kategoriyalar topilmadi
                  </td>
                </tr>
              ) : (
                categories.map((cat) => (
                  <tr
                    key={cat.id}
                    className={`hover:bg-slate-50/70 ${!cat.is_active ? 'bg-slate-50/60 opacity-75' : ''}`}
                  >
                    <td className="px-4 py-2.5 font-medium text-slate-900">{cat.name}</td>
                    <td className="px-4 py-2.5 text-center">
                      {cat.is_active ? (
                        <span className="inline-flex rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                          Faol
                        </span>
                      ) : (
                        <span className="inline-flex rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                          Nofaol
                        </span>
                      )}
                    </td>
                    {canManage && (
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => openEditCategory(cat)}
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

      {/* Unit Modal */}
      <Modal
        isOpen={unitModalOpen}
        onClose={() => setUnitModalOpen(false)}
        title={editingUnit ? "O'lchov birligini tahrirlash" : "Yangi o'lchov birligi"}
      >
        <form onSubmit={handleSaveUnit} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Birlik nomi <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              autoFocus
              value={unitName}
              onChange={(e) => setUnitName(e.target.value)}
              placeholder="Masalan: Dona"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Qisqa nomi <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              maxLength={10}
              value={unitShortName}
              onChange={(e) => setUnitShortName(e.target.value)}
              placeholder="Dn, Kg, L, M..."
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700 select-none">
            <input
              type="checkbox"
              checked={unitActive}
              onChange={(e) => setUnitActive(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span>Faol holatda</span>
          </label>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={() => setUnitModalOpen(false)}
              className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Bekor qilish
            </button>
            <button
              type="submit"
              disabled={unitSaving}
              className="rounded-md bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {unitSaving ? 'Saqlanmoqda...' : 'Saqlash'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Category Modal */}
      <Modal
        isOpen={catModalOpen}
        onClose={() => setCatModalOpen(false)}
        title={editingCat ? 'Kategoriyani tahrirlash' : 'Yangi kategoriya'}
      >
        <form onSubmit={handleSaveCategory} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Kategoriya nomi <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              autoFocus
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
              placeholder="Masalan: Smartfonlar"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700 select-none">
            <input
              type="checkbox"
              checked={catActive}
              onChange={(e) => setCatActive(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span>Faol holatda</span>
          </label>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={() => setCatModalOpen(false)}
              className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Bekor qilish
            </button>
            <button
              type="submit"
              disabled={catSaving}
              className="rounded-md bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {catSaving ? 'Saqlanmoqda...' : 'Saqlash'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
