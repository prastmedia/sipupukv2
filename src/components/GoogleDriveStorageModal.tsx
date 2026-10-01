import React, { useState, useEffect } from 'react';
import {
  X,
  HardDrive,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Folder,
  FileJson,
  Download,
  Upload,
  ExternalLink,
  ShieldCheck,
  Check,
  Clock,
  Database,
  ArrowDownCircle,
  ArrowUpCircle,
  Globe,
  Sparkles,
  Layers,
  Lock,
} from 'lucide-react';
import {
  signInWithGoogleDrive,
  signOutGoogleDrive,
  subscribeGoogleDriveStatus,
  getGoogleDriveStatus,
  pushCurrentDatabaseToGoogleDrive,
  pullLatestDatabaseFromGoogleDrive,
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
  GoogleDriveStatus,
} from '../utils/googleDriveService';
import { PetaniRecord } from '../types/fertilizer';
import { TransaksiKartuTani, TransaksiIpubers } from '../types/transaksi';
import { formatKg } from '../utils/analytics';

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
  const [isProcessingSync, setIsProcessingSync] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [customBackupName, setCustomBackupName] = useState('');
  const [autoLoadOnLoginState, setAutoLoadOnLoginState] = useState<boolean>(() =>
    getAutoLoadOnLogin()
  );
  const [isScanningFolder, setIsScanningFolder] = useState(false);
  const [publicFiles, setPublicFiles] = useState<Array<{ id: string; name: string }>>([
    { id: '1KID7n3LlfuewI6ztDfAn02RZulH-3Og-', name: 'si_pupuk_db.json' },
  ]);

  // Subscribe to drive status updates
  useEffect(() => {
    const unsub = subscribeGoogleDriveStatus((status) => {
      setDriveStatus(status);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (isOpen) {
      handleScanFolder();
    }
  }, [isOpen]);

  const handleScanFolder = async () => {
    setIsScanningFolder(true);
    setActionError(null);
    try {
      const files = await scanPublicDriveFolder(DESIGNATED_DRIVE_FOLDER_ID);
      if (files.length > 0) {
        setPublicFiles(files);
      }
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

  // Push / Backup handler
  const handleManualBackup = async () => {
    const fileName = customBackupName.trim()
      ? customBackupName.trim().endsWith('.json')
        ? customBackupName.trim()
        : `${customBackupName.trim()}.json`
      : DEFAULT_DRIVE_DB_FILENAME;

    setIsProcessingSync(true);
    setActionError(null);
    setActionSuccess(null);

    try {
      const uploaded = await pushCurrentDatabaseToGoogleDrive(fileName);
      const msg = `Database "${uploaded?.file?.name || fileName}" berhasil diunggah & dicadangkan ke Google Drive!`;
      setActionSuccess(msg);
      showToast(msg);
      setCustomBackupName('');
      await handleScanFolder();
    } catch (err: any) {
      setActionError(err?.message || 'Gagal mencadangkan database ke Google Drive.');
    } finally {
      setIsProcessingSync(false);
    }
  };

  // Pull / Restore handler
  const handleTriggerRestore = async (targetFileId?: string) => {
    setIsProcessingSync(true);
    setActionError(null);
    setActionSuccess(null);

    try {
      let snapshotToApply: any = null;
      let loadedFileName = DEFAULT_DRIVE_DB_FILENAME;

      if (targetFileId && targetFileId !== 'server_single_db_snapshot') {
        snapshotToApply = await fetchPublicDriveDatabaseJson(targetFileId);
      } else {
        const result = await pullLatestDatabaseFromGoogleDrive(DESIGNATED_DRIVE_FOLDER_ID);
        snapshotToApply = result.snapshot;
        loadedFileName = result.file?.name || DEFAULT_DRIVE_DB_FILENAME;
      }

      if (onApplyDatabaseSnapshot && snapshotToApply) {
        await onApplyDatabaseSnapshot(snapshotToApply);
      }

      const msg = `Database berhasil dipulihkan & dimuat dari Google Drive ("${loadedFileName}")!`;
      setActionSuccess(msg);
      showToast(msg);
    } catch (err: any) {
      setActionError(err?.message || 'Gagal memulihkan database dari Google Drive.');
    } finally {
      setIsProcessingSync(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs overflow-y-auto animate-fade-in">
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 max-w-2xl w-full overflow-hidden my-6 max-h-[92vh] flex flex-col">
        {/* Header Modal */}
        <div className="bg-gradient-to-r from-blue-700 via-indigo-700 to-emerald-800 text-white p-5 sm:p-6 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-white/15 flex items-center justify-center backdrop-blur-sm border border-white/20">
              <HardDrive className="w-6 h-6 text-emerald-300" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-black tracking-tight flex items-center gap-2">
                <span>Pusat Database Google Drive</span>
                <span className="px-2 py-0.5 rounded-full bg-emerald-400/30 text-emerald-100 text-[10px] font-bold uppercase tracking-wider">
                  Folder Tunggal Resmi
                </span>
              </h3>
              <p className="text-xs text-blue-100 mt-0.5">
                Sinkronisasi &amp; Pemulihan Database e-RDKK, Transaksi, dan Wilayah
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
        <div className="p-5 sm:p-6 space-y-5 overflow-y-auto flex-1 text-slate-800">
          {actionError && (
            <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div className="flex-1">
                <strong className="font-bold block">Pemberitahuan:</strong>
                <span>{actionError}</span>
              </div>
            </div>
          )}

          {actionSuccess && (
            <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              <div className="flex-1">
                <strong className="font-bold block">Berhasil:</strong>
                <span>{actionSuccess}</span>
              </div>
            </div>
          )}

          {/* Active Folder Info Box (Single Designated Folder) */}
          <div className="bg-gradient-to-br from-indigo-50 to-blue-50/80 rounded-2xl p-4 border border-indigo-200/90 shadow-2xs space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-indigo-600 text-white rounded-xl shrink-0">
                  <Folder className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                    <span>{DESIGNATED_DRIVE_FOLDER_NAME}</span>
                    <span className="px-2 py-0.5 rounded bg-indigo-200 text-indigo-900 text-[10px] font-bold">
                      Editor (Siapa Saja yang Memiliki Link)
                    </span>
                  </h4>
                  <p className="text-[11px] text-slate-600 font-mono mt-0.5 break-all">
                    Folder ID: {DESIGNATED_DRIVE_FOLDER_ID}
                  </p>
                </div>
              </div>

              <a
                href={DESIGNATED_DRIVE_FOLDER_LINK}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[11px] flex items-center gap-1.5 shrink-0 transition self-start sm:self-auto shadow-2xs"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Buka Folder di Drive</span>
              </a>
            </div>

            <div className="flex items-center justify-between text-[11px] pt-2 border-t border-indigo-200/60">
              <span className="text-slate-600">Akun Pengait Terhubung:</span>
              <span className="font-bold text-indigo-900">{SUGGESTED_GOOGLE_EMAIL}</span>
            </div>
          </div>

          {/* Action Center: 2 Big Direct Action Buttons (Restore & Backup) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {/* Action 1: Pull / Restore */}
            <div className="bg-white rounded-2xl p-4 border-2 border-emerald-500 shadow-xs flex flex-col justify-between space-y-3">
              <div>
                <div className="flex items-center gap-2 text-emerald-800 font-black text-xs uppercase tracking-wider">
                  <ArrowDownCircle className="w-4 h-4 text-emerald-600" />
                  <span>Pulihkan (Restore) Database</span>
                </div>
                <p className="text-[11px] text-slate-600 mt-1">
                  Unduh dan terapkan database terbaru dari berkas <code>si_pupuk_db.json</code> di Google Drive.
                </p>
              </div>

              <button
                type="button"
                onClick={() => handleTriggerRestore()}
                disabled={isProcessingSync}
                className="w-full py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs transition flex items-center justify-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
              >
                {isProcessingSync ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Memproses...</span>
                  </>
                ) : (
                  <>
                    <Download className="w-3.5 h-3.5" />
                    <span>Tarik &amp; Pulihkan Database Sekarang</span>
                  </>
                )}
              </button>
            </div>

            {/* Action 2: Push / Backup */}
            <div className="bg-white rounded-2xl p-4 border-2 border-blue-500 shadow-xs flex flex-col justify-between space-y-3">
              <div>
                <div className="flex items-center gap-2 text-blue-800 font-black text-xs uppercase tracking-wider">
                  <ArrowUpCircle className="w-4 h-4 text-blue-600" />
                  <span>Cadangkan (Backup) Database</span>
                </div>
                <p className="text-[11px] text-slate-600 mt-1">
                  Unggah snapshot data aplikasi saat ini ke berkas <code>si_pupuk_db.json</code> di Google Drive.
                </p>
              </div>

              <button
                type="button"
                onClick={handleManualBackup}
                disabled={isProcessingSync}
                className="w-full py-2.5 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-black text-xs transition flex items-center justify-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
              >
                {isProcessingSync ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Memproses...</span>
                  </>
                ) : (
                  <>
                    <Upload className="w-3.5 h-3.5" />
                    <span>Unggah &amp; Cadangkan ke Drive</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Current Local Database Summary */}
          <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200 text-xs">
            <div className="flex items-center justify-between text-slate-700 mb-1.5">
              <span className="font-bold flex items-center gap-1.5">
                <Database className="w-3.5 h-3.5 text-slate-500" />
                <span>Status Data Master &amp; Transaksi Saat Ini:</span>
              </span>
              <span className="text-[10px] text-slate-500">
                Terakhir Diperbarui: {new Date(driveStatus.lastSyncedAt || Date.now()).toLocaleTimeString('id-ID')}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 font-mono text-[11px]">
              <div className="bg-white p-2 rounded-lg border border-slate-200">
                <span className="text-slate-500 text-[10px] block">Petani e-RDKK</span>
                <span className="font-black text-slate-900">{records.length.toLocaleString('id-ID')}</span>
              </div>
              <div className="bg-white p-2 rounded-lg border border-slate-200">
                <span className="text-slate-500 text-[10px] block">Kartu Tani</span>
                <span className="font-black text-emerald-700">{kartuTaniRecords.length.toLocaleString('id-ID')}</span>
              </div>
              <div className="bg-white p-2 rounded-lg border border-slate-200">
                <span className="text-slate-500 text-[10px] block">i-Pubers</span>
                <span className="font-black text-blue-700">{ipubersRecords.length.toLocaleString('id-ID')}</span>
              </div>
              <div className="bg-white p-2 rounded-lg border border-slate-200">
                <span className="text-slate-500 text-[10px] block">File Google Drive</span>
                <span className="font-black text-indigo-700">{publicFiles.length} berkas</span>
              </div>
            </div>
          </div>

          {/* Auto-load toggle */}
          <div className="flex items-center justify-between p-3 rounded-2xl bg-slate-50 border border-slate-200 text-xs">
            <div>
              <span className="font-bold text-slate-800 block">Otomatis Muat Database Saat Login</span>
              <span className="text-[11px] text-slate-500">
                Memastikan setiap sesi baru langsung menyelaraskan data dari folder Google Drive
              </span>
            </div>
            <button
              type="button"
              onClick={handleToggleAutoLoadOnLogin}
              className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer ${
                autoLoadOnLoginState ? 'bg-emerald-600' : 'bg-slate-300'
              }`}
            >
              <div
                className={`w-5 h-5 rounded-full bg-white transition-transform absolute top-0.5 left-0.5 shadow-xs ${
                  autoLoadOnLoginState ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </div>

        {/* Footer Modal */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs transition cursor-pointer"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
};
