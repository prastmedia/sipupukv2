import React, { useState, useMemo, useEffect, useRef } from 'react';
import { ActiveTab, PetaniRecord, FarmerAggregated, UserAccount } from './types/fertilizer';
import { aggregateFarmers } from './utils/analytics';
import { exportMasterDataToExcel } from './utils/excelHandler';
import {
  getStoredUsers,
  saveStoredUsers,
  getStoredSession,
  setStoredSession,
  DEFAULT_USERS,
  deduplicateUsers,
  getDeletedUsernames,
  recordDeletedUsername,
  isUserGlobalAdmin,
  getUserAllowedKabupatens,
  touchSessionActivity,
  isSessionExpiredByInactivity,
  setSessionExpiredNotice,
  SESSION_NAV_STATE_KEY,
} from './utils/auth';
import {
  loadSingleDatabaseFromDB,
  saveSingleDatabaseToDB,
  purgeLegacyLocalCaches,
  enrichWilayahFromDatasets,
  enrichDesaFromRecords,
  getAllKnownKabupatenList,
  resetDatabaseToCompiledMaster,
} from './utils/dbStorage';
import {
  getWilayahHierarchy,
  getStoredWilayahList,
  saveStoredWilayahList,
  addRegisteredKecamatan,
  addRegisteredKecamatanBulk,
  removeRegisteredKecamatan,
  removeRegisteredKabupaten,
  getStoredMasterRecords,
  saveStoredMasterRecords,
  RegisteredWilayah,
  setDatabaseClearedFlag,
  isSameKabupaten,
  isSameKecamatan,
} from './utils/wilayahUtils';
import {
  RegisteredDesa,
  getStoredDesaList,
  saveStoredDesaList,
  addRegisteredDesa,
  removeRegisteredDesa,
} from './utils/desaUtils';
import { TransaksiKartuTani, TransaksiIpubers, TransaksiSubTab } from './types/transaksi';
import {
  getStoredTransaksiKartuTani,
  saveStoredTransaksiKartuTani,
  getStoredTransaksiIpubers,
  saveStoredTransaksiIpubers,
  mergeTransaksiKartuTani,
  mergeTransaksiIpubers,
} from './utils/transaksiStorage';

// Components
import { LoginPage } from './components/LoginPage';
import { Sidebar } from './components/Sidebar';
import { HeaderBar } from './components/HeaderBar';
import { DashboardOverview } from './components/DashboardOverview';
import { AuditDashboard } from './components/AuditDashboard';
import { ByNameByNik } from './components/ByNameByNik';
import { RekapitulasiView } from './components/RekapitulasiView';
import { MasterDataTable } from './components/MasterDataTable';
import { KecamatanDataView, KecamatanSubTab } from './components/KecamatanDataView';
import { TransaksiPetaniView } from './components/TransaksiPetaniView';
import { UsersManagementView } from './components/UsersManagementView';
import { DatabaseManagementView } from './components/DatabaseManagementView';
import { MasterWilayahView } from './components/MasterWilayahView';
import { ModalFarmerForm } from './components/ModalFarmerForm';
import { ModalImport } from './components/ModalImport';
import { ModalAddKecamatan } from './components/ModalAddKecamatan';
import { ModalDeleteWilayah } from './components/ModalDeleteWilayah';
import {
  unpackPetaniCompact,
  unpackDesaCompact,
  unpackKartuTaniCompact,
  unpackIpubersCompact,
} from './utils/compactCodec';
import { LogOut } from 'lucide-react';

