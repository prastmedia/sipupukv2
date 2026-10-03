import React from 'react';
import {
  Menu,
  MapPin,
  ChevronDown,
  Lock,
  LogOut,
  Info,
  MessageCircle,
} from 'lucide-react';
import { ActiveTab, UserAccount } from '../types/fertilizer';
import { isUserGlobalAdmin, getUserAllowedKabupatens } from '../utils/auth';

interface HeaderBarProps {
  activeTab: ActiveTab;
  currentUser: UserAccount | null;
  onOpenMobileSidebar: () => void;
  onLogout: () => void;
  anomalyCount?: number;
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
  currentUser,
  onOpenMobileSidebar,
  onLogout,
  selectedKabupaten,
  onChangeActiveKabupaten,
  availableKabupatens = [],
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

  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/80 px-4 sm:px-6 py-2.5 shadow-xs">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        {/* Left Section: Mobile Toggle & Notice Text */}
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <button
            onClick={onOpenMobileSidebar}
            className="lg:hidden p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition shrink-0"
            aria-label="Buka Menu"
          >
            <Menu className="w-5 h-5" />
          </button>

          <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-amber-50/90 border border-amber-200/90 text-slate-800 text-xs leading-relaxed shadow-2xs">
            <Info className="w-4 h-4 text-amber-600 shrink-0 hidden sm:inline" />
            <p className="min-w-0">
              Data erdkk saat ini adalah data tahun 2026 awal, jika terdapat update erdkk belum masuk, anda dapat{' '}
              <a
                href="https://wa.me/+6282374444249"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-bold text-emerald-700 hover:text-emerald-800 underline underline-offset-2 decoration-emerald-500 hover:decoration-emerald-700 transition"
                title="Hubungi Administrator via WhatsApp (+62 823-7444-4249)"
              >
                <span>hubungi administrator</span>
                <MessageCircle className="w-3.5 h-3.5 text-emerald-600 inline" />
              </a>{' '}
              untuk update data erdkk terbaru
            </p>
          </div>
        </div>

        {/* Right Section: Wilayah Kerja Aktif & Username */}
        <div className="flex items-center justify-between md:justify-end gap-3 shrink-0">
          {/* Active Kabupaten Badge / Switcher */}
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-100/90 border border-slate-200">
            <MapPin className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
            <div className="flex flex-col">
              <span className="text-[9px] font-bold text-slate-500 uppercase tracking-wider leading-none">
                Wilayah Kerja Aktif
              </span>
              {isSuperAdminOrMulti && onChangeActiveKabupaten ? (
                <div className="relative flex items-center gap-1 mt-0.5">
                  <select
                    value={activeKab}
                    onChange={(e) => onChangeActiveKabupaten(e.target.value)}
                    className="text-xs font-black text-emerald-900 bg-transparent border-none pr-4 focus:outline-none cursor-pointer appearance-none"
                    title="Ganti Wilayah Kerja Aktif"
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

          {/* User & Logout */}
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
      </div>
    </header>
  );
};
