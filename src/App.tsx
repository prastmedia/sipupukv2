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
} from './utils/auth';
import {
  saveMasterRecordsToDB,
  loadMasterRecordsFromDB,
  clearMasterRecordsFromDB,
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
  savePetaniRecordsBatch,
  saveSinglePetaniRecord,
  deletePetaniRecordDoc,
  clearPetaniRecordsCollection,
  clearPetaniRecordsByKabupaten,
  saveWilayahListFirestore,
  saveDesaListFirestore,
  clearCollectionFirestore,
  saveKartuTaniBatch,
  deleteKartuTaniDoc,
  saveIpubersBatch,
  deleteIpubersDoc,
  saveUsersBatch,
  deleteUserDoc,
  auth,
  fetchPetaniRecords,
  fetchWilayahList,
  fetchDesaList,
  fetchKartuTani,
  fetchIpubers,
  fetchUsers,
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
  // Authentication State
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

  // Database Purge on user request: Wipe all records, transactions, and registered wilayah while keeping Hak Akses & Pengguna intact
  useEffect(() => {
    const PURGE_INITIAL_DB_KEY = 'si_pupuk_initial_db_cleared_v3';
    if (localStorage.getItem(PURGE_INITIAL_DB_KEY) !== 'true') {
      localStorage.setItem(PURGE_INITIAL_DB_KEY, 'true');
      setDatabaseClearedFlag(true);
      setRecords([]);
      saveStoredMasterRecords([]);
      clearMasterRecordsFromDB();
      setRegisteredWilayah([]);
      saveStoredWilayahList([]);
      setKartuTaniRecords([]);
      saveStoredTransaksiKartuTani([]);
      setIpubersRecords([]);
      saveStoredTransaksiIpubers([]);
      setSelectedFarmer(null);
    }
  }, []);

  // Master Data records state (persisted to localStorage as primary & IndexedDB as high-quota store)
  const [records, setRecords] = useState<PetaniRecord[]>(() => {
    const fromLocalStorage = getStoredMasterRecords();
    if (fromLocalStorage !== null) {
      return fromLocalStorage;
    }
    return [];
  });
  const [isDataLoaded, setIsDataLoaded] = useState(false);

  // Registered Wilayah list (persisted in localStorage, guaranteeing newly added kecamatan are never lost)
  const [registeredWilayah, setRegisteredWilayah] = useState<RegisteredWilayah[]>(() =>
    getStoredWilayahList()
  );

  // Registered Desa list (persisted in localStorage & Firestore collection registered_desa)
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

  // Real-time bidirectional synchronization with Firebase Firestore (per-collection flags)
  const isRemotePetaniRef = useRef(false);
  const isRemoteWilayahRef = useRef(false);
  const isRemoteDesaRef = useRef(false);
  const isRemoteKartuTaniRef = useRef(false);
  const isRemoteIpubersRef = useRef(false);
  const isRemoteUsersRef = useRef(false);

  // Local write block protection flags to prevent partial updates from overriding state
  const isLocalWritingRef = useRef(false);
  const isLocalWritingKartuTaniRef = useRef(false);
  const isLocalWritingIpubersRef = useRef(false);

  // Keep track of previous states for comparison to support deletions
  const prevRecordsRef = useRef<PetaniRecord[]>([]);
  const prevWilayahRef = useRef<RegisteredWilayah[]>([]);
  const prevDesaRef = useRef<RegisteredDesa[]>([]);
  const prevKartuTaniRef = useRef<TransaksiKartuTani[]>([]);
  const prevIpubersRef = useRef<TransaksiIpubers[]>([]);
  const prevUsersRef = useRef<UserAccount[]>([]);

  const [isSyncing, setIsSyncing] = useState(false);

  const pullDataFromCloud = async () => {
    if (!currentUser) return;
    setIsSyncing(true);
    try {
      console.log('Pencadangan Cloud: Memulai penarikan data on-demand...');
      
      const [
        remoteRecords,
        remoteWilayah,
        remoteDesa,
        remoteKartuTani,
        remoteIpubers,
        remoteUsers
      ] = await Promise.all([
        fetchPetaniRecords(),
        fetchWilayahList(),
        fetchDesaList(),
        fetchKartuTani(),
        fetchIpubers(),
        fetchUsers()
      ]);

      const localRecords = getStoredMasterRecords() || [];
      const localWilayah = getStoredWilayahList() || [];
      const localDesa = getStoredDesaList() || [];
      const localKartuTani = getStoredTransaksiKartuTani() || [];
      const localIpubers = getStoredTransaksiIpubers() || [];

      // Overwrite local storage with remote database (Single Source of Truth) on login/sync
      const finalRecords = remoteRecords.length > 0 ? remoteRecords : localRecords;
      isRemotePetaniRef.current = true;
      setRecords(finalRecords);
      saveStoredMasterRecords(finalRecords);
      saveMasterRecordsToDB(finalRecords).catch(() => {});
      prevRecordsRef.current = finalRecords;

      const finalWilayah = remoteWilayah.length > 0 ? remoteWilayah : localWilayah;
      isRemoteWilayahRef.current = true;
      setRegisteredWilayah(finalWilayah);
      saveStoredWilayahList(finalWilayah);
      prevWilayahRef.current = finalWilayah;

      const finalDesa = remoteDesa.length > 0 ? remoteDesa : localDesa;
      isRemoteDesaRef.current = true;
      setRegisteredDesa(finalDesa);
      saveStoredDesaList(finalDesa);
      prevDesaRef.current = finalDesa;

      const finalKartuTani = remoteKartuTani.length > 0 ? remoteKartuTani : localKartuTani;
      isRemoteKartuTaniRef.current = true;
      setKartuTaniRecords(finalKartuTani);
      saveStoredTransaksiKartuTani(finalKartuTani);
      prevKartuTaniRef.current = finalKartuTani;

      const finalIpubers = remoteIpubers.length > 0 ? remoteIpubers : localIpubers;
      isRemoteIpubersRef.current = true;
      setIpubersRecords(finalIpubers);
      saveStoredTransaksiIpubers(finalIpubers);
      prevIpubersRef.current = finalIpubers;

      // Sync Users
      if (remoteUsers.length > 0) {
        isRemoteUsersRef.current = true;
        const deletedList = getDeletedUsernames();
        const clean = deduplicateUsers(remoteUsers).filter(
          (u) => !deletedList.includes(u.username.trim().toLowerCase())
        );
        setUsers(clean);
        saveStoredUsers(clean);
        prevUsersRef.current = clean;
      }

      setIsDataLoaded(true);
      showToast('Sinkronisasi cloud berhasil diselaraskan!');
    } catch (e) {
      console.error('Error on-demand syncing with cloud:', e);
      showToast('Gagal melakukan sinkronisasi cloud.');
    } finally {
      setIsSyncing(false);
    }
  };

  const [isPushing, setIsPushing] = useState(false);

  const pushAllDataToCloud = async () => {
    if (!currentUser) return;
    setIsPushing(true);
    try {
      console.log('Pencadangan Cloud: Mengunggah seluruh database lokal ke Firestore...');
      
      // 1. Save Petani Records
      await savePetaniRecordsBatch(records);
      
      // 2. Save Registered Wilayah
      await saveWilayahListFirestore(registeredWilayah);
      
      // 3. Save Registered Desa
      await saveDesaListFirestore(registeredDesa);
      
      // 4. Save Kartu Tani Records
      await saveKartuTaniBatch(kartuTaniRecords);
      
      // 5. Save i-Pubers Records
      await saveIpubersBatch(ipubersRecords);
      
      // 6. Save Users Accounts
      const clean = deduplicateUsers(users);
      await saveUsersBatch(clean);

      showToast('Seluruh database lokal berhasil diunggah dan dicadangkan di Cloud!');
    } catch (e) {
      console.error('Error uploading entire database to cloud:', e);
      showToast('Gagal mengunggah database ke cloud.');
    } finally {
      setIsPushing(false);
    }
  };

  useEffect(() => {
    if (!currentUser) {
      prevRecordsRef.current = [];
      prevWilayahRef.current = [];
      prevDesaRef.current = [];
      prevKartuTaniRef.current = [];
      prevIpubersRef.current = [];
      prevUsersRef.current = [];
      return;
    }

    testDatabaseConnection().catch(() => {});
    pullDataFromCloud();
  }, [currentUser]);

  // Automatic sync to LocalStorage, IndexedDB, and Firestore on local changes
  useEffect(() => {
    if (!isDataLoaded || !currentUser) return;
    if (isRemotePetaniRef.current) {
      isRemotePetaniRef.current = false;
      prevRecordsRef.current = records;
      return;
    }

    // Local changes (addition, update, deletion)
    // 1. Identify deletions
    const deleted = prevRecordsRef.current.filter(
      (p) => !records.some((c) => c.id === p.id)
    );
    if (deleted.length > 0) {
      isLocalWritingRef.current = true;
      Promise.all(deleted.map((r) => deletePetaniRecordDoc(r.id)))
        .catch(() => {})
        .finally(() => {
          setTimeout(() => {
            isLocalWritingRef.current = false;
          }, 1500);
        });
    }

    // 2. Identify additions or edits
    const upserted = records.filter((c) => {
      const prevMatch = prevRecordsRef.current.find((p) => p.id === c.id);
      if (!prevMatch) return true; // Added
      return JSON.stringify(prevMatch) !== JSON.stringify(c);
    });

    if (upserted.length > 0) {
      isLocalWritingRef.current = true;
      savePetaniRecordsBatch(upserted)
        .catch(() => {})
        .finally(() => {
          setTimeout(() => {
            isLocalWritingRef.current = false;
          }, 1500);
        });
    }

    saveStoredMasterRecords(records);
    saveMasterRecordsToDB(records).catch(() => {});
    prevRecordsRef.current = records;
  }, [records, isDataLoaded, currentUser]);

  useEffect(() => {
    if (!currentUser) return;
    if (isRemoteWilayahRef.current) {
      isRemoteWilayahRef.current = false;
      prevWilayahRef.current = registeredWilayah;
      return;
    }
    if (JSON.stringify(prevWilayahRef.current) !== JSON.stringify(registeredWilayah)) {
      saveStoredWilayahList(registeredWilayah);
      saveWilayahListFirestore(registeredWilayah).catch(() => {});
    }
    prevWilayahRef.current = registeredWilayah;
  }, [registeredWilayah, currentUser]);

  useEffect(() => {
    if (!currentUser) return;
    if (isRemoteDesaRef.current) {
      isRemoteDesaRef.current = false;
      prevDesaRef.current = registeredDesa;
      return;
    }
    if (JSON.stringify(prevDesaRef.current) !== JSON.stringify(registeredDesa)) {
      saveStoredDesaList(registeredDesa);
      saveDesaListFirestore(registeredDesa).catch(() => {});
    }
    prevDesaRef.current = registeredDesa;
  }, [registeredDesa, currentUser]);

  useEffect(() => {
    if (!currentUser) return;
    if (isRemoteKartuTaniRef.current) {
      isRemoteKartuTaniRef.current = false;
      prevKartuTaniRef.current = kartuTaniRecords;
      return;
    }

    // Local changes (addition, update, deletion)
    // 1. Identify deletions
    const deleted = prevKartuTaniRef.current.filter(
      (p) => !kartuTaniRecords.some((c) => c.id === p.id)
    );
    if (deleted.length > 0) {
      isLocalWritingKartuTaniRef.current = true;
      Promise.all(deleted.map((r) => deleteKartuTaniDoc(r.id)))
        .catch(() => {})
        .finally(() => {
          setTimeout(() => {
            isLocalWritingKartuTaniRef.current = false;
          }, 1500);
        });
    }

    // 2. Identify additions or edits
    const upserted = kartuTaniRecords.filter((c) => {
      const prevMatch = prevKartuTaniRef.current.find((p) => p.id === c.id);
      if (!prevMatch) return true;
      return JSON.stringify(prevMatch) !== JSON.stringify(c);
    });

    if (upserted.length > 0) {
      isLocalWritingKartuTaniRef.current = true;
      saveKartuTaniBatch(upserted)
        .catch(() => {})
        .finally(() => {
          setTimeout(() => {
            isLocalWritingKartuTaniRef.current = false;
          }, 1500);
        });
    }

    saveStoredTransaksiKartuTani(kartuTaniRecords);
    prevKartuTaniRef.current = kartuTaniRecords;
  }, [kartuTaniRecords, currentUser]);

  useEffect(() => {
    if (!currentUser) return;
    if (isRemoteIpubersRef.current) {
      isRemoteIpubersRef.current = false;
      prevIpubersRef.current = ipubersRecords;
      return;
    }

    // Local changes (addition, update, deletion)
    // 1. Identify deletions
    const deleted = prevIpubersRef.current.filter(
      (p) => !ipubersRecords.some((c) => c.id === p.id)
    );
    if (deleted.length > 0) {
      isLocalWritingIpubersRef.current = true;
      Promise.all(deleted.map((r) => deleteIpubersDoc(r.id)))
        .catch(() => {})
        .finally(() => {
          setTimeout(() => {
            isLocalWritingIpubersRef.current = false;
          }, 1500);
        });
    }

    // 2. Identify additions or edits
    const upserted = ipubersRecords.filter((c) => {
      const prevMatch = prevIpubersRef.current.find((p) => p.id === c.id);
      if (!prevMatch) return true;
      return JSON.stringify(prevMatch) !== JSON.stringify(c);
    });

    if (upserted.length > 0) {
      isLocalWritingIpubersRef.current = true;
      saveIpubersBatch(upserted)
        .catch(() => {})
        .finally(() => {
          setTimeout(() => {
            isLocalWritingIpubersRef.current = false;
          }, 1500);
        });
    }

    saveStoredTransaksiIpubers(ipubersRecords);
    prevIpubersRef.current = ipubersRecords;
  }, [ipubersRecords, currentUser]);

  useEffect(() => {
    if (!currentUser) return;
    if (isRemoteUsersRef.current) {
      isRemoteUsersRef.current = false;
      prevUsersRef.current = users;
      return;
    }

    // Local changes (addition, update, deletion)
    // 1. Identify deletions
    const deleted = prevUsersRef.current.filter(
      (p) => !users.some((c) => c.id === p.id)
    );
    if (deleted.length > 0) {
      deleted.forEach((r) => {
        deleteUserDoc(r.id, r.username).catch(() => {});
      });
    }

    // 2. Identify additions or edits
    const upserted = users.filter((c) => {
      const prevMatch = prevUsersRef.current.find((p) => p.id === c.id);
      if (!prevMatch) return true;
      return JSON.stringify(prevMatch) !== JSON.stringify(c);
    });

    if (upserted.length > 0) {
      const cleanUpserted = deduplicateUsers(upserted);
      saveUsersBatch(cleanUpserted).catch(() => {});
    }

    const clean = deduplicateUsers(users);
    saveStoredUsers(clean);
    prevUsersRef.current = clean;
  }, [users, currentUser]);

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
    setSelectedKabupaten(kab);
    setSelectedKecamatan(kec);
    setActiveTab('wilayah_kecamatan');
    setKecamatanSubTab(subTab);
  };

  // Add New Kecamatan Handler: updates LocalStorage and state without losing ANY existing data
  const handleAddKecamatan = (kab: string, kec: string) => {
    const updatedWilayahList = addRegisteredKecamatan(kab, kec);
    setRegisteredWilayah(updatedWilayahList);
    setSelectedKabupaten(kab);
    setSelectedKecamatan(kec);
    setActiveTab('wilayah_kecamatan');
    setKecamatanSubTab('dashboard');
    showToast(`Kecamatan ${kec} (${kab}) berhasil ditambahkan dan disimpan di LocalStorage!`);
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
      userActiveKab && userActiveKab !== 'ALL'
        ? userActiveKab
        : newOrUpdated.kabupaten || selectedKabupaten || 'Kabupaten Karawang';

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
    showToast(`Data petani ${cleanRecord.namaPetani} (${targetKab}) berhasil disimpan ke LocalStorage!`);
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
      deletePetaniRecordDoc(id).catch(() => {});
      showToast('Baris data berhasil dihapus.');
    }
  };

  const handleResetSample = () => {
    if (
      window.confirm(
        'Muat ulang data percontohan e-RDKK standar? Seluruh data tersimpan di LocalStorage akan diperbarui.'
      )
    ) {
      setDatabaseClearedFlag(false);
      setRecords(INITIAL_SAMPLE_PETANI);
      setSelectedFarmer(null);
      saveStoredMasterRecords(INITIAL_SAMPLE_PETANI);
      saveMasterRecordsToDB(INITIAL_SAMPLE_PETANI);
      showToast('Data percontohan berhasil dimuat ulang ke LocalStorage!');
    }
  };

  const handleImportComplete = async (imported: PetaniRecord[], replaceMode: boolean) => {
    setDatabaseClearedFlag(false);
    const processed = imported.map((r) => {
      if (userActiveKab && userActiveKab !== 'ALL') {
        return { ...r, kabupaten: userActiveKab };
      }
      return r;
    });

    showToast(`Memulai sinkronisasi cepat ${processed.length} data ke Cloud...`);

    // Register all imported kecamatan so none are lost
    processed.forEach((r) => {
      if (r.kabupaten && r.kecamatan) {
        addRegisteredKecamatan(r.kabupaten, r.kecamatan);
      }
    });
    const updatedWilayah = getStoredWilayahList();
    setRegisteredWilayah(updatedWilayah);

    let finalRecordsList: PetaniRecord[] = [];
    if (replaceMode) {
      if (userActiveKab && userActiveKab !== 'ALL') {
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

    // Bypass slow local-change comparison useEffect hook
    isRemotePetaniRef.current = true;
    setRecords(finalRecordsList);
    saveStoredMasterRecords(finalRecordsList);
    saveMasterRecordsToDB(finalRecordsList).catch(() => {});
    prevRecordsRef.current = finalRecordsList;

    // Direct, fast, automatic upload to Firestore
    try {
      isLocalWritingRef.current = true;
      
      // Upload Registered Wilayah List
      await saveWilayahListFirestore(updatedWilayah);

      if (replaceMode) {
        if (userActiveKab && userActiveKab !== 'ALL') {
          await clearPetaniRecordsByKabupaten(userActiveKab);
        } else {
          await clearCollectionFirestore('petani_records');
        }
      }

      // Upload imported records
      await savePetaniRecordsBatch(processed);
      showToast(`Otomatisasi Cloud: Sukses mensinkronisasi ${processed.length} data ke Firebase!`);
    } catch (e) {
      console.error("Direct import sync error:", e);
      showToast("Gagal melakukan otomatisasi sinkronisasi ke Firebase.");
    } finally {
      setTimeout(() => {
        isLocalWritingRef.current = false;
      }, 1000);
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
    setRegisteredWilayah(updatedWilayah);

    let finalRecordsList: PetaniRecord[] = [];
    if (replaceMode) {
      finalRecordsList = restored;
      setSelectedFarmer(null);
    } else {
      finalRecordsList = [...restored, ...records];
    }

    // Bypass slow local-change comparison hook
    isRemotePetaniRef.current = true;
    setRecords(finalRecordsList);
    saveStoredMasterRecords(finalRecordsList);
    saveMasterRecordsToDB(finalRecordsList).catch(() => {});
    prevRecordsRef.current = finalRecordsList;

    try {
      isLocalWritingRef.current = true;
      await saveWilayahListFirestore(updatedWilayah);
      if (replaceMode) {
        await clearCollectionFirestore('petani_records');
      }
      await savePetaniRecordsBatch(restored);
      showToast('Otomatisasi Cloud: Sukses memulihkan & mensinkronisasi data ke Firebase!');
    } catch (e) {
      console.error("Restore sync error:", e);
      showToast("Gagal mensinkronisasi data pulihan ke Firebase.");
    } finally {
      setTimeout(() => {
        isLocalWritingRef.current = false;
      }, 1000);
    }
  };

  // Master Desa handlers
  const handleAddDesa = (entry: RegisteredDesa) => {
    const updated = addRegisteredDesa(entry);
    setRegisteredDesa(updated);
    saveStoredDesaList(updated);
    saveDesaListFirestore(updated).catch(() => {});
    showToast(`Desa ${entry.namaDesa} (${entry.kodeDesa}) berhasil didaftarkan!`);
  };

  const handleRemoveDesa = (kodeDesa: string, kabupaten?: string) => {
    const updated = removeRegisteredDesa(kodeDesa, kabupaten);
    setRegisteredDesa(updated);
    saveStoredDesaList(updated);
    saveDesaListFirestore(updated).catch(() => {});
    showToast(`Kode Desa ${kodeDesa} berhasil dihapus dari Master Desa.`);
  };

  const handleSaveDesaList = (list: RegisteredDesa[]) => {
    setRegisteredDesa(list);
    saveStoredDesaList(list);
    saveDesaListFirestore(list).catch(() => {});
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

    if (userActiveKab && userActiveKab !== 'ALL') {
      const cleanActive = userActiveKab.trim().toLowerCase();
      if (clearMaster) {
        setRecords((prev) => {
          const next = prev.filter((r) => (r.kabupaten || '').trim().toLowerCase() !== cleanActive);
          saveStoredMasterRecords(next);
          return next;
        });
        setSelectedFarmer(null);
        clearPetaniRecordsCollection(records).catch(() => {});
      }
      if (clearKartuTani) {
        setKartuTaniRecords((prev) => {
          const next = prev.filter(
            (r) => (r.kabupaten || '').trim().toLowerCase() !== cleanActive
          );
          saveStoredTransaksiKartuTani(next);
          return next;
        });
      }
      if (clearIpubers) {
        setIpubersRecords((prev) => {
          const next = prev.filter(
            (r) => (r.kabupaten || '').trim().toLowerCase() !== cleanActive
          );
          saveStoredTransaksiIpubers(next);
          return next;
        });
      }
      if (clearWilayah) {
        setRegisteredWilayah((prev) => {
          const next = prev.filter((w) => w.namaKabupaten.trim().toLowerCase() !== cleanActive);
          saveStoredWilayahList(next);
          return next;
        });
        setRegisteredDesa((prev) => {
          const next = prev.filter((d) => d.namaKabupaten.trim().toLowerCase() !== cleanActive);
          saveStoredDesaList(next);
          return next;
        });
      }
      showToast(`Database ${userActiveKab} (termasuk wilayah & desa) berhasil dikosongkan. Hak Akses & Pengguna tetap dipertahankan.`);
    } else {
      if (clearMaster) {
        setRecords([]);
        setSelectedFarmer(null);
        saveStoredMasterRecords([]);
        clearMasterRecordsFromDB();
        clearCollectionFirestore('petani_records').catch(() => {});
      }

      if (clearKartuTani) {
        setKartuTaniRecords([]);
        saveStoredTransaksiKartuTani([]);
        clearCollectionFirestore('transaksi_kartu_tani').catch(() => {});
      }

      if (clearIpubers) {
        setIpubersRecords([]);
        saveStoredTransaksiIpubers([]);
        clearCollectionFirestore('transaksi_ipubers').catch(() => {});
      }

      if (clearWilayah) {
        setRegisteredWilayah([]);
        saveStoredWilayahList([]);
        setRegisteredDesa([]);
        saveStoredDesaList([]);
        clearCollectionFirestore('registered_wilayah').catch(() => {});
        clearCollectionFirestore('registered_desa').catch(() => {});
      }

      showToast('Seluruh data master, transaksi, wilayah, dan desa berhasil dikosongkan. Hak Akses & Pengguna tetap dipertahankan.');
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
      saveUsersBatch(clean).catch(() => {});
      if (currentUser?.id === user.id || currentUser?.username?.toLowerCase() === user.username.toLowerCase()) {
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

      // Execute permanent delete in Firestore and sync batch
      deleteUserDoc(userId, targetUsername || foundInPrev?.username).catch(() => {});
      saveUsersBatch(clean).catch(() => {});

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
      saveUsersBatch(merged).catch(() => {});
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
    showToast('Transaksi Kartu Tani berhasil disimpan!');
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
      if (userActiveKab && userActiveKab !== 'ALL') {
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
    showToast('Transaksi i-Pubers berhasil disimpan!');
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
      if (userActiveKab && userActiveKab !== 'ALL') {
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

  // If not authenticated, render Login Page
  if (!currentUser) {
    return <LoginPage onLoginSuccess={handleLoginSuccess} />;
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
