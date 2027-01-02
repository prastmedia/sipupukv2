import React, { useState, useMemo, useEffect, useRef } from 'react';
import { ActiveTab, PetaniRecord, FarmerAggregated, UserAccount } from './types/fertilizer';
import { INITIAL_SAMPLE_PETANI } from './data/sampleData';
import { aggregateFarmers } from './utils/analytics';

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
  isUserGlobalKecamatan,
  getUserAllowedKecamatans,
  isKecamatanAllowed,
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
  saveSingleDatabaseToDB,
  purgeLegacyLocalCaches,
  getPendingMariaDbPushCount,
  getLocalDatabaseChecksum,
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
import { applyCoverageTransaction, applyCoverageTransactionsInBatches, buildInitialKiosCoverage, mergeInitialKiosCoverage } from './utils/kiosCoverage';
import type { KiosCoverageState } from './utils/kiosCoverage';
import {
  getStoredTransaksiKartuTani,
  saveStoredTransaksiKartuTani,
  getStoredTransaksiIpubers,
  saveStoredTransaksiIpubers,
  mergeTransaksiKartuTaniInBatches,
  mergeTransaksiIpubersInBatches,
} from './utils/transaksiStorage';
import {
  fetchMariaDbMetadata,
  pullDatabaseFromMariaDb,
  pushDatabaseToMariaDb,
  MariaDbCompressionStats,
  MariaDbOnlineMetadata,
  stagePetaniLocally,
  stageWilayahLocally,
  stageDesaLocally,
  stageKartuTaniLocally,
  stageIpubersLocally,
  stageUsersLocally,
  stageFullStateLocally,
} from './utils/mariaDbService';

// Components
import { LoginPage } from './components/LoginPage';
import { FirstLoginPasswordChange } from './components/FirstLoginPasswordChange';
import { Sidebar } from './components/Sidebar';
import { HeaderBar } from './components/HeaderBar';
const DashboardOverview = React.lazy(() => import('./components/DashboardOverview').then((m) => ({ default: m.DashboardOverview })));
const SKDinasKecamatanView = React.lazy(() => import('./components/SKDinasKecamatanView').then((m) => ({ default: m.SKDinasKecamatanView })));
const AuditDashboard = React.lazy(() => import('./components/AuditDashboard').then((m) => ({ default: m.AuditDashboard })));
import { ModuleErrorBoundary } from './components/ModuleErrorBoundary';
const MasterDataTable = React.lazy(() => import('./components/MasterDataTable').then((m) => ({ default: m.MasterDataTable })));
import type { KecamatanSubTab } from './components/KecamatanDataView';
const KecamatanDataView = React.lazy(() => import('./components/KecamatanDataView').then((m) => ({ default: m.KecamatanDataView })));
const TransaksiPetaniView = React.lazy(() => import('./components/TransaksiPetaniView').then((m) => ({ default: m.TransaksiPetaniView })));
const KiosCoverageView = React.lazy(() => import('./components/KiosCoverageView').then((m) => ({ default: m.KiosCoverageView })));
const UsersManagementView = React.lazy(() => import('./components/UsersManagementView').then((m) => ({ default: m.UsersManagementView })));
const DatabaseManagementView = React.lazy(() => import('./components/DatabaseManagementView').then((m) => ({ default: m.DatabaseManagementView })));
const MasterWilayahView = React.lazy(() => import('./components/MasterWilayahView').then((m) => ({ default: m.MasterWilayahView })));
import { ModalFarmerForm } from './components/ModalFarmerForm';
const ModalImport = React.lazy(() => import('./components/ModalImport').then((m) => ({ default: m.ModalImport })));
import { ModalAddKecamatan } from './components/ModalAddKecamatan';
import { ModalDeleteWilayah } from './components/ModalDeleteWilayah';
import { ModalMariaDbSync } from './components/ModalMariaDbSync';
import { FarmerHarvestLoader } from './components/FarmerHarvestLoader';
import { getStoredAlokasiSKDinasList } from './utils/skDinasStorage';
import { LogOut, Download, RefreshCw, X, Sparkles } from 'lucide-react';

const ByNameByNik = React.lazy(() => import('./components/ByNameByNik').then((module) => ({ default: module.ByNameByNik })));
const RekapitulasiView = React.lazy(() => import('./components/RekapitulasiView').then((module) => ({ default: module.RekapitulasiView })));
const MonitoringTransaksiPetaniView = React.lazy(() => import('./components/MonitoringTransaksiPetaniView').then((module) => ({ default: module.MonitoringTransaksiPetaniView })));
const RekapAlokasiRealisasiDistributorView = React.lazy(() => import('./components/RekapAlokasiRealisasiDistributorView').then((module) => ({ default: module.RekapAlokasiRealisasiDistributorView })));

