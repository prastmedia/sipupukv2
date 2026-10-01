import React, { useState, useRef } from 'react';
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
  Server,
  Layers,
  Users as UsersIcon,
  MapPin,
  Building2,
  FileText,
} from 'lucide-react';
import { PetaniRecord, UserAccount } from '../types/fertilizer';
import { INITIAL_SAMPLE_PETANI } from '../data/sampleData';
import { exportMasterDataToExcel } from '../utils/excelHandler';
import { RegisteredWilayah } from '../utils/wilayahUtils';
import {
  exportSingleDatabaseToFile,
  importSingleDatabaseFromFile,
  resetDatabaseToCompiledMaster,
  getRawSingleDatabaseSnapshotFromDB,
} from '../utils/dbStorage';
import { TransaksiKartuTani, TransaksiIpubers } from '../types/transaksi';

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
}) => {
  const [isExportingJson, setIsExportingJson] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [isResettingMaster, setIsResettingMaster] = useState(false);
  const [importReplaceMode, setImportReplaceMode] = useState(true);

  // Clear modal states
  const [showClearModal, setShowClearModal] = useState(false);
  const [clearScope, setClearScope] = useState<'all' | 'master' | 'kartuTani' | 'ipubers' | 'wilayah'>('all');
  const [showResetConfirmModal, setShowResetConfirmModal] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Export 1 Single JSON Database
  const handleExportSingleJson = async () => {
    setIsExportingJson(true);
    try {
      const now = new Date();
      const dateStr = now.toISOString().slice(0, 10);
      const filename = `si_pupuk_db_${dateStr}.json`;
      await exportSingleDatabaseToFile(filename);
      showToast(`Database berhasil diekspor menjadi 1 berkas: "${filename}"`);
    } catch (err: any) {
      showToast(`Gagal mengekspor database: ${err?.message || 'Terjadi kesalahan'}`);
    } finally {
      setIsExportingJson(false);
    }
  };

  // Export Excel for Petani
  const handleExportExcel = () => {
    try {
      exportMasterDataToExcel(records);
      showToast(`Berhasil mengekspor ${records.length.toLocaleString('id-ID')} data Petani ke Excel.`);
    } catch {
      showToast('Gagal mengekspor data ke Excel.');
    }
  };

  // Import JSON Database
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsImporting(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);

      if (onRestoreSnapshot) {
        await onRestoreSnapshot(parsed, importReplaceMode);
      } else {
        await importSingleDatabaseFromFile(text);
        if (parsed.records) {
          onRestoreRecords(parsed.records, importReplaceMode);
        }
      }
      showToast(`Berkas "${file.name}" berhasil diimpor ke Local Database!`);
    } catch (err: any) {
      showToast(`Gagal mengimpor database: ${err?.message || 'Format berkas tidak sesuai'}`);
    } finally {
      setIsImporting(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  // Reset to Compiled Master Database
  const handleResetToMaster = async () => {
    setIsResettingMaster(true);
    try {
      const restored = await resetDatabaseToCompiledMaster();
      if (onRestoreSnapshot) {
        await onRestoreSnapshot(restored, true);
      } else {
        onRestoreRecords(restored.records, true);
      }
      setShowResetConfirmModal(false);
      showToast(
        `Database berhasil dipulihkan ke Master Bawaan (${restored.records.length.toLocaleString('id-ID')} Petani, ${restored.kartuTaniRecords.length.toLocaleString('id-ID')} Kartu Tani)!`
      );
    } catch (err: any) {
      showToast(`Gagal memulihkan database master: ${err?.message || 'Terjadi kesalahan'}`);
    } finally {
      setIsResettingMaster(false);
    }
  };

  // Execute Clear Database
  const executeClearDatabase = () => {
    if (clearScope === 'all') {
      onClearDatabase({ master: true, kartuTani: true, ipubers: true, wilayah: true });
    } else if (clearScope === 'master') {
      onClearDatabase({ master: true, kartuTani: false, ipubers: false, wilayah: false });
    } else if (clearScope === 'kartuTani') {
      onClearDatabase({ master: false, kartuTani: true, ipubers: false, wilayah: false });
    } else if (clearScope === 'ipubers') {
      onClearDatabase({ master: false, kartuTani: false, ipubers: true, wilayah: false });
    } else if (clearScope === 'wilayah') {
      onClearDatabase({ master: false, kartuTani: false, ipubers: false, wilayah: true });
    }
    setShowClearModal(false);
  };

  const totalTransactions = kartuTaniCount + ipubersCount;

  return (
    <div className="space-y-8 animate-in fade-in duration-300 pb-12">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-emerald-950 to-slate-900 border border-emerald-500/20 rounded-2xl p-6 sm:p-8 text-white shadow-xl relative overflow-hidden">
        <div className="absolute top-0 right-0 w-96 h-96 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-500/30 text-emerald-300 text-xs font-semibold">
              <HardDrive className="w-3.5 h-3.5" />
              Local Storage & Single JSON Architecture
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white flex items-center gap-3">
              <Database className="w-8 h-8 text-emerald-400" />
              Pusat Manajemen Database Lokal
            </h1>
            <p className="text-slate-300 text-sm max-w-2xl leading-relaxed">
              Seluruh data master e-RDKK, transaksi penyaluran, wilayah, desa, dan akun pengguna
              disimpan secara aman di <strong>Local Storage & IndexedDB</strong> peramban Anda dan
              dapat dikompilasi menjadi <strong>1 berkas database JSON tunggal</strong>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={handleExportSingleJson}
              disabled={isExportingJson}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm shadow-lg shadow-emerald-900/30 transition-all active:scale-95 disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              {isExportingJson ? 'Mengekspor...' : 'Ekspor 1 File JSON'}
            </button>
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={isImporting}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 font-semibold text-sm transition-all active:scale-95 disabled:opacity-50"
            >
              <Upload className="w-4 h-4 text-emerald-400" />
              {isImporting ? 'Mengimpor...' : 'Impor File JSON'}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json"
              className="hidden"
              onChange={handleFileChange}
            />
          </div>
        </div>
      </div>

      {/* Database Statistics Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
        <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-slate-400 text-xs font-medium mb-1">
            <span>Petani e-RDKK</span>
            <UsersIcon className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="text-2xl font-bold text-white">{records.length.toLocaleString('id-ID')}</p>
          <span className="text-[11px] text-emerald-400/90 font-medium">Data Terdaftar</span>
        </div>

        <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-slate-400 text-xs font-medium mb-1">
            <span>Kartu Tani</span>
            <Layers className="w-4 h-4 text-blue-400" />
          </div>
          <p className="text-2xl font-bold text-white">{kartuTaniCount.toLocaleString('id-ID')}</p>
          <span className="text-[11px] text-blue-400/90 font-medium">Transaksi Bank</span>
        </div>

        <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-slate-400 text-xs font-medium mb-1">
            <span>i-Pubers</span>
            <FileText className="w-4 h-4 text-purple-400" />
          </div>
          <p className="text-2xl font-bold text-white">{ipubersCount.toLocaleString('id-ID')}</p>
          <span className="text-[11px] text-purple-400/90 font-medium">Transaksi Kios</span>
        </div>

        <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-slate-400 text-xs font-medium mb-1">
            <span>Master Wilayah</span>
            <MapPin className="w-4 h-4 text-amber-400" />
          </div>
          <p className="text-2xl font-bold text-white">{registeredWilayah.length.toLocaleString('id-ID')}</p>
          <span className="text-[11px] text-amber-400/90 font-medium">Kecamatan</span>
        </div>

        <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-slate-400 text-xs font-medium mb-1">
            <span>Master Desa</span>
            <Building2 className="w-4 h-4 text-teal-400" />
          </div>
          <p className="text-2xl font-bold text-white">{registeredDesaCount.toLocaleString('id-ID')}</p>
          <span className="text-[11px] text-teal-400/90 font-medium">Desa / Kelurahan</span>
        </div>

        <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-slate-400 text-xs font-medium mb-1">
            <span>Akun Pengguna</span>
            <ShieldAlert className="w-4 h-4 text-rose-400" />
          </div>
          <p className="text-2xl font-bold text-white">{users.length}</p>
          <span className="text-[11px] text-rose-400/90 font-medium">Hak Akses</span>
        </div>
      </div>

      {/* Main Operations Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 1. Export & Backup Section */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-sm flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="p-3 bg-emerald-500/10 text-emerald-400 rounded-xl border border-emerald-500/20">
                <FileJson className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-white">Ekspor 1 Berkas Database JSON</h3>
                <p className="text-xs text-slate-400">
                  Unduh seluruh database (Petani, Transaksi, Wilayah, Desa & Pengguna) dalam 1 file JSON utuh.
                </p>
              </div>
            </div>

            <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl p-4 space-y-2 text-xs text-slate-300">
              <div className="flex justify-between py-1 border-b border-slate-800/50">
                <span className="text-slate-400">Struktur Berkas:</span>
                <span className="font-mono text-emerald-400 font-semibold">Single Unified Schema v4</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-800/50">
                <span className="text-slate-400">Total Baris Data:</span>
                <span className="font-semibold text-white">
                  {(records.length + totalTransactions + registeredDesaCount).toLocaleString('id-ID')} baris
                </span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-slate-400">Format Kompatibilitas:</span>
                <span className="text-slate-300">JSON Standar UTF-8 (Kompatibel Semua Perangkat)</span>
              </div>
            </div>
          </div>

          <div className="pt-6 flex flex-col sm:flex-row gap-3">
            <button
              onClick={handleExportSingleJson}
              disabled={isExportingJson}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm transition-all active:scale-95 disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              {isExportingJson ? 'Mengekspor...' : 'Unduh File Database (.json)'}
            </button>
            <button
              onClick={handleExportExcel}
              className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-semibold text-sm transition-all active:scale-95"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
              Ekspor Excel Petani
            </button>
          </div>
        </div>

        {/* 2. Import & Restore Section */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-sm flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="p-3 bg-blue-500/10 text-blue-400 rounded-xl border border-blue-500/20">
                <Upload className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-white">Impor & Pulihkan Database JSON</h3>
                <p className="text-xs text-slate-400">
                  Unggah berkas database JSON untuk memulihkan seluruh modul dalam 1 langkah.
                </p>
              </div>
            </div>

            <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl p-4 space-y-3">
              <span className="text-xs font-semibold text-slate-300 block">Metode Pemulihan:</span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setImportReplaceMode(true)}
                  className={`p-2.5 rounded-lg text-xs font-medium border text-left flex items-center justify-between transition-all ${
                    importReplaceMode
                      ? 'bg-blue-600/20 border-blue-500 text-blue-300'
                      : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <div>
                    <span className="block font-semibold">Ganti Seluruh Data</span>
                    <span className="text-[10px] text-slate-400">Timpa seluruh database</span>
                  </div>
                  {importReplaceMode && <Check className="w-4 h-4 text-blue-400" />}
                </button>

                <button
                  type="button"
                  onClick={() => setImportReplaceMode(false)}
                  className={`p-2.5 rounded-lg text-xs font-medium border text-left flex items-center justify-between transition-all ${
                    !importReplaceMode
                      ? 'bg-blue-600/20 border-blue-500 text-blue-300'
                      : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <div>
                    <span className="block font-semibold">Gabungkan (Merge)</span>
                    <span className="text-[10px] text-slate-400">Tambahkan data baru</span>
                  </div>
                  {!importReplaceMode && <Check className="w-4 h-4 text-blue-400" />}
                </button>
              </div>
            </div>
          </div>

          <div className="pt-6">
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={isImporting}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-sm transition-all active:scale-95 disabled:opacity-50"
            >
              <Upload className="w-4 h-4" />
              {isImporting ? 'Memproses Berkas...' : 'Pilih Berkas JSON untuk Dipulihkan'}
            </button>
          </div>
        </div>
      </div>

      {/* Database Maintenance & Reset Section */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Reset to Compiled Master Database */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-sm flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="p-3 bg-teal-500/10 text-teal-400 rounded-xl border border-teal-500/20">
                <RotateCcw className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-white">Pulihkan ke Database Master Bawaan</h3>
                <p className="text-xs text-slate-400">
                  Memuat kembali dataset master resmi yang telah dikompilasi ke dalam sistem.
                </p>
              </div>
            </div>

            <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl p-4 space-y-2 text-xs text-slate-300">
              <div className="flex items-center gap-2 text-teal-400 font-semibold mb-1">
                <CheckCircle2 className="w-4 h-4" />
                Dataset Master Kompilasi Resmi:
              </div>
              <ul className="list-disc list-inside space-y-1 text-slate-400 pl-1 text-[11px]">
                <li>5.138 Data Petani e-RDKK Lengkap</li>
                <li>267.405 Transaksi Penyaluran Kartu Tani</li>
                <li>48.349 Transaksi Penyaluran i-Pubers</li>
                <li>27 Master Wilayah Kecamatan & 34 Master Desa</li>
                <li>Akun Pengguna Resmi SI-PUPUK</li>
              </ul>
            </div>
          </div>

          <div className="pt-6">
            <button
              onClick={() => setShowResetConfirmModal(true)}
              disabled={isResettingMaster}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-teal-700 hover:bg-teal-600 text-white font-semibold text-sm transition-all active:scale-95 disabled:opacity-50"
            >
              <RotateCcw className="w-4 h-4" />
              {isResettingMaster ? 'Memulihkan...' : 'Muat Ulang Database Master Bawaan'}
            </button>
          </div>
        </div>

        {/* Clear / Empty Database */}
        <div className="bg-slate-900 border border-rose-900/30 rounded-2xl p-6 shadow-sm flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="p-3 bg-rose-500/10 text-rose-400 rounded-xl border border-rose-500/20">
                <Trash2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-white">Kosongkan / Reset Database Lokal</h3>
                <p className="text-xs text-slate-400">
                  Hapus data pada modul tertentu atau kosongkan seluruh database lokal.
                </p>
              </div>
            </div>

            <div className="bg-rose-950/20 border border-rose-900/40 rounded-xl p-4 space-y-2 text-xs text-rose-200">
              <div className="flex items-center gap-2 font-semibold text-rose-300">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                Peringatan Penghapusan:
              </div>
              <p className="text-[11px] text-rose-300/80 leading-relaxed">
                Tindakan ini akan menghapus data yang tersimpan di Local Storage & IndexedDB.
                Pastikan Anda telah mengekspor cadangan 1 file JSON sebelum melakukan reset.
              </p>
            </div>
          </div>

          <div className="pt-6">
            <button
              onClick={() => setShowClearModal(true)}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-semibold text-sm transition-all active:scale-95"
            >
              <Trash2 className="w-4 h-4" />
              Buka Pengaturan Kosongkan Database
            </button>
          </div>
        </div>
      </div>

      {/* Confirmation Modal: Reset to Compiled Master */}
      {showResetConfirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 animate-in fade-in">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-6 space-y-5 shadow-2xl">
            <div className="flex items-center gap-3 text-teal-400">
              <RotateCcw className="w-6 h-6" />
              <h3 className="text-lg font-bold text-white">Konfirmasi Muat Ulang Master</h3>
            </div>
            <p className="text-sm text-slate-300 leading-relaxed">
              Apakah Anda yakin ingin memulihkan database ke dataset master kompilasi resmi? Seluruh
              data lokal saat ini akan diperbarui dengan <strong>5.138 Petani e-RDKK</strong> dan{' '}
              <strong>267k+ Transaksi</strong>.
            </p>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowResetConfirmModal(false)}
                className="px-4 py-2.5 rounded-xl bg-slate-800 text-slate-300 hover:bg-slate-700 text-sm font-semibold"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleResetToMaster}
                disabled={isResettingMaster}
                className="px-5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-sm font-semibold flex items-center gap-2"
              >
                <RotateCcw className="w-4 h-4" />
                {isResettingMaster ? 'Memulihkan...' : 'Ya, Pulihkan Master'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal: Clear Database */}
      {showClearModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 animate-in fade-in">
          <div className="bg-slate-900 border border-rose-900/50 rounded-2xl max-w-lg w-full p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3 text-rose-400">
                <Trash2 className="w-6 h-6" />
                <h3 className="text-lg font-bold text-white">Kosongkan Database Lokal</h3>
              </div>
              <button
                onClick={() => setShowClearModal(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <span className="text-xs font-semibold text-slate-300 block">Pilih Bagian yang Ingin Dikosongkan:</span>
              <div className="space-y-2">
                <label
                  onClick={() => setClearScope('all')}
                  className={`flex items-center justify-between p-3 rounded-xl border text-xs cursor-pointer transition-all ${
                    clearScope === 'all'
                      ? 'bg-rose-950/40 border-rose-500 text-rose-200'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <div>
                    <span className="font-semibold block text-white">Semua Data (Full Reset)</span>
                    <span className="text-[11px] text-slate-400">Petani, Transaksi, Wilayah, dan Desa</span>
                  </div>
                  {clearScope === 'all' && <Check className="w-4 h-4 text-rose-400" />}
                </label>

                <label
                  onClick={() => setClearScope('master')}
                  className={`flex items-center justify-between p-3 rounded-xl border text-xs cursor-pointer transition-all ${
                    clearScope === 'master'
                      ? 'bg-rose-950/40 border-rose-500 text-rose-200'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <div>
                    <span className="font-semibold block text-white">Hanya Data Petani e-RDKK</span>
                    <span className="text-[11px] text-slate-400">{records.length.toLocaleString('id-ID')} baris data petani</span>
                  </div>
                  {clearScope === 'master' && <Check className="w-4 h-4 text-rose-400" />}
                </label>

                <label
                  onClick={() => setClearScope('kartuTani')}
                  className={`flex items-center justify-between p-3 rounded-xl border text-xs cursor-pointer transition-all ${
                    clearScope === 'kartuTani'
                      ? 'bg-rose-950/40 border-rose-500 text-rose-200'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <div>
                    <span className="font-semibold block text-white">Hanya Transaksi Kartu Tani</span>
                    <span className="text-[11px] text-slate-400">{kartuTaniCount.toLocaleString('id-ID')} baris transaksi</span>
                  </div>
                  {clearScope === 'kartuTani' && <Check className="w-4 h-4 text-rose-400" />}
                </label>

                <label
                  onClick={() => setClearScope('ipubers')}
                  className={`flex items-center justify-between p-3 rounded-xl border text-xs cursor-pointer transition-all ${
                    clearScope === 'ipubers'
                      ? 'bg-rose-950/40 border-rose-500 text-rose-200'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <div>
                    <span className="font-semibold block text-white">Hanya Transaksi i-Pubers</span>
                    <span className="text-[11px] text-slate-400">{ipubersCount.toLocaleString('id-ID')} baris transaksi</span>
                  </div>
                  {clearScope === 'ipubers' && <Check className="w-4 h-4 text-rose-400" />}
                </label>
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-3 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setShowClearModal(false)}
                className="px-4 py-2.5 rounded-xl bg-slate-800 text-slate-300 hover:bg-slate-700 text-sm font-semibold"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={executeClearDatabase}
                className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-semibold flex items-center gap-2"
              >
                <Trash2 className="w-4 h-4" />
                Kosongkan Pilihan
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
