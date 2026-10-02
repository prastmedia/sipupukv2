import React from 'react';
import {
  Menu,
  Bell,
  ShieldCheck,
  User,
  LogOut,
  Sparkles,
  HelpCircle,
  Database,
  Users,
  Building2,
  MapPin,
  ChevronDown,
  Lock,
  CloudUpload,
  CloudDownload,
} from 'lucide-react';
import { ActiveTab, UserAccount } from '../types/fertilizer';
import { isUserGlobalAdmin, getUserAllowedKabupatens } from '../utils/auth';

interface HeaderBarProps {
  activeTab: ActiveTab;
  currentUser: UserAccount | null;
  onOpenMobileSidebar: () => void;
  onLogout: () => void;
  anomalyCount: number;
  selectedKabupaten?: string;
  selectedKecamatan?: string;
  onNavigateTab?: (tab: ActiveTab) => void;
  onChangeActiveKabupaten?: (kab: string) => void;
  availableKabupatens?: string[];
  isSyncing?: boolean;
  isCloudConnected?: boolean;
  pendingMongoChanges?: number;
  onOpenMongoPush?: () => void;
  onOpenMongoPull?: () => void;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({
  activeTab,
  currentUser,
  onOpenMobileSidebar,
  onLogout,
  anomalyCount,
  selectedKabupaten,
  selectedKecamatan,
  onNavigateTab,
  onChangeActiveKabupaten,
  availableKabupatens = [],
  isSyncing = false,
  isCloudConnected = true,
  pendingMongoChanges = 0,
  onOpenMongoPush,
  onOpenMongoPull,
}) => {
  const isGlobalAdmin = isUserGlobalAdmin(currentUser);
  const allowedKabs = getUserAllowedKabupatens(currentUser, availableKabupatens);
  const isSuperAdminOrMulti = isGlobalAdmin || allowedKabs.length > 1;
  const switcherKabupatens = isGlobalAdmin ? availableKabupatens : allowedKabs;

  const activeKab = isGlobalAdmin
    ? currentUser?.activeKabupaten || selectedKabupaten || 'ALL'
    : allowedKabs.includes(currentUser?.activeKabupaten || '')
    ? currentUser!.activeKabupaten!
    : allowedKabs[0] || selectedKabupaten || 'Kabupaten Karawang';
  const getTabTitle = (tab: ActiveTab) => {
    switch (tab) {
      case 'dashboard':
        return {
          title: 'Dashboard Utama',
          subtitle: 'Pemantauan alokasi pupuk bersubsidi dan integritas data petani',
        };
      case 'wilayah_kecamatan':
        return {
          title: `Data Wilayah: Kec. ${selectedKecamatan || 'Kecamatan'} (${selectedKabupaten || 'Kabupaten'})`,
          subtitle: `Data terpilah alokasi per desa, kelompok tani, dan kios pengecer resmi tingkat kecamatan`,
        };
      case 'audit':
        return {
          title: 'Audit Integritas & Deteksi Anomali NIK',
          subtitle: 'Pencegahan duplikasi data, petani terdaftar multi-poktan dan multi-kios',
        };
      case 'by_name_nik':
        return {
          title: 'Identifikasi By Name By NIK',
          subtitle: 'Kartu kendali alokasi perorangan dan riwayat pendaftaran kelompok tani',
        };
      case 'rekapitulasi':
        return {
          title: 'Rekapitulasi Alokasi Pupuk Bersubsidi',
          subtitle: 'Rekapitulasi terpilah per Kabupaten, Kecamatan, Musim Tanam (MT1-3) & komoditas',
        };
      case 'master_data':
        return {
          title: 'Master Data Petani & Alokasi (34 Kolom)',
          subtitle: 'Database tabular lengkap e-RDKK format baku Kementerian Pertanian',
        };
      case 'transaksi_petani':
        return {
          title: 'Menu Transaksi Petani',
          subtitle: 'Pencatatan & pemantauan penebusan pupuk via Transaksi Kartu Tani & Transaksi i-Pubers',
        };
      case 'master_wilayah':
        return {
          title: 'Master Wilayah & Sinkronisasi Hak Akses',
          subtitle: 'Pusat kendali master data kabupaten, pemilahan data wilayah, dan sinkronisasi hak akses per kabupaten',
        };
      case 'users_management':
        return {
          title: 'Manajemen Hak Akses & Pengguna',
          subtitle: 'Pengaturan akun staf, verifikator, role kewenangan, dan kontrol hak akses',
        };
      case 'database_management':
        return {
          title: 'Manajemen Database & Keamanan',
          subtitle: 'Cadangkan data (Backup), pemulihan (Restore), dan pembersihan database',
        };
      default:
        return {
          title: 'SI-PUPUK',
          subtitle: 'Sistem Informasi Manajemen Pupuk Bersubsidi',
        };
    }
  };

  const info = getTabTitle(activeTab);

  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/80 px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4 shadow-xs">
      <div className="flex items-center gap-3 min-w-0">
        <button
          onClick={onOpenMobileSidebar}
          className="lg:hidden p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition"
          aria-label="Buka Menu"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="min-w-0">
          <h1 className="text-base sm:text-lg font-black text-slate-900 truncate tracking-tight">
            {info.title}
          </h1>
          <p className="text-[11px] text-slate-500 hidden sm:block truncate">
            {info.subtitle}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        {/* Master Wilayah Quick Button */}
        {onNavigateTab && (isGlobalAdmin || currentUser?.permissions?.canManageWilayah) && (
          <button
            onClick={() => onNavigateTab('master_wilayah')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition shadow-2xs cursor-pointer ${
              activeTab === 'master_wilayah'
                ? 'bg-emerald-700 text-white border-emerald-700'
                : 'bg-emerald-50/80 hover:bg-emerald-100 border-emerald-200 text-emerald-800'
            }`}
            title="Buka Master Wilayah & Sinkronisasi Hak Akses Kabupaten"
          >
            <Building2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Master Wilayah</span>
          </button>
        )}

        {/* Database Management Quick Button */}
        {onNavigateTab && (isGlobalAdmin || currentUser?.permissions?.canManageDatabase) && (
          <button
            onClick={() => onNavigateTab('database_management')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition shadow-2xs cursor-pointer ${
              activeTab === 'database_management'
                ? 'bg-emerald-700 text-white border-emerald-700'
                : 'bg-emerald-50/80 hover:bg-emerald-100 border-emerald-200 text-emerald-800'
            }`}
            title="Buka Manajemen Database & Cadangan Lokal"
          >
            <Database className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Database</span>
          </button>
        )}

        {/* Super Admin Manual Push to MongoDB Button & Pull Indicator */}
        {isGlobalAdmin && onOpenMongoPush ? (
          <button
            type="button"
            onClick={onOpenMongoPush}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-extrabold transition shadow-2xs cursor-pointer ${
              pendingMongoChanges > 0
                ? 'bg-indigo-600 hover:bg-indigo-700 text-white border-indigo-700 animate-pulse'
                : 'bg-emerald-50 hover:bg-emerald-100 border-emerald-200 text-emerald-800'
            }`}
            title="Khusus Super Admin: Push / Simpan Perubahan Database Lokal ke MongoDB Atlas (Terkompresi GZIP)"
          >
            <CloudUpload className="w-3.5 h-3.5" />
            <span>
              {pendingMongoChanges > 0
                ? `Push ke MongoDB (${pendingMongoChanges})`
                : 'Push ke MongoDB'}
            </span>
          </button>
        ) : onOpenMongoPull ? (
          <button
            type="button"
            onClick={onOpenMongoPull}
            className="hidden md:flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-[11px] font-bold text-emerald-800 transition cursor-pointer"
            title="Muat ulang database online dari MongoDB Atlas"
          >
            <CloudDownload className="w-3.5 h-3.5" />
            <span>Muat MongoDB</span>
          </button>
        ) : null}

        {/* Active Kabupaten Badge / Switcher */}
        <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100/90 border border-slate-200">
          <MapPin className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
          <div className="flex flex-col">
            <span className="text-[9px] font-bold text-slate-500 uppercase tracking-wider leading-none">
              Wilayah Kerja
            </span>
            {isSuperAdminOrMulti && onChangeActiveKabupaten ? (
              <div className="relative flex items-center gap-1 mt-0.5">
                <select
                  value={activeKab}
                  onChange={(e) => onChangeActiveKabupaten(e.target.value)}
                  className="text-xs font-black text-emerald-900 bg-transparent border-none pr-4 focus:outline-none cursor-pointer appearance-none"
                  title="Ganti Wilayah Kerja"
                >
                  {switcherKabupatens.map((kab) => (
                    <option key={kab} value={kab}>
                      {kab}
                    </option>
                  ))}
                  {isGlobalAdmin && <option value="ALL">Semua Kabupaten (Global)</option>}
                </select>
                <ChevronDown className="w-3 h-3 text-slate-400 absolute right-0 pointer-events-none" />
              </div>
            ) : (
              <span className="text-xs font-black text-slate-900 leading-tight mt-0.5">
                {activeKab}
              </span>
            )}
          </div>
          {!isGlobalAdmin && (
            <span
              title="Akses Terkunci Khusus Wilayah Ini"
              className="ml-1 p-1 rounded-md bg-emerald-50 text-emerald-700 text-[10px]"
            >
              <Lock className="w-3 h-3" />
            </span>
          )}
        </div>

        {/* User Pill */}
        <div className="flex items-center gap-2 pl-2 border-l border-slate-200">
          <div className="hidden sm:block text-right">
            <div className="text-xs font-bold text-slate-800 leading-none">
              {currentUser?.username || 'pihc_klt'}
            </div>
            <div className="text-[10px] text-emerald-700 font-semibold leading-none mt-1">
              {currentUser?.role === 'super_admin' ? 'Super Administrator' : 'Petugas Wilayah'}
            </div>
          </div>

          <div className="w-8 h-8 rounded-xl bg-emerald-700 text-white font-bold text-xs flex items-center justify-center shadow-xs">
            {currentUser?.username?.slice(0, 2).toUpperCase() || 'PI'}
          </div>

          <button
            type="button"
            onClick={onLogout}
            title="Keluar dari Aplikasi"
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold transition shadow-2xs cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Keluar</span>
          </button>
        </div>
      </div>
    </header>
  );
};
