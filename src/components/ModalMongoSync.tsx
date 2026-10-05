import React, { useState, useEffect, useCallback } from 'react';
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
  Wifi,
  AlertCircle,
  Zap,
} from 'lucide-react';
import {
  MongoCompressionStats,
  checkMongoConnectionDetailed,
  MongoConnectionCheckResult,
} from '../utils/firebaseService';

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
  const [connCheck, setConnCheck] = useState<MongoConnectionCheckResult>({
    ok: false,
    status: 'checking',
    latencyMs: 0,
    cluster: 'cluster0.pjvjiwl.mongodb.net',
    database: 'sipupuk_single_db',
    mongoConnected: false,
    testedAt: 0,
  });
  const [isVerifying, setIsVerifying] = useState(false);

  // Live connection verification to MongoDB Atlas upon opening
  const verifyConnection = useCallback(async () => {
    setIsVerifying(true);
    setConnCheck((prev) => ({ ...prev, status: 'checking' }));
    try {
      const result = await checkMongoConnectionDetailed();
      setConnCheck(result);
    } catch (e) {
      setConnCheck({
        ok: false,
        status: 'error',
        latencyMs: 0,
        cluster: 'cluster0.pjvjiwl.mongodb.net',
        database: 'sipupuk_single_db',
        mongoConnected: false,
        errorMessage: e instanceof Error ? e.message : 'Koneksi gagal',
        testedAt: Date.now(),
      });
    } finally {
      setIsVerifying(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen && !isProcessing) {
      verifyConnection();
    }
  }, [isOpen, isProcessing, verifyConnection]);

  if (!isOpen) return null;

  const isConnected100 = connCheck.ok && connCheck.status === 'connected';
  const displayCounts =
    mode === 'pull_confirm'
      ? connCheck.counts || onlineCounts || localCounts
      : localCounts || connCheck.counts || onlineCounts;
  const savedPercent =
    connCheck.compressionStats?.savedPercent || compressionStats?.savedPercent || 89;

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-4 bg-slate-950/85 backdrop-blur-sm animate-fade-in overflow-y-auto">
      <div className="bg-white rounded-3xl max-w-lg w-full overflow-hidden shadow-2xl border border-slate-200 my-auto">
        {/* Top Gradient Header */}
        <div
          className={`p-5 sm:p-6 text-white relative overflow-hidden ${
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
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-emerald-400/20 text-emerald-200 border border-emerald-400/30">
                    MongoDB Atlas • Primary DB
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white/10 text-white/90">
                    Cluster0 • GZIP Level-9
                  </span>
                </div>
                <h3 className="text-lg font-black tracking-tight mt-1 text-white">
                  {isProcessing
                    ? mode === 'pull_confirm'
                      ? 'Memuat Database ke Local Storage...'
                      : 'Mengompresi & Push ke MongoDB...'
                    : mode === 'pull_confirm'
                    ? 'Konfirmasi Muat Database Online'
                    : 'Push Database ke MongoDB Atlas'}
                </h3>
              </div>
            </div>

            {!isProcessing && mode !== 'pull_confirm' && (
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
        <div className="p-5 sm:p-6 space-y-4">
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
                  Sistem sedang menyinkronkan paket data terkompresi antara{' '}
                  <strong className="text-emerald-700">MongoDB Atlas Cluster0</strong> dan{' '}
                  <strong className="text-slate-700">Local Storage</strong> perangkat ini.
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
                  Biner GZIP Level-9 Aktif • Menghemat hingga {savedPercent}% kuota transfer data
                </span>
              </div>
            </div>
          ) : (
            /* ============================================================ */
            /* TAMPILAN KONFIRMASI DENGAN LIVE CEK KONEKSI MONGODB ATLAS    */
            /* ============================================================ */
            <>
              {/* REAL-TIME CONNECTION CHECK CARD */}
              <div
                className={`p-4 rounded-2xl border transition-all duration-300 ${
                  connCheck.status === 'checking'
                    ? 'bg-amber-50/70 border-amber-200 text-amber-900'
                    : isConnected100
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-950 shadow-xs'
                    : 'bg-rose-50 border-rose-200 text-rose-900'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                        connCheck.status === 'checking'
                          ? 'bg-amber-100 text-amber-700'
                          : isConnected100
                          ? 'bg-emerald-600 text-white shadow-xs'
                          : 'bg-rose-100 text-rose-700'
                      }`}
                    >
                      {connCheck.status === 'checking' ? (
                        <RefreshCw className="w-4 h-4 animate-spin" />
                      ) : isConnected100 ? (
                        <CheckCircle2 className="w-5 h-5" />
                      ) : (
                        <AlertCircle className="w-5 h-5" />
                      )}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-xs font-black uppercase tracking-wider ${
                            isConnected100
                              ? 'text-emerald-800'
                              : connCheck.status === 'checking'
                              ? 'text-amber-800'
                              : 'text-rose-800'
                          }`}
                        >
                          {connCheck.status === 'checking'
                            ? 'Memeriksa Koneksi Database...'
                            : isConnected100
                            ? 'Status: 100% Terkoneksi ke MongoDB Atlas'
                            : 'Koneksi ke MongoDB Terhambat'}
                        </span>
                        {isConnected100 && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-600 text-white animate-pulse">
                            ONLINE
                          </span>
                        )}
                      </div>

                      <div className="text-xs mt-1 space-y-0.5 text-slate-600">
                        {connCheck.status === 'checking' ? (
                          <p>Menghubungi Cluster0 MongoDB Atlas & menguji respons jaringan...</p>
                        ) : isConnected100 ? (
                          <p className="leading-relaxed">
                            Cluster:{' '}
                            <strong className="text-slate-800 font-mono text-[11px]">
                              {connCheck.cluster}
                            </strong>{' '}
                            • DB:{' '}
                            <strong className="text-emerald-700 font-mono text-[11px]">
                              {connCheck.database}
                            </strong>{' '}
                            • Latensi:{' '}
                            <span className="font-bold text-emerald-700">
                              {connCheck.latencyMs} ms
                            </span>
                          </p>
                        ) : (
                          <p className="text-rose-700 font-semibold">
                            {connCheck.errorMessage ||
                              'Gagal menghubungi server MongoDB Atlas. Pastikan perangkat terhubung internet.'}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Refresh Check Button */}
                  <button
                    type="button"
                    onClick={verifyConnection}
                    disabled={isVerifying}
                    className="p-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-600 transition shrink-0 cursor-pointer disabled:opacity-50"
                    title="Uji Ulang Koneksi"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isVerifying ? 'animate-spin' : ''}`} />
                  </button>
                </div>

                {!isConnected100 && connCheck.status === 'error' && (
                  <div className="mt-3 pt-3 border-t border-rose-200/80 text-[11px] text-rose-900 space-y-2">
                    <p className="font-bold flex items-center gap-1.5 text-rose-800">
                      <span>⚠️ Panduan Setting Manual Agar Terintegrasi Penuh:</span>
                    </p>
                    <ol className="list-decimal pl-4 space-y-1 text-slate-700 font-medium leading-relaxed">
                      <li>
                        <strong>MongoDB Atlas Network Access (Paling Penting):</strong> Masuk ke{' '}
                        <span className="font-mono text-emerald-800 font-semibold">cloud.mongodb.com</span> &rarr;
                        menu <strong>Network Access</strong> &rarr; klik <strong>Add IP Address</strong> &rarr;
                        pilih <strong>Allow Access from Anywhere (0.0.0.0/0)</strong> &rarr; <strong>Confirm</strong>.
                      </li>
                      <li>
                        <strong>Vercel Environment Variables:</strong> Di Dashboard Vercel &rarr; Settings &rarr; Environment Variables &rarr; pastikan variabel <code className="bg-slate-100 px-1 py-0.5 rounded text-rose-600 font-mono text-[10px]">MONGODB_URI</code> sudah diisi nilai koneksi cluster.
                      </li>
                      <li>
                        <strong>Vercel Node.js Version:</strong> Di Dashboard Vercel &rarr; Settings &rarr; General &rarr; Node.js Version &rarr; pastikan versi <strong>20.x</strong>.
                      </li>
                      <li>
                        <strong>Redeploy di Vercel:</strong> Buka tab Deployments &rarr; klik (...) pada deployment terbaru &rarr; pilih <strong>Redeploy</strong>.
                      </li>
                    </ol>
                    <div className="pt-1 flex items-center justify-end gap-2">
                      <a
                        href="/api/health"
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 hover:text-emerald-700 text-[11px] font-bold shadow-2xs hover:bg-slate-50 transition"
                      >
                        <Zap className="w-3 h-3 text-amber-500" />
                        <span>Buka Cek Diagnostik API (/api/health)</span>
                      </a>
                    </div>
                  </div>
                )}
              </div>

              {/* Informational Greeting */}
              <div className="text-xs text-slate-600 leading-relaxed">
                {mode === 'pull_confirm' ? (
                  <>
                    Halo <strong className="text-slate-900">{userName || 'Petugas'}</strong>! Database
                    utama <strong className="text-emerald-800">MongoDB Atlas</strong> siap dimuat ke
                    penyimpanan lokal perangkat ini agar Anda dapat bekerja dengan kecepatan maksimal
                    di browser/device mana pun.
                  </>
                ) : (
                  <>
                    Anda masuk sebagai <strong className="text-indigo-900">Super Administrator</strong>.
                    Seluruh penambahan, pengeditan, atau impor data lokal dapat langsung di-push ke{' '}
                    <strong className="text-emerald-800">MongoDB Atlas</strong> sehingga tersinkron ke
                    semua pengguna lainnya secara instan.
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
                      ? 'Ringkasan Data di MongoDB Atlas'
                      : 'Ringkasan Data Lokal yang Akan Di-Push'}
                  </span>
                  <span className="text-[11px] font-bold text-emerald-700 flex items-center gap-1 font-mono">
                    <Zap className="w-3.5 h-3.5" />
                    <span>Cluster0 Primary</span>
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div className="p-2.5 rounded-xl bg-white border border-slate-200/80">
                    <div className="text-[10px] font-bold text-slate-400 uppercase">
                      Master Petani
                    </div>
                    <div className="text-sm font-black text-slate-900 font-mono mt-0.5">
                      {(displayCounts?.petani || 0).toLocaleString('id-ID')}
                    </div>
                    <div className="text-[10px] text-emerald-700 font-semibold">Baris e-RDKK</div>
                  </div>

                  <div className="p-2.5 rounded-xl bg-white border border-slate-200/80">
                    <div className="text-[10px] font-bold text-slate-400 uppercase">
                      Kartu Tani
                    </div>
                    <div className="text-sm font-black text-slate-900 font-mono mt-0.5">
                      {(displayCounts?.kt || 0).toLocaleString('id-ID')}
                    </div>
                    <div className="text-[10px] text-blue-700 font-semibold">Transaksi</div>
                  </div>

                  <div className="p-2.5 rounded-xl bg-white border border-slate-200/80">
                    <div className="text-[10px] font-bold text-slate-400 uppercase">
                      i-Pubers
                    </div>
                    <div className="text-sm font-black text-slate-900 font-mono mt-0.5">
                      {(displayCounts?.ip || 0).toLocaleString('id-ID')}
                    </div>
                    <div className="text-[10px] text-indigo-700 font-semibold">Transaksi</div>
                  </div>

                  <div className="p-2.5 rounded-xl bg-white border border-slate-200/80">
                    <div className="text-[10px] font-bold text-slate-400 uppercase">
                      Wilayah & Desa
                    </div>
                    <div className="text-sm font-black text-slate-900 font-mono mt-0.5">
                      {(displayCounts?.desa || 0).toLocaleString('id-ID')}
                    </div>
                    <div className="text-[10px] text-teal-700 font-semibold">
                      {displayCounts?.wilayah || 0} Kecamatan
                    </div>
                  </div>
                </div>

                {/* Compression Info Banner */}
                <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 border-t border-slate-200/80">
                  <div className="flex items-center gap-1.5">
                    <HardDrive className="w-3.5 h-3.5 text-emerald-600" />
                    <span>
                      Ukuran Paket Biner GZIP:{' '}
                      <strong className="text-emerald-800 font-mono">
                        {formatBytes(
                          connCheck.compressionStats?.compressedBytes ||
                            compressionStats?.compressedBytes
                        )}
                      </strong>
                    </span>
                  </div>
                  <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 font-extrabold text-[10px]">
                    Hemat Kuota {savedPercent}%
                  </span>
                </div>
              </div>

              {/* Multi-Device Support Note */}
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex items-start gap-2.5 text-[11px] text-slate-600">
                <Wifi className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <strong>Satu Database Terpusat:</strong> Seluruh aplikasi yang diakses via{' '}
                  <span className="font-mono text-emerald-800 font-bold">
                    https://sipupukv2.vercel.app
                  </span>{' '}
                  maupun AI Studio menggunakan database MongoDB Atlas yang sama secara real-time.
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-col sm:flex-row items-center justify-end gap-2.5 pt-2">
                {mode !== 'pull_confirm' && (
                  <button
                    type="button"
                    onClick={onSkipOrClose}
                    className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-bold transition cursor-pointer"
                  >
                    Nanti Saja (Batal)
                  </button>
                )}

                {mode === 'pull_confirm' ? (
                  <button
                    type="button"
                    onClick={onConfirmPull}
                    disabled={!isConnected100 || isVerifying}
                    className={`w-full sm:w-auto px-5 py-2.5 rounded-xl text-xs font-black shadow-md flex items-center justify-center gap-2 transition cursor-pointer ${
                      isConnected100 && !isVerifying
                        ? 'bg-emerald-700 hover:bg-emerald-800 text-white shadow-emerald-700/25'
                        : 'bg-slate-300 text-slate-500 cursor-not-allowed shadow-none'
                    }`}
                  >
                    {isVerifying ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" />
                        <span>Memverifikasi Koneksi...</span>
                      </>
                    ) : isConnected100 ? (
                      <>
                        <CloudDownload className="w-4 h-4" />
                        <span>Muat Database ke Local Storage (100% Terkoneksi)</span>
                      </>
                    ) : (
                      <>
                        <AlertCircle className="w-4 h-4" />
                        <span>Menunggu Koneksi 100% Terhubung...</span>
                      </>
                    )}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onConfirmPush}
                    disabled={!isConnected100 || isVerifying}
                    className={`w-full sm:w-auto px-5 py-2.5 rounded-xl text-xs font-black shadow-md flex items-center justify-center gap-2 transition cursor-pointer ${
                      isConnected100 && !isVerifying
                        ? 'bg-indigo-700 hover:bg-indigo-800 text-white shadow-indigo-700/25'
                        : 'bg-slate-300 text-slate-500 cursor-not-allowed shadow-none'
                    }`}
                  >
                    {isVerifying ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" />
                        <span>Memverifikasi Koneksi...</span>
                      </>
                    ) : isConnected100 ? (
                      <>
                        <CloudUpload className="w-4 h-4" />
                        <span>Push Database ke MongoDB Sekarang</span>
                      </>
                    ) : (
                      <>
                        <AlertCircle className="w-4 h-4" />
                        <span>Menunggu Koneksi 100% Terhubung...</span>
                      </>
                    )}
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
