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
} from './utils/auth';
import {
  saveMasterRecordsToDB,
  loadMasterRecordsFromDB,
  clearMasterRecordsFromDB,
  loadKartuTaniFromDB,
  loadIpubersFromDB,
} from './utils/dbStorage';
import {
  getWilayahHierarchy,
  getStoredWilayahList,
  saveStoredWilayahList,
  addRegisteredKecamatan,
  removeRegisteredKecamatan,
  removeRegisteredKabupaten,
  getStoredMasterRecords,
  saveStoredMasterRecords,
  RegisteredWilayah,
  isDatabaseCleared,
  setDatabaseClearedFlag,
  getAllKnownKabupatenList,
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
  fetchCentralSnapshot,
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
import { LogOut } from 'lucide-react';

export default function App() {
  // Authentication State - always starts at Login Page first
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [users, setUsers] = useState<UserAccount[]>(() => deduplicateUsers(getStoredUsers()));
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);

  // Disconnect & cleanup any legacy Google Drive tokens and sync keys
  useEffect(() => {
    try {
      const keysToClean = [
        'si_pupuk_drive_auto_write_v1',
        'si_pupuk_drive_auto_read_v1',
        'si_pupuk_drive_activity_logs_v1',
        'si_pupuk_drive_folder_id',
        'si_pupuk_drive_file_id',
      ];
      keysToClean.forEach((k) => localStorage.removeItem(k));
    } catch (_) {}
  }, []);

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

  // Navigation State
  const [activeTab, setActiveTab] = useState<ActiveTab>('wilayah_kecamatan');
  const [kecamatanSubTab, setKecamatanSubTab] = useState<KecamatanSubTab>('dashboard');
  const [selectedFarmer, setSelectedFarmer] = useState<FarmerAggregated | null>(null);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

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

  // Exact array reference trackers to distinguish remote cloud updates from local changes
  const lastSyncedRecordsRef = useRef<PetaniRecord[]>(records);
  const lastSyncedWilayahRef = useRef<RegisteredWilayah[]>(registeredWilayah);
  const lastSyncedDesaRef = useRef<RegisteredDesa[]>(registeredDesa);
  const lastSyncedKartuTaniRef = useRef<TransaksiKartuTani[]>(kartuTaniRecords);
  const lastSyncedIpubersRef = useRef<TransaksiIpubers[]>(ipubersRecords);
  const lastSyncedUsersRef = useRef<UserAccount[]>(users);

  const [isSyncing, setIsSyncing] = useState(true);
  const [isCloudConnected, setIsCloudConnected] = useState(false);
  const [isPushing, setIsPushing] = useState(false);

  // Manual on-demand pull from Central Firestore (also happens automatically in real-time via subscribeCentralStore)
  const pullDataFromCloud = async () => {
    setIsSyncing(true);
    try {
      const snapshot = await fetchCentralSnapshot();
      if (snapshot) {
        setDatabaseClearedFlag(snapshot.isCleared);

        lastSyncedWilayahRef.current = snapshot.wilayahList;
        saveStoredWilayahList(snapshot.wilayahList);
        setRegisteredWilayah(snapshot.wilayahList);

        lastSyncedDesaRef.current = snapshot.desaList;
        saveStoredDesaList(snapshot.desaList);
        setRegisteredDesa(snapshot.desaList);

        if (snapshot.usersList.length > 0) {
          saveDeletedUsernames(snapshot.deletedUsernames);
          const cleanUsers = deduplicateUsers(snapshot.usersList).filter(
            (u) => !snapshot.deletedUsernames.includes(u.username.trim().toLowerCase())
          );
          lastSyncedUsersRef.current = cleanUsers;
          saveStoredUsers(cleanUsers);
          setUsers(cleanUsers);
        }

        lastSyncedRecordsRef.current = snapshot.records;
        saveStoredMasterRecords(snapshot.records);
        saveMasterRecordsToDB(snapshot.records).catch(() => {});
        setRecords(snapshot.records);

        lastSyncedKartuTaniRef.current = snapshot.kartuTaniRecords;
        saveStoredTransaksiKartuTani(snapshot.kartuTaniRecords);
        setKartuTaniRecords(snapshot.kartuTaniRecords);

        lastSyncedIpubersRef.current = snapshot.ipubersRecords;
        saveStoredTransaksiIpubers(snapshot.ipubersRecords);
        setIpubersRecords(snapshot.ipubersRecords);

        setIsCloudConnected(true);
        setIsDataLoaded(true);
        showToast('Database lokal berhasil diselaraskan dengan Database Pusat Cloud!');
      } else {
        showToast('Database Cloud siap dan terhubung.');
      }
    } catch (e) {
      console.error('Error syncing with cloud:', e);
      showToast('Gagal menyelaraskan database dari Cloud.');
    } finally {
      setIsSyncing(false);
    }
  };

  const pushAllDataToCloud = async () => {
    setIsPushing(true);
    try {
      const cleanUsers = deduplicateUsers(users);
      lastSyncedRecordsRef.current = records;
      lastSyncedWilayahRef.current = registeredWilayah;
      lastSyncedDesaRef.current = registeredDesa;
      lastSyncedKartuTaniRef.current = kartuTaniRecords;
      lastSyncedIpubersRef.current = ipubersRecords;
      lastSyncedUsersRef.current = cleanUsers;

      await syncFullStateToCloud({
        records,
        wilayahList: registeredWilayah,
        desaList: registeredDesa,
        kartuTaniRecords,
        ipubersRecords,
        usersList: cleanUsers,
        deletedUsernames: getDeletedUsernames(),
        isCleared: isDatabaseCleared() && records.length === 0,
      });

      showToast('Seluruh database lokal berhasil disinkronkan ke Database Pusat Cloud!');
    } catch (e) {
      console.error('Error uploading entire database to cloud:', e);
      showToast('Gagal mengunggah database ke cloud.');
    } finally {
      setIsPushing(false);
    }
  };

  // Automatic Real-Time Subscription to Firestore Central Store on Initial App Mount (even on Login Page!)
  useEffect(() => {
    testDatabaseConnection().catch(() => {});

    const unsubscribe = subscribeCentralStore({
      getLocalFallbackState: async () => {
        let localRecs = getStoredMasterRecords();
        if (!localRecs || localRecs.length === 0) {
          const fromIdb = await loadMasterRecordsFromDB();
          if (fromIdb && fromIdb.length > 0) {
            localRecs = fromIdb;
          }
        }

        let localKt = getStoredTransaksiKartuTani();
        if (!localKt || localKt.length === 0) {
          const ktFromIdb = await loadKartuTaniFromDB();
          if (ktFromIdb && ktFromIdb.length > 0) {
            localKt = ktFromIdb;
          }
        }

        let localIp = getStoredTransaksiIpubers();
        if (!localIp || localIp.length === 0) {
          const ipFromIdb = await loadIpubersFromDB();
          if (ipFromIdb && ipFromIdb.length > 0) {
            localIp = ipFromIdb;
          }
        }

        return {
          records: localRecs || [],
          wilayahList: getStoredWilayahList() || [],
          desaList: getStoredDesaList() || [],
          kartuTaniRecords: localKt || [],
          ipubersRecords: localIp || [],
          usersList: deduplicateUsers(getStoredUsers()),
          deletedUsernames: getDeletedUsernames(),
          isCleared: isDatabaseCleared(),
        };
      },
      onPetaniUpdated: (remoteItems, isCleared) => {
        setDatabaseClearedFlag(isCleared);
        lastSyncedRecordsRef.current = remoteItems;
        saveStoredMasterRecords(remoteItems);
        saveMasterRecordsToDB(remoteItems).catch(() => {});
        setRecords(remoteItems);
        setIsDataLoaded(true);
      },
      onWilayahUpdated: (remoteWilayah) => {
        lastSyncedWilayahRef.current = remoteWilayah;
        saveStoredWilayahList(remoteWilayah);
        setRegisteredWilayah(remoteWilayah);
      },
      onDesaUpdated: (remoteDesa) => {
        lastSyncedDesaRef.current = remoteDesa;
        saveStoredDesaList(remoteDesa);
        setRegisteredDesa(remoteDesa);
      },
      onKartuTaniUpdated: (remoteKt) => {
        lastSyncedKartuTaniRef.current = remoteKt;
        saveStoredTransaksiKartuTani(remoteKt);
        setKartuTaniRecords(remoteKt);
      },
      onIpubersUpdated: (remoteIp) => {
        lastSyncedIpubersRef.current = remoteIp;
        saveStoredTransaksiIpubers(remoteIp);
        setIpubersRecords(remoteIp);
      },
      onUsersUpdated: (remoteUsers, deletedUsernames) => {
        saveDeletedUsernames(deletedUsernames);
        const clean = deduplicateUsers(remoteUsers);
        lastSyncedUsersRef.current = clean;
        saveStoredUsers(clean);
        setUsers(clean);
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

  // Automatic sync from LocalStorage/React State -> Firestore on any local data modification
  useEffect(() => {
    if (!isDataLoaded) return;
    if (records === lastSyncedRecordsRef.current) return;

    lastSyncedRecordsRef.current = records;
    saveStoredMasterRecords(records);
    saveMasterRecordsToDB(records).catch(() => {});
    syncPetaniToCloud(records, undefined, isDatabaseCleared() && records.length === 0).catch(
      () => {}
    );
  }, [records, isDataLoaded]);

  useEffect(() => {
    if (!isDataLoaded) return;
    if (registeredWilayah === lastSyncedWilayahRef.current) return;

    lastSyncedWilayahRef.current = registeredWilayah;
    saveStoredWilayahList(registeredWilayah);
    syncWilayahToCloud(registeredWilayah).catch(() => {});
  }, [registeredWilayah, isDataLoaded]);

  useEffect(() => {
    if (!isDataLoaded) return;
    if (registeredDesa === lastSyncedDesaRef.current) return;

    lastSyncedDesaRef.current = registeredDesa;
    saveStoredDesaList(registeredDesa);
    syncDesaToCloud(registeredDesa).catch(() => {});
  }, [registeredDesa, isDataLoaded]);

  useEffect(() => {
    if (!isDataLoaded) return;
    if (kartuTaniRecords === lastSyncedKartuTaniRef.current) return;

    lastSyncedKartuTaniRef.current = kartuTaniRecords;
    saveStoredTransaksiKartuTani(kartuTaniRecords);
    syncKartuTaniToCloud(kartuTaniRecords).catch(() => {});
  }, [kartuTaniRecords, isDataLoaded]);

  useEffect(() => {
    if (!isDataLoaded) return;
    if (ipubersRecords === lastSyncedIpubersRef.current) return;

    lastSyncedIpubersRef.current = ipubersRecords;
    saveStoredTransaksiIpubers(ipubersRecords);
    syncIpubersToCloud(ipubersRecords).catch(() => {});
  }, [ipubersRecords, isDataLoaded]);

  useEffect(() => {
    if (!isDataLoaded) return;
    if (users === lastSyncedUsersRef.current) return;

    const clean = deduplicateUsers(users);
    lastSyncedUsersRef.current = clean;
    saveStoredUsers(clean);
    syncUsersToCloud(clean, getDeletedUsernames()).catch(() => {});
  }, [users, isDataLoaded]);

  // User Active Kabupaten and Data Scoping
  const userActiveKab = currentUser?.activeKabupaten || 'Kabupaten Karawang';
  const isSuperAdminOrMulti =
    currentUser?.role === 'super_admin' ||
    currentUser?.assignedKabupaten?.includes('ALL') ||
    (currentUser?.assignedKabupaten && currentUser.assignedKabupaten.length > 1);

  // Scoped Data by Kabupaten according to user access rights
  const scopedRecords = useMemo(() => {
    if (!currentUser || userActiveKab === 'ALL') {
      return records;
    }
    return records.filter(
      (r) => (r.kabupaten || '').trim().toLowerCase() === userActiveKab.toLowerCase()
    );
  }, [records, currentUser, userActiveKab]);

  const scopedKartuTaniRecords = useMemo(() => {
    if (!currentUser || userActiveKab === 'ALL') {
      return kartuTaniRecords;
    }
    return kartuTaniRecords.filter(
      (r) => (r.kabupaten || '').trim().toLowerCase() === userActiveKab.toLowerCase()
    );
  }, [kartuTaniRecords, currentUser, userActiveKab]);

  const scopedIpubersRecords = useMemo(() => {
    if (!currentUser || userActiveKab === 'ALL') {
      return ipubersRecords;
    }
    return ipubersRecords.filter(
      (r) => (r.kabupaten || '').trim().toLowerCase() === userActiveKab.toLowerCase()
    );
  }, [ipubersRecords, currentUser, userActiveKab]);

  const scopedRegisteredWilayah = useMemo(() => {
    if (!currentUser || userActiveKab === 'ALL') {
      return registeredWilayah;
    }
    return registeredWilayah.filter(
      (w) => w.namaKabupaten.trim().toLowerCase() === userActiveKab.toLowerCase()
    );
  }, [registeredWilayah, currentUser, userActiveKab]);

  // Aggregated analytics engine based strictly on scopedRecords
  const { farmers, byNikMap, stats } = useMemo(() => {
    return aggregateFarmers(scopedRecords);
  }, [scopedRecords]);

  // Hierarchy of Wilayah (includes registered kecamatan in current scoped kabupaten)
  const hierarchy = useMemo(() => {
    return getWilayahHierarchy(scopedRecords, farmers, scopedRegisteredWilayah);
  }, [scopedRecords, farmers, scopedRegisteredWilayah]);

  // Auto-align activeKabupaten for Super Admin / Multi-Kabupaten if current filter hides existing cloud data
  useEffect(() => {
    if (!currentUser || !isSuperAdminOrMulti) return;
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
    isSuperAdminOrMulti,
    userActiveKab,
    scopedRecords.length,
    scopedRegisteredWilayah.length,
    records.length,
    registeredWilayah.length,
  ]);

  // Keep selectedKabupaten and selectedKecamatan in sync if current values don't exist
  useEffect(() => {
    if (hierarchy.length > 0) {
      const kabExists = hierarchy.find(
        (g) => g.namaKabupaten.toLowerCase() === selectedKabupaten.toLowerCase()
      );
      if (!kabExists) {
        setSelectedKabupaten(hierarchy[0].namaKabupaten);
        if (hierarchy[0].kecamatanList.length > 0) {
          setSelectedKecamatan(hierarchy[0].kecamatanList[0].namaKecamatan);
        }
      } else {
        const kecExists = kabExists.kecamatanList.find(
          (k) => k.namaKecamatan.toLowerCase() === selectedKecamatan.toLowerCase()
        );
        if (!kecExists && kabExists.kecamatanList.length > 0) {
          setSelectedKecamatan(kabExists.kecamatanList[0].namaKecamatan);
        }
      }
    } else if (userActiveKab && userActiveKab !== 'ALL') {
      setSelectedKabupaten(userActiveKab);
    }
  }, [hierarchy, selectedKabupaten, selectedKecamatan, userActiveKab]);

  // Switcher handler for multi-kabupaten / super admin
  const handleChangeActiveKabupaten = (newKab: string) => {
    if (!currentUser) return;
    const updatedUser: UserAccount = { ...currentUser, activeKabupaten: newKab };
    setCurrentUser(updatedUser);
    setStoredSession(updatedUser);
    if (newKab !== 'ALL') {
      setSelectedKabupaten(newKab);
    }
    showToast(`Wilayah kerja dialihkan ke: ${newKab}`);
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
    if (
      currentUser &&
      isSuperAdminOrMulti &&
      userActiveKab !== 'ALL' &&
      userActiveKab.trim().toLowerCase() !== kab.trim().toLowerCase()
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

  // Add New Kecamatan Handler: updates LocalStorage and Firestore automatically
  const handleAddKecamatan = (kab: string, kec: string) => {
    if (
      currentUser &&
      isSuperAdminOrMulti &&
      userActiveKab !== 'ALL' &&
      userActiveKab.trim().toLowerCase() !== kab.trim().toLowerCase()
    ) {
      const updatedUser: UserAccount = { ...currentUser, activeKabupaten: 'ALL' };
      setCurrentUser(updatedUser);
      setStoredSession(updatedUser);
    }
    const updatedWilayahList = addRegisteredKecamatan(kab, kec);
    setRegisteredWilayah(updatedWilayahList);
    setSelectedKabupaten(kab);
    setSelectedKecamatan(kec);
    setActiveTab('wilayah_kecamatan');
    setKecamatanSubTab('dashboard');
    showToast(`Kecamatan ${kec} (${kab}) berhasil ditambahkan dan disinkronkan ke Cloud!`);
  };

  // Request to delete a Kecamatan (opens confirmation modal with accurate stats)
  const handleRequestDeleteKecamatan = (kab: string, kec: string) => {
    const cleanKab = kab.trim().toLowerCase();
    const cleanKec = kec.trim().toLowerCase();

    const matchingRecords = records.filter(
      (r) =>
        (r.kabupaten || '').trim().toLowerCase() === cleanKab &&
        (r.kecamatan || '').trim().toLowerCase() === cleanKec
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
    const cleanKab = kab.trim().toLowerCase();

    const targetKab = hierarchy.find(
      (h) => h.namaKabupaten.trim().toLowerCase() === cleanKab
    );

    const matchingRecords = records.filter(
      (r) => (r.kabupaten || '').trim().toLowerCase() === cleanKab
    );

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
      // 1. Remove from registeredWilayah and localStorage
      const updatedWilayah = removeRegisteredKecamatan(kabupaten, kecamatan);
      setRegisteredWilayah(updatedWilayah);

      // 2. Remove matching farmer records
      const cleanKab = kabupaten.trim().toLowerCase();
      const cleanKec = kecamatan.trim().toLowerCase();
      const remainingRecords = records.filter(
        (r) =>
          !(
            (r.kabupaten || '').trim().toLowerCase() === cleanKab &&
            (r.kecamatan || '').trim().toLowerCase() === cleanKec
          )
      );
      setRecords(remainingRecords);

      // 3. Selection adjustment if the user was currently looking at this kecamatan
      if (
        selectedKabupaten.trim().toLowerCase() === cleanKab &&
        selectedKecamatan.trim().toLowerCase() === cleanKec
      ) {
        const remainingKecInKab = updatedWilayah
          .filter((w) => w.namaKabupaten.trim().toLowerCase() === cleanKab)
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

      showToast(`Kecamatan ${kecamatan} (${kabupaten}) berhasil dihapus dari sistem.`);
    } else if (type === 'kabupaten') {
      // 1. Remove all kecamatan under this kabupaten from registeredWilayah and localStorage
      const cleanKab = kabupaten.trim().toLowerCase();
      const updatedWilayah = removeRegisteredKabupaten(kabupaten);
      setRegisteredWilayah(updatedWilayah);

      // 2. Remove all records with this kabupaten
      const remainingRecords = records.filter(
        (r) => (r.kabupaten || '').trim().toLowerCase() !== cleanKab
      );
      setRecords(remainingRecords);

      // 3. Selection adjustment if the user was looking at this kabupaten
      if (selectedKabupaten.trim().toLowerCase() === cleanKab) {
        if (updatedWilayah.length > 0) {
          setSelectedKabupaten(updatedWilayah[0].namaKabupaten);
          setSelectedKecamatan(updatedWilayah[0].namaKecamatan);
        } else {
          setActiveTab('dashboard');
        }
      }

      showToast(`Kabupaten ${kabupaten} beserta seluruh kecamatannya berhasil dihapus dari sistem.`);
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

    if (cleanRecord.kabupaten && cleanRecord.kecamatan) {
      const updatedList = addRegisteredKecamatan(cleanRecord.kabupaten, cleanRecord.kecamatan);
      setRegisteredWilayah(updatedList);
    }

    setRecords((prev) => {
      const exists = prev.findIndex((r) => r.id === cleanRecord.id);
      if (exists !== -1) {
        const updated = [...prev];
        updated[exists] = cleanRecord;
        return updated;
      }
      return [cleanRecord, ...prev];
    });
    showToast(`Data petani ${cleanRecord.namaPetani} (${targetKab}) berhasil disimpan & disinkronkan!`);
  };

  const handleDeleteRecord = (id: string) => {
    const target = scopedRecords.find((r) => r.id === id);
    if (!target) return;
    if (
      window.confirm(
        `Apakah Anda yakin ingin menghapus data petani: ${target?.namaPetani || 'ini'}?`
      )
    ) {
      setRecords((prev) => prev.filter((r) => r.id !== id));
      showToast('Baris data berhasil dihapus & disinkronkan ke Cloud.');
    }
  };

  const handleResetSample = () => {
    if (
      window.confirm(
        'Muat ulang data percontohan e-RDKK standar? Seluruh data tersimpan di LocalStorage dan Cloud akan diperbarui.'
      )
    ) {
      setDatabaseClearedFlag(false);
      setRecords(INITIAL_SAMPLE_PETANI);
      setSelectedFarmer(null);
      saveStoredMasterRecords(INITIAL_SAMPLE_PETANI);
      saveMasterRecordsToDB(INITIAL_SAMPLE_PETANI);
      showToast('Data percontohan berhasil dimuat ulang & disinkronkan ke Cloud!');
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

    showToast(`Memulai sinkronisasi cepat ${processed.length} data ke Cloud...`);

    // Register all imported kecamatan so none are lost
    processed.forEach((r) => {
      if (r.kabupaten && r.kecamatan) {
        addRegisteredKecamatan(r.kabupaten, r.kecamatan);
      }
    });
    const updatedWilayah = getStoredWilayahList();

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
        userActiveKab.trim().toLowerCase() !== firstKab.toLowerCase()
      ) {
        const updatedUser: UserAccount = { ...currentUser, activeKabupaten: 'ALL' };
        setCurrentUser(updatedUser);
        setStoredSession(updatedUser);
      }
    }

    let finalRecordsList: PetaniRecord[] = [];
    if (replaceMode) {
      if (!isSuperAdminOrMulti && userActiveKab && userActiveKab !== 'ALL') {
        const cleanActive = userActiveKab.trim().toLowerCase();
        finalRecordsList = [
          ...records.filter((r) => (r.kabupaten || '').trim().toLowerCase() !== cleanActive),
          ...processed,
        ];
      } else {
        finalRecordsList = processed;
      }
    } else {
      finalRecordsList = [...processed, ...records];
    }

    // Update refs and local storage immediately
    lastSyncedWilayahRef.current = updatedWilayah;
    lastSyncedRecordsRef.current = finalRecordsList;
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

    lastSyncedWilayahRef.current = updatedWilayah;
    lastSyncedRecordsRef.current = finalRecordsList;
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

  // Master Desa handlers
  const handleAddDesa = (entry: RegisteredDesa) => {
    const updated = addRegisteredDesa(entry);
    setRegisteredDesa(updated);
    showToast(`Desa ${entry.namaDesa} (${entry.kodeDesa}) berhasil didaftarkan & disinkronkan!`);
  };

  const handleRemoveDesa = (kodeDesa: string, kabupaten?: string) => {
    const updated = removeRegisteredDesa(kodeDesa, kabupaten);
    setRegisteredDesa(updated);
    showToast(`Kode Desa ${kodeDesa} berhasil dihapus dari Master Desa.`);
  };

  const handleSaveDesaList = (list: RegisteredDesa[]) => {
    setRegisteredDesa(list);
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
      const cleanActive = userActiveKab.trim().toLowerCase();
      if (clearMaster) {
        nextRecords = records.filter(
          (r) => (r.kabupaten || '').trim().toLowerCase() !== cleanActive
        );
        setSelectedFarmer(null);
      }
      if (clearKartuTani) {
        nextKt = kartuTaniRecords.filter(
          (r) => (r.kabupaten || '').trim().toLowerCase() !== cleanActive
        );
      }
      if (clearIpubers) {
        nextIp = ipubersRecords.filter(
          (r) => (r.kabupaten || '').trim().toLowerCase() !== cleanActive
        );
      }
      if (clearWilayah) {
        nextWilayah = registeredWilayah.filter(
          (w) => w.namaKabupaten.trim().toLowerCase() !== cleanActive
        );
        nextDesa = registeredDesa.filter(
          (d) => d.namaKabupaten.trim().toLowerCase() !== cleanActive
        );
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

    lastSyncedRecordsRef.current = nextRecords;
    lastSyncedKartuTaniRef.current = nextKt;
    lastSyncedIpubersRef.current = nextIp;
    lastSyncedWilayahRef.current = nextWilayah;
    lastSyncedDesaRef.current = nextDesa;

    setRecords(nextRecords);
    saveStoredMasterRecords(nextRecords);
    saveMasterRecordsToDB(nextRecords).catch(() => {});

    setKartuTaniRecords(nextKt);
    saveStoredTransaksiKartuTani(nextKt);

    setIpubersRecords(nextIp);
    saveStoredTransaksiIpubers(nextIp);

    setRegisteredWilayah(nextWilayah);
    saveStoredWilayahList(nextWilayah);

    setRegisteredDesa(nextDesa);
    saveStoredDesaList(nextDesa);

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
    setUsers((prev) => {
      const idx = prev.findIndex(
        (u) =>
          u.id === user.id ||
          u.username.trim().toLowerCase() === user.username.trim().toLowerCase()
      );
      let updated: UserAccount[];
      if (idx !== -1) {
        updated = [...prev];
        updated[idx] = user;
      } else {
        updated = [user, ...prev];
      }
      const clean = deduplicateUsers(updated);
      saveStoredUsers(clean);
      if (
        currentUser?.id === user.id ||
        currentUser?.username?.toLowerCase() === user.username.toLowerCase()
      ) {
        setCurrentUser(user);
        setStoredSession(user);
      }
      return clean;
    });
  };

  const handleDeleteUser = (userId: string, username?: string) => {
    const targetUsername = username || users.find((u) => u.id === userId)?.username;
    if (targetUsername) {
      recordDeletedUsername(targetUsername);
    }

    setUsers((prev) => {
      const foundInPrev = prev.find((u) => u.id === userId);
      if (foundInPrev?.username) {
        recordDeletedUsername(foundInPrev.username);
      }

      const cleanTargetUser = targetUsername
        ? targetUsername.trim().toLowerCase()
        : foundInPrev?.username
        ? foundInPrev.username.trim().toLowerCase()
        : '';

      const updated = prev.filter(
        (u) =>
          u.id !== userId &&
          (!cleanTargetUser || u.username.trim().toLowerCase() !== cleanTargetUser)
      );
      const clean = deduplicateUsers(updated);
      saveStoredUsers(clean);
      return clean;
    });
  };

  const handleResetDefaultUsers = () => {
    const deletedUsernames = getDeletedUsernames();
    setUsers((prev) => {
      // 1. Keep existing active users and their configured permissions
      const activeExisting = prev.filter(
        (u) => !deletedUsernames.includes(u.username.trim().toLowerCase())
      );

      // 2. Add default users ONLY if they are NOT in deletedUsernames and NOT already existing
      const existingUsernames = new Set(activeExisting.map((u) => u.username.trim().toLowerCase()));
      const availableDefaults = DEFAULT_USERS.filter(
        (def) =>
          !deletedUsernames.includes(def.username.trim().toLowerCase()) &&
          !existingUsernames.has(def.username.trim().toLowerCase())
      );

      const merged = deduplicateUsers([...activeExisting, ...availableDefaults]);
      saveStoredUsers(merged);
      return merged;
    });
    showToast('Hak akses & pengguna disinkronkan. Akun yang telah dihapus tidak dipulihkan.');
  };

  const handleBatchSaveUsers = (newUsers: UserAccount[]) => {
    const clean = deduplicateUsers(newUsers);
    setUsers(clean);
    saveStoredUsers(clean);
    if (currentUser) {
      const match = clean.find((u) => u.id === currentUser.id);
      if (match) {
        setCurrentUser(match);
        setStoredSession(match);
      }
    }
  };

  // Wilayah options for modals & filters
  const knownKabupatens = useMemo(() => getAllKnownKabupatenList(), [registeredWilayah, records]);
  const kabupatenOptions = useMemo(() => {
    if (userActiveKab && userActiveKab !== 'ALL') {
      return [userActiveKab];
    }
    return hierarchy.length > 0 ? hierarchy.map((h) => h.namaKabupaten) : knownKabupatens;
  }, [hierarchy, userActiveKab, knownKabupatens]);

  const kecamatanOptions = useMemo(() => {
    const selected = hierarchy.find(
      (h) => h.namaKabupaten.toLowerCase() === selectedKabupaten.toLowerCase()
    );
    return selected
      ? selected.kecamatanList.map((k) => k.namaKecamatan)
      : hierarchy.flatMap((h) => h.kecamatanList.map((k) => k.namaKecamatan));
  }, [hierarchy, selectedKabupaten]);

  // Handlers for Transaksi Kartu Tani
  const handleSaveKartuTani = (record: TransaksiKartuTani) => {
    const targetKab =
      userActiveKab && userActiveKab !== 'ALL' ? userActiveKab : record.kabupaten || selectedKabupaten;
    const cleanRecord: TransaksiKartuTani = { ...record, kabupaten: targetKab };

    setKartuTaniRecords((prev) => {
      const idx = prev.findIndex((r) => r.id === cleanRecord.id);
      const next =
        idx >= 0 ? prev.map((r) => (r.id === cleanRecord.id ? cleanRecord : r)) : [cleanRecord, ...prev];
      saveStoredTransaksiKartuTani(next);
      return next;
    });
    showToast('Transaksi Kartu Tani berhasil disimpan & disinkronkan!');
  };

  const handleDeleteKartuTani = (id: string) => {
    setKartuTaniRecords((prev) => {
      const next = prev.filter((r) => r.id !== id);
      saveStoredTransaksiKartuTani(next);
      return next;
    });
  };

  const handleBulkDeleteKartuTani = (ids: string[]) => {
    const idSet = new Set(ids);
    setKartuTaniRecords((prev) => {
      const next = prev.filter((r) => !idSet.has(r.id));
      saveStoredTransaksiKartuTani(next);
      return next;
    });
    showToast(`${ids.length} data Transaksi Kartu Tani berhasil dihapus!`);
  };

  const handleImportKartuTani = (
    newRecords: TransaksiKartuTani[],
    mode: 'upsert' | 'replace_all' = 'upsert'
  ) => {
    const processed = newRecords.map((r) => {
      if (!isSuperAdminOrMulti && userActiveKab && userActiveKab !== 'ALL') {
        return { ...r, kabupaten: userActiveKab };
      }
      return r;
    });
    setKartuTaniRecords((prev) => {
      const next = mergeTransaksiKartuTani(prev, processed, mode);
      saveStoredTransaksiKartuTani(next);
      return next;
    });
  };

  // Handlers for Transaksi i-Pubers
  const handleSaveIpubers = (record: TransaksiIpubers) => {
    const targetKab =
      userActiveKab && userActiveKab !== 'ALL' ? userActiveKab : record.kabupaten || selectedKabupaten;
    const cleanRecord: TransaksiIpubers = { ...record, kabupaten: targetKab };

    setIpubersRecords((prev) => {
      const idx = prev.findIndex((r) => r.id === cleanRecord.id);
      const next =
        idx >= 0 ? prev.map((r) => (r.id === cleanRecord.id ? cleanRecord : r)) : [cleanRecord, ...prev];
      saveStoredTransaksiIpubers(next);
      return next;
    });
    showToast('Transaksi i-Pubers berhasil disimpan & disinkronkan!');
  };

  const handleDeleteIpubers = (id: string) => {
    setIpubersRecords((prev) => {
      const next = prev.filter((r) => r.id !== id);
      saveStoredTransaksiIpubers(next);
      return next;
    });
  };

  const handleBulkDeleteIpubers = (ids: string[]) => {
    const idSet = new Set(ids);
    setIpubersRecords((prev) => {
      const next = prev.filter((r) => !idSet.has(r.id));
      saveStoredTransaksiIpubers(next);
      return next;
    });
    showToast(`${ids.length} data Transaksi i-Pubers berhasil dihapus!`);
  };

  const handleImportIpubers = (
    newRecords: TransaksiIpubers[],
    mode: 'upsert' | 'replace_all' = 'upsert'
  ) => {
    const processed = newRecords.map((r) => {
      if (!isSuperAdminOrMulti && userActiveKab && userActiveKab !== 'ALL') {
        return { ...r, kabupaten: userActiveKab };
      }
      return r;
    });
    setIpubersRecords((prev) => {
      const next = mergeTransaksiIpubers(prev, processed, mode);
      saveStoredTransaksiIpubers(next);
      return next;
    });
  };

  // Authentication handlers
  const handleLoginSuccess = (user: UserAccount) => {
    setCurrentUser(user);
    if (user.activeKabupaten && user.activeKabupaten !== 'ALL') {
      setSelectedKabupaten(user.activeKabupaten);
    }
    showToast(`Selamat datang, ${user.namaLengkap}! Akses: ${user.activeKabupaten || 'Semua Wilayah'}`);
  };

  const handleLogout = () => {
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

  // If not authenticated, render Login Page (while real-time Firestore -> LocalStorage sync runs in background!)
  if (!currentUser) {
    return (
      <LoginPage
        onLoginSuccess={handleLoginSuccess}
        availableKabupatens={knownKabupatens}
        isSyncing={isSyncing}
        isCloudConnected={isCloudConnected}
        totalCloudRecords={records.length}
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
          availableKabupatens={knownKabupatens}
          onPullCloudData={pullDataFromCloud}
          isSyncing={isSyncing}
        />

        {/* Main Content Area */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 space-y-6">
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
              onOpenImport={() => setIsImportOpen(true)}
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
          {activeTab === 'users_management' && (
            <UsersManagementView
              users={users}
              currentUser={currentUser}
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
              registeredWilayah={registeredWilayah}
              registeredDesa={registeredDesa}
              onAddDesa={handleAddDesa}
              onRemoveDesa={handleRemoveDesa}
              onSaveDesaList={handleSaveDesaList}
              allRecords={records}
              scopedRecords={scopedRecords}
              allKartuTani={kartuTaniRecords}
              allIpubers={ipubersRecords}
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
          {activeTab === 'database_management' && (
            <DatabaseManagementView
              records={records}
              users={users}
              currentUser={currentUser}
              registeredWilayah={registeredWilayah}
              kartuTaniCount={kartuTaniRecords.length}
              ipubersCount={ipubersRecords.length}
              kartuTaniRecords={kartuTaniRecords}
              ipubersRecords={ipubersRecords}
              onRestoreRecords={handleRestoreRecords}
              onClearDatabase={handleClearDatabase}
              onResetSampleData={handleResetSample}
              showToast={showToast}
              onPullCloudData={pullDataFromCloud}
              isSyncing={isSyncing}
              onPushCloudData={pushAllDataToCloud}
              isPushing={isPushing}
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
              Monitoring Pupuk (Admin PUD) &bull; Pengguna Aktif: @{currentUser.username} &bull; LocalStorage Aktif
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
        isLockedKabupaten={Boolean(userActiveKab && userActiveKab !== 'ALL')}
        onAddKecamatan={handleAddKecamatan}
      />

      {/* Add / Edit Farmer Record Modal */}
      <ModalFarmerForm
        isOpen={isFormOpen}
        initialData={editingRecord}
        prefilledKabupaten={
          userActiveKab && userActiveKab !== 'ALL'
            ? userActiveKab
            : prefilledWilayah?.kabupaten || selectedKabupaten
        }
        prefilledKecamatan={prefilledWilayah?.kecamatan || selectedKecamatan}
        isLockedKabupaten={Boolean(userActiveKab && userActiveKab !== 'ALL')}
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
        registeredWilayah={scopedRegisteredWilayah}
        registeredDesa={registeredDesa}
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
