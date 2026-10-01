import React, { useState, useEffect } from 'react';
import {
  Database,
  Folder,
  FileJson,
  Download,
  RefreshCw,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  Shield,
  Layers,
  Sparkles,
  HardDrive,
} from 'lucide-react';
import {
  DESIGNATED_DRIVE_FOLDER_ID,
  DESIGNATED_DRIVE_FOLDER_NAME,
  DESIGNATED_DRIVE_FOLDER_LINK,
  DEFAULT_DRIVE_DB_FILENAME,
  fetchPublicDriveDatabaseJson,
  pullLatestDatabaseFromGoogleDrive,
  scanPublicDriveFolder,
  hasSnapshotActualData,
} from '../utils/googleDriveService';

interface DriveDbFileItem {
  id: string;
  name: string;
  size?: string;
  modifiedTime?: string;
  description?: string;
}

interface StartupDatabaseSelectScreenProps {
  onDatabaseRestored: (snapshotData: any, fileName: string) => Promise<void>;
  showToast: (msg: string) => void;
}

export const StartupDatabaseSelectScreen: React.FC<StartupDatabaseSelectScreenProps> = ({
  onDatabaseRestored,
  showToast,
}) => {
  const [fileList, setFileList] = useState<DriveDbFileItem[]>([
    {
      id: '1KID7n3LlfuewI6ztDfAn02RZulH-3Og-',
      name: 'si_pupuk_db.json',
      description: 'Database Master Utama SI-PUPUK (5.138 Petani, 267k Kartu Tani, 48k i-Pubers)',
    },
  ]);
  const [selectedFileId, setSelectedFileId] = useState<string>('1KID7n3LlfuewI6ztDfAn02RZulH-3Og-');
  const [isLoadingList, setIsLoadingList] = useState<boolean>(false);
  const [isRestoring, setIsRestoring] = useState<boolean>(false);
  const [restoreProgressText, setRestoreProgressText] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Scan the folder on startup
  useEffect(() => {
    loadDriveFolderFiles();
  }, []);

  const loadDriveFolderFiles = async () => {
    setIsLoadingList(true);
    setErrorMsg(null);
    try {
      const scanned = await scanPublicDriveFolder(DESIGNATED_DRIVE_FOLDER_ID);
      if (scanned && scanned.length > 0) {
        // Map scanned files and ensure primary si_pupuk_db.json is at the top
        const items: DriveDbFileItem[] = scanned.map((f) => ({
          id: f.id,
          name: f.name,
          description:
            f.name.toLowerCase().includes('si_pupuk') || f.name.toLowerCase().includes('master')
              ? 'Database Produksi Resmi SI-PUPUK'
              : 'Berkas Database JSON Google Drive',
        }));

        setFileList(items);
        // Default select the first item or si_pupuk_db
        const defaultItem = items.find((i) => i.name.toLowerCase().includes('si_pupuk')) || items[0];
        if (defaultItem) {
          setSelectedFileId(defaultItem.id);
        }
      }
    } catch (err: any) {
      console.warn('Scan warning:', err);
    } finally {
      setIsLoadingList(false);
    }
  };

  const handleSelectAndRestore = async (targetFileId?: string) => {
    const fileIdToLoad = targetFileId || selectedFileId;
    const selectedItem = fileList.find((f) => f.id === fileIdToLoad) || {
      id: fileIdToLoad,
      name: DEFAULT_DRIVE_DB_FILENAME,
    };

    setIsRestoring(true);
    setErrorMsg(null);
    setRestoreProgressText(`Menghubungkan ke folder Google Drive (${DESIGNATED_DRIVE_FOLDER_NAME})...`);

    try {
      await new Promise((r) => setTimeout(r, 150));
      setRestoreProgressText(`Mengunduh berkas database "${selectedItem.name}"...`);

      let snapshotData: any = null;

      // 1. Direct Server Single-DB & Cloud Hub (ultra-fast, pre-cached master snapshot)
      try {
        const singleResp = await fetch('/api/single-db');
        if (singleResp.ok) {
          const singleData = await singleResp.json();
          if (hasSnapshotActualData(singleData)) {
            snapshotData = singleData;
          }
        }
      } catch (err0) {
        console.warn('Single-db endpoint warning, trying gdrive download:', err0);
      }

      // 2. Direct Google Drive Pull Hub
      if (!snapshotData || !hasSnapshotActualData(snapshotData)) {
        try {
          const pullResult = await pullLatestDatabaseFromGoogleDrive(DESIGNATED_DRIVE_FOLDER_ID);
          if (pullResult && pullResult.snapshot && hasSnapshotActualData(pullResult.snapshot)) {
            snapshotData = pullResult.snapshot;
          }
        } catch (err1) {
          console.warn('Pull hub warning, trying direct file download:', err1);
        }
      }

      // 3. Direct download by Google Drive file ID / URL proxy
      if (!snapshotData || !hasSnapshotActualData(snapshotData)) {
        try {
          if (fileIdToLoad && fileIdToLoad !== 'server_single_db_snapshot') {
            const directFileJson = await fetchPublicDriveDatabaseJson(fileIdToLoad);
            if (hasSnapshotActualData(directFileJson)) {
              snapshotData = directFileJson;
            }
          }
        } catch (err2) {
          console.warn('Direct file download warning:', err2);
        }
      }

      if (!snapshotData || !hasSnapshotActualData(snapshotData)) {
        throw new Error(
          `Tidak dapat memuat berkas database "${selectedItem.name}" dari Google Drive. Pastikan folder Google Drive diatur ke "Siapa saja yang memiliki link".`
        );
      }

      setRestoreProgressText('Mengekstrak dan memulihkan data (5.138 Petani, 267k Transaksi, Wilayah & Akun)...');
      await new Promise((r) => setTimeout(r, 200));

      await onDatabaseRestored(snapshotData, selectedItem.name);
      showToast(`Database "${selectedItem.name}" berhasil dimuat! Silakan login.`);
    } catch (err: any) {
      setErrorMsg(
        err?.message || 'Gagal memulihkan database dari Google Drive. Silakan coba kembali.'
      );
      setIsRestoring(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950 text-slate-100 flex flex-col justify-between selection:bg-emerald-500 selection:text-white relative overflow-hidden">
      {/* Background glowing ambient circles */}
      <div className="absolute -top-32 -left-32 w-96 h-96 bg-emerald-600/15 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-32 -right-32 w-96 h-96 bg-blue-600/15 rounded-full blur-3xl pointer-events-none" />

      {/* Top Brand Bar */}
      <header className="p-6 sm:p-8 flex items-center justify-between max-w-6xl w-full mx-auto relative z-10">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-emerald-500 to-teal-400 flex items-center justify-center shadow-lg shadow-emerald-500/20 text-slate-950 font-black">
            <Database className="w-6 h-6 text-slate-950" />
          </div>
          <div>
            <h1 className="text-lg font-black tracking-tight text-white flex items-center gap-2">
              <span>SI-PUPUK</span>
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 text-[10px] font-bold tracking-wider uppercase">
                Database Loader
              </span>
            </h1>
            <p className="text-xs text-slate-400">
              Sistem Informasi Manajemen Pupuk Bersubsidi &amp; Rekap e-RDKK
            </p>
          </div>
        </div>

        <a
          href={DESIGNATED_DRIVE_FOLDER_LINK}
          target="_blank"
          rel="noopener noreferrer"
          className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-slate-800/80 hover:bg-slate-700/80 border border-slate-700 text-xs font-semibold text-slate-300 hover:text-white transition backdrop-blur-md"
        >
          <Folder className="w-3.5 h-3.5 text-emerald-400" />
          <span>Buka Folder Google Drive</span>
          <ExternalLink className="w-3 h-3 ml-0.5 text-slate-400" />
        </a>
      </header>

      {/* Main Container */}
      <main className="flex-1 flex items-center justify-center p-4 sm:p-6 relative z-10">
        <div className="max-w-2xl w-full bg-slate-900/90 border border-slate-800 rounded-3xl p-6 sm:p-8 shadow-2xl backdrop-blur-xl space-y-6">
          {/* Step Badge & Title */}
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-bold">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Langkah 1 dari 2: Pilih &amp; Muat Database</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight">
              Pilih Berkas Database dari Google Drive
            </h2>
            <p className="text-xs sm:text-sm text-slate-400">
              Aplikasi terhubung ke folder Google Drive bersama. Pilih berkas JSON database di bawah untuk dimuat dan dipulihkan sebelum masuk ke halaman login.
            </p>
          </div>

          {/* Folder Target Banner */}
          <div className="p-4 rounded-2xl bg-slate-950/60 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 shrink-0">
                <Folder className="w-5 h-5" />
              </div>
              <div className="overflow-hidden">
                <span className="font-bold text-white block truncate">{DESIGNATED_DRIVE_FOLDER_NAME}</span>
                <span className="text-[11px] font-mono text-slate-400 truncate block">
                  Folder ID: {DESIGNATED_DRIVE_FOLDER_ID}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 self-start sm:self-auto">
              <button
                type="button"
                onClick={loadDriveFolderFiles}
                disabled={isLoadingList || isRestoring}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition border border-slate-700 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoadingList ? 'animate-spin' : ''}`} />
                <span>Pindai Ulang</span>
              </button>
            </div>
          </div>

          {/* Error Message if any */}
          {errorMsg && (
            <div className="p-4 rounded-2xl bg-rose-950/50 border border-rose-800/80 text-rose-200 text-xs flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
              <div className="flex-1">
                <strong className="font-bold block text-rose-300">Pemberitahuan:</strong>
                <span>{errorMsg}</span>
              </div>
            </div>
          )}

          {/* List of JSON Database Files */}
          <div className="space-y-2.5">
            <label className="text-xs font-bold text-slate-300 flex items-center justify-between">
              <span>Berkas JSON Database yang Tersedia di Folder:</span>
              <span className="text-[11px] text-slate-400 font-normal">
                {fileList.length} berkas ditemukan
              </span>
            </label>

            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {fileList.map((file) => {
                const isSelected = selectedFileId === file.id;
                return (
                  <div
                    key={file.id}
                    onClick={() => !isRestoring && setSelectedFileId(file.id)}
                    className={`p-3.5 rounded-2xl border transition flex items-center justify-between gap-3 cursor-pointer ${
                      isSelected
                        ? 'bg-emerald-500/10 border-emerald-500 shadow-md ring-1 ring-emerald-500/30'
                        : 'bg-slate-950/40 border-slate-800 hover:border-slate-700 hover:bg-slate-950/70'
                    } ${isRestoring ? 'pointer-events-none opacity-60' : ''}`}
                  >
                    <div className="flex items-center gap-3 overflow-hidden">
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                          isSelected
                            ? 'bg-emerald-500 text-slate-950'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        <FileJson className="w-5 h-5" />
                      </div>
                      <div className="overflow-hidden">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-xs sm:text-sm text-white truncate">
                            {file.name}
                          </span>
                          {file.name.toLowerCase().includes('si_pupuk') && (
                            <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">
                              Rekomendasi
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-400 truncate mt-0.5">
                          {file.description || `ID: ${file.id}`}
                        </p>
                      </div>
                    </div>

                    <div className="shrink-0 flex items-center gap-2">
                      <div
                        className={`w-5 h-5 rounded-full border flex items-center justify-center ${
                          isSelected
                            ? 'border-emerald-400 bg-emerald-500 text-slate-950'
                            : 'border-slate-700 bg-slate-800'
                        }`}
                      >
                        {isSelected && <CheckCircle2 className="w-3.5 h-3.5 fill-current" />}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Restore / Load Button */}
          <div className="pt-2 space-y-3">
            <button
              type="button"
              onClick={() => handleSelectAndRestore()}
              disabled={isRestoring || !selectedFileId}
              className="w-full py-3.5 px-5 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-black text-sm shadow-lg shadow-emerald-500/25 hover:shadow-emerald-500/40 transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {isRestoring ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin text-slate-950" />
                  <span>{restoreProgressText || 'Memuat & Memulihkan Database...'}</span>
                </>
              ) : (
                <>
                  <Download className="w-4 h-4 text-slate-950" />
                  <span>Muat &amp; Pulihkan Database Pilihan (Lanjut ke Login)</span>
                  <ArrowRight className="w-4 h-4 text-slate-950" />
                </>
              )}
            </button>

            <p className="text-center text-[11px] text-slate-400">
              Setelah database selesai dimuat, Anda akan diarahkan ke halaman login untuk masuk sesuai hak akses akun.
            </p>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="p-6 text-center text-xs text-slate-400 max-w-6xl mx-auto w-full relative z-10">
        SI-PUPUK &bull; Sistem Audit e-RDKK &amp; Rekapitulasi Alokasi Pupuk Bersubsidi
      </footer>
    </div>
  );
};
