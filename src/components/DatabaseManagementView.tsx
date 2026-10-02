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
  Check,
  X,
  Layers,
  Users as UsersIcon,
  MapPin,
  Building2,
  FileText,
} from 'lucide-react';
import { PetaniRecord, UserAccount } from '../types/fertilizer';
import { exportMasterDataToExcel } from '../utils/excelHandler';
import { RegisteredWilayah } from '../utils/wilayahUtils';
import {
  exportSingleDatabaseToFile,
  importSingleDatabaseFromFile,
  resetDatabaseToCompiledMaster,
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
  registeredWilayah = [],
  registeredDesaCount = 0,
  kartuTaniCount = 0,
  ipubersCount = 0,
  onRestoreRecords,
  onRestoreSnapshot,
  onClearDatabase,
  showToast,
}) => {
  const [isExportingJson, setIsExportingJson] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [isResettingMaster, setIsResettingMaster] = useState(false);
  const [importReplaceMode, setImportReplaceMode] = useState(true);

  const [showClearModal, setShowClearModal] = useState(false);
  const [clearScope, setClearScope] = useState<
    'all' | 'master' | 'kartuTani' | 'ipubers' | 'wilayah'
  >('all');
  const [showResetConfirmModal, setShowResetConfirmModal] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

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

  const handleExportExcel = () => {
    try {
      exportMasterDataToExcel(records);
      showToast(
        `Berhasil mengekspor ${records.length.toLocaleString('id-ID')} data Petani ke Excel.`
      );
    } catch {
      showToast('Gagal mengekspor data ke Excel.');
    }
  };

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
      showToast(
        `Gagal mengimpor database: ${err?.message || 'Format berkas tidak sesuai'}`
      );
    } finally {
      setIsImporting(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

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
      showToast(
        `Gagal memulihkan database master: ${err?.message || 'Terjadi kesalahan'}`
      );
    } finally {
      setIsResettingMaster(false);
    }
  };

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
    <div className="space-y-6 pb-12">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-emerald-900 via-emerald-800 to-teal-900 rounded-2xl p-6 sm:p-7 text-white shadow-md relative overflow-hidden">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-emerald-300 text-xs font-bold">
              <HardDrive className="w-4 h-4" />
              <span>Local Storage &amp; Single JSON Database</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-black tracking-tight text-white flex items-center gap-2.5">
              <Database className="w-6 h-6 text-emerald-300" />
              Pusat Manajemen Database Lokal
            </h2>
            <p className="text-emerald-100/90 text-xs sm:text-sm max-w-2xl leading-relaxed">
              Seluruh data master e-RDKK, transaksi penyaluran, wilayah, desa, dan akun
              pengguna disimpan secara mandiri di <strong>IndexedDB &amp; LocalStorage</strong>{' '}
              serta dikompilasi menjadi <strong>1 berkas database JSON tunggal</strong>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleExportSingleJson}
              disabled={isExportingJson}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white text-emerald-900 hover:bg-emerald-50 font-bold text-xs shadow-sm transition cursor-pointer disabled:opacity-50"
            >
              <Download className="w-4 h-4 text-emerald-700" />
              {isExportingJson ? 'Mengekspor...' : 'Ekspor 1 File JSON'}
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isImporting}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-700/80 hover:bg-emerald-700 text-white border border-emerald-500/40 font-bold text-xs transition cursor-pointer disabled:opacity-50"
            >
              <Upload className="w-4 h-4 text-emerald-200" />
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
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold mb-1">
            <span>Petani e-RDKK</span>
            <UsersIcon className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-black text-slate-900 font-mono tabular-nums">
            {records.length.toLocaleString('id-ID')}
          </p>
          <span className="text-[11px] text-emerald-700 font-medium">Data Terdaftar</span>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold mb-1">
            <span>Kartu Tani</span>
            <Layers className="w-4 h-4 text-blue-600" />
          </div>
          <p className="text-2xl font-black text-slate-900 font-mono tabular-nums">
            {kartuTaniCount.toLocaleString('id-ID')}
          </p>
          <span className="text-[11px] text-blue-700 font-medium">Transaksi Bank</span>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold mb-1">
            <span>i-Pubers</span>
            <FileText className="w-4 h-4 text-teal-600" />
          </div>
          <p className="text-2xl font-black text-slate-900 font-mono tabular-nums">
            {ipubersCount.toLocaleString('id-ID')}
          </p>
          <span className="text-[11px] text-teal-700 font-medium">Transaksi Kios</span>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold mb-1">
            <span>Master Wilayah</span>
            <MapPin className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-2xl font-black text-slate-900 font-mono tabular-nums">
            {registeredWilayah.length.toLocaleString('id-ID')}
          </p>
          <span className="text-[11px] text-amber-700 font-medium">Kecamatan</span>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold mb-1">
            <span>Master Desa</span>
            <Building2 className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-black text-slate-900 font-mono tabular-nums">
            {registeredDesaCount.toLocaleString('id-ID')}
          </p>
          <span className="text-[11px] text-emerald-700 font-medium">Desa / Kelurahan</span>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold mb-1">
            <span>Akun Petugas</span>
            <ShieldAlert className="w-4 h-4 text-slate-700" />
          </div>
          <p className="text-2xl font-black text-slate-900 font-mono tabular-nums">
            {users.length}
          </p>
          <span className="text-[11px] text-slate-600 font-medium">Hak Akses Aktif</span>
        </div>
      </div>

      {/* Main Operations Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 1. Export & Backup Section */}
        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-2xs flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="p-3 bg-emerald-50 text-emerald-700 rounded-xl border border-emerald-200">
                <FileJson className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Ekspor 1 Berkas Database JSON
                </h3>
                <p className="text-xs text-slate-500">
                  Unduh seluruh database (Petani, Transaksi, Wilayah, Desa &amp; Pengguna)
                  dalam 1 file JSON utuh.
                </p>
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-4 space-y-2 text-xs">
              <div className="flex justify-between py-1 border-b border-slate-200/70">
                <span className="text-slate-500">Struktur Berkas:</span>
                <span className="font-mono text-emerald-700 font-bold">
                  Single Unified Schema v4
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-200/70">
                <span className="text-slate-500">Total Baris Data:</span>
                <span className="font-bold text-slate-900 font-mono tabular-nums">
                  {(
                    records.length +
                    totalTransactions +
                    registeredDesaCount
                  ).toLocaleString('id-ID')}{' '}
                  baris
                </span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-slate-500">Format Kompatibilitas:</span>
                <span className="text-slate-700 font-medium">
                  JSON Standar UTF-8 (Semua Perangkat)
                </span>
              </div>
            </div>
          </div>

          <div className="pt-5 flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={handleExportSingleJson}
              disabled={isExportingJson}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs transition cursor-pointer disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              {isExportingJson ? 'Mengekspor...' : 'Unduh File Database (.json)'}
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 font-bold text-xs transition cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
              Ekspor Excel Petani
            </button>
          </div>
        </div>

        {/* 2. Import & Restore Section */}
        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-2xs flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="p-3 bg-blue-50 text-blue-700 rounded-xl border border-blue-200">
                <Upload className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Impor &amp; Pulihkan Database JSON
                </h3>
                <p className="text-xs text-slate-500">
                  Unggah berkas database JSON untuk memulihkan seluruh modul dalam 1 langkah.
                </p>
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-4 space-y-2.5">
              <span className="text-xs font-bold text-slate-700 block">
                Metode Pemulihan:
              </span>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setImportReplaceMode(true)}
                  className={`p-2.5 rounded-xl text-xs font-medium border text-left flex items-center justify-between transition cursor-pointer ${
                    importReplaceMode
                      ? 'bg-blue-50 border-blue-500 text-blue-900'
                      : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                  }`}
                >
                  <div>
                    <span className="block font-bold">Ganti Seluruh Data</span>
                    <span className="text-[11px] text-slate-500">Timpa seluruh database</span>
                  </div>
                  {importReplaceMode && <Check className="w-4 h-4 text-blue-600" />}
                </button>

                <button
                  type="button"
                  onClick={() => setImportReplaceMode(false)}
                  className={`p-2.5 rounded-xl text-xs font-medium border text-left flex items-center justify-between transition cursor-pointer ${
                    !importReplaceMode
                      ? 'bg-blue-50 border-blue-500 text-blue-900'
                      : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                  }`}
                >
                  <div>
                    <span className="block font-bold">Gabungkan (Merge)</span>
                    <span className="text-[11px] text-slate-500">Tambahkan data baru</span>
                  </div>
                  {!importReplaceMode && <Check className="w-4 h-4 text-blue-600" />}
                </button>
              </div>
            </div>
          </div>

          <div className="pt-5">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isImporting}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs transition cursor-pointer disabled:opacity-50"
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
        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-2xs flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="p-3 bg-teal-50 text-teal-700 rounded-xl border border-teal-200">
                <RotateCcw className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Pulihkan ke Database Master Bawaan
                </h3>
                <p className="text-xs text-slate-500">
                  Memuat kembali dataset master resmi yang telah dikompilasi ke dalam sistem.
                </p>
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-4 space-y-1.5 text-xs">
              <div className="flex items-center gap-1.5 text-teal-800 font-bold">
                <CheckCircle2 className="w-4 h-4 text-teal-600" />
                <span>Dataset Master Kompilasi Resmi:</span>
              </div>
              <p className="text-slate-600 text-[11px] leading-relaxed">
                Memulihkan data Petani e-RDKK, Transaksi Kartu Tani, Transaksi i-Pubers,
                Master Wilayah Kecamatan, Master Desa, dan Akun Petugas Resmi SI-PUPUK.
              </p>
            </div>
          </div>

          <div className="pt-5">
            <button
              type="button"
              onClick={() => setShowResetConfirmModal(true)}
              disabled={isResettingMaster}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-bold text-xs transition cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="w-4 h-4" />
              {isResettingMaster ? 'Memulihkan...' : 'Muat Ulang Database Master Bawaan'}
            </button>
          </div>
        </div>

        {/* Clear / Empty Database */}
        <div className="bg-white border border-rose-200 rounded-2xl p-6 shadow-2xs flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="p-3 bg-rose-50 text-rose-600 rounded-xl border border-rose-200">
                <Trash2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Kosongkan / Reset Database Lokal
                </h3>
                <p className="text-xs text-slate-500">
                  Hapus data pada modul tertentu atau kosongkan seluruh database lokal.
                </p>
              </div>
            </div>

            <div className="bg-rose-50/70 border border-rose-200 rounded-xl p-4 space-y-1.5 text-xs">
              <div className="flex items-center gap-1.5 font-bold text-rose-800">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>Peringatan Penghapusan:</span>
              </div>
              <p className="text-[11px] text-rose-700 leading-relaxed">
                Tindakan ini akan menghapus data yang tersimpan di Local Storage &amp;
                IndexedDB. Pastikan Anda telah mengekspor cadangan 1 file JSON sebelum
                melakukan reset.
              </p>
            </div>
          </div>

          <div className="pt-5">
            <button
              type="button"
              onClick={() => setShowClearModal(true)}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs transition cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              Buka Pengaturan Kosongkan Database
            </button>
          </div>
        </div>
      </div>

      {/* Confirmation Modal: Reset to Compiled Master */}
      {showResetConfirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-3 text-teal-700">
              <RotateCcw className="w-6 h-6" />
              <h3 className="text-base font-bold text-slate-900">
                Konfirmasi Muat Ulang Master
              </h3>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Apakah Anda yakin ingin memulihkan database ke dataset master kompilasi resmi
              SI-PUPUK?
            </p>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setShowResetConfirmModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200 text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleResetToMaster}
                disabled={isResettingMaster}
                className="px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {isResettingMaster ? 'Memulihkan...' : 'Ya, Pulihkan Master'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal: Clear Database */}
      {showClearModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5 text-rose-600">
                <Trash2 className="w-5 h-5" />
                <h3 className="text-base font-bold text-slate-900">
                  Kosongkan Database Lokal
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowClearModal(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2">
              <span className="text-xs font-bold text-slate-700 block">
                Pilih Bagian yang Ingin Dikosongkan:
              </span>
              <div className="space-y-2">
                <label
                  onClick={() => setClearScope('all')}
                  className={`flex items-center justify-between p-3 rounded-xl border text-xs cursor-pointer transition ${
                    clearScope === 'all'
                      ? 'bg-rose-50 border-rose-500 text-rose-900'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <div>
                    <span className="font-bold block">Semua Data (Full Reset)</span>
                    <span className="text-[11px] text-slate-500">
                      Petani, Transaksi, Wilayah, dan Desa
                    </span>
                  </div>
                  {clearScope === 'all' && <Check className="w-4 h-4 text-rose-600" />}
                </label>

                <label
                  onClick={() => setClearScope('master')}
                  className={`flex items-center justify-between p-3 rounded-xl border text-xs cursor-pointer transition ${
                    clearScope === 'master'
                      ? 'bg-rose-50 border-rose-500 text-rose-900'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <div>
                    <span className="font-bold block">Hanya Data Petani e-RDKK</span>
                    <span className="text-[11px] text-slate-500">
                      {records.length.toLocaleString('id-ID')} baris data petani
                    </span>
                  </div>
                  {clearScope === 'master' && <Check className="w-4 h-4 text-rose-600" />}
                </label>

                <label
                  onClick={() => setClearScope('kartuTani')}
                  className={`flex items-center justify-between p-3 rounded-xl border text-xs cursor-pointer transition ${
                    clearScope === 'kartuTani'
                      ? 'bg-rose-50 border-rose-500 text-rose-900'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <div>
                    <span className="font-bold block">Hanya Transaksi Kartu Tani</span>
                    <span className="text-[11px] text-slate-500">
                      {kartuTaniCount.toLocaleString('id-ID')} baris transaksi
                    </span>
                  </div>
                  {clearScope === 'kartuTani' && <Check className="w-4 h-4 text-rose-600" />}
                </label>

                <label
                  onClick={() => setClearScope('ipubers')}
                  className={`flex items-center justify-between p-3 rounded-xl border text-xs cursor-pointer transition ${
                    clearScope === 'ipubers'
                      ? 'bg-rose-50 border-rose-500 text-rose-900'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <div>
                    <span className="font-bold block">Hanya Transaksi i-Pubers</span>
                    <span className="text-[11px] text-slate-500">
                      {ipubersCount.toLocaleString('id-ID')} baris transaksi
                    </span>
                  </div>
                  {clearScope === 'ipubers' && <Check className="w-4 h-4 text-rose-600" />}
                </label>
              </div>
            </div>

            <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setShowClearModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200 text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={executeClearDatabase}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Kosongkan Pilihan
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
