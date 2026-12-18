import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Edit3,
  Globe,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Trash2,
} from 'lucide-react';
import {
  createRole,
  deleteRole,
  getPermissionsCatalog,
  getRoles,
  updateRole,
} from '../../api/accounts';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import Modal from '../../components/Modal';
import Pagination from '../../components/Pagination';
import { parseApiError } from '../../utils/format';

function groupPermissions(catalog) {
  const groups = [];
  const map = new Map();
  for (const item of catalog) {
    const key = item.group || 'other';
    if (!map.has(key)) {
      const groupObj = {
        group: key,
        label: item.group_label || key,
        items: [],
      };
      map.set(key, groupObj);
      groups.push(groupObj);
    }
    map.get(key).items.push(item);
  }
  return groups;
}

export default function RolesPage() {
  const toast = useToast();
  const { refreshUser } = useAuth();

  const [rolesData, setRolesData] = useState({ count: 0, results: [] });
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [loading, setLoading] = useState(false);

  const [catalog, setCatalog] = useState([]);
  const groupedCatalog = useMemo(() => groupPermissions(catalog), [catalog]);

  // Create / Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRole, setEditingRole] = useState(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [canViewAllBranches, setCanViewAllBranches] = useState(false);
  const [selectedPermissions, setSelectedPermissions] = useState([]);
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Delete confirm modal state
  const [deletingRole, setDeletingRole] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const fetchRoles = useCallback(async () => {
    setLoading(true);
    try {
      const params = { page };
      if (search.trim()) params.search = search.trim();
      const data = await getRoles(params);
      setRolesData(data);
    } catch (err) {
      toast.error(parseApiError(err, "Lavozimlar ro'yxatini yuklashda xatolik"));
    } finally {
      setLoading(false);
    }
  }, [page, search, toast]);

  useEffect(() => {
    fetchRoles();
  }, [fetchRoles]);

  useEffect(() => {
    getPermissionsCatalog()
      .then((items) => setCatalog(items))
      .catch((err) => {
        toast.error(parseApiError(err, "Ruxsatlar katalogini yuklashda xatolik"));
      });
  }, [toast]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setPage(1);
    setSearch(searchInput);
  };

  const openCreateModal = () => {
    setEditingRole(null);
    setName('');
    setDescription('');
    setCanViewAllBranches(false);
    setSelectedPermissions([]);
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (role) => {
    setEditingRole(role);
    setName(role.name || '');
    setDescription(role.description || '');
    setCanViewAllBranches(Boolean(role.is_admin || role.can_view_all_branches));
    setSelectedPermissions(
      role.is_admin
        ? catalog.map((c) => c.code)
        : Array.isArray(role.permissions)
          ? [...role.permissions]
          : []
    );
    setFormError('');
    setModalOpen(true);
  };

  const togglePermission = (code) => {
    setSelectedPermissions((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const toggleGroupPermissions = (groupItems) => {
    const codes = groupItems.map((i) => i.code);
    const allSelected = codes.every((c) => selectedPermissions.includes(c));
    setSelectedPermissions((prev) => {
      if (allSelected) {
        return prev.filter((c) => !codes.includes(c));
      }
      const merged = new Set([...prev, ...codes]);
      return Array.from(merged);
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');

    if (!name.trim()) {
      setFormError('Lavozim nomi majburiy');
      return;
    }

    const isAdminRole = Boolean(editingRole?.is_admin);
    const payload = {
      name: name.trim(),
      description: description.trim(),
      can_view_all_branches: isAdminRole ? true : canViewAllBranches,
      permissions: isAdminRole ? catalog.map((c) => c.code) : selectedPermissions,
    };

    setSubmitting(true);
    try {
      if (editingRole) {
        await updateRole(editingRole.id, payload);
        toast.success(`"${payload.name}" lavozimi yangilandi`);
      } else {
        await createRole(payload);
        toast.success(`"${payload.name}" lavozimi yaratildi`);
      }
      setModalOpen(false);
      await fetchRoles();
      refreshUser().catch(() => {});
    } catch (err) {
      const msg = parseApiError(err, 'Lavozimni saqlashda xatolik');
      setFormError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingRole) return;
    setDeleting(true);
    try {
      await deleteRole(deletingRole.id);
      toast.success(`"${deletingRole.name}" lavozimi o'chirildi`);
      setDeletingRole(null);
      await fetchRoles();
    } catch (err) {
      toast.error(parseApiError(err, "Lavozimni o'chirishda xatolik"));
    } finally {
      setDeleting(false);
    }
  };

  const totalCatalogCount = catalog.length;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Huquqlarni boshqarish (Lavozimlar)
          </h2>
          <p className="text-xs text-slate-500">
            Tizim lavozimlari, filiallar ko&apos;rinishi va modul ruxsatlarini sozlash
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={fetchRoles}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Yangilash</span>
          </button>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Yangi lavozim</span>
          </button>
        </div>
      </div>

      {/* Search bar */}
      <form
        onSubmit={handleSearchSubmit}
        className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-3"
      >
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Lavozim nomi yoki tavsifi bo'yicha qidirish..."
            className="w-full rounded-md border border-slate-300 py-1.5 pl-9 pr-3 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
        </div>
        <button
          type="submit"
          className="rounded-md border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
        >
          Qidirish
        </button>
        {search && (
          <button
            type="button"
            onClick={() => {
              setSearchInput('');
              setSearch('');
              setPage(1);
            }}
            className="rounded-md px-2.5 py-1.5 text-xs text-slate-500 hover:text-slate-800"
          >
            Tozalash
          </button>
        )}
      </form>

      {/* Table */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Nomi</th>
                <th className="px-4 py-3">Barcha filiallarni ko&apos;rish</th>
                <th className="px-4 py-3">Ruxsatlar soni</th>
                <th className="px-4 py-3">Xodimlar soni</th>
                <th className="px-4 py-3 text-right">Amallar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                    Yuklanmoqda...
                  </td>
                </tr>
              ) : rolesData.results.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                    Lavozimlar topilmadi
                  </td>
                </tr>
              ) : (
                rolesData.results.map((role) => {
                  const permCount = role.is_admin
                    ? totalCatalogCount || (role.permissions?.length ?? 0)
                    : role.permissions?.length ?? 0;

                  return (
                    <tr key={role.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <Shield className="h-4 w-4 text-blue-600 shrink-0" />
                          <span className="font-medium text-slate-900">{role.name}</span>
                          {role.is_system && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
                              <Lock className="h-2.5 w-2.5" />
                              Tizim
                            </span>
                          )}
                          {role.is_admin && (
                            <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                              To&apos;liq huquq
                            </span>
                          )}
                        </div>
                        {role.description && (
                          <div className="mt-0.5 text-xs text-slate-500">
                            {role.description}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3">
                        {role.is_admin || role.can_view_all_branches ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                            <Globe className="h-3 w-3" />
                            Ha
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                            Yo&apos;q
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3 text-slate-700">
                        {role.is_admin ? (
                          <span className="font-medium text-slate-900">
                            Barchasi ({permCount})
                          </span>
                        ) : (
                          <span>
                            {permCount}
                            {totalCatalogCount ? ` / ${totalCatalogCount}` : ''}
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3 text-slate-700">
                        <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                          {role.users_count ?? 0} ta
                        </span>
                      </td>

                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(role)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            <span>Tahrirlash</span>
                          </button>

                          <button
                            type="button"
                            disabled={role.is_system}
                            title={
                              role.is_system
                                ? "Tizim lavozimini o'chirib bo'lmaydi"
                                : "Lavozimni o'chirish"
                            }
                            onClick={() => setDeletingRole(role)}
                            className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>O&apos;chirish</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          page={page}
          count={rolesData.count}
          onPageChange={(nextPage) => setPage(nextPage)}
        />
      </div>

      {/* Create / Edit Role Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => !submitting && setModalOpen(false)}
        title={editingRole ? `Lavozimni tahrirlash: ${editingRole.name}` : 'Yangi lavozim yaratish'}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Lavozim nomi <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Masalan: Bosh omborchi"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Tavsif
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Qisqacha izoh..."
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
          </div>

          <label className="flex items-start gap-2.5 rounded-md border border-slate-200 bg-slate-50 px-3 py-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={editingRole?.is_admin ? true : canViewAllBranches}
              disabled={Boolean(editingRole?.is_admin)}
              onChange={(e) => setCanViewAllBranches(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <div>
              <div className="text-sm font-medium text-slate-800">
                Barcha filiallarni ko&apos;ra oladi
              </div>
              <div className="text-xs text-slate-500">
                Belgilansa ushbu lavozimdagi xodimlar barcha filiallarning ombor va qoldiqlarini ko&apos;radi, aks holda faqat o&apos;z filialini.
              </div>
            </div>
          </label>

          {/* Grouped permissions */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                Ruxsatlar
              </div>
              <div className="text-xs text-slate-500">
                Tanlangan: {editingRole?.is_admin ? totalCatalogCount : selectedPermissions.length} /{' '}
                {totalCatalogCount}
              </div>
            </div>

            {editingRole?.is_admin && (
              <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                Admin lavozimi tizimdagi barcha ruxsatlarga avtomatik ega.
              </div>
            )}

            <div className="space-y-3">
              {groupedCatalog.map((group) => {
                const allInGroup = group.items.every((item) =>
                  selectedPermissions.includes(item.code)
                );
                return (
                  <div
                    key={group.group}
                    className="rounded-lg border border-slate-200 bg-white overflow-hidden"
                  >
                    <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-3.5 py-2">
                      <span className="text-xs font-semibold text-slate-800">
                        {group.label}
                      </span>
                      {!editingRole?.is_admin && (
                        <button
                          type="button"
                          onClick={() => toggleGroupPermissions(group.items)}
                          className="text-xs font-medium text-blue-600 hover:text-blue-800"
                        >
                          {allInGroup ? 'Barchasini olib tashlash' : 'Barchasini belgilash'}
                        </button>
                      )}
                    </div>
                    <div className="divide-y divide-slate-100">
                      {group.items.map((perm) => {
                        const checked =
                          Boolean(editingRole?.is_admin) ||
                          selectedPermissions.includes(perm.code);
                        return (
                          <label
                            key={perm.code}
                            className="flex items-start gap-2.5 px-3.5 py-2.5 hover:bg-slate-50 cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={Boolean(editingRole?.is_admin)}
                              onChange={() => togglePermission(perm.code)}
                              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="text-sm text-slate-800">{perm.label}</div>
                              <div className="font-mono text-[11px] text-slate-400">
                                {perm.code}
                              </div>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4">
            <button
              type="button"
              disabled={submitting}
              onClick={() => setModalOpen(false)}
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Bekor qilish
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {submitting ? 'Saqlanmoqda...' : editingRole ? 'Saqlash' : 'Yaratish'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={Boolean(deletingRole)}
        onClose={() => !deleting && setDeletingRole(null)}
        title="Lavozimni o'chirish"
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-700">
            <span className="font-semibold text-slate-900">{deletingRole?.name}</span>{' '}
            lavozimini o&apos;chirishga ishonchingiz komilmi?
          </p>
          {deletingRole?.users_count > 0 && (
            <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              Ushbu lavozimga {deletingRole.users_count} ta xodim biriktirilgan. O&apos;chirishdan oldin ularning lavozimini o&apos;zgartiring.
            </div>
          )}
          <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-3">
            <button
              type="button"
              disabled={deleting}
              onClick={() => setDeletingRole(null)}
              className="rounded-md border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Bekor qilish
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={handleConfirmDelete}
              className="rounded-md bg-red-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50"
            >
              {deleting ? "O'chirilmoqda..." : "Ha, o'chirish"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
