import React, { useState, useEffect } from 'react';
import {
  Menu,
  MapPin,
  ChevronDown,
  Lock,
  LogOut,
  Info,
  MessageCircle,
  CalendarClock,
  Pencil,
  X,
  Check,
  RotateCcw,
} from 'lucide-react';
import { ActiveTab, UserAccount } from '../types/fertilizer';
import { isUserGlobalAdmin, getUserAllowedKabupatens } from '../utils/auth';
import {
  TrxCutOffSetting,
  getStoredTrxCutOff,
  fetchTrxCutOffFromServer,
  saveTrxCutOffToServer,
} from '../utils/trxCutoff';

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

function normalizeDate(str: string): string {
  const parts = str.trim().split(/[-/.]/);
  if (parts.length === 3) {
    const d = parts[0].padStart(2, '0');
    const m = parts[1].padStart(2, '0');
    const y = parts[2].length === 2 ? `20${parts[2]}` : parts[2];
    return `${d}-${m}-${y}`;
  }
  return str.trim();
}

function normalizeTime(str: string): string {
  const parts = str.trim().split(/[:.]/);
  if (parts.length >= 2) {
    const h = parts[0].padStart(2, '0');
    const m = parts[1].padStart(2, '0');
    return `${h}:${m}`;
  }
  return str.trim();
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

  // TRX Cut Off State
  const [cutOff, setCutOff] = useState<TrxCutOffSetting>(getStoredTrxCutOff());
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [inputDate, setInputDate] = useState(cutOff.date);
  const [inputTime, setInputTime] = useState(cutOff.time);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    fetchTrxCutOffFromServer().then((remote) => {
      if (remote) setCutOff(remote);
    });

    const handleCutoffChanged = (e: any) => {
      if (e.detail) {
        setCutOff(e.detail);
      } else {
        setCutOff(getStoredTrxCutOff());
      }
    };

    window.addEventListener('si_pupuk_cutoff_changed', handleCutoffChanged);
    window.addEventListener('storage', handleCutoffChanged);
    return () => {
      window.removeEventListener('si_pupuk_cutoff_changed', handleCutoffChanged);
      window.removeEventListener('storage', handleCutoffChanged);
    };
  }, []);

  const handleOpenEditModal = () => {
    setInputDate(cutOff.date);
    setInputTime(cutOff.time);
    setIsEditModalOpen(true);
  };

  const handleSetCurrentTimeWIB = () => {
    const now = new Date();
    // Calculate WIB (UTC+7)
    const utc = now.getTime() + now.getTimezoneOffset() * 60000;
    const wib = new Date(utc + 7 * 3600000);
    const dd = String(wib.getDate()).padStart(2, '0');
    const mm = String(wib.getMonth() + 1).padStart(2, '0');
    const yyyy = wib.getFullYear();
    const hh = String(wib.getHours()).padStart(2, '0');
    const min = String(wib.getMinutes()).padStart(2, '0');
    setInputDate(`${dd}-${mm}-${yyyy}`);
    setInputTime(`${hh}:${min}`);
  };

  const handleSaveCutOff = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanDate = normalizeDate(inputDate) || cutOff.date;
    const cleanTime = normalizeTime(inputTime) || cutOff.time;
    const newSetting: TrxCutOffSetting = { date: cleanDate, time: cleanTime };

    setIsSaving(true);
    setCutOff(newSetting);
    await saveTrxCutOffToServer(newSetting, currentUser?.role);
    setIsSaving(false);
    setIsEditModalOpen(false);
  };

  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/80 px-4 sm:px-6 py-2.5 shadow-xs">
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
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

        {/* Right Section: TRX Cut Off Box + Wilayah Kerja Aktif & Username */}
        <div className="flex items-center flex-wrap justify-between md:justify-end gap-2.5 shrink-0">
          {/* Box Cut Off Data TRX */}
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-sky-50/90 border border-sky-200/90 text-sky-950 text-xs shadow-2xs">
            <CalendarClock className="w-3.5 h-3.5 text-sky-600 shrink-0" />
            <span className="font-normal text-slate-700 whitespace-nowrap">
              data TRX cut off tanggal{' '}
              <strong className="font-bold text-sky-900">{cutOff.date}</strong> jam{' '}
              <strong className="font-bold text-sky-900">{cutOff.time}</strong> WIB
            </span>
            {isGlobalAdmin && (
              <button
                type="button"
                onClick={handleOpenEditModal}
                className="ml-1 p-1 rounded-md hover:bg-sky-100 text-sky-700 hover:text-sky-900 transition cursor-pointer"
                title="Edit Tanggal & Jam Cut Off Data TRX (Khusus Super Admin)"
              >
                <Pencil className="w-3 h-3" />
              </button>
            )}
          </div>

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

      {/* Modal Edit Cut Off Data TRX (Khusus Super Admin) */}
      {isEditModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="relative w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-sky-100 text-sky-700">
                  <CalendarClock className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Edit Cut Off Data Transaksi (TRX)
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Khusus Super Admin • Tersinkronisasi ke seluruh pengguna
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsEditModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleSaveCutOff} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Tanggal Cut Off (Format: dd-mm-yyyy)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={inputDate}
                    onChange={(e) => setInputDate(e.target.value)}
                    placeholder="01-10-2026"
                    className="flex-1 px-3 py-2 text-xs font-medium border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
                    required
                  />
                  <input
                    type="date"
                    onChange={(e) => {
                      if (e.target.value) {
                        const [yyyy, mm, dd] = e.target.value.split('-');
                        setInputDate(`${dd}-${mm}-${yyyy}`);
                      }
                    }}
                    className="px-2.5 py-2 text-xs border border-slate-200 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-700 cursor-pointer"
                    title="Pilih dari Kalender"
                  />
                </div>
                <span className="text-[10px] text-slate-400 mt-1 block">
                  Contoh: 01-10-2026 (dapat diketik langsung atau dipilih lewat kalender)
                </span>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Jam Cut Off (Format: hh:mm WIB)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={inputTime}
                    onChange={(e) => setInputTime(e.target.value)}
                    placeholder="23:59"
                    className="flex-1 px-3 py-2 text-xs font-medium border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
                    required
                  />
                  <input
                    type="time"
                    onChange={(e) => {
                      if (e.target.value) {
                        setInputTime(e.target.value);
                      }
                    }}
                    className="px-2.5 py-2 text-xs border border-slate-200 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-700 cursor-pointer"
                    title="Pilih Jam"
                  />
                  <span className="text-xs font-bold text-slate-600 px-2.5 py-2 bg-slate-100 rounded-xl border border-slate-200">
                    WIB
                  </span>
                </div>
                <span className="text-[10px] text-slate-400 mt-1 block">
                  Contoh: 23:59 atau 18:00
                </span>
              </div>

              {/* Quick Preset Button */}
              <div className="pt-1">
                <button
                  type="button"
                  onClick={handleSetCurrentTimeWIB}
                  className="inline-flex items-center gap-1.5 text-[11px] font-bold text-sky-700 hover:text-sky-800 bg-sky-50 hover:bg-sky-100 border border-sky-200 px-2.5 py-1.5 rounded-xl transition cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Gunakan Tanggal & Jam Sekarang (WIB)</span>
                </button>
              </div>

              {/* Live Preview Card */}
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider block mb-1">
                  Pratinjau Hasil pada Header:
                </span>
                <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-sky-50 border border-sky-200 text-sky-950 text-xs">
                  <CalendarClock className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                  <span>
                    data TRX cut off tanggal{' '}
                    <strong className="font-bold text-sky-900">{inputDate || '<dd-mm-yyyy>'}</strong> jam{' '}
                    <strong className="font-bold text-sky-900">{inputTime || '<hh:mm>'}</strong> WIB
                  </span>
                </div>
              </div>

              {/* Modal Actions */}
              <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsEditModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 transition cursor-pointer"
                  disabled={isSaving}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-sky-600 hover:bg-sky-700 text-white shadow-xs transition cursor-pointer disabled:opacity-50"
                >
                  {isSaving ? (
                    <>
                      <div className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      <span>Menyimpan...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Simpan Cut Off</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </header>
  );
};
