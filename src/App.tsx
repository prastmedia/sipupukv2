import React, { useState, useMemo, useEffect, useRef } from 'react';
import { ActiveTab, PetaniRecord, FarmerAggregated, UserAccount } from './types/fertilizer';
import { INITIAL_SAMPLE_PETANI } from './data/sampleData';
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
  saveDeletedUsernames,
  isUserGlobalAdmin,
  getUserAllowedKabupatens,
  touchSessionActivity,
  isSessionExpiredByInactivity,
  isSessionGoogleFlowDone,
  setSessionGoogleFlowDone,
  setSessionExpiredNotice,
  SESSION_NAV_STATE_KEY,
} from './utils/auth';
import {
  saveMasterRecordsToDB,
  loadMasterRecordsFromDB,
  clearMasterRecordsFromDB,
  loadKartuTaniFromDB,
  loadIpubersFromDB,
  saveWilayahToDB,
  loadWilayahFromDB,
  saveDesaToDB,
  loadDesaFromDB,
  saveUsersToDB,
  loadUsersFromDB,
  loadSingleDatabaseFromDB,
  purgeLegacyLocalCaches,
} from './utils/dbStorage';
import { updateGlobalPoktanIndex } from './utils/poktanUtils';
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
  isDatabaseCleared,
  setDatabaseClearedFlag,
  getAllKnownKabupatenList,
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
import {
  testDatabaseConnection,
  subscribeCentralStore,
  syncPetaniToCloud,
  syncWilayahToCloud,
  syncDesaToCloud,
  syncKartuTaniToCloud,
  syncIpubersToCloud,
  syncUsersToCloud,
  syncFullStateToCloud,
} from './utils/firebaseService';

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
import { GoogleDriveStorageModal } from './components/GoogleDriveStorageModal';
import { PostLoginGoogleDriveFlow } from './components/PostLoginGoogleDriveFlow';
import {
  unpackPetaniCompact,
  unpackDesaCompact,
  unpackKartuTaniCompact,
  unpackIpubersCompact,
} from './utils/compactCodec';
import {
  saveSingleDatabaseToDB,
  saveRawSingleDatabaseSnapshotToDB,
  enrichWilayahFromDatasets,
  enrichDesaFromRecords,
} from './utils/dbStorage';
import {
  initGoogleDriveAuth,
  getGoogleDriveStatus,
  syncCurrentDatabaseToDrive,
  getAutoLoadOnLogin,
  autoLoadLatestFromPublicDrive,
  pushCurrentDatabaseToGoogleDrive,
  pullLatestDatabaseFromGoogleDrive,
  DEFAULT_DRIVE_DB_FILENAME,
} from './utils/googleDriveService';
import { LogOut, RefreshCw, Database } from 'lucide-react';

