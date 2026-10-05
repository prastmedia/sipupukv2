import React, { useState, useMemo } from 'react';
import {
  Users,
  Shield,
  ShieldCheck,
  UserPlus,
  KeyRound,
  Edit3,
  Trash2,
  CheckCircle2,
  XCircle,
  Lock,
  Search,
  RotateCcw,
  AlertTriangle,
  AlertCircle,
  Building2,
  MapPin,
  X,
  Eye,
  EyeOff,
  UserCheck,
} from 'lucide-react';
import { UserAccount, UserPermissions } from '../types/fertilizer';
import {
  ALL_PERMISSIONS_GRANTED,
  getRoleDefaultPermissions,
  DEFAULT_USERS,
  deduplicateUsers,
  isUserGlobalAdmin,
  getUserAllowedKabupatens,
  isUserGlobalKecamatan,
  getUserAllowedKecamatans,
} from '../utils/auth';
import { getAllKnownKabupatenList, isSameKabupaten, RegisteredWilayah, isSameKecamatan } from '../utils/wilayahUtils';

interface UsersManagementViewProps {
  users: UserAccount[];
  currentUser: UserAccount | null;
  availableKabupatens?: string[];
  registeredWilayah?: RegisteredWilayah[];
  onSaveUser: (user: UserAccount) => void;
  onDeleteUser: (userId: string, username?: string) => void;
  onResetDefaultUsers: () => void;
  showToast: (msg: string) => void;
}

