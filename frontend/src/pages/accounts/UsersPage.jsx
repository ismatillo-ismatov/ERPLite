import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Edit3,
  Globe,
  KeyRound,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  UserPlus,
} from 'lucide-react';
import {
  createUser,
  getPermissionsCatalog,
  getUserFormOptions,
  getUsers,
  resetUserPassword,
  toggleUserActive,
  updateUser,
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

export default function UsersPage() {
  const toast = useToast();
  const { user: currentUser, refreshUser } = useAuth();

  const [usersData, setUsersData] = useState({ count: 0, results: [] });
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [filterRole, setFilterRole] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [loading, setLoading] = useState(false);

  const [roles, setRoles] = useState([]);
  const [branches, setBranches] = useState([]);
  const [catalog, setCatalog] = useState([]);
  const groupedCatalog = useMemo(() => groupPermissions(catalog), [catalog]);

  // Create / Edit User modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [username, setUsername] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [roleId, setRoleId] = useState('');
  const [branchId, setBranchId] = useState('');
  const [extraPermissions, setExtraPermissions] = useState([]);
  const [revokedPermissions, setRevokedPermissions] = useState([]);
  const [permsAccordionOpen, setPermsAccordionOpen] = useState(false);
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Reset Password modal state
  const [resetTarget, setResetTarget] = useState(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resetError, setResetError] = useState('');
  const [resetSubmitting, setResetSubmitting] = useState(false);

  // Busy row id for toggle-active
  const [togglingId, setTogglingId] = useState(null);

  const selectedRole = useMemo(
    () => roles.find((r) => String(r.id) === String(roleId)) || null,
    [roles, roleId]
  );

  const selectedRolePermSet = useMemo(
    () => new Set(selectedRole?.permissions || []),
    [selectedRole]
  );

  const isSelectedRoleAdmin = Boolean(selectedRole?.is_admin);
  const selectedRoleAllBranches = Boolean(
    selectedRole?.is_admin || selectedRole?.can_view_all_branches
  );
  const branchRequired = Boolean(selectedRole && !selectedRoleAllBranches);

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    try {
      const params = { page };
      if (search.trim()) params.search = search.trim();
      if (filterRole) params.role = filterRole;
      if (filterStatus) params.is_active = filterStatus;
      const data = await getUsers(params);
      setUsersData(data);
    } catch (err) {
      toast.error(parseApiError(err, "Xodimlar ro'yxatini yuklashda xatolik"));
    } finally {
      setLoading(false);
    }
  }, [page, search, filterRole, filterStatus, toast]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  useEffect(() => {
    Promise.all([getUserFormOptions(), getPermissionsCatalog()])
      .then(([opts, perms]) => {
        setRoles(opts.roles);
        setBranches(opts.branches);
        setCatalog(perms);
      })
      .catch((err) => {
        toast.error(
          parseApiError(err, "Lavozimlar, filiallar va ruxsatlarni yuklashda xatolik")
        );
      });
  }, [toast]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setPage(1);
    setSearch(searchInput);
  };

  const openCreateModal = () => {
    const defaultRole = roles.find((r) => !r.is_admin) || roles[0] || null;
    setEditingUser(null);
    setUsername('');
    setFirstName('');
    setLastName('');
    setPhone('');
    setPassword('');
    setRoleId(defaultRole ? String(defaultRole.id) : '');
    setBranchId('');
    setExtraPermissions([]);
    setRevokedPermissions([]);
    setPermsAccordionOpen(false);
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (u) => {
    setEditingUser(u);
    setUsername(u.username || '');
    setFirstName(u.first_name || '');
    setLastName(u.last_name || '');
    setPhone(u.phone || '');
    setPassword('');
    setRoleId(u.role ? String(u.role) : '');
    setBranchId(u.branch ? String(u.branch) : '');
    const extras = Array.isArray(u.extra_permissions) ? [...u.extra_permissions] : [];
    const revokes = Array.isArray(u.revoked_permissions) ? [...u.revoked_permissions] : [];
    setExtraPermissions(extras);
    setRevokedPermissions(revokes);
    setPermsAccordionOpen(extras.length > 0 || revokes.length > 0);
    setFormError('');
    setModalOpen(true);
  };

  const handleRoleChange = (nextRoleId) => {
    setRoleId(nextRoleId);
    const nextRole = roles.find((r) => String(r.id) === String(nextRoleId)) || null;
    const nextRolePerms = new Set(nextRole?.permissions || []);

    // Clean overrides against new role's baseline permissions
    setExtraPermissions((prev) => prev.filter((code) => !nextRolePerms.has(code)));
    setRevokedPermissions((prev) => prev.filter((code) => nextRolePerms.has(code)));
  };

  const isPermissionChecked = (code) => {
    if (isSelectedRoleAdmin) return true;
    if (selectedRolePermSet.has(code)) {
      return !revokedPermissions.includes(code);
    }
    return extraPermissions.includes(code);
  };

  const handleToggleIndividualPerm = (code) => {
    if (isSelectedRoleAdmin) return;
    const inRole = selectedRolePermSet.has(code);
    if (inRole) {
      // Currently granted by role -> toggle in revokedPermissions
      setRevokedPermissions((prev) =>
        prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
      );
      setExtraPermissions((prev) => prev.filter((c) => c !== code));
    } else {
      // Not in role -> toggle in extraPermissions
      setExtraPermissions((prev) =>
        prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
      );
      setRevokedPermissions((prev) => prev.filter((c) => c !== code));
    }
  };

  const handleSubmitUser = async (e) => {
    e.preventDefault();
    setFormError('');

    if (!username.trim()) {
      setFormError('Username kiritish majburiy');
      return;
    }

    if (!editingUser && (!password || password.length < 6)) {
      setFormError("Parol kamida 6 ta belgidan iborat bo'lishi kerak");
      return;
    }

    if (branchRequired && !branchId) {
      setFormError('Ushbu lavozim uchun filial tanlash majburiy');
      return;
    }

    const payload = {
      username: username.trim(),
      first_name: firstName.trim(),
      last_name: lastName.trim(),
      phone: phone.trim(),
      role: roleId ? Number(roleId) : null,
      branch: branchId ? Number(branchId) : null,
      extra_permissions: isSelectedRoleAdmin ? [] : extraPermissions,
      revoked_permissions: isSelectedRoleAdmin ? [] : revokedPermissions,
    };

    if (!editingUser) {
      payload.password = password;
    }

    setSubmitting(true);
    try {
      if (editingUser) {
        await updateUser(editingUser.id, payload);
        toast.success(`"${payload.username}" ma'lumotlari yangilandi`);
      } else {
        await createUser(payload);
        toast.success(`"${payload.username}" xodimi qo'shildi`);
      }
      setModalOpen(false);
      await fetchUsers();
      if (editingUser && editingUser.id === currentUser?.id) {
        refreshUser().catch(() => {});
      }
    } catch (err) {
      const msg = parseApiError(err, 'Xodimni saqlashda xatolik');
      setFormError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (targetUser) => {
    if (targetUser.id === currentUser?.id) {
      toast.error("O'z hisobingizni bloklay olmaysiz");
      return;
    }
    setTogglingId(targetUser.id);
    try {
      const updated = await toggleUserActive(targetUser.id);
      toast.success(
        updated.is_active
          ? `"${updated.username}" faollashtirildi`
          : `"${updated.username}" bloklandi`
      );
      setUsersData((prev) => ({
        ...prev,
        results: prev.results.map((item) => (item.id === updated.id ? updated : item)),
      }));
    } catch (err) {
      toast.error(parseApiError(err, "Xodim holatini o'zgartirishda xatolik"));
    } finally {
      setTogglingId(null);
    }
  };

  const openResetPasswordModal = (u) => {
    setResetTarget(u);
    setNewPassword('');
    setConfirmPassword('');
    setResetError('');
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setResetError('');
    if (!newPassword || newPassword.length < 6) {
      setResetError("Yangi parol kamida 6 ta belgidan iborat bo'lishi kerak");
      return;
    }
    if (newPassword !== confirmPassword) {
      setResetError('Parollar bir-biriga mos emas');
      return;
    }

    setResetSubmitting(true);
    try {
      await resetUserPassword(resetTarget.id, newPassword);
      toast.success(`"${resetTarget.username}" paroli muvaffaqiyatli yangilandi`);
      setResetTarget(null);
    } catch (err) {
      const msg = parseApiError(err, 'Parolni yangilashda xatolik');
      setResetError(msg);
      toast.error(msg);
    } finally {
      setResetSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Xodimlar</h2>
          <p className="text-xs text-slate-500">
            Xodimlarni qo&apos;shish, lavozim va filial biriktirish, individual huquqlar hamda holatini boshqarish
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={fetchUsers}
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
            <UserPlus className="h-3.5 w-3.5" />
            <span>Yangi xodim</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <form
        onSubmit={handleSearchSubmit}
        className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-3"
      >
        <div className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="F.I.Sh, username yoki telefon bo'yicha qidirish..."
            className="w-full rounded-md border border-slate-300 py-1.5 pl-9 pr-3 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
        </div>

        <select
          value={filterRole}
          onChange={(e) => {
            setFilterRole(e.target.value);
            setPage(1);
          }}
          className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 focus:border-blue-500 focus:outline-none"
        >
          <option value="">Barcha lavozimlar</option>
          {roles.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>

        <select
          value={filterStatus}
          onChange={(e) => {
            setFilterStatus(e.target.value);
            setPage(1);
          }}
          className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 focus:border-blue-500 focus:outline-none"
        >
          <option value="">Barcha holatlar</option>
          <option value="true">Faol</option>
          <option value="false">Bloklangan</option>
        </select>

        <button
          type="submit"
          className="rounded-md border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
        >
          Qidirish
        </button>
      </form>

      {/* Users Table */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">F.I.Sh</th>
                <th className="px-4 py-3">Username</th>
                <th className="px-4 py-3">Telefon</th>
                <th className="px-4 py-3">Lavozim</th>
                <th className="px-4 py-3">Filial</th>
                <th className="px-4 py-3">Holati</th>
                <th className="px-4 py-3 text-right">Amallar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    Yuklanmoqda...
                  </td>
                </tr>
              ) : usersData.results.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    Xodimlar topilmadi
                  </td>
                </tr>
              ) : (
                usersData.results.map((u) => {
                  const fullName = `${u.first_name || ''} ${u.last_name || ''}`.trim();
                  const isSelf = u.id === currentUser?.id;
                  const extraCount = u.extra_permissions?.length || 0;
                  const revokedCount = u.revoked_permissions?.length || 0;

                  return (
                    <tr key={u.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {fullName || <span className="text-slate-400">—</span>}
                      </td>

                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-xs text-slate-800">{u.username}</span>
                          {isSelf && (
                            <span className="rounded-full bg-blue-50 border border-blue-200 px-1.5 py-0.5 text-[10px] font-medium text-blue-700">
                              Siz
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3 text-slate-600">
                        {u.phone || <span className="text-slate-400">—</span>}
                      </td>

                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-800">
                            {u.role_name || (u.is_superuser ? 'Superuser' : '—')}
                          </span>
                          {!u.role_is_admin && extraCount > 0 && (
                            <span
                              title="Qo'shimcha ruxsatlar"
                              className="rounded-full bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700"
                            >
                              +{extraCount}
                            </span>
                          )}
                          {!u.role_is_admin && revokedCount > 0 && (
                            <span
                              title="Olib qo'yilgan ruxsatlar"
                              className="rounded-full bg-red-50 border border-red-200 px-1.5 py-0.5 text-[10px] font-medium text-red-700"
                            >
                              -{revokedCount}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3">
                        {u.can_view_all_branches ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700">
                            <Globe className="h-3 w-3" />
                            Barcha filiallar
                          </span>
                        ) : (
                          <span className="text-slate-700">
                            {u.branch_name || <span className="text-slate-400">—</span>}
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3">
                        {u.is_active ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                            <CheckCircle2 className="h-3 w-3" />
                            Faol
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-xs font-medium text-red-700">
                            <Ban className="h-3 w-3" />
                            Bloklangan
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(u)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            <span>Tahrirlash</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => openResetPasswordModal(u)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                            <span>Parol</span>
                          </button>

                          <button
                            type="button"
                            disabled={isSelf || togglingId === u.id}
                            title={
                              isSelf
                                ? "O'z hisobingizni bloklay olmaysiz"
                                : u.is_active
                                  ? 'Xodimni bloklash'
                                  : 'Xodimni faollashtirish'
                            }
                            onClick={() => handleToggleActive(u)}
                            className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-40 ${
                              u.is_active
                                ? 'border-red-200 bg-white text-red-600 hover:bg-red-50'
                                : 'border-emerald-200 bg-white text-emerald-700 hover:bg-emerald-50'
                            }`}
                          >
                            {u.is_active ? (
                              <>
                                <Ban className="h-3.5 w-3.5" />
                                <span>Bloklash</span>
                              </>
                            ) : (
                              <>
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                <span>Faollashtirish</span>
                              </>
                            )}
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
          count={usersData.count}
          onPageChange={(nextPage) => setPage(nextPage)}
        />
      </div>

      {/* Create / Edit User Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => !submitting && setModalOpen(false)}
        title={editingUser ? `Xodimni tahrirlash: ${editingUser.username}` : 'Yangi xodim qo‘shish'}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSubmitUser} className="space-y-4">
          {formError && (
            <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Username <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="masalan: ali_omborchi"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Telefon
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+998 90 123 45 67"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Ism
              </label>
              <input
                type="text"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                placeholder="Ism"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Familiya
              </label>
              <input
                type="text"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                placeholder="Familiya"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>

            {!editingUser && (
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Parol <span className="text-red-500">*</span>
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Kamida 6 ta belgi"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Lavozim <span className="text-red-500">*</span>
              </label>
              <select
                required
                value={roleId}
                onChange={(e) => handleRoleChange(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              >
                <option value="">Lavozim tanlang...</option>
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Filial{' '}
                {branchRequired ? (
                  <span className="text-red-500">*</span>
                ) : (
                  <span className="text-slate-400 font-normal">(ixtiyoriy)</span>
                )}
              </label>
              <select
                required={branchRequired}
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              >
                <option value="">
                  {selectedRoleAllBranches
                    ? 'Barcha filiallar (ixtiyoriy)'
                    : 'Filial tanlang...'}
                </option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Individual permissions accordion */}
          <div className="rounded-lg border border-slate-200 overflow-hidden">
            <button
              type="button"
              onClick={() => setPermsAccordionOpen((v) => !v)}
              className="flex w-full items-center justify-between bg-slate-50 px-3.5 py-2.5 text-left hover:bg-slate-100"
            >
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-blue-600" />
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                  Individual ruxsatlar
                </span>
                {!isSelectedRoleAdmin &&
                  (extraPermissions.length > 0 || revokedPermissions.length > 0) && (
                    <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-medium text-blue-800">
                      {extraPermissions.length > 0 && `+${extraPermissions.length}`}
                      {extraPermissions.length > 0 && revokedPermissions.length > 0 && ' / '}
                      {revokedPermissions.length > 0 && `-${revokedPermissions.length}`}
                    </span>
                  )}
              </div>
              {permsAccordionOpen ? (
                <ChevronUp className="h-4 w-4 text-slate-500" />
              ) : (
                <ChevronDown className="h-4 w-4 text-slate-500" />
              )}
            </button>

            {permsAccordionOpen && (
              <div className="border-t border-slate-200 bg-white p-3.5 space-y-3">
                {isSelectedRoleAdmin ? (
                  <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    Tanlangan lavozim <strong>Admin</strong> — barcha ruxsatlar avtomatik ochiq va cheklanmaydi.
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">
                    Tanlangan lavozimning standart ruxsatlari avtomatik belgilangan. Xodim uchun istalgan ruxsatni qo&apos;shimcha yoqishingiz yoki o&apos;chirib qo&apos;yishingiz mumkin.
                  </p>
                )}

                <div className="space-y-2.5">
                  {groupedCatalog.map((group) => (
                    <div
                      key={group.group}
                      className="rounded-md border border-slate-200 overflow-hidden"
                    >
                      <div className="border-b border-slate-100 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700">
                        {group.label}
                      </div>
                      <div className="divide-y divide-slate-100">
                        {group.items.map((perm) => {
                          const checked = isPermissionChecked(perm.code);
                          const inRole = selectedRolePermSet.has(perm.code);
                          const isExtra =
                            !isSelectedRoleAdmin && extraPermissions.includes(perm.code);
                          const isRevoked =
                            !isSelectedRoleAdmin && revokedPermissions.includes(perm.code);

                          return (
                            <label
                              key={perm.code}
                              className="flex items-start gap-2.5 px-3 py-2 hover:bg-slate-50 cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={isSelectedRoleAdmin}
                                onChange={() => handleToggleIndividualPerm(perm.code)}
                                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-sm text-slate-800">
                                    {perm.label}
                                  </span>
                                  {isExtra && (
                                    <span className="rounded-full bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700">
                                      + Qo&apos;shimcha
                                    </span>
                                  )}
                                  {isRevoked && (
                                    <span className="rounded-full bg-red-50 border border-red-200 px-1.5 py-0.5 text-[10px] font-medium text-red-700">
                                      - Olib qo&apos;yilgan
                                    </span>
                                  )}
                                  {!isSelectedRoleAdmin && inRole && !isRevoked && (
                                    <span className="text-[10px] text-slate-400">
                                      (Lavozimdan)
                                    </span>
                                  )}
                                </div>
                                <div className="font-mono text-[11px] text-slate-400">
                                  {perm.code}
                                </div>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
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
              {submitting ? 'Saqlanmoqda...' : editingUser ? 'Saqlash' : "Qo'shish"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Reset Password Modal */}
      <Modal
        isOpen={Boolean(resetTarget)}
        onClose={() => !resetSubmitting && setResetTarget(null)}
        title={`Parolni yangilash: ${resetTarget?.username || ''}`}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleResetPassword} className="space-y-4">
          {resetError && (
            <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{resetError}</span>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Yangi parol <span className="text-red-500">*</span>
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Kamida 6 ta belgi"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Parolni tasdiqlang <span className="text-red-500">*</span>
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Yangi parolni qayta kiriting"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-3">
            <button
              type="button"
              disabled={resetSubmitting}
              onClick={() => setResetTarget(null)}
              className="rounded-md border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Bekor qilish
            </button>
            <button
              type="submit"
              disabled={resetSubmitting}
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>{resetSubmitting ? 'Yangilanmoqda...' : 'Parolni yangilash'}</span>
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
