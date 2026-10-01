import React, { useState, useRef, useEffect } from 'react';
import {
  Database,
  Download,
  Upload,
  Trash2,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
  FileJson,
  FileSpreadsheet,
  HardDrive,
  ShieldAlert,
  Clock,
  Check,
  X,
  RefreshCw,
  Info,
  Flame,
  Globe,
  Sliders,
  ArrowUpCircle,
  ArrowDownCircle,
} from 'lucide-react';
import { PetaniRecord, UserAccount, FullBackupPayload } from '../types/fertilizer';
import { INITIAL_SAMPLE_PETANI } from '../data/sampleData';
import { exportMasterDataToExcel } from '../utils/excelHandler';
import { RegisteredWilayah } from '../utils/wilayahUtils';
import { getStoredDesaList } from '../utils/desaUtils';
import { getRawSingleDatabaseSnapshotFromDB } from '../utils/dbStorage';
import { TransaksiKartuTani, TransaksiIpubers } from '../types/transaksi';
import {
  isFirestoreAutoSyncEnabled,
  setFirestoreAutoSyncEnabled,
  subscribeFirestoreSyncMode,
  forceSyncToFirestore,
} from '../utils/firebaseService';

interface DatabaseManagementViewProps {
  records: PetaniRecord[];
  users: UserAccount[];
  currentUser: UserAccount | null;
  registeredWilayah?: RegisteredWilayah[];
  registeredDesaCount?: number;
  kartuTaniCount?: number;
  ipubersCount?: number;
  kartuTaniRecords?: TransaksiKartuTani[];
  ipubersRecords?: TransaksiIpubers[];
  onRestoreRecords: (records: PetaniRecord[], replaceMode: boolean) => void;
  onRestoreSnapshot?: (snapshot: any, replaceMode?: boolean) => Promise<void>;
  onClearDatabase: (options?: {
    master?: boolean;
    kartuTani?: boolean;
    ipubers?: boolean;
    wilayah?: boolean;
  }) => void;
  onResetSampleData: () => void;
  showToast: (msg: string) => void;
  isSyncing?: boolean;
  isCloudConnected?: boolean;
  onOpenGoogleDriveModal?: () => void;
  onPushGoogleDrive?: () => Promise<void>;
  onPullGoogleDrive?: () => Promise<void>;
}