export const UsersManagementView: React.FC<UsersManagementViewProps> = ({
  users,
  currentUser,
  availableKabupatens,
  registeredWilayah = [],
  onSaveUser,
  onDeleteUser,
  onResetDefaultUsers,
  showToast,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserAccount | null>(null);

  // Dynamic Kabupaten list combining availableKabupatens, known wilayah, and user assignments
  const kabupatenOptions = useMemo(() => {
    const base =
      availableKabupatens && availableKabupatens.length > 0
        ? [...availableKabupatens]
        : getAllKnownKabupatenList();
    users.forEach((u) => {
      const kabs = getUserAllowedKabupatens(u, base);
      kabs.forEach((k) => {
        if (k && k !== 'ALL' && !base.some((b) => isSameKabupaten(b, k))) {
          base.push(k);
        }
      });
    });
    return base.length > 0 ? base : ['Kabupaten Karawang'];
  }, [availableKabupatens, users]);

  // Form State
  const [formData, setFormData] = useState<{
    id: string;
    username: string;
    namaLengkap: string;
    email: string;
    password: string;
    role: 'super_admin' | 'verifikator' | 'penyuluh' | 'auditor';
    jabatan: string;
    wilayahTugas: string;
    assignedKabupaten: string[];
    assignedKecamatan: string[];
    isActive: boolean;
    permissions: UserPermissions;
  }>({
    id: '',
    username: '',
    namaLengkap: '',
    email: '',
    password: '',
    role: 'verifikator',
    jabatan: 'Petugas Verifikator Wilayah',
    wilayahTugas: kabupatenOptions[0] || 'Kabupaten Karawang',
    assignedKabupaten: [kabupatenOptions[0] || 'Kabupaten Karawang'],
    assignedKecamatan: ['ALL'],
    isActive: true,
    permissions: getRoleDefaultPermissions('verifikator'),
  });

  const [showPasswordInModal, setShowPasswordInModal] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [userToDelete, setUserToDelete] = useState<UserAccount | null>(null);
  const [isResetConfirmOpen, setIsResetConfirmOpen] = useState(false);

  // Available kecamatan options for current selected kabupaten in modal
  const availableKecamatansForSelectedKab = useMemo(() => {
    const curKab = formData.assignedKabupaten[0];
    if (!curKab || curKab === 'ALL') return [];
    return Array.from(
      new Set(
        registeredWilayah
          .filter((w) => isSameKabupaten(w.namaKabupaten, curKab))
          .map((w) => w.namaKecamatan)
          .filter(Boolean)
      )
    );
  }, [formData.assignedKabupaten, registeredWilayah]);

  // Open modal for adding
  const handleOpenAdd = () => {
    const defaultKab = kabupatenOptions[0] || 'Kabupaten Karawang';
    setEditingUser(null);
    setFormError(null);
    setFormData({
      id: 'usr-' + Date.now(),
      username: '',
      namaLengkap: '',
      email: '',
      password: '',
      role: 'verifikator',
      jabatan: 'Petugas Verifikator e-RDKK',
      wilayahTugas: defaultKab,
      assignedKabupaten: [defaultKab],
      assignedKecamatan: ['ALL'],
      isActive: true,
      permissions: getRoleDefaultPermissions('verifikator'),
    });
    setIsModalOpen(true);
  };

  // Open modal for editing
  const handleOpenEdit = (user: UserAccount) => {
    const isGlobal = isUserGlobalAdmin(user);
    const allowedKabs = getUserAllowedKabupatens(user, kabupatenOptions);
    const effectiveAssigned = isGlobal
      ? ['ALL']
      : allowedKabs.length > 0
      ? allowedKabs
      : [kabupatenOptions[0] || 'Kabupaten Karawang'];

    const allowedKecs = getUserAllowedKecamatans(user);

    setEditingUser(user);
    setFormError(null);
    setFormData({
      id: user.id,
      username: user.username,
      namaLengkap: user.namaLengkap,
      email: user.email || '',
      password: user.password,
      role: user.role,
      jabatan: user.jabatan,
      wilayahTugas: isGlobal ? user.wilayahTugas || 'Semua Wilayah' : effectiveAssigned.join(', '),
      assignedKabupaten: effectiveAssigned,
      assignedKecamatan: allowedKecs,
      isActive: user.isActive,
      permissions: { ...user.permissions },
    });
    setIsModalOpen(true);
  };

  // Change role presets
  const handleRoleChange = (role: 'super_admin' | 'verifikator' | 'penyuluh' | 'auditor') => {
    const defaultKab = kabupatenOptions[0] || 'Kabupaten Karawang';
    setFormData((prev) => {
      const nextAssigned =
        role === 'super_admin'
          ? ['ALL']
          : prev.assignedKabupaten.includes('ALL')
          ? [defaultKab]
          : prev.assignedKabupaten;
      const nextWilayahTugas =
        role === 'super_admin'
          ? 'Semua Wilayah'
          : nextAssigned.includes('ALL')
          ? 'Semua Wilayah'
          : nextAssigned.join(', ');

      return {
        ...prev,
        role,
        assignedKabupaten: nextAssigned,
        wilayahTugas: nextWilayahTugas,
        permissions: getRoleDefaultPermissions(role),
      };
    });
  };

  // Toggle specific permission
  const handleTogglePermission = (key: keyof UserPermissions) => {
    setFormData((prev) => ({
      ...prev,
      permissions: {
        ...prev.permissions,
        [key]: !prev.permissions[key],
      },
    }));
  };

  // Save handler
  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!formData.username.trim()) {
      setFormError('Username wajib diisi.');
      return;
    }

    if (!formData.password.trim()) {
      setFormError('Password wajib diisi.');
      return;
    }

    // Check username uniqueness if adding or changing username
    const exists = users.find(
      (u) =>
        u.username.toLowerCase() === formData.username.trim().toLowerCase() &&
        u.id !== formData.id
    );

    if (exists) {
      setFormError(`Username "${formData.username}" sudah digunakan pengguna lain.`);
      return;
    }

    const isGlobal =
      formData.role === 'super_admin' ||
      (formData.assignedKabupaten && formData.assignedKabupaten.includes('ALL'));

    const resolvedKabList = isGlobal
      ? ['ALL']
      : formData.assignedKabupaten &&
        formData.assignedKabupaten.length > 0 &&
        !formData.assignedKabupaten.includes('ALL')
      ? formData.assignedKabupaten.map((k) => k.trim()).filter(Boolean)
      : formData.wilayahTugas.trim() && !/semua|global|nasional|all/i.test(formData.wilayahTugas)
      ? [formData.wilayahTugas.trim()]
      : [kabupatenOptions[0] || 'Kabupaten Karawang'];

    const resolvedKecList =
      isGlobal || !formData.assignedKecamatan || formData.assignedKecamatan.includes('ALL')
        ? ['ALL']
        : formData.assignedKecamatan.map((k) => k.trim()).filter(Boolean);

    const wtDisplay = isGlobal
      ? formData.wilayahTugas.trim() || 'Semua Wilayah'
      : resolvedKecList.includes('ALL')
      ? resolvedKabList.join(', ')
      : `${resolvedKabList.join(', ')} (Kec. ${resolvedKecList.join(', ')})`;

    const savedUser: UserAccount = {
      id: formData.id || 'usr-' + Date.now(),
      username: formData.username.trim(),
      namaLengkap: formData.namaLengkap.trim() || formData.username.trim(),
      email: formData.email.trim(),
      password: formData.password.trim(),
      role: formData.role,
      jabatan: formData.jabatan.trim() || 'Staf Operasional',
      wilayahTugas: wtDisplay,
      assignedKabupaten: resolvedKabList,
      assignedKecamatan: resolvedKecList,
      activeKabupaten: isGlobal ? 'ALL' : resolvedKabList[0],
      isActive: formData.isActive,
      createdAt: editingUser?.createdAt || new Date().toLocaleString('id-ID'),
      lastLogin: editingUser?.lastLogin,
      permissions: formData.permissions,
    };

    onSaveUser(savedUser);
    setIsModalOpen(false);
    showToast(`Pengguna @${savedUser.username} berhasil disimpan!`);
  };

  // Initiate delete via modal (prevents window.confirm/alert blocks)
  const handleInitiateDelete = (user: UserAccount) => {
    if (user.username === 'pihc_klt') {
      showToast('Akun default utama "pihc_klt" dilindungi dan tidak boleh dihapus.');
      return;
    }
    if (currentUser?.id === user.id || currentUser?.username?.toLowerCase() === user.username.toLowerCase()) {
      showToast('Anda tidak dapat menghapus akun Anda sendiri saat sedang login.');
      return;
    }
    setUserToDelete(user);
  };

  // Confirm delete execution
  const handleConfirmDelete = () => {
    if (!userToDelete) return;
    const target = userToDelete;
    setUserToDelete(null);
    onDeleteUser(target.id, target.username);
    showToast(`Pengguna @${target.username} (${target.namaLengkap}) telah berhasil dihapus.`);
  };

  // Guaranteed deduplicated and filtered users
  const uniqueUsers: UserAccount[] = useMemo(() => deduplicateUsers(users), [users]);
  const filteredUsers: UserAccount[] = useMemo(() => {
    return uniqueUsers.filter((u: UserAccount) => {
      const q = searchTerm.toLowerCase().trim();
      const matchSearch =
        !q ||
        u.username.toLowerCase().includes(q) ||
        u.namaLengkap.toLowerCase().includes(q) ||
        u.jabatan.toLowerCase().includes(q) ||
        (u.wilayahTugas && u.wilayahTugas.toLowerCase().includes(q)) ||
        (u.assignedKabupaten && u.assignedKabupaten.join(' ').toLowerCase().includes(q));

      const matchRole = !roleFilter || u.role === roleFilter;
      return matchSearch && matchRole;
    });
  }, [uniqueUsers, searchTerm, roleFilter]);

  return (
    <div className="space-y-6">
      {/* Top Banner (Compact with Top Accent Border) */}
      <div className="bg-white rounded-xl p-3.5 border-t-4 border-t-purple-500 border-x border-b border-slate-200/90 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 mb-0.5">
            <span className="p-1.5 rounded-lg bg-purple-100 text-purple-800">
              <Shield className="w-4 h-4" />
            </span>
            <h2 className="text-xs sm:text-sm font-black text-slate-900">
              Manajemen Pengguna & Hak Akses (RBAC)
            </h2>
          </div>
          <p className="text-[11px] text-slate-500">
            Kelola kredensial akun, password, dan pembatasan hak akses operasional SI-PUPUK untuk menjaga integritas data subsidi.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start md:self-auto flex-wrap">
          <button
            onClick={() => setIsResetConfirmOpen(true)}
            title="Kembalikan akun default pihc_klt / user_karawang / user_subang"
            className="px-3.5 py-2 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-bold transition flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
            <span>Reset Akun Default</span>
          </button>

          <button
            onClick={handleOpenAdd}
            className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold transition flex items-center gap-1.5 shadow-xs"
          >
            <UserPlus className="w-4 h-4" />
            <span>Tambah Pengguna Baru</span>
          </button>
        </div>
      </div>

      {/* Featured Primary Account Highlight */}
      <div className="bg-gradient-to-r from-emerald-900 to-teal-900 rounded-2xl p-5 text-white shadow-lg border border-emerald-700/50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-white/10 backdrop-blur-md border border-white/20 flex items-center justify-center text-emerald-300 shrink-0">
            <KeyRound className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-black uppercase tracking-wider text-emerald-300">
                Akun Utama Sistem (Kredensial Default)
              </span>
              <span className="px-2 py-0.5 rounded text-[10px] font-extrabold bg-emerald-500/30 text-emerald-200 border border-emerald-400/30">
                Super Admin
              </span>
            </div>
            <div className="text-sm font-bold text-white mt-0.5">
              Username: <span className="font-mono text-emerald-300">pihc_klt</span> &bull; Sandi:{' '}
              <span className="font-mono text-emerald-300">klt3310</span>
            </div>
            <p className="text-xs text-emerald-100/80 mt-1">
              Memiliki kewenangan penuh: Akses Semua Wilayah, Audit NIK, Validasi Alokasi, Hak Impor/Ekspor, serta Manajemen Database.
            </p>
          </div>
        </div>

        <button
          onClick={() => {
            const pihcUser = users.find((u) => u.username === 'pihc_klt');
            if (pihcUser) handleOpenEdit(pihcUser);
          }}
          className="px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/30 text-white text-xs font-bold transition flex items-center gap-1.5 shrink-0 self-start sm:self-auto cursor-pointer"
        >
          <Edit3 className="w-3.5 h-3.5" />
          <span>Edit Kredensial pihc_klt</span>
        </button>
      </div>

      {/* Filter and User Count */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-1 max-w-md">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Cari username, nama lengkap, atau jabatan..."
              className="w-full pl-9 pr-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:ring-2 focus:ring-emerald-500"
          >
            <option value="">Semua Peran (Role)</option>
            <option value="super_admin">Super Admin</option>
            <option value="verifikator">Verifikator</option>
            <option value="auditor">Auditor</option>
            <option value="penyuluh">Penyuluh</option>
          </select>
        </div>

        <div className="text-xs text-slate-500">
          Total Terdaftar: <strong className="text-slate-800">{filteredUsers.length} Pengguna</strong>
        </div>
      </div>

      {/* User Accounts Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-800 text-white font-bold uppercase border-b border-slate-700">
              <tr>
                <th className="p-3.5">Pengguna & Username</th>
                <th className="p-3.5">Peran (Role)</th>
                <th className="p-3.5">Jabatan & Wilayah</th>
                <th className="p-3.5">Kata Sandi</th>
                <th className="p-3.5 text-center">Status</th>
                <th className="p-3.5">Hak Akses Aktif</th>
                <th className="p-3.5">Terakhir Login</th>
                <th className="p-3.5 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-slate-400">
                    Tidak ada pengguna yang cocok dengan filter pencarian.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((user: UserAccount, idx: number) => {
                  const permCount = Object.values(user.permissions).filter(Boolean).length;
                  const isCurrent = currentUser?.id === user.id;

                  return (
                    <tr key={`user-mgmt-${user.id || user.username}-${idx}`} className="hover:bg-slate-50 transition">
                      <td className="p-3.5">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-slate-100 text-emerald-800 border border-slate-200 flex items-center justify-center font-bold text-xs shrink-0">
                            {user.username.slice(0, 2).toUpperCase()}
                          </div>
                          <div>
                            <div className="font-extrabold text-slate-900 flex items-center gap-1.5">
                              <span>{user.namaLengkap}</span>
                              {user.username === 'pihc_klt' && (
                                <span className="px-1.5 py-0.2 rounded text-[9px] bg-emerald-100 text-emerald-800 font-bold">
                                  Default
                                </span>
                              )}
                              {isCurrent && (
                                <span className="px-1.5 py-0.2 rounded text-[9px] bg-blue-100 text-blue-800 font-bold">
                                  Anda
                                </span>
                              )}
                            </div>
                            <div className="font-mono text-emerald-700 text-[11px]">
                              @{user.username}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="p-3.5">
                        <span
                          className={`inline-block px-2.5 py-1 rounded-lg text-[10px] font-extrabold uppercase ${
                            user.role === 'super_admin'
                              ? 'bg-purple-100 text-purple-800 border border-purple-200'
                              : user.role === 'verifikator'
                              ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                              : user.role === 'auditor'
                              ? 'bg-amber-100 text-amber-800 border border-amber-200'
                              : 'bg-blue-100 text-blue-800 border border-blue-200'
                          }`}
                        >
                          {user.role.replace('_', ' ')}
                        </span>
                      </td>

                      <td className="p-3.5">
                        <div className="font-semibold text-slate-800">{user.jabatan}</div>
                        <div className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
                          <MapPin className="w-3 h-3 text-slate-400" />
                          <span>{user.wilayahTugas || 'Semua Wilayah'}</span>
                        </div>
                        <div className="mt-1 flex items-center gap-1 flex-wrap">
                          {isUserGlobalAdmin(user) ? (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-purple-50 text-purple-700 border border-purple-200">
                              🌐 Semua Wilayah (Global)
                            </span>
                          ) : (
                            <>
                              {getUserAllowedKabupatens(user, kabupatenOptions).map((kab: string) => (
                                <span
                                  key={kab}
                                  className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200"
                                >
                                  🔒 {kab}
                                </span>
                              ))}
                              {isUserGlobalKecamatan(user) ? (
                                <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                                  Semua Kecamatan
                                </span>
                              ) : (
                                getUserAllowedKecamatans(user).map((kec: string) => (
                                  <span
                                    key={kec}
                                    className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-amber-50 text-amber-900 border border-amber-300"
                                  >
                                    📍 Kec. {kec}
                                  </span>
                                ))
                              )}
                            </>
                          )}
                        </div>
                      </td>

                      <td className="p-3.5 font-mono text-slate-700">
                        <span className="bg-slate-100 px-2 py-1 rounded border border-slate-200 text-[11px]">
                          {user.password}
                        </span>
                      </td>

                      <td className="p-3.5 text-center">
                        {user.isActive ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                            <span>Aktif</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-700 bg-rose-50 px-2 py-0.5 rounded-full border border-rose-200">
                            <XCircle className="w-3 h-3 text-rose-600" />
                            <span>Nonaktif</span>
                          </span>
                        )}
                      </td>

                      <td className="p-3.5">
                        <span className="font-bold text-slate-800">{permCount} Hak Akses</span>
                        <div className="text-[10px] text-slate-500">
                          {user.permissions.canManageDatabase ? 'Akses Penuh DB' : 'Operasional Biasa'}
                        </div>
                      </td>

                      <td className="p-3.5 text-[11px] text-slate-500">
                        {user.lastLogin || 'Belum pernah login'}
                      </td>

                      <td className="p-3.5 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            onClick={() => handleOpenEdit(user)}
                            title="Edit Akun & Hak Akses"
                            className="p-1.5 rounded-lg bg-slate-100 hover:bg-emerald-100 text-slate-600 hover:text-emerald-800 transition"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleInitiateDelete(user)}
                            title={
                              user.username === 'pihc_klt'
                                ? 'Akun Super Admin dilindungi sistem'
                                : currentUser?.id === user.id || currentUser?.username === user.username
                                ? 'Akun Anda yang sedang aktif tidak dapat dihapus'
                                : 'Hapus Pengguna'
                            }
                            disabled={user.username === 'pihc_klt'}
                            className="p-1.5 rounded-lg bg-slate-100 hover:bg-rose-100 text-slate-600 hover:text-rose-700 disabled:opacity-30 disabled:cursor-not-allowed transition cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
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
      </div>

      {/* Modal Add / Edit User */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden animate-fade-in">
            {/* Modal Header */}
            <div className="p-5 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-xl bg-emerald-600 text-white">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">
                    {editingUser ? `Edit Pengguna: @${editingUser.username}` : 'Tambah Pengguna Baru'}
                  </h3>
                  <p className="text-xs text-slate-300">
                    Konfigurasikan informasi login, peran jabatan, dan rincian hak akses
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="w-8 h-8 rounded-lg bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Form Body */}
            <form onSubmit={handleFormSubmit} className="flex-1 overflow-y-auto p-6 space-y-5">
              {formError && (
                <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <div className="font-semibold leading-relaxed">{formError}</div>
                </div>
              )}

              {/* Account Credentials Group */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <span className="text-xs font-bold text-slate-800 uppercase tracking-wider block">
                  1. Informasi Login & Kredensial
                </span>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Username <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={formData.username}
                      onChange={(e) => setFormData({ ...formData, username: e.target.value })}
                      placeholder="cth: petugas_wilayah"
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Kata Sandi (Password) <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <input
                        type={showPasswordInModal ? 'text' : 'password'}
                        required
                        value={formData.password}
                        onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                        placeholder="Masukkan password"
                        className="w-full pl-3 pr-9 py-2 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPasswordInModal(!showPasswordInModal)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                      >
                        {showPasswordInModal ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Nama Lengkap
                    </label>
                    <input
                      type="text"
                      value={formData.namaLengkap}
                      onChange={(e) => setFormData({ ...formData, namaLengkap: e.target.value })}
                      placeholder="cth: Ir. Bambang Hermanto"
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Email Resmi (Opsional)
                    </label>
                    <input
                      type="email"
                      value={formData.email}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                      placeholder="nama@pupuk-indonesia.co.id"
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>
              </div>

              {/* Roles & Organization Group */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <span className="text-xs font-bold text-slate-800 uppercase tracking-wider block">
                  2. Peran & Penugasan Wilayah
                </span>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Peran (Role)
                    </label>
                    <select
                      value={formData.role}
                      onChange={(e) =>
                        handleRoleChange(e.target.value as 'super_admin' | 'verifikator' | 'penyuluh' | 'auditor')
                      }
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-800 focus:ring-2 focus:ring-emerald-500"
                    >
                      <option value="super_admin">Super Administrator</option>
                      <option value="verifikator">Verifikator e-RDKK</option>
                      <option value="auditor">Auditor Distribusi</option>
                      <option value="penyuluh">Penyuluh Lapangan</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Jabatan
                    </label>
                    <input
                      type="text"
                      value={formData.jabatan}
                      onChange={(e) => setFormData({ ...formData, jabatan: e.target.value })}
                      placeholder="cth: Verifikator Lapangan"
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Wilayah Tugas
                    </label>
                    <input
                      type="text"
                      value={formData.wilayahTugas}
                      onChange={(e) => {
                        const val = e.target.value;
                        setFormData((prev) => {
                          const isGlobal =
                            prev.role === 'super_admin' || prev.assignedKabupaten?.includes('ALL');
                          return {
                            ...prev,
                            wilayahTugas: val,
                            assignedKabupaten:
                              !isGlobal && val.trim() ? [val.trim()] : prev.assignedKabupaten,
                          };
                        });
                      }}
                      placeholder={`cth: ${kabupatenOptions[0] || 'Kabupaten Karawang'}`}
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>

                {/* Kabupaten Access Rights Field */}
                <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="block text-[11px] font-black text-slate-800 flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-emerald-700" />
                      <span>Hak Akses Kabupaten (Isolasi Data Sistem) *</span>
                    </label>
                    <span className="text-[10px] text-slate-500">
                      User hanya dapat mengakses data kabupaten ini
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <select
                        value={
                          formData.role === 'super_admin' || formData.assignedKabupaten?.includes('ALL')
                            ? 'ALL'
                            : formData.assignedKabupaten?.[0] || kabupatenOptions[0] || 'Kabupaten Karawang'
                        }
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val === 'ALL') {
                            setFormData((prev) => ({
                              ...prev,
                              assignedKabupaten: ['ALL'],
                              wilayahTugas: 'Semua Wilayah',
                            }));
                          } else {
                            setFormData((prev) => ({
                              ...prev,
                              assignedKabupaten: [val],
                              wilayahTugas: val,
                            }));
                          }
                        }}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      >
                        <optgroup label="Akses Spesifik per Kabupaten (Terisolasi)">
                          {Array.from(
                            new Set([
                              ...kabupatenOptions,
                              ...(formData.assignedKabupaten?.filter((k) => k && k !== 'ALL') || []),
                            ])
                          ).map((kab) => (
                            <option key={kab} value={kab}>
                              🔒 {kab}
                            </option>
                          ))}
                        </optgroup>
                        <optgroup label="Akses Global / Super Admin">
                          <option value="ALL">🌐 Semua Kabupaten (Akses Global / Admin PUD)</option>
                        </optgroup>
                      </select>
                    </div>

                    <div className="text-[11px] text-slate-600 flex items-center gap-1.5 px-2 py-1 bg-slate-50 rounded-lg border border-slate-200">
                      <span className="font-bold text-slate-800">Status Akses:</span>
                      {formData.assignedKabupaten?.includes('ALL') || formData.role === 'super_admin' ? (
                        <span className="text-purple-700 font-extrabold">Bebas Akses Semua Kabupaten</span>
                      ) : (
                        <span className="text-emerald-800 font-bold">
                          Terkunci di {formData.assignedKabupaten?.[0] || kabupatenOptions[0] || 'Kabupaten'}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Kecamatan Access Rights Field */}
                  {!formData.assignedKabupaten?.includes('ALL') && formData.role !== 'super_admin' && (
                    <div className="pt-2 border-t border-slate-200 mt-2 space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="block text-[11px] font-black text-slate-800 flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-amber-700" />
                          <span>Hak Akses Kecamatan (Pembatasan Wilayah Tugas) *</span>
                        </label>
                        <span className="text-[10px] text-slate-500">
                          Pengguna dibatasi hanya dapat mengakses kecamatan ini
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <select
                          value={
                            formData.assignedKecamatan?.includes('ALL') || !formData.assignedKecamatan?.length
                              ? 'ALL'
                              : formData.assignedKecamatan[0]
                          }
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val === 'ALL') {
                              setFormData((prev) => ({
                                ...prev,
                                assignedKecamatan: ['ALL'],
                              }));
                            } else {
                              setFormData((prev) => ({
                                ...prev,
                                assignedKecamatan: [val],
                              }));
                            }
                          }}
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        >
                          <option value="ALL">🌐 Semua Kecamatan (Seluruh Kabupaten Tugas)</option>
                          {availableKecamatansForSelectedKab.length > 0 ? (
                            <optgroup label={`Kecamatan Terdaftar di ${formData.assignedKabupaten[0]}`}>
                              {availableKecamatansForSelectedKab.map((kec) => (
                                <option key={kec} value={kec}>
                                  📍 Kec. {kec}
                                </option>
                              ))}
                            </optgroup>
                          ) : (
                            <optgroup label="Pilih Kecamatan">
                              {formData.assignedKecamatan
                                ?.filter((k) => k !== 'ALL')
                                .map((kec) => (
                                  <option key={kec} value={kec}>
                                    📍 Kec. {kec}
                                  </option>
                                ))}
                            </optgroup>
                          )}
                        </select>

                        <div className="text-[11px] text-slate-600 flex items-center gap-1.5 px-2 py-1 bg-slate-50 rounded-lg border border-slate-200">
                          <span className="font-bold text-slate-800">Akses Kecamatan:</span>
                          {formData.assignedKecamatan?.includes('ALL') || !formData.assignedKecamatan?.length ? (
                            <span className="text-emerald-700 font-bold">Semua Kecamatan di Kabupaten</span>
                          ) : (
                            <span className="text-amber-800 font-extrabold">
                              Terkunci di Kec. {formData.assignedKecamatan.join(', ')}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                <div className="pt-1 flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="isActive"
                    checked={formData.isActive}
                    onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
                    className="rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                  />
                  <label htmlFor="isActive" className="text-xs font-bold text-slate-700 cursor-pointer">
                    Akun Aktif (Dapat Login ke Aplikasi)
                  </label>
                </div>
              </div>

              {/* Granular Permissions Checkboxes */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                    3. Rincian Hak Akses Modul (Granular Permissions)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setFormData((prev) => ({
                        ...prev,
                        permissions: { ...ALL_PERMISSIONS_GRANTED },
                      }))
                    }
                    className="text-[11px] font-bold text-emerald-700 hover:underline"
                  >
                    Beri Semua Hak Akses
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  {[
                    { key: 'canViewDashboard' as const, label: 'Akses Dashboard Ringkasan Utama' },
                    { key: 'canViewAudit' as const, label: 'Akses Audit & Deteksi Anomali NIK' },
                    { key: 'canViewByNameNik' as const, label: 'Akses By Name By NIK' },
                    { key: 'canViewRekapitulasi' as const, label: 'Akses Rekapitulasi Alokasi Pupuk' },
                    { key: 'canViewMasterData' as const, label: 'Lihat Master Data Petani (e-RDKK)' },
                    { key: 'canAddFarmer' as const, label: 'Tambah Baris Petani Baru' },
                    { key: 'canEditFarmer' as const, label: 'Ubah Data Petani' },
                    { key: 'canDeleteFarmer' as const, label: 'Hapus Data Petani' },
                    { key: 'canImportExcel' as const, label: 'Impor Master Data Excel / CSV' },
                    { key: 'canExportExcel' as const, label: 'Ekspor Laporan & Data ke Excel' },
                    { key: 'canManageUsers' as const, label: 'Kelola Hak Akses & Pengguna' },
                    { key: 'canManageDatabase' as const, label: 'Kelola Database (Backup, Restore, Hapus)' },
                  ].map((perm) => (
                    <label
                      key={perm.key}
                      className="p-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 flex items-center gap-2 cursor-pointer transition"
                    >
                      <input
                        type="checkbox"
                        checked={formData.permissions[perm.key]}
                        onChange={() => handleTogglePermission(perm.key)}
                        className="rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                      />
                      <span className="text-[11px] font-medium text-slate-800">{perm.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Modal Footer Buttons */}
              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold transition shadow-xs"
                >
                  Simpan Pengguna
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Hapus Pengguna (In-App Dialog - Bebas Masalah window.confirm di iframe) */}
      {userToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/75 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-rose-200 space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-black text-slate-900 leading-snug">
                  Hapus Akun Pengguna?
                </h3>
                <p className="text-xs text-slate-500">Konfirmasi tindakan penghapusan akun</p>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/90 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">Username:</span>
                <span className="font-mono font-bold text-slate-900">@{userToDelete.username}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">Nama Lengkap:</span>
                <span className="font-bold text-slate-900">{userToDelete.namaLengkap}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">Peran / Role:</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-slate-200 text-slate-800 uppercase">
                  {userToDelete.role}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">Wilayah Tugas:</span>
                <span className="font-medium text-slate-700 truncate max-w-[200px]" title={userToDelete.assignedKabupaten?.join(', ') || userToDelete.wilayahTugas || '-'}>
                  {userToDelete.assignedKabupaten?.join(', ') || userToDelete.wilayahTugas || '-'}
                </span>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="leading-relaxed">
                Akun ini akan dihapus secara permanen dari sistem dan tidak dapat login kembali. Tindakan ini tidak dapat dibatalkan.
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setUserToDelete(null)}
                className="px-4 py-2.5 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-bold transition cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-md shadow-rose-600/30 flex items-center gap-1.5 transition cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Ya, Hapus Pengguna</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Reset Akun Default */}
      {isResetConfirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/75 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-amber-200 space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                <RotateCcw className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-black text-slate-900 leading-snug">
                  Reset Akun ke Default?
                </h3>
                <p className="text-xs text-slate-500">Kembalikan daftar akun awal sistem</p>
              </div>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Tindakan ini akan mengembalikan akun bawaan sistem (<code className="bg-slate-100 px-1 py-0.5 rounded text-emerald-800 font-mono">pihc_klt</code>, <code className="bg-slate-100 px-1 py-0.5 rounded text-emerald-800 font-mono">user_karawang</code>, <code className="bg-slate-100 px-1 py-0.5 rounded text-emerald-800 font-mono">user_subang</code>).
            </p>

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setIsResetConfirmOpen(false)}
                className="px-4 py-2.5 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-bold transition cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsResetConfirmOpen(false);
                  onResetDefaultUsers();
                }}
                className="px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shadow-md shadow-amber-600/30 flex items-center gap-1.5 transition cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Ya, Reset Sekarang</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
