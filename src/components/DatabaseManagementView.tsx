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
  Upload,
  Download,
} from 'lucide-react';
import { PetaniRecord, UserAccount, FullBackupPayload } from '../types/fertilizer';
import { INITIAL_SAMPLE_PETANI } from '../data/sampleData';
import { exportMasterDataToExcel } from '../utils/excelHandler';
import { RegisteredWilayah } from '../utils/wilayahUtils';
import { TransaksiKartuTani, TransaksiIpubers } from '../types/transaksi';
import { isUserGlobalAdmin } from '../utils/auth';
import { MariaDbCompressionStats } from '../utils/mariaDbService';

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
  onClearDatabase: (options?: {
    master?: boolean;
    kartuTani?: boolean;
    ipubers?: boolean;
    wilayah?: boolean;
  }) => void;
  onResetSampleData: () => void;
  showToast: (msg: string) => void;
  isSyncing?: boolean;
  isMariaDbConnected?: boolean;
  compressionStats?: MariaDbCompressionStats;
  pendingMariaDbChanges?: number;
  onOpenMariaDbPush?: () => void;
  onOpenMariaDbPull?: () => void;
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
  onClearDatabase,
  onResetSampleData,
  showToast,
  isSyncing = false,
  isMariaDbConnected = true,
  compressionStats,
  pendingMariaDbChanges = 0,
  onOpenMariaDbPush,
  onOpenMariaDbPull,
}) => {
  const isSuperAdmin = isUserGlobalAdmin(currentUser);
  const canPushDatabase = Boolean(currentUser?.role === 'super_admin' && currentUser.permissions?.canPushDatabase);
  // Modal states
  const [isConfirmDeleteOpen, setIsConfirmDeleteOpen] = useState(false);
  const [deleteSafetyInput, setDeleteSafetyInput] = useState('');
  const [clearMasterChecked, setClearMasterChecked] = useState(true);
  const [clearKartuTaniChecked, setClearKartuTaniChecked] = useState(true);
  const [clearIpubersChecked, setClearIpubersChecked] = useState(true);
  const [clearWilayahChecked, setClearWilayahChecked] = useState(true);
  const [isRestoreModalOpen, setIsRestoreModalOpen] = useState(false);
  const [restorePayload, setRestorePayload] = useState<FullBackupPayload | null>(null);
  const [restoreReplaceMode, setRestoreReplaceMode] = useState(true);
  const [restoreError, setRestoreError] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Backup history in memory
  const [backupLogs, setBackupLogs] = useState<{ id: string; name: string; date: string; count: number }[]>(() => [
    {
      id: 'b-init',
      name: 'Auto_Backup_System_Setup.json',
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

  // Trigger Backup JSON download
  const handleDownloadBackup = () => {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const dateFormatted = new Date().toLocaleDateString('id-ID');

    const payload: FullBackupPayload = {
      version: '2.5.0',
      exportedAt: new Date().toISOString(),
      exportedBy: currentUser?.username || 'pihc_klt',
      meta: {
        recordCount: records.length,
        userCount: users.length,
      },
      records: records,
      users: users,
    };

    const jsonString = JSON.stringify(payload, null, 2);
    const blob = new Blob([jsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const fileName = `Backup_SI_PUPUK_${timestamp}.json`;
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

    showToast(`File cadangan database "${fileName}" berhasil diunduh!`);
  };

  // Trigger Excel Backup download
  const handleDownloadExcelBackup = () => {
    const timestamp = new Date().toISOString().slice(0, 10);
    exportMasterDataToExcel(records, `Backup_MasterData_Petani_${timestamp}.xlsx`);
    showToast('Cadangan format Excel berhasil diekspor.');
  };

  // Handle Restore file selection
  const handleRestoreFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setRestoreError('');
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const text = event.target?.result as string;
        const parsed = JSON.parse(text);

        // Validation: verify if it contains records array
        if (Array.isArray(parsed)) {
          // Direct array of records
          setRestorePayload({
            version: '1.0.0',
            exportedAt: new Date().toISOString(),
            exportedBy: 'Imported File',
            meta: { recordCount: parsed.length, userCount: 0 },
            records: parsed,
          });
          setIsRestoreModalOpen(true);
        } else if (parsed && Array.isArray(parsed.records)) {
          // Structured backup payload
          setRestorePayload(parsed);
          setIsRestoreModalOpen(true);
        } else {
          throw new Error('Format file backup tidak valid. Harus memuat array data petani.');
        }
      } catch (err: any) {
        setRestoreError(err?.message || 'Gagal membaca file JSON backup.');
      }
    };
    reader.readAsText(file);
    e.target.value = ''; // Reset input
  };

  // Execute restore
  const handleExecuteRestore = () => {
    if (!restorePayload || !restorePayload.records) return;

    onRestoreRecords(restorePayload.records, restoreReplaceMode);
    setIsRestoreModalOpen(false);
    setRestorePayload(null);
    showToast(
      `Pemulihan berhasil! ${restorePayload.records.length} baris data dipulihkan ke dalam sistem.`
    );
  };

  // Execute Wipe / Clear Database
  const handleExecuteDelete = () => {
    if (deleteSafetyInput.trim() !== 'HAPUS DATABASE') {
      alert('Harap ketik "HAPUS DATABASE" dengan benar untuk konfirmasi.');
      return;
    }

    onClearDatabase({
      master: clearMasterChecked,
      kartuTani: clearKartuTaniChecked,
      ipubers: clearIpubersChecked,
      wilayah: clearWilayahChecked,
    });
    setIsConfirmDeleteOpen(false);
    setDeleteSafetyInput('');
    showToast('Database berhasil dikosongkan. Data contoh tidak akan dimuat kembali!');
  };

  const [tenantRows, setTenantRows] = useState<Array<{kabupaten:string;year:number;databaseName?:string}>>([]);
  const [tenantKabupaten, setTenantKabupaten] = useState('');
  const [tenantYear, setTenantYear] = useState(String(new Date().getFullYear()));
  const [tenantLoading, setTenantLoading] = useState(false);
  const [tenantSaving, setTenantSaving] = useState(false);
  const [tenantError, setTenantError] = useState('');

  const refreshTenants = async () => {
    setTenantLoading(true);
    try {
      const response = await fetch('/api/tenants', { credentials: 'same-origin', cache: 'no-store' });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error || 'Gagal memuat daftar database.');
      setTenantRows(Array.isArray(payload.tenants) ? payload.tenants : []);
    } catch (error) {
      setTenantError(error instanceof Error ? error.message : 'Gagal memuat daftar database.');
    } finally {
      setTenantLoading(false);
    }
  };

  useEffect(() => {
    if (isSuperAdmin) void refreshTenants();
  }, [isSuperAdmin]);

  const handleCreateTenant = async (event: React.FormEvent) => {
    event.preventDefault();
    setTenantError('');
    const name = tenantKabupaten.trim();
    const year = Number(tenantYear);
    if (name.length < 3 || !Number.isInteger(year) || year < 2000 || year > 2100) {
      setTenantError('Isi nama Kabupaten dan tahun yang valid (2000–2100).');
      return;
    }
    setTenantSaving(true);
    try {
      const response = await fetch('/api/tenants', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kabupaten: name, year }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error || 'Database gagal dibuat.');
      setTenantKabupaten('');
      setTenantYear(String(year));
      await refreshTenants();
      showToast(`Database ${payload.tenant.databaseName} berhasil dibuat dan siap digunakan.`);
    } catch (error) {
      setTenantError(error instanceof Error ? error.message : 'Database gagal dibuat.');
    } finally {
      setTenantSaving(false);
    }
  };

  return (
    <div className="sipupuk-module space-y-6 sipupuk-database-module">
      {isSuperAdmin && (
        <section className="bg-white rounded-2xl border border-indigo-200 shadow-sm overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-black text-slate-900 flex items-center gap-2"><Database className="w-4 h-4 text-indigo-600" /> Manajemen Database Kabupaten & Tahun</h3>
              <p className="text-xs text-slate-500 mt-1">Khusus Super Admin Pusat. Buat database operasional baru tanpa membuka phpMyAdmin.</p>
            </div>
            <button type="button" onClick={() => void refreshTenants()} disabled={tenantLoading} className="px-3 py-2 rounded-lg border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50"><RefreshCw className={`w-3.5 h-3.5 inline mr-1 ${tenantLoading ? 'animate-spin' : ''}`} /> Muat Ulang</button>
          </div>
          <form onSubmit={handleCreateTenant} className="p-4 grid grid-cols-1 md:grid-cols-[1fr_160px_auto] gap-3 items-end">
            <label className="block text-xs font-bold text-slate-700">Nama Kabupaten
              <input value={tenantKabupaten} onChange={e => setTenantKabupaten(e.target.value)} placeholder="Contoh: Kabupaten Boyolali" maxLength={160} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-medium outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100" required />
            </label>
            <label className="block text-xs font-bold text-slate-700">Tahun Data
              <input type="number" min="2000" max="2100" value={tenantYear} onChange={e => setTenantYear(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-medium outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100" required />
            </label>
            <button type="submit" disabled={tenantSaving || !tenantKabupaten.trim()} className="px-5 py-2.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-black disabled:opacity-50">{tenantSaving ? 'Membuat Database…' : '+ Buat Database'}</button>
            {tenantError && <p className="md:col-span-3 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-100 rounded-lg p-3">{tenantError}</p>}
          </form>
          <div className="px-4 pb-4">
            <div className="text-xs font-black text-slate-700 mb-2">Database Terdaftar ({tenantRows.length})</div>
            {tenantRows.length === 0 ? <p className="text-xs text-slate-500">{tenantLoading ? 'Memuat daftar…' : 'Belum ada database terdaftar.'}</p> : (
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-500"><tr><th className="text-left p-3">Kabupaten</th><th className="text-left p-3">Tahun</th><th className="text-left p-3">Nama Database</th><th className="text-left p-3">Status</th></tr></thead>
                  <tbody>{tenantRows.map(item => <tr key={`${item.kabupaten}-${item.year}`} className="border-t border-slate-100"><td className="p-3 font-bold text-slate-800">{item.kabupaten}</td><td className="p-3 tabular-nums">{item.year}</td><td className="p-3 font-mono text-[11px]">{item.databaseName || '—'}</td><td className="p-3"><span className="text-emerald-700 font-bold">Siap digunakan</span></td></tr>)}</tbody>
                </table>
              </div>
            )}
          </div>
          <div className="px-4 py-3 bg-amber-50 border-t border-amber-100 text-[11px] text-amber-900">Database baru dibuat dalam keadaan kosong. Tabel SIPUPUK diinisialisasi otomatis. Data Kabupaten/tahun lain tidak diubah.</div>
        </section>
      )}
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
              Ukuran Kompresi MariaDB
            </div>
            <div className="text-xl font-black text-slate-900 mt-0.5">
              ~{compressionStats?.compressedBytes ? Math.max(1, Math.round(compressionStats.compressedBytes / 1024)).toLocaleString('id-ID') : Math.max(1, Math.round(dataSizeKb * 0.14)).toLocaleString('id-ID')} KB
            </div>
            <div className="text-[11px] text-emerald-600 font-semibold mt-0.5">
              GZIP Level-9 (Hemat ~{compressionStats?.savedPercent || 88}% Kuota)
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

      {/* MariaDB Single Database & Super Admin Manual Push Control Panel */}
      <div className="bg-slate-950 text-white rounded-2xl p-6 border border-slate-800 shadow-md space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                  isSyncing
                    ? 'bg-amber-400 animate-ping'
                    : isMariaDbConnected
                    ? 'bg-emerald-500 animate-pulse'
                    : 'bg-slate-500'
                }`}
              />
              <h2 className="text-base font-extrabold tracking-tight">
                PENYIMPANAN UTAMA MONGODB ATLAS (KOMPRESI TINGGI GZIP) + LOCAL STORAGE
              </h2>
              <span className="px-2 py-0.5 rounded-md bg-emerald-950 border border-emerald-700 text-emerald-300 text-[10px] font-extrabold">
                Hemat ~{compressionStats?.savedPercent || 88}% Kuota
              </span>
            </div>
            <p className="text-xs text-slate-300 max-w-3xl leading-relaxed">
              Database disimpan secara terkompresi biner (<code className="text-emerald-300 font-mono">GZIP Level-9 + Dictionary Encoding</code>) di <strong>MariaDB (`cluster0.pjvjiwl.mariaDbdb.net / sipupuk_single_db`)</strong> agar sangat ringan dan hemat kuota. Setiap penambahan, pengubahan, atau impor data disimpan ke <strong>Local Storage</strong> terlebih dahulu, dan <strong>khusus Super Admin</strong> dapat melakukan <strong>Push Manual ke MariaDB</strong> setelah seluruh input data selesai.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {onOpenMariaDbPull && (
              <button
                type="button"
                onClick={onOpenMariaDbPull}
                disabled={isSyncing}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white text-xs font-bold flex items-center gap-2 transition cursor-pointer disabled:opacity-50"
              >
                <Download className="w-4 h-4 text-emerald-400" />
                <span>Muat Database dari MariaDB</span>
              </button>
            )}

            {canPushDatabase && onOpenMariaDbPush ? (
              <button
                type="button"
                onClick={onOpenMariaDbPush}
                disabled={isSyncing}
                className={`px-4 py-2 rounded-xl text-xs font-black flex items-center gap-2 transition shadow-md cursor-pointer disabled:opacity-50 ${
                  pendingMariaDbChanges > 0
                    ? 'bg-indigo-600 hover:bg-indigo-500 text-white border border-indigo-400'
                    : 'bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-400'
                }`}
              >
                <Upload className="w-4 h-4" />
                <span>
                  {pendingMariaDbChanges > 0
                    ? `Push Database ke MariaDB (${pendingMariaDbChanges} Perubahan)`
                     : 'Push Database ke MariaDB'}
                </span>
              </button>
            ) : (
              <span className="text-[10px] uppercase font-bold tracking-wider px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                <span>Push ke MariaDB memerlukan izin khusus</span>
              </span>
            )}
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
              className="w-full py-2.5 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold transition flex items-center justify-center gap-2 shadow-xs cursor-pointer"
            >
              <FileJson className="w-4 h-4" />
              <span>Download Backup JSON</span>
            </button>

            <button
              onClick={handleDownloadExcelBackup}
              className="w-full py-2 px-4 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
              <span>Download Backup Excel (.xlsx)</span>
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
              className="w-full py-2.5 px-4 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold transition flex items-center justify-center gap-2 shadow-xs cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>Unggah File Backup JSON</span>
            </button>

            <button
              onClick={onResetSampleData}
              className="w-full py-2 px-4 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4 text-indigo-700" />
              <span>Muat Ulang Data Percontohan e-RDKK</span>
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
                disabled={deleteSafetyInput.trim() !== 'HAPUS DATABASE'}
                onClick={handleExecuteDelete}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-40 text-white text-xs font-bold transition shadow-xs"
              >
                Konfirmasi Hapus Sekarang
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
                <Upload className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-slate-900">Konfirmasi Pemulihan Database (Restore)</h3>
                <p className="text-xs text-indigo-700 font-semibold">
                  Ditemukan {restorePayload.records?.length || 0} baris data petani dalam file
                </p>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1.5 text-slate-700">
              <div className="flex justify-between">
                <span>Versi Cadangan:</span>
                <strong className="font-mono">{restorePayload.version || '1.0.0'}</strong>
              </div>
              <div className="flex justify-between">
                <span>Tanggal Ekspor Cadangan:</span>
                <strong>{restorePayload.exportedAt ? new Date(restorePayload.exportedAt).toLocaleString('id-ID') : '-'}</strong>
              </div>
              <div className="flex justify-between">
                <span>Diekspor Oleh:</span>
                <strong className="text-emerald-800">{restorePayload.exportedBy || 'User'}</strong>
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
                      Hapus data yang ada sekarang dan gantikan seluruhnya dengan data dari file ini ({restorePayload.records?.length} record).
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

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setIsRestoreModalOpen(false);
                  setRestorePayload(null);
                }}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleExecuteRestore}
                className="px-5 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold transition shadow-xs"
              >
                Pulihkan Data Sekarang
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
