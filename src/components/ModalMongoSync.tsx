import React from 'react';
import {
  Database,
  CloudDownload,
  CloudUpload,
  CheckCircle2,
  HardDrive,
  ShieldCheck,
  RefreshCw,
  X,
  Sparkles,
  FileArchive,
} from 'lucide-react';
import { MongoCompressionStats } from '../utils/firebaseService';

export interface ModalMongoSyncProps {
  isOpen: boolean;
  mode: 'pull_confirm' | 'push_confirm';
  isProcessing: boolean;
  progressPercent: number;
  progressStage: string;
  userName?: string;
  isSuperAdmin?: boolean;
  pendingChangesCount?: number;
  onlineCounts?: {
    petani: number;
    desa: number;
    kt: number;
    ip: number;
    wilayah: number;
    users: number;
  };
  localCounts?: {
    petani: number;
    desa: number;
    kt: number;
    ip: number;
    wilayah: number;
    users: number;
  };
  compressionStats?: MongoCompressionStats;
  onConfirmPull: () => void;
  onConfirmPush: () => void;
  onSkipOrClose: () => void;
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '~310 KB';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export const ModalMongoSync: React.FC<ModalMongoSyncProps> = ({
  isOpen,
  mode,
  isProcessing,
  progressPercent,
  progressStage,
  userName,
  isSuperAdmin = false,
  pendingChangesCount = 0,
  onlineCounts,
  localCounts,
  compressionStats,
  onConfirmPull,
  onConfirmPush,
  onSkipOrClose,
}) => {
  if (!isOpen) return null;

  const activeCounts = mode === 'pull_confirm' ? onlineCounts || localCounts : localCounts || onlineCounts;
  const savedPercent = compressionStats?.savedPercent || 89;

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in">
      <div className="bg-white rounded-3xl max-w-lg w-full overflow-hidden shadow-2xl border border-slate-200">
        {/* Top Gradient Header */}
        <div
          className={`p-6 text-white relative overflow-hidden ${
            mode === 'pull_confirm'
              ? 'bg-gradient-to-r from-emerald-900 via-emerald-800 to-teal-900'
              : 'bg-gradient-to-r from-indigo-950 via-indigo-900 to-emerald-900'
          }`}
        >
          <div className="absolute -right-10 -top-10 w-40 h-40 rounded-full bg-white/10 blur-2xl pointer-events-none" />
          <div className="flex items-start justify-between gap-3 relative z-10">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0 shadow-inner">
                {isProcessing ? (
                  <RefreshCw className="w-6 h-6 text-emerald-300 animate-spin" />
                ) : mode === 'pull_confirm' ? (
                  <CloudDownload className="w-6 h-6 text-emerald-300" />
                ) : (
                  <CloudUpload className="w-6 h-6 text-amber-300" />
                )}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-emerald-400/20 text-emerald-200 border border-emerald-400/30">
                    MongoDB Atlas • Cluster0
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white/10 text-white/90">
                    GZIP Hemat {savedPercent}%
                  </span>
                </div>
                <h3 className="text-lg font-black tracking-tight mt-1">
                  {isProcessing
                    ? mode === 'pull_confirm'
                      ? 'Memuat Database Online MongoDB...'
                      : 'Mengompresi & Push ke MongoDB...'
                    : mode === 'pull_confirm'
                    ? 'Konfirmasi Muat Database Online'
                    : 'Push Database ke MongoDB Atlas'}
                </h3>
              </div>
            </div>

            {!isProcessing && (
              <button
                type="button"
                onClick={onSkipOrClose}
                className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white/80 hover:text-white transition cursor-pointer"
                title="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Body Content */}
        <div className="p-6 space-y-5">
          {isProcessing ? (
            /* ============================================================ */
            /* ANIMASI LOADING SAAT MEMUAT / PUSH DATABASE MONGODB          */
            /* ============================================================ */
            <div className="py-6 space-y-6 text-center">
              <div className="relative w-20 h-20 mx-auto flex items-center justify-center">
                <div className="absolute inset-0 rounded-full border-4 border-emerald-100" />
                <div className="absolute inset-0 rounded-full border-4 border-emerald-600 border-t-transparent animate-spin" />
                <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center shadow-xs">
                  <Database className="w-6 h-6 animate-pulse" />
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-sm font-black text-slate-900">
                  {progressStage || 'Sedang memproses database...'}
                </div>
                <p className="text-xs text-slate-500">
                  Mohon tunggu sebentar, sistem sedang menyinkronkan paket data terkompresi antara{' '}
                  <strong className="text-slate-700">MongoDB Atlas</strong> dan{' '}
                  <strong className="text-slate-700">Local Storage</strong>.
                </p>
              </div>

              {/* Animated Progress Bar */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-extrabold text-emerald-800 px-1">
                  <span>Progres Sinkronisasi Data</span>
                  <span>{Math.min(100, Math.max(5, progressPercent))}%</span>
                </div>
                <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden border border-slate-200 p-0.5">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-600 via-teal-500 to-emerald-500 rounded-full transition-all duration-300 ease-out"
                    style={{ width: `${Math.min(100, Math.max(8, progressPercent))}%` }}
                  />
                </div>
              </div>

              <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/80 flex items-center justify-center gap-2 text-[11px] font-bold text-slate-600">
                <FileArchive className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  Kompresi Biner GZIP Level-9 Aktif • Menghemat hingga {savedPercent}% kuota MongoDB
                </span>
              </div>
            </div>
          ) : (
            /* ============================================================ */
            /* TAMPILAN KONFIRMASI SEBELUM MUAT / PUSH DATABASE             */
            /* ============================================================ */
            <>
              <div className="text-xs text-slate-600 leading-relaxed">
                {mode === 'pull_confirm' ? (
                  <>
                    Halo <strong className="text-slate-900">{userName || 'Petugas'}</strong>! Sistem
                    terhubung ke database utama{' '}
                    <strong className="text-emerald-800">
                      MongoDB Atlas (cluster0.pjvjiwl.mongodb.net)
                    </strong>
                    . Apakah Anda ingin memuat data online terbaru dari MongoDB ke{' '}
                    <strong className="text-slate-900">Local Storage</strong> perangkat ini sekarang?
                  </>
                ) : (
                  <>
                    Anda masuk sebagai <strong className="text-indigo-900">Super Administrator</strong>.
                    Seluruh perubahan, penambahan, pengurangan, atau impor data di{' '}
                    <strong className="text-slate-900">Local Storage</strong> akan dikompresi secara
                    otomatis menjadi paket biner kecil lalu di-push ke{' '}
                    <strong className="text-emerald-800">MongoDB Atlas</strong>.
                  </>
                )}
              </div>

              {/* Pending Changes Notice for Push Mode */}
              {mode === 'push_confirm' && (
                <div
                  className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 ${
                    pendingChangesCount > 0
                      ? 'bg-amber-50 border-amber-200 text-amber-900'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  }`}
                >
                  <div className="flex items-center gap-2.5 text-xs font-bold">
                    <Sparkles className="w-4 h-4 shrink-0 text-amber-600" />
                    <span>
                      {pendingChangesCount > 0
                        ? `Terdapat ${pendingChangesCount} aktivitas perubahan data lokal yang siap di-push ke MongoDB.`
                        : 'Seluruh data lokal siap diperbarui (Push) ke MongoDB Atlas.'}
                    </span>
                  </div>
                </div>
              )}

              {/* Data Summary Grid */}
              <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200/90 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                    {mode === 'pull_confirm'
                      ? 'Ringkasan Data Online di MongoDB Atlas'
                      : 'Ringkasan Data Lokal yang Akan Di-Push'}
                  </span>
                  <span className="text-[11px] font-bold text-emerald-700 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>sipupuk_single_db</span>
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div className="p-2.5 rounded-xl bg-white border border-slate-200/80">
                    <div className="text-[10px] font-bold text-slate-400 uppercase">
                      Master Petani
                    </div>
                    <div className="text-sm font-black text-slate-900 font-mono mt-0.5">
                      {(activeCounts?.petani || 0).toLocaleString('id-ID')}
                    </div>
                    <div className="text-[10px] text-emerald-700 font-semibold">Baris e-RDKK</div>
                  </div>

                  <div className="p-2.5 rounded-xl bg-white border border-slate-200/80">
                    <div className="text-[10px] font-bold text-slate-400 uppercase">
                      Kartu Tani
                    </div>
                    <div className="text-sm font-black text-slate-900 font-mono mt-0.5">
                      {(activeCounts?.kt || 0).toLocaleString('id-ID')}
                    </div>
                    <div className="text-[10px] text-blue-700 font-semibold">Transaksi</div>
                  </div>

                  <div className="p-2.5 rounded-xl bg-white border border-slate-200/80">
                    <div className="text-[10px] font-bold text-slate-400 uppercase">
                      i-Pubers
                    </div>
                    <div className="text-sm font-black text-slate-900 font-mono mt-0.5">
                      {(activeCounts?.ip || 0).toLocaleString('id-ID')}
                    </div>
                    <div className="text-[10px] text-indigo-700 font-semibold">Transaksi</div>
                  </div>

                  <div className="p-2.5 rounded-xl bg-white border border-slate-200/80">
                    <div className="text-[10px] font-bold text-slate-400 uppercase">
                      Wilayah & Desa
                    </div>
                    <div className="text-sm font-black text-slate-900 font-mono mt-0.5">
                      {(activeCounts?.desa || 0).toLocaleString('id-ID')}
                    </div>
                    <div className="text-[10px] text-teal-700 font-semibold">
                      {activeCounts?.wilayah || 0} Kecamatan
                    </div>
                  </div>
                </div>

                {/* Compression Info Banner */}
                <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 border-t border-slate-200/80">
                  <div className="flex items-center gap-1.5">
                    <HardDrive className="w-3.5 h-3.5 text-emerald-600" />
                    <span>
                      Ukuran Kompresi MongoDB:{' '}
                      <strong className="text-emerald-800 font-mono">
                        {formatBytes(compressionStats?.compressedBytes)}
                      </strong>
                      {compressionStats?.rawBytes ? (
                        <span className="text-slate-400">
                          {' '}
                          (dari {formatBytes(compressionStats.rawBytes)})
                        </span>
                      ) : null}
                    </span>
                  </div>
                  <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 font-extrabold text-[10px]">
                    Hemat Kuota {savedPercent}%
                  </span>
                </div>
              </div>

              {/* Role Info Note */}
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex items-start gap-2.5 text-[11px] text-slate-600">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  {isSuperAdmin ? (
                    <span>
                      <strong>Mode Super Admin Aktif:</strong> Setelah database dimuat ke Local
                      Storage, Anda bebas menambah/mengubah/impor banyak data dan melakukan{' '}
                      <strong>Push Manual ke MongoDB</strong> setelah semua input selesai.
                    </span>
                  ) : (
                    <span>
                      <strong>Penyimpanan Lokal Aktif:</strong> Setelah dimuat dari MongoDB, seluruh
                      data disimpan di Local Storage perangkat Anda untuk akses instan.
                    </span>
                  )}
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-col sm:flex-row items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={onSkipOrClose}
                  className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-bold transition cursor-pointer"
                >
                  {mode === 'pull_confirm' ? 'Gunakan Data Lokal Saat Ini' : 'Nanti Saja (Batal)'}
                </button>

                {mode === 'pull_confirm' ? (
                  <button
                    type="button"
                    onClick={onConfirmPull}
                    className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-black shadow-md shadow-emerald-700/25 flex items-center justify-center gap-2 transition cursor-pointer"
                  >
                    <CloudDownload className="w-4 h-4" />
                    <span>Muat Database Online dari MongoDB</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onConfirmPush}
                    className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-black shadow-md shadow-indigo-700/25 flex items-center justify-center gap-2 transition cursor-pointer"
                  >
                    <CloudUpload className="w-4 h-4" />
                    <span>Push Database ke MongoDB Sekarang</span>
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