export default function App() {
  // Authentication State - persisted in sessionStorage (survives page refresh, expires on browser close or 60m inactivity)
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(() => getStoredSession());
  const [users, setUsers] = useState<UserAccount[]>(() => deduplicateUsers(getStoredUsers()));
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);
  const [isPostLoginGoogleFlowOpen, setIsPostLoginGoogleFlowOpen] = useState<boolean>(() => {
    const activeUser = getStoredSession();
    if (!activeUser) return false;
    return !isSessionGoogleFlowDone();
  });
  const [isModuleLoading, setIsModuleLoading] = useState(false);
  const [moduleLoadingText, setModuleLoadingText] = useState('Sedang memuat data modul...');
  const isFirstNavRenderRef = useRef(true);

  // Purge any legacy localStorage and IndexedDB databases so Firebase Firestore is the sole primary database
  useEffect(() => {
    purgeLegacyLocalCaches();
    const unsubDrive = initGoogleDriveAuth();

    // Global tactile button click animation across all modules & components
    const handleGlobalButtonPress = (e: Event) => {
      const target = e.target as HTMLElement | null;
      if (!target || typeof target.closest !== 'function') return;
      const btn = target.closest('button, [role="button"]') as HTMLElement | null;
      if (!btn || (btn as HTMLButtonElement).disabled) return;
      btn.removeAttribute('data-btn-clicked');
      // Force reflow so rapid clicks re-trigger animation
      void btn.offsetWidth;
      btn.setAttribute('data-btn-clicked', 'true');
      window.setTimeout(() => {
        btn.removeAttribute('data-btn-clicked');
      }, 330);
    };

    window.addEventListener('pointerdown', handleGlobalButtonPress, { passive: true });
    return () => {
      unsubDrive?.();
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
        setIsPostLoginGoogleFlowOpen(false);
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
        setIsPostLoginGoogleFlowOpen(false);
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

  // Initial users list sanitize and purge any duplicate accounts
  useEffect(() => {
    const clean = deduplicateUsers(users);
    if (clean.length !== users.length) {
      setUsers(clean);
      saveStoredUsers(clean);
    }
  }, []);

  // Master Data records state (persisted to localStorage & IndexedDB, synchronized with Firestore)
  const [records, setRecords] = useState<PetaniRecord[]>(() => {
    const fromLocalStorage = getStoredMasterRecords();
    if (fromLocalStorage !== null) {
      return fromLocalStorage;
    }
    return [];
  });
  const [isDataLoaded, setIsDataLoaded] = useState(false);

  // Registered Wilayah list (persisted in localStorage & Firestore)
  const [registeredWilayah, setRegisteredWilayah] = useState<RegisteredWilayah[]>(() =>
    getStoredWilayahList()
  );

  // Registered Desa list (persisted in localStorage & Firestore)
  const [registeredDesa, setRegisteredDesa] = useState<RegisteredDesa[]>(() =>
    getStoredDesaList()
  );

  // Navigation State (persisted in sessionStorage so page refresh keeps active module & wilayah)
  const initialNavState = useMemo(() => {
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        const raw = window.sessionStorage.getItem(SESSION_NAV_STATE_KEY);
        if (raw) {
          return JSON.parse(raw);
        }
      }
    } catch {}
    return null;
  }, []);

  const [activeTab, setActiveTab] = useState<ActiveTab>(
    () => initialNavState?.activeTab || 'wilayah_kecamatan'
  );
  const [kecamatanSubTab, setKecamatanSubTab] = useState<KecamatanSubTab>(
    () => initialNavState?.kecamatanSubTab || 'dashboard'
  );
  const [selectedFarmer, setSelectedFarmer] = useState<FarmerAggregated | null>(null);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  // Selected Wilayah for Kecamatan Data View
  const [selectedKabupaten, setSelectedKabupaten] = useState<string>(() => {
    if (initialNavState?.selectedKabupaten) return initialNavState.selectedKabupaten;
    const list = getAllKnownKabupatenList();
    return list[0] || '';
  });
  const [selectedKecamatan, setSelectedKecamatan] = useState<string>(
    () => initialNavState?.selectedKecamatan || ''
  );
  const [prefilledWilayah, setPrefilledWilayah] = useState<{
    kabupaten: string;
    kecamatan: string;
  } | null>(null);

  // Modals state
  const [isAddKecamatanOpen, setIsAddKecamatanOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isGoogleDriveModalOpen, setIsGoogleDriveModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<PetaniRecord | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Transaksi Petani State (Kartu Tani & i-Pubers)
  const [transaksiSubTab, setTransaksiSubTab] = useState<TransaksiSubTab>(
    () => initialNavState?.transaksiSubTab || 'kartu_tani'
  );

  // Persist navigation state to sessionStorage & trigger brief module loading animation on module/wilayah switch
  useEffect(() => {
    try {
      if (typeof window !== 'undefined' && window.sessionStorage && currentUser) {
        window.sessionStorage.setItem(
          SESSION_NAV_STATE_KEY,
          JSON.stringify({
            activeTab,
            kecamatanSubTab,
            transaksiSubTab,
            selectedKabupaten,
            selectedKecamatan,
          })
        );
      }
    } catch {}

    if (isFirstNavRenderRef.current) {
      isFirstNavRenderRef.current = false;
      return;
    }
    if (!currentUser || isPostLoginGoogleFlowOpen) return;

    setModuleLoadingText('Sedang memuat & menyinkronkan data modul...');
    setIsModuleLoading(true);
    const t = window.setTimeout(() => {
      setIsModuleLoading(false);
    }, 260);
    return () => window.clearTimeout(t);
  }, [
    activeTab,
    kecamatanSubTab,
    transaksiSubTab,
    selectedKabupaten,
    selectedKecamatan,
    currentUser,
    isPostLoginGoogleFlowOpen,
  ]);
  const [kartuTaniRecords, setKartuTaniRecords] = useState<TransaksiKartuTani[]>(() =>
    getStoredTransaksiKartuTani()
  );
  const [ipubersRecords, setIpubersRecords] = useState<TransaksiIpubers[]>(() =>
    getStoredTransaksiIpubers()
  );

  // Deletion modal state for Kabupaten and Kecamatan
  const [deleteWilayahModal, setDeleteWilayahModal] = useState<{
    isOpen: boolean;
    type: 'kabupaten' | 'kecamatan';
    kabupaten: string;
    kecamatan?: string;
    recordCount: number;
    petaniCount: number;
    kecamatanCount?: number;
  } | null>(null);

  const [isSyncing, setIsSyncing] = useState(false);
  const [isCloudConnected, setIsCloudConnected] = useState(true);

  // Hydrate Single Unified Database in 1 fast operation on startup
  useEffect(() => {
    let active = true;
    (async () => {
      // 1. Fast path: load Single Unified Database snapshot in 1 operation
      const unified = await loadSingleDatabaseFromDB();
      if (!active) return;

      if (unified) {
        if (unified.records.length > 0) {
          saveStoredMasterRecords(unified.records);
          updateGlobalPoktanIndex(unified.records);
          setRecords((prev) => (prev.length === 0 ? unified.records : prev));
        }
        if (unified.kartuTaniRecords.length > 0) {
          saveStoredTransaksiKartuTani(unified.kartuTaniRecords, false);
          setKartuTaniRecords((prev) => (prev.length === 0 ? unified.kartuTaniRecords : prev));
        }
        if (unified.ipubersRecords.length > 0) {
          saveStoredTransaksiIpubers(unified.ipubersRecords, false);
          setIpubersRecords((prev) => (prev.length === 0 ? unified.ipubersRecords : prev));
        }
        if (unified.wilayahList.length > 0) {
          saveStoredWilayahList(unified.wilayahList);
          setRegisteredWilayah((prev) => (prev.length === 0 ? unified.wilayahList : prev));
        }
        if (unified.desaList.length > 0) {
          saveStoredDesaList(unified.desaList);
          setRegisteredDesa((prev) => (prev.length === 0 ? unified.desaList : prev));
        }
        if (unified.usersList.length > 0) {
          const clean = deduplicateUsers(unified.usersList);
          saveStoredUsers(clean);
          setUsers((prev) => (prev.length <= DEFAULT_USERS.length ? clean : prev));
        }
        setIsDataLoaded(true);
        return;
      }

      // 2. Fallback: load individual stores and consolidate into Single Unified Database
      const [localRecords, localKt, localIp, localWilayah, localDesa, localUsers] =
        await Promise.all([
          loadMasterRecordsFromDB(),
          loadKartuTaniFromDB(),
          loadIpubersFromDB(),
          loadWilayahFromDB(),
          loadDesaFromDB(),
          loadUsersFromDB(),
        ]);

      if (!active) return;

      if (localRecords && localRecords.length > 0) {
        saveStoredMasterRecords(localRecords);
        updateGlobalPoktanIndex(localRecords);
        setRecords((prev) => (prev.length === 0 ? localRecords : prev));
      }
      if (localKt && localKt.length > 0) {
        saveStoredTransaksiKartuTani(localKt, false);
        setKartuTaniRecords((prev) => (prev.length === 0 ? localKt : prev));
      }
      if (localIp && localIp.length > 0) {
        saveStoredTransaksiIpubers(localIp, false);
        setIpubersRecords((prev) => (prev.length === 0 ? localIp : prev));
      }
      if (localWilayah && localWilayah.length > 0) {
        saveStoredWilayahList(localWilayah);
        setRegisteredWilayah((prev) => (prev.length === 0 ? localWilayah : prev));
      }
      if (localDesa && localDesa.length > 0) {
        saveStoredDesaList(localDesa);
        setRegisteredDesa((prev) => (prev.length === 0 ? localDesa : prev));
      }
      if (localUsers && localUsers.length > 0) {
        const clean = deduplicateUsers(localUsers);
        saveStoredUsers(clean);
        setUsers((prev) => (prev.length <= DEFAULT_USERS.length ? clean : prev));
      }
      setIsDataLoaded(true);
    })();

    return () => {
      active = false;
    };
  }, []);

  // Pre-warm WeakMap analytics & hierarchy caches in the background while on Login Page so clicking Login is 0ms
  useEffect(() => {
    if (currentUser || records.length === 0) return;
    const timer = setTimeout(() => {
      updateGlobalPoktanIndex(records);
      const agg = aggregateFarmers(records);
      getWilayahHierarchy(records, agg.farmers, registeredWilayah);
    }, 30);
    return () => clearTimeout(timer);
  }, [currentUser, records, registeredWilayah]);

  // Keep O(1) Global Poktan Index synchronized whenever master records change
  useEffect(() => {
    updateGlobalPoktanIndex(records);
  }, [records]);

  // Automatic Real-Time Subscription to Single Unified Database on Initial App Mount
  useEffect(() => {
    testDatabaseConnection().catch(() => {});

    const unsubscribe = subscribeCentralStore({
      onPetaniUpdated: (remoteItems, isCleared) => {
        if (remoteItems.length === 0 && !isCleared) {
          const existingLocal = getStoredMasterRecords() || [];
          if (existingLocal.length > 0) {
            setIsDataLoaded(true);
            return;
          }
        }
        setDatabaseClearedFlag(isCleared);
        saveStoredMasterRecords(remoteItems);
        updateGlobalPoktanIndex(remoteItems);
        setRecords(remoteItems);
        setIsDataLoaded(true);
      },
      onWilayahUpdated: (remoteWilayah) => {
        if (remoteWilayah.length === 0 && !isDatabaseCleared()) {
          const existingWil = getStoredWilayahList();
          if (existingWil.length > 0) return;
        }
        saveStoredWilayahList(remoteWilayah);
        setRegisteredWilayah(remoteWilayah);
      },
      onDesaUpdated: (remoteDesa) => {
        if (remoteDesa.length === 0 && !isDatabaseCleared()) {
          const existingDesa = getStoredDesaList();
          if (existingDesa.length > 0) return;
        }
        saveStoredDesaList(remoteDesa);
        setRegisteredDesa(remoteDesa);
      },
      onKartuTaniUpdated: (remoteKt) => {
        if (remoteKt.length === 0 && !isDatabaseCleared()) {
          const existingKt = getStoredTransaksiKartuTani();
          if (existingKt.length > 0) return;
        }
        saveStoredTransaksiKartuTani(remoteKt, false);
        setKartuTaniRecords(remoteKt);
      },
      onIpubersUpdated: (remoteIp) => {
        if (remoteIp.length === 0 && !isDatabaseCleared()) {
          const existingIp = getStoredTransaksiIpubers();
          if (existingIp.length > 0) return;
        }
        saveStoredTransaksiIpubers(remoteIp, false);
        setIpubersRecords(remoteIp);
      },
      onUsersUpdated: (remoteUsers, deletedUsernames) => {
        saveDeletedUsernames(deletedUsernames);
        const clean = deduplicateUsers(remoteUsers);
        saveStoredUsers(clean);
        setUsers(clean);
        setCurrentUser((prevUser) => {
          if (!prevUser) return null;
          const updatedSelf = clean.find(
            (u) =>
              u.id === prevUser.id ||
              u.username.trim().toLowerCase() === prevUser.username.trim().toLowerCase()
          );
          if (updatedSelf) {
            const selfGlobal = isUserGlobalAdmin(updatedSelf);
            const selfAllowed = getUserAllowedKabupatens(updatedSelf);
            let nextActive =
              prevUser.activeKabupaten ||
              updatedSelf.activeKabupaten ||
              selfAllowed[0] ||
              'Kabupaten Karawang';
            if (!selfGlobal) {
              const validKab = selfAllowed.find((k) => isSameKabupaten(k, nextActive));
              nextActive = validKab || selfAllowed[0] || 'Kabupaten Karawang';
            }
            const mergedUser = {
              ...updatedSelf,
              assignedKabupaten: selfGlobal ? ['ALL'] : selfAllowed,
              activeKabupaten: nextActive,
            };
            setStoredSession(mergedUser);
            return mergedUser;
          }
          return prevUser;
        });
      },
      onSyncStatusChange: (status) => {
        setIsSyncing(status.isSyncing);
        setIsCloudConnected(status.isConnected);
        if (!status.isSyncing) {
          setIsDataLoaded(true);
        }
      },
    });

    return () => {
      unsubscribe();
    };
  }, []);

  // Wilayah options for modals & filters
  const knownKabupatens = useMemo(
    () => getAllKnownKabupatenList(registeredWilayah, records),
    [registeredWilayah, records, registeredDesa, kartuTaniRecords, ipubersRecords]
  );

  // Strict User Kabupaten Access & Data Isolation
  const isGlobalAdmin = isUserGlobalAdmin(currentUser);
  const userAllowedKabs = useMemo(
    () => getUserAllowedKabupatens(currentUser, knownKabupatens),
    [currentUser, knownKabupatens]
  );
  const isSuperAdminOrMulti = isGlobalAdmin || userAllowedKabs.length > 1;

  const userActiveKab = useMemo(() => {
    if (!currentUser) return 'Kabupaten Karawang';
    const rawActive = currentUser.activeKabupaten || '';
    if (isGlobalAdmin) {
      if (rawActive && rawActive !== 'ALL' && knownKabupatens.length > 0) {
        const existsInKnown = knownKabupatens.some((kk) => isSameKabupaten(kk, rawActive));
        if (!existsInKnown) return 'ALL';
      }
      return rawActive || 'ALL';
    }
    if (knownKabupatens.length > 0 && !knownKabupatens.some((kk) => isSameKabupaten(kk, rawActive))) {
      const matchInKnown = userAllowedKabs.find((k) =>
        knownKabupatens.some((kk) => isSameKabupaten(kk, k))
      );
      if (matchInKnown) return matchInKnown;
    }
    const matched = userAllowedKabs.find((k) => isSameKabupaten(k, rawActive));
    return matched || userAllowedKabs[0] || knownKabupatens[0] || 'Kabupaten Karawang';
  }, [currentUser, isGlobalAdmin, userAllowedKabs, knownKabupatens]);

  // Scoped Data by Kabupaten according to user access rights (using normalized Kabupaten comparison)
  const scopedRecords = useMemo(() => {
    if (!currentUser) return [];
    if (isGlobalAdmin && userActiveKab === 'ALL') {
      return records;
    }
    return records.filter((r) => isSameKabupaten(r.kabupaten, userActiveKab));
  }, [records, currentUser, isGlobalAdmin, userActiveKab]);

  const scopedKartuTaniRecords = useMemo(() => {
    if (!currentUser) return [];
    if (isGlobalAdmin && userActiveKab === 'ALL') {
      return kartuTaniRecords;
    }
    return kartuTaniRecords.filter((r) => isSameKabupaten(r.kabupaten, userActiveKab));
  }, [kartuTaniRecords, currentUser, isGlobalAdmin, userActiveKab]);

  const scopedIpubersRecords = useMemo(() => {
    if (!currentUser) return [];
    if (isGlobalAdmin && userActiveKab === 'ALL') {
      return ipubersRecords;
    }
    return ipubersRecords.filter((r) => isSameKabupaten(r.kabupaten, userActiveKab));
  }, [ipubersRecords, currentUser, isGlobalAdmin, userActiveKab]);

  const scopedRegisteredWilayah = useMemo(() => {
    if (!currentUser) return [];
    if (isGlobalAdmin && userActiveKab === 'ALL') {
      return registeredWilayah;
    }
    return registeredWilayah.filter((w) => isSameKabupaten(w.namaKabupaten, userActiveKab));
  }, [registeredWilayah, currentUser, isGlobalAdmin, userActiveKab]);

  const scopedRegisteredDesa = useMemo(() => {
    if (!currentUser) return [];
    if (isGlobalAdmin && userActiveKab === 'ALL') {
      return registeredDesa;
    }
    return registeredDesa.filter((d) => isSameKabupaten(d.namaKabupaten, userActiveKab));
  }, [registeredDesa, currentUser, isGlobalAdmin, userActiveKab]);

  // Aggregated analytics engine based strictly on scopedRecords
  const { farmers, byNikMap, stats } = useMemo(() => {
    return aggregateFarmers(scopedRecords);
  }, [scopedRecords]);

  // Hierarchy of Wilayah (includes registered kecamatan in current scoped kabupaten)
  const hierarchy = useMemo(() => {
    return getWilayahHierarchy(scopedRecords, farmers, scopedRegisteredWilayah);
  }, [scopedRecords, farmers, scopedRegisteredWilayah]);

  // Auto-align activeKabupaten if current filter hides existing cloud / Google Drive data
  useEffect(() => {
    if (!currentUser) return;
    if (
      scopedRecords.length === 0 &&
      scopedRegisteredWilayah.length === 0 &&
      (records.length > 0 || registeredWilayah.length > 0)
    ) {
      if (isGlobalAdmin && userActiveKab !== 'ALL') {
        const updatedUser: UserAccount = { ...currentUser, activeKabupaten: 'ALL' };
        setCurrentUser(updatedUser);
        setStoredSession(updatedUser);
      } else if (!isGlobalAdmin && knownKabupatens.length > 0) {
        const targetKab = knownKabupatens[0];
        if (!isSameKabupaten(currentUser.activeKabupaten, targetKab)) {
          const nextAssigned = Array.from(
            new Set([...(currentUser.assignedKabupaten || []), targetKab])
          );
          const updatedUser: UserAccount = {
            ...currentUser,
            assignedKabupaten: nextAssigned,
            activeKabupaten: targetKab,
          };
          setCurrentUser(updatedUser);
          setStoredSession(updatedUser);
          setSelectedKabupaten(targetKab);
        }
      }
    }
  }, [
    currentUser,
    isGlobalAdmin,
    userActiveKab,
    scopedRecords.length,
    scopedRegisteredWilayah.length,
    records.length,
    registeredWilayah.length,
    knownKabupatens,
  ]);

  // Keep selectedKabupaten and selectedKecamatan in sync if current values don't exist
  useEffect(() => {
    if (hierarchy.length > 0) {
      const kabExists = hierarchy.find((g) => isSameKabupaten(g.namaKabupaten, selectedKabupaten));
      if (!kabExists) {
        setSelectedKabupaten(hierarchy[0].namaKabupaten);
        if (hierarchy[0].kecamatanList.length > 0) {
          setSelectedKecamatan(hierarchy[0].kecamatanList[0].namaKecamatan);
        }
      } else {
        const kecExists = kabExists.kecamatanList.find((k) =>
          isSameKecamatan(k.namaKecamatan, selectedKecamatan)
        );
        if (!kecExists && kabExists.kecamatanList.length > 0) {
          setSelectedKecamatan(kabExists.kecamatanList[0].namaKecamatan);
        }
      }
    } else if (userActiveKab && userActiveKab !== 'ALL') {
      setSelectedKabupaten(userActiveKab);
    }
  }, [hierarchy, selectedKabupaten, selectedKecamatan, userActiveKab]);

  // Switcher handler for multi-kabupaten / super admin (strictly guarded)
  const handleChangeActiveKabupaten = (newKab: string) => {
    if (!currentUser) return;
    let targetKab = newKab;
    if (!isGlobalAdmin) {
      if (targetKab === 'ALL') {
        showToast(
          `Akses Ditolak: Akun @${currentUser.username} hanya memiliki hak akses untuk ${userAllowedKabs.join(', ')}.`
        );
        return;
      }
      const allowedMatch = userAllowedKabs.find((k) => isSameKabupaten(k, targetKab));
      if (!allowedMatch) {
        showToast(
          `Akses Ditolak: Akun @${currentUser.username} tidak memiliki hak akses untuk ${targetKab}.`
        );
        return;
      }
      targetKab = allowedMatch;
    }
    const updatedUser: UserAccount = { ...currentUser, activeKabupaten: targetKab };
    setCurrentUser(updatedUser);
    setStoredSession(updatedUser);
    if (targetKab !== 'ALL') {
      setSelectedKabupaten(targetKab);
    }
    showToast(`Wilayah kerja dialihkan ke: ${targetKab}`);
  };

  // Toast notification helper
  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((cur) => (cur === msg ? null : cur));
    }, 4000);
  };

  // Farmer selection navigation
  const handleSelectFarmer = (farmer: FarmerAggregated) => {
    setSelectedFarmer(farmer);
    if (activeTab === 'wilayah_kecamatan') {
      setKecamatanSubTab('by_name_nik');
    } else {
      setActiveTab('by_name_nik');
    }
  };

  const handleSelectByNik = (ktp: string) => {
    const clean = (ktp || '').replace(/\s+/g, '');
    const found = byNikMap.get(clean);
    if (found) {
      setSelectedFarmer(found);
      if (activeTab === 'wilayah_kecamatan') {
        setKecamatanSubTab('by_name_nik');
      } else {
        setActiveTab('by_name_nik');
      }
    }
  };

  // Wilayah selection navigation
  const handleSelectWilayah = (
    kab: string,
    kec: string,
    subTab: KecamatanSubTab = 'dashboard'
  ) => {
    if (currentUser && !isGlobalAdmin) {
      const allowedMatch = userAllowedKabs.find((k) => isSameKabupaten(k, kab));
      if (!allowedMatch) {
        showToast(
          `Akses Ditolak: Anda hanya memiliki hak akses untuk wilayah ${userAllowedKabs.join(', ')}.`
        );
        return;
      }
      kab = allowedMatch;
    } else if (
      currentUser &&
      isGlobalAdmin &&
      userActiveKab !== 'ALL' &&
      !isSameKabupaten(userActiveKab, kab)
    ) {
      const updatedUser: UserAccount = { ...currentUser, activeKabupaten: 'ALL' };
      setCurrentUser(updatedUser);
      setStoredSession(updatedUser);
    }
    setSelectedKabupaten(kab);
    setSelectedKecamatan(kec);
    setActiveTab('wilayah_kecamatan');
    setKecamatanSubTab(subTab);
  };

  // Add New Kecamatan Handler: updates state and syncs directly to Firebase Firestore
  const handleAddKecamatan = (kab: string, kec: string) => {
    if (currentUser && !isGlobalAdmin) {
      const allowedMatch = userAllowedKabs.find((k) => isSameKabupaten(k, kab));
      kab = allowedMatch || userActiveKab;
    } else if (
      currentUser &&
      isGlobalAdmin &&
      userActiveKab !== 'ALL' &&
      !isSameKabupaten(userActiveKab, kab)
    ) {
      const updatedUser: UserAccount = { ...currentUser, activeKabupaten: 'ALL' };
      setCurrentUser(updatedUser);
      setStoredSession(updatedUser);
    }
    const updatedWilayahList = addRegisteredKecamatan(kab, kec);
    setRegisteredWilayah(updatedWilayahList);
    saveWilayahToDB(updatedWilayahList).catch(() => {});
    syncWilayahToCloud(updatedWilayahList).catch(() => {});
    setSelectedKabupaten(kab);
    setSelectedKecamatan(kec);
    setActiveTab('wilayah_kecamatan');
    setKecamatanSubTab('dashboard');
    showToast(`Kecamatan ${kec} (${kab}) berhasil ditambahkan dan tersimpan otomatis ke Firebase!`);
  };

  const handleSaveWilayahList = (newWilayahList: RegisteredWilayah[]) => {
    saveStoredWilayahList(newWilayahList);
    saveWilayahToDB(newWilayahList).catch(() => {});
    setRegisteredWilayah(newWilayahList);
    syncWilayahToCloud(newWilayahList).catch(() => {});
  };

  // Request to delete a Kecamatan (opens confirmation modal with accurate stats)
  const handleRequestDeleteKecamatan = (kab: string, kec: string) => {
    const matchingRecords = records.filter(
      (r) => isSameKabupaten(r.kabupaten, kab) && isSameKecamatan(r.kecamatan, kec)
    );

    const uniqueNiks = new Set<string>();
    matchingRecords.forEach((r) => {
      if (r.ktp) uniqueNiks.add(r.ktp.trim());
    });

    setDeleteWilayahModal({
      isOpen: true,
      type: 'kecamatan',
      kabupaten: kab,
      kecamatan: kec,
      recordCount: matchingRecords.length,
      petaniCount: uniqueNiks.size,
    });
  };

  // Request to delete a Kabupaten (opens confirmation modal with accurate stats)
  const handleRequestDeleteKabupaten = (kab: string) => {
    const targetKab = hierarchy.find((h) => isSameKabupaten(h.namaKabupaten, kab));

    const matchingRecords = records.filter((r) => isSameKabupaten(r.kabupaten, kab));

    const uniqueNiks = new Set<string>();
    matchingRecords.forEach((r) => {
      if (r.ktp) uniqueNiks.add(r.ktp.trim());
    });

    setDeleteWilayahModal({
      isOpen: true,
      type: 'kabupaten',
      kabupaten: kab,
      recordCount: matchingRecords.length,
      petaniCount: uniqueNiks.size,
      kecamatanCount: targetKab?.kecamatanList.length || 0,
    });
  };

  // Confirm delete of either Kecamatan or entire Kabupaten
  const handleConfirmDeleteWilayah = () => {
    if (!deleteWilayahModal) return;

    const { type, kabupaten, kecamatan } = deleteWilayahModal;

    if (type === 'kecamatan' && kecamatan) {
      const updatedWilayah = removeRegisteredKecamatan(kabupaten, kecamatan);
      const remainingRecords = records.filter(
        (r) => !(isSameKabupaten(r.kabupaten, kabupaten) && isSameKecamatan(r.kecamatan, kecamatan))
      );

      saveStoredWilayahList(updatedWilayah);
      saveStoredMasterRecords(remainingRecords);
      saveMasterRecordsToDB(remainingRecords).catch(() => {});
      setRegisteredWilayah(updatedWilayah);
      setRecords(remainingRecords);
      syncPetaniToCloud(remainingRecords, updatedWilayah, remainingRecords.length === 0).catch(
        () => {}
      );

      if (
        isSameKabupaten(selectedKabupaten, kabupaten) &&
        isSameKecamatan(selectedKecamatan, kecamatan)
      ) {
        const remainingKecInKab = updatedWilayah
          .filter((w) => isSameKabupaten(w.namaKabupaten, kabupaten))
          .map((w) => w.namaKecamatan);

        if (remainingKecInKab.length > 0) {
          setSelectedKecamatan(remainingKecInKab[0]);
        } else if (updatedWilayah.length > 0) {
          setSelectedKabupaten(updatedWilayah[0].namaKabupaten);
          setSelectedKecamatan(updatedWilayah[0].namaKecamatan);
        } else {
          setActiveTab('dashboard');
        }
      }

      showToast(`Kecamatan ${kecamatan} (${kabupaten}) berhasil dihapus dari Firebase Cloud.`);
    } else if (type === 'kabupaten') {
      const updatedWilayah = removeRegisteredKabupaten(kabupaten);
      const remainingRecords = records.filter((r) => !isSameKabupaten(r.kabupaten, kabupaten));

      saveStoredWilayahList(updatedWilayah);
      saveStoredMasterRecords(remainingRecords);
      saveMasterRecordsToDB(remainingRecords).catch(() => {});
      setRegisteredWilayah(updatedWilayah);
      setRecords(remainingRecords);
      syncPetaniToCloud(remainingRecords, updatedWilayah, remainingRecords.length === 0).catch(
        () => {}
      );

      if (isSameKabupaten(selectedKabupaten, kabupaten)) {
        if (updatedWilayah.length > 0) {
          setSelectedKabupaten(updatedWilayah[0].namaKabupaten);
          setSelectedKecamatan(updatedWilayah[0].namaKecamatan);
        } else {
          setActiveTab('dashboard');
        }
      }

      showToast(
        `Kabupaten ${kabupaten} beserta seluruh kecamatannya berhasil dihapus dari Firebase Cloud.`
      );
    }

    setDeleteWilayahModal(null);
  };

  const handleAddNewFarmerInKecamatan = (kab: string, kec: string) => {
    setPrefilledWilayah({ kabupaten: kab, kecamatan: kec });
    setEditingRecord(null);
    setIsFormOpen(true);
  };

  // Master data actions
  const handleSaveRecord = (newOrUpdated: PetaniRecord) => {
    setDatabaseClearedFlag(false);
    const targetKab =
      !isSuperAdminOrMulti && userActiveKab && userActiveKab !== 'ALL'
        ? userActiveKab
        : newOrUpdated.kabupaten ||
          (userActiveKab !== 'ALL' ? userActiveKab : '') ||
          selectedKabupaten ||
          'Kabupaten Karawang';

    const cleanRecord: PetaniRecord = {
      ...newOrUpdated,
      kabupaten: targetKab,
    };

    let updatedWilayah = registeredWilayah;
    if (cleanRecord.kabupaten && cleanRecord.kecamatan) {
      updatedWilayah = addRegisteredKecamatan(cleanRecord.kabupaten, cleanRecord.kecamatan);
      setRegisteredWilayah(updatedWilayah);
    }

    const exists = records.findIndex((r) => r.id === cleanRecord.id);
    const nextRecords =
      exists !== -1
        ? records.map((r, idx) => (idx === exists ? cleanRecord : r))
        : [cleanRecord, ...records];

    saveStoredMasterRecords(nextRecords);
    saveMasterRecordsToDB(nextRecords).catch(() => {});
    setRecords(nextRecords);
    syncPetaniToCloud(nextRecords, updatedWilayah, false).catch(() => {});

    showToast(
      `Data petani ${cleanRecord.namaPetani} (${targetKab}) berhasil disimpan otomatis ke Firebase!`
    );
  };

  const handleDeleteRecord = (id: string) => {
    const target = scopedRecords.find((r) => r.id === id);
    if (!target) return;
    if (
      window.confirm(
        `Apakah Anda yakin ingin menghapus data petani: ${target?.namaPetani || 'ini'}?`
      )
    ) {
      const nextRecords = records.filter((r) => r.id !== id);
      saveStoredMasterRecords(nextRecords);
      saveMasterRecordsToDB(nextRecords).catch(() => {});
      setRecords(nextRecords);
      syncPetaniToCloud(nextRecords, undefined, nextRecords.length === 0).catch(() => {});
      showToast('Baris data berhasil dihapus & diperbarui real-time di Firebase Cloud.');
    }
  };

  const handleResetSample = () => {
    if (
      window.confirm(
        'Muat ulang data percontohan e-RDKK standar? Seluruh data di Firebase Cloud akan diperbarui.'
      )
    ) {
      setDatabaseClearedFlag(false);
      setRecords(INITIAL_SAMPLE_PETANI);
      setSelectedFarmer(null);
      saveStoredMasterRecords(INITIAL_SAMPLE_PETANI);
      saveMasterRecordsToDB(INITIAL_SAMPLE_PETANI).catch(() => {});
      syncPetaniToCloud(INITIAL_SAMPLE_PETANI, undefined, false).catch(() => {});
      showToast('Data percontohan berhasil dimuat ulang & tersimpan otomatis ke Firebase!');
    }
  };

  const handleImportComplete = async (imported: PetaniRecord[], replaceMode: boolean) => {
    setDatabaseClearedFlag(false);
    const processed = imported.map((r) => {
      if (!isSuperAdminOrMulti && userActiveKab && userActiveKab !== 'ALL') {
        return { ...r, kabupaten: userActiveKab };
      }
      return {
        ...r,
        kabupaten: (
          r.kabupaten ||
          (userActiveKab !== 'ALL' ? userActiveKab : '') ||
          selectedKabupaten ||
          'Kabupaten Karawang'
        ).trim(),
      };
    });

    showToast(
      `Memulai penyimpanan & sinkronisasi partisi ${processed.length.toLocaleString('id-ID')} data...`
    );

    // Register all imported kecamatan in a single O(N) pass
    const updatedWilayah = addRegisteredKecamatanBulk(
      processed.map((r) => ({ namaKabupaten: r.kabupaten, namaKecamatan: r.kecamatan || '' }))
    );
    saveWilayahToDB(updatedWilayah).catch(() => {});

    // Auto-align selectedKabupaten / activeKabupaten so imported records are immediately visible
    if (processed.length > 0 && processed[0].kabupaten) {
      const firstKab = processed[0].kabupaten.trim();
      const firstKec = (processed[0].kecamatan || '').trim();
      setSelectedKabupaten(firstKab);
      if (firstKec) setSelectedKecamatan(firstKec);

      if (
        currentUser &&
        isSuperAdminOrMulti &&
        userActiveKab !== 'ALL' &&
        !isSameKabupaten(userActiveKab, firstKab)
      ) {
        const updatedUser: UserAccount = { ...currentUser, activeKabupaten: 'ALL' };
        setCurrentUser(updatedUser);
        setStoredSession(updatedUser);
      }
    }

    let finalRecordsList: PetaniRecord[] = [];
    if (replaceMode) {
      if (!isSuperAdminOrMulti && userActiveKab && userActiveKab !== 'ALL') {
        finalRecordsList = [
          ...records.filter((r) => !isSameKabupaten(r.kabupaten, userActiveKab)),
          ...processed,
        ];
      } else {
        finalRecordsList = processed;
      }
    } else {
      finalRecordsList = [...processed, ...records];
    }

    // Update state immediately
    setRegisteredWilayah(updatedWilayah);
    setRecords(finalRecordsList);
    saveStoredWilayahList(updatedWilayah);
    saveStoredMasterRecords(finalRecordsList);
    saveMasterRecordsToDB(finalRecordsList).catch(() => {});

    // Direct, fast, atomic upload to Central Firestore Store
    try {
      await syncPetaniToCloud(finalRecordsList, updatedWilayah, false);
      showToast(`Otomatisasi Cloud: Sukses mensinkronisasi ${processed.length} data ke Firebase!`);
    } catch (e) {
      console.error('Direct import sync error:', e);
      showToast('Gagal melakukan otomatisasi sinkronisasi ke Firebase.');
    }
  };

  // Database actions
  const handleRestoreRecords = async (restored: PetaniRecord[], replaceMode: boolean) => {
    setDatabaseClearedFlag(false);
    restored.forEach((r) => {
      if (r.kabupaten && r.kecamatan) {
        addRegisteredKecamatan(r.kabupaten, r.kecamatan);
      }
    });
    const updatedWilayah = getStoredWilayahList();

    let finalRecordsList: PetaniRecord[] = [];
    if (replaceMode) {
      finalRecordsList = restored;
      setSelectedFarmer(null);
    } else {
      finalRecordsList = [...restored, ...records];
    }

    setRegisteredWilayah(updatedWilayah);
    setRecords(finalRecordsList);
    saveStoredWilayahList(updatedWilayah);
    saveStoredMasterRecords(finalRecordsList);
    saveMasterRecordsToDB(finalRecordsList).catch(() => {});

    try {
      await syncPetaniToCloud(finalRecordsList, updatedWilayah, false);
      showToast('Otomatisasi Cloud: Sukses memulihkan & mensinkronisasi data ke Firebase!');
    } catch (e) {
      console.error('Restore sync error:', e);
      showToast('Gagal mensinkronisasi data pulihan ke Firebase.');
    }
  };

  // Google Drive / Unified Snapshot Restore Handler (supports both Replace All and Append modes)
  const handleApplyGoogleDriveSnapshot = async (
    snapshotData: any,
    replaceMode: boolean = true
  ) => {
    if (!snapshotData || typeof snapshotData !== 'object') {
      throw new Error('Format berkas JSON dari Google Drive tidak dikenali.');
    }

    setDatabaseClearedFlag(false);

    let parsedRecords: PetaniRecord[] = [];
    let parsedDesa: RegisteredDesa[] = [];
    let parsedKt: TransaksiKartuTani[] = [];
    let parsedIp: TransaksiIpubers[] = [];
    let parsedWilayah: RegisteredWilayah[] = [];
    let parsedUsers: UserAccount[] = [];

    // Compact v4 format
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
      // Standard / legacy full backup format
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

    const nextRecords = replaceMode
      ? parsedRecords
      : [...parsedRecords, ...records];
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
    const nextWilayah = replaceMode
      ? parsedWilayah
      : [...parsedWilayah, ...registeredWilayah];
    const nextUsers = parsedUsers;

    const cleanWilayah = enrichWilayahFromDatasets(
      nextWilayah.length > 0 ? nextWilayah : registeredWilayah,
      nextRecords,
      nextDesa,
      nextKt,
      nextIp
    );

    const pulledKabs = getAllKnownKabupatenList(cleanWilayah, nextRecords);

    const cleanUsers = deduplicateUsers([
      ...nextUsers.map((u) => {
        if (u && u.username?.trim().toLowerCase() === 'verifikator_klt') {
          return {
            ...u,
            wilayahTugas: 'Kabupaten Klaten',
            assignedKabupaten: pulledKabs.length > 0 ? [pulledKabs[0]] : ['Klaten'],
          };
        }
        return u;
      }),
      ...users,
      ...getStoredUsers(),
    ]);

    // Update state & persistence (pass false to transaksi storage to avoid redundant re-packing)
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

    // Ensure the active user & selected wilayah immediately align with the pulled database
    if (pulledKabs.length > 0) {
      const firstKab = pulledKabs[0];
      const firstKec =
        cleanWilayah.find((w) => isSameKabupaten(w.namaKabupaten, firstKab))?.namaKecamatan || '';
      if (!pulledKabs.some((k) => isSameKabupaten(k, selectedKabupaten))) {
        setSelectedKabupaten(firstKab);
        if (firstKec) setSelectedKecamatan(firstKec);
      }
      if (currentUser) {
        const userGlobal = isUserGlobalAdmin(currentUser);
        const curActive = currentUser.activeKabupaten || '';
        if (userGlobal && curActive !== 'ALL' && !pulledKabs.some((k) => isSameKabupaten(k, curActive))) {
          const updatedUser: UserAccount = { ...currentUser, activeKabupaten: 'ALL' };
          setCurrentUser(updatedUser);
          setStoredSession(updatedUser);
        } else if (!userGlobal && !pulledKabs.some((k) => isSameKabupaten(k, curActive))) {
          const nextAssigned = Array.from(
            new Set([...(currentUser.assignedKabupaten || []), ...pulledKabs])
          );
          const updatedUser: UserAccount = {
            ...currentUser,
            assignedKabupaten: nextAssigned,
            activeKabupaten: firstKab,
          };
          setCurrentUser(updatedUser);
          setStoredSession(updatedUser);
        }
      }
    }

    // Fast path: if snapshotData is already Compact v4 and replaceMode is true, save directly without re-packing 300k+ rows
    if (
      replaceMode &&
      snapshotData.v === 4 &&
      snapshotData.petani?.v === 3 &&
      snapshotData.desa?.v === 3 &&
      snapshotData. desa?.rows?.length > 0
    ) {
      await saveRawSingleDatabaseSnapshotToDB(
        {
          ...snapshotData,
          wilayahList: cleanWilayah,
          usersList: cleanUsers,
          deletedUsernames: getDeletedUsernames(),
          isCleared: nextRecords.length === 0,
        },
        {
          records: nextRecords,
          wilayahList: cleanWilayah,
          desaList: nextDesa,
          kartuTaniRecords: nextKt,
          ipubersRecords: nextIp,
          usersList: cleanUsers,
          deletedUsernames: getDeletedUsernames(),
        }
      );
    } else {
      // Save to local single DB & sync to server
      await syncFullStateToCloud({
        records: nextRecords,
        wilayahList: cleanWilayah,
        desaList: nextDesa,
        kartuTaniRecords: nextKt,
        ipubersRecords: nextIp,
        usersList: cleanUsers,
        deletedUsernames: getDeletedUsernames(),
        isCleared: nextRecords.length === 0,
      });
    }
  };

  // Master Desa handlers
  const handleAddDesa = (entry: RegisteredDesa) => {
    const updatedDesa = addRegisteredDesa(entry);
    let updatedWilayah = registeredWilayah;
    if (entry.namaKabupaten && entry.namaKecamatan) {
      updatedWilayah = addRegisteredKecamatan(entry.namaKabupaten, entry.namaKecamatan);
      setRegisteredWilayah(updatedWilayah);
      saveWilayahToDB(updatedWilayah).catch(() => {});
    }
    setRegisteredDesa(updatedDesa);
    saveDesaToDB(updatedDesa).catch(() => {});
    syncDesaToCloud(updatedDesa, updatedWilayah).catch(() => {});
    showToast(`Desa ${entry.namaDesa} (${entry.kodeDesa}) berhasil disimpan otomatis ke Firebase!`);
  };

  const handleRemoveDesa = (kodeDesa: string, kabupaten?: string) => {
    const updatedDesa = removeRegisteredDesa(kodeDesa, kabupaten);
    setRegisteredDesa(updatedDesa);
    saveDesaToDB(updatedDesa).catch(() => {});
    syncDesaToCloud(updatedDesa).catch(() => {});
    showToast(`Kode Desa ${kodeDesa} berhasil dihapus & disinkronkan ke Firebase.`);
  };

  const handleSaveDesaList = (list: RegisteredDesa[], updatedWilayah?: RegisteredWilayah[]) => {
    saveStoredDesaList(list);
    saveDesaToDB(list).catch(() => {});
    setRegisteredDesa(list);
    if (updatedWilayah) {
      saveStoredWilayahList(updatedWilayah);
      saveWilayahToDB(updatedWilayah).catch(() => {});
      setRegisteredWilayah(updatedWilayah);
    }
    syncDesaToCloud(list, updatedWilayah).catch(() => {});
  };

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
        clearMasterRecordsFromDB();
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
    saveMasterRecordsToDB(nextRecords).catch(() => {});

    setKartuTaniRecords(nextKt);
    saveStoredTransaksiKartuTani(nextKt);

    setIpubersRecords(nextIp);
    saveStoredTransaksiIpubers(nextIp);

    setRegisteredWilayah(nextWilayah);
    saveStoredWilayahList(nextWilayah);
    saveWilayahToDB(nextWilayah).catch(() => {});

    setRegisteredDesa(nextDesa);
    saveStoredDesaList(nextDesa);
    saveDesaToDB(nextDesa).catch(() => {});

    syncFullStateToCloud({
      records: nextRecords,
      wilayahList: nextWilayah,
      desaList: nextDesa,
      kartuTaniRecords: nextKt,
      ipubersRecords: nextIp,
      usersList: deduplicateUsers(users),
      deletedUsernames: getDeletedUsernames(),
      isCleared: nextRecords.length === 0,
    }).catch(() => {});

    if (userActiveKab && userActiveKab !== 'ALL') {
      showToast(
        `Database ${userActiveKab} berhasil dikosongkan & disinkronkan ke Cloud. Hak Akses tetap dipertahankan.`
      );
    } else {
      showToast(
        'Seluruh data master, transaksi, wilayah, dan desa berhasil dikosongkan & disinkronkan ke Cloud.'
      );
    }
  };

  // User Management actions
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
    saveUsersToDB(clean).catch(() => {});
    setUsers(clean);
    syncUsersToCloud(clean, getDeletedUsernames()).catch(() => {});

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

    const foundInPrev = users.find((u) => u.id === userId);
    if (foundInPrev?.username) {
      recordDeletedUsername(foundInPrev.username);
    }

    const cleanTargetUser = targetUsername
      ? targetUsername.trim().toLowerCase()
      : foundInPrev?.username
      ? foundInPrev.username.trim().toLowerCase()
      : '';

    const updated = users.filter(
      (u) =>
        u.id !== userId &&
        (!cleanTargetUser || u.username.trim().toLowerCase() !== cleanTargetUser)
    );
    const clean = deduplicateUsers(updated);
    saveStoredUsers(clean);
    setUsers(clean);
    syncUsersToCloud(clean, getDeletedUsernames()).catch(() => {});
  };

  const handleResetDefaultUsers = () => {
    const deletedUsernames = getDeletedUsernames();
    const activeExisting = users.filter(
      (u) => !deletedUsernames.includes(u.username.trim().toLowerCase())
    );
    const existingUsernames = new Set(activeExisting.map((u) => u.username.trim().toLowerCase()));
    const availableDefaults = DEFAULT_USERS.filter(
      (def) =>
        !deletedUsernames.includes(def.username.trim().toLowerCase()) &&
        !existingUsernames.has(def.username.trim().toLowerCase())
    );

    const merged = deduplicateUsers([...activeExisting, ...availableDefaults]);
    saveStoredUsers(merged);
    setUsers(merged);
    syncUsersToCloud(merged, deletedUsernames).catch(() => {});
    showToast('Hak akses & pengguna berhasil disinkronkan ke Firebase Cloud.');
  };

  const handleBatchSaveUsers = (newUsers: UserAccount[]) => {
    const clean = deduplicateUsers(newUsers);
    setUsers(clean);
    saveStoredUsers(clean);
    syncUsersToCloud(clean, getDeletedUsernames()).catch(() => {});
    if (currentUser) {
      const match = clean.find((u) => u.id === currentUser.id);
      if (match) {
        setCurrentUser(match);
        setStoredSession(match);
      }
    }
  };

  const kabupatenOptions = useMemo(() => {
    if (!isGlobalAdmin) {
      return userAllowedKabs.length > 0 ? userAllowedKabs : [userActiveKab];
    }
    if (userActiveKab && userActiveKab !== 'ALL') {
      return [userActiveKab];
    }
    return hierarchy.length > 0 ? hierarchy.map((h) => h.namaKabupaten) : knownKabupatens;
  }, [hierarchy, isGlobalAdmin, userAllowedKabs, userActiveKab, knownKabupatens]);

  const kecamatanOptions = useMemo(() => {
    const selected = hierarchy.find((h) => isSameKabupaten(h.namaKabupaten, selectedKabupaten));
    return selected
      ? selected.kecamatanList.map((k) => k.namaKecamatan)
      : hierarchy.flatMap((h) => h.kecamatanList.map((k) => k.namaKecamatan));
  }, [hierarchy, selectedKabupaten]);

  // Handlers for Transaksi Kartu Tani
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
    syncKartuTaniToCloud(next, updatedWilayah).catch(() => {});
    showToast('Transaksi Kartu Tani berhasil disimpan otomatis ke Firebase Cloud!');
  };

  const handleDeleteKartuTani = (id: string) => {
    const next = kartuTaniRecords.filter((r) => r.id !== id);
    saveStoredTransaksiKartuTani(next);
    setKartuTaniRecords(next);
    syncKartuTaniToCloud(next).catch(() => {});
    showToast('Transaksi Kartu Tani berhasil dihapus dari Firebase Cloud.');
  };

  const handleBulkDeleteKartuTani = (ids: string[]) => {
    const idSet = new Set(ids);
    const next = kartuTaniRecords.filter((r) => !idSet.has(r.id));
    saveStoredTransaksiKartuTani(next);
    setKartuTaniRecords(next);
    syncKartuTaniToCloud(next).catch(() => {});
    showToast(`${ids.length} data Transaksi Kartu Tani berhasil dihapus dari Firebase Cloud!`);
  };

  const handleImportKartuTani = async (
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
      // Restricted user replace_all only replaces their assigned Kabupaten
      next = [
        ...processed,
        ...kartuTaniRecords.filter((r) => !isSameKabupaten(r.kabupaten, userActiveKab)),
      ];
    } else {
      next = mergeTransaksiKartuTani(kartuTaniRecords, processed, mode);
    }

    saveStoredWilayahList(updatedWilayah);
    saveWilayahToDB(updatedWilayah).catch(() => {});
    saveStoredTransaksiKartuTani(next);
    setRegisteredWilayah(updatedWilayah);
    setKartuTaniRecords(next);

    try {
      await syncKartuTaniToCloud(next, updatedWilayah);
      showToast(
        `Sukses: ${processed.length.toLocaleString('id-ID')} Transaksi Kartu Tani tersimpan ke Database & Cloud!`
      );
    } catch {
      showToast(
        `${processed.length.toLocaleString('id-ID')} Transaksi Kartu Tani tersimpan di Database Lokal.`
      );
    }
  };

  // Handlers for Transaksi i-Pubers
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
    syncIpubersToCloud(next, updatedWilayah).catch(() => {});
    showToast('Transaksi i-Pubers berhasil disimpan otomatis ke Firebase Cloud!');
  };

  const handleDeleteIpubers = (id: string) => {
    const next = ipubersRecords.filter((r) => r.id !== id);
    saveStoredTransaksiIpubers(next);
    setIpubersRecords(next);
    syncIpubersToCloud(next).catch(() => {});
    showToast('Transaksi i-Pubers berhasil dihapus dari Firebase Cloud.');
  };

  const handleBulkDeleteIpubers = (ids: string[]) => {
    const idSet = new Set(ids);
    const next = ipubersRecords.filter((r) => !idSet.has(r.id));
    saveStoredTransaksiIpubers(next);
    setIpubersRecords(next);
    syncIpubersToCloud(next).catch(() => {});
    showToast(`${ids.length} data Transaksi i-Pubers berhasil dihapus dari Firebase Cloud!`);
  };

  const handleImportIpubers = async (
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
    saveWilayahToDB(updatedWilayah).catch(() => {});
    saveStoredTransaksiIpubers(next);
    setRegisteredWilayah(updatedWilayah);
    setIpubersRecords(next);

    try {
      await syncIpubersToCloud(next, updatedWilayah);
      showToast(
        `Sukses: ${processed.length.toLocaleString('id-ID')} Transaksi i-Pubers tersimpan ke Database & Cloud!`
      );
    } catch {
      showToast(
        `${processed.length.toLocaleString('id-ID')} Transaksi i-Pubers tersimpan di Database Lokal.`
      );
    }
  };

  // Manual Google Drive Push / Pull handlers
  const handlePushGoogleDrive = async () => {
    try {
      showToast('Mengunggah snapshot database secara direct ke Google Drive Pusat...');
      const fullSnapshot = {
        records,
        wilayahList: registeredWilayah,
        desaList: registeredDesa,
        kartuTaniRecords,
        ipubersRecords,
        usersList: users,
        deletedUsernames: getDeletedUsernames(),
        isCleared: isDatabaseCleared() && records.length === 0,
      };

      await saveSingleDatabaseToDB(fullSnapshot);

      const uploaded = await pushCurrentDatabaseToGoogleDrive(DEFAULT_DRIVE_DB_FILENAME);
      showToast(
        `Berhasil Push Direct "${uploaded.name}" ke Google Drive (${records.length.toLocaleString('id-ID')} Petani, ${registeredWilayah.length} Wilayah, ${kartuTaniRecords.length.toLocaleString('id-ID')} Kartu Tani, ${ipubersRecords.length.toLocaleString('id-ID')} i-Pubers)!`
      );
    } catch (err: any) {
      showToast(err?.message || 'Gagal melakukan Push ke Google Drive.');
    }
  };

  const handlePullGoogleDrive = async () => {
    try {
      showToast('Mengunduh snapshot database terbaru dari Google Drive...');
      const result = await pullLatestDatabaseFromGoogleDrive();
      if (!result || !result.snapshot) {
        throw new Error('Berkas snapshot dari Google Drive tidak ditemukan.');
      }
      await handleApplyGoogleDriveSnapshot(result.snapshot);
      showToast(`Database berhasil di-Pull dari Google Drive Pusat ("${result.file.name}")!`);
    } catch (err: any) {
      showToast(err?.message || 'Gagal melakukan Pull dari Google Drive.');
    }
  };

  // Authentication handlers
  const handleLoginSuccess = (user: UserAccount) => {
    setStoredSession(user);
    setSessionGoogleFlowDone(false);
    setCurrentUser(user);
    if (user.activeKabupaten && user.activeKabupaten !== 'ALL') {
      setSelectedKabupaten(user.activeKabupaten);
    }
    setIsPostLoginGoogleFlowOpen(true);
    showToast(`Selamat datang, ${user.namaLengkap}! Silakan kaitkan akun Google untuk mengakses database.`);
  };

  const handleLogout = () => {
    setStoredSession(null);
    setSessionGoogleFlowDone(false);
    setCurrentUser(null);
    setIsPostLoginGoogleFlowOpen(false);
    setIsLogoutModalOpen(false);
    setIsMobileSidebarOpen(false);
    showToast('Anda telah berhasil keluar dari akun SI-PUPUK.');
  };

  const handleRequestLogout = () => {
    setIsMobileSidebarOpen(false);
    setIsLogoutModalOpen(true);
  };

  // If not authenticated, render Login Page (while real-time Firestore -> LocalStorage sync runs in background!)
  if (!currentUser) {
    const totalUnifiedRows =
      records.length +
      kartuTaniRecords.length +
      ipubersRecords.length +
      registeredDesa.length;
    return (
      <LoginPage
        onLoginSuccess={handleLoginSuccess}
        availableKabupatens={knownKabupatens}
        users={users}
        isSyncing={isSyncing}
        isCloudConnected={isCloudConnected}
        totalCloudRecords={totalUnifiedRows}
      />
    );
  }

  if (isPostLoginGoogleFlowOpen) {
    return (
      <PostLoginGoogleDriveFlow
        currentUser={currentUser}
        onApplyDatabaseSnapshot={handleApplyGoogleDriveSnapshot}
        onComplete={() => {
          setSessionGoogleFlowDone(true);
          setIsPostLoginGoogleFlowOpen(false);
        }}
        showToast={showToast}
      />
    );
  }

  const anomalyCount =
    stats.multiPoktanCount +
    stats.multiKiosCount +
    stats.duplicateRecordCount +
    stats.exceedingLandCount;

  return (
    <div className="min-h-screen bg-slate-50 flex selection:bg-emerald-500 selection:text-white">
      {/* Toast Notification */}
      {toastMsg && (
        <div className="fixed bottom-5 right-5 z-50 bg-slate-900 text-white text-xs sm:text-sm font-semibold px-4 py-3 rounded-xl shadow-xl border border-slate-700 flex items-center gap-2 animate-bounce">
          <span>✓</span>
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Responsive Left Sidebar */}
      <Sidebar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        kecamatanSubTab={kecamatanSubTab}
        setKecamatanSubTab={setKecamatanSubTab}
        currentUser={currentUser}
        onLogout={handleLogout}
        anomalyCount={anomalyCount}
        totalPetani={stats.totalPetani}
        totalRecords={stats.totalRecords}
        records={scopedRecords}
        farmers={farmers}
        selectedKabupaten={selectedKabupaten}
        selectedKecamatan={selectedKecamatan}
        onSelectKecamatan={handleSelectWilayah}
        onOpenAddKecamatan={() => setIsAddKecamatanOpen(true)}
        onRequestDeleteKabupaten={handleRequestDeleteKabupaten}
        onRequestDeleteKecamatan={handleRequestDeleteKecamatan}
        isOpenMobile={isMobileSidebarOpen}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
        onOpenImport={() => setIsImportOpen(true)}
        onExportMaster={() => exportMasterDataToExcel(scopedRecords)}
        registeredWilayah={scopedRegisteredWilayah}
        transaksiSubTab={transaksiSubTab}
        setTransaksiSubTab={setTransaksiSubTab}
        totalKartuTani={scopedKartuTaniRecords.length}
        totalIpubers={scopedIpubersRecords.length}
      />

      {/* Main Content Layout with Left Offset on Desktop */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-72">
        {/* Sticky Header Bar */}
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
          availableKabupatens={isGlobalAdmin ? knownKabupatens : userAllowedKabs}
          isSyncing={isSyncing}
          isCloudConnected={isCloudConnected}
          onOpenGoogleDriveModal={() => setIsGoogleDriveModalOpen(true)}
          onPushGoogleDrive={handlePushGoogleDrive}
          onPullGoogleDrive={handlePullGoogleDrive}
          showToast={showToast}
        />

        {/* Main Content Area */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 space-y-6 relative">
          {/* Universal Module & Data Sync Loading Indicator */}
          {(isModuleLoading || isSyncing || !isDataLoaded) && (
            <div className="bg-white/95 backdrop-blur-xs rounded-2xl p-3 px-4 border border-emerald-200 shadow-sm flex items-center justify-between gap-3 animate-fade-in">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-7 h-7 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                  <RefreshCw className="w-4 h-4 animate-spin text-emerald-700" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-slate-900 truncate">
                    {!isDataLoaded
                      ? 'Sedang Memuat Database Utama SI-PUPUK...'
                      : isSyncing
                      ? 'Sedang Menyinkronkan & Memuat Data dari Cloud / Google Drive...'
                      : moduleLoadingText}
                  </div>
                  <div className="text-[10px] text-emerald-700 font-semibold truncate">
                    Memproses tampilan data, alokasi pupuk, dan transaksi petani...
                  </div>
                </div>
              </div>
              <div className="w-28 sm:w-40 h-2 bg-emerald-100 rounded-full overflow-hidden shrink-0">
                <div className="h-full bg-gradient-to-r from-emerald-500 via-teal-500 to-blue-600 rounded-full animate-progress-indeterminate" />
              </div>
            </div>
          )}

          {/* ============================================================ */}
          {/* HIERARCHICAL VIEW: KECAMATAN DATA VIEW                      */}
          {/* ============================================================ */}
          {activeTab === 'wilayah_kecamatan' && (
            <KecamatanDataView
              records={scopedRecords}
              farmers={farmers}
              selectedKabupaten={selectedKabupaten}
              selectedKecamatan={selectedKecamatan}
              activeSubTab={kecamatanSubTab}
              onSubTabChange={setKecamatanSubTab}
              selectedFarmer={selectedFarmer}
              onSelectWilayah={handleSelectWilayah}
              onSelectFarmer={handleSelectFarmer}
              onOpenAddKecamatan={() => setIsAddKecamatanOpen(true)}
              onRequestDeleteKabupaten={handleRequestDeleteKabupaten}
              onRequestDeleteKecamatan={handleRequestDeleteKecamatan}
              onEditFarmer={(rec) => {
                setEditingRecord(rec);
                setPrefilledWilayah({
                  kabupaten: rec.kabupaten || selectedKabupaten,
                  kecamatan: rec.kecamatan || selectedKecamatan,
                });
                setIsFormOpen(true);
              }}
              onDeleteFarmer={handleDeleteRecord}
              onOpenImport={(kab, kec) => {
                if (kab) setSelectedKabupaten(kab);
                if (kec) setSelectedKecamatan(kec);
                setIsImportOpen(true);
              }}
              registeredWilayah={scopedRegisteredWilayah}
              kartuTaniRecords={scopedKartuTaniRecords}
              ipubersRecords={scopedIpubersRecords}
            />
          )}

          {/* Konsolidasi Seluruh Wilayah (Agregat Total) */}
          {activeTab === 'dashboard' && (
            <DashboardOverview
              records={scopedRecords}
              farmers={farmers}
              stats={stats}
              onNavigateTab={setActiveTab}
              onSelectFarmer={handleSelectFarmer}
              kartuTaniRecords={scopedKartuTaniRecords}
              ipubersRecords={scopedIpubersRecords}
              kabupaten={userActiveKab !== 'ALL' ? userActiveKab : ''}
              isKecamatanView={false}
            />
          )}

          {/* Global Audit Integritas */}
          {activeTab === 'audit' && (
            <AuditDashboard
              farmers={farmers}
              records={scopedRecords}
              onSelectFarmer={handleSelectFarmer}
            />
          )}

          {/* Global By Name By NIK */}
          {activeTab === 'by_name_nik' && (
            <ByNameByNik
              farmers={farmers}
              selectedFarmer={selectedFarmer}
              onSelectFarmer={setSelectedFarmer}
              kartuTaniRecords={kartuTaniRecords}
              ipubersRecords={ipubersRecords}
            />
          )}

          {/* Global Rekapitulasi */}
          {activeTab === 'rekapitulasi' && (
            <RekapitulasiView
              farmers={farmers}
              records={scopedRecords}
              onSelectFarmer={handleSelectFarmer}
            />
          )}

          {/* Global Master Data e-RDKK Table */}
          {activeTab === 'master_data' && (
            <MasterDataTable
              records={scopedRecords}
              onOpenImport={() => setIsImportOpen(true)}
              onEdit={(rec) => {
                setEditingRecord(rec);
                setPrefilledWilayah({
                  kabupaten: rec.kabupaten || selectedKabupaten,
                  kecamatan: rec.kecamatan || selectedKecamatan,
                });
                setIsFormOpen(true);
              }}
              onDelete={handleDeleteRecord}
              onSelectByNik={handleSelectByNik}
            />
          )}

          {/* Hak Akses & Pengguna */}
          {activeTab === 'users_management' &&
            (isGlobalAdmin || currentUser.permissions?.canManageUsers) && (
              <UsersManagementView
                users={users}
                currentUser={currentUser}
                availableKabupatens={knownKabupatens}
                onSaveUser={handleSaveUser}
                onDeleteUser={handleDeleteUser}
                onResetDefaultUsers={handleResetDefaultUsers}
                showToast={showToast}
              />
            )}

          {/* Master Wilayah & Sinkronisasi Hak Akses */}
          {activeTab === 'master_wilayah' && (
            <MasterWilayahView
              users={users}
              currentUser={currentUser}
              registeredWilayah={isGlobalAdmin ? registeredWilayah : scopedRegisteredWilayah}
              registeredDesa={isGlobalAdmin ? registeredDesa : scopedRegisteredDesa}
              onAddDesa={handleAddDesa}
              onRemoveDesa={handleRemoveDesa}
              onSaveDesaList={handleSaveDesaList}
              onSaveWilayahList={handleSaveWilayahList}
              allRecords={isGlobalAdmin ? records : scopedRecords}
              scopedRecords={scopedRecords}
              allKartuTani={isGlobalAdmin ? kartuTaniRecords : scopedKartuTaniRecords}
              allIpubers={isGlobalAdmin ? ipubersRecords : scopedIpubersRecords}
              onSaveUser={handleSaveUser}
              onBatchSaveUsers={handleBatchSaveUsers}
              onSelectWilayah={handleSelectWilayah}
              onChangeActiveKabupaten={handleChangeActiveKabupaten}
              onAddKabupatenKecamatan={handleAddKecamatan}
              onRequestDeleteKabupaten={handleRequestDeleteKabupaten}
              onRequestDeleteKecamatan={handleRequestDeleteKecamatan}
              onNavigateTab={setActiveTab}
              showToast={showToast}
            />
          )}

          {/* Menu Transaksi Petani (Kartu Tani & i-Pubers) */}
          {activeTab === 'transaksi_petani' && (
            <TransaksiPetaniView
              activeSubTab={transaksiSubTab}
              onSubTabChange={setTransaksiSubTab}
              kartuTaniRecords={scopedKartuTaniRecords}
              ipubersRecords={scopedIpubersRecords}
              onSaveKartuTani={handleSaveKartuTani}
              onDeleteKartuTani={handleDeleteKartuTani}
              onDeleteBulkKartuTani={handleBulkDeleteKartuTani}
              onImportKartuTani={handleImportKartuTani}
              onSaveIpubers={handleSaveIpubers}
              onDeleteIpubers={handleDeleteIpubers}
              onDeleteBulkIpubers={handleBulkDeleteIpubers}
              onImportIpubers={handleImportIpubers}
              showToast={showToast}
              kabupatenList={kabupatenOptions}
              kecamatanList={kecamatanOptions}
              masterRecords={scopedRecords}
            />
          )}

          {/* Manajemen Database */}
          {activeTab === 'database_management' &&
            (isGlobalAdmin || currentUser.permissions?.canManageDatabase) && (
              <DatabaseManagementView
                records={isGlobalAdmin ? records : scopedRecords}
                users={users}
                currentUser={currentUser}
                registeredWilayah={isGlobalAdmin ? registeredWilayah : scopedRegisteredWilayah}
                registeredDesaCount={
                  isGlobalAdmin ? registeredDesa.length : scopedRegisteredDesa.length
                }
                kartuTaniCount={
                  isGlobalAdmin ? kartuTaniRecords.length : scopedKartuTaniRecords.length
                }
                ipubersCount={isGlobalAdmin ? ipubersRecords.length : scopedIpubersRecords.length}
                kartuTaniRecords={isGlobalAdmin ? kartuTaniRecords : scopedKartuTaniRecords}
                ipubersRecords={isGlobalAdmin ? ipubersRecords : scopedIpubersRecords}
                onRestoreRecords={handleRestoreRecords}
                onRestoreSnapshot={handleApplyGoogleDriveSnapshot}
                onClearDatabase={handleClearDatabase}
                onResetSampleData={handleResetSample}
                showToast={showToast}
                isSyncing={isSyncing}
                isCloudConnected={isCloudConnected}
                onOpenGoogleDriveModal={() => setIsGoogleDriveModalOpen(true)}
                onPushGoogleDrive={handlePushGoogleDrive}
                onPullGoogleDrive={handlePullGoogleDrive}
              />
            )}
        </main>

        {/* Footer */}
        <footer className="bg-white border-t border-slate-200 py-5 px-6 text-xs text-slate-500">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="font-bold text-slate-800">SI-PUPUK</span>
              <span>&bull;</span>
              <span>Sistem Manajemen e-RDKK & Validasi Pupuk Bersubsidi</span>
            </div>
            <div>
              Monitoring Pupuk (Admin PUD) &bull; Pengguna Aktif: @{currentUser.username} &bull; Database Utama: Firebase Cloud Realtime Aktif
            </div>
          </div>
        </footer>
      </div>

      {/* Modal Add Kecamatan */}
      <ModalAddKecamatan
        isOpen={isAddKecamatanOpen}
        onClose={() => setIsAddKecamatanOpen(false)}
        existingKabupaten={kabupatenOptions}
        defaultKabupaten={userActiveKab && userActiveKab !== 'ALL' ? userActiveKab : selectedKabupaten}
        isLockedKabupaten={Boolean(!isGlobalAdmin || (userActiveKab && userActiveKab !== 'ALL'))}
        onAddKecamatan={handleAddKecamatan}
      />

      {/* Add / Edit Farmer Record Modal */}
      <ModalFarmerForm
        isOpen={isFormOpen}
        initialData={editingRecord}
        prefilledKabupaten={
          !isGlobalAdmin
            ? userActiveKab
            : userActiveKab && userActiveKab !== 'ALL'
            ? userActiveKab
            : prefilledWilayah?.kabupaten || selectedKabupaten
        }
        prefilledKecamatan={prefilledWilayah?.kecamatan || selectedKecamatan}
        isLockedKabupaten={Boolean(!isGlobalAdmin || (userActiveKab && userActiveKab !== 'ALL'))}
        onClose={() => {
          setIsFormOpen(false);
          setEditingRecord(null);
          setPrefilledWilayah(null);
        }}
        onSave={handleSaveRecord}
      />

      {/* Excel / CSV Import Modal */}
      <ModalImport
        isOpen={isImportOpen}
        onClose={() => setIsImportOpen(false)}
        onImportComplete={handleImportComplete}
        registeredWilayah={
          !isGlobalAdmin
            ? scopedRegisteredWilayah
            : scopedRegisteredWilayah.length > 0
            ? scopedRegisteredWilayah
            : registeredWilayah
        }
        registeredDesa={isGlobalAdmin ? registeredDesa : scopedRegisteredDesa}
        defaultKabupaten={!isGlobalAdmin ? userActiveKab : selectedKabupaten}
        defaultKecamatan={selectedKecamatan}
        isLockedKabupaten={!isGlobalAdmin && userAllowedKabs.length <= 1}
      />

      {/* Google Drive Central Storage Modal */}
      <GoogleDriveStorageModal
        isOpen={isGoogleDriveModalOpen}
        onClose={() => setIsGoogleDriveModalOpen(false)}
        showToast={showToast}
        onApplyDatabaseSnapshot={handleApplyGoogleDriveSnapshot}
        records={records}
        kartuTaniRecords={kartuTaniRecords}
        ipubersRecords={ipubersRecords}
      />

      {/* Delete Kabupaten / Kecamatan Confirmation Modal */}
      {deleteWilayahModal && (
        <ModalDeleteWilayah
          isOpen={deleteWilayahModal.isOpen}
          onClose={() => setDeleteWilayahModal(null)}
          type={deleteWilayahModal.type}
          namaKabupaten={deleteWilayahModal.kabupaten}
          namaKecamatan={deleteWilayahModal.kecamatan}
          recordCount={deleteWilayahModal.recordCount}
          petaniCount={deleteWilayahModal.petaniCount}
          kecamatanCount={deleteWilayahModal.kecamatanCount}
          onConfirm={handleConfirmDeleteWilayah}
        />
      )}

      {/* Logout Confirmation Modal */}
      {isLogoutModalOpen && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs animate-fade-in pointer-events-auto">
          <div className="bg-white rounded-3xl p-6 max-w-sm w-full border border-slate-200 shadow-2xl space-y-4">
            <div className="flex items-center gap-3 text-rose-600">
              <div className="w-12 h-12 rounded-2xl bg-rose-100 flex items-center justify-center shrink-0">
                <LogOut className="w-6 h-6 text-rose-600" />
              </div>
              <div>
                <h4 className="text-base font-black text-slate-900">Keluar dari Aplikasi?</h4>
                <p className="text-xs text-slate-500 font-semibold truncate max-w-[200px]">
                  @{currentUser?.username} ({currentUser?.namaLengkap})
                </p>
              </div>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Apakah Anda yakin ingin mengakhiri sesi kerja saat ini? Sesi Anda akan ditutup dan Anda akan diarahkan kembali ke halaman login.
            </p>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsLogoutModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 transition cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white transition shadow-xs flex items-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Ya, Keluar Sekarang</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
