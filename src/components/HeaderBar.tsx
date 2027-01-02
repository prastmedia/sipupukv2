import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  Menu,
  MapPin,
  Database,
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
  Sparkles,
  Download,
  RefreshCw,
  Zap,
  PanelLeftClose,
  PanelLeftOpen,
  UserRound,
  KeyRound,
} from 'lucide-react';
import { ActiveTab, UserAccount } from '../types/fertilizer';

const APP_BUILD_VERSION = import.meta.env.VITE_APP_VERSION || 'development';
import { TransaksiKartuTani, TransaksiIpubers } from '../types/transaksi';
import {
  isUserGlobalAdmin,
  getUserAllowedKabupatens,
  isUserGlobalKecamatan,
  getUserAllowedKecamatans,
} from '../utils/auth';
import {
  TrxCutOffSetting,
  getStoredTrxCutOff,
  fetchTrxCutOffFromServer,
  saveTrxCutOffToServer,
  computeLatestTrxCutOff,
} from '../utils/trxCutoff';

interface HeaderBarProps {
  activeTab: ActiveTab;
  currentUser: UserAccount | null;
  onOpenMobileSidebar: () => void;
  onLogout: () => void;
  anomalyCount?: number;
  selectedKabupaten?: string;
  selectedKecamatan?: string;
  databaseYear?: number;
  databaseKabupaten?: string;
  onNavigateTab?: (tab: ActiveTab) => void;
  onChangeActiveKabupaten?: (kab: string) => void;
  availableKabupatens?: string[];
  isSyncing?: boolean;
  isMariaDbConnected?: boolean;
  pendingMariaDBChanges?: number;
  onOpenMariaDBPush?: () => void;
  onOpenMariaDBPull?: () => void;
  hasMariaDbUpdates?: boolean;
  kartuTaniRecords?: TransaksiKartuTani[];
  ipubersRecords?: TransaksiIpubers[];
  isSidebarCollapsed?: boolean;
  onToggleSidebar?: () => void;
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
  databaseYear,
  databaseKabupaten,
  onChangeActiveKabupaten,
  availableKabupatens = [],
  onOpenMariaDBPull,
  hasMariaDbUpdates = false,
  kartuTaniRecords = [],
  ipubersRecords = [],
  isSidebarCollapsed = false,
  onToggleSidebar,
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
  const [announcement, setAnnouncement] = useState('Data erdkk pada aplikasi ini adalah data 2026 awal tahun, jika terdapat perbedaan setelah pembaharuan erdkk Januari, silahkan hubungi administrator.');
  const [announcementDraft, setAnnouncementDraft] = useState('');
  const [isAnnouncementEditorOpen, setIsAnnouncementEditorOpen] = useState(false);
  const [isAnnouncementSaving, setIsAnnouncementSaving] = useState(false);
  const [announcementError, setAnnouncementError] = useState('');
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [profileError, setProfileError] = useState('');
  const [profileSuccess, setProfileSuccess] = useState('');
  const [isPasswordSaving, setIsPasswordSaving] = useState(false);

  // Compute latest cut off automatically from transaction records
  const computedAutoCutOff = useMemo(() => {
    return computeLatestTrxCutOff(kartuTaniRecords, ipubersRecords);
  }, [kartuTaniRecords, ipubersRecords]);

  // Effective Cut Off displayed on Header:
  // If Super Admin explicitly set a manual override, use cutOff.
  // Otherwise, if automatic date is calculated from transactions, use computedAutoCutOff!
  const effectiveCutOff: TrxCutOffSetting = useMemo(() => {
    if (cutOff.isManualOverride) {
      return cutOff;
    }
    if (computedAutoCutOff) {
      return computedAutoCutOff;
    }
    return cutOff;
  }, [cutOff, computedAutoCutOff]);

  useEffect(() => {
    let active = true;
    const loadAnnouncement = () => fetch('/api/app-settings/announcement', { credentials: 'same-origin', cache: 'no-store' })
      .then((response) => response.ok ? response.json() : null)
      .then((payload) => { if (active && typeof payload?.text === 'string') setAnnouncement(payload.text); })
      .catch(() => {});
    loadAnnouncement();
    const refresh = window.setInterval(loadAnnouncement, 60000);
    return () => { active = false; window.clearInterval(refresh); };
  }, []);