export default function App() {
  // Authentication State - restored from the server-side HttpOnly session cookie.
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [isAuthChecking, setIsAuthChecking] = useState(true);
  const [users, setUsers] = useState<UserAccount[]>(() => deduplicateUsers(getStoredUsers()));
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);

  // Restore the authenticated user from the server session cookie on page refresh.
  // The database snapshot is intentionally NOT pulled from MariaDB here:
  // the current tenant's last synchronized snapshot is restored from local IndexedDB below.
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const authResponse = await fetch('/api/auth/me', {
          credentials: 'same-origin',
          cache: 'no-store',
        });
        if (!authResponse.ok) return;

        const authPayload = await authResponse.json();
        const user = authPayload?.user;
        if (!user || !active) return;

        const safeUser = { ...user, password: '' };
        if (safeUser.activeKabupaten && safeUser.activeKabupaten !== 'ALL') {
          setSelectedKabupaten(safeUser.activeKabupaten);
        }
        setStoredSession(safeUser);

        if (safeUser.role === 'super_admin') {
          const usersResponse = await fetch('/api/users', {
            credentials: 'same-origin',
            cache: 'no-store',
          });
          if (usersResponse.ok) {
            const usersPayload = await usersResponse.json();
            if (active && Array.isArray(usersPayload.users)) {
              setUsers(usersPayload.users.map((u: UserAccount) => ({ ...u, password: '' })));
            }
          }
        } else {
          setUsers([]);
        }

        if (!active) return;
        setCurrentUser(safeUser);

        // Lightweight metadata only; this does not download or replace the tenant dataset.
        fetchMariaDbMetadata().then((meta) => {
          if (active && meta) setMariaDBOnlineMeta(meta);
        }).catch(() => {});
      } catch (error) {
        console.warn('[SIPUPUK] Gagal memulihkan sesi login:', error);
      } finally {
        if (active) setIsAuthChecking(false);
      }
    })();

    return () => { active = false; };
  }, []);

  // Purge any legacy localStorage and IndexedDB databases so MariaDB is the sole primary database
  useEffect(() => {
    purgeLegacyLocalCaches();
  }, []);

  // Initial users list sanitize and purge any duplicate accounts
  useEffect(() => {
    const clean = deduplicateUsers(users);
    if (clean.length !== users.length) {
      setUsers(clean);
      saveStoredUsers(clean);
    }
  }, []);

  // Master Data records state (persisted to localStorage & IndexedDB, stored locally in localStorage and IndexedDB)
  const [records, setRecords] = useState<PetaniRecord[]>(() => {
    const fromLocalStorage = getStoredMasterRecords();
    if (fromLocalStorage !== null) {
      return fromLocalStorage;
    }
    return [];
  });
  const [isDataLoaded, setIsDataLoaded] = useState(false);

  // Registered Wilayah list (persisted in localStorage & IndexedDB)
  const [registeredWilayah, setRegisteredWilayah] = useState<RegisteredWilayah[]>(() =>
    getStoredWilayahList()
  );

  // Registered Desa list (persisted in localStorage & IndexedDB)
  const [registeredDesa, setRegisteredDesa] = useState<RegisteredDesa[]>(() =>
    getStoredDesaList()
  );

  // Navigation State
  const [activeTab, setActiveTab] = useState<ActiveTab>('wilayah_kecamatan');
  const [kecamatanSubTab, setKecamatanSubTab] = useState<KecamatanSubTab>('dashboard');
  const [selectedFarmer, setSelectedFarmer] = useState<FarmerAggregated | null>(null);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('si_pupuk_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });

  const handleToggleSidebarCollapse = () => {
    setIsSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('si_pupuk_sidebar_collapsed', String(next));
      } catch {}
      return next;
    });
  };

  // Selected Wilayah for Kecamatan Data View
  const [selectedKabupaten, setSelectedKabupaten] = useState<string>(() => {
    const list = getAllKnownKabupatenList();
    return list[0] || '';
  });
  const [selectedKecamatan, setSelectedKecamatan] = useState<string>('');
  const [prefilledWilayah, setPrefilledWilayah] = useState<{
    kabupaten: string;
    kecamatan: string;
  } | null>(null);

  // Modals state
  const [isAddKecamatanOpen, setIsAddKecamatanOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<PetaniRecord | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Transaksi Petani State (Kartu Tani & i-Pubers)
  const [transaksiSubTab, setTransaksiSubTab] = useState<TransaksiSubTab>('kartu_tani');
  const [kartuTaniRecords, setKartuTaniRecords] = useState<TransaksiKartuTani[]>(() =>
    getStoredTransaksiKartuTani()
  );
  const [ipubersRecords, setIpubersRecords] = useState<TransaksiIpubers[]>(() =>
    getStoredTransaksiIpubers()
  );
  const [kiosCoverage, setKiosCoverage] = useState<KiosCoverageState>(() => {
    try {
      const raw = localStorage.getItem('SIPUPUK_KIOS_COVERAGE_V1');
      if (raw) return JSON.parse(raw) as KiosCoverageState;
    } catch {}
    return buildInitialKiosCoverage(getStoredMasterRecords() || []);
  });

  useEffect(() => {
    try { localStorage.setItem('SIPUPUK_KIOS_COVERAGE_V1', JSON.stringify(kiosCoverage)); } catch {}
    if (currentUser) {
      saveSingleDatabaseToDB({
        records, wilayahList: registeredWilayah, desaList: registeredDesa,
        kartuTaniRecords, ipubersRecords, usersList: users,
        deletedUsernames: getDeletedUsernames(), kiosCoverage,
      }).catch(() => {});
    }
  }, [kiosCoverage]);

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
  const [isMariaDbConnected, setIsMariaDbConnected] = useState(true);
  const [hasMariaDbUpdates, setHasMariaDbUpdates] = useState(false);
  const [pendingMariaDBChanges, setPendingMariaDBChanges] = useState<number>(() =>
    getPendingMariaDbPushCount()
  );
  const [mariaDbOnlineMeta, setMariaDBOnlineMeta] = useState<MariaDbOnlineMetadata | null>(null);
  const [compressionStats, setCompressionStats] = useState<MariaDbCompressionStats>({
    rawBytes: 0,
    compressedBytes: 0,
    savedPercent: 88,
  });

  // MariaDB Pull / Push Confirmation & Animated Loading Modal State
  const [mariaDbModalMode, setMariaDBModalMode] = useState<'pull_confirm' | 'push_confirm' | null>(
    null
  );
  const [isMariaDBProcessing, setIsMariaDBProcessing] = useState(false);
  const [mariaDbProgressPercent, setMariaDBProgressPercent] = useState(0);
  const [mariaDbProgressStage, setMariaDBProgressStage] = useState('');

  const refreshPendingPushState = () => {
    setPendingMariaDBChanges(getPendingMariaDbPushCount());
  };

  // Hydrate Single Unified Database in 1 fast operation on startup
  useEffect(() => {
    if (!currentUser) return;
    let active = true;
    (async () => {
      // 1. Fast path: load Single Unified Database snapshot in 1 operation
      const unified = await loadSingleDatabaseFromDB();
      if (!active) return;

      if (unified) {
        if (unified.kiosCoverage) setKiosCoverage(unified.kiosCoverage);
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
  }, [currentUser]);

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

  // Fetch lightweight MariaDB metadata (counts, compression stats, users & wilayah) on initial mount for Login Page
  useEffect(() => {
    let active = true;
    fetchMariaDbMetadata().then((meta) => {
      if (!active || !meta) return;
      setMariaDBOnlineMeta(meta);
      setIsMariaDbConnected(Boolean(meta.mariaDbConnected));
      if (meta.compressionStats) {
        setCompressionStats(meta.compressionStats);
      }
      if (Array.isArray(meta.deletedUsernames)) {
        saveDeletedUsernames(meta.deletedUsernames);
      }
      if (Array.isArray(meta.usersList) && meta.usersList.length > 0) {
        const clean = deduplicateUsers(meta.usersList);
        saveStoredUsers(clean);
        setUsers(clean);
      }
      if (Array.isArray(meta.wilayahList) && meta.wilayahList.length > 0) {
        setRegisteredWilayah((prev) => (prev.length === 0 ? meta.wilayahList : prev));
      }

      // Detect if MariaDB has updates compared to local storage cache
      const localChecksum = getLocalDatabaseChecksum();
      if (meta.dbChecksum && localChecksum && meta.dbChecksum !== localChecksum) {
        setHasMariaDbUpdates(true);
      } else if (
        typeof meta.counts?.petani === 'number' &&
        meta.counts.petani > 0 &&
        meta.counts.petani !== records.length
      ) {
        setHasMariaDbUpdates(true);
      }
    });

    // Keep-alive heartbeat every 45s to keep reverse proxy auth_token_cache warm during local editing
    const keepAliveTimer = setInterval(() => {
      fetch('/api/single-db/checksum', {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
      }).catch(() => {});
    }, 45000);

    return () => {
      active = false;
      clearInterval(keepAliveTimer);
    };
  }, []);

  // Handler to Pull Database Online from MariaDB (CasaOS) after Login Confirmation (with Loading Animation)
  const handleConfirmPullFromMariaDB = async () => {
    setIsMariaDBProcessing(true);
    setIsSyncing(true);
    setMariaDBProgressPercent(10);
    setMariaDBProgressStage('Menghubungkan ke MariaDB (CasaOS)...');

    try {
      const result = await pullDatabaseFromMariaDb((percent, stage) => {
        setMariaDBProgressPercent(percent);
        setMariaDBProgressStage(stage);
      });

      if (result) {
        const { unpacked, compressionStats: cStats, mariaDbConnected } = result;
        setIsMariaDbConnected(mariaDbConnected);
        setCompressionStats(cStats);
        setDatabaseClearedFlag(unpacked.isCleared);

        saveStoredMasterRecords(unpacked.records);
        updateGlobalPoktanIndex(unpacked.records);
        setRecords(unpacked.records);
        setKiosCoverage(unpacked.kiosCoverage || buildInitialKiosCoverage(unpacked.records));

        saveStoredWilayahList(unpacked.wilayahList);
        setRegisteredWilayah(unpacked.wilayahList);

        saveStoredDesaList(unpacked.desaList);
        setRegisteredDesa(unpacked.desaList);

        saveStoredTransaksiKartuTani(unpacked.kartuTaniRecords, false);
        setKartuTaniRecords(unpacked.kartuTaniRecords);

        saveStoredTransaksiIpubers(unpacked.ipubersRecords, false);
        setIpubersRecords(unpacked.ipubersRecords);

        if (unpacked.usersList.length > 0) {
          saveDeletedUsernames(unpacked.deletedUsernames);
          const cleanUsers = deduplicateUsers(unpacked.usersList);
          saveStoredUsers(cleanUsers);
          setUsers(cleanUsers);
        }

        setPendingMariaDBChanges(0);
        setHasMariaDbUpdates(false);
        setIsDataLoaded(true);

        const totalLoaded =
          unpacked.records.length +
          unpacked.kartuTaniRecords.length +
          unpacked.ipubersRecords.length +
          unpacked.desaList.length;

        showToast(
          `Database MariaDB berhasil dimuat ke Local Storage (${totalLoaded.toLocaleString('id-ID')} baris data aktif)!`
        );
      }
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : 'Gagal memuat database dari MariaDB, menggunakan data Local Storage.'
      );
    } finally {
      setIsMariaDBProcessing(false);
      setIsSyncing(false);
      setMariaDBModalMode(null);
    }
  };

  // Handler for Super Admin to Manually Push Local Database to MariaDB (CasaOS) (with Loading Animation)
  const handleConfirmPushToMariaDB = async () => {
    if (!currentUser || !isUserGlobalAdmin(currentUser)) {
      showToast('Akses Ditolak: Hanya akun Super Admin yang dapat melakukan Push Database ke MariaDB.');
      return;
    }

    setIsMariaDBProcessing(true);
    setIsSyncing(true);
    setMariaDBProgressPercent(10);
    setMariaDBProgressStage('Menyiapkan & mengompresi data Local Storage...');

    try {
      const res = await pushDatabaseToMariaDb(
        {
          userRole: isUserGlobalAdmin(currentUser) ? 'super_admin' : currentUser.role,
          records,
          wilayahList: registeredWilayah,
          desaList: registeredDesa,
          kartuTaniRecords,
          ipubersRecords,
          kiosCoverage,
          skDinas: getStoredAlokasiSKDinasList(),
          usersList: users,
          deletedUsernames: getDeletedUsernames(),
          isCleared: isDatabaseCleared() && records.length === 0,
        },
        (percent, stage) => {
          setMariaDBProgressPercent(percent);
          setMariaDBProgressStage(stage);
        }
      );

      if (res.compressionStats) {
        setCompressionStats(res.compressionStats);
      }
      setPendingMariaDBChanges(0);
      setMariaDBOnlineMeta((prev) =>
        prev
          ? {
              ...prev,
              dbChecksum: res.dbChecksum,
              updatedAt: res.updatedAt,
              compressionStats: res.compressionStats,
              counts: {
                petani: records.length,
                desa: registeredDesa.length,
                kt: kartuTaniRecords.length,
                ip: ipubersRecords.length,
                wilayah: registeredWilayah.length,
                users: users.length,
              },
            }
          : null
      );

      const kbCompressed = Math.max(
        1,
        Math.round((res.compressionStats?.compressedBytes || 300000) / 1024)
      );
      showToast(
        `Sukses Push ke MariaDB (CasaOS)! Ukuran terkompresi: ~${kbCompressed.toLocaleString('id-ID')} KB (Hemat ${res.compressionStats?.savedPercent || 88}%).`
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Gagal melakukan Push Database ke MariaDB (CasaOS).'
      );
    } finally {
      setIsMariaDBProcessing(false);
      setIsSyncing(false);
      setMariaDBModalMode(null);
    }
  };

  // Wilayah options for modals & filters
  const knownKabupatens = useMemo(
    () => getAllKnownKabupatenList(registeredWilayah, records),
    [registeredWilayah, records, registeredDesa, kartuTaniRecords, ipubersRecords]
  );

  // Strict User Kabupaten & Kecamatan Access & Data Isolation
  const isGlobalAdmin = isUserGlobalAdmin(currentUser);
  const isGlobalKecamatan = isUserGlobalKecamatan(currentUser);
  const userAllowedKabs = useMemo(
    () => getUserAllowedKabupatens(currentUser, knownKabupatens),
    [currentUser, knownKabupatens]
  );
  const userAllowedKecs = useMemo(
    () => getUserAllowedKecamatans(currentUser),
    [currentUser]
  );
  const isSuperAdminOrMulti = isGlobalAdmin || userAllowedKabs.length > 1;

  const userActiveKab = useMemo(() => {
    if (!currentUser) return 'Kabupaten Karawang';
    const rawActive = currentUser.activeKabupaten || '';
    if (isGlobalAdmin) {
      return rawActive || 'ALL';
    }
    const matched = userAllowedKabs.find((k) => isSameKabupaten(k, rawActive));
    return matched || userAllowedKabs[0] || 'Kabupaten Karawang';
  }, [currentUser, isGlobalAdmin, userAllowedKabs]);

  // Scoped Data by Kabupaten & Kecamatan according to user access rights
  const scopedRecords = useMemo(() => {
    if (!currentUser) return [];
    let list = records;
    if (!isGlobalAdmin || userActiveKab !== 'ALL') {
      list = list.filter((r) => isSameKabupaten(r.kabupaten, userActiveKab));
    }
    if (!isGlobalKecamatan) {
      list = list.filter((r) => isKecamatanAllowed(r.kecamatan, currentUser));
    }
    return list;
  }, [records, currentUser, isGlobalAdmin, isGlobalKecamatan, userActiveKab]);

  const scopedKartuTaniRecords = useMemo(() => {
    if (!currentUser) return [];
    let list = kartuTaniRecords;
    if (!isGlobalAdmin || userActiveKab !== 'ALL') {
      list = list.filter((r) => isSameKabupaten(r.kabupaten, userActiveKab));
    }
    if (!isGlobalKecamatan) {
      list = list.filter((r) => isKecamatanAllowed(r.kecamatan, currentUser));
    }
    return list;
  }, [kartuTaniRecords, currentUser, isGlobalAdmin, isGlobalKecamatan, userActiveKab]);

  const scopedIpubersRecords = useMemo(() => {
    if (!currentUser) return [];
    let list = ipubersRecords;
    if (!isGlobalAdmin || userActiveKab !== 'ALL') {
      list = list.filter((r) => isSameKabupaten(r.kabupaten, userActiveKab));
    }
    if (!isGlobalKecamatan) {
      list = list.filter((r) => isKecamatanAllowed(r.kecamatan, currentUser));
    }
    return list;
  }, [ipubersRecords, currentUser, isGlobalAdmin, isGlobalKecamatan, userActiveKab]);

  const scopedRegisteredWilayah = useMemo(() => {
    if (!currentUser) return [];
    let list = registeredWilayah;
    if (!isGlobalAdmin || userActiveKab !== 'ALL') {
      list = list.filter((w) => isSameKabupaten(w.namaKabupaten, userActiveKab));
    }
    if (!isGlobalKecamatan) {
      list = list.filter((w) => isKecamatanAllowed(w.namaKecamatan, currentUser));
    }
    return list;
  }, [registeredWilayah, currentUser, isGlobalAdmin, isGlobalKecamatan, userActiveKab]);

  const scopedRegisteredDesa = useMemo(() => {
    if (!currentUser) return [];
    let list = registeredDesa;
    if (!isGlobalAdmin || userActiveKab !== 'ALL') {
      list = list.filter((d) => isSameKabupaten(d.namaKabupaten, userActiveKab));
    }
    if (!isGlobalKecamatan) {
      list = list.filter((d) => isKecamatanAllowed(d.namaKecamatan, currentUser));
    }
    return list;
  }, [registeredDesa, currentUser, isGlobalAdmin, isGlobalKecamatan, userActiveKab]);

  // Aggregated analytics engine based strictly on scopedRecords
  const { farmers, byNikMap, stats } = useMemo(() => {
    return aggregateFarmers(scopedRecords);
  }, [scopedRecords]);

  // Hierarchy of Wilayah (includes registered kecamatan in current scoped kabupaten)
  const hierarchy = useMemo(() => {
    return getWilayahHierarchy(scopedRecords, farmers, scopedRegisteredWilayah);
  }, [scopedRecords, farmers, scopedRegisteredWilayah]);

  // Auto-align activeKabupaten ONLY for Global Admin if current filter hides existing MariaDB data
  useEffect(() => {
    if (!currentUser || !isGlobalAdmin) return;
    if (
      userActiveKab !== 'ALL' &&
      scopedRecords.length === 0 &&
      scopedRegisteredWilayah.length === 0 &&
      (records.length > 0 || registeredWilayah.length > 0)
    ) {
      const updatedUser: UserAccount = { ...currentUser, activeKabupaten: 'ALL' };
      setCurrentUser(updatedUser);
      setStoredSession(updatedUser);
    }
  }, [
    currentUser,
    isGlobalAdmin,
    userActiveKab,
    scopedRecords.length,
    scopedRegisteredWilayah.length,
    records.length,
    registeredWilayah.length,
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

    // Toast notification helper (also refreshes pending MariaDB push counter)
  const showToast = (msg: string) => {
    refreshPendingPushState();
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
    const matches = byNikMap.get(clean) || [];
    if (matches.length > 1) {
      showToast('NIK ditemukan pada beberapa kecamatan/kios. Silakan pilih alokasi yang sesuai pada daftar By Name By NIK.');
      setSelectedFarmer(null);
      setActiveTab('by_name_nik');
      return;
    }
    const found = matches[0];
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

  // Add New Kecamatan Handler: updates state and syncs directly to MariaDB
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
    stageWilayahLocally(updatedWilayahList).catch(() => {});
    setSelectedKabupaten(kab);
    setSelectedKecamatan(kec);
    setActiveTab('wilayah_kecamatan');
    setKecamatanSubTab('dashboard');
    showToast(
      `Kecamatan ${kec} (${kab}) berhasil ditambahkan ke Local Storage! (Super Admin dapat Push ke MariaDB)`
    );
  };

  const handleSaveWilayahList = (newWilayahList: RegisteredWilayah[]) => {
    saveStoredWilayahList(newWilayahList);
    saveWilayahToDB(newWilayahList).catch(() => {});
    setRegisteredWilayah(newWilayahList);
    stageWilayahLocally(newWilayahList).catch(() => {});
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
      stagePetaniLocally(remainingRecords, updatedWilayah, remainingRecords.length === 0).catch(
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

      showToast(`Kecamatan ${kecamatan} (${kabupaten}) berhasil dihapus dari Local Storage.`);
    } else if (type === 'kabupaten') {
      const updatedWilayah = removeRegisteredKabupaten(kabupaten);
      const remainingRecords = records.filter((r) => !isSameKabupaten(r.kabupaten, kabupaten));

      saveStoredWilayahList(updatedWilayah);
      saveStoredMasterRecords(remainingRecords);
      saveMasterRecordsToDB(remainingRecords).catch(() => {});
      setRegisteredWilayah(updatedWilayah);
      setRecords(remainingRecords);
      stagePetaniLocally(remainingRecords, updatedWilayah, remainingRecords.length === 0).catch(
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
        `Kabupaten ${kabupaten} beserta seluruh kecamatannya berhasil dihapus dari Local Storage.`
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
    setKiosCoverage(prev => mergeInitialKiosCoverage(prev, nextRecords));
    stagePetaniLocally(nextRecords, updatedWilayah, false).catch(() => {});

    showToast(
      `Data petani ${cleanRecord.namaPetani} (${targetKab}) tersimpan di Local Storage! (Super Admin dapat Push ke MariaDB)`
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
      stagePetaniLocally(nextRecords, undefined, nextRecords.length === 0).catch(() => {});
      showToast('Baris data berhasil dihapus dari Local Storage. (Super Admin dapat Push ke MariaDB)');
    }
  };

  const handleResetSample = () => {
    if (
      window.confirm(
        'Muat ulang data percontohan e-RDKK standar? Seluruh data di MariaDB akan diperbarui.'
      )
    ) {
      setDatabaseClearedFlag(false);
      setRecords(INITIAL_SAMPLE_PETANI);
      setSelectedFarmer(null);
      saveStoredMasterRecords(INITIAL_SAMPLE_PETANI);
      saveMasterRecordsToDB(INITIAL_SAMPLE_PETANI).catch(() => {});
      stagePetaniLocally(INITIAL_SAMPLE_PETANI, undefined, false).catch(() => {});
      showToast('Data percontohan berhasil dimuat ulang & tersimpan di penyimpanan lokal!');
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
    setKiosCoverage(prev => mergeInitialKiosCoverage(prev, finalRecordsList));
    saveStoredWilayahList(updatedWilayah);
    saveStoredMasterRecords(finalRecordsList);
    saveMasterRecordsToDB(finalRecordsList).catch(() => {});

    try {
      await stagePetaniLocally(finalRecordsList, updatedWilayah, false);
      showToast(
        `Sukses mengimpor ${processed.length.toLocaleString('id-ID')} data ke Local Storage! Silakan klik "Push ke MariaDB" setelah selesai.`
      );
    } catch (e) {
      console.error('Direct import sync error:', e);
      showToast('Data berhasil disimpan ke Local Storage.');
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
      await stagePetaniLocally(finalRecordsList, updatedWilayah, false);
      showToast('Sukses memulihkan data ke Local Storage! (Super Admin dapat Push ke MariaDB)');
    } catch (e) {
      console.error('Restore sync error:', e);
      showToast('Data pulihan tersimpan di Local Storage.');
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
    stageDesaLocally(updatedDesa, updatedWilayah).catch(() => {});
    showToast(`Desa ${entry.namaDesa} (${entry.kodeDesa}) berhasil disimpan ke Local Storage!`);
  };

  const handleRemoveDesa = (kodeDesa: string, kabupaten?: string) => {
    const updatedDesa = removeRegisteredDesa(kodeDesa, kabupaten);
    setRegisteredDesa(updatedDesa);
    saveDesaToDB(updatedDesa).catch(() => {});
    stageDesaLocally(updatedDesa).catch(() => {});
    showToast(`Kode Desa ${kodeDesa} berhasil dihapus dari Local Storage.`);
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
    stageDesaLocally(list, updatedWilayah).catch(() => {});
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

    stageFullStateLocally({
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
        `Database ${userActiveKab} berhasil dikosongkan & disinkronkan ke MariaDB. Hak Akses tetap dipertahankan.`
      );
    } else {
      showToast(
        'Seluruh data master, transaksi, wilayah, dan desa berhasil dikosongkan & disinkronkan ke MariaDB.'
      );
    }
  };

  // User Management actions
  const handleSaveUser = async (user: UserAccount) => {
    try {
      const exists = users.some((u) => u.id === user.id);
      const response = await fetch(exists ? `/api/users/${encodeURIComponent(user.id)}` : '/api/users', {
        method: exists ? 'PUT' : 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(user),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.user) throw new Error(payload.error || 'Gagal menyimpan pengguna.');
      const saved = { ...payload.user, password: '' } as UserAccount;
      setUsers((prev) => deduplicateUsers(exists ? prev.map((u) => u.id === saved.id ? saved : u) : [saved, ...prev]));
      if (currentUser?.id === saved.id) {
        setCurrentUser(saved);
        setStoredSession(saved);
      }
      showToast(`Pengguna @${saved.username} berhasil disimpan di MariaDB.`);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Gagal menyimpan pengguna ke server.');
    }
  };

  const handleDeleteUser = async (userId: string, username?: string) => {
    try {
      const response = await fetch(`/api/users/${encodeURIComponent(userId)}`, {
        method: 'DELETE', credentials: 'same-origin',
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || 'Gagal menghapus pengguna.');
      setUsers((prev) => prev.filter((u) => u.id !== userId));
      if (username) recordDeletedUsername(username);
      showToast('Pengguna berhasil dihapus dari MariaDB.');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Gagal menghapus pengguna.');
    }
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
    stageUsersLocally(merged, deletedUsernames).catch(() => {});
    showToast('Hak akses & pengguna berhasil disinkronkan ke MariaDB.');
  };

  const handleBatchSaveUsers = (newUsers: UserAccount[]) => {
    const clean = deduplicateUsers(newUsers);
    setUsers(clean);
    saveStoredUsers(clean);
    stageUsersLocally(clean, getDeletedUsernames()).catch(() => {});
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
    setKiosCoverage(prev => applyCoverageTransaction(prev, cleanRecord, 'kartu_tani', records).state);
    stageKartuTaniLocally(next, updatedWilayah).catch(() => {});
    showToast('Transaksi Kartu Tani tersimpan di Local Storage! (Super Admin dapat Push ke MariaDB)');
  };

  const handleDeleteKartuTani = (id: string) => {
    const next = kartuTaniRecords.filter((r) => r.id !== id);
    saveStoredTransaksiKartuTani(next);
    setKartuTaniRecords(next);
    stageKartuTaniLocally(next).catch(() => {});
    showToast('Transaksi Kartu Tani berhasil dihapus dari Local Storage.');
  };

  const handleBulkDeleteKartuTani = (ids: string[]) => {
    const idSet = new Set(ids);
    const next = kartuTaniRecords.filter((r) => !idSet.has(r.id));
    saveStoredTransaksiKartuTani(next);
    setKartuTaniRecords(next);
    stageKartuTaniLocally(next).catch(() => {});
    showToast(`${ids.length} data Transaksi Kartu Tani berhasil dihapus dari Local Storage!`);
  };

  const handleImportKartuTani = async (
    newRecords: TransaksiKartuTani[],
    mode: 'upsert' | 'replace_scope' | 'replace_all' = 'upsert',
    onProgress?: (processed: number, total: number, phase: string) => void
  ) => {
    const processed: TransaksiKartuTani[] = [];
    for (let start = 0; start < newRecords.length; start += 1000) {
      const end = Math.min(start + 1000, newRecords.length);
      for (let i = start; i < end; i++) {
        const record = newRecords[i];
        processed.push(!isSuperAdminOrMulti && userActiveKab && userActiveKab !== 'ALL'
          ? { ...record, kabupaten: userActiveKab }
          : { ...record, kabupaten: (record.kabupaten || selectedKabupaten || 'Kabupaten Karawang').trim() });
      }
      onProgress?.(end, newRecords.length, 'Menyiapkan data Transaksi Kartu Tani...');
      if (end < newRecords.length) await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }

    const updatedWilayah = addRegisteredKecamatanBulk(
      processed.map((record) => ({ namaKabupaten: record.kabupaten, namaKecamatan: record.kecamatan }))
    );

    let next: TransaksiKartuTani[];
    if (mode === 'replace_all' && !isGlobalAdmin && userActiveKab && userActiveKab !== 'ALL') {
      const preserved: TransaksiKartuTani[] = [];
      for (let start = 0; start < kartuTaniRecords.length; start += 1000) {
        const end = Math.min(start + 1000, kartuTaniRecords.length);
        for (let i = start; i < end; i++) {
          const existing = kartuTaniRecords[i];
          if (!isSameKabupaten(existing.kabupaten, userActiveKab)) preserved.push(existing);
        }
        if (end < kartuTaniRecords.length) await new Promise<void>((resolve) => setTimeout(resolve, 0));
      }
      next = [...processed, ...preserved];
    } else {
      next = await mergeTransaksiKartuTaniInBatches(kartuTaniRecords, processed, mode, onProgress);
    }

    saveStoredWilayahList(updatedWilayah);
    saveWilayahToDB(updatedWilayah).catch(() => {});
    saveStoredTransaksiKartuTani(next);
    setRegisteredWilayah(updatedWilayah);
    setKartuTaniRecords(next);

    const coverageTransactions = processed.map((record) => ({ record, type: 'kartu_tani' as const }));
    const nextCoverage = await applyCoverageTransactionsInBatches(
      kiosCoverage,
      coverageTransactions,
      records,
      (done, total) => onProgress?.(done, total, 'Memperbarui cakupan kios dari transaksi Kartu Tani...')
    );
    setKiosCoverage(nextCoverage);

    try {
      await stageKartuTaniLocally(next, updatedWilayah);
      showToast(
        `Sukses: ${processed.length.toLocaleString('id-ID')} Transaksi Kartu Tani tersimpan di Local Storage! (Super Admin dapat Push ke MariaDB)`
      );
    } catch {
      showToast(`${processed.length.toLocaleString('id-ID')} Transaksi Kartu Tani tersimpan di Local Storage.`);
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
    setKiosCoverage(prev => applyCoverageTransaction(prev, cleanRecord, 'ipubers', records).state);
    stageIpubersLocally(next, updatedWilayah).catch(() => {});
    showToast('Transaksi i-Pubers tersimpan di Local Storage! (Super Admin dapat Push ke MariaDB)');
  };

  const handleDeleteIpubers = (id: string) => {
    const next = ipubersRecords.filter((r) => r.id !== id);
    saveStoredTransaksiIpubers(next);
    setIpubersRecords(next);
    stageIpubersLocally(next).catch(() => {});
    showToast('Transaksi i-Pubers berhasil dihapus dari Local Storage.');
  };

  const handleBulkDeleteIpubers = (ids: string[]) => {
    const idSet = new Set(ids);
    const next = ipubersRecords.filter((r) => !idSet.has(r.id));
    saveStoredTransaksiIpubers(next);
    setIpubersRecords(next);
    stageIpubersLocally(next).catch(() => {});
    showToast(`${ids.length} data Transaksi i-Pubers berhasil dihapus dari Local Storage!`);
  };

  const handleImportIpubers = async (
    newRecords: TransaksiIpubers[],
    mode: 'upsert' | 'replace_scope' | 'replace_all' = 'upsert',
    onProgress?: (processed: number, total: number, phase: string) => void
  ) => {
    const processed: TransaksiIpubers[] = [];
    for (let start = 0; start < newRecords.length; start += 1000) {
      const end = Math.min(start + 1000, newRecords.length);
      for (let i = start; i < end; i++) {
        const record = newRecords[i];
        processed.push(!isSuperAdminOrMulti && userActiveKab && userActiveKab !== 'ALL'
          ? { ...record, kabupaten: userActiveKab }
          : { ...record, kabupaten: (record.kabupaten || selectedKabupaten || 'Kabupaten Karawang').trim() });
      }
      onProgress?.(end, newRecords.length, 'Menyiapkan data Transaksi i-Pubers...');
      if (end < newRecords.length) await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }

    const updatedWilayah = addRegisteredKecamatanBulk(
      processed.map((record) => ({ namaKabupaten: record.kabupaten, namaKecamatan: record.kecamatan }))
    );

    let next: TransaksiIpubers[];
    if (mode === 'replace_all' && !isGlobalAdmin && userActiveKab && userActiveKab !== 'ALL') {
      const preserved: TransaksiIpubers[] = [];
      for (let start = 0; start < ipubersRecords.length; start += 1000) {
        const end = Math.min(start + 1000, ipubersRecords.length);
        for (let i = start; i < end; i++) {
          const existing = ipubersRecords[i];
          if (!isSameKabupaten(existing.kabupaten, userActiveKab)) preserved.push(existing);
        }
        if (end < ipubersRecords.length) await new Promise<void>((resolve) => setTimeout(resolve, 0));
      }
      next = [...processed, ...preserved];
    } else {
      next = await mergeTransaksiIpubersInBatches(ipubersRecords, processed, mode, onProgress);
    }

    saveStoredWilayahList(updatedWilayah);
    saveWilayahToDB(updatedWilayah).catch(() => {});
    saveStoredTransaksiIpubers(next);
    setRegisteredWilayah(updatedWilayah);
    setIpubersRecords(next);

    const coverageTransactions = processed.map((record) => ({ record, type: 'ipubers' as const }));
    const nextCoverage = await applyCoverageTransactionsInBatches(
      kiosCoverage,
      coverageTransactions,
      records,
      (done, total) => onProgress?.(done, total, 'Memperbarui cakupan kios dari transaksi i-Pubers...')
    );
    setKiosCoverage(nextCoverage);

    try {
      await stageIpubersLocally(next, updatedWilayah);
      showToast(
        `Sukses: ${processed.length.toLocaleString('id-ID')} Transaksi i-Pubers tersimpan ke Database & MariaDB! (Super Admin dapat Push ke MariaDB)`
      );
    } catch {
      showToast(`${processed.length.toLocaleString('id-ID')} Transaksi i-Pubers tersimpan di Database Lokal.`);
    }
  };

  // Authentication handlers
  const handleLoginSuccess = async (user: UserAccount) => {
    const safeUser = { ...user, password: '' };

    // Keep the existing local snapshot intact until the fresh MariaDB snapshot
    // has been downloaded and safely committed to IndexedDB/localStorage.
    setCurrentUser(safeUser);
    setStoredSession(safeUser);
    if (user.mustChangePassword) return;

    fetch('/api/users', { credentials: 'same-origin', cache: 'no-store' })
      .then(async (response) => response.ok ? response.json() : null)
      .then((payload) => {
        if (Array.isArray(payload?.users)) {
          setUsers(payload.users.map((u: UserAccount) => ({ ...u, password: '' })));
        }
      })
      .catch(() => {});

    if (user.activeKabupaten && user.activeKabupaten !== 'ALL') {
      setSelectedKabupaten(user.activeKabupaten);
    }

    fetchMariaDbMetadata().then((meta) => {
      if (meta) {
        setMariaDBOnlineMeta(meta);
        if (meta.compressionStats) setCompressionStats(meta.compressionStats);
      }
    });

    // Start the same verified pull workflow automatically; no confirmation dialog.
    setMariaDBModalMode('pull_confirm');
    showToast(`Selamat datang, ${user.namaLengkap}! Sinkronisasi database otomatis dimulai.`);
    await handleConfirmPullFromMariaDB();
  };

  const handleLogout = () => {
    fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => {});
    setStoredSession(null);
    setCurrentUser(null);
    setIsLogoutModalOpen(false);
    setIsMobileSidebarOpen(false);
    showToast('Anda telah berhasil keluar dari akun SI-PUPUK.');
  };

  const handleRequestLogout = () => {
    setIsMobileSidebarOpen(false);
    setIsLogoutModalOpen(true);
  };

  // Avoid flashing the login page while the server validates the existing session cookie.
  if (isAuthChecking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4F7FB]">
        <FarmerHarvestLoader label="Memeriksa sesi login..." />
      </div>
    );
  }

  // If not authenticated, render Login Page as the initial entry page
  if (!currentUser) {
    const totalUnifiedRows =
      (mariaDbOnlineMeta?.counts?.petani || records.length) +
      (mariaDbOnlineMeta?.counts?.kt || kartuTaniRecords.length) +
      (mariaDbOnlineMeta?.counts?.ip || ipubersRecords.length) +
      (mariaDbOnlineMeta?.counts?.desa || registeredDesa.length);
    return (
      <LoginPage
        onLoginSuccess={handleLoginSuccess}
        availableKabupatens={knownKabupatens}
        users={users}
        isSyncing={isSyncing}
        isMariaDbConnected={isMariaDbConnected}
        totalMariaDbRecords={totalUnifiedRows}
      />
    );
  }

  if (currentUser.mustChangePassword) {
    return (
      <FirstLoginPasswordChange
        user={currentUser}
        onComplete={() => handleLoginSuccess({ ...currentUser, mustChangePassword: false })}
        onLogout={handleLogout}
      />
    );
  }

  const anomalyCount =
    stats.multiPoktanCount +
    stats.multiKiosCount +
    stats.duplicateRecordCount +
    stats.exceedingLandCount;

  return (
    <div className="sipupuk-app-shell min-h-screen bg-[#F4F7FB] flex selection:bg-sky-200 selection:text-slate-900">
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
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={handleToggleSidebarCollapse}
        onOpenImport={() => setIsImportOpen(true)}
        onExportMaster={async () => {
              const { exportMasterDataToExcel } = await import('./utils/excelHandler');
              const masterExportFilter = [
                selectedKabupaten && `Kabupaten: ${selectedKabupaten}`,
                selectedKecamatan && `Kecamatan: ${selectedKecamatan}`,
              ].filter(Boolean).join(' | ') || 'Semua Data / Global';
              exportMasterDataToExcel(scopedRecords, 'Master_Data_Pupuk_Subsidi.xlsx', masterExportFilter);
            }}
        registeredWilayah={scopedRegisteredWilayah}
        transaksiSubTab={transaksiSubTab}
        setTransaksiSubTab={setTransaksiSubTab}
        totalKartuTani={scopedKartuTaniRecords.length}
        totalIpubers={scopedIpubersRecords.length}
        onOpenMariaDBPull={() => setMariaDBModalMode('pull_confirm')}
        hasMariaDbUpdates={hasMariaDbUpdates}
      />

      {/* Main Content Layout with Left Offset on Desktop (Collapsible) */}
      <div className={`sipupuk-app-main-column flex-1 flex flex-col min-w-0 transition-all duration-300 ${isSidebarCollapsed ? 'lg:pl-0' : 'lg:pl-72'}`}>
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
          isMariaDbConnected={isMariaDbConnected}
          pendingMariaDBChanges={pendingMariaDBChanges}
          hasMariaDbUpdates={hasMariaDbUpdates}
          kartuTaniRecords={kartuTaniRecords}
          ipubersRecords={ipubersRecords}
          isSidebarCollapsed={isSidebarCollapsed}
          onToggleSidebar={handleToggleSidebarCollapse}
          onOpenMariaDBPush={
            currentUser?.role === 'super_admin' && currentUser.permissions?.canPushDatabase
              ? () => {
                  refreshPendingPushState();
                  setMariaDBModalMode('push_confirm');
                }
              : undefined
          }
          onOpenMariaDBPull={() => setMariaDBModalMode('pull_confirm')}
        />

        {/* Main Content Area */}
        <main className="sipupuk-main-content flex-1 p-3 sm:p-5 lg:p-7 space-y-5">
          <React.Suspense fallback={<div className="rounded-xl border border-emerald-100 bg-white p-4"><FarmerHarvestLoader compact label="Memuat modul..." /></div>}>
          {/* Banner Rekomendasi Muat Ulang Database MariaDB (jika terdeteksi update) */}
          {hasMariaDbUpdates && (
            <div className="bg-gradient-to-r from-amber-600 via-amber-500 to-emerald-700 text-white p-4 rounded-2xl shadow-lg border border-amber-400/80 flex flex-col sm:flex-row items-center justify-between gap-3 animate-in fade-in duration-300">
              <div className="flex items-center gap-3 text-xs sm:text-sm font-bold min-w-0">
                <div className="w-9 h-9 rounded-xl bg-white/20 border border-white/30 flex items-center justify-center shrink-0 shadow-xs">
                  <Download className="w-5 h-5 text-white animate-bounce" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-extrabold uppercase tracking-wider bg-white/25 px-2 py-0.5 rounded-full text-[10px]">
                      Pembaruan MariaDB Terdeteksi
                    </span>
                    <span className="text-[11px] text-amber-100 font-semibold hidden md:inline">
                      Data Local Cache Browser
                    </span>
                  </div>
                  <p className="text-xs text-white/95 font-medium mt-0.5 leading-relaxed">
                    Terdeteksi update data transaksi terbaru di MariaDB. Disarankan untuk memuat ulang database agar data di browser Anda selalu akurat dan paling baru!
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
                <button
                  type="button"
                  onClick={() => setMariaDBModalMode('pull_confirm')}
                  className="px-4 py-2 rounded-xl bg-white text-emerald-900 hover:bg-emerald-50 text-xs font-black transition shadow-md flex items-center gap-2 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Muat Ulang Database (Pull)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setHasMariaDbUpdates(false)}
                  className="p-1.5 rounded-xl bg-black/15 hover:bg-black/30 text-white/80 hover:text-white transition cursor-pointer"
                  title="Abaikan Dulu"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
          {/* ============================================================ */}
          {/* HIERARCHICAL VIEW: KECAMATAN DATA VIEW                      */}
          {/* ============================================================ */}
          {activeTab === 'wilayah_kecamatan' && (
            <ModuleErrorBoundary moduleName="Wilayah Kecamatan">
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
              kiosCoverage={kiosCoverage}
              skDinasList={getStoredAlokasiSKDinasList()}
            />
            </ModuleErrorBoundary>
          )}

          {/* Konsolidasi Seluruh Wilayah (Agregat Total) */}
          {activeTab === 'dashboard' && (
            <DashboardOverview
              records={scopedRecords}
              farmers={farmers}
              stats={stats}
              onNavigateTab={setActiveTab}
              onSelectFarmer={handleSelectFarmer}
            />
          )}

          {/* Input SK Dinas seluruh Kecamatan dalam satu Kabupaten */}
          {activeTab === 'sk_dinas_kecamatan' && (
            <ModuleErrorBoundary moduleName="Input SK Dinas Kecamatan">
              <SKDinasKecamatanView registeredWilayah={scopedRegisteredWilayah} initialKabupaten={selectedKabupaten} />
            </ModuleErrorBoundary>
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
            <React.Suspense fallback={<div className="rounded-xl border border-emerald-100 bg-white p-4"><FarmerHarvestLoader compact label="Memuat modul By Name By NIK..." /></div>}>
              <ByNameByNik
                farmers={farmers}
                selectedFarmer={selectedFarmer}
                onSelectFarmer={setSelectedFarmer}
                kartuTaniRecords={kartuTaniRecords}
                ipubersRecords={ipubersRecords}
              />
            </React.Suspense>
          )}

          {/* Global Rekapitulasi */}
          {activeTab === 'rekapitulasi' && currentUser.permissions?.canViewRekapitulasi !== false && (
            <ModuleErrorBoundary moduleName="Rekapitulasi Alokasi">
              <React.Suspense fallback={<div className="rounded-xl border border-emerald-100 bg-white p-4"><FarmerHarvestLoader compact label="Memuat modul Rekapitulasi Alokasi..." /></div>}>
                <RekapitulasiView
                  farmers={farmers}
                  records={scopedRecords}
                  onSelectFarmer={handleSelectFarmer}
                  kartuTaniRecords={scopedKartuTaniRecords.filter((tx) => !selectedKabupaten || isSameKabupaten(tx.kabupaten, selectedKabupaten))}
                  ipubersRecords={scopedIpubersRecords.filter((tx) => !selectedKabupaten || isSameKabupaten(tx.kabupaten, selectedKabupaten))}
                  initialKabupaten={selectedKabupaten}
                  initialKecamatan={selectedKecamatan}
                />
              </React.Suspense>
            </ModuleErrorBoundary>
          )}

          {activeTab === 'rekap_distributor_f6' && currentUser.permissions?.canViewRekapitulasi !== false && (
            <ModuleErrorBoundary moduleName="Rekapitulasi Alokasi dan Realisasi F6 Distributor">
              <React.Suspense fallback={<div className="rounded-xl border border-emerald-100 bg-white p-4"><FarmerHarvestLoader compact label="Memuat dashboard Alokasi & Realisasi F6 Distributor..." /></div>}>
                <RekapAlokasiRealisasiDistributorView
                  records={scopedRecords}
                  kartuTaniRecords={scopedKartuTaniRecords.filter((tx) => !selectedKabupaten || isSameKabupaten(tx.kabupaten, selectedKabupaten))}
                  ipubersRecords={scopedIpubersRecords.filter((tx) => !selectedKabupaten || isSameKabupaten(tx.kabupaten, selectedKabupaten))}
                  coverageAssignments={kiosCoverage.assignments}
                  initialKabupaten={selectedKabupaten}
                  initialKecamatan={selectedKecamatan}
                />
              </React.Suspense>
            </ModuleErrorBoundary>
          )}

          {/* Global Master Data e-RDKK Table */}
          {activeTab === 'master_data' && currentUser.permissions?.canViewMasterData !== false && (
            <MasterDataTable
              records={scopedRecords}
              onAddNew={() => {
                setEditingRecord(null);
                setPrefilledWilayah({ kabupaten: selectedKabupaten, kecamatan: selectedKecamatan });
                setIsFormOpen(true);
              }}
              canAdd={currentUser.permissions?.canAddFarmer !== false}
              canEdit={currentUser.permissions?.canEditFarmer !== false}
              canDelete={currentUser.permissions?.canDeleteFarmer !== false}
              canImport={currentUser.permissions?.canImportExcel !== false}
              canExport={currentUser.permissions?.canExportExcel !== false}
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
            (currentUser.role === 'super_admin' && currentUser.permissions?.canManageUsers !== false) && (
              <UsersManagementView
                users={users}
                currentUser={currentUser}
                availableKabupatens={knownKabupatens}
                registeredWilayah={registeredWilayah}
                onSaveUser={handleSaveUser}
                onDeleteUser={handleDeleteUser}
                onResetDefaultUsers={handleResetDefaultUsers}
                showToast={showToast}
              />
            )}

          {/* Master Wilayah & Sinkronisasi Hak Akses */}
          {activeTab === 'master_wilayah' && currentUser.permissions?.canViewMasterWilayah !== false && (isGlobalAdmin || currentUser.permissions?.canManageWilayah) && (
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
          {activeTab === 'transaksi_petani' && currentUser.permissions?.canViewTransaksiPetani !== false && (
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

          {/* Modul Monitoring Tebusan Global (e-RDKK vs Realisasi Seluruh Kecamatan) */}
          {activeTab === 'monitoring_tebusan' && currentUser.permissions?.canViewMonitoringTebusan !== false && (
            <React.Suspense fallback={<div className="rounded-xl border border-emerald-100 bg-white p-4"><FarmerHarvestLoader compact label="Memuat modul Monitoring Tebusan..." /></div>}>
              <MonitoringTransaksiPetaniView
                records={scopedRecords.filter((record) => !selectedKabupaten || isSameKabupaten(record.kabupaten, selectedKabupaten))}
                farmers={farmers}
                kartuTaniRecords={scopedKartuTaniRecords.filter((tx) => !selectedKabupaten || isSameKabupaten(tx.kabupaten, selectedKabupaten))}
                ipubersRecords={scopedIpubersRecords.filter((tx) => !selectedKabupaten || isSameKabupaten(tx.kabupaten, selectedKabupaten))}
                selectedKabupaten={selectedKabupaten}
                selectedKecamatan={selectedKecamatan}
              />
            </React.Suspense>
          )}

          {activeTab === 'kios_coverage' && isGlobalAdmin && currentUser.permissions?.canViewKiosCoverage !== false && (
            <ModuleErrorBoundary moduleName="Manajemen Cakupan Kios">
              <KiosCoverageView
                state={kiosCoverage}
                records={records}
                onChange={setKiosCoverage}
              />
            </ModuleErrorBoundary>
          )}

          {/* Manajemen Database */}
          {activeTab === 'database_management' &&
            (currentUser.role === 'super_admin' && currentUser.permissions?.canManageDatabase !== false) && (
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
                onClearDatabase={handleClearDatabase}
                onResetSampleData={handleResetSample}
                showToast={showToast}
                isSyncing={isSyncing}
                isMariaDbConnected={isMariaDbConnected}
                compressionStats={compressionStats}
                pendingMariaDBChanges={pendingMariaDBChanges}
                onOpenMariaDBPush={
                  currentUser?.role === 'super_admin' && currentUser.permissions?.canPushDatabase
                    ? () => {
                        refreshPendingPushState();
                        setMariaDBModalMode('push_confirm');
                      }
                    : undefined
                }
                onOpenMariaDBPull={() => setMariaDBModalMode('pull_confirm')}
              />
            )}
          </React.Suspense>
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
              Monitoring Pupuk (Admin PUD) &bull; Pengguna Aktif: @{currentUser.username} &bull; Penyimpanan Utama: MariaDB (CasaOS) (Terkompresi GZIP) + Local Storage
            </div>
          </div>
        </footer>
      </div>

      {/* Modal Konfirmasi Muat Database Online MariaDB / Push Database Manual Super Admin */}
      <ModalMariaDbSync
        isOpen={mariaDbModalMode !== null}
        mode={mariaDbModalMode || 'pull_confirm'}
        isProcessing={isMariaDBProcessing}
        progressPercent={mariaDbProgressPercent}
        progressStage={mariaDbProgressStage}
        userName={currentUser?.username || currentUser?.namaLengkap}
        isSuperAdmin={isGlobalAdmin}
        pendingChangesCount={pendingMariaDBChanges}
        onlineCounts={mariaDbOnlineMeta?.counts}
        localCounts={{
          petani: records.length,
          desa: registeredDesa.length,
          kt: kartuTaniRecords.length,
          ip: ipubersRecords.length,
          wilayah: registeredWilayah.length,
          users: users.length,
        }}
        compressionStats={compressionStats}
        onConfirmPull={handleConfirmPullFromMariaDB}
        onConfirmPush={handleConfirmPushToMariaDB}
        onSkipOrClose={() => {
          if (!isMariaDBProcessing) {
            setMariaDBModalMode(null);
          }
        }}
      />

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
      <React.Suspense fallback={<div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/60 backdrop-blur-sm"><FarmerHarvestLoader overlay label="Memuat fitur import..." /></div>}>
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
      </React.Suspense>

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