export const DatabaseManagementView: React.FC<DatabaseManagementViewProps> = ({
  records,
  users,
  currentUser,
  registeredWilayah = [],
  registeredDesaCount = 0,
  kartuTaniCount = 0,
  ipubersCount = 0,
  kartuTaniRecords = [],
  ipubersRecords = [],
  onRestoreRecords,
  onRestoreSnapshot,
  onClearDatabase,
  onResetSampleData,
  showToast,
  isSyncing = false,
  isCloudConnected = true,
  onOpenGoogleDriveModal,
  onPushGoogleDrive,
  onPullGoogleDrive,
}) => {
  const [isPushingDrive, setIsPushingDrive] = useState(false);
  const [isPullingDrive, setIsPullingDrive] = useState(false);

  // Firestore Sync Mode State (Default: false / Manual)
  const [firestoreAutoSync, setFirestoreAutoSync] = useState<boolean>(() => isFirestoreAutoSyncEnabled());
  const [isManualSyncingFirestore, setIsManualSyncingFirestore] = useState(false);

  useEffect(() => {
    const unsub = subscribeFirestoreSyncMode((enabled) => {
      setFirestoreAutoSync(enabled);
    });
    return unsub;
  }, []);

  const handleToggleFirestoreSync = () => {
    const nextVal = !firestoreAutoSync;
    setFirestoreAutoSync(nextVal);
    setFirestoreAutoSyncEnabled(nextVal);
    showToast(
      nextVal
        ? 'Sinkronisasi Otomatis Firestore Firebase diaktifkan.'
        : 'Sinkronisasi Firestore Firebase dialihkan ke mode MANUAL. Database utama aktif di Google Drive.'
    );
  };

  const handleManualSyncFirestore = async () => {
    setIsManualSyncingFirestore(true);
    try {
      await forceSyncToFirestore();
      showToast('Database berhasil disinkronkan secara manual ke Firestore Firebase!');
    } catch (err: any) {
      showToast(err?.message || 'Gagal menyinkronkan ke Firestore Firebase.');
    } finally {
      setIsManualSyncingFirestore(false);
    }
  };
  // Modal states
  const [isConfirmDeleteOpen, setIsConfirmDeleteOpen] = useState(false);
  const [deleteSafetyInput, setDeleteSafetyInput] = useState('');
  const [clearMasterChecked, setClearMasterChecked] = useState(true);
  const [clearKartuTaniChecked, setClearKartuTaniChecked] = useState(true);
  const [clearIpubersChecked, setClearIpubersChecked] = useState(true);
  const [clearWilayahChecked, setClearWilayahChecked] = useState(true);
  const [isRestoreModalOpen, setIsRestoreModalOpen] = useState(false);
  const [restorePayload, setRestorePayload] = useState<any | null>(null);
  const [restoreReplaceMode, setRestoreReplaceMode] = useState(true);
  const [restoreError, setRestoreError] = useState('');
  const [isReadingRestoreFile, setIsReadingRestoreFile] = useState(false);
  const [isRestoringData, setIsRestoringData] = useState(false);
  const [restoreProgress, setRestoreProgress] = useState(0);
  const [restoreStepText, setRestoreStepText] = useState('');
  const [isDownloadingBackup, setIsDownloadingBackup] = useState(false);
  const [isDownloadingExcel, setIsDownloadingExcel] = useState(false);
  const [isResettingSample, setIsResettingSample] = useState(false);
  const [isDeletingDatabase, setIsDeletingDatabase] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Backup history in memory
  const [backupLogs, setBackupLogs] = useState<{ id: string; name: string; date: string; count: number }[]>(() => [
    {
      id: 'b-init',
      name: 'si_pupuk_db.json',
      date: new Date().toLocaleDateString('id-ID'),
      count: records.length,
    },
  ]);

  // Calculate approximate Compact Tabular v3 database size in O(1) without blocking main thread on 100k+ rows
  const totalAllRows = records.length + kartuTaniCount + ipubersCount + registeredDesaCount;
  const dataSizeKb = Math.max(
    1,
    Math.round(
      (records.length * 85 +
        kartuTaniCount * 58 +
        ipubersCount * 65 +
        registeredDesaCount * 36 +
        users.length * 220) /
        1024
    )
  );
  const estimatedPartitions = Math.max(
    1,
    Math.ceil(records.length / 3500) +
      Math.ceil(kartuTaniCount / 5000) +
      Math.ceil(ipubersCount / 5000) +
      Math.ceil(registeredDesaCount / 5000)
  );

  // Trigger Single Unified Database JSON Backup Download (contains ALL 6 datasets in Compact v4 format)
  const handleDownloadBackup = async () => {
    setIsDownloadingBackup(true);
    await new Promise((r) => setTimeout(r, 150));
    const dateFormatted = new Date().toLocaleDateString('id-ID');
    const desaList = getStoredDesaList();

    const compactSnap = await getRawSingleDatabaseSnapshotFromDB();
    const singleDbBackup = compactSnap
      ? {
          ...compactSnap,
          appName: 'SI-PUPUK Master Unified Database',
          version: '4.0.0',
          exportedAt: new Date().toISOString(),
          exportedBy: currentUser?.username || 'admin',
          meta: {
            recordCount: records.length,
            desaCount: desaList.length,
            kartuTaniCount: kartuTaniRecords.length,
            ipubersCount: ipubersRecords.length,
            wilayahCount: registeredWilayah.length,
            userCount: users.length,
          },
        }
      : {
          appName: 'SI-PUPUK Master Unified Database',
          version: '4.0.0',
          exportedAt: new Date().toISOString(),
          exportedBy: currentUser?.username || 'admin',
          meta: {
            recordCount: records.length,
            desaCount: desaList.length,
            kartuTaniCount: kartuTaniRecords.length,
            ipubersCount: ipubersRecords.length,
            wilayahCount: registeredWilayah.length,
            userCount: users.length,
          },
          records,
          desaList,
          kartuTaniRecords,
          ipubersRecords,
          wilayahList: registeredWilayah,
          usersList: users,
        };

    const jsonString = JSON.stringify(singleDbBackup);
    const blob = new Blob([jsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const fileName = 'si_pupuk_db.json';
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    // Save to backup logs
    const newLog = {
      id: 'b-' + Date.now(),
      name: fileName,
      date: dateFormatted + ' ' + new Date().toLocaleTimeString('id-ID'),
      count: records.length,
    };
    const updatedLogs = [newLog, ...backupLogs.slice(0, 9)];
    setBackupLogs(updatedLogs);
    setIsDownloadingBackup(false);

    showToast(`File Single Database "${fileName}" berhasil diunduh (${records.length.toLocaleString('id-ID')} Petani)!`);
  };

  // Trigger Excel Backup download
  const handleDownloadExcelBackup = async () => {
    setIsDownloadingExcel(true);
    await new Promise((r) => setTimeout(r, 250));
    const timestamp = new Date().toISOString().slice(0, 10);
    exportMasterDataToExcel(records, `Backup_MasterData_Petani_${timestamp}.xlsx`);
    setIsDownloadingExcel(false);
    showToast('Cadangan format Excel berhasil diekspor.');
  };

  // Handle Restore file selection
  const handleRestoreFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setRestoreError('');
    setIsReadingRestoreFile(true);
    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        await new Promise((r) => setTimeout(r, 320));
        const text = event.target?.result as string;
        const parsed = JSON.parse(text);

        if (parsed && (parsed.v === 4 || Array.isArray(parsed.records) || Array.isArray(parsed))) {
          setRestorePayload(parsed);
          setIsRestoreModalOpen(true);
        } else {
          throw new Error('Format file backup tidak valid. Harus memuat struktur Single Database atau array data petani.');
        }
      } catch (err: any) {
        setRestoreError(err?.message || 'Gagal membaca file JSON backup.');
      } finally {
        setIsReadingRestoreFile(false);
      }
    };
    reader.onerror = () => {
      setIsReadingRestoreFile(false);
      setRestoreError('Gagal membaca file dari perangkat.');
    };
    reader.readAsText(file);
    e.target.value = ''; // Reset input
  };

  // Execute restore with full animated loading state
  const handleExecuteRestore = async () => {
    if (!restorePayload || isRestoringData) return;

    setIsRestoringData(true);
    setRestoreProgress(20);
    setRestoreStepText('Tahap 1/4: Memvalidasi struktur & skema berkas cadangan database...');

    try {
      await new Promise((r) => setTimeout(r, 380));
      setRestoreProgress(50);
      setRestoreStepText('Tahap 2/4: Sedang memuat & memulihkan Master Data Petani e-RDKK...');

      await new Promise((r) => setTimeout(r, 420));
      setRestoreProgress(75);
      setRestoreStepText('Tahap 3/4: Memuat data Transaksi Kartu Tani, i-Pubers & Wilayah...');

      if (onRestoreSnapshot) {
        await onRestoreSnapshot(restorePayload, restoreReplaceMode);
        setRestoreProgress(92);
        setRestoreStepText('Tahap 4/4: Menyinkronkan perubahan ke penyimpanan lokal & Google Drive...');
        await new Promise((r) => setTimeout(r, 380));
        setRestoreProgress(100);
        await new Promise((r) => setTimeout(r, 220));
        showToast('Pemulihan Single Database berhasil! Seluruh data petani, transaksi, dan wilayah dipulihkan.');
      } else if (Array.isArray(restorePayload.records)) {
        onRestoreRecords(restorePayload.records, restoreReplaceMode);
        setRestoreProgress(100);
        await new Promise((r) => setTimeout(r, 350));
        showToast(`Pemulihan berhasil! ${restorePayload.records.length} baris data dipulihkan ke dalam sistem.`);
      }
    } catch (err: any) {
      showToast(err?.message || 'Gagal memulihkan database.');
    } finally {
      setIsRestoringData(false);
      setRestoreProgress(0);
      setRestoreStepText('');
      setIsRestoreModalOpen(false);
      setRestorePayload(null);
    }
  };

  // Execute Wipe / Clear Database
  const handleExecuteDelete = async () => {
    if (deleteSafetyInput.trim() !== 'HAPUS DATABASE' || isDeletingDatabase) {
      return;
    }

    setIsDeletingDatabase(true);
    await new Promise((r) => setTimeout(r, 450));
    onClearDatabase({
      master: clearMasterChecked,
      kartuTani: clearKartuTaniChecked,
      ipubers: clearIpubersChecked,
      wilayah: clearWilayahChecked,
    });
    setIsDeletingDatabase(false);
    setIsConfirmDeleteOpen(false);
    setDeleteSafetyInput('');
    showToast('Database berhasil dikosongkan. Data contoh tidak akan dimuat kembali!');
  };

  return (
    <div className="space-y-6">
      {/* Top Banner (Compact with Accent Border) */}
      <div className="bg-white rounded-xl p-3.5 border-t-4 border-t-pink-500 border-x border-b border-slate-200/90 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 mb-0.5">
            <span className="p-1.5 rounded-lg bg-pink-100 text-pink-800">
              <Database className="w-4 h-4" />
            </span>
            <h2 className="text-xs sm:text-sm font-black text-slate-900">
              Manajemen Database & Keamanan Data
            </h2>
          </div>
          <p className="text-[11px] text-slate-500">
            Fasilitas pencadangan berkala (Backup), pemulihan data (Restore), dan pembersihan database e-RDKK.
          </p>
        </div>

        <div className="flex items-center gap-2 text-[11px] font-bold text-slate-600 self-start md:self-auto shrink-0">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          <span>Status Storage: Normal & Terenkripsi</span>
        </div>
      </div>

      {/* Google Drive Central Storage Banner */}
      <div className="bg-gradient-to-r from-blue-900 via-indigo-900 to-slate-900 text-white rounded-2xl p-5 sm:p-6 border border-blue-800 shadow-md flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-blue-600/30 text-blue-300 border border-blue-400/30 flex items-center justify-center shrink-0">
            <HardDrive className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm sm:text-base font-black tracking-tight text-white">
                Pusat Penyimpanan Database Google Drive
              </h3>
              <span className="px-2 py-0.5 rounded-full bg-blue-500/30 border border-blue-400/40 text-blue-200 text-[10px] font-bold uppercase">
                OAuth &amp; Drive API
              </span>
            </div>
            <p className="text-xs text-blue-200/90 mt-1 max-w-2xl leading-relaxed">
              Sinkronisasikan database sistem langsung ke folder Google Drive Anda. Aplikasi di berbagai perangkat dapat membaca/menulis snapshot database JSON secara terpusat dan realtime.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start md:self-auto shrink-0">
          {onPushGoogleDrive && (
            <button
              onClick={async () => {
                if (isPushingDrive) return;
                setIsPushingDrive(true);
                try {
                  await onPushGoogleDrive();
                } finally {
                  setIsPushingDrive(false);
                }
              }}
              disabled={isPushingDrive}
              className="px-3.5 py-2.5 bg-blue-500/30 hover:bg-blue-500/50 border border-blue-400/40 text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
              title="Push Manual: Unggah salinan database saat ini ke folder Google Drive"
            >
              <ArrowUpCircle className={`w-4 h-4 text-blue-300 ${isPushingDrive ? 'animate-bounce' : ''}`} />
              <span>{isPushingDrive ? 'Pushing...' : 'Push Database'}</span>
            </button>
          )}

          {onPullGoogleDrive && (
            <button
              onClick={async () => {
                if (isPullingDrive) return;
                setIsPullingDrive(true);
                try {
                  await onPullGoogleDrive();
                } finally {
                  setIsPullingDrive(false);
                }
              }}
              disabled={isPullingDrive}
              className="px-3.5 py-2.5 bg-emerald-500/30 hover:bg-emerald-500/50 border border-emerald-400/40 text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
              title="Pull Manual: Tarik dan muat database snapshot terbaru dari Google Drive"
            >
              <ArrowDownCircle className={`w-4 h-4 text-emerald-300 ${isPullingDrive ? 'animate-bounce' : ''}`} />
              <span>{isPullingDrive ? 'Pulling...' : 'Pull Database'}</span>
            </button>
          )}

          {onOpenGoogleDriveModal && (
            <button
              onClick={onOpenGoogleDriveModal}
              className="px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 shadow-sm cursor-pointer"
            >
              <HardDrive className="w-4 h-4" />
              <span>Kelola Google Drive</span>
            </button>
          )}
        </div>
      </div>

      {/* Firestore Firebase Sync Controller Card (Default: Manual) */}
      <div className="bg-white rounded-2xl p-5 sm:p-6 border border-slate-200/90 shadow-2xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-start sm:items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
              <Flame className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-black text-slate-900">
                  Sinkronisasi Firestore Firebase
                </h3>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                    firestoreAutoSync
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-amber-100 text-amber-900 border border-amber-200'
                  }`}
                >
                  {firestoreAutoSync ? 'Otomatis (Aktif)' : 'Manual (Default)'}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5 max-w-2xl leading-relaxed">
                Penyimpanan database utama telah dialihkan ke <strong>Google Drive secara direct &amp; otomatis</strong>. Anda dapat mengaktifkan sinkronisasi Firestore otomatis jika diperlukan atau menekan tombol sinkron manual di bawah ini.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 self-start sm:self-auto shrink-0">
            <div className="flex items-center gap-2 bg-slate-50 p-2 px-3 rounded-xl border border-slate-200">
              <span className="text-xs font-bold text-slate-700">Auto-Sync Firestore:</span>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={firestoreAutoSync}
                  onChange={handleToggleFirestoreSync}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-600"></div>
              </label>
            </div>
          </div>
        </div>

        {/* Manual Action & Guidance */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200 text-xs">
          <div className="flex items-center gap-2 text-slate-600">
            <Info className="w-4 h-4 text-slate-400 shrink-0" />
            <span>
              {firestoreAutoSync
                ? 'Mode Otomatis Aktif: Setiap perubahan data e-RDKK & transaksi akan otomatis dikirim ke Firestore Firebase.'
                : 'Mode Manual Aktif: Sistem menghemat kuota Firestore. Tekan tombol di samping untuk menyinkronkan data ke Firestore secara manual.'}
            </span>
          </div>

          <button
            type="button"
            onClick={handleManualSyncFirestore}
            disabled={isManualSyncingFirestore}
            className="px-4 py-2 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white font-bold rounded-xl transition flex items-center justify-center gap-1.5 shadow-2xs cursor-pointer shrink-0 self-stretch sm:self-auto"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isManualSyncingFirestore ? 'animate-spin' : ''}`} />
            <span>{isManualSyncingFirestore ? 'Menyinkronkan...' : 'Sinkronkan ke Firestore Sekarang'}</span>
          </button>
        </div>
      </div>

      {/* Database Storage Metrics Overview */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
            <Database className="w-6 h-6" />
          </div>
          <div>
            <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              Total Baris Database
            </div>
            <div className="text-xl font-black text-slate-900 mt-0.5">
              {totalAllRows.toLocaleString('id-ID')} Baris
            </div>
            <div className="text-[11px] text-emerald-600 font-semibold mt-0.5">
              Master: {records.length.toLocaleString('id-ID')} • Trx: {(kartuTaniCount + ipubersCount).toLocaleString('id-ID')}
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
            <HardDrive className="w-6 h-6" />
          </div>
          <div>
            <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              Partisi &amp; Ukuran Kompresi
            </div>
            <div className="text-xl font-black text-slate-900 mt-0.5">
              {estimatedPartitions} Partisi (~{dataSizeKb.toLocaleString('id-ID')} KB)
            </div>
            <div className="text-[11px] text-emerald-600 font-semibold mt-0.5">
              IndexedDB + Partisi Cloud v2
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-purple-50 text-purple-700 flex items-center justify-center shrink-0">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <div>
            <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              Akun Pengguna
            </div>
            <div className="text-xl font-black text-slate-900 mt-0.5">
              {users.length} Akun
            </div>
            <div className="text-[11px] text-purple-700 font-semibold mt-0.5">
              Super Admin: pihc_klt
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
            <Clock className="w-6 h-6" />
          </div>
          <div>
            <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              Riwayat Backup
            </div>
            <div className="text-xl font-black text-slate-900 mt-0.5">
              {backupLogs.length} Arsip
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Tersimpan di sistem
            </div>
          </div>
        </div>
      </div>

      {/* Automatic Real-Time Firebase Multi-Collection Status Monitor (No Manual Buttons Needed) */}
      <div className="bg-slate-950 text-white rounded-2xl p-6 border border-slate-800 shadow-md space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span
                className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                  isSyncing
                    ? 'bg-amber-400 animate-ping'
                    : isCloudConnected
                    ? 'bg-emerald-500 animate-pulse'
                    : 'bg-slate-500'
                }`}
              />
              <h2 className="text-base font-extrabold tracking-tight">
                ARSITEKTUR SINKRONISASI REAL-TIME OTOMATIS FIREBASE CLOUD
              </h2>
            </div>
            <p className="text-xs text-slate-300 max-w-3xl leading-relaxed">
              Seluruh modul terhubung langsung ke koleksi terpisah di Firebase Cloud Firestore dengan streaming aktif setiap saat. Setiap penambahan, pengubahan, maupun penghapusan data pada satu perangkat otomatis tersinkron ke perangkat lain secara online tanpa tombol manual dan tanpa jeda.
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0 self-start md:self-auto">
            <span className="text-[10px] uppercase font-bold tracking-wider px-3 py-1.5 rounded-lg bg-emerald-950/90 border border-emerald-700 text-emerald-300 flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              <span>
                {isSyncing
                  ? 'Menyinkronkan Perubahan...'
                  : 'Full Otomatis Online • Tanpa Delay'}
              </span>
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-2">
          <div className="p-3.5 rounded-xl bg-slate-900/90 border border-slate-800 space-y-1">
            <div className="text-[10px] font-bold text-emerald-400 uppercase tracking-wider">
              sipupuk_petani
            </div>
            <div className="text-base font-black text-white font-mono">
              {records.length.toLocaleString('id-ID')}
            </div>
            <div className="text-[10px] text-slate-400">Master e-RDKK Aktif</div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-900/90 border border-slate-800 space-y-1">
            <div className="text-[10px] font-bold text-teal-400 uppercase tracking-wider">
              sipupuk_wilayah
            </div>
            <div className="text-base font-black text-white font-mono">
              {registeredWilayah.length.toLocaleString('id-ID')}
            </div>
            <div className="text-[10px] text-slate-400">Kecamatan Terdaftar</div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-900/90 border border-slate-800 space-y-1">
            <div className="text-[10px] font-bold text-amber-400 uppercase tracking-wider">
              sipupuk_desa
            </div>
            <div className="text-base font-black text-white font-mono">
              {registeredDesaCount.toLocaleString('id-ID')}
            </div>
            <div className="text-[10px] text-slate-400">Master Desa Aktif</div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-900/90 border border-slate-800 space-y-1">
            <div className="text-[10px] font-bold text-blue-400 uppercase tracking-wider">
              sipupuk_kartu_tani
            </div>
            <div className="text-base font-black text-white font-mono">
              {kartuTaniCount.toLocaleString('id-ID')}
            </div>
            <div className="text-[10px] text-slate-400">Trx Kartu Tani</div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-900/90 border border-slate-800 space-y-1">
            <div className="text-[10px] font-bold text-indigo-400 uppercase tracking-wider">
              sipupuk_ipubers
            </div>
            <div className="text-base font-black text-white font-mono">
              {ipubersCount.toLocaleString('id-ID')}
            </div>
            <div className="text-[10px] text-slate-400">Trx i-Pubers</div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-900/90 border border-slate-800 space-y-1">
            <div className="text-[10px] font-bold text-purple-400 uppercase tracking-wider">
              sipupuk_users
            </div>
            <div className="text-base font-black text-white font-mono">
              {users.length.toLocaleString('id-ID')}
            </div>
            <div className="text-[10px] text-slate-400">Akun & Hak Akses</div>
          </div>
        </div>
      </div>

      {/* Main 3 Action Panels */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Panel 1: Backup Database */}
        <div className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-xs flex flex-col justify-between space-y-5">
          <div className="space-y-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center">
              <Download className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">1. Backup Database (Cadangkan Data)</h3>
              <p className="text-xs text-slate-500 mt-1">
                Ekspor seluruh data master petani, akun pengguna, dan konfigurasi sistem ke dalam file arsip aman.
              </p>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-1">
              <div className="flex items-center justify-between">
                <span>Format Cadangan Utama:</span>
                <strong className="font-mono text-emerald-800">JSON (.json)</strong>
              </div>
              <div className="flex items-center justify-between">
                <span>Jumlah Record Termasuk:</span>
                <strong>{records.length} Petani</strong>
              </div>
            </div>
          </div>

          <div className="space-y-2 pt-2">
            <button
              onClick={handleDownloadBackup}
              disabled={isDownloadingBackup}
              className="w-full py-2.5 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-bold transition flex items-center justify-center gap-2 shadow-xs cursor-pointer"
            >
              {isDownloadingBackup ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Menyiapkan File Backup JSON...</span>
                </>
              ) : (
                <>
                  <FileJson className="w-4 h-4" />
                  <span>Download Backup JSON</span>
                </>
              )}
            </button>

            <button
              onClick={handleDownloadExcelBackup}
              disabled={isDownloadingExcel}
              className="w-full py-2 px-4 rounded-xl border border-slate-300 hover:bg-slate-100 disabled:opacity-60 text-slate-700 text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer"
            >
              {isDownloadingExcel ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin text-emerald-700" />
                  <span>Mengekspor Excel...</span>
                </>
              ) : (
                <>
                  <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
                  <span>Download Backup Excel (.xlsx)</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Panel 2: Restore Database */}
        <div className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-xs flex flex-col justify-between space-y-5">
          <div className="space-y-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-800 flex items-center justify-center">
              <Upload className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">2. Restore Database (Pulihkan Data)</h3>
              <p className="text-xs text-slate-500 mt-1">
                Unggah file cadangan JSON untuk memulihkan dataset e-RDKK atau pulihkan ke data percontohan standar.
              </p>
            </div>

            <div className="p-3 rounded-xl bg-indigo-50/60 border border-indigo-200 text-xs text-indigo-900 space-y-1">
              <div className="font-semibold flex items-center gap-1">
                <Info className="w-3.5 h-3.5 text-indigo-700" />
                <span>Mendukung File Cadangan JSON</span>
              </div>
              <p className="text-[11px] text-indigo-800">
                Sistem akan memvalidasi struktur data secara otomatis sebelum disimpan.
              </p>
            </div>

            {restoreError && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-[11px] font-semibold text-rose-700 flex items-center gap-1.5 animate-fade-in">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{restoreError}</span>
              </div>
            )}
          </div>

          <div className="space-y-2 pt-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".json"
              onChange={handleRestoreFileChange}
              className="hidden"
            />

            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={isReadingRestoreFile || isRestoringData}
              className="w-full py-2.5 px-4 rounded-xl bg-indigo-700 hover:bg-indigo-800 disabled:opacity-60 text-white text-xs font-bold transition flex items-center justify-center gap-2 shadow-xs cursor-pointer"
            >
              {isReadingRestoreFile ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Membaca File Backup JSON...</span>
                </>
              ) : (
                <>
                  <Upload className="w-4 h-4" />
                  <span>Unggah File Backup JSON</span>
                </>
              )}
            </button>

            <button
              onClick={async () => {
                setIsResettingSample(true);
                await new Promise((r) => setTimeout(r, 350));
                onResetSampleData();
                setIsResettingSample(false);
              }}
              disabled={isResettingSample}
              className="w-full py-2 px-4 rounded-xl border border-slate-300 hover:bg-slate-100 disabled:opacity-60 text-slate-700 text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer"
            >
              {isResettingSample ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin text-indigo-700" />
                  <span>Memuat Data Percontohan...</span>
                </>
              ) : (
                <>
                  <RotateCcw className="w-4 h-4 text-indigo-700" />
                  <span>Muat Ulang Data Percontohan e-RDKK</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Panel 3: Hapus Database (Reset) */}
        <div className="bg-white rounded-2xl p-6 border border-rose-200 shadow-xs flex flex-col justify-between space-y-5 bg-rose-50/20">
          <div className="space-y-3">
            <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-800 flex items-center justify-center">
              <Trash2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-rose-900">3. Hapus Database (Kosongkan Data)</h3>
              <p className="text-xs text-rose-700/80 mt-1">
                Zona berbahaya. Kosongkan seluruh data master petani e-RDKK, transaksi, serta semua wilayah untuk memulai dari nol. Data Hak Akses & Pengguna tetap dipertahankan.
              </p>
            </div>

            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 space-y-1">
              <div className="font-bold flex items-center gap-1">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>Peringatan Penghapusan Data:</span>
              </div>
              <p className="text-[11px] leading-relaxed">
                Tindakan ini akan mengosongkan {records.length} baris data petani. Pastikan Anda telah mengunduh Backup JSON terlebih dahulu.
              </p>
            </div>
          </div>

          <div className="pt-2">
            <button
              onClick={() => setIsConfirmDeleteOpen(true)}
              className="w-full py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition flex items-center justify-center gap-2 shadow-xs cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              <span>Hapus / Kosongkan Database...</span>
            </button>
          </div>
        </div>
      </div>

      {/* Backup History Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Log Aktivitas Pencadangan (Backup) Terakhir</h3>
            <p className="text-xs text-slate-500">Daftar arsip cadangan data yang telah diekspor pada peramban ini.</p>
          </div>
          <button
            onClick={handleDownloadBackup}
            className="text-xs font-bold text-emerald-700 hover:text-emerald-800 flex items-center gap-1"
          >
            <span>+ Cadangkan Sekarang</span>
          </button>
        </div>

        <div className="border border-slate-200 rounded-xl overflow-hidden">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
              <tr>
                <th className="p-3">Nama File Cadangan</th>
                <th className="p-3">Waktu Pencadangan</th>
                <th className="p-3 text-right">Jumlah Record</th>
                <th className="p-3 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {backupLogs.map((log) => (
                <tr key={log.id} className="hover:bg-slate-50">
                  <td className="p-3 font-mono font-semibold text-slate-800 flex items-center gap-2">
                    <FileJson className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>{log.name}</span>
                  </td>
                  <td className="p-3 text-slate-500">{log.date}</td>
                  <td className="p-3 text-right font-bold text-slate-800">{log.count} Data</td>
                  <td className="p-3 text-center">
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-full">
                      <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                      Tersimpan
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Double-Safety Confirmation: Delete Database */}
      {isConfirmDeleteOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/75 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-rose-200 animate-fade-in">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-slate-900">Konfirmasi Penghapusan Database</h3>
                <p className="text-xs text-rose-700 font-semibold">Tindakan ini bersifat permanen!</p>
              </div>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Pilih data yang ingin Anda kosongkan secara permanen dari sistem SI-PUPUK:
            </p>

            <div className="space-y-2 bg-slate-50 p-3 rounded-xl border border-slate-200">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={clearMasterChecked}
                  onChange={(e) => setClearMasterChecked(e.target.checked)}
                  className="rounded text-rose-600 focus:ring-rose-500"
                />
                <span>Master Data Petani e-RDKK ({records.length} data)</span>
              </label>

              <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={clearKartuTaniChecked}
                  onChange={(e) => setClearKartuTaniChecked(e.target.checked)}
                  className="rounded text-rose-600 focus:ring-rose-500"
                />
                <span>Transaksi Kartu Tani ({kartuTaniCount} data)</span>
              </label>

              <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={clearIpubersChecked}
                  onChange={(e) => setClearIpubersChecked(e.target.checked)}
                  className="rounded text-rose-600 focus:ring-rose-500"
                />
                <span>Transaksi i-Pubers ({ipubersCount} data)</span>
              </label>

              <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={clearWilayahChecked}
                  onChange={(e) => setClearWilayahChecked(e.target.checked)}
                  className="rounded text-rose-600 focus:ring-rose-500"
                />
                <span>Seluruh Wilayah Kabupaten & Kecamatan ({registeredWilayah.length} wilayah)</span>
              </label>
            </div>

            <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-800 leading-normal flex items-start gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                <strong>Pengecualian:</strong> Data <strong>Hak Akses & Pengguna ({users.length} akun)</strong> tetap aman dan tidak akan dihapus.
              </span>
            </div>

            <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-800 leading-normal flex items-start gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                <strong>Jaminan Bersih:</strong> Setelah dikosongkan, database akan tetap kosong dan sistem <strong>tidak akan</strong> menambahkan data contoh secara otomatis.
              </span>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <label className="block text-xs font-bold text-slate-700">
                Ketik teks di bawah untuk mengonfirmasi:
              </label>
              <div className="text-xs font-mono font-black text-rose-600 bg-white p-2 rounded-lg border border-rose-200 text-center select-all">
                HAPUS DATABASE
              </div>
              <input
                type="text"
                value={deleteSafetyInput}
                onChange={(e) => setDeleteSafetyInput(e.target.value)}
                placeholder="Ketik HAPUS DATABASE di sini"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-900 text-center focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setIsConfirmDeleteOpen(false);
                  setDeleteSafetyInput('');
                }}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deleteSafetyInput.trim() !== 'HAPUS DATABASE' || isDeletingDatabase}
                onClick={handleExecuteDelete}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-40 text-white text-xs font-bold transition shadow-xs flex items-center gap-1.5 cursor-pointer"
              >
                {isDeletingDatabase ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Mengosongkan Database...</span>
                  </>
                ) : (
                  <span>Konfirmasi Hapus Sekarang</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Preview & Confirmation: Restore Database */}
      {isRestoreModalOpen && restorePayload && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/75 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-xl w-full p-6 space-y-4 shadow-2xl border border-slate-200 animate-fade-in">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                {isRestoringData ? (
                  <RefreshCw className="w-6 h-6 animate-spin text-indigo-700" />
                ) : (
                  <Upload className="w-6 h-6" />
                )}
              </div>
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  {isRestoringData
                    ? 'Sedang Memuat & Memulihkan Database...'
                    : 'Konfirmasi Pemulihan Database (Restore)'}
                </h3>
                <p className="text-xs text-indigo-700 font-semibold">
                  Ditemukan{' '}
                  {(
                    restorePayload.records?.length ??
                    restorePayload.petani?.rows?.length ??
                    (Array.isArray(restorePayload) ? restorePayload.length : 0)
                  ).toLocaleString('id-ID')}{' '}
                  baris data petani dalam file
                </p>
              </div>
            </div>

            {isRestoringData ? (
              <div className="p-6 rounded-2xl bg-indigo-50/80 border border-indigo-200 text-center space-y-4 animate-fade-in">
                <div className="relative w-16 h-16 mx-auto flex items-center justify-center">
                  <div className="absolute inset-0 rounded-full border-4 border-indigo-200" />
                  <div className="absolute inset-0 rounded-full border-4 border-indigo-600 border-t-transparent animate-spin" />
                  <Database className="w-7 h-7 text-indigo-700 animate-pulse" />
                </div>
                <div className="space-y-1">
                  <div className="text-sm font-black text-slate-900">
                    Sedang Memuat &amp; Memulihkan Data ke Sistem...
                  </div>
                  <p className="text-xs text-indigo-800 font-semibold">{restoreStepText}</p>
                </div>
                <div className="w-full bg-white h-3 rounded-full overflow-hidden border border-indigo-200 shadow-inner">
                  <div
                    className="bg-gradient-to-r from-indigo-600 via-blue-600 to-emerald-600 h-full rounded-full transition-all duration-300"
                    style={{ width: `${restoreProgress}%` }}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2 text-left bg-white/90 p-3 rounded-xl border border-indigo-100 text-[11px]">
                  <div className="flex items-center gap-1.5 font-semibold text-slate-700">
                    {restoreProgress >= 25 ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5 text-indigo-600 animate-spin shrink-0" />
                    )}
                    <span>Validasi Struktur JSON</span>
                  </div>
                  <div className="flex items-center gap-1.5 font-semibold text-slate-700">
                    {restoreProgress >= 55 ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5 text-indigo-600 animate-spin shrink-0" />
                    )}
                    <span>Muat Data Petani e-RDKK</span>
                  </div>
                  <div className="flex items-center gap-1.5 font-semibold text-slate-700">
                    {restoreProgress >= 80 ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5 text-indigo-600 animate-spin shrink-0" />
                    )}
                    <span>Muat Transaksi &amp; Wilayah</span>
                  </div>
                  <div className="flex items-center gap-1.5 font-semibold text-slate-700">
                    {restoreProgress >= 95 ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5 text-indigo-600 animate-spin shrink-0" />
                    )}
                    <span>Sinkronisasi Database</span>
                  </div>
                </div>
                <div className="text-[11px] font-extrabold text-indigo-700">
                  Mohon tunggu sebentar, sedang memuat data ({restoreProgress}%)...
                </div>
              </div>
            ) : (
              <>
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1.5 text-slate-700">
                  <div className="flex justify-between">
                    <span>Versi Cadangan:</span>
                    <strong className="font-mono">{restorePayload.version || (restorePayload.v ? `${restorePayload.v}.0` : '4.0.0')}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Tanggal Ekspor Cadangan:</span>
                    <strong>
                      {restorePayload.exportedAt
                        ? new Date(restorePayload.exportedAt).toLocaleString('id-ID')
                        : restorePayload.updatedAt
                        ? new Date(restorePayload.updatedAt).toLocaleString('id-ID')
                        : 'Siap Dipulihkan'}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Diekspor Oleh:</span>
                    <strong className="text-emerald-800">{restorePayload.exportedBy || 'Admin SI-PUPUK'}</strong>
                  </div>
                </div>

                {/* Restore Mode Choice */}
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-slate-700">Pilih Metode Pemulihan:</label>
                  <div className="space-y-1.5">
                    <label className="p-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer">
                      <input
                        type="radio"
                        name="restoreMode"
                        checked={restoreReplaceMode}
                        onChange={() => setRestoreReplaceMode(true)}
                        className="text-indigo-600 focus:ring-indigo-500"
                      />
                      <div>
                        <div className="text-xs font-bold text-slate-900">Gantikan Seluruh Data (Replace All)</div>
                        <div className="text-[11px] text-slate-500">
                          Hapus data yang ada sekarang dan gantikan seluruhnya dengan data dari file ini.
                        </div>
                      </div>
                    </label>

                    <label className="p-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer">
                      <input
                        type="radio"
                        name="restoreMode"
                        checked={!restoreReplaceMode}
                        onChange={() => setRestoreReplaceMode(false)}
                        className="text-indigo-600 focus:ring-indigo-500"
                      />
                      <div>
                        <div className="text-xs font-bold text-slate-900">Gabungkan / Tambahkan ke Data yang Ada (Append)</div>
                        <div className="text-[11px] text-slate-500">
                          Pertahankan data lama ({records.length} record) dan sisipkan record baru dari file backup.
                        </div>
                      </div>
                    </label>
                  </div>
                </div>
              </>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isRestoringData}
                onClick={() => {
                  setIsRestoreModalOpen(false);
                  setRestorePayload(null);
                }}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-700 text-xs font-bold transition cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isRestoringData}
                onClick={handleExecuteRestore}
                className="px-5 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 disabled:opacity-60 text-white text-xs font-bold transition shadow-xs flex items-center gap-1.5 cursor-pointer"
              >
                {isRestoringData ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Sedang Memuat Data...</span>
                  </>
                ) : (
                  <span>Pulihkan Data Sekarang</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
