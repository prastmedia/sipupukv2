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
  clearMasterRecordsFromDB,
  purgeLegacyLocalCaches,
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

  // Purge any legacy localStorage and IndexedDB databases so Firebase Firestore is the sole primary database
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
        setCurrentUser((prevUser) => {
          if (!prevUser) return null;
          const updatedSelf = clean.find(
            (u) =>
              u.id === prevUser.id ||
              u.username.trim().toLowerCase() === prevUser.username.trim().toLowerCase()
          );
          if (updatedSelf) {
            const mergedUser = {
              ...updatedSelf,
              activeKabupaten: prevUser.activeKabupaten || updatedSelf.activeKabupaten,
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

  // Add New Kecamatan Handler: updates state and syncs directly to Firebase Firestore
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
    lastSyncedWilayahRef.current = updatedWilayahList;
    setRegisteredWilayah(updatedWilayahList);
    syncWilayahToCloud(updatedWilayahList).catch(() => {});
    setSelectedKabupaten(kab);
    setSelectedKecamatan(kec);
    setActiveTab('wilayah_kecamatan');
    setKecamatanSubTab('dashboard');
    showToast(`Kecamatan ${kec} (${kab}) berhasil ditambahkan dan tersimpan otomatis ke Firebase!`);
  };

  const handleSaveWilayahList = (newWilayahList: RegisteredWilayah[]) => {
    lastSyncedWilayahRef.current = newWilayahList;
    saveStoredWilayahList(newWilayahList);
    setRegisteredWilayah(newWilayahList);
    syncWilayahToCloud(newWilayahList).catch(() => {});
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
      const updatedWilayah = removeRegisteredKecamatan(kabupaten, kecamatan);
      const cleanKab = kabupaten.trim().toLowerCase();
      const cleanKec = kecamatan.trim().toLowerCase();
      const remainingRecords = records.filter(
        (r) =>
          !(
            (r.kabupaten || '').trim().toLowerCase() === cleanKab &&
            (r.kecamatan || '').trim().toLowerCase() === cleanKec
          )
      );

      lastSyncedWilayahRef.current = updatedWilayah;
      lastSyncedRecordsRef.current = remainingRecords;
      saveStoredWilayahList(updatedWilayah);
      saveStoredMasterRecords(remainingRecords);
      saveMasterRecordsToDB(remainingRecords).catch(() => {});
      setRegisteredWilayah(updatedWilayah);
      setRecords(remainingRecords);
      syncPetaniToCloud(remainingRecords, updatedWilayah, remainingRecords.length === 0).catch(
        () => {}
      );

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

      showToast(`Kecamatan ${kecamatan} (${kabupaten}) berhasil dihapus dari Firebase Cloud.`);
    } else if (type === 'kabupaten') {
      const cleanKab = kabupaten.trim().toLowerCase();
      const updatedWilayah = removeRegisteredKabupaten(kabupaten);
      const remainingRecords = records.filter(
        (r) => (r.kabupaten || '').trim().toLowerCase() !== cleanKab
      );

      lastSyncedWilayahRef.current = updatedWilayah;
      lastSyncedRecordsRef.current = remainingRecords;
      saveStoredWilayahList(updatedWilayah);
      saveStoredMasterRecords(remainingRecords);
      saveMasterRecordsToDB(remainingRecords).catch(() => {});
      setRegisteredWilayah(updatedWilayah);
      setRecords(remainingRecords);
      syncPetaniToCloud(remainingRecords, updatedWilayah, remainingRecords.length === 0).catch(
        () => {}
      );

      if (selectedKabupaten.trim().toLowerCase() === cleanKab) {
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
      lastSyncedWilayahRef.current = updatedWilayah;
      setRegisteredWilayah(updatedWilayah);
    }

    const exists = records.findIndex((r) => r.id === cleanRecord.id);
    const nextRecords =
      exists !== -1
        ? records.map((r, idx) => (idx === exists ? cleanRecord : r))
        : [cleanRecord, ...records];

    lastSyncedRecordsRef.current = nextRecords;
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
      lastSyncedRecordsRef.current = nextRecords;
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
      lastSyncedRecordsRef.current = INITIAL_SAMPLE_PETANI;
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
    const updatedDesa = addRegisteredDesa(entry);
    let updatedWilayah = registeredWilayah;
    if (entry.namaKabupaten && entry.namaKecamatan) {
      updatedWilayah = addRegisteredKecamatan(entry.namaKabupaten, entry.namaKecamatan);
      lastSyncedWilayahRef.current = updatedWilayah;
      setRegisteredWilayah(updatedWilayah);
    }
    lastSyncedDesaRef.current = updatedDesa;
    setRegisteredDesa(updatedDesa);
    syncDesaToCloud(updatedDesa, updatedWilayah).catch(() => {});
    showToast(`Desa ${entry.namaDesa} (${entry.kodeDesa}) berhasil disimpan otomatis ke Firebase!`);
  };

  const handleRemoveDesa = (kodeDesa: string, kabupaten?: string) => {
    const updatedDesa = removeRegisteredDesa(kodeDesa, kabupaten);
    lastSyncedDesaRef.current = updatedDesa;
    setRegisteredDesa(updatedDesa);
    syncDesaToCloud(updatedDesa).catch(() => {});
    showToast(`Kode Desa ${kodeDesa} berhasil dihapus & disinkronkan ke Firebase.`);
  };

  const handleSaveDesaList = (list: RegisteredDesa[], updatedWilayah?: RegisteredWilayah[]) => {
    lastSyncedDesaRef.current = list;
    saveStoredDesaList(list);
    setRegisteredDesa(list);
    if (updatedWilayah) {
      lastSyncedWilayahRef.current = updatedWilayah;
      saveStoredWilayahList(updatedWilayah);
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
    const idx = users.findIndex(
      (u) =>
        u.id === user.id ||
        u.username.trim().toLowerCase() === user.username.trim().toLowerCase()
    );
    const updated =
      idx !== -1 ? users.map((u, i) => (i === idx ? user : u)) : [user, ...users];
    const clean = deduplicateUsers(updated);
    lastSyncedUsersRef.current = clean;
    saveStoredUsers(clean);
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
    lastSyncedUsersRef.current = clean;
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
    lastSyncedUsersRef.current = merged;
    saveStoredUsers(merged);
    setUsers(merged);
    syncUsersToCloud(merged, deletedUsernames).catch(() => {});
    showToast('Hak akses & pengguna berhasil disinkronkan ke Firebase Cloud.');
  };

  const handleBatchSaveUsers = (newUsers: UserAccount[]) => {
    const clean = deduplicateUsers(newUsers);
    lastSyncedUsersRef.current = clean;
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
      !isSuperAdminOrMulti && userActiveKab && userActiveKab !== 'ALL'
        ? userActiveKab
        : record.kabupaten || selectedKabupaten || 'Kabupaten Karawang';
    const cleanRecord: TransaksiKartuTani = { ...record, kabupaten: targetKab };

    let updatedWilayah = registeredWilayah;
    if (cleanRecord.kabupaten && cleanRecord.kecamatan) {
      updatedWilayah = addRegisteredKecamatan(cleanRecord.kabupaten, cleanRecord.kecamatan);
      lastSyncedWilayahRef.current = updatedWilayah;
      setRegisteredWilayah(updatedWilayah);
    }

    const idx = kartuTaniRecords.findIndex((r) => r.id === cleanRecord.id);
    const next =
      idx >= 0
        ? kartuTaniRecords.map((r) => (r.id === cleanRecord.id ? cleanRecord : r))
        : [cleanRecord, ...kartuTaniRecords];

    lastSyncedKartuTaniRef.current = next;
    saveStoredTransaksiKartuTani(next);
    setKartuTaniRecords(next);
    syncKartuTaniToCloud(next, updatedWilayah).catch(() => {});
    showToast('Transaksi Kartu Tani berhasil disimpan otomatis ke Firebase Cloud!');
  };

  const handleDeleteKartuTani = (id: string) => {
    const next = kartuTaniRecords.filter((r) => r.id !== id);
    lastSyncedKartuTaniRef.current = next;
    saveStoredTransaksiKartuTani(next);
    setKartuTaniRecords(next);
    syncKartuTaniToCloud(next).catch(() => {});
    showToast('Transaksi Kartu Tani berhasil dihapus dari Firebase Cloud.');
  };

  const handleBulkDeleteKartuTani = (ids: string[]) => {
    const idSet = new Set(ids);
    const next = kartuTaniRecords.filter((r) => !idSet.has(r.id));
    lastSyncedKartuTaniRef.current = next;
    saveStoredTransaksiKartuTani(next);
    setKartuTaniRecords(next);
    syncKartuTaniToCloud(next).catch(() => {});
    showToast(`${ids.length} data Transaksi Kartu Tani berhasil dihapus dari Firebase Cloud!`);
  };

  const handleImportKartuTani = async (
    newRecords: TransaksiKartuTani[],
    mode: 'upsert' | 'replace_all' = 'upsert'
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

    processed.forEach((r) => {
      if (r.kabupaten && r.kecamatan) {
        addRegisteredKecamatan(r.kabupaten, r.kecamatan);
      }
    });
    const updatedWilayah = getStoredWilayahList();

    const next = mergeTransaksiKartuTani(kartuTaniRecords, processed, mode);
    lastSyncedWilayahRef.current = updatedWilayah;
    lastSyncedKartuTaniRef.current = next;
    saveStoredWilayahList(updatedWilayah);
    saveStoredTransaksiKartuTani(next);
    setRegisteredWilayah(updatedWilayah);
    setKartuTaniRecords(next);

    try {
      await syncKartuTaniToCloud(next, updatedWilayah);
      showToast(
        `Otomatisasi Cloud: ${processed.length} Transaksi Kartu Tani langsung tersimpan ke Firebase!`
      );
    } catch {
      showToast('Gagal mengunggah Transaksi Kartu Tani ke Firebase.');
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
      lastSyncedWilayahRef.current = updatedWilayah;
      setRegisteredWilayah(updatedWilayah);
    }

    const idx = ipubersRecords.findIndex((r) => r.id === cleanRecord.id);
    const next =
      idx >= 0
        ? ipubersRecords.map((r) => (r.id === cleanRecord.id ? cleanRecord : r))
        : [cleanRecord, ...ipubersRecords];

    lastSyncedIpubersRef.current = next;
    saveStoredTransaksiIpubers(next);
    setIpubersRecords(next);
    syncIpubersToCloud(next, updatedWilayah).catch(() => {});
    showToast('Transaksi i-Pubers berhasil disimpan otomatis ke Firebase Cloud!');
  };

  const handleDeleteIpubers = (id: string) => {
    const next = ipubersRecords.filter((r) => r.id !== id);
    lastSyncedIpubersRef.current = next;
    saveStoredTransaksiIpubers(next);
    setIpubersRecords(next);
    syncIpubersToCloud(next).catch(() => {});
    showToast('Transaksi i-Pubers berhasil dihapus dari Firebase Cloud.');
  };

  const handleBulkDeleteIpubers = (ids: string[]) => {
    const idSet = new Set(ids);
    const next = ipubersRecords.filter((r) => !idSet.has(r.id));
    lastSyncedIpubersRef.current = next;
    saveStoredTransaksiIpubers(next);
    setIpubersRecords(next);
    syncIpubersToCloud(next).catch(() => {});
    showToast(`${ids.length} data Transaksi i-Pubers berhasil dihapus dari Firebase Cloud!`);
  };

  const handleImportIpubers = async (
    newRecords: TransaksiIpubers[],
    mode: 'upsert' | 'replace_all' = 'upsert'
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

    processed.forEach((r) => {
      if (r.kabupaten && r.kecamatan) {
        addRegisteredKecamatan(r.kabupaten, r.kecamatan);
      }
    });
    const updatedWilayah = getStoredWilayahList();

    const next = mergeTransaksiIpubers(ipubersRecords, processed, mode);
    lastSyncedWilayahRef.current = updatedWilayah;
    lastSyncedIpubersRef.current = next;
    saveStoredWilayahList(updatedWilayah);
    saveStoredTransaksiIpubers(next);
    setRegisteredWilayah(updatedWilayah);
    setIpubersRecords(next);

    try {
      await syncIpubersToCloud(next, updatedWilayah);
      showToast(
        `Otomatisasi Cloud: ${processed.length} Transaksi i-Pubers langsung tersimpan ke Firebase!`
      );
    } catch {
      showToast('Gagal mengunggah Transaksi i-Pubers ke Firebase.');
    }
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
              onSaveWilayahList={handleSaveWilayahList}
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
        registeredWilayah={
          scopedRegisteredWilayah.length > 0 ? scopedRegisteredWilayah : registeredWilayah
        }
        registeredDesa={registeredDesa}
        defaultKabupaten={selectedKabupaten}
        defaultKecamatan={selectedKecamatan}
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