  const handleSaveAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsAnnouncementSaving(true); setAnnouncementError('');
    try {
      const response = await fetch('/api/app-settings/announcement', {
        method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: announcementDraft }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error || 'Gagal menyimpan informasi.');
      setAnnouncement(payload.text); setIsAnnouncementEditorOpen(false);
    } catch (error) { setAnnouncementError(error instanceof Error ? error.message : 'Gagal menyimpan informasi.'); }
    finally { setIsAnnouncementSaving(false); }
  };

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
    setInputDate(effectiveCutOff.date);
    setInputTime(effectiveCutOff.time);
    setIsEditModalOpen(true);
  };

  useEffect(() => {
    if (!isEditModalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsEditModalOpen(false);
      }
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isEditModalOpen]);

  const handleSetCurrentTimeWIB = () => {
    const now = new Date();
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

  const handleResetToAutoCutOff = async () => {
    setIsSaving(true);
    const newSetting: TrxCutOffSetting = computedAutoCutOff || {
      date: '02-10-2026',
      time: '18:00',
      isManualOverride: false,
    };
    newSetting.isManualOverride = false;
    setCutOff(newSetting);
    await saveTrxCutOffToServer(newSetting, currentUser?.role);
    setIsSaving(false);
    setIsEditModalOpen(false);
  };

  const handleSaveCutOff = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanDate = normalizeDate(inputDate) || effectiveCutOff.date;
    const cleanTime = normalizeTime(inputTime) || effectiveCutOff.time;
    const newSetting: TrxCutOffSetting = {
      date: cleanDate,
      time: cleanTime,
      isManualOverride: true,
    };

    setIsSaving(true);
    setCutOff(newSetting);
    await saveTrxCutOffToServer(newSetting, currentUser?.role);
    setIsSaving(false);
    setIsEditModalOpen(false);
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(''); setProfileSuccess('');
    if (newPassword !== confirmPassword) { setProfileError('Konfirmasi password baru tidak sama.'); return; }
    setIsPasswordSaving(true);
    try {
      const response = await fetch('/api/auth/change-password', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error || 'Gagal mengubah password.');
      setProfileSuccess(payload.message || 'Password berhasil diperbarui.');
      setCurrentPassword(''); setNewPassword(''); setConfirmPassword('');
    } catch (error) {
      setProfileError(error instanceof Error ? error.message : 'Gagal mengubah password.');
    } finally { setIsPasswordSaving(false); }
  };

  return (
    <>
      <header className="sipupuk-header sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/80 shadow-xs">
        {/* ROW 1: Panel Informasi e-RDKK Red Banner - Memanjang ke kanan Full Layar */}
        <div className="w-full bg-[#1685E0] text-white text-xs font-semibold border-b border-[#0F70C4] shadow-2xs flex items-center gap-3 px-3 py-1.5">
          <Info className="w-4 h-4 text-blue-100 shrink-0" />
          <div className="min-w-0 flex-1 overflow-hidden" aria-label="Informasi aplikasi">
            <div className="sipupuk-announcement-marquee whitespace-nowrap leading-tight">
              <span>{announcement} </span>
              <a href="https://wa.me/+6285647123039" target="_blank" rel="noopener noreferrer" className="font-black underline underline-offset-2 hover:text-amber-200" title="Hubungi Administrator via WhatsApp (+62 856-4712-3039)">Hubungi Administrator <MessageCircle className="w-3 h-3 inline" /></a>
              <span className="mx-8">•</span><span>{announcement} </span>
            </div>
          </div>
          {isGlobalAdmin && <button type="button" onClick={() => { setAnnouncementDraft(announcement); setAnnouncementError(''); setIsAnnouncementEditorOpen(true); }} className="shrink-0 rounded-md bg-[#0F70C4] hover:bg-[#0B5FA8] px-2 py-1 text-[10px] font-bold" title="Ubah running text">Edit</button>}
        </div>

        {/* ROW 2: Baris Informasi Ringkas (Cut Off, Wilayah Kerja Aktif, Update Data Tersedia, Login & Keluar) */}
        <div className="sipupuk-header-row px-3 sm:px-4 py-1.5 flex items-center justify-between flex-wrap gap-2">
          {/* Group Kiri: Toggle Sidebar (Desktop & Mobile) + Cut Off + Wilayah Kerja Aktif */}
          <div className="flex items-center gap-2 flex-wrap min-w-0">
            <button
              type="button"
              onClick={() => {
                if (window.innerWidth >= 1024) {
                  if (onToggleSidebar) onToggleSidebar();
                } else {
                  onOpenMobileSidebar();
                }
              }}
              className="p-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition shrink-0 flex items-center gap-1.5 cursor-pointer border border-slate-200 shadow-2xs"
              title={isSidebarCollapsed ? 'Tampilkan Sidebar Menu' : 'Sembunyikan Sidebar Menu'}
              aria-label={isSidebarCollapsed ? 'Tampilkan Sidebar Menu' : 'Sembunyikan Sidebar Menu'}
            >
              {isSidebarCollapsed ? (
                <PanelLeftOpen className="w-4 h-4 text-emerald-700" />
              ) : (
                <PanelLeftClose className="w-4 h-4 text-slate-600 hidden lg:block" />
              )}
              <Menu className="w-4 h-4 lg:hidden" />
              <span className="text-xs font-bold text-slate-700 hidden sm:inline">
                {isSidebarCollapsed ? 'Buka Menu' : 'Menu'}
              </span>
            </button>

            {/* Box Cut Off Data TRX (Tanpa Jam) */}
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-sky-50/90 border border-sky-200/90 text-sky-950 text-xs shadow-2xs">
              <CalendarClock className="w-3.5 h-3.5 text-sky-600 shrink-0" />
              <span className="font-normal text-slate-700 whitespace-nowrap">
                data TRX cut off tanggal{' '}
                <strong className="font-bold text-sky-900">{effectiveCutOff.date}</strong>
              </span>
              {isGlobalAdmin && (
                <button
                  type="button"
                  onClick={handleOpenEditModal}
                  className="ml-0.5 p-0.5 rounded-md hover:bg-sky-100 text-sky-700 hover:text-sky-900 transition cursor-pointer"
                  title="Edit Tanggal Cut Off Data TRX (Khusus Super Admin)"
                >
                  <Pencil className="w-3 h-3" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50/90 px-2.5 py-1 text-xs shadow-2xs" title="Tenant database MariaDB yang sedang aktif">
              <Database className="h-3.5 w-3.5 shrink-0 text-sky-700" />
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Database Aktif:</span>
              <strong className="whitespace-nowrap font-black text-sky-950">
                {databaseYear || '—'} · {(databaseKabupaten || activeKab).replace(/^Kabupaten\\s+/i, '')}
              </strong>
            </div>

            {/* Active Kabupaten Badge / Switcher */}
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-slate-100/90 border border-slate-200">
              <MapPin className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
              <div className="flex items-center gap-1 text-xs">
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                  Wilayah Kerja:
                </span>
                {isSuperAdminOrMulti && onChangeActiveKabupaten ? (
                  <div className="relative flex items-center gap-1">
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
                  <span className="text-xs font-black text-slate-900 leading-tight">
                    {activeKab}
                    {!isUserGlobalKecamatan(currentUser) && (
                      <span className="ml-1 text-[10px] text-amber-800 font-extrabold bg-amber-100/90 px-1.5 py-0.5 rounded border border-amber-200 inline-block">
                        Kec. {getUserAllowedKecamatans(currentUser).join(', ')}
                      </span>
                    )}
                  </span>
                )}
              </div>
              {!isGlobalAdmin && (
                <span
                  title="Akses Terkunci Khusus Wilayah Ini"
                  className="ml-0.5 p-0.5 rounded-md bg-emerald-50 text-emerald-700 text-[10px]"
                >
                  <Lock className="w-3 h-3" />
                </span>
              )}
            </div>
          </div>

          {/* Group Kanan: Update Data Tersedia + Information Login + Tombol Keluar */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Pintasan User Umum: Cek & Pull Database MariaDB */}
            {onOpenMariaDBPull && (
              <button
                type="button"
                onClick={onOpenMariaDBPull}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-bold transition shadow-2xs cursor-pointer ${
                  hasMariaDbUpdates
                    ? 'bg-amber-500 hover:bg-amber-600 text-white animate-pulse border border-amber-400'
                    : 'bg-emerald-50/90 hover:bg-emerald-100 text-emerald-800 border border-emerald-300/80'
                }`}
                title="Tombol Pintasan User Umum: Cek & Muat Ulang Database MariaDB (Pull Only)"
              >
                <Download className={`w-3.5 h-3.5 ${hasMariaDbUpdates ? 'text-white' : 'text-emerald-700'}`} />
                <span className="truncate">
                  {hasMariaDbUpdates ? 'Update Data Tersedia' : 'Cek Update Data'}
                </span>
              </button>
            )}

            {/* Information Login & Tombol Keluar */}
            <div className="flex items-center gap-2 pl-2 border-l border-slate-200">
              <div className="hidden sm:block text-right">
                <div className="text-xs font-bold text-slate-800 leading-none">
                  {currentUser?.username || 'pihc_klt'}
                </div>
                <div className="text-[10px] text-emerald-700 font-semibold leading-none mt-0.5">
                  {currentUser?.role === 'super_admin' ? 'Super Admin' : 'Petugas Wilayah'}
                </div>
                <div className="text-[9px] text-slate-500 font-medium leading-none mt-1" title="Versi build frontend yang sedang berjalan">
                  Versi {APP_BUILD_VERSION}
                </div>
              </div>

              <button type="button" onClick={() => { setProfileError(''); setProfileSuccess(''); setIsProfileOpen(true); }} title="Profil Pengguna" className="w-8 h-8 rounded-lg bg-emerald-700 text-white flex items-center justify-center shadow-xs hover:bg-emerald-800 transition">
                <UserRound className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={onLogout}
                title="Keluar dari Aplikasi"
                className="flex items-center gap-1 px-2.5 py-1 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold transition shadow-2xs cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Keluar</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      {typeof document !== 'undefined' && isProfileOpen && createPortal(
        <div className="fixed inset-0 z-[10001] flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs" onClick={() => !isPasswordSaving && setIsProfileOpen(false)}>
          <section className="w-full max-w-md rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden" onClick={e => e.stopPropagation()}>
            <div className="px-5 py-4 bg-emerald-900 text-white flex items-center justify-between">
              <div><h3 className="font-bold">Profil Pengguna</h3><p className="text-xs text-emerald-200 mt-0.5">Informasi akun dan keamanan akses</p></div>
              <button type="button" onClick={() => setIsProfileOpen(false)} className="p-2 rounded-lg hover:bg-emerald-800"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-4">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1.5 text-xs">
                <div className="flex justify-between gap-3"><span className="text-slate-500">Nama pengguna</span><strong>{currentUser?.namaLengkap || '-'}</strong></div>
                <div className="flex justify-between gap-3"><span className="text-slate-500">Username</span><strong>@{currentUser?.username || '-'}</strong></div>
                <div className="flex justify-between gap-3"><span className="text-slate-500">Jabatan / Peran</span><strong>{currentUser?.jabatan || currentUser?.role || '-'}</strong></div>
                <div className="flex justify-between gap-3"><span className="text-slate-500">Kabupaten aktif</span><strong>{activeKab || '-'}</strong></div>
              </div>
              <div className="flex items-center gap-2 text-sm font-bold text-slate-800"><KeyRound className="w-4 h-4 text-emerald-700" /> Ganti Password</div>
              <form onSubmit={handleChangePassword} className="space-y-3">
                <input type="password" autoComplete="current-password" required value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} placeholder="Password lama" className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                <input type="password" autoComplete="new-password" required minLength={6} value={newPassword} onChange={e => setNewPassword(e.target.value)} placeholder="Password baru (min. 6 karakter)" className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                <input type="password" autoComplete="new-password" required minLength={6} value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} placeholder="Ulangi password baru" className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                <p className="text-[11px] text-slate-500">Password minimal 6 karakter dan wajib mengandung huruf besar, huruf kecil, serta angka.</p>
                {profileError && <p className="text-xs text-rose-700 font-semibold">{profileError}</p>}
                {profileSuccess && <p className="text-xs text-emerald-700 font-semibold">{profileSuccess}</p>}
                <button type="submit" disabled={isPasswordSaving || !currentPassword || !newPassword || !confirmPassword} className="w-full rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white py-2.5 text-xs font-bold disabled:opacity-50">{isPasswordSaving ? 'Menyimpan...' : 'Simpan Password Baru'}</button>
              </form>
              <a href="https://wa.me/+6285647123039" target="_blank" rel="noopener noreferrer" className="flex items-center justify-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 py-2.5 text-xs font-bold"><MessageCircle className="w-4 h-4" /> Kontak administrator</a>
            </div>
          </section>
        </div>, document.body
      )}
      {typeof document !== 'undefined' && isAnnouncementEditorOpen && createPortal(
        <div className="fixed inset-0 z-[10000] flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs" onClick={() => !isAnnouncementSaving && setIsAnnouncementEditorOpen(false)}>
          <form onSubmit={handleSaveAnnouncement} onClick={(e) => e.stopPropagation()} className="w-full max-w-xl rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 bg-rose-50 border-b border-rose-100"><h3 className="font-bold text-slate-900">Edit Running Text Informasi Aplikasi</h3><p className="text-xs text-slate-500 mt-1">Perubahan disimpan di server dan ditampilkan kepada seluruh pengguna.</p></div>
            <div className="p-5 space-y-3"><textarea value={announcementDraft} onChange={(e) => setAnnouncementDraft(e.target.value)} maxLength={2000} rows={4} required className="w-full rounded-xl border border-slate-300 p-3 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500" placeholder="Tulis informasi yang akan berjalan pada header..." />
              <div className="text-[10px] text-slate-400 text-right">{announcementDraft.length}/2000 karakter</div>
              {announcementError && <p className="text-xs text-rose-700 font-semibold">{announcementError}</p>}
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t flex justify-end gap-2"><button type="button" disabled={isAnnouncementSaving} onClick={() => setIsAnnouncementEditorOpen(false)} className="px-4 py-2 rounded-lg bg-slate-200 text-slate-700 text-xs font-bold">Batal</button><button type="submit" disabled={isAnnouncementSaving || !announcementDraft.trim()} className="px-4 py-2 rounded-lg bg-rose-700 text-white text-xs font-bold disabled:opacity-50">{isAnnouncementSaving ? 'Menyimpan...' : 'Simpan Informasi'}</button></div>
          </form>
        </div>, document.body
      )}

      {/* Modal Edit Cut Off Data TRX (Khusus Super Admin) - Menggunakan React Portal agar posisinya tepat di tengah layar */}
      {typeof document !== 'undefined' &&
        isEditModalOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] flex items-center justify-center p-4 sm:p-6 bg-slate-950/65 backdrop-blur-xs animate-in fade-in duration-150 overflow-y-auto"
            onClick={() => !isSaving && setIsEditModalOpen(false)}
          >
            <div
              className="relative w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col my-auto animate-in zoom-in-95 duration-150"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Modal Header */}
              <div className="px-5 sm:px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-gradient-to-r from-sky-50/80 via-white to-sky-50/40 shrink-0">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 rounded-xl bg-sky-100 text-sky-700 shadow-2xs">
                    <CalendarClock className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm sm:text-base font-bold text-slate-900 tracking-tight">
                      Edit Cut Off Data Transaksi (TRX)
                    </h3>
                    <p className="text-[11px] text-slate-500 font-medium">
                      Khusus Super Admin • Tersinkronisasi ke seluruh pengguna
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsEditModalOpen(false)}
                  disabled={isSaving}
                  className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer disabled:opacity-50"
                  title="Tutup (Esc)"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Modal Form */}
              <form onSubmit={handleSaveCutOff} className="flex flex-col flex-1 overflow-hidden">
                <div className="p-5 sm:p-6 space-y-4 overflow-y-auto max-h-[calc(85vh-140px)]">
                  {/* Mode Banner */}
                  {cutOff.isManualOverride ? (
                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Sparkles className="w-4 h-4 text-amber-600 shrink-0" />
                        <span>Mode Override Manual Aktif ({cutOff.date} jam {cutOff.time} WIB)</span>
                      </div>
                      <button
                        type="button"
                        onClick={handleResetToAutoCutOff}
                        className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold hover:bg-emerald-700 transition cursor-pointer shrink-0"
                      >
                        Kembali Otomatis
                      </button>
                    </div>
                  ) : (
                    <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 text-xs font-semibold flex items-center gap-2">
                      <Zap className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>
                        Mode Otomatis Aktif: Deteksi otomatis tanggal penebusan paling akhir dari transaksi Kartu Tani & i-Pubers ({computedAutoCutOff ? `${computedAutoCutOff.date} jam ${computedAutoCutOff.time} WIB` : 'Belum ada transaksi'}).
                      </span>
                    </div>
                  )}

                  {/* Input Tanggal */}
                  <div>
                    <label className="block text-xs font-bold text-slate-800 mb-1.5">
                      Tanggal Cut Off (Format: dd-mm-yyyy)
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={inputDate}
                        onChange={(e) => setInputDate(e.target.value)}
                        placeholder="02-10-2026"
                        className="flex-1 px-3.5 py-2.5 text-xs font-semibold border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 bg-white"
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
                        className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-700 cursor-pointer"
                        title="Pilih dari Kalender"
                      />
                    </div>
                    <span className="text-[10px] text-slate-400 mt-1 block">
                      Contoh: 02-10-2026 (dapat diketik langsung atau dipilih lewat kalender)
                    </span>
                  </div>

                  {/* Input Jam */}
                  <div>
                    <label className="block text-xs font-bold text-slate-800 mb-1.5">
                      Jam Cut Off (Format: hh:mm WIB)
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={inputTime}
                        onChange={(e) => setInputTime(e.target.value)}
                        placeholder="18:00"
                        className="flex-1 px-3.5 py-2.5 text-xs font-semibold border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 bg-white"
                        required
                      />
                      <input
                        type="time"
                        onChange={(e) => {
                          if (e.target.value) {
                            setInputTime(e.target.value);
                          }
                        }}
                        className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-700 cursor-pointer"
                        title="Pilih Jam"
                      />
                      <span className="text-xs font-bold text-sky-850 px-3 py-2.5 bg-sky-50 rounded-xl border border-sky-200">
                        WIB
                      </span>
                    </div>
                    <span className="text-[10px] text-slate-400 mt-1 block">
                      Contoh: 18:00 atau 23:59
                    </span>
                  </div>

                  {/* Quick Preset Buttons */}
                  <div className="pt-1">
                    <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                      Pilihan Cepat (Preset):
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setInputDate('02-10-2026');
                          setInputTime('18:00');
                        }}
                        className="inline-flex items-center gap-1.5 text-[11px] font-bold text-sky-800 bg-sky-50 hover:bg-sky-100 border border-sky-200 px-3 py-1.5 rounded-xl transition cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-sky-600" />
                        <span>02-10-2026 jam 18:00 WIB</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleSetCurrentTimeWIB}
                        className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200/80 border border-slate-200 px-3 py-1.5 rounded-xl transition cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
                        <span>Waktu Sekarang (WIB)</span>
                      </button>
                    </div>
                  </div>

                  {/* Live Preview Card */}
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                    <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider block mb-1.5">
                      Pratinjau Tampilan Header:
                    </span>
                    <div className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-sky-50 border border-sky-200 text-sky-950 text-xs shadow-2xs">
                      <CalendarClock className="w-4 h-4 text-sky-600 shrink-0" />
                      <span className="font-normal text-slate-700">
                        data TRX cut off tanggal{' '}
                        <strong className="font-bold text-sky-900">{inputDate || '02-10-2026'}</strong>
                      </span>
                    </div>
                  </div>
                </div>

                {/* Modal Actions */}
                <div className="px-5 sm:px-6 py-4 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsEditModalOpen(false)}
                    className="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-600 hover:text-slate-800 hover:bg-slate-200/60 transition cursor-pointer"
                    disabled={isSaving}
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold bg-sky-600 hover:bg-sky-700 active:scale-[0.98] text-white shadow-md shadow-sky-600/20 transition cursor-pointer disabled:opacity-50"
                  >
                    {isSaving ? (
                      <>
                        <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        <span>Menyimpan...</span>
                      </>
                    ) : (
                      <>
                        <Check className="w-4 h-4" />
                        <span>Simpan Cut Off</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
