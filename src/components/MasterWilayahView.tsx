import React, { useState, useMemo } from 'react';
import {
  MapPin,
  Building2,
  Users,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Plus,
  Trash2,
  Search,
  Filter,
  ArrowRight,
  RefreshCw,
  Layers,
  Globe,
  Lock,
  Unlock,
  Edit3,
  Download,
  Upload,
  Check,
  X,
  FileSpreadsheet,
  ChevronRight,
  Sprout,
  BarChart3,
  Calendar,
} from 'lucide-react';
import {
  UserAccount,
  PetaniRecord,
  ActiveTab,
  FarmerAggregated,
} from '../types/fertilizer';
import { TransaksiKartuTani, TransaksiIpubers } from '../types/transaksi';
import { deduplicateUsers, isUserGlobalAdmin, getUserAllowedKabupatens } from '../utils/auth';
import {
  RegisteredWilayah,
  getStoredWilayahList,
  saveStoredWilayahList,
  addRegisteredKecamatan,
  removeRegisteredKecamatan,
  removeRegisteredKabupaten,
  getAllKnownKabupatenList,
  normalizeKabupaten,
  normalizeKecamatan,
  isSameKabupaten,
} from '../utils/wilayahUtils';
import { RegisteredDesa, lookupDesaByKode } from '../utils/desaUtils';
import { downloadDesaTemplate, parseMasterDesaExcel } from '../utils/excelHandler';

interface MasterWilayahViewProps {
  users: UserAccount[];
  currentUser: UserAccount | null;
  registeredWilayah: RegisteredWilayah[];
  registeredDesa?: RegisteredDesa[];
  onAddDesa?: (entry: RegisteredDesa) => void;
  onRemoveDesa?: (kodeDesa: string, kabupaten?: string) => void;
  onSaveDesaList?: (list: RegisteredDesa[], updatedWilayah?: RegisteredWilayah[]) => void;
  onSaveWilayahList?: (list: RegisteredWilayah[]) => void;
  allRecords: PetaniRecord[];
  scopedRecords: PetaniRecord[];
  allKartuTani: TransaksiKartuTani[];
  allIpubers: TransaksiIpubers[];
  onSaveUser: (user: UserAccount) => void;
  onBatchSaveUsers: (users: UserAccount[]) => void;
  onSelectWilayah: (kab: string, kec: string) => void;
  onChangeActiveKabupaten: (kab: string) => void;
  onAddKabupatenKecamatan: (kab: string, kec: string) => void;
  onRequestDeleteKabupaten: (kab: string) => void;
  onRequestDeleteKecamatan: (kab: string, kec: string) => void;
  onNavigateTab: (tab: ActiveTab) => void;
  showToast: (msg: string) => void;
}

