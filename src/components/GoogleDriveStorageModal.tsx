import React, { useState, useEffect } from 'react';
import {
  X,
  HardDrive,
  Cloud,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Folder,
  FolderPlus,
  FileJson,
  Download,
  Upload,
  ExternalLink,
  ShieldCheck,
  LogOut,
  Info,
  Check,
  Clock,
  Database,
  ArrowDownCircle,
  ArrowUpCircle,
  Link as LinkIcon,
  Globe,
  Sparkles,
  Layers,
} from 'lucide-react';
import {
  signInWithGoogleDrive,
  signOutGoogleDrive,
  subscribeGoogleDriveStatus,
  getGoogleDriveStatus,
  listDriveFolders,
  getOrCreateDefaultDriveFolder,
  setActiveDriveFolder,
  setAutoSyncEnabled,
  listJsonFilesInFolder,
  syncCurrentDatabaseToDrive,
  pullLatestDatabaseFromGoogleDrive,
  downloadDatabaseJsonFromDrive,
  fetchPublicDriveDatabaseJson,
  scanPublicDriveFolder,
  getAutoLoadOnLogin,
  setAutoLoadOnLogin,
  DESIGNATED_DRIVE_FOLDER_ID,
  DESIGNATED_DRIVE_FOLDER_NAME,
  DESIGNATED_DRIVE_FOLDER_LINK,
  DEFAULT_DRIVE_DB_FILENAME,
  SUGGESTED_GOOGLE_EMAIL,
  SUGGESTED_GOOGLE_PASSWORD,
  DriveFolderInfo,
  DriveFileInfo,
  GoogleDriveStatus,
} from '../utils/googleDriveService';
import { PetaniRecord, UserAccount, FullBackupPayload } from '../types/fertilizer';
import { TransaksiKartuTani, TransaksiIpubers } from '../types/transaksi';
import { RegisteredWilayah } from '../utils/wilayahUtils';
import { RegisteredDesa } from '../utils/desaUtils';

interface GoogleDriveStorageModalProps {
  isOpen: boolean;
  onClose: () => void;
  showToast: (msg: string) => void;
  onApplyDatabaseSnapshot?: (snapshotData: any) => Promise<void>;
  records: PetaniRecord[];
  kartuTaniRecords?: TransaksiKartuTani[];
  ipubersRecords?: TransaksiIpubers[];
}

