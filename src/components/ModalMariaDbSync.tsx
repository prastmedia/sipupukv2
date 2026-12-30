import React, { useState, useEffect, useCallback } from 'react';
import { FarmerHarvestLoader } from './FarmerHarvestLoader';
import {
  Database,
  Download,
  Upload,
  CheckCircle2,
  HardDrive,
  ShieldCheck,
  RefreshCw,
  X,
  Sparkles,
  Wifi,
  AlertCircle,
  Zap,
} from 'lucide-react';
import {
  MariaDbCompressionStats,
  checkMariaDbConnectionDetailed,
  MariaDbConnectionCheckResult,
} from '../utils/mariaDbService';

export interface ModalMariaDbSyncProps {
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
  compressionStats?: MariaDbCompressionStats;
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

export const ModalMariaDbSync: React.FC<ModalMariaDbSyncProps> = ({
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
  const [connCheck, setConnCheck] = useState<MariaDbConnectionCheckResult>({
    ok: false,
    status: 'checking',
    latencyMs: 0,
    cluster: 'MariaDB on Docker network',
    database: 'sipupukv2',
    mariaDbConnected: false,
    testedAt: 0,
  });
  const [isVerifying, setIsVerifying] = useState(false);

  // Live connection verification to MariaDB (CasaOS) upon opening
  const verifyConnection = useCallback(async () => {
    setIsVerifying(true);
    setConnCheck((prev) => ({ ...prev, status: 'checking' }));
    try {
      const result = await checkMariaDbConnectionDetailed();
      setConnCheck(result);
    } catch (e) {
      setConnCheck({
        ok: false,
        status: 'error',
        latencyMs: 0,
        cluster: 'MariaDB on Docker network',
        database: 'sipupukv2',
        mariaDbConnected: false,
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

  if (isProcessing) {
    return (
      <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/25 p-4">
        <FarmerHarvestLoader
          overlay
          userName={userName}
          label={progressStage || (mode === 'pull_confirm' ? 'Database sedang dimuat...' : 'Menyimpan database terbaru...')}
          progress={progressPercent}
        />
      </div>
    );
  }

  const isConnected100 = connCheck.ok && connCheck.status === 'connected';
  const displayCounts =
    mode === 'pull_confirm'
      ? connCheck.counts || onlineCounts || localCounts
      : localCounts || connCheck.counts || onlineCounts;
  const savedPercent =
    connCheck.compressionStats?.savedPercent || compressionStats?.savedPercent || 89;

  return (
    <div className="sipupuk-modal-shell fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-4 bg-slate-950/85 backdrop-blur-sm animate-fade-in overflow-y-auto">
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
                  mode === 'pull_confirm' ? (
                    <span role="img" aria-label="Padi tumbuh" className="text-3xl animate-rice-grow">🌾</span>
                  ) : (
                    <RefreshCw className="w-6 h-6 text-emerald-300 animate-spin" />
                  )
                ) : mode === 'pull_confirm' ? (
                  <Download className="w-6 h-6 text-emerald-300" />
                ) : (
                  <Upload className="w-6 h-6 text-amber-300" />
                )}
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-emerald-400/20 text-emerald-200 border border-emerald-400/30">
                    MariaDB (CasaOS) • Primary DB
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white/10 text-white/90">
                    MariaDB • GZIP Level-9
                  </span>
                </div>
                <h3 className="text-lg font-black tracking-tight mt-1 text-white">
                  {isProcessing
                    ? mode === 'pull_confirm'
                      ? 'Memuat Database ke Local Storage...'
                      : 'Mengompresi & Push ke MariaDB...'
                    : mode === 'pull_confirm'
                    ? 'Konfirmasi Muat Database Online'
                    : 'Push Database ke MariaDB (CasaOS)'}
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
            <div className="py-3">
              <FarmerHarvestLoader
                label={mode === 'pull_confirm' ? 'Loading database terbaru' : 'Menyimpan database terbaru'}
                progress={progressPercent}
              />
            </div>
          ) : (
            /* ============================================================ */
            /* TAMPILAN KONFIRMASI DENGAN LIVE CEK KONEKSI MARIADB MARIADB    */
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
                            ? 'Status: 100% Terkoneksi ke MariaDB (CasaOS)'
                            : 'Koneksi ke MariaDB Terhambat'}
                        </span>
                        {isConnected100 && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-600 text-white animate-pulse">
                            ONLINE
                          </span>
                        )}
                      </div>

                      <div className="text-xs mt-1 space-y-0.5 text-slate-600">
                        {connCheck.status === 'checking' ? (
                          <p>Menghubungi MariaDB MariaDB (CasaOS) & menguji respons jaringan...</p>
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
                              'Gagal menghubungi server MariaDB (CasaOS). Pastikan perangkat terhubung internet.'}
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
                      <li>Pastikan container MariaDB aktif dan dapat dijangkau dari network Docker yang sama dengan SIPUPUK.</li>
                      <li>Pastikan nama network eksternal pada Compose sesuai dengan network MariaDB, dan host database diatur ke <code>mariadb</code>.</li>
                      <li>Pastikan tenant Kabupaten/tahun yang dipilih sudah terdaftar dan akun memiliki akses ke tenant tersebut.</li>
                      <li>Jika pemeriksaan seluruh tenant berhasil tetapi metadata gagal, login ulang lalu periksa sesi dan hak akses akun pada tenant aktif. Jangan mengubah environment database sebelum hasil diagnostik diperiksa.</li>
                    </ol>
                    <div className="pt-1 flex items-center justify-end gap-2">
                      <a
                        href="/api/single-db/checksum"
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 hover:text-emerald-700 text-[11px] font-bold shadow-2xs hover:bg-slate-50 transition"
                      >
                        <Zap className="w-3 h-3 text-amber-500" />
                        <span>Cek Metadata Tenant Aktif (/api/single-db/checksum)</span>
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
                    utama <strong className="text-emerald-800">MariaDB (CasaOS)</strong> siap dimuat ke
                    penyimpanan lokal perangkat ini agar Anda dapat bekerja dengan kecepatan maksimal
                    di browser/device mana pun.
                  </>
                ) : (
                  <>
                    Anda masuk sebagai <strong className="text-indigo-900">Super Administrator</strong>.
                    Seluruh penambahan, pengeditan, atau impor data lokal dapat langsung di-push ke{' '}
                    <strong className="text-emerald-800">MariaDB (CasaOS)</strong> sehingga tersinkron ke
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
                        ? `Terdapat ${pendingChangesCount} aktivitas perubahan data lokal yang siap di-push ke MariaDB.`
                        : 'Seluruh data lokal siap diperbarui (Push) ke MariaDB (CasaOS).'}
                    </span>
                  </div>
                </div>
              )}

              {/* Data Summary Grid */}
              <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200/90 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                    {mode === 'pull_confirm'
                      ? 'Ringkasan Data di MariaDB (CasaOS)'
                      : 'Ringkasan Data Lokal yang Akan Di-Push'}
                  </span>
                  <span className="text-[11px] font-bold text-emerald-700 flex items-center gap-1 font-mono">
                    <Zap className="w-3.5 h-3.5" />
                    <span>MariaDB Primary</span>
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
                  maupun AI Studio menggunakan database MariaDB (CasaOS) yang sama secara real-time.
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
                        <Download className="w-4 h-4" />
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
                        <Upload className="w-4 h-4" />
                        <span>Push Database ke MariaDB Sekarang</span>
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