export default function App() {
  // Authentication State
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(() => getStoredSession());
  const [users, setUsers] = useState<UserAccount[]>(() => deduplicateUsers(getStoredUsers()));
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);
  const [isModuleLoading, setIsModuleLoading] = useState(false);
  const [moduleLoadingText] = useState('Sedang memuat data modul...');
  const isFirstNavRenderRef = useRef(true);

  // Global tactile button click animation
  useEffect(() => {
    purgeLegacyLocalCaches();

    const handleGlobalButtonPress = (e: MouseEvent | TouchEvent) => {
      const target = (e.target as HTMLElement)?.closest('button, [role="button"]');
      if (target) {
        target.classList.add('active-tactile-press');
        window.setTimeout(() => {
          target.classList.remove('active-tactile-press');
        }, 160);
      }
    };

    window.addEventListener('pointerdown', handleGlobalButtonPress, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleGlobalButtonPress);
    };
  }, []);

  // Track user activity & enforce 60-minute inactivity session timeout
  useEffect(() => {
    if (!currentUser) return;

    const handleUserActivity = () => {
      if (isSessionExpiredByInactivity()) {
        setStoredSession(null);
        setSessionExpiredNotice(
          'Sesi login Anda telah berakhir otomatis karena tidak ada aktivitas selama 60 menit. Silakan login kembali.'
        );
        setCurrentUser(null);
        return;
      }
      touchSessionActivity();
    };

    const activityEvents = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll', 'click', 'pointerdown'];
    activityEvents.forEach((evt) =>
      window.addEventListener(evt, handleUserActivity, { passive: true })
    );

    const checkInterval = window.setInterval(() => {
      if (isSessionExpiredByInactivity()) {
        setStoredSession(null);
        setSessionExpiredNotice(
          'Sesi login Anda telah berakhir otomatis karena tidak ada aktivitas selama 60 menit. Silakan login kembali.'
        );
        setCurrentUser(null);
      }
    }, 5000);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        handleUserActivity();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      activityEvents.forEach((evt) => window.removeEventListener(evt, handleUserActivity));
      window.clearInterval(checkInterval);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [currentUser]);

  // Navigation State
  const getInitialNav = () => {
    try {
      const raw = sessionStorage.getItem(SESSION_NAV_STATE_KEY);
      if (raw) {
        const p = JSON.parse(raw);
        return {
          tab: (p.tab as ActiveTab) || 'dashboard',
          kecSubTab: (p.kecSubTab as KecamatanSubTab) || 'dashboard',
          trxSubTab: (p.trxSubTab as TransaksiSubTab) || 'kartu_tani',
          kab: p.kab || '',
          kec: p.kec || '',
        };
      }
    } catch {}
    return {
      tab: 'dashboard' as ActiveTab,
      kecSubTab: 'dashboard' as KecamatanSubTab,
      trxSubTab: 'kartu_tani' as TransaksiSubTab,
      kab: '',
      kec: '',
    };
  };

  const initNav = useRef(getInitialNav());

  const [activeTab, setActiveTab] = useState<ActiveTab>(initNav.current.tab);
  const [kecamatanSubTab, setKecamatanSubTab] = useState<KecamatanSubTab>(initNav.current.kecSubTab);
  const [transaksiSubTab, setTransaksiSubTab] = useState<TransaksiSubTab>(initNav.current.trxSubTab);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  // Core Data States - loaded from IndexedDB / Compiled Master Dataset
  const [records, setRecords] = useState<PetaniRecord[]>(() => getStoredMasterRecords() || []);
  const [registeredWilayah, setRegisteredWilayah] = useState<RegisteredWilayah[]>(() =>
    getStoredWilayahList()
  );
  const [registeredDesa, setRegisteredDesa] = useState<RegisteredDesa[]>(() => getStoredDesaList());
  const [kartuTaniRecords, setKartuTaniRecords] = useState<TransaksiKartuTani[]>(() =>
    getStoredTransaksiKartuTani()
  );
  const [ipubersRecords, setIpubersRecords] = useState<TransaksiIpubers[]>(() =>
    getStoredTransaksiIpubers()
  );

  // Auto-hydrate on startup from IndexedDB / Compiled Master Dataset
  useEffect(() => {
    let isMounted = true;
    (async () => {
      try {
        const fullDb = await loadSingleDatabaseFromDB();
        if (!isMounted) return;

        if (fullDb.records && fullDb.records.length > 0) {
          setRecords(fullDb.records);
          saveStoredMasterRecords(fullDb.records);
        }
        if (fullDb.kartuTaniRecords && fullDb.kartuTaniRecords.length > 0) {
          setKartuTaniRecords(fullDb.kartuTaniRecords);
          saveStoredTransaksiKartuTani(fullDb.kartuTaniRecords);
        }
        if (fullDb.ipubersRecords && fullDb.ipubersRecords.length > 0) {
          setIpubersRecords(fullDb.ipubersRecords);
          saveStoredTransaksiIpubers(fullDb.ipubersRecords);
        }
        if (fullDb.wilayahList && fullDb.wilayahList.length > 0) {
          setRegisteredWilayah(fullDb.wilayahList);
          saveStoredWilayahList(fullDb.wilayahList);
        }
        if (fullDb.desaList && fullDb.desaList.length > 0) {
          setRegisteredDesa(fullDb.desaList);
          saveStoredDesaList(fullDb.desaList);
        }
        if (fullDb.usersList && fullDb.usersList.length > 0) {
          const mergedUsers = deduplicateUsers([...fullDb.usersList, ...users]);
          setUsers(mergedUsers);
          saveStoredUsers(mergedUsers);
        }
      } catch (err) {
        console.warn('Initial local DB hydration warning:', err);
      }
    })();

    return () => {
      isMounted = false;
    };
  }, []);

  // Wilayah selection
  const isGlobalAdmin = isUserGlobalAdmin(currentUser);
  const availableKabupatens = useMemo(
    () => getAllKnownKabupatenList(registeredWilayah, records),
    [registeredWilayah, records]
  );
  const allowedKabupatens = useMemo(
    () => getUserAllowedKabupatens(currentUser, availableKabupatens),
    [currentUser, availableKabupatens]
  );
  const isSuperAdminOrMulti = isGlobalAdmin || allowedKabupatens.length > 1;

  const defaultKab = useMemo(() => {
    if (initNav.current.kab && (isGlobalAdmin || allowedKabupatens.includes(initNav.current.kab))) {
      return initNav.current.kab;
    }
    if (currentUser?.activeKabupaten && currentUser.activeKabupaten !== 'ALL') {
      return currentUser.activeKabupaten;
    }
    if (allowedKabupatens.length > 0) return allowedKabupatens[0];
    if (availableKabupatens.length > 0) return availableKabupatens[0];
    return 'Kabupaten Karawang';
  }, [allowedKabupatens, availableKabupatens, currentUser, isGlobalAdmin]);

  const [selectedKabupaten, setSelectedKabupaten] = useState<string>(defaultKab);

  const defaultKec = useMemo(() => {
    if (initNav.current.kec) {
      const match = registeredWilayah.find(
        (w) =>
          isSameKabupaten(w.namaKabupaten, selectedKabupaten) &&
          isSameKecamatan(w.namaKecamatan, initNav.current.kec)
      );
      if (match) return match.namaKecamatan;
    }
    const found = registeredWilayah.find((w) =>
      isSameKabupaten(w.namaKabupaten, selectedKabupaten)
    );
    return found ? found.namaKecamatan : '';
  }, [registeredWilayah, selectedKabupaten]);

  const [selectedKecamatan, setSelectedKecamatan] = useState<string>(defaultKec);

  // Sync navigation state to sessionStorage
  useEffect(() => {
    try {
      sessionStorage.setItem(
        SESSION_NAV_STATE_KEY,
        JSON.stringify({
          tab: activeTab,
          kecSubTab: kecamatanSubTab,
          trxSubTab: transaksiSubTab,
          kab: selectedKabupaten,
          kec: selectedKecamatan,
        })
      );
    } catch {}

    if (isFirstNavRenderRef.current) {
      isFirstNavRenderRef.current = false;
      return;
    }
    if (!currentUser) return;

    setIsModuleLoading(true);
    const t = window.setTimeout(() => {
      setIsModuleLoading(false);
    }, 150);
    return () => window.clearTimeout(t);
  }, [
    activeTab,
    kecamatanSubTab,
    transaksiSubTab,
    selectedKabupaten,
    selectedKecamatan,
    currentUser,
  ]);

  // Keep selectedKabupaten in sync with user's activeKabupaten
  useEffect(() => {
    if (!currentUser) return;
    if (
      currentUser.activeKabupaten &&
      currentUser.activeKabupaten !== 'ALL' &&
      !isSameKabupaten(selectedKabupaten, currentUser.activeKabupaten)
    ) {
      setSelectedKabupaten(currentUser.activeKabupaten);
    }
  }, [currentUser, selectedKabupaten]);

  // Modals & form state
  const [isFarmerModalOpen, setIsFarmerModalOpen] = useState(false);
  const [editingFarmer, setEditingFarmer] = useState<PetaniRecord | null>(null);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isAddKecamatanModalOpen, setIsAddKecamatanModalOpen] = useState(false);
  const [isDeleteWilayahModalOpen, setIsDeleteWilayahModalOpen] = useState(false);
  const [wilayahToDelete, setWilayahToDelete] = useState<{
    type: 'kabupaten' | 'kecamatan';
    kabupaten: string;
    kecamatan?: string;
    count: number;
    petaniCount: number;
  } | null>(null);

  // Selected Farmer state
  const [selectedFarmer, setSelectedFarmer] = useState<FarmerAggregated | null>(null);

  // Toast notification
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Switch Active Kabupaten
  const handleChangeActiveKabupaten = (kab: string) => {
    if (!currentUser) return;
    if (kab === 'ALL') {
      const updatedUser: UserAccount = { ...currentUser, activeKabupaten: 'ALL' };
      setCurrentUser(updatedUser);
      setStoredSession(updatedUser);
      setSelectedKabupaten(availableKabupatens[0] || 'Kabupaten Karawang');
      showToast('Beralih ke tampilan Global (Semua Kabupaten)');
      return;
    }

    const updatedUser: UserAccount = { ...currentUser, activeKabupaten: kab };
    setCurrentUser(updatedUser);
    setStoredSession(updatedUser);
    setSelectedKabupaten(kab);
    const foundKec = registeredWilayah.find((w) => isSameKabupaten(w.namaKabupaten, kab));
    if (foundKec) setSelectedKecamatan(foundKec.namaKecamatan);
    showToast(`Beralih ke ${kab}`);
  };

  const userActiveKab = currentUser?.activeKabupaten || '';

  // Filter records based on role & active Kabupaten
  const filteredRecordsByRole = useMemo(() => {
    if (isGlobalAdmin && (userActiveKab === 'ALL' || !userActiveKab)) {
      return records;
    }
    const targetKab = userActiveKab && userActiveKab !== 'ALL' ? userActiveKab : selectedKabupaten;
    return records.filter((r) => isSameKabupaten(r.kabupaten, targetKab));
  }, [records, isGlobalAdmin, userActiveKab, selectedKabupaten]);

  // Aggregated farmers & stats
  const aggregateResult = useMemo(
    () => aggregateFarmers(filteredRecordsByRole),
    [filteredRecordsByRole]
  );

  const aggregatedFarmers = aggregateResult.farmers;
  const aggregatedStats = aggregateResult.stats;

  const anomalyCount = useMemo(
    () =>
      aggregatedFarmers.filter(
        (f) => f.isMultiPoktan || f.isMultiKios || f.isDuplicateEntry || f.isExceedingMaxLand
      ).length,
    [aggregatedFarmers]
  );

  // Wilayah Hierarchy
  const wilayahHierarchy = useMemo(
    () => getWilayahHierarchy(records, aggregatedFarmers, registeredWilayah),
    [records, aggregatedFarmers, registeredWilayah]
  );

  // Auto-select valid kecamatan if current selection becomes invalid
  useEffect(() => {
    const kabGroup = wilayahHierarchy.find((g) =>
      isSameKabupaten(g.namaKabupaten, selectedKabupaten)
    );
    const kecList = kabGroup ? kabGroup.kecamatanList : [];
    if (kecList.length > 0) {
      const isStillValid = kecList.some((k) =>
        isSameKecamatan(k.namaKecamatan, selectedKecamatan)
      );
      if (!isStillValid) {
        setSelectedKecamatan(kecList[0].namaKecamatan);
      }
    } else {
      setSelectedKecamatan('');
    }
  }, [selectedKabupaten, wilayahHierarchy, selectedKecamatan]);

  // CRUD Handlers for Petani Records
  const handleSaveFarmer = (data: PetaniRecord) => {
    let updatedWilayah = registeredWilayah;
    if (data.kabupaten && data.kecamatan) {
      updatedWilayah = addRegisteredKecamatan(data.kabupaten, data.kecamatan);
      setRegisteredWilayah(updatedWilayah);
    }

    let next: PetaniRecord[];
    if (editingFarmer) {
      next = records.map((r) => (r.id === editingFarmer.id ? data : r));
      showToast('Data Petani e-RDKK berhasil diperbarui!');
    } else {
      next = [data, ...records];
      showToast('Data Petani e-RDKK baru berhasil ditambahkan!');
    }

    setRecords(next);
    saveStoredMasterRecords(next);
    saveSingleDatabaseToDB({ records: next, wilayahList: updatedWilayah }).catch(() => {});
    setEditingFarmer(null);
  };

  const handleDeleteFarmer = (id: string) => {
    const next = records.filter((r) => r.id !== id);
    setRecords(next);
    saveStoredMasterRecords(next);
    saveSingleDatabaseToDB({ records: next }).catch(() => {});
    if (selectedFarmer?.ktp && !next.some((r) => r.ktp === selectedFarmer.ktp)) {
      setSelectedFarmer(null);
    }
    showToast('Data Petani berhasil dihapus dari database lokal.');
  };

  const handleBulkDelete = (ids: string[]) => {
    const idSet = new Set(ids);
    const next = records.filter((r) => !idSet.has(r.id));
    setRecords(next);
    saveStoredMasterRecords(next);
    saveSingleDatabaseToDB({ records: next }).catch(() => {});
    if (selectedFarmer?.ktp && !next.some((r) => r.ktp === selectedFarmer.ktp)) {
      setSelectedFarmer(null);
    }
    showToast(`${ids.length.toLocaleString('id-ID')} data Petani berhasil dihapus.`);
  };

  const handleImportRecords = (
    newRecords: PetaniRecord[],
    replaceMode: boolean
  ) => {
    const targetKab =
      !isSuperAdminOrMulti && userActiveKab && userActiveKab !== 'ALL'
        ? userActiveKab
        : selectedKabupaten || 'Kabupaten Karawang';

    const processed = newRecords.map((r) => ({
      ...r,
      kabupaten: (r.kabupaten || targetKab).trim(),
    }));

    const updatedWilayah = addRegisteredKecamatanBulk(
      processed.map((r) => ({ namaKabupaten: r.kabupaten, namaKecamatan: r.kecamatan || '' }))
    );

    let next: PetaniRecord[];
    if (replaceMode && isGlobalAdmin) {
      next = processed;
    } else if (replaceMode) {
      next = [
        ...processed,
        ...records.filter((r) => !isSameKabupaten(r.kabupaten, targetKab)),
      ];
    } else {
      next = [...processed, ...records];
    }

    const updatedDesa = enrichDesaFromRecords(registeredDesa, next);
    setRegisteredDesa(updatedDesa);
    saveStoredDesaList(updatedDesa);

    setRegisteredWilayah(updatedWilayah);
    saveStoredWilayahList(updatedWilayah);

    setRecords(next);
    saveStoredMasterRecords(next);

    saveSingleDatabaseToDB({
      records: next,
      wilayahList: updatedWilayah,
      desaList: updatedDesa,
    }).catch(() => {});

    showToast(`Sukses: ${processed.length.toLocaleString('id-ID')} baris data e-RDKK tersimpan di Database Lokal!`);
  };

  // CRUD Handlers for Transaksi Kartu Tani
  const handleSaveKartuTani = (record: TransaksiKartuTani) => {
    const targetKab =
      !isSuperAdminOrMulti && userActiveKab && userActiveKab !== 'ALL'
        ? userActiveKab
        : record.kabupaten || selectedKabupaten || 'Kabupaten Karawang';
    const cleanRecord: TransaksiKartuTani = { ...record, kabupaten: targetKab };

    let updatedWilayah = registeredWilayah;
    if (cleanRecord.kabupaten && cleanRecord.kecamatan) {
      updatedWilayah = addRegisteredKecamatan(cleanRecord.kabupaten, cleanRecord.kecamatan);
      setRegisteredWilayah(updatedWilayah);
    }

    const idx = kartuTaniRecords.findIndex((r) => r.id === cleanRecord.id);
    const next =
      idx >= 0
        ? kartuTaniRecords.map((r) => (r.id === cleanRecord.id ? cleanRecord : r))
        : [cleanRecord, ...kartuTaniRecords];

    saveStoredTransaksiKartuTani(next);
    setKartuTaniRecords(next);
    saveSingleDatabaseToDB({ kartuTaniRecords: next, wilayahList: updatedWilayah }).catch(() => {});
    showToast('Transaksi Kartu Tani berhasil disimpan ke Database Lokal!');
  };

  const handleDeleteKartuTani = (id: string) => {
    const next = kartuTaniRecords.filter((r) => r.id !== id);
    saveStoredTransaksiKartuTani(next);
    setKartuTaniRecords(next);
    saveSingleDatabaseToDB({ kartuTaniRecords: next }).catch(() => {});
    showToast('Transaksi Kartu Tani berhasil dihapus.');
  };

  const handleBulkDeleteKartuTani = (ids: string[]) => {
    const idSet = new Set(ids);
    const next = kartuTaniRecords.filter((r) => !idSet.has(r.id));
    saveStoredTransaksiKartuTani(next);
    setKartuTaniRecords(next);
    saveSingleDatabaseToDB({ kartuTaniRecords: next }).catch(() => {});
    showToast(`${ids.length} data Transaksi Kartu Tani berhasil dihapus.`);
  };

  const handleImportKartuTani = (
    newRecords: TransaksiKartuTani[],
    mode: 'upsert' | 'replace_scope' | 'replace_all' = 'upsert'
  ) => {
    const processed = newRecords.map((r) => {
      if (!isSuperAdminOrMulti && userActiveKab && userActiveKab !== 'ALL') {
        return { ...r, kabupaten: userActiveKab };
      }
      return {
        ...r,
        kabupaten: (r.kabupaten || selectedKabupaten || 'Kabupaten Karawang').trim(),
      };
    });

    const updatedWilayah = addRegisteredKecamatanBulk(
      processed.map((r) => ({ namaKabupaten: r.kabupaten, namaKecamatan: r.kecamatan }))
    );

    let next: TransaksiKartuTani[];
    if (mode === 'replace_all' && !isGlobalAdmin && userActiveKab && userActiveKab !== 'ALL') {
      next = [
        ...processed,
        ...kartuTaniRecords.filter((r) => !isSameKabupaten(r.kabupaten, userActiveKab)),
      ];
    } else {
      next = mergeTransaksiKartuTani(kartuTaniRecords, processed, mode);
    }

    saveStoredWilayahList(updatedWilayah);
    saveStoredTransaksiKartuTani(next);
    setRegisteredWilayah(updatedWilayah);
    setKartuTaniRecords(next);

    saveSingleDatabaseToDB({ kartuTaniRecords: next, wilayahList: updatedWilayah }).catch(() => {});
    showToast(`Sukses: ${processed.length.toLocaleString('id-ID')} Transaksi Kartu Tani tersimpan di Database Lokal!`);
  };

  // CRUD Handlers for Transaksi i-Pubers
  const handleSaveIpubers = (record: TransaksiIpubers) => {
    const targetKab =
      !isSuperAdminOrMulti && userActiveKab && userActiveKab !== 'ALL'
        ? userActiveKab
        : record.kabupaten || selectedKabupaten || 'Kabupaten Karawang';
    const cleanRecord: TransaksiIpubers = { ...record, kabupaten: targetKab };

    let updatedWilayah = registeredWilayah;
    if (cleanRecord.kabupaten && cleanRecord.kecamatan) {
      updatedWilayah = addRegisteredKecamatan(cleanRecord.kabupaten, cleanRecord.kecamatan);
      setRegisteredWilayah(updatedWilayah);
    }

    const idx = ipubersRecords.findIndex((r) => r.id === cleanRecord.id);
    const next =
      idx >= 0
        ? ipubersRecords.map((r) => (r.id === cleanRecord.id ? cleanRecord : r))
        : [cleanRecord, ...ipubersRecords];

    saveStoredTransaksiIpubers(next);
    setIpubersRecords(next);
    saveSingleDatabaseToDB({ ipubersRecords: next, wilayahList: updatedWilayah }).catch(() => {});
    showToast('Transaksi i-Pubers berhasil disimpan ke Database Lokal!');
  };

  const handleDeleteIpubers = (id: string) => {
    const next = ipubersRecords.filter((r) => r.id !== id);
    saveStoredTransaksiIpubers(next);
    setIpubersRecords(next);
    saveSingleDatabaseToDB({ ipubersRecords: next }).catch(() => {});
    showToast('Transaksi i-Pubers berhasil dihapus.');
  };

  const handleBulkDeleteIpubers = (ids: string[]) => {
    const idSet = new Set(ids);
    const next = ipubersRecords.filter((r) => !idSet.has(r.id));
    saveStoredTransaksiIpubers(next);
    setIpubersRecords(next);
    saveSingleDatabaseToDB({ ipubersRecords: next }).catch(() => {});
    showToast(`${ids.length} data Transaksi i-Pubers berhasil dihapus.`);
  };

  const handleImportIpubers = (
    newRecords: TransaksiIpubers[],
    mode: 'upsert' | 'replace_scope' | 'replace_all' = 'upsert'
  ) => {
    const processed = newRecords.map((r) => {
      if (!isSuperAdminOrMulti && userActiveKab && userActiveKab !== 'ALL') {
        return { ...r, kabupaten: userActiveKab };
      }
      return {
        ...r,
        kabupaten: (r.kabupaten || selectedKabupaten || 'Kabupaten Karawang').trim(),
      };
    });

    const updatedWilayah = addRegisteredKecamatanBulk(
      processed.map((r) => ({ namaKabupaten: r.kabupaten, namaKecamatan: r.kecamatan }))
    );

    let next: TransaksiIpubers[];
    if (mode === 'replace_all' && !isGlobalAdmin && userActiveKab && userActiveKab !== 'ALL') {
      next = [
        ...processed,
        ...ipubersRecords.filter((r) => !isSameKabupaten(r.kabupaten, userActiveKab)),
      ];
    } else {
      next = mergeTransaksiIpubers(ipubersRecords, processed, mode);
    }

    saveStoredWilayahList(updatedWilayah);
    saveStoredTransaksiIpubers(next);
    setRegisteredWilayah(updatedWilayah);
    setIpubersRecords(next);

    saveSingleDatabaseToDB({ ipubersRecords: next, wilayahList: updatedWilayah }).catch(() => {});
    showToast(`Sukses: ${processed.length.toLocaleString('id-ID')} Transaksi i-Pubers tersimpan di Database Lokal!`);
  };

  // Master Desa Handlers
  const handleAddDesa = (entry: RegisteredDesa) => {
    const updatedDesa = addRegisteredDesa(entry);
    let updatedWilayah = registeredWilayah;
    if (entry.namaKabupaten && entry.namaKecamatan) {
      updatedWilayah = addRegisteredKecamatan(entry.namaKabupaten, entry.namaKecamatan);
      setRegisteredWilayah(updatedWilayah);
      saveStoredWilayahList(updatedWilayah);
    }
    setRegisteredDesa(updatedDesa);
    saveStoredDesaList(updatedDesa);
    saveSingleDatabaseToDB({ desaList: updatedDesa, wilayahList: updatedWilayah }).catch(() => {});
    showToast(`Desa ${entry.namaDesa} (${entry.kodeDesa}) berhasil disimpan ke Database Lokal!`);
  };

  const handleRemoveDesa = (kodeDesa: string, kabupaten?: string) => {
    const updatedDesa = removeRegisteredDesa(kodeDesa, kabupaten);
    setRegisteredDesa(updatedDesa);
    saveStoredDesaList(updatedDesa);
    saveSingleDatabaseToDB({ desaList: updatedDesa }).catch(() => {});
    showToast(`Kode Desa ${kodeDesa} berhasil dihapus.`);
  };

  const handleSaveDesaList = (list: RegisteredDesa[], updatedWilayah?: RegisteredWilayah[]) => {
    saveStoredDesaList(list);
    setRegisteredDesa(list);
    if (updatedWilayah) {
      saveStoredWilayahList(updatedWilayah);
      setRegisteredWilayah(updatedWilayah);
    }
    saveSingleDatabaseToDB({ desaList: list, wilayahList: updatedWilayah || registeredWilayah }).catch(() => {});
  };

  // Wilayah Handlers
  const handleAddKecamatan = (namaKabupaten: string, namaKecamatan: string) => {
    const updated = addRegisteredKecamatan(namaKabupaten, namaKecamatan);
    saveStoredWilayahList(updated);
    setRegisteredWilayah(updated);
    saveSingleDatabaseToDB({ wilayahList: updated }).catch(() => {});
    setSelectedKabupaten(namaKabupaten);
    setSelectedKecamatan(namaKecamatan);
    showToast(`Kecamatan ${namaKecamatan} (${namaKabupaten}) berhasil ditambahkan!`);
  };

  const handleRemoveKecamatan = (namaKabupaten: string, namaKecamatan: string) => {
    const count = records.filter(
      (r) => isSameKabupaten(r.kabupaten, namaKabupaten) && isSameKecamatan(r.kecamatan, namaKecamatan)
    ).length;
    setWilayahToDelete({
      type: 'kecamatan',
      kabupaten: namaKabupaten,
      kecamatan: namaKecamatan,
      count,
      petaniCount: count,
    });
    setIsDeleteWilayahModalOpen(true);
  };

  const handleRemoveKabupaten = (namaKabupaten: string) => {
    const count = records.filter((r) => isSameKabupaten(r.kabupaten, namaKabupaten)).length;
    setWilayahToDelete({
      type: 'kabupaten',
      kabupaten: namaKabupaten,
      count,
      petaniCount: count,
    });
    setIsDeleteWilayahModalOpen(true);
  };

  const handleConfirmDeleteWilayah = () => {
    if (!wilayahToDelete) return;
    const { type, kabupaten, kecamatan } = wilayahToDelete;

    if (type === 'kecamatan' && kecamatan) {
      const updatedWilayah = removeRegisteredKecamatan(kabupaten, kecamatan);
      const updatedRecords = records.filter(
        (r) => !(isSameKabupaten(r.kabupaten, kabupaten) && isSameKecamatan(r.kecamatan, kecamatan))
      );
      saveStoredWilayahList(updatedWilayah);
      saveStoredMasterRecords(updatedRecords);
      setRegisteredWilayah(updatedWilayah);
      setRecords(updatedRecords);
      saveSingleDatabaseToDB({ wilayahList: updatedWilayah, records: updatedRecords }).catch(() => {});
      showToast(`Kecamatan ${kecamatan} beserta data terkait berhasil dihapus.`);
    } else if (type === 'kabupaten') {
      const updatedWilayah = removeRegisteredKabupaten(kabupaten);
      const updatedRecords = records.filter((r) => !isSameKabupaten(r.kabupaten, kabupaten));
      saveStoredWilayahList(updatedWilayah);
      saveStoredMasterRecords(updatedRecords);
      setRegisteredWilayah(updatedWilayah);
      setRecords(updatedRecords);
      saveSingleDatabaseToDB({ wilayahList: updatedWilayah, records: updatedRecords }).catch(() => {});
      showToast(`Kabupaten ${kabupaten} beserta seluruh datanya berhasil dihapus.`);
    }

    setIsDeleteWilayahModalOpen(false);
    setWilayahToDelete(null);
  };

  // Full Database Snapshot Apply
  const handleApplyFullSnapshot = async (snapshotData: any, replaceMode: boolean = true) => {
    if (!snapshotData || typeof snapshotData !== 'object') {
      throw new Error('Format berkas JSON tidak dikenali.');
    }

    setDatabaseClearedFlag(false);

    let parsedRecords: PetaniRecord[] = [];
    let parsedDesa: RegisteredDesa[] = [];
    let parsedKt: TransaksiKartuTani[] = [];
    let parsedIp: TransaksiIpubers[] = [];
    let parsedWilayah: RegisteredWilayah[] = [];
    let parsedUsers: UserAccount[] = [];

    if (snapshotData.v === 4) {
      parsedRecords = unpackPetaniCompact(snapshotData.petani);
      parsedDesa = unpackDesaCompact(snapshotData.desa);
      parsedKt = unpackKartuTaniCompact(snapshotData.kartuTani);
      parsedIp = unpackIpubersCompact(snapshotData.ipubers);
      parsedWilayah = Array.isArray(snapshotData.wilayahList) ? snapshotData.wilayahList : [];
      parsedUsers = Array.isArray(snapshotData.usersList) ? snapshotData.usersList : [];
    } else if (Array.isArray(snapshotData)) {
      parsedRecords = snapshotData;
    } else {
      parsedRecords = Array.isArray(snapshotData.records) ? snapshotData.records : [];
      parsedDesa = Array.isArray(snapshotData.desaList) ? snapshotData.desaList : [];
      parsedKt = Array.isArray(snapshotData.kartuTaniRecords) ? snapshotData.kartuTaniRecords : [];
      parsedIp = Array.isArray(snapshotData.ipubersRecords) ? snapshotData.ipubersRecords : [];
      parsedWilayah = Array.isArray(snapshotData.wilayahList) ? snapshotData.wilayahList : [];
      parsedUsers = Array.isArray(snapshotData.users)
        ? snapshotData.users
        : Array.isArray(snapshotData.usersList)
        ? snapshotData.usersList
        : [];
    }

    const nextRecords = replaceMode ? parsedRecords : [...parsedRecords, ...records];
    const rawNextDesa = replaceMode
      ? parsedDesa
      : parsedDesa.length > 0
      ? [...parsedDesa, ...registeredDesa]
      : registeredDesa;
    const nextDesa = enrichDesaFromRecords(rawNextDesa, nextRecords);
    const nextKt = replaceMode
      ? parsedKt
      : parsedKt.length > 0
      ? mergeTransaksiKartuTani(kartuTaniRecords, parsedKt, 'upsert')
      : kartuTaniRecords;
    const nextIp = replaceMode
      ? parsedIp
      : parsedIp.length > 0
      ? mergeTransaksiIpubers(ipubersRecords, parsedIp, 'upsert')
      : ipubersRecords;
    const nextWilayah = replaceMode ? parsedWilayah : [...parsedWilayah, ...registeredWilayah];
    const cleanWilayah = enrichWilayahFromDatasets(
      nextWilayah.length > 0 ? nextWilayah : registeredWilayah,
      nextRecords,
      nextDesa,
      nextKt,
      nextIp
    );

    const pulledKabs = getAllKnownKabupatenList(cleanWilayah, nextRecords);
    const cleanUsers = deduplicateUsers([...parsedUsers, ...users, ...getStoredUsers()]);

    setRecords(nextRecords);
    saveStoredMasterRecords(nextRecords);

    setRegisteredDesa(nextDesa);
    saveStoredDesaList(nextDesa);

    setKartuTaniRecords(nextKt);
    saveStoredTransaksiKartuTani(nextKt, false);

    setIpubersRecords(nextIp);
    saveStoredTransaksiIpubers(nextIp, false);

    setRegisteredWilayah(cleanWilayah);
    saveStoredWilayahList(cleanWilayah);

    setUsers(cleanUsers);
    saveStoredUsers(cleanUsers);

    setSelectedFarmer(null);

    if (pulledKabs.length > 0) {
      const firstKab = pulledKabs[0];
      const firstKec =
        cleanWilayah.find((w) => isSameKabupaten(w.namaKabupaten, firstKab))?.namaKecamatan || '';
      if (!pulledKabs.some((k) => isSameKabupaten(k, selectedKabupaten))) {
        setSelectedKabupaten(firstKab);
        if (firstKec) setSelectedKecamatan(firstKec);
      }
    }

    await saveSingleDatabaseToDB({
      records: nextRecords,
      wilayahList: cleanWilayah,
      desaList: nextDesa,
      kartuTaniRecords: nextKt,
      ipubersRecords: nextIp,
      usersList: cleanUsers,
      isCleared: nextRecords.length === 0,
    });
  };

  // Clear Database Handlers
  const handleClearDatabase = (options?: {
    master?: boolean;
    kartuTani?: boolean;
    ipubers?: boolean;
    wilayah?: boolean;
  }) => {
    const clearMaster = options ? options.master !== false : true;
    const clearKartuTani = options ? options.kartuTani !== false : true;
    const clearIpubers = options ? options.ipubers !== false : true;
    const clearWilayah = options ? options.wilayah !== false : true;

    setDatabaseClearedFlag(true);

    let nextRecords = records;
    let nextKt = kartuTaniRecords;
    let nextIp = ipubersRecords;
    let nextWilayah = registeredWilayah;
    let nextDesa = registeredDesa;

    if (userActiveKab && userActiveKab !== 'ALL') {
      if (clearMaster) {
        nextRecords = records.filter((r) => !isSameKabupaten(r.kabupaten, userActiveKab));
        setSelectedFarmer(null);
      }
      if (clearKartuTani) {
        nextKt = kartuTaniRecords.filter((r) => !isSameKabupaten(r.kabupaten, userActiveKab));
      }
      if (clearIpubers) {
        nextIp = ipubersRecords.filter((r) => !isSameKabupaten(r.kabupaten, userActiveKab));
      }
      if (clearWilayah) {
        nextWilayah = registeredWilayah.filter(
          (w) => !isSameKabupaten(w.namaKabupaten, userActiveKab)
        );
        nextDesa = registeredDesa.filter((d) => !isSameKabupaten(d.namaKabupaten, userActiveKab));
      }
    } else {
      if (clearMaster) {
        nextRecords = [];
        setSelectedFarmer(null);
      }
      if (clearKartuTani) {
        nextKt = [];
      }
      if (clearIpubers) {
        nextIp = [];
      }
      if (clearWilayah) {
        nextWilayah = [];
        nextDesa = [];
      }
    }

    setRecords(nextRecords);
    saveStoredMasterRecords(nextRecords);

    setKartuTaniRecords(nextKt);
    saveStoredTransaksiKartuTani(nextKt);

    setIpubersRecords(nextIp);
    saveStoredTransaksiIpubers(nextIp);

    setRegisteredWilayah(nextWilayah);
    saveStoredWilayahList(nextWilayah);

    setRegisteredDesa(nextDesa);
    saveStoredDesaList(nextDesa);

    saveSingleDatabaseToDB({
      records: nextRecords,
      wilayahList: nextWilayah,
      desaList: nextDesa,
      kartuTaniRecords: nextKt,
      ipubersRecords: nextIp,
      usersList: deduplicateUsers(users),
      isCleared: nextRecords.length === 0,
    }).catch(() => {});

    showToast('Database lokal berhasil dikosongkan.');
  };

  // User Management Actions
  const handleSaveUser = (user: UserAccount) => {
    const idx = users.findIndex(
      (u) =>
        u.id === user.id ||
        u.username.trim().toLowerCase() === user.username.trim().toLowerCase()
    );
    const updated =
      idx !== -1 ? users.map((u, i) => (i === idx ? user : u)) : [user, ...users];
    const clean = deduplicateUsers(updated);
    saveStoredUsers(clean);
    setUsers(clean);
    saveSingleDatabaseToDB({ usersList: clean }).catch(() => {});

    if (
      currentUser?.id === user.id ||
      currentUser?.username?.toLowerCase() === user.username.toLowerCase()
    ) {
      setCurrentUser(user);
      setStoredSession(user);
    }
  };

  const handleDeleteUser = (userId: string, username?: string) => {
    const targetUsername = username || users.find((u) => u.id === userId)?.username;
    if (targetUsername) {
      recordDeletedUsername(targetUsername);
    }
    const cleanTargetUser = targetUsername ? targetUsername.trim().toLowerCase() : '';
    const updated = users.filter(
      (u) =>
        u.id !== userId &&
        u.username.trim().toLowerCase() !== cleanTargetUser
    );
    const clean = deduplicateUsers(updated);
    saveStoredUsers(clean);
    setUsers(clean);
    saveSingleDatabaseToDB({ usersList: clean, deletedUsernames: getDeletedUsernames() }).catch(() => {});
    showToast(`Pengguna ${targetUsername || ''} berhasil dihapus.`);
  };

  const handleResetDefaultUsers = () => {
    const clean = deduplicateUsers([...DEFAULT_USERS]);
    saveStoredUsers(clean);
    setUsers(clean);
    saveSingleDatabaseToDB({ usersList: clean }).catch(() => {});
    showToast('Daftar pengguna berhasil direset ke akun default.');
  };

  // Restore Single Petani Records
  const handleRestoreRecords = (restoredRecords: PetaniRecord[], replaceMode: boolean) => {
    const next = replaceMode ? restoredRecords : [...restoredRecords, ...records];
    const updatedDesa = enrichDesaFromRecords(registeredDesa, next);
    const updatedWilayah = enrichWilayahFromDatasets(
      registeredWilayah,
      next,
      updatedDesa,
      kartuTaniRecords,
      ipubersRecords
    );

    setRegisteredDesa(updatedDesa);
    saveStoredDesaList(updatedDesa);

    setRegisteredWilayah(updatedWilayah);
    saveStoredWilayahList(updatedWilayah);

    setRecords(next);
    saveStoredMasterRecords(next);

    saveSingleDatabaseToDB({
      records: next,
      wilayahList: updatedWilayah,
      desaList: updatedDesa,
    }).catch(() => {});

    showToast(`Database Petani berhasil dipulihkan (${next.length.toLocaleString('id-ID')} data).`);
  };

  // Reset to Sample Data / Master
  const handleResetSampleData = async () => {
    try {
      const restored = await resetDatabaseToCompiledMaster();
      await handleApplyFullSnapshot(restored, true);
      showToast('Database berhasil dipulihkan ke Master Bawaan.');
    } catch {
      showToast('Gagal memulihkan ke Master Bawaan.');
    }
  };

  // Logout Handlers
  const handleLogout = () => {
    setIsLogoutModalOpen(true);
  };

  const confirmLogout = () => {
    setStoredSession(null);
    setCurrentUser(null);
    setIsLogoutModalOpen(false);
    showToast('Anda telah berhasil keluar dari akun.');
  };

  // If not authenticated, render Login Page
  if (!currentUser) {
    return (
      <LoginPage
        onLoginSuccess={(user) => {
          setCurrentUser(user);
          setStoredSession(user);
          showToast(`Selamat datang kembali, ${user.username}!`);
        }}
        users={users}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col antialiased text-slate-800">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-5 right-5 z-50 animate-in fade-in slide-in-from-bottom-5 duration-300">
          <div className="bg-slate-900 text-white text-xs font-semibold px-4 py-3 rounded-xl shadow-2xl border border-slate-700 flex items-center gap-2.5">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>{toastMessage}</span>
          </div>
        </div>
      )}

      {/* Main Layout */}
      <div className="flex flex-1 min-h-screen">
        {/* Sidebar */}
        <Sidebar
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          kecamatanSubTab={kecamatanSubTab}
          setKecamatanSubTab={setKecamatanSubTab}
          currentUser={currentUser}
          onLogout={handleLogout}
          anomalyCount={anomalyCount}
          totalPetani={aggregatedFarmers.length}
          totalRecords={records.length}
          records={records}
          farmers={aggregatedFarmers}
          selectedKabupaten={selectedKabupaten}
          selectedKecamatan={selectedKecamatan}
          onSelectKecamatan={(kab, kec, subTab) => {
            setSelectedKabupaten(kab);
            setSelectedKecamatan(kec);
            if (subTab) setKecamatanSubTab(subTab);
            setActiveTab('wilayah_kecamatan');
          }}
          onOpenAddKecamatan={() => setIsAddKecamatanModalOpen(true)}
          onRequestDeleteKabupaten={handleRemoveKabupaten}
          onRequestDeleteKecamatan={handleRemoveKecamatan}
          isOpenMobile={isMobileSidebarOpen}
          onCloseMobile={() => setIsMobileSidebarOpen(false)}
          onOpenImport={() => setIsImportModalOpen(true)}
          onAddNewFarmer={() => {
            setEditingFarmer(null);
            setIsFarmerModalOpen(true);
          }}
          onExportMaster={() => exportMasterDataToExcel(filteredRecordsByRole)}
          registeredWilayah={registeredWilayah}
          transaksiSubTab={transaksiSubTab}
          setTransaksiSubTab={setTransaksiSubTab}
          totalKartuTani={kartuTaniRecords.length}
          totalIpubers={ipubersRecords.length}
        />

        {/* Content Area - offset by w-72 (288px) on desktop so fixed Sidebar never overlaps */}
        <div className="flex-1 flex flex-col min-w-0 lg:pl-72 min-h-screen">
          {/* Header Bar */}
          <HeaderBar
            activeTab={activeTab}
            currentUser={currentUser}
            onOpenMobileSidebar={() => setIsMobileSidebarOpen(true)}
            onLogout={handleLogout}
            anomalyCount={anomalyCount}
            selectedKabupaten={selectedKabupaten}
            selectedKecamatan={selectedKecamatan}
            onNavigateTab={setActiveTab}
            onChangeActiveKabupaten={handleChangeActiveKabupaten}
            availableKabupatens={availableKabupatens}
            showToast={showToast}
          />

          {/* Module Content */}
          <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
            {isModuleLoading ? (
              <div className="flex flex-col items-center justify-center min-h-[400px] space-y-4">
                <div className="w-10 h-10 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin" />
                <p className="text-sm font-semibold text-slate-600 animate-pulse">{moduleLoadingText}</p>
              </div>
            ) : (
              <>
                {activeTab === 'dashboard' && (
                  <DashboardOverview
                    records={filteredRecordsByRole}
                    farmers={aggregatedFarmers}
                    stats={aggregatedStats}
                    onNavigateTab={setActiveTab}
                    onSelectFarmer={(f) => {
                      setSelectedFarmer(f);
                      setActiveTab('by_name_nik');
                    }}
                    kartuTaniRecords={kartuTaniRecords}
                    ipubersRecords={ipubersRecords}
                    kabupaten={selectedKabupaten}
                    kecamatan={selectedKecamatan}
                  />
                )}

                {activeTab === 'wilayah_kecamatan' && (
                  <KecamatanDataView
                    records={records}
                    farmers={aggregatedFarmers}
                    selectedKabupaten={selectedKabupaten}
                    selectedKecamatan={selectedKecamatan}
                    activeSubTab={kecamatanSubTab}
                    onSubTabChange={setKecamatanSubTab}
                    selectedFarmer={selectedFarmer}
                    onSelectWilayah={(kab, kec) => {
                      setSelectedKabupaten(kab);
                      setSelectedKecamatan(kec);
                    }}
                    onSelectFarmer={(f) => {
                      setSelectedFarmer(f);
                      setActiveTab('by_name_nik');
                    }}
                    onOpenAddKecamatan={() => setIsAddKecamatanModalOpen(true)}
                    onEditFarmer={(f) => {
                      setEditingFarmer(f);
                      setIsFarmerModalOpen(true);
                    }}
                    onDeleteFarmer={handleDeleteFarmer}
                    registeredWilayah={registeredWilayah}
                    kartuTaniRecords={kartuTaniRecords}
                    ipubersRecords={ipubersRecords}
                  />
                )}

                {activeTab === 'audit' && (
                  <AuditDashboard
                    farmers={aggregatedFarmers}
                    records={filteredRecordsByRole}
                    onSelectFarmer={(f) => {
                      setSelectedFarmer(f);
                      setActiveTab('by_name_nik');
                    }}
                  />
                )}

                {activeTab === 'by_name_nik' && (
                  <ByNameByNik
                    farmers={aggregatedFarmers}
                    selectedFarmer={selectedFarmer}
                    onSelectFarmer={setSelectedFarmer}
                    kartuTaniRecords={kartuTaniRecords}
                    ipubersRecords={ipubersRecords}
                  />
                )}

                {activeTab === 'rekapitulasi' && (
                  <RekapitulasiView
                    farmers={aggregatedFarmers}
                    records={filteredRecordsByRole}
                    onSelectFarmer={(f) => {
                      setSelectedFarmer(f);
                      setActiveTab('by_name_nik');
                    }}
                  />
                )}

                {activeTab === 'master_data' && (
                  <MasterDataTable
                    records={filteredRecordsByRole}
                    onAddNew={() => {
                      setEditingFarmer(null);
                      setIsFarmerModalOpen(true);
                    }}
                    onOpenImport={() => setIsImportModalOpen(true)}
                    onEdit={(f) => {
                      setEditingFarmer(f);
                      setIsFarmerModalOpen(true);
                    }}
                    onDelete={handleDeleteFarmer}
                    onSelectByNik={(ktp) => {
                      const match = aggregatedFarmers.find((f) => f.ktp === ktp);
                      if (match) {
                        setSelectedFarmer(match);
                        setActiveTab('by_name_nik');
                      }
                    }}
                  />
                )}

                {activeTab === 'transaksi_petani' && (
                  <TransaksiPetaniView
                    activeSubTab={transaksiSubTab}
                    onSubTabChange={setTransaksiSubTab}
                    kartuTaniRecords={kartuTaniRecords}
                    ipubersRecords={ipubersRecords}
                    onSaveKartuTani={handleSaveKartuTani}
                    onDeleteKartuTani={handleDeleteKartuTani}
                    onDeleteBulkKartuTani={handleBulkDeleteKartuTani}
                    onImportKartuTani={handleImportKartuTani}
                    onSaveIpubers={handleSaveIpubers}
                    onDeleteIpubers={handleDeleteIpubers}
                    onDeleteBulkIpubers={handleBulkDeleteIpubers}
                    onImportIpubers={handleImportIpubers}
                    showToast={showToast}
                    kabupatenList={availableKabupatens}
                    kecamatanList={registeredWilayah.map((w) => w.namaKecamatan)}
                    masterRecords={records}
                  />
                )}

                {activeTab === 'master_wilayah' && (
                  <MasterWilayahView
                    users={users}
                    currentUser={currentUser}
                    registeredWilayah={registeredWilayah}
                    registeredDesa={registeredDesa}
                    onAddDesa={handleAddDesa}
                    onRemoveDesa={handleRemoveDesa}
                    onSaveDesaList={handleSaveDesaList}
                    onSaveWilayahList={(list) => {
                      setRegisteredWilayah(list);
                      saveStoredWilayahList(list);
                      saveSingleDatabaseToDB({ wilayahList: list }).catch(() => {});
                    }}
                    allRecords={records}
                    scopedRecords={filteredRecordsByRole}
                    allKartuTani={kartuTaniRecords}
                    allIpubers={ipubersRecords}
                    onSaveUser={handleSaveUser}
                    onBatchSaveUsers={(usersList) => {
                      const clean = deduplicateUsers([...usersList, ...users]);
                      setUsers(clean);
                      saveStoredUsers(clean);
                      saveSingleDatabaseToDB({ usersList: clean }).catch(() => {});
                    }}
                    onSelectWilayah={(kab, kec) => {
                      setSelectedKabupaten(kab);
                      setSelectedKecamatan(kec);
                      setActiveTab('wilayah_kecamatan');
                    }}
                    onChangeActiveKabupaten={handleChangeActiveKabupaten}
                    onAddKabupatenKecamatan={handleAddKecamatan}
                    onRequestDeleteKabupaten={handleRemoveKabupaten}
                    onRequestDeleteKecamatan={handleRemoveKecamatan}
                    onNavigateTab={setActiveTab}
                    showToast={showToast}
                  />
                )}

                {activeTab === 'users_management' && (
                  <UsersManagementView
                    users={users}
                    currentUser={currentUser}
                    availableKabupatens={availableKabupatens}
                    onSaveUser={handleSaveUser}
                    onDeleteUser={handleDeleteUser}
                    onResetDefaultUsers={handleResetDefaultUsers}
                    showToast={showToast}
                  />
                )}

                {activeTab === 'database_management' && (
                  <DatabaseManagementView
                    records={records}
                    users={users}
                    currentUser={currentUser}
                    registeredWilayah={registeredWilayah}
                    registeredDesaCount={registeredDesa.length}
                    kartuTaniCount={kartuTaniRecords.length}
                    ipubersCount={ipubersRecords.length}
                    kartuTaniRecords={kartuTaniRecords}
                    ipubersRecords={ipubersRecords}
                    onRestoreRecords={handleRestoreRecords}
                    onRestoreSnapshot={handleApplyFullSnapshot}
                    onClearDatabase={handleClearDatabase}
                    onResetSampleData={handleResetSampleData}
                    showToast={showToast}
                  />
                )}
              </>
            )}
          </main>
        </div>
      </div>

      {/* Farmer Form Modal */}
      {isFarmerModalOpen && (
        <ModalFarmerForm
          isOpen={isFarmerModalOpen}
          onClose={() => {
            setIsFarmerModalOpen(false);
            setEditingFarmer(null);
          }}
          onSave={handleSaveFarmer}
          initialData={editingFarmer}
          prefilledKabupaten={selectedKabupaten}
          prefilledKecamatan={selectedKecamatan}
        />
      )}

      {/* Import e-RDKK Excel Modal */}
      {isImportModalOpen && (
        <ModalImport
          isOpen={isImportModalOpen}
          onClose={() => setIsImportModalOpen(false)}
          onImportComplete={handleImportRecords}
          registeredWilayah={registeredWilayah}
          registeredDesa={registeredDesa}
        />
      )}

      {/* Add Kecamatan Modal */}
      {isAddKecamatanModalOpen && (
        <ModalAddKecamatan
          isOpen={isAddKecamatanModalOpen}
          onClose={() => setIsAddKecamatanModalOpen(false)}
          existingKabupaten={availableKabupatens}
          defaultKabupaten={selectedKabupaten}
          onAddKecamatan={handleAddKecamatan}
        />
      )}

      {/* Delete Wilayah Confirmation Modal */}
      {isDeleteWilayahModalOpen && wilayahToDelete && (
        <ModalDeleteWilayah
          isOpen={isDeleteWilayahModalOpen}
          onClose={() => {
            setIsDeleteWilayahModalOpen(false);
            setWilayahToDelete(null);
          }}
          type={wilayahToDelete.type}
          namaKabupaten={wilayahToDelete.kabupaten}
          namaKecamatan={wilayahToDelete.kecamatan}
          recordCount={wilayahToDelete.count}
          petaniCount={wilayahToDelete.petaniCount}
          onConfirm={handleConfirmDeleteWilayah}
        />
      )}

      {/* Logout Confirmation Modal */}
      {isLogoutModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center gap-3 text-rose-600">
              <div className="p-2.5 rounded-xl bg-rose-50">
                <LogOut className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-bold text-slate-900">Konfirmasi Keluar</h3>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              Apakah Anda yakin ingin keluar dari sesi akun <strong>{currentUser.username}</strong>?
            </p>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setIsLogoutModalOpen(false)}
                className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={confirmLogout}
                className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition shadow-md shadow-rose-200"
              >
                Ya, Keluar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
