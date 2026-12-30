import React, { useState, useMemo } from 'react';
import * as XLSX from 'xlsx';
import { readExcelRowsInWorker } from '../utils/xlsxWorker';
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
    adminScope: 'central' | 'kabupaten';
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
    password: 'Pupuk123',
    role: 'verifikator',
    adminScope: 'kabupaten',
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
  const [importRows, setImportRows] = useState<any[]>([]);
  const [importMessage, setImportMessage] = useState('');
  const [isImporting, setIsImporting] = useState(false);
  const [importResultRows, setImportResultRows] = useState<Array<{ row: number; username: string; ok: boolean; error?: string }>>([]);
  const [importCreatedCount, setImportCreatedCount] = useState(0);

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
    const defaultKab = (!isUserGlobalAdmin(currentUser) && currentUser?.activeKabupaten) || kabupatenOptions[0] || 'Kabupaten Karawang';
    setEditingUser(null);
    setFormError(null);
    setFormData({
      id: 'usr-' + Date.now(),
      username: '',
      namaLengkap: '',
      email: '',
      password: 'Pupuk123',
      role: 'verifikator',
      adminScope: isUserGlobalAdmin(currentUser) ? 'central' : 'kabupaten',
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
      password: '',
      role: user.role,
      adminScope: user.adminScope || (isGlobal ? 'central' : 'kabupaten'),
      jabatan: user.jabatan,
      wilayahTugas: isGlobal ? user.wilayahTugas || 'Semua Wilayah' : effectiveAssigned.join(', '),
      assignedKabupaten: effectiveAssigned,
      assignedKecamatan: allowedKecs,
      isActive: user.isActive,
      permissions: { ...getRoleDefaultPermissions(user.role), ...(user.permissions || {}) },
    });
    setIsModalOpen(true);
  };

  // Change role presets
  const handleRoleChange = (role: 'super_admin' | 'verifikator' | 'penyuluh' | 'auditor') => {
    const defaultKab = (!isUserGlobalAdmin(currentUser) && currentUser?.activeKabupaten) || kabupatenOptions[0] || 'Kabupaten Karawang';
    setFormData((prev) => {
      const nextScope = role === 'super_admin'
        ? (isUserGlobalAdmin(currentUser) ? prev.adminScope : 'kabupaten')
        : 'kabupaten';
      const nextAssigned = role === 'super_admin' && nextScope === 'central'
        ? ['ALL']
        : (!isUserGlobalAdmin(currentUser) ? [defaultKab] : (prev.assignedKabupaten.includes('ALL') ? [defaultKab] : prev.assignedKabupaten));
      const nextWilayahTugas = role === 'super_admin' && nextScope === 'central'
        ? 'Semua Wilayah'
        : nextAssigned.join(', ');

      return {
        ...prev,
        role,
        adminScope: nextScope,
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

    if ((!editingUser || formData.password.trim()) && !/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{6,}$/.test(formData.password.trim())) {
      setFormError('Password minimal 6 karakter dan wajib mengandung huruf besar, huruf kecil, serta angka.');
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

    if (!formData.assignedKecamatan?.length && !(formData.role === 'super_admin' && formData.adminScope === 'central')) {
      setFormError('Pilih minimal satu kecamatan atau centang Semua Kecamatan.');
      return;
    }

    const isGlobal =
      (formData.role === 'super_admin' && formData.adminScope === 'central') ||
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
      adminScope: formData.role === 'super_admin' ? formData.adminScope : undefined,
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


  const importPermissionKeys: Array<keyof UserPermissions> = [
    'canViewDashboard', 'canViewAudit', 'canViewByNameNik', 'canViewRekapitulasi',
    'canViewMasterData', 'canAddFarmer', 'canEditFarmer', 'canDeleteFarmer',
    'canImportExcel', 'canExportExcel', 'canManageWilayah', 'canManageUsers',
    'canManageDatabase', 'canPushDatabase', 'canViewWilayahKecamatan',
    'canViewMasterWilayah', 'canViewTransaksiPetani', 'canViewMonitoringTebusan',
    'canViewKiosCoverage',
  ];
  const importPermissionLabels = [
    'Dashboard', 'Audit', 'Cari Nama / NIK', 'Rekapitulasi', 'Master Data',
    'Tambah Petani', 'Edit Petani', 'Hapus Petani', 'Impor Excel', 'Ekspor Excel',
    'Kelola Wilayah', 'Kelola Pengguna', 'Kelola Database', 'Push Database',
    'Wilayah Kecamatan', 'Master Wilayah', 'Transaksi Petani',
    'Monitoring Tebusan', 'Cakupan Kios',
  ];

  const handleDownloadImportTemplate = () => {
    const identityHeaders = ['Username', 'Nama Lengkap', 'Email', 'Role', 'Kabupaten', 'Kecamatan', 'Jabatan'];
    const groupRow = ['Identitas', '', '', '', '', '', '', 'Jenis Hak'];
    const headerRow = [...identityHeaders, ...importPermissionLabels.map((label) => `Item Hak Akses - ${label}`)];
    const sheet = XLSX.utils.aoa_to_sheet([groupRow, headerRow]);
    sheet['!merges'] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 6 } },
      { s: { r: 0, c: 7 }, e: { r: 0, c: 25 } },
    ];
    sheet['!cols'] = [...identityHeaders.map(() => ({ wch: 22 })), ...importPermissionLabels.map(() => ({ wch: 22 }))];
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, 'Impor Pengguna');
    XLSX.writeFile(book, 'Template_Impor_Pengguna_SIPUPUK.xlsx');
  };

  const handleImportFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    setImportRows([]);
    setImportResultRows([]);
    setImportCreatedCount(0);
    setImportMessage('');
    if (!file) return;
    try {
      const rows = await readExcelRowsInWorker(file);
      if (rows.length < 2 || String(rows[0]?.[7] || '').trim() !== 'Jenis Hak' || !String(rows[1]?.[7] || '').startsWith('Item Hak Akses - ')) {
        throw new Error('Format Excel tidak sesuai template SIPUPUK. Unduh template resmi terlebih dahulu.');
      }
      const parsed = rows.slice(2).map((cells, index) => {
        const permissions: Record<string, unknown> = {};
        importPermissionKeys.forEach((key, permissionIndex) => {
          const value = cells[7 + permissionIndex];
          permissions[key] = value === 1 || String(value).trim() === '1'
            ? true
            : value === 0 || String(value).trim() === '0'
              ? false
              : value;
        });
        return {
          rowNumber: index + 3,
          username: String(cells[0] || '').trim(),
          namaLengkap: String(cells[1] || '').trim(),
          email: String(cells[2] || '').trim(),
          role: String(cells[3] || '').trim().toLowerCase(),
          kabupaten: String(cells[4] || '').trim(),
          kecamatan: String(cells[5] || 'ALL').trim(),
          jabatan: String(cells[6] || '').trim(),
          permissions,
        };
      }).filter((item) => item.username || item.namaLengkap || item.kabupaten);
      if (!parsed.length) throw new Error('Tidak ditemukan baris pengguna pada Excel.');
      setImportRows(parsed);
      setImportMessage(`${parsed.length} baris siap diperiksa dan diimpor.`);
    } catch (error) {
      setImportMessage(error instanceof Error ? error.message : 'Gagal membaca file Excel.');
    } finally {
      event.target.value = '';
    }
  };

  const handleSubmitBulkImport = async () => {
    if (!importRows.length || isImporting) return;
    setIsImporting(true);
    setImportMessage('');
    try {
      const response = await fetch('/api/users/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ users: importRows }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'Impor pengguna gagal.');
      const failures = (result.results || []).filter((item: any) => !item.ok);
      setImportResultRows(result.results || []);
      setImportCreatedCount(Number(result.created) || 0);
      setImportMessage(`Selesai: ${result.created || 0} akun dibuat, ${result.failed || 0} baris gagal.${failures.length ? ' Periksa username dan nomor baris pada hasil impor.' : ''}`);
      setImportRows([]);
      
    } catch (error) {
      setImportMessage(error instanceof Error ? error.message : 'Terjadi kesalahan saat impor.');
    } finally {
      setIsImporting(false);
    }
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
    <div className="sipupuk-module space-y-6 sipupuk-users-module">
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
        </div>

        <div className="flex items-center gap-2 self-start md:self-auto flex-wrap">
          <button
            onClick={handleOpenAdd}
            className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold transition flex items-center gap-1.5 shadow-xs"
          >
            <UserPlus className="w-4 h-4" />
            <span>Tambah Pengguna Baru</span>
          </button>
        </div>
      </div>


      {currentUser?.role === 'super_admin' && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
          <div>
            <h3 className="text-sm font-black text-slate-900">Impor Pengguna & Hak Akses dari Excel</h3>
            <p className="mt-1 text-xs text-slate-600">Khusus Super Admin. Import hanya membuat akun baru; username duplikat ditolak. Password awal Pupuk123 wajib diganti saat login pertama.</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={handleDownloadImportTemplate} className="rounded-xl border border-emerald-700 bg-white px-3 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100">Unduh Template Excel</button>
            <label className="cursor-pointer rounded-xl bg-emerald-700 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-800">
              Pilih File Excel
              <input type="file" accept=".xlsx,.xls" onChange={handleImportFile} className="hidden" />
            </label>
            {importRows.length > 0 && <span className="text-xs font-semibold text-slate-700">{importRows.length} baris terdeteksi</span>}
            <button type="button" disabled={!importRows.length || isImporting} onClick={handleSubmitBulkImport} className="rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-40">{isImporting ? 'Mengimpor...' : 'Impor Pengguna'}</button>
          </div>
          {importMessage && <p className="text-xs font-semibold text-slate-700">{importMessage}</p>}
          {importRows.length > 0 && <p className="text-[11px] text-slate-500">Pratinjau: {importRows.slice(0, 5).map((row) => row.username || '(username kosong)').join(', ')}{importRows.length > 5 ? ', ...' : ''}. Username yang sudah terdaftar akan ditolak dan tidak ditimpa.</p>}
          {importResultRows.length > 0 && (
            <div className="max-h-48 overflow-y-auto rounded-xl border border-slate-200 bg-white p-3">
              <p className="mb-2 text-xs font-bold text-slate-700">Rincian hasil per baris</p>
              <ul className="space-y-1 text-[11px]">
                {importResultRows.map((item) => (
                  <li key={`${item.row}-${item.username}`} className={item.ok ? 'text-emerald-700' : 'text-rose-700'}>
                    Baris {item.row} · {item.username || '(username kosong)'} — {item.ok ? 'Berhasil dibuat' : item.error || 'Gagal'}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {importCreatedCount > 0 && (
            <button type="button" onClick={() => window.location.reload()} className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100">
              Muat Ulang Daftar Pengguna
            </button>
          )}
        </div>
      )}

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
                          {user.password ? '••••••••' : 'Hash disimpan di server'}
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
                              currentUser?.id === user.id || currentUser?.username === user.username
                                ? 'Akun Anda yang sedang aktif tidak dapat dihapus'
                                : 'Hapus Pengguna'
                            }
                            disabled={currentUser?.id === user.id}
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
        <div className="sipupuk-user-edit-overlay w-full min-h-screen bg-white">
          <div className="sipupuk-user-edit-modal min-h-screen w-full flex flex-col bg-white overflow-hidden border border-slate-200 rounded-2xl shadow-sm">
            {/* Modal Header */}
            <div className="sipupuk-user-edit-header p-5 bg-slate-900 text-white flex items-center justify-between shadow-md">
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
            <form onSubmit={handleFormSubmit} className="sipupuk-user-edit-form flex-1 overflow-y-auto p-6 space-y-5">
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
                      Kata Sandi (Password) {editingUser ? '(opsional, isi untuk mengganti)' : <span className="text-rose-500">*</span>}
                    </label>
                    <div className="relative">
                      <input
                        type={showPasswordInModal ? 'text' : 'password'}
                        required={!editingUser}
                        value={formData.password}
                        onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                        placeholder={editingUser ? 'Kosongkan jika tidak mengubah password' : 'Default: Pupuk123 (min. 6 karakter, huruf besar/kecil & angka)'}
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

                  {formData.role === 'super_admin' && (
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Lingkup Super Admin</label>
                      <select
                        value={formData.adminScope}
                        disabled={!isUserGlobalAdmin(currentUser)}
                        onChange={(e) => {
                          const scope = e.target.value as 'central' | 'kabupaten';
                          const assigned = scope === 'central' ? ['ALL'] : [currentUser?.activeKabupaten || kabupatenOptions[0]];
                          setFormData(prev => ({ ...prev, adminScope: scope, assignedKabupaten: assigned, wilayahTugas: scope === 'central' ? 'Semua Wilayah' : assigned[0] }));
                        }}
                        className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-800 focus:ring-2 focus:ring-emerald-500 disabled:bg-slate-100"
                      >
                        <option value="central">Super Admin Pusat</option>
                        <option value="kabupaten">Super Admin Kabupaten</option>
                      </select>
                    </div>
                  )}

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
                        disabled={!isUserGlobalAdmin(currentUser)}
                        value={
                          (formData.role === 'super_admin' && formData.adminScope === 'central') || formData.assignedKabupaten?.includes('ALL')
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
                          <option value="ALL" disabled={!isUserGlobalAdmin(currentUser)}>🌐 Semua Kabupaten (Akses Global / Admin PUD)</option>
                        </optgroup>
                      </select>
                    </div>

                    <div className="text-[11px] text-slate-600 flex items-center gap-1.5 px-2 py-1 bg-slate-50 rounded-lg border border-slate-200">
                      <span className="font-bold text-slate-800">Status Akses:</span>
                      {(formData.role === 'super_admin' && formData.adminScope === 'central') || formData.assignedKabupaten?.includes('ALL') ? (
                        <span className="text-purple-700 font-extrabold">Bebas Akses Semua Kabupaten</span>
                      ) : (
                        <span className="text-emerald-800 font-bold">
                          Terkunci di {formData.assignedKabupaten?.[0] || kabupatenOptions[0] || 'Kabupaten'}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Kecamatan Access Rights Field */}
              {!formData.assignedKabupaten?.includes('ALL') && !(formData.role === 'super_admin' && formData.adminScope === 'central') && (
                <div className="pt-2 border-t border-slate-200 mt-2 space-y-2">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <label className="text-[11px] font-black text-slate-800 flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5 text-amber-700" />Hak Akses Kecamatan</label>
                    <span className="text-[10px] text-slate-500">Pilih semua, satu, atau beberapa kecamatan.</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <label className="px-3 py-2 rounded-lg border bg-slate-50 text-xs font-semibold flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" checked={formData.assignedKecamatan?.includes('ALL') || !formData.assignedKecamatan?.length} onChange={(e) => setFormData(prev => ({ ...prev, assignedKecamatan: e.target.checked ? ['ALL'] : [] }))} /> Semua Kecamatan
                    </label>
                    {availableKecamatansForSelectedKab.map((kec) => (
                      <label key={kec} className="px-3 py-2 rounded-lg border bg-white text-xs flex items-center gap-2 cursor-pointer">
                        <input type="checkbox" checked={!formData.assignedKecamatan?.includes('ALL') && formData.assignedKecamatan?.some(item => isSameKecamatan(item, kec))} onChange={(e) => setFormData(prev => {
                          const current = (prev.assignedKecamatan || []).filter(item => item !== 'ALL');
                          const next = e.target.checked ? [...current, kec] : current.filter(item => !isSameKecamatan(item, kec));
                          return { ...prev, assignedKecamatan: next.length ? next : [] };
                        })} /> Kec. {kec}
                      </label>
                    ))}
                    {availableKecamatansForSelectedKab.length === 0 && <span className="text-[11px] text-slate-500">Belum ada daftar kecamatan untuk Kabupaten ini. Daftar akan tersedia setelah data wilayah dimuat.</span>}
                  </div>
                  <p className="text-[11px] text-slate-600">Akses tersimpan: <strong className="text-emerald-800">{formData.assignedKecamatan?.includes('ALL') || !formData.assignedKecamatan?.length ? 'Semua Kecamatan' : formData.assignedKecamatan.join(', ')}</strong></p>
                </div>
              )}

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
              </div>

              {/* Matriks perizinan ditampilkan pada halaman penuh agar mudah diperiksa */}
              <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
                <div className="p-4 md:p-5 bg-slate-50 border-b border-slate-200 flex items-center justify-between flex-wrap gap-3">
                  <div>
                    <h4 className="text-sm font-black text-slate-900">Tabel Perizinan Pengguna</h4>
                    <p className="text-xs text-slate-500 mt-1">Atur izin per modul. Kolom tindakan hanya aktif jika modul terkait diizinkan.</p>
                  </div>
                  <button type="button" onClick={() => setFormData(prev => ({ ...prev, permissions: { ...ALL_PERMISSIONS_GRANTED } }))} className="text-xs font-bold text-emerald-700 hover:underline">Centang Semua</button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[760px] text-xs text-left">
                    <thead className="bg-slate-800 text-white">
                      <tr><th className="p-3">Modul</th><th className="p-3 text-center">Lihat</th><th className="p-3 text-center">Edit</th><th className="p-3 text-center">Tambah</th><th className="p-3 text-center">Hapus</th></tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {([
                        { label: 'Dashboard Utama', view: 'canViewDashboard' as const },
                        { label: 'Audit & Deteksi Anomali NIK', view: 'canViewAudit' as const },
                        { label: 'By Name By NIK', view: 'canViewByNameNik' as const },
                        { label: 'Rekapitulasi Alokasi', view: 'canViewRekapitulasi' as const },
                        { label: 'Master Data e-RDKK', view: 'canViewMasterData' as const, add: 'canAddFarmer' as const, edit: 'canEditFarmer' as const, remove: 'canDeleteFarmer' as const },
                        { label: 'Wilayah Kecamatan', view: 'canViewWilayahKecamatan' as const, add: 'canManageWilayah' as const, edit: 'canManageWilayah' as const, remove: 'canManageWilayah' as const },
                        { label: 'Master Wilayah & Desa', view: 'canViewMasterWilayah' as const, add: 'canManageWilayah' as const, edit: 'canManageWilayah' as const, remove: 'canManageWilayah' as const },
                        { label: 'Transaksi Kartu Tani & i-Pubers', view: 'canViewTransaksiPetani' as const, add: 'canImportExcel' as const },
                        { label: 'Monitoring Tebusan', view: 'canViewMonitoringTebusan' as const },
                        { label: 'Cakupan Kios', view: 'canViewKiosCoverage' as const, edit: 'canManageWilayah' as const },
                        { label: 'Kelola Pengguna', view: 'canManageUsers' as const, add: 'canManageUsers' as const, edit: 'canManageUsers' as const, remove: 'canManageUsers' as const },
                        { label: 'Kelola Database', view: 'canManageDatabase' as const, edit: 'canManageDatabase' as const },
                        ...(formData.role === 'super_admin' ? [{ label: 'Push Database ke MariaDB', view: 'canManageDatabase' as const, add: 'canPushDatabase' as const }] : []),
                      ] as Array<{ label: string; view: keyof UserPermissions; edit?: keyof UserPermissions; add?: keyof UserPermissions; remove?: keyof UserPermissions }>).map(item => {
                        const renderPermission = (key?: keyof UserPermissions) => key ? (
                          <input aria-label={`${item.label} - ${key}`} type="checkbox" checked={Boolean(formData.permissions[key])} onChange={() => handleTogglePermission(key)} className="w-4 h-4 rounded text-emerald-600" />
                        ) : <span className="text-slate-300">—</span>;
                        return <tr key={item.label} className="hover:bg-slate-50">
                          <td className="p-3 font-semibold text-slate-700">{item.label}</td>
                          <td className="p-3 text-center">{renderPermission(item.view)}</td>
                          <td className="p-3 text-center">{renderPermission(item.edit)}</td>
                          <td className="p-3 text-center">{renderPermission(item.add)}</td>
                          <td className="p-3 text-center">{renderPermission(item.remove)}</td>
                        </tr>;
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="p-4 border-t border-slate-100 bg-slate-50 space-y-2">
                  <div className="flex flex-wrap gap-4 text-xs">
                    <label className="flex items-center gap-2 font-medium text-slate-700">Impor Excel / CSV <input type="checkbox" checked={Boolean(formData.permissions.canImportExcel)} onChange={() => handleTogglePermission('canImportExcel')} className="w-4 h-4 rounded text-emerald-600" /></label>
                    <label className="flex items-center gap-2 font-medium text-slate-700">Ekspor Data / Laporan <input type="checkbox" checked={Boolean(formData.permissions.canExportExcel)} onChange={() => handleTogglePermission('canExportExcel')} className="w-4 h-4 rounded text-emerald-600" /></label>
                  </div>
                  <p className="text-[11px] text-slate-500">Akses pembuatan database baru hanya diberikan kepada Super Admin Pusat. Hak Push untuk Super Admin diverifikasi kembali oleh server.</p>
                </div>
              </section>

              {/* Modal Footer Buttons */}
              <div className="sipupuk-user-edit-footer pt-2 flex items-center justify-end gap-2">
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


    </div>
  );
};