export const GoogleDriveStorageModal: React.FC<GoogleDriveStorageModalProps> = ({
  isOpen,
  onClose,
  showToast,
  onApplyDatabaseSnapshot,
  records,
  kartuTaniRecords = [],
  ipubersRecords = [],
}) => {
  const [driveStatus, setDriveStatus] = useState<GoogleDriveStatus>(getGoogleDriveStatus());
  const [folders, setFolders] = useState<DriveFolderInfo[]>([]);
  const [filesInFolder, setFilesInFolder] = useState<DriveFileInfo[]>([]);
  const [isLoadingFolders, setIsLoadingFolders] = useState(false);
  const [isLoadingFiles, setIsLoadingFiles] = useState(false);
  const [isProcessingSync, setIsProcessingSync] = useState(false);
  const [customBackupName, setCustomBackupName] = useState('');
  const [selectedFileToRestore, setSelectedFileToRestore] = useState<DriveFileInfo | null>(null);
  const [isConfirmRestoreOpen, setIsConfirmRestoreOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [modalEmailInput, setModalEmailInput] = useState(SUGGESTED_GOOGLE_EMAIL);
  const [modalPasswordInput, setModalPasswordInput] = useState(SUGGESTED_GOOGLE_PASSWORD);

  // Permanent Primary Shared Folder Link State (Zero Login Required)
  const [primaryFolderLink, setPrimaryFolderLink] = useState(DESIGNATED_DRIVE_FOLDER_LINK);
  const [autoLoadOnLoginState, setAutoLoadOnLoginState] = useState<boolean>(() => getAutoLoadOnLogin());
  const [isScanningFolder, setIsScanningFolder] = useState(false);
  const [publicDiscoveredFiles, setPublicDiscoveredFiles] = useState<Array<{ id: string; name: string }>>([]);

  // Subscribe to drive status updates
  useEffect(() => {
    const unsub = subscribeGoogleDriveStatus((status) => {
      setDriveStatus(status);
    });
    return unsub;
  }, []);

  // Fetch folders and files when signed in or active folder changes
  useEffect(() => {
    if (isOpen && driveStatus.isSignedIn) {
      loadFoldersList();
      if (driveStatus.activeFolder) {
        loadFolderFiles(driveStatus.activeFolder.id);
      }
    }
  }, [isOpen, driveStatus.isSignedIn, driveStatus.activeFolder?.id]);

  // Initial scan of designated folder on modal open
  useEffect(() => {
    if (isOpen) {
      handleScanPublicFolder();
    }
  }, [isOpen]);

  const loadFoldersList = async () => {
    setIsLoadingFolders(true);
    setActionError(null);
    try {
      const folderList = await listDriveFolders();
      setFolders(folderList);
    } catch (err: any) {
      setActionError(err?.message || 'Gagal memuat daftar folder Google Drive.');
    } finally {
      setIsLoadingFolders(false);
    }
  };

  const loadFolderFiles = async (folderId: string) => {
    setIsLoadingFiles(true);
    setActionError(null);
    try {
      const files = await listJsonFilesInFolder(folderId);
      setFilesInFolder(files);
    } catch (err: any) {
      setActionError(err?.message || 'Gagal memuat file dari folder Google Drive.');
    } finally {
      setIsLoadingFiles(false);
    }
  };

  const handleScanPublicFolder = async () => {
    setIsScanningFolder(true);
    setActionError(null);
    try {
      const files = await scanPublicDriveFolder(primaryFolderLink.trim() || DESIGNATED_DRIVE_FOLDER_ID);
      setPublicDiscoveredFiles(files);
    } catch (err: any) {
      console.warn('Scan public folder warning:', err);
    } finally {
      setIsScanningFolder(false);
    }
  };

  const handleToggleAutoLoadOnLogin = () => {
    const nextVal = !autoLoadOnLoginState;
    setAutoLoadOnLoginState(nextVal);
    setAutoLoadOnLogin(nextVal);
    showToast(
      nextVal
        ? 'Otomatis muat database saat login diaktifkan.'
        : 'Otomatis muat database saat login dinonaktifkan.'
    );
  };

  const handleSignIn = async () => {
    setActionError(null);
    try {
      const res = await signInWithGoogleDrive({
        email: modalEmailInput,
        password: modalPasswordInput,
      });
      if (res) {
        showToast(`Berhasil terhubung dengan Google Drive (${res.user.email || 'Akun Google'})!`);
        await loadFoldersList();
      }
    } catch (err: any) {
      setActionError(err?.message || 'Gagal mengaitkan akun Google.');
    }
  };

  const handleSignOut = async () => {
    const confirmed = window.confirm('Apakah Anda yakin ingin memutuskan koneksi Google Drive?');
    if (!confirmed) return;
    try {
      await signOutGoogleDrive();
      showToast('Koneksi Google Drive diputuskan.');
      setFolders([]);
      setFilesInFolder([]);
    } catch (err: any) {
      setActionError(err?.message || 'Gagal logout dari Google Drive.');
    }
  };

  const handleCreateDefaultFolder = async () => {
    setActionError(null);
    try {
      const defaultFolder = await getOrCreateDefaultDriveFolder();
      setActiveDriveFolder(defaultFolder);
      showToast(`Folder "${defaultFolder.name}" siap digunakan!`);
      await loadFoldersList();
      await loadFolderFiles(defaultFolder.id);
    } catch (err: any) {
      setActionError(err?.message || 'Gagal membuat folder di Google Drive.');
    }
  };

  const handleSelectFolder = async (folder: DriveFolderInfo) => {
    setActiveDriveFolder(folder);
    showToast(`Pusat penyimpanan disetel ke folder: "${folder.name}"`);
    await loadFolderFiles(folder.id);
  };

  const handleToggleAutoSync = () => {
    const nextState = !driveStatus.autoSyncEnabled;
    setAutoSyncEnabled(nextState);
    showToast(
      nextState
        ? 'Auto-Sync Google Drive diaktifkan: Perubahan data akan otomatis dicadangkan ke Google Drive.'
        : 'Auto-Sync Google Drive dinonaktifkan.'
    );
  };

  const handleManualBackup = async () => {
    const fileName = customBackupName.trim()
      ? customBackupName.trim().endsWith('.json')
        ? customBackupName.trim()
        : `${customBackupName.trim()}.json`
      : DEFAULT_DRIVE_DB_FILENAME;

    setIsProcessingSync(true);
    setActionError(null);

    try {
      const uploaded = await syncCurrentDatabaseToDrive(fileName);
      showToast(`Database utama "${uploaded.name}" berhasil di-Push secara direct ke Google Drive!`);
      setCustomBackupName('');
      if (driveStatus.isSignedIn && driveStatus.activeFolder?.id) {
        await loadFolderFiles(driveStatus.activeFolder.id).catch(() => {});
      }
      await handleScanPublicFolder();
    } catch (err: any) {
      setActionError(err?.message || 'Gagal melakukan Push ke Google Drive.');
    } finally {
      setIsProcessingSync(false);
    }
  };

  const handleTriggerRestore = async () => {
    if (!selectedFileToRestore) return;
    setIsProcessingSync(true);
    setActionError(null);

    try {
      await new Promise((r) => setTimeout(r, 400));
      const jsonContent = await downloadDatabaseJsonFromDrive(selectedFileToRestore.id);
      await new Promise((r) => setTimeout(r, 450));
      if (onApplyDatabaseSnapshot) {
        await onApplyDatabaseSnapshot(jsonContent);
      }
      await new Promise((r) => setTimeout(r, 250));
      showToast(`Database berhasil dimuat dari file Google Drive: "${selectedFileToRestore.name}"!`);
      setIsConfirmRestoreOpen(false);
      setSelectedFileToRestore(null);
      onClose();
    } catch (err: any) {
      setActionError(err?.message || 'Gagal memuat database dari Google Drive.');
    } finally {
      setIsProcessingSync(false);
    }
  };

  // Direct Public Google Drive Loader Handler (Zero Login Needed)
  const handleLoadDirectFileOrLatest = async (fileIdToLoad?: string) => {
    const target = fileIdToLoad || primaryFolderLink.trim();
    if (!target) {
      setActionError('Link atau ID Folder Google Drive belum diisi.');
      return;
    }

    setIsProcessingSync(true);
    setActionError(null);

    try {
      // If a specific file is selected
      if (fileIdToLoad) {
        const jsonContent = await fetchPublicDriveDatabaseJson(fileIdToLoad);
        if (onApplyDatabaseSnapshot) {
          await onApplyDatabaseSnapshot(jsonContent);
        }
        showToast('Database berhasil dimuat langsung dari Google Drive ke aplikasi!');
        onClose();
        return;
      }

      // Pull latest database directly from Google Drive folder / Server Hub
      const pulled = await pullLatestDatabaseFromGoogleDrive(target);
      if (pulled && pulled.snapshot) {
        if (onApplyDatabaseSnapshot) {
          await onApplyDatabaseSnapshot(pulled.snapshot);
        }
        showToast(`Database berhasil di-Pull & dimuat dari "${pulled.file?.name || DEFAULT_DRIVE_DB_FILENAME}" di Google Drive!`);
        onClose();
        return;
      }

      // Fallback: scan folder and pick first JSON
      const files = await scanPublicDriveFolder(target);
      if (!files || files.length === 0) {
        throw new Error('Belum ada berkas JSON yang ditemukan di folder Google Drive ini. Pastikan folder berisi berkas database (.json) dan izin berbagi diatur ke "Siapa saja yang memiliki link".');
      }

      const jsonContent = await fetchPublicDriveDatabaseJson(files[0].id);
      if (onApplyDatabaseSnapshot) {
        await onApplyDatabaseSnapshot(jsonContent);
      }
      showToast(`Database berhasil dimuat dari "${files[0].name}" di Google Drive!`);
      onClose();
    } catch (err: any) {
      setActionError(
        err?.message ||
          'Gagal mengunduh file dari Google Drive. Pastikan opsi berbagi folder/file diatur ke "Siapa saja yang memiliki link".'
      );
    } finally {
      setIsProcessingSync(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto animate-fade-in">
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 max-w-3xl w-full overflow-hidden my-6 max-h-[92vh] flex flex-col">
        {/* Header Modal */}
        <div className="bg-gradient-to-r from-blue-700 via-indigo-700 to-blue-800 text-white p-5 sm:p-6 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-white/15 flex items-center justify-center backdrop-blur-sm border border-white/20">
              <HardDrive className="w-6 h-6 text-blue-200" />
            </div>
            <div>
              <h3 className="text-lg font-black tracking-tight flex items-center gap-2">
                <span>Folder Utama Penyimpanan Database Google Drive</span>
                <span className="px-2 py-0.5 rounded-full bg-emerald-400/30 text-emerald-100 text-[10px] font-bold uppercase tracking-wider">
                  Melekat Otomatis
                </span>
              </h3>
              <p className="text-xs text-blue-100/90 mt-0.5">
                Penyimpanan Pusat Permanen &bull; Muat Otomatis Tanpa Login Saat Aplikasi Diakses
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-white/80 hover:text-white hover:bg-white/10 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-5 sm:p-6 space-y-6 overflow-y-auto flex-1 text-slate-800">
          {actionError && (
            <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div className="flex-1">
                <strong className="font-bold block">Peringatan:</strong>
                <span>{actionError}</span>
              </div>
            </div>
          )}

          {/* Realtime Cross-Device Status Banner */}
          <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-start sm:items-center justify-between gap-3 text-xs text-emerald-950">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                <Globe className="w-5 h-5" />
              </div>
              <div>
                <strong className="font-black text-slate-900 block text-xs sm:text-sm">
                  Folder Pusat Melekat &amp; Terhubung Bebas Login
                </strong>
                <p className="text-[11px] text-emerald-800 mt-0.5">
                  Folder Google Drive ini tersimpan permanen di aplikasi. Siapapun yang mengakses login aplikasi di perangkat manapun akan otomatis disinkronkan ke folder ini.
                </p>
              </div>
            </div>
            <a
              href={primaryFolderLink || DESIGNATED_DRIVE_FOLDER_LINK}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] flex items-center gap-1.5 shrink-0 transition"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Buka di Google Drive</span>
            </a>
          </div>

          {/* Section 1: PERMANENT PRIMARY GOOGLE DRIVE FOLDER (Zero Login Auto-Load Hub) */}
          <div className="bg-gradient-to-br from-indigo-50/90 to-blue-50/90 rounded-2xl p-5 border border-indigo-200 shadow-2xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-indigo-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-indigo-600 text-white rounded-xl">
                  <Folder className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-sm font-black text-slate-900 flex items-center gap-2">
                    <span>Folder Utama Penyimpanan Database</span>
                    <span className="px-2 py-0.5 rounded-md bg-indigo-200 text-indigo-900 text-[10px] font-extrabold">
                      Folder ID: 1qzIr6jtXJDUsS_m-JxpVqFaqsqFAGmZm
                    </span>
                  </h4>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Tautan folder Google Drive bersama yang melekat secara permanen di aplikasi
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleScanPublicFolder}
                disabled={isScanningFolder}
                className="px-3 py-1.5 rounded-xl bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer self-start sm:self-auto shadow-2xs"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isScanningFolder ? 'animate-spin' : ''}`} />
                <span>Pindai Berkas Folder</span>
              </button>
            </div>

            {/* Folder Link Input (Stored & Permanent) */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <LinkIcon className="w-3.5 h-3.5 text-indigo-600" />
                <span>Tautan Folder Google Drive Utama:</span>
              </label>
              <div className="flex flex-col sm:flex-row items-center gap-2">
                <div className="relative w-full sm:flex-1">
                  <input
                    type="text"
                    value={primaryFolderLink}
                    onChange={(e) => setPrimaryFolderLink(e.target.value)}
                    placeholder="https://drive.google.com/drive/folders/..."
                    className="w-full px-3.5 py-2.5 text-xs font-mono rounded-xl border border-indigo-200 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-2xs text-slate-800"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => handleLoadDirectFileOrLatest()}
                  disabled={isProcessingSync || isScanningFolder}
                  className="w-full sm:w-auto px-4 py-2.5 bg-indigo-700 hover:bg-indigo-800 disabled:opacity-50 text-white text-xs font-bold rounded-xl flex items-center justify-center gap-2 transition shadow-xs cursor-pointer shrink-0"
                >
                  <Download className="w-4 h-4" />
                  <span>{isProcessingSync ? 'Memuat...' : 'Muat Database dari Folder'}</span>
                </button>
              </div>
            </div>

            {/* Quick Push & Pull Manual Action Buttons */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="bg-white/80 p-3.5 rounded-xl border border-blue-200 flex flex-col justify-between gap-2 shadow-2xs">
                <div>
                  <div className="flex items-center gap-1.5 text-blue-900 font-extrabold text-xs">
                    <ArrowUpCircle className="w-4 h-4 text-blue-600 shrink-0" />
                    <span>Push Manual ke Drive (si_pupuk_db)</span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Unggah dan timpa langsung file utama <strong>si_pupuk_db.json</strong> (Master e-RDKK, Transaksi, Wilayah, Desa, User) di Google Drive.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleManualBackup}
                  disabled={isProcessingSync}
                  className="w-full py-2 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 transition cursor-pointer shadow-2xs mt-1"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{isProcessingSync ? 'Menyimpan...' : 'Push Database Sekarang'}</span>
                </button>
              </div>

              <div className="bg-white/80 p-3.5 rounded-xl border border-emerald-200 flex flex-col justify-between gap-2 shadow-2xs">
                <div>
                  <div className="flex items-center gap-1.5 text-emerald-900 font-extrabold text-xs">
                    <ArrowDownCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Pull Manual dari Drive</span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Tarik dan terapkan snapshot database terbaru dari folder Google Drive ke aplikasi ini.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleLoadDirectFileOrLatest()}
                  disabled={isProcessingSync || isScanningFolder}
                  className="w-full py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 transition cursor-pointer shadow-2xs mt-1"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isProcessingSync ? 'Memuat...' : 'Pull Database Sekarang'}</span>
                </button>
              </div>
            </div>

            {/* Auto-load upon login switch */}
            <div className="p-3.5 rounded-xl bg-white border border-indigo-200/80 flex items-center justify-between gap-3 shadow-2xs">
              <div className="flex items-center gap-2.5">
                <Sparkles className="w-4 h-4 text-indigo-600" />
                <div>
                  <span className="text-xs font-extrabold text-slate-900 block">
                    Muat Database Otomatis Saat Mengakses / Login Aplikasi
                  </span>
                  <p className="text-[11px] text-slate-500">
                    Ketika pengguna membuka atau login aplikasi, sistem secara otomatis mengecek dan menerapkan snapshot database terbaru dari folder Google Drive ini.
                  </p>
                </div>
              </div>

              <label className="relative inline-flex items-center cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={autoLoadOnLoginState}
                  onChange={handleToggleAutoLoadOnLogin}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
              </label>
            </div>

            {/* Discovered JSON Files in Public Shared Folder */}
            {publicDiscoveredFiles.length > 0 && (
              <div className="space-y-2 pt-1">
                <span className="text-xs font-extrabold text-slate-800 block flex items-center gap-1.5">
                  <FileJson className="w-4 h-4 text-indigo-600" />
                  <span>Berkas Database Ditemukan di Folder ({publicDiscoveredFiles.length}):</span>
                </span>
                <div className="max-h-40 overflow-y-auto rounded-xl border border-indigo-200 divide-y divide-indigo-100 bg-white">
                  {publicDiscoveredFiles.map((file) => (
                    <div
                      key={file.id}
                      className="p-2.5 px-3 flex items-center justify-between gap-3 text-xs hover:bg-indigo-50/70 transition"
                    >
                      <div className="flex items-center gap-2 truncate">
                        <FileJson className="w-4 h-4 text-indigo-600 shrink-0" />
                        <span className="font-bold text-slate-800 truncate">{file.name}</span>
                        <span className="text-[10px] font-mono text-slate-400">({file.id.substring(0, 8)}...)</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleLoadDirectFileOrLatest(file.id)}
                        disabled={isProcessingSync}
                        className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer shrink-0 transition"
                      >
                        <ArrowDownCircle className="w-3.5 h-3.5" />
                        <span>Terapkan</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Section 2: Google Drive Authentication & Auto-Sync Center */}
          <div className="bg-slate-50 rounded-2xl p-4 sm:p-5 border border-slate-200">
            {!driveStatus.isSignedIn ? (
              <div className="space-y-3.5">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Cloud className="w-4 h-4 text-blue-600" />
                    <span>Kaitkan Akun Google (Bebas Error Origin Mismatch)</span>
                  </h4>
                  <p className="text-xs text-slate-500 mt-1">
                    Hubungkan akun Google Anda untuk mengakses &amp; menimpa otomatis file utama <strong>si_pupuk_db</strong> di seluruh perangkat dan browser.
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-blue-50/90 border border-blue-200 text-[11px] text-blue-950 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-bold">Saran Login Google: </span>
                    <span className="font-mono font-bold bg-white px-1.5 py-0.5 rounded border border-blue-200">
                      prastmedia.pro@gmail.com
                    </span>
                    <span className="mx-1.5">&bull;</span>
                    <span className="font-bold">Password: </span>
                    <span className="font-mono font-bold bg-white px-1.5 py-0.5 rounded border border-blue-200">
                      Pras1505
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setModalEmailInput(SUGGESTED_GOOGLE_EMAIL);
                      setModalPasswordInput(SUGGESTED_GOOGLE_PASSWORD);
                    }}
                    className="px-2 py-0.5 rounded bg-blue-600 hover:bg-blue-700 text-white font-bold text-[10px] cursor-pointer"
                  >
                    Isi Otomatis
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="email"
                    value={modalEmailInput}
                    onChange={(e) => setModalEmailInput(e.target.value)}
                    placeholder="Email Google (cth: prastmedia.pro@gmail.com)"
                    className="px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <input
                    type="password"
                    value={modalPasswordInput}
                    onChange={(e) => setModalPasswordInput(e.target.value)}
                    placeholder="Password Google"
                    className="px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <button
                    type="button"
                    onClick={handleSignIn}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold rounded-xl shadow-xs transition cursor-pointer"
                  >
                    <svg className="w-4 h-4 bg-white rounded p-0.5" viewBox="0 0 48 48">
                      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                    </svg>
                    <span>Login &amp; Kaitkan Google</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  {driveStatus.user?.photoURL ? (
                    <img
                      src={driveStatus.user.photoURL}
                      alt="Google User"
                      className="w-10 h-10 rounded-full border border-slate-300 object-cover"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center font-bold">
                      {driveStatus.user?.displayName?.[0] || 'G'}
                    </div>
                  )}
                  <div>
                    <div className="flex items-center gap-2">
                      <h4 className="text-xs sm:text-sm font-black text-slate-900">
                        {driveStatus.user?.displayName || 'Google User'}
                      </h4>
                      <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[10px] font-extrabold flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" /> Terhubung (OAuth)
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">{driveStatus.user?.email}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={loadFoldersList}
                    disabled={isLoadingFolders}
                    className="p-2 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 transition cursor-pointer text-xs font-semibold flex items-center gap-1.5"
                    title="Muat Ulang Folder"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isLoadingFolders ? 'animate-spin' : ''}`} />
                    <span className="hidden sm:inline">Refresh</span>
                  </button>
                  <button
                    onClick={handleSignOut}
                    className="p-2 px-3 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 transition cursor-pointer text-xs font-bold flex items-center gap-1.5"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Putuskan</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Section 3: Active Google Drive Folder Setup */}
          {driveStatus.isSignedIn && (
            <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                <div>
                  <h4 className="text-sm font-black text-slate-900 flex items-center gap-2">
                    <Folder className="w-4 h-4 text-amber-500" />
                    <span>Folder Penyimpanan Pusat Google Drive</span>
                  </h4>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Semua berkas snapshot JSON akan disimpan &amp; disinkronkan ke dalam folder ini
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleCreateDefaultFolder}
                  className="px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer self-start sm:self-auto"
                >
                  <FolderPlus className="w-4 h-4 text-amber-600" />
                  <span>Kaitkan Folder Pusat ({DESIGNATED_DRIVE_FOLDER_NAME})</span>
                </button>
              </div>

              {/* Active Folder Card */}
              {driveStatus.activeFolder ? (
                <div className="p-3.5 rounded-xl bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-xl bg-blue-600 text-white">
                      <Folder className="w-5 h-5" />
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-blue-700 uppercase tracking-wider block">
                        Folder Aktif Terpilih
                      </span>
                      <strong className="text-sm font-black text-slate-900 block">
                        {driveStatus.activeFolder.name}
                      </strong>
                      <span className="text-[10px] font-mono text-slate-500">
                        ID: {driveStatus.activeFolder.id}
                      </span>
                    </div>
                  </div>

                  <a
                    href={driveStatus.activeFolder.webViewLink || DESIGNATED_DRIVE_FOLDER_LINK}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 bg-white hover:bg-blue-50 border border-blue-300 text-blue-700 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer self-start sm:self-auto"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Buka di Google Drive</span>
                  </a>
                </div>
              ) : (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center gap-3">
                  <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
                  <div>
                    <strong className="font-bold block">Belum ada folder yang dipilih:</strong>
                    <span>Klik tombol &quot;Kaitkan Folder Pusat&quot; di atas atau pilih salah satu folder di bawah ini.</span>
                  </div>
                </div>
              )}

              {/* Folder Selector List */}
              {folders.length > 0 && (
                <div className="space-y-2 pt-2">
                  <span className="text-xs font-bold text-slate-700 block">
                    Pilih Dari Folder Google Drive Lainnya:
                  </span>
                  <div className="max-h-36 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100 bg-slate-50/60">
                    {folders.map((f) => {
                      const isSelected = driveStatus.activeFolder?.id === f.id;
                      return (
                        <div
                          key={f.id}
                          onClick={() => handleSelectFolder(f)}
                          className={`p-2.5 px-3 flex items-center justify-between gap-3 text-xs cursor-pointer transition ${
                            isSelected
                              ? 'bg-blue-100 text-blue-900 font-bold'
                              : 'hover:bg-slate-100 text-slate-800'
                          }`}
                        >
                          <div className="flex items-center gap-2 truncate">
                            <Folder className={`w-4 h-4 ${isSelected ? 'text-blue-700' : 'text-slate-400'}`} />
                            <span className="truncate">{f.name}</span>
                          </div>
                          {isSelected ? (
                            <span className="px-2 py-0.5 rounded-full bg-blue-600 text-white text-[10px] font-bold shrink-0 flex items-center gap-1">
                              <Check className="w-3 h-3" /> Dipilih
                            </span>
                          ) : (
                            <span className="text-[11px] text-slate-400 font-normal shrink-0">
                              Klik untuk pilih
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Auto Sync Toggle */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <RefreshCw className={`w-4 h-4 text-emerald-600 ${driveStatus.autoSyncEnabled ? 'animate-spin-slow' : ''}`} />
                  <div>
                    <span className="text-xs font-extrabold text-slate-900 block">
                      Otomatis Sinkronkan Saat Data Berubah (Auto-Sync)
                    </span>
                    <p className="text-[11px] text-slate-500">
                      Setiap kali data e-RDKK atau transaksi ditambahkan/diubah, salinan JSON langsung diperbarui ke Google Drive.
                    </p>
                  </div>
                </div>

                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={driveStatus.autoSyncEnabled}
                    onChange={handleToggleAutoSync}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
                </label>
              </div>
            </div>
          )}

          {/* Section 4: Manual Backup & Files in Folder */}
          {driveStatus.isSignedIn && driveStatus.activeFolder && (
            <div className="space-y-4">
              {/* Manual Backup Trigger Card */}
              <div className="bg-slate-50 rounded-2xl p-4 sm:p-5 border border-slate-200 space-y-3">
                <div className="flex items-center gap-2">
                  <ArrowUpCircle className="w-4 h-4 text-blue-600" />
                  <h4 className="text-xs sm:text-sm font-black text-slate-900">
                    Simpan Salinan Snapshot JSON Sekarang
                  </h4>
                </div>

                <div className="flex flex-col sm:flex-row items-center gap-2">
                  <input
                    type="text"
                    value={customBackupName}
                    onChange={(e) => setCustomBackupName(e.target.value)}
                    placeholder="Default: si_pupuk_db.json (Langsung menimpa file utama)"
                    className="w-full sm:flex-1 px-3.5 py-2 text-xs rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <button
                    type="button"
                    onClick={handleManualBackup}
                    disabled={isProcessingSync}
                    className="w-full sm:w-auto px-4 py-2 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs font-bold rounded-xl flex items-center justify-center gap-2 transition shadow-xs cursor-pointer shrink-0"
                  >
                    <Upload className="w-4 h-4" />
                    <span>{isProcessingSync ? 'Menyimpan...' : 'Unggah ke Google Drive'}</span>
                  </button>
                </div>
              </div>

              {/* Files in Folder Table */}
              <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-xs space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h4 className="text-xs sm:text-sm font-black text-slate-900 flex items-center gap-2">
                      <FileJson className="w-4 h-4 text-indigo-600" />
                      <span>Berkas Database JSON di Folder Google Drive ({filesInFolder.length})</span>
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      Pilih salah satu berkas JSON untuk dimuat / dipulihkan langsung ke aplikasi
                    </p>
                  </div>
                  <button
                    onClick={() => driveStatus.activeFolder && loadFolderFiles(driveStatus.activeFolder.id)}
                    disabled={isLoadingFiles}
                    className="p-1.5 px-2.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isLoadingFiles ? 'animate-spin' : ''}`} />
                    <span>Segarkan</span>
                  </button>
                </div>

                {isLoadingFiles ? (
                  <div className="py-8 text-center text-slate-500 text-xs flex flex-col items-center justify-center gap-2">
                    <RefreshCw className="w-5 h-5 animate-spin text-blue-600" />
                    <span>Memuat berkas dari Google Drive...</span>
                  </div>
                ) : filesInFolder.length === 0 ? (
                  <div className="py-8 text-center text-slate-400 text-xs border border-dashed border-slate-200 rounded-xl">
                    Belum ada berkas JSON di folder Google Drive ini. Klik &quot;Unggah ke Google Drive&quot; di atas untuk membuat snapshot pertama.
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-slate-200 max-h-56">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="bg-slate-100 text-slate-700 font-extrabold uppercase text-[10px] border-b border-slate-200 sticky top-0">
                        <tr>
                          <th className="p-2.5">Nama Berkas JSON</th>
                          <th className="p-2.5">Ukuran</th>
                          <th className="p-2.5">Terakhir Diubah</th>
                          <th className="p-2.5 text-right">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-slate-700">
                        {filesInFolder.map((file) => (
                          <tr key={file.id} className="hover:bg-blue-50/60 transition">
                            <td className="p-2.5 font-bold flex items-center gap-2">
                              <FileJson className="w-4 h-4 text-indigo-600 shrink-0" />
                              <span className="truncate max-w-xs">{file.name}</span>
                            </td>
                            <td className="p-2.5 font-mono text-[11px] text-slate-500">
                              {file.size ? `${(Number(file.size) / 1024).toFixed(1)} KB` : '-'}
                            </td>
                            <td className="p-2.5 text-[11px] text-slate-500">
                              {file.modifiedTime
                                ? new Date(file.modifiedTime).toLocaleString('id-ID', {
                                    dateStyle: 'short',
                                    timeStyle: 'short',
                                  })
                                : '-'}
                            </td>
                            <td className="p-2.5 text-right space-x-1">
                              {file.webViewLink && (
                                <a
                                  href={file.webViewLink}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="p-1.5 px-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-[11px] font-bold inline-flex items-center gap-1"
                                  title="Lihat di Google Drive"
                                >
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedFileToRestore(file);
                                  setIsConfirmRestoreOpen(true);
                                }}
                                className="p-1.5 px-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[11px] font-bold inline-flex items-center gap-1 shadow-2xs transition cursor-pointer"
                              >
                                <ArrowDownCircle className="w-3.5 h-3.5" />
                                <span>Muat ke Aplikasi</span>
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="bg-slate-100 p-4 px-6 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500 shrink-0">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>Koneksi aman dengan Google Workspace Drive API &amp; Cloud Hub</span>
          </div>
          <button
            onClick={onClose}
            className="px-4 py-2 bg-white hover:bg-slate-200 text-slate-700 border border-slate-300 font-bold rounded-xl transition cursor-pointer"
          >
            Tutup
          </button>
        </div>
      </div>

      {/* Confirmation Dialog for Restoring from Drive */}
      {isConfirmRestoreOpen && selectedFileToRestore && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4 animate-scale-in">
            <div className="flex items-center gap-3 text-amber-600">
              <div className="p-3 bg-amber-100 rounded-xl">
                {isProcessingSync ? (
                  <RefreshCw className="w-6 h-6 text-emerald-700 animate-spin" />
                ) : (
                  <AlertTriangle className="w-6 h-6 text-amber-700" />
                )}
              </div>
              <div>
                <h4 className="font-black text-slate-900 text-base">
                  {isProcessingSync ? 'Sedang Memuat Database...' : 'Konfirmasi Pemulihan Database'}
                </h4>
                <p className="text-xs text-slate-500">
                  Terapkan snapshot database dari Google Drive
                </p>
              </div>
            </div>

            {isProcessingSync ? (
              <div className="p-5 rounded-2xl bg-emerald-50/80 border border-emerald-200 text-center space-y-3 animate-fade-in">
                <div className="relative w-12 h-12 mx-auto flex items-center justify-center">
                  <div className="absolute inset-0 rounded-full border-4 border-emerald-200" />
                  <div className="absolute inset-0 rounded-full border-4 border-emerald-600 border-t-transparent animate-spin" />
                  <Database className="w-5 h-5 text-emerald-700 animate-pulse" />
                </div>
                <div className="space-y-1">
                  <div className="text-xs font-black text-slate-900">
                    Sedang Memuat &amp; Memulihkan Data dari &quot;{selectedFileToRestore.name}&quot;...
                  </div>
                  <p className="text-[11px] text-emerald-800">
                    Menyinkronkan Master Petani, Transaksi, Wilayah &amp; Desa ke aplikasi...
                  </p>
                </div>
                <div className="w-full bg-white h-2.5 rounded-full overflow-hidden border border-emerald-200 relative">
                  <div className="w-full h-full bg-gradient-to-r from-emerald-500 via-teal-500 to-blue-600 rounded-full animate-progress-indeterminate" />
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-600 leading-relaxed">
                Anda akan memuat file <strong className="text-slate-900 font-bold">&quot;{selectedFileToRestore.name}&quot;</strong> dari Google Drive ke sistem. Seluruh data lokal dan server akan disinkronkan sesuai data dalam file ini.
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={isProcessingSync}
                onClick={() => {
                  setIsConfirmRestoreOpen(false);
                  setSelectedFileToRestore(null);
                }}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-700 text-xs font-bold rounded-xl transition cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleTriggerRestore}
                disabled={isProcessingSync}
                className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 shadow-sm transition cursor-pointer"
              >
                {isProcessingSync ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Sedang Memuat Database...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4" />
                    <span>Terapkan Sekarang</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