export const MasterWilayahView: React.FC<MasterWilayahViewProps> = ({
  users,
  currentUser,
  registeredWilayah,
  registeredDesa = [],
  onAddDesa,
  onRemoveDesa,
  onSaveDesaList,
  onSaveWilayahList,
  allRecords,
  scopedRecords,
  allKartuTani,
  allIpubers,
  onSaveUser,
  onBatchSaveUsers,
  onSelectWilayah,
  onChangeActiveKabupaten,
  onAddKabupatenKecamatan,
  onRequestDeleteKabupaten,
  onRequestDeleteKecamatan,
  onNavigateTab,
  showToast,
}) => {
  const isGlobalAdmin = isUserGlobalAdmin(currentUser);
  const canManageMatrix = isGlobalAdmin || Boolean(currentUser?.permissions?.canManageUsers);

  const [activeSubTab, setActiveSubTab] = useState<'matrix' | 'catalog' | 'registry' | 'desa'>(
    () => (isGlobalAdmin ? 'matrix' : 'catalog')
  );
  const [searchTerm, setSearchTerm] = useState('');
  const [kabupatenFilter, setKabupatenFilter] = useState('');

  // Form states for adding new desa
  const [desaKabupaten, setDesaKabupaten] = useState('');
  const [desaKecamatan, setDesaKecamatan] = useState('');
  const [desaKode, setDesaKode] = useState('');
  const [desaNama, setDesaNama] = useState('');
  const [testKodeInput, setTestKodeInput] = useState('');
  const [searchDesaTerm, setSearchDesaTerm] = useState('');

  // Excel import states for Master Desa
  const [previewDesaList, setPreviewDesaList] = useState<RegisteredDesa[]>([]);
  const [isProcessingDesaExcel, setIsProcessingDesaExcel] = useState(false);
  const [desaExcelError, setDesaExcelError] = useState('');
  const desaFileInputRef = React.useRef<HTMLInputElement>(null);

  const handleDesaFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setDesaExcelError('');
    setIsProcessingDesaExcel(true);
    try {
      const targetKab = desaKabupaten || knownKabupatens[0] || 'Kabupaten Karawang';
      const targetKec = desaKecamatan || (registeredWilayah.find((w) => w.namaKabupaten === targetKab)?.namaKecamatan || 'Rawamerta');
      const list = await parseMasterDesaExcel(file, targetKab, targetKec);
      if (list.length === 0) {
        throw new Error('Tidak ada baris data desa yang valid dibaca dari file Excel.');
      }
      setPreviewDesaList(list);
    } catch (err: any) {
      setDesaExcelError(err?.message || 'Gagal membaca file Excel Desa. Pastikan format kolom sesuai.');
      setPreviewDesaList([]);
    } finally {
      setIsProcessingDesaExcel(false);
    }
  };

  const handleConfirmDesaImport = () => {
    if (previewDesaList.length === 0) return;
    let count = 0;
    const current = [...registeredDesa];

    previewDesaList.forEach((d) => {
      const cleanKode = d.kodeDesa.trim().toLowerCase();
      const cleanKab = d.namaKabupaten.trim().toLowerCase();

      const existingIdx = current.findIndex(
        (item) =>
          item.kodeDesa.trim().toLowerCase() === cleanKode &&
          item.namaKabupaten.trim().toLowerCase() === cleanKab
      );

      if (existingIdx >= 0) {
        current[existingIdx] = d;
      } else {
        current.push(d);
      }
      count++;

      // Automatically register Kabupaten and Kecamatan from imported desa into registeredWilayah
      if (d.namaKabupaten && d.namaKecamatan) {
        addRegisteredKecamatan(d.namaKabupaten, d.namaKecamatan);
      }
    });

    const updatedWilayah = getStoredWilayahList();
    if (onSaveDesaList) {
      onSaveDesaList(current, updatedWilayah);
    } else if (onAddDesa) {
      previewDesaList.forEach((d) => onAddDesa(d));
    }
    if (onSaveWilayahList) {
      onSaveWilayahList(updatedWilayah);
    }

    setPreviewDesaList([]);
    if (desaFileInputRef.current) desaFileInputRef.current.value = '';
    showToast(`Berhasil mengimpor ${count} Master Nama Desa dan menyinkronkan ke Firebase Cloud!`);
  };

  // Detect and auto-register unregistered kabupatens and kecamatans from Master Desa entries
  const handleSyncWilayahFromDesa = () => {
    let addedCount = 0;
    const currentList = [...registeredWilayah];
    const existingSet = new Set(
      currentList.map((w) => `${w.namaKabupaten.trim().toLowerCase()}|${w.namaKecamatan.trim().toLowerCase()}`)
    );

    const toAdd: RegisteredWilayah[] = [];

    registeredDesa.forEach((d) => {
      if (d.namaKabupaten && d.namaKecamatan) {
        const kab = normalizeKabupaten(d.namaKabupaten);
        const kec = normalizeKecamatan(d.namaKecamatan);
        const key = `${kab.trim().toLowerCase()}|${kec.trim().toLowerCase()}`;
        if (!existingSet.has(key)) {
          existingSet.add(key);
          toAdd.push({ namaKabupaten: kab, namaKecamatan: kec });
          addedCount++;
        }
      }
    });

    if (toAdd.length > 0) {
      const merged = [...currentList, ...toAdd];
      saveStoredWilayahList(merged);
      onSaveWilayahList?.(merged);
      showToast(`Berhasil mendaftarkan & menyinkronkan ${addedCount} Wilayah ke Firebase Cloud!`);
    } else {
      showToast('Seluruh Kabupaten & Kecamatan dari Master Nama Desa sudah terdaftar lengkap di Registrasi Wilayah.');
    }
  };

  // Form states for adding new kabupaten/kecamatan
  const [newKabupatenName, setNewKabupatenName] = useState('');
  const [newKecamatanName, setNewKecamatanName] = useState('');
  const [selectedParentKab, setSelectedParentKab] = useState('');
  const [childKecamatanName, setChildKecamatanName] = useState('');

  // Temporary local state for editing user kabupaten rights in matrix
  const [editingUserRights, setEditingUserRights] = useState<Record<string, string[]>>({});

  // Distinct known Kabupatens (strictly scoped for non-global users)
  const knownKabupatens = useMemo(() => {
    const allKnown = getAllKnownKabupatenList(registeredWilayah, allRecords);
    if (!isGlobalAdmin) {
      return getUserAllowedKabupatens(currentUser, allKnown);
    }
    return allKnown;
  }, [registeredWilayah, allRecords, isGlobalAdmin, currentUser]);

  // Guaranteed deduplicated user accounts
  const sanitizedUsers = useMemo(() => deduplicateUsers(users), [users]);

  // Aggregate stats per kabupaten
  const kabupatenStats = useMemo(() => {
    return knownKabupatens.map((kabName) => {
      // Kecamatans in this kabupaten
      const kecList = Array.from(
        new Set(
          registeredWilayah
            .filter((w) => isSameKabupaten(w.namaKabupaten, kabName))
            .map((w) => w.namaKecamatan.trim())
        )
      ).sort();

      // Records in this kabupaten
      const matchingRecords = allRecords.filter((r) =>
        isSameKabupaten(r.kabupaten, kabName)
      );

      // Farmers (unique NIK)
      const uniqueNiks = new Set<string>();
      let totalLuas = 0;
      let totalPupuk = 0;
      matchingRecords.forEach((r) => {
        if (r.ktp) uniqueNiks.add(r.ktp.trim());
        const l1 = Number(r.luasLahanMT1) || 0;
        const l2 = Number(r.luasLahanMT2) || 0;
        const l3 = Number(r.luasLahanMT3) || 0;
        totalLuas += Math.max(l1, l2, l3);

        const p1 =
          (Number(r.pupukUreaMT1) || 0) +
          (Number(r.pupukNpkMT1) || 0) +
          (Number(r.pupukOrganikMT1) || 0) +
          (Number(r.pupukZaMT1) || 0);
        const p2 =
          (Number(r.pupukUreaMT2) || 0) +
          (Number(r.pupukNpkMT2) || 0) +
          (Number(r.pupukOrganikMT2) || 0) +
          (Number(r.pupukZaMT2) || 0);
        const p3 =
          (Number(r.pupukUreaMT3) || 0) +
          (Number(r.pupukNpkMT3) || 0) +
          (Number(r.pupukOrganikMT3) || 0) +
          (Number(r.pupukZaMT3) || 0);
        totalPupuk += p1 + p2 + p3;
      });

      // Transactions
      const matchingKartuTani = allKartuTani.filter((t) =>
        isSameKabupaten(t.kabupaten, kabName)
      );
      const matchingIpubers = allIpubers.filter((t) =>
        isSameKabupaten(t.kabupaten, kabName)
      );

      // Users assigned to this kabupaten (deduplicated)
      const assignedUsers = deduplicateUsers(
        sanitizedUsers.filter((u) => {
          if (isUserGlobalAdmin(u)) return true;
          const allowed = getUserAllowedKabupatens(u, knownKabupatens);
          return allowed.some((k) => isSameKabupaten(k, kabName));
        })
      );

      return {
        namaKabupaten: kabName,
        kecamatanList: kecList,
        totalKecamatan: kecList.length,
        totalRecords: matchingRecords.length,
        totalPetani: uniqueNiks.size,
        totalLuasHa: totalLuas,
        totalPupukKg: totalPupuk,
        totalKartuTani: matchingKartuTani.length,
        totalIpubers: matchingIpubers.length,
        totalTransaksi: matchingKartuTani.length + matchingIpubers.length,
        assignedUsers,
      };
    });
  }, [knownKabupatens, registeredWilayah, allRecords, allKartuTani, allIpubers, sanitizedUsers]);

  // Check if current user is super admin or multi-county
  const isSuperAdminOrMulti =
    isGlobalAdmin || getUserAllowedKabupatens(currentUser, knownKabupatens).length > 1;

  // Initialize or get assigned kabupatens for a specific user
  const getUserRights = (user: UserAccount): string[] => {
    if (editingUserRights[user.id] !== undefined) {
      return editingUserRights[user.id];
    }
    if (isUserGlobalAdmin(user)) {
      return ['ALL'];
    }
    return getUserAllowedKabupatens(user, knownKabupatens);
  };

  // Toggle or change a user's assigned kabupaten in local editing state
  const handleToggleUserKabupaten = (userId: string, targetKab: string) => {
    const user = users.find((u) => u.id === userId);
    if (!user) return;

    const currentRights = getUserRights(user);

    let nextRights: string[] = [];
    if (targetKab === 'ALL') {
      nextRights = currentRights.includes('ALL') ? [knownKabupatens[0] || 'Kabupaten Karawang'] : ['ALL'];
    } else {
      // Remove ALL if selecting specific
      const clean = currentRights.filter((k) => k !== 'ALL');
      if (clean.some((k) => isSameKabupaten(k, targetKab))) {
        nextRights = clean.filter((k) => !isSameKabupaten(k, targetKab));
        if (nextRights.length === 0) {
          nextRights = [targetKab]; // at least 1 kabupaten
        }
      } else {
        nextRights = [...clean, targetKab];
      }
    }

    setEditingUserRights((prev) => ({
      ...prev,
      [userId]: nextRights,
    }));
  };

  // Save single user's rights
  const handleSaveSingleUserRights = (user: UserAccount) => {
    const rights = getUserRights(user);
    const updatedUser: UserAccount = {
      ...user,
      assignedKabupaten: rights,
      wilayahTugas: rights.includes('ALL') ? 'Semua Wilayah (Global)' : rights.join(', '),
    };
    onSaveUser(updatedUser);
    setEditingUserRights((prev) => {
      const copy = { ...prev };
      delete copy[user.id];
      return copy;
    });
    showToast(`Hak akses @${user.username} berhasil disinkronkan ke: ${rights.join(', ')}`);
  };

  // Auto-sync all users based on their existing wilayahTugas text or role
  const handleAutoSyncAllUsers = () => {
    if (
      !window.confirm(
        'Sinkronkan hak akses kabupaten otomatis untuk seluruh pengguna berdasarkan data penugasan wilayah mereka?'
      )
    ) {
      return;
    }

    const updatedList = users.map((u) => {
      if (u.role === 'super_admin' || u.username === 'pihc_klt') {
        return {
          ...u,
          assignedKabupaten: ['ALL'],
          wilayahTugas: 'Provinsi Kalimantan Timur & Nasional',
        };
      }

      const w = (u.wilayahTugas || '').toLowerCase();
      const matchedKab: string[] = [];

      knownKabupatens.forEach((kab) => {
        const cleanK = kab.toLowerCase().replace(/^kabupaten\s+/i, '');
        if (w.includes(cleanK) || w.includes(kab.toLowerCase())) {
          matchedKab.push(kab);
        }
      });

      const finalKab = matchedKab.length > 0 ? matchedKab : [knownKabupatens[0] || 'Kabupaten Karawang'];
      return {
        ...u,
        assignedKabupaten: finalKab,
        wilayahTugas: finalKab.join(', '),
      };
    });

    onBatchSaveUsers(updatedList);
    setEditingUserRights({});
    showToast('Seluruh hak akses pengguna berhasil disinkronkan secara otomatis!');
  };

  // Detect and auto-register unregistered kabupatens and kecamatans from records
  const handleAutoRegisterFromRecords = () => {
    let addedCount = 0;
    const currentList = [...registeredWilayah];
    const existingSet = new Set(
      currentList.map((w) => `${w.namaKabupaten.toLowerCase()}|${w.namaKecamatan.toLowerCase()}`)
    );

    const toAdd: RegisteredWilayah[] = [];

    allRecords.forEach((r) => {
      if (r.kabupaten && r.kecamatan) {
        const kab = normalizeKabupaten(r.kabupaten);
        const kec = normalizeKecamatan(r.kecamatan);
        const key = `${kab.toLowerCase()}|${kec.toLowerCase()}`;
        if (!existingSet.has(key)) {
          existingSet.add(key);
          toAdd.push({ namaKabupaten: kab, namaKecamatan: kec });
          addedCount++;
        }
      }
    });

    if (toAdd.length > 0) {
      const merged = [...currentList, ...toAdd];
      saveStoredWilayahList(merged);
      onSaveWilayahList?.(merged);
      showToast(`Berhasil menyinkronkan & mendaftarkan ${addedCount} kecamatan baru ke Firebase Cloud!`);
    } else {
      showToast('Seluruh wilayah pada master data e-RDKK sudah sinkron dan terdaftar lengkap.');
    }
  };

  // Form submit: Add new Kabupaten & initial Kecamatan
  const handleCreateKabupaten = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanKab = newKabupatenName.trim();
    const cleanKec = newKecamatanName.trim();

    if (!cleanKab) {
      showToast('Nama Kabupaten wajib diisi.');
      return;
    }
    if (!cleanKec) {
      showToast('Nama Kecamatan pertama wajib diisi.');
      return;
    }

    onAddKabupatenKecamatan(cleanKab, cleanKec);
    setNewKabupatenName('');
    setNewKecamatanName('');
    showToast(`Kabupaten ${cleanKab} dengan Kecamatan ${cleanKec} berhasil didaftarkan ke Firebase Cloud!`);
  };

  // Form submit: Add new Kecamatan to existing Kabupaten
  const handleCreateKecamatan = (e: React.FormEvent) => {
    e.preventDefault();
    const targetKab = selectedParentKab || knownKabupatens[0];
    const cleanKec = childKecamatanName.trim();

    if (!targetKab) {
      showToast('Pilih Kabupaten induk terlebih dahulu.');
      return;
    }
    if (!cleanKec) {
      showToast('Nama Kecamatan wajib diisi.');
      return;
    }

    onAddKabupatenKecamatan(targetKab, cleanKec);
    setChildKecamatanName('');
    showToast(`Kecamatan ${cleanKec} berhasil ditambahkan ke ${targetKab} & disinkronkan ke Firebase Cloud!`);
  };

  // Filtered users for Matrix (using deduplicated sanitizedUsers)
  const filteredUsers = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();
    return sanitizedUsers.filter((u) => {
      const matchQuery =
        !q ||
        u.username.toLowerCase().includes(q) ||
        u.namaLengkap.toLowerCase().includes(q) ||
        u.jabatan.toLowerCase().includes(q) ||
        (u.assignedKabupaten && u.assignedKabupaten.join(' ').toLowerCase().includes(q));

      const matchKab =
        !kabupatenFilter ||
        (u.assignedKabupaten &&
          (u.assignedKabupaten.includes('ALL') ||
            u.assignedKabupaten.some((k) => k.toLowerCase() === kabupatenFilter.toLowerCase())));

      return matchQuery && matchKab;
    });
  }, [sanitizedUsers, searchTerm, kabupatenFilter]);

  return (
    <div className="sipupuk-module sipupuk-master-wilayah-module space-y-6 animate-fade-in pb-12">


      {/* Global Quick Summary Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="bg-white rounded-xl p-3 border-t-3 border-t-emerald-500 border-x border-b border-slate-200/90 shadow-2xs flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
            <Building2 className="w-4 h-4" />
          </div>
          <div>
            <div className="text-base sm:text-lg font-black text-slate-900">{knownKabupatens.length}</div>
            <div className="text-[10px] font-bold text-slate-500">Kabupaten Terdaftar</div>
          </div>
        </div>

        <div className="bg-white rounded-xl p-3 border-t-3 border-t-teal-500 border-x border-b border-slate-200/90 shadow-2xs flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-teal-100 text-teal-800 flex items-center justify-center shrink-0">
            <MapPin className="w-4 h-4" />
          </div>
          <div>
            <div className="text-base sm:text-lg font-black text-slate-900">{registeredWilayah.length}</div>
            <div className="text-[10px] font-bold text-slate-500">Kecamatan Terdata</div>
          </div>
        </div>

        <div className="bg-white rounded-xl p-3 border-t-3 border-t-blue-500 border-x border-b border-slate-200/90 shadow-2xs flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-800 flex items-center justify-center shrink-0">
            <Users className="w-4 h-4" />
          </div>
          <div>
            <div className="text-base sm:text-lg font-black text-slate-900">{users.length}</div>
            <div className="text-[10px] font-bold text-slate-500">Pengguna Terverifikasi</div>
          </div>
        </div>

        <div className="bg-white rounded-xl p-3 border-t-3 border-t-purple-500 border-x border-b border-slate-200/90 shadow-2xs flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-purple-100 text-purple-800 flex items-center justify-center shrink-0">
            <Sprout className="w-4 h-4" />
          </div>
          <div>
            <div className="text-base sm:text-lg font-black text-slate-900">{allRecords.length}</div>
            <div className="text-[10px] font-bold text-slate-500">Total Baris e-RDKK</div>
          </div>
        </div>
      </div>

      {/* Main Tabs Navigation */}
      <div className="flex items-center gap-2 border-b border-slate-200 overflow-x-auto pb-1">
        {canManageMatrix && (
          <button
            onClick={() => setActiveSubTab('matrix')}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition flex items-center gap-2 whitespace-nowrap cursor-pointer ${
              activeSubTab === 'matrix'
                ? 'bg-emerald-700 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Matriks Sinkronisasi Hak Akses User</span>
          </button>
        )}

        <button
          onClick={() => setActiveSubTab('catalog')}
          className={`px-4 py-2.5 rounded-xl text-xs font-bold transition flex items-center gap-2 whitespace-nowrap cursor-pointer ${
            activeSubTab === 'catalog'
              ? 'bg-emerald-700 text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <Layers className="w-4 h-4" />
          <span>Katalog & Pemilahan Data Kabupaten ({knownKabupatens.length})</span>
        </button>

        <button
          onClick={() => setActiveSubTab('registry')}
          className={`px-4 py-2.5 rounded-xl text-xs font-bold transition flex items-center gap-2 whitespace-nowrap cursor-pointer ${
            activeSubTab === 'registry'
              ? 'bg-emerald-700 text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <Plus className="w-4 h-4" />
          <span>Registrasi & Penambahan Wilayah</span>
        </button>

        <button
          onClick={() => setActiveSubTab('desa')}
          className={`px-4 py-2.5 rounded-xl text-xs font-bold transition flex items-center gap-2 whitespace-nowrap cursor-pointer ${
            activeSubTab === 'desa'
              ? 'bg-emerald-700 text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <Building2 className="w-4 h-4 text-amber-300" />
          <span>Master Nama Desa per Kabupaten ({registeredDesa.length})</span>
        </button>
      </div>

      {/* ============================================================ */}
      {/* SUB-TAB 1: MATRIKS SINKRONISASI HAK AKSES PENGGUNA          */}
      {/* ============================================================ */}
      {activeSubTab === 'matrix' && (
        <div className="space-y-4">
          {/* Action Bar */}
          <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-center gap-2 flex-1">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Cari user, nama, atau kabupaten..."
                  className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <select
                value={kabupatenFilter}
                onChange={(e) => setKabupatenFilter(e.target.value)}
                className="px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                <option value="">Semua Wilayah</option>
                {knownKabupatens.map((kab) => (
                  <option key={kab} value={kab}>
                    Filter: {kab}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleAutoSyncAllUsers}
                className="px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 text-emerald-800 text-xs font-bold transition flex items-center gap-1.5 cursor-pointer"
                title="Sinkronkan hak akses user secara otomatis berdasarkan penugasan wilayah"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Sinkronkan Otomatis Semua User</span>
              </button>
            </div>
          </div>

          {/* Matrix Table */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <div>
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                  Matriks Penetapan Hak Akses User per Kabupaten
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Klik pada kotak kabupaten untuk menambahkan atau mencabut izin akses bagi user terkait.
                </p>
              </div>
              <span className="text-xs font-bold text-slate-600">
                {filteredUsers.length} Pengguna Ditampilkan
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100/80 border-b border-slate-200 text-slate-700 font-extrabold">
                    <th className="p-3.5 w-64">Pengguna & Peran</th>
                    <th className="p-3.5 w-52">Status Hak Akses Saat Ini</th>
                    {knownKabupatens.map((kab) => (
                      <th key={kab} className="p-3.5 text-center min-w-[140px]">
                        <div className="font-bold truncate">{kab}</div>
                      </th>
                    ))}
                    <th className="p-3.5 text-center min-w-[120px]">
                      <div className="font-bold text-purple-900">Akses Global (Semua)</div>
                    </th>
                    <th className="p-3.5 text-center w-32">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan={knownKabupatens.length + 4} className="p-8 text-center text-slate-400">
                        Tidak ada pengguna yang sesuai dengan pencarian.
                      </td>
                    </tr>
                  ) : (
                    filteredUsers.map((user, idx) => {
                      const userRights = getUserRights(user);
                      const isGlobal = userRights.includes('ALL') || user.role === 'super_admin';
                      const hasPendingChanges = editingUserRights[user.id] !== undefined;

                      return (
                        <tr
                          key={`matrix-user-${user.id || user.username}-${idx}`}
                          className={`hover:bg-slate-50/80 transition ${
                            hasPendingChanges ? 'bg-amber-50/40' : ''
                          }`}
                        >
                          {/* User Column */}
                          <td className="p-3.5">
                            <div className="flex items-center gap-2.5">
                              <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-800 font-black text-xs flex items-center justify-center shrink-0">
                                {user.username.slice(0, 2).toUpperCase()}
                              </div>
                              <div className="min-w-0">
                                <div className="font-bold text-slate-900 truncate">
                                  {user.namaLengkap}
                                </div>
                                <div className="font-mono text-[11px] text-emerald-700 truncate">
                                  @{user.username} &bull;{' '}
                                  <span className="capitalize">{user.role.replace('_', ' ')}</span>
                                </div>
                              </div>
                            </div>
                          </td>

                          {/* Status Badge */}
                          <td className="p-3.5">
                            {isGlobal ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-extrabold bg-purple-100 text-purple-800 border border-purple-200">
                                <Globe className="w-3 h-3" />
                                <span>Akses Global (Seluruh Kab)</span>
                              </span>
                            ) : (
                              <div className="flex flex-wrap gap-1">
                                {userRights.map((kab) => (
                                  <span
                                    key={kab}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200"
                                  >
                                    <Check className="w-3 h-3 text-emerald-600" />
                                    <span>{kab}</span>
                                  </span>
                                ))}
                              </div>
                            )}
                          </td>

                          {/* Kabupaten Checkboxes */}
                          {knownKabupatens.map((kab) => {
                            const isAssigned = isGlobal || userRights.includes(kab);

                            return (
                              <td key={kab} className="p-3.5 text-center">
                                <button
                                  type="button"
                                  onClick={() => handleToggleUserKabupaten(user.id, kab)}
                                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1 mx-auto cursor-pointer ${
                                    isAssigned
                                      ? 'bg-emerald-600 text-white shadow-xs'
                                      : 'bg-slate-100 text-slate-400 hover:bg-slate-200 hover:text-slate-600'
                                  }`}
                                  title={`${isAssigned ? 'Cabut' : 'Beri'} akses untuk ${kab}`}
                                >
                                  {isAssigned ? (
                                    <>
                                      <Check className="w-3.5 h-3.5" />
                                      <span>Diizinkan</span>
                                    </>
                                  ) : (
                                    <span>Tidak</span>
                                  )}
                                </button>
                              </td>
                            );
                          })}

                          {/* Global Toggle */}
                          <td className="p-3.5 text-center">
                            <button
                              type="button"
                              onClick={() => handleToggleUserKabupaten(user.id, 'ALL')}
                              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1 mx-auto cursor-pointer ${
                                isGlobal
                                  ? 'bg-purple-700 text-white shadow-xs'
                                  : 'bg-slate-100 text-slate-400 hover:bg-slate-200 hover:text-slate-600'
                              }`}
                              title="Beri akses ke semua kabupaten sekaligus"
                            >
                              {isGlobal ? (
                                <>
                                  <Globe className="w-3.5 h-3.5" />
                                  <span>Semua</span>
                                </>
                              ) : (
                                <span>Pilih</span>
                              )}
                            </button>
                          </td>

                          {/* Action Button */}
                          <td className="p-3.5 text-center">
                            {hasPendingChanges ? (
                              <button
                                type="button"
                                onClick={() => handleSaveSingleUserRights(user)}
                                className="px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-black text-xs transition shadow-xs flex items-center justify-center gap-1 mx-auto cursor-pointer animate-pulse"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>Simpan</span>
                              </button>
                            ) : (
                              <span className="text-[11px] text-slate-400 font-semibold">Tersinkron</span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* SUB-TAB 2: KATALOG & PEMILAHAN DATA KABUPATEN                */}
      {/* ============================================================ */}
      {activeSubTab === 'catalog' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {kabupatenStats.length === 0 ? (
              <div className="col-span-full bg-white rounded-3xl p-10 text-center border border-slate-200/90 shadow-sm space-y-3">
                <div className="w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-700 mx-auto flex items-center justify-center">
                  <MapPin className="w-7 h-7" />
                </div>
                <h4 className="text-base font-black text-slate-900">Belum Ada Wilayah Terdaftar</h4>
                <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                  Database wilayah saat ini kosong. Anda dapat menambahkan Kabupaten & Kecamatan baru melalui tab <strong>"Daftar & Penambahan Kecamatan"</strong> atau mengimpor file Excel e-RDKK 34 Kolom.
                </p>
                <div className="pt-2">
                  <button
                    onClick={() => setActiveSubTab('registry')}
                    className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold transition shadow-xs inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Daftarkan Wilayah Pertama</span>
                  </button>
                </div>
              </div>
            ) : (
              kabupatenStats.map((kab) => {
              const isActiveHere =
                currentUser?.activeKabupaten?.toLowerCase() === kab.namaKabupaten.toLowerCase();

              return (
                <div
                  key={kab.namaKabupaten}
                  className={`bg-white rounded-3xl border transition shadow-sm overflow-hidden flex flex-col justify-between ${
                    isActiveHere
                      ? 'border-emerald-500 ring-2 ring-emerald-500/20'
                      : 'border-slate-200/90'
                  }`}
                >
                  {/* Card Header */}
                  <div className="p-6 pb-4 border-b border-slate-100 bg-slate-50/50">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-emerald-700 to-teal-600 text-white flex items-center justify-center shadow-md shadow-emerald-800/20">
                          <Building2 className="w-6 h-6" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="text-base font-black text-slate-900">
                              {kab.namaKabupaten}
                            </h3>
                            {isActiveHere && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-300">
                                Sesi Aktif
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 font-medium mt-0.5">
                            {kab.totalKecamatan} Kecamatan Terdaftar &bull; {kab.totalPetani} Petani Terdata
                          </p>
                        </div>
                      </div>

                      {/* Switch Active County Button */}
                      <button
                        type="button"
                        onClick={() => onChangeActiveKabupaten(kab.namaKabupaten)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                          isActiveHere
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-300 cursor-default'
                            : 'bg-slate-900 hover:bg-emerald-800 text-white shadow-xs'
                        }`}
                        title="Alihkan wilayah kerja aktif ke kabupaten ini"
                      >
                        <MapPin className="w-3.5 h-3.5" />
                        <span>{isActiveHere ? 'Wilayah Aktif' : 'Beralih ke Sini'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Card Body: Key Data Metrics */}
                  <div className="p-6 py-4 space-y-4 flex-1">
                    {/* Metrics Row */}
                    <div className="grid grid-cols-3 gap-2.5">
                      <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200">
                        <span className="text-[10px] font-bold text-slate-500 uppercase block">
                          Master e-RDKK
                        </span>
                        <div className="text-base font-black text-slate-900 mt-0.5">
                          {kab.totalRecords} <span className="text-[10px] text-slate-400 font-normal">baris</span>
                        </div>
                      </div>

                      <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200">
                        <span className="text-[10px] font-bold text-slate-500 uppercase block">
                          Total Lahan
                        </span>
                        <div className="text-base font-black text-slate-900 mt-0.5">
                          {kab.totalLuasHa.toFixed(1)} <span className="text-[10px] text-slate-400 font-normal">Ha</span>
                        </div>
                      </div>

                      <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200">
                        <span className="text-[10px] font-bold text-slate-500 uppercase block">
                          Total Transaksi
                        </span>
                        <div className="text-base font-black text-slate-900 mt-0.5">
                          {kab.totalTransaksi} <span className="text-[10px] text-slate-400 font-normal">trx</span>
                        </div>
                      </div>
                    </div>

                    {/* Kecamatan Pills */}
                    <div>
                      <div className="text-[11px] font-bold text-slate-600 mb-1.5 flex items-center justify-between">
                        <span>Daftar Kecamatan ({kab.kecamatanList.length}):</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {kab.kecamatanList.length === 0 ? (
                          <span className="text-xs text-slate-400 italic">Belum ada kecamatan terdaftar</span>
                        ) : (
                          kab.kecamatanList.map((kec) => (
                            <button
                              key={kec}
                              type="button"
                              onClick={() => {
                                onChangeActiveKabupaten(kab.namaKabupaten);
                                onSelectWilayah(kab.namaKabupaten, kec);
                              }}
                              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 transition cursor-pointer flex items-center gap-1"
                            >
                              <MapPin className="w-3 h-3 text-emerald-600" />
                              <span>{kec}</span>
                            </button>
                          ))
                        )}
                      </div>
                    </div>

                    {/* Assigned Officers / Users */}
                    <div>
                      <div className="text-[11px] font-bold text-slate-600 mb-1.5">
                        Petugas Berwenang ({kab.assignedUsers.length} akun):
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {kab.assignedUsers.map((u, uIdx) => (
                          <span
                            key={`assigned-user-${kab.namaKabupaten}-${u.id || u.username}-${uIdx}`}
                            className="px-2 py-0.5 rounded-md text-[10px] font-medium bg-slate-100 text-slate-700 border border-slate-200"
                          >
                            @{u.username} ({u.namaLengkap.split(' ')[0]})
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Card Footer: Navigation Quick Actions */}
                  <div className="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onChangeActiveKabupaten(kab.namaKabupaten);
                        onNavigateTab('master_data');
                      }}
                      className="px-3 py-1.5 rounded-xl border border-slate-300 hover:bg-white text-slate-700 text-xs font-bold transition flex items-center gap-1.5 cursor-pointer"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 text-slate-500" />
                      <span>Buka Master e-RDKK</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        onChangeActiveKabupaten(kab.namaKabupaten);
                        onNavigateTab('rekapitulasi');
                      }}
                      className="px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer"
                    >
                      <BarChart3 className="w-3.5 h-3.5" />
                      <span>Lihat Rekapitulasi</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* SUB-TAB 3: REGISTRASI & PENAMBAHAN MASTER WILAYAH            */}
      {/* ============================================================ */}
      {activeSubTab === 'registry' && (
        <div className="space-y-6">
          {/* Top Assistants for Auto-Sync */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Sync from Master e-RDKK */}
            <div className="bg-emerald-50 rounded-2xl p-4 border border-emerald-200 flex flex-col justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="p-2 rounded-xl bg-emerald-600 text-white shrink-0 mt-0.5">
                  <RefreshCw className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-emerald-950">
                    Sinkronkan Wilayah dari Master e-RDKK
                  </h4>
                  <p className="text-[11px] text-emerald-800 mt-0.5 leading-relaxed">
                    Mendeteksi dan mendaftarkan otomatis Kabupaten &amp; Kecamatan baru dari hasil impor Master Data Petani e-RDKK.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleAutoRegisterFromRecords}
                className="w-full py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-black transition flex items-center justify-center gap-2 cursor-pointer shadow-xs"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Deteksi Wilayah dari e-RDKK</span>
              </button>
            </div>

            {/* Sync from Master Nama Desa */}
            <div className="bg-amber-50 rounded-2xl p-4 border border-amber-200 flex flex-col justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="p-2 rounded-xl bg-amber-600 text-white shrink-0 mt-0.5">
                  <Building2 className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-amber-950">
                    Ambil Wilayah dari Master Nama Desa
                  </h4>
                  <p className="text-[11px] text-amber-800 mt-0.5 leading-relaxed">
                    Mengambil dan mendaftarkan otomatis Kabupaten &amp; Kecamatan yang ada pada hasil impor Excel Master Nama Desa ({registeredDesa.length} desa).
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleSyncWilayahFromDesa}
                className="w-full py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-black transition flex items-center justify-center gap-2 cursor-pointer shadow-xs"
              >
                <Building2 className="w-3.5 h-3.5" />
                <span>Ambil Kabupaten &amp; Kecamatan dari Master Desa</span>
              </button>
            </div>
          </div>

          {/* Dual Creation Forms */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Form 1: Add New Kabupaten */}
            <div className="bg-white rounded-3xl p-6 border border-slate-200/90 shadow-xs space-y-4">
              <div className="flex items-center gap-2.5 pb-2 border-b border-slate-100">
                <Building2 className="w-5 h-5 text-emerald-700" />
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">
                    Tambah Kabupaten Baru
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Daftarkan entitas kabupaten baru beserta kecamatan pertamanya
                  </p>
                </div>
              </div>

              <form onSubmit={handleCreateKabupaten} className="space-y-3 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Nama Kabupaten Baru *
                  </label>
                  <input
                    type="text"
                    required
                    value={newKabupatenName}
                    onChange={(e) => setNewKabupatenName(e.target.value)}
                    placeholder="Contoh: Kabupaten Kutai Kartanegara"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Nama Kecamatan Pertama *
                  </label>
                  <input
                    type="text"
                    required
                    value={newKecamatanName}
                    onChange={(e) => setNewKecamatanName(e.target.value)}
                    placeholder="Contoh: Tenggarong"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    className="w-full py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs transition shadow-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Daftarkan Kabupaten & Kecamatan</span>
                  </button>
                </div>
              </form>
            </div>

            {/* Form 2: Add New Kecamatan to Existing Kabupaten */}
            <div className="bg-white rounded-3xl p-6 border border-slate-200/90 shadow-xs space-y-4">
              <div className="flex items-center gap-2.5 pb-2 border-b border-slate-100">
                <MapPin className="w-5 h-5 text-teal-700" />
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">
                    Tambah Kecamatan ke Kabupaten
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Tambahkan wilayah kecamatan baru pada kabupaten yang sudah ada
                  </p>
                </div>
              </div>

              <form onSubmit={handleCreateKecamatan} className="space-y-3 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Pilih Kabupaten Induk *
                  </label>
                  <select
                    value={selectedParentKab || knownKabupatens[0]}
                    onChange={(e) => setSelectedParentKab(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    {knownKabupatens.map((kab) => (
                      <option key={kab} value={kab}>
                        {kab}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Nama Kecamatan Baru *
                  </label>
                  <input
                    type="text"
                    required
                    value={childKecamatanName}
                    onChange={(e) => setChildKecamatanName(e.target.value)}
                    placeholder="Contoh: Telukjambe Barat"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    className="w-full py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-bold text-xs transition shadow-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Tambahkan Kecamatan Baru</span>
                  </button>
                </div>
              </form>
            </div>
          </div>

          {/* List of All Registered Kecamatan and Action to Remove */}
          <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs overflow-hidden">
            <div className="p-5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <div>
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                  Daftar Lengkap Kecamatan Terdaftar ({registeredWilayah.length})
                </h3>
                <p className="text-[11px] text-slate-500">
                  Data wilayah tersimpan secara persisten pada LocalStorage aplikasi
                </p>
              </div>
            </div>

            <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
              {registeredWilayah.map((w, idx) => (
                <div
                  key={`${w.namaKabupaten}-${w.namaKecamatan}-${idx}`}
                  className="px-5 py-3 flex items-center justify-between hover:bg-slate-50 transition text-xs"
                >
                  <div className="flex items-center gap-3">
                    <span className="w-6 h-6 rounded-md bg-slate-100 text-slate-500 font-bold flex items-center justify-center text-[11px]">
                      {idx + 1}
                    </span>
                    <div>
                      <div className="font-extrabold text-slate-900">Kec. {w.namaKecamatan}</div>
                      <div className="text-[11px] text-emerald-800 font-semibold">{w.namaKabupaten}</div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onChangeActiveKabupaten(w.namaKabupaten);
                        onSelectWilayah(w.namaKabupaten, w.namaKecamatan);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold text-[11px] transition cursor-pointer"
                    >
                      Buka Wilayah
                    </button>
                    {onRequestDeleteKecamatan && (
                      <button
                        type="button"
                        onClick={() => onRequestDeleteKecamatan(w.namaKabupaten, w.namaKecamatan)}
                        className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                        title={`Hapus Kecamatan ${w.namaKecamatan}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* SUB-TAB 4: MASTER NAMA DESA PER KABUPATEN (E-RDKK LOOKUP)    */}
      {/* ============================================================ */}
      {activeSubTab === 'desa' && (
        <div className="space-y-6">
          {/* Top Banner (Compact Accent Border) */}
          <div className="bg-white rounded-xl p-3.5 border-t-4 border-t-amber-500 border-x border-b border-slate-200/90 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 mb-0.5">
                <span className="p-1.5 rounded-lg bg-amber-100 text-amber-800">
                  <Building2 className="w-4 h-4" />
                </span>
                <h3 className="text-xs sm:text-sm font-black text-slate-900">
                  Master Nama Desa per Kabupaten (Acuan Lookup Kode Desa e-RDKK)
                </h3>
              </div>
              <p className="text-[11px] text-slate-500">
                Peta acuan resmi Kode Desa &amp; Nama Desa. Setelah upload master e-RDKK, nama desa akan otomatis di-lookup berdasarkan kolom Kode Desa agar data Poktan per desa presisi.
              </p>
            </div>
            <div className="text-xs font-bold text-amber-900 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-xl">
              {registeredDesa.length} Desa Terdaftar
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Form Register Desa Baru */}
            <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-xs space-y-4">
              <div className="flex items-center gap-2 pb-3 border-b border-slate-200">
                <div className="p-2 rounded-xl bg-emerald-100 text-emerald-800">
                  <Plus className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-slate-900">Registrasi Kode &amp; Nama Desa</h4>
                  <p className="text-[10px] text-slate-500">Tambah master desa baru ke sistem</p>
                </div>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const targetKab = desaKabupaten || knownKabupatens[0] || 'Kabupaten Karawang';
                  const targetKec = desaKecamatan || (registeredWilayah.find(w => w.namaKabupaten === targetKab)?.namaKecamatan || 'Rawamerta');
                  if (!desaKode.trim() || !desaNama.trim()) {
                    alert('Kode Desa dan Nama Desa wajib diisi!');
                    return;
                  }
                  if (onAddDesa) {
                    onAddDesa({
                      namaKabupaten: targetKab,
                      namaKecamatan: targetKec,
                      kodeDesa: desaKode.trim(),
                      namaDesa: desaNama.trim(),
                    });
                    setDesaKode('');
                    setDesaNama('');
                  }
                }}
                className="space-y-3 text-xs"
              >
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Kabupaten *</label>
                  <select
                    value={desaKabupaten || knownKabupatens[0] || ''}
                    onChange={(e) => setDesaKabupaten(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    {knownKabupatens.map((kab) => (
                      <option key={kab} value={kab}>
                        {kab}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Kecamatan *</label>
                  <select
                    value={desaKecamatan}
                    onChange={(e) => setDesaKecamatan(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    {registeredWilayah
                      .filter((w) => !desaKabupaten || w.namaKabupaten.trim().toLowerCase() === (desaKabupaten || knownKabupatens[0] || '').trim().toLowerCase())
                      .map((w, i) => (
                        <option key={i} value={w.namaKecamatan}>
                          {w.namaKecamatan}
                        </option>
                      ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Kode Desa (e-RDKK) *</label>
                  <input
                    type="text"
                    required
                    value={desaKode}
                    onChange={(e) => setDesaKode(e.target.value)}
                    placeholder="Contoh: 3215012001 atau 32.15.01.2001"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono font-bold text-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Nama Desa *</label>
                  <input
                    type="text"
                    required
                    value={desaNama}
                    onChange={(e) => setDesaNama(e.target.value)}
                    placeholder="Contoh: Desa Sukamaju"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <button
                  type="submit"
                  className="w-full py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold transition shadow-xs flex items-center justify-center gap-1.5 cursor-pointer mt-2"
                >
                  <Plus className="w-4 h-4" />
                  <span>Daftarkan Master Desa</span>
                </button>
              </form>

              {/* Interactive Lookup Benchmark Tester Box */}
              <div className="pt-3 border-t border-slate-200 space-y-2">
                <div className="text-[11px] font-bold text-slate-800 flex items-center gap-1.5">
                  <Search className="w-3.5 h-3.5 text-amber-600" />
                  <span>Penguji Acuan Lookup Kode Desa:</span>
                </div>
                <input
                  type="text"
                  value={testKodeInput}
                  onChange={(e) => setTestKodeInput(e.target.value)}
                  placeholder="Ketik Kode Desa untuk uji lookup..."
                  className="w-full px-3 py-1.5 bg-amber-50/50 border border-amber-300 rounded-lg text-xs font-mono font-bold text-amber-950 focus:outline-none"
                />
                {testKodeInput.trim() && (
                  <div className="p-2.5 bg-slate-900 text-white rounded-xl text-xs space-y-1">
                    {(() => {
                      const match = lookupDesaByKode(testKodeInput.trim(), undefined, undefined, registeredDesa);
                      if (match) {
                        return (
                          <div>
                            <div className="text-emerald-400 font-bold flex items-center gap-1">
                              <Check className="w-3 h-3" />
                              <span>Hasil Mapped: {match.namaDesa}</span>
                            </div>
                            <div className="text-[10px] text-slate-300">
                              Kec. {match.namaKecamatan} &bull; {match.namaKabupaten}
                            </div>
                          </div>
                        );
                      }
                      return (
                        <div className="text-rose-400 text-[11px]">
                          &times; Kode Desa &quot;{testKodeInput}&quot; belum terdaftar di Master Desa.
                        </div>
                      );
                    })()}
                  </div>
                )}
              </div>

              {/* Import Excel Master Desa Card */}
              <div className="pt-4 border-t border-slate-200 space-y-3">
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-xl bg-amber-100 text-amber-800">
                    <FileSpreadsheet className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-slate-900">Import Excel Master Desa</h4>
                    <p className="text-[10px] text-slate-500">Unggah file Excel untuk mengisi banyak desa sekaligus</p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => downloadDesaTemplate()}
                    className="flex-1 px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300/80 font-bold text-[11px] flex items-center justify-center gap-1.5 transition cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Unduh Template Excel</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => desaFileInputRef.current?.click()}
                    className="flex-1 px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-[11px] flex items-center justify-center gap-1.5 shadow-xs transition cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload Excel Desa</span>
                  </button>
                  <input
                    ref={desaFileInputRef}
                    type="file"
                    accept=".xlsx, .xls, .csv"
                    onChange={handleDesaFileChange}
                    className="hidden"
                  />
                </div>

                {desaExcelError && (
                  <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-[11px] text-rose-700 flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{desaExcelError}</span>
                  </div>
                )}

                {previewDesaList.length > 0 && (
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-300 space-y-2">
                    <div className="flex items-center justify-between text-xs font-bold text-emerald-950">
                      <span>Preview {previewDesaList.length} Desa Dibaca</span>
                      <button
                        type="button"
                        onClick={() => setPreviewDesaList([])}
                        className="text-slate-400 hover:text-slate-600 text-[10px]"
                      >
                        Batal
                      </button>
                    </div>

                    <div className="max-h-36 overflow-y-auto border border-emerald-200 rounded-lg bg-white text-[10px]">
                      <table className="w-full text-left">
                        <thead className="bg-emerald-100 text-emerald-900 font-bold sticky top-0">
                          <tr>
                            <th className="p-1.5">Kode Desa</th>
                            <th className="p-1.5">Nama Desa</th>
                            <th className="p-1.5">Kecamatan</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {previewDesaList.slice(0, 10).map((d, idx) => (
                            <tr key={idx}>
                              <td className="p-1.5 font-mono font-bold text-emerald-800">{d.kodeDesa}</td>
                              <td className="p-1.5 font-semibold text-slate-800">{d.namaDesa}</td>
                              <td className="p-1.5 text-slate-600">{d.namaKecamatan}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <button
                      type="button"
                      onClick={handleConfirmDesaImport}
                      className="w-full py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer shadow-xs"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Simpan {previewDesaList.length} Master Desa ke Sistem</span>
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* List Table of Registered Desa */}
            <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchDesaTerm}
                    onChange={(e) => setSearchDesaTerm(e.target.value)}
                    placeholder="Cari Kode Desa atau Nama Desa..."
                    className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => downloadDesaTemplate()}
                    className="px-3 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300/80 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Template</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => desaFileInputRef.current?.click()}
                    className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Import Excel Desa</span>
                  </button>
                  <div className="text-[11px] font-semibold text-slate-500 pl-1">
                    ({registeredDesa.filter((d) => {
                      if (!searchDesaTerm.trim()) return true;
                      const q = searchDesaTerm.toLowerCase().trim();
                      return (
                        d.kodeDesa.toLowerCase().includes(q) ||
                        d.namaDesa.toLowerCase().includes(q) ||
                        d.namaKecamatan.toLowerCase().includes(q) ||
                        d.namaKabupaten.toLowerCase().includes(q)
                      );
                    }).length} Desa)
                  </div>
                </div>
              </div>

              <div className="max-h-[60vh] overflow-y-auto border border-slate-200 rounded-xl">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200 sticky top-0">
                    <tr>
                      <th className="p-2.5">No</th>
                      <th className="p-2.5">Kode Desa</th>
                      <th className="p-2.5">Nama Desa</th>
                      <th className="p-2.5">Kecamatan</th>
                      <th className="p-2.5">Kabupaten</th>
                      <th className="p-2.5 text-center">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {registeredDesa
                      .filter((d) => {
                        if (!searchDesaTerm.trim()) return true;
                        const q = searchDesaTerm.toLowerCase().trim();
                        return (
                          d.kodeDesa.toLowerCase().includes(q) ||
                          d.namaDesa.toLowerCase().includes(q) ||
                          d.namaKecamatan.toLowerCase().includes(q) ||
                          d.namaKabupaten.toLowerCase().includes(q)
                        );
                      })
                      .map((d, i) => (
                        <tr key={i} className="hover:bg-slate-50">
                          <td className="p-2.5 font-mono text-slate-400">{i + 1}</td>
                          <td className="p-2.5 font-mono font-bold text-emerald-800">{d.kodeDesa}</td>
                          <td className="p-2.5 font-bold text-slate-900">{d.namaDesa}</td>
                          <td className="p-2.5 text-slate-700">{d.namaKecamatan}</td>
                          <td className="p-2.5 text-slate-600">{d.namaKabupaten}</td>
                          <td className="p-2.5 text-center">
                            {onRemoveDesa && (
                              <button
                                onClick={() => onRemoveDesa(d.kodeDesa, d.namaKabupaten)}
                                className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                                title="Hapus Desa"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    {registeredDesa.length === 0 && (
                      <tr>
                        <td colSpan={6} className="p-8 text-center text-slate-400 italic">
                          Belum ada Master Nama Desa yang terdaftar. Gunakan formulir di sebelah kiri untuk menaikkan data acuan lookup desa.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
