import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  Lock,
  User,
  Eye,
  EyeOff,
  AlertCircle,
  Sprout,
  CheckCircle2,
  Building2,
  MapPin,
  ArrowRight,
  ChevronDown,
  Database,
  FileSpreadsheet,
  RefreshCw,
} from 'lucide-react';
import {
  isUserGlobalAdmin,
  getUserAllowedKabupatens,
  getStoredUsers,
} from '../utils/auth';
import { UserAccount } from '../types/fertilizer';
import { getAllKnownKabupatenList, isSameKabupaten } from '../utils/wilayahUtils';

interface LoginPageProps {
  onLoginSuccess: (user: UserAccount) => void | Promise<void>;
  availableKabupatens?: string[];
  users?: UserAccount[];
  isSyncing?: boolean;
  isCloudConnected?: boolean;
  totalCloudRecords?: number;
}

export const LoginPage: React.FC<LoginPageProps> = ({
  onLoginSuccess,
  availableKabupatens,
  users,
  isSyncing = false,
  isCloudConnected = false,
  totalCloudRecords = 0,
}) => {
  const [knownKabupatens, setKnownKabupatens] = useState<string[]>(() =>
    availableKabupatens && availableKabupatens.length > 0
      ? availableKabupatens
      : getAllKnownKabupatenList()
  );
  const [availableYears, setAvailableYears] = useState<number[]>([2026, 2027]);
  const [selectedYear, setSelectedYear] = useState<number>(2026);
  const [selectedKabupaten, setSelectedKabupaten] = useState<string>('Kabupaten Klaten');
  const [isCustomKabupaten, setIsCustomKabupaten] = useState(false);
  const [customKabupatenInput, setCustomKabupatenInput] = useState('');

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const allUsersList = React.useMemo(
    () => (users && users.length > 0 ? users : getStoredUsers()),
    [users, totalCloudRecords]
  );

  useEffect(() => {
    let active = true;
    fetch('/api/tenants', { credentials: 'same-origin', cache: 'no-store' })
      .then((response) => response.ok ? response.json() : Promise.reject(new Error('Gagal memuat daftar tenant.')))
      .then((payload) => {
        if (!active || !Array.isArray(payload.tenants)) return;
        const tenantItems: Array<{ kabupaten?: unknown; year?: unknown }> = payload.tenants;
        const kabupatens: string[] = Array.from(new Set<string>(
          tenantItems.map((item) => String(item.kabupaten || '').trim()).filter((item): item is string => Boolean(item))
        ));
        const years: number[] = Array.from(new Set<number>(
          tenantItems.map((item) => Number(item.year)).filter((year): year is number => Number.isInteger(year))
        )).sort((a: number, b: number) => a - b);
        if (kabupatens.length) {
          setKnownKabupatens(kabupatens);
          setSelectedKabupaten((current) => kabupatens.some((kab: string) => isSameKabupaten(kab, current)) ? current : kabupatens[0]);
        }
        if (years.length) {
          setAvailableYears(years);
          setSelectedYear((current) => years.includes(current) ? current : years[0]);
        }
      })
      .catch((error) => console.warn('[SIPUPUK] Gagal memuat pilihan Kabupaten/tahun:', error));
    return () => { active = false; };
  }, []);

  // Detect matched user from typed username
  const matchedUser = React.useMemo(() => {
    const cleanU = username.trim().toLowerCase();
    if (!cleanU) return undefined;
    return allUsersList.find((u) => u.username.trim().toLowerCase() === cleanU);
  }, [allUsersList, username]);

  const matchedUserAllowedKabs = React.useMemo(() => {
    if (!matchedUser) return [];
    return getUserAllowedKabupatens(matchedUser, knownKabupatens);
  }, [matchedUser, knownKabupatens]);

  const isMatchedUserRestricted = Boolean(
    matchedUser && !isUserGlobalAdmin(matchedUser) && matchedUserAllowedKabs.length > 0
  );

  // Synchronously resolve effective Kabupaten so restricted users immediately lock to their assigned Kabupaten
  const effectiveSelectedKabupaten = React.useMemo(() => {
    if (isMatchedUserRestricted) {
      const match = matchedUserAllowedKabs.find((k) => isSameKabupaten(k, selectedKabupaten));
      return match || matchedUserAllowedKabs[0];
    }
    return selectedKabupaten;
  }, [isMatchedUserRestricted, matchedUserAllowedKabs, selectedKabupaten]);

  useEffect(() => {
    // Daftar kabupaten untuk login harus mengikuti tenant yang benar-benar
    // terdaftar di registry MariaDB. Jangan menambahkan kabupaten contoh/lokal.
    const registeredList = (availableKabupatens || [])
      .map((item) => String(item || '').trim())
      .filter(Boolean);
    setKnownKabupatens((current) => {
      const source = registeredList.length > 0 ? registeredList : current;
      const unique = source.filter((item, index, all) =>
        all.findIndex((candidate) => isSameKabupaten(candidate, item)) === index
      );
      return unique;
    });
    if (registeredList.length > 0) {
      setSelectedKabupaten((current) =>
        registeredList.find((kab) => isSameKabupaten(kab, current)) || registeredList[0]
      );
    }
  }, [availableKabupatens]);

  // Whenever username changes to a restricted user, automatically lock/select their assigned Kabupaten
  useEffect(() => {
    if (!matchedUser) return;
    if (isUserGlobalAdmin(matchedUser)) {
      return;
    }
    if (matchedUserAllowedKabs.length > 0) {
      const currentValid = matchedUserAllowedKabs.some((k) =>
        isSameKabupaten(k, selectedKabupaten)
      );
      if (isCustomKabupaten || selectedKabupaten === 'ALL' || !currentValid) {
        setIsCustomKabupaten(false);
        setSelectedKabupaten(matchedUserAllowedKabs[0]);
      }
    }
  }, [matchedUser, matchedUserAllowedKabs, selectedKabupaten, isCustomKabupaten]);

  const activeKabupatenTarget =
    isCustomKabupaten && !isMatchedUserRestricted
      ? customKabupatenInput.trim()
      : effectiveSelectedKabupaten;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!activeKabupatenTarget) {
      setErrorMsg('Wajib memilih atau mengisi nama Kabupaten terlebih dahulu.');
      return;
    }

    setIsLoading(true);
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ username, password, selectedKabupaten: activeKabupatenTarget, selectedYear }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.user) {
        throw new Error(result.error || 'Autentikasi gagal. Periksa username dan password.');
      }
      setPassword('');
      await onLoginSuccess({ ...result.user, password: '' });
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Layanan login tidak tersedia.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-slate-950 flex items-center justify-center p-3 sm:p-6 lg:p-8 relative overflow-x-hidden selection:bg-emerald-500 selection:text-white">
      {/* Background Ambient Glows */}
      <div className="absolute -top-32 -left-32 w-96 h-96 bg-emerald-600/15 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-32 -right-32 w-96 h-96 bg-teal-600/15 rounded-full blur-3xl pointer-events-none" />

      {/* Main Single-Screen Login Card */}
      <div className="w-full max-w-5xl bg-white rounded-3xl shadow-2xl border border-slate-200/90 overflow-hidden flex flex-col lg:flex-row relative z-10 my-auto">
        {/* ============================================================ */}
        {/* LEFT COLUMN: FORM LOGIN (DISEBELAH KIRI)                    */}
        {/* ============================================================ */}
        <div className="w-full lg:w-7/12 p-6 sm:p-8 lg:p-10 flex flex-col justify-between bg-white">
          <div>
            {/* Header / Brand */}
            <div className="flex items-center justify-between gap-3 mb-5">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-emerald-700 to-teal-600 text-white flex items-center justify-center shadow-md shadow-emerald-800/20">
                  <Sprout className="w-6 h-6" />
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-lg font-black tracking-tight text-slate-900 leading-none">
                      SI-PUPUK
                    </span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-300">
                      ADMIN PUD
                    </span>
                  </div>
                  <span className="text-xs text-slate-500 font-medium">
                    e-rdkk & manajemen petani bersubsidi
                  </span>
                </div>
              </div>

              <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200 hidden sm:inline-block">
                Multi-Kabupaten
              </span>
            </div>

            <div className="mb-4">
              <h2 className="text-xl font-black text-slate-900 tracking-tight">
                Masuk ke Sistem
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Pilih tahun database dan Kabupaten, lalu masukkan kredensial akun petugas Anda.
              </p>
            </div>

            {/* Automatic Real-Time Single Unified Database Status Banner */}
            <div
              className={`mb-4 px-3.5 py-2.5 rounded-2xl border text-[11px] font-bold flex items-center justify-between gap-2 transition ${
                isSyncing
                  ? 'bg-amber-50 border-amber-200 text-amber-800'
                  : 'bg-emerald-50/90 border-emerald-200 text-emerald-800'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                {isSyncing ? (
                  <RefreshCw className="w-3.5 h-3.5 text-amber-600 animate-spin shrink-0" />
                ) : (
                  <span className="w-2 h-2 rounded-full shrink-0 bg-emerald-500 animate-pulse" />
                )}
                <span className="truncate">
                  {isSyncing
                    ? 'Menghubungkan ke database SIPUPUK...'
                    : `MariaDB SIPUPUK Aktif (${totalCloudRecords.toLocaleString('id-ID')} Data Siap)`}
                </span>
              </div>
              <span className="px-2 py-0.5 rounded-md bg-white/80 border border-current/15 text-[10px] font-extrabold shrink-0">
                MariaDB
              </span>
            </div>

            {/* Error Message */}
            {errorMsg && (
              <div className="mb-4 p-3.5 rounded-2xl bg-rose-50 border border-rose-300 text-xs text-rose-800 flex items-start gap-2.5 animate-shake shadow-sm">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div className="font-medium leading-relaxed">{errorMsg}</div>
              </div>
            )}

            {/* Login Form */}
            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Step 1: Operational Year Selection */}
              <div className="p-3.5 bg-slate-50/90 rounded-2xl border border-slate-200/90 space-y-2">
                <label className="text-xs font-extrabold text-slate-800 flex items-center gap-2">
                  <span className="w-4 h-4 rounded-full bg-emerald-700 text-white text-[10px] font-bold flex items-center justify-center">1</span>
                  <span>Tahun Database:</span>
                </label>
                <div className="relative">
                  <Database className="w-4 h-4 text-emerald-600 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <select
                    value={selectedYear}
                    onChange={(e) => setSelectedYear(Number(e.target.value))}
                    className="w-full pl-9 pr-8 py-2.5 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer appearance-none shadow-xs"
                  >
                    {availableYears.map((year) => (
                      <option key={year} value={year}>Tahun {year}</option>
                    ))}
                  </select>
                  <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
                <p className="text-[10px] text-slate-500">Data operasional setiap tahun disimpan pada database terpisah.</p>
              </div>

              {/* Step 2: Kabupaten Selection (Mandatory) */}
              <div className="p-3.5 bg-slate-50/90 rounded-2xl border border-slate-200/90 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-extrabold text-slate-800 flex items-center gap-2">
                    <span className="w-4 h-4 rounded-full bg-emerald-700 text-white text-[10px] font-bold flex items-center justify-center">
                      2
                    </span>
                    <span>Wilayah Kabupaten Kerja:</span>
                  </label>
                  {!isMatchedUserRestricted ? (
                    <button
                      type="button"
                      onClick={() => setIsCustomKabupaten(!isCustomKabupaten)}
                      className="text-[11px] text-emerald-700 font-bold hover:underline cursor-pointer"
                    >
                      {isCustomKabupaten ? '← Pilih dari Daftar' : '+ Kabupaten Lain'}
                    </button>
                  ) : (
                    <span className="text-[10px] font-bold text-emerald-700 flex items-center gap-1">
                      <Lock className="w-3 h-3" />
                      <span>Terkunci Sesuai Akun</span>
                    </span>
                  )}
                </div>

                {!isCustomKabupaten || isMatchedUserRestricted ? (
                  <div className="relative">
                    <MapPin className="w-4 h-4 text-emerald-600 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <select
                      value={effectiveSelectedKabupaten}
                      onChange={(e) => setSelectedKabupaten(e.target.value)}
                      disabled={isMatchedUserRestricted && matchedUserAllowedKabs.length === 1}
                      className="w-full pl-9 pr-8 py-2.5 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer disabled:bg-emerald-50/70 disabled:text-emerald-950 disabled:border-emerald-300 appearance-none shadow-xs"
                    >
                      {isMatchedUserRestricted ? (
                        <optgroup label="Hak Akses Kabupaten Akun Ini">
                          {matchedUserAllowedKabs.map((kab) => (
                            <option key={kab} value={kab}>
                              {kab}
                            </option>
                          ))}
                        </optgroup>
                      ) : (
                        <>
                          {knownKabupatens.length > 0 && (
                            <optgroup label="Kabupaten Terdaftar">
                              {knownKabupatens.map((kab) => (
                                <option key={kab} value={kab}>
                                  {kab}
                                </option>
                              ))}
                            </optgroup>
                          )}
                        </>
                      )}
                    </select>
                    <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                ) : (
                  <div className="relative">
                    <MapPin className="w-4 h-4 text-emerald-600 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={customKabupatenInput}
                      onChange={(e) => setCustomKabupatenInput(e.target.value)}
                      placeholder="Ketik nama kabupaten (cth: Kabupaten Paser)"
                      className="w-full pl-9 pr-3 py-2.5 bg-white border border-emerald-400 rounded-xl text-xs font-bold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 shadow-xs"
                    />
                  </div>
                )}

                <div className="text-[11px] text-slate-600 flex items-center justify-between gap-1.5 pt-0.5">
                  <div className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>
                      Cakupan akses data: <strong>{activeKabupatenTarget || '-'}</strong>
                    </span>
                  </div>
                  {isMatchedUserRestricted && (
                    <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300 text-[10px] font-bold">
                      Hak Akses: {matchedUserAllowedKabs.join(', ')}
                    </span>
                  )}
                </div>
              </div>

              {/* Step 2: Username Input */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-2">
                  <span className="w-4 h-4 rounded-full bg-slate-700 text-white text-[10px] font-bold flex items-center justify-center">
                    3
                  </span>
                  <span>Username Pengguna</span>
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    autoComplete="off"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Masukkan username akun Anda"
                    className="w-full pl-10 pr-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:bg-white transition shadow-xs"
                  />
                </div>
              </div>

              {/* Step 3: Password Input */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-2">
                  <span className="w-4 h-4 rounded-full bg-slate-700 text-white text-[10px] font-bold flex items-center justify-center">
                    4
                  </span>
                  <span>Kata Sandi (Password)</span>
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan kata sandi"
                    className="w-full pl-10 pr-10 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:bg-white transition shadow-xs"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 focus:outline-none cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Forgot Password: contact Central Admin via WhatsApp */}
              <div className="flex justify-end -mt-2">
                <a
                  href={`https://wa.me/6285647123039?text=${encodeURIComponent(`Halo Admin Pusat SIPUPUK, saya lupa password akun saya. Username: ${username.trim() || '(belum diisi)'}. Mohon bantuan verifikasi dan pemulihan akses akun. Terima kasih.`) }`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs font-bold text-emerald-700 hover:text-emerald-800 underline underline-offset-2 transition"
                >
                  Lupa Password? Hubungi Admin Pusat
                </a>
              </div>

              {/* Submit Button */}
              <div className="pt-2 space-y-3">
                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full py-3 px-5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-black shadow-md shadow-emerald-700/30 flex items-center justify-center gap-2 transition hover:-translate-y-0.5 cursor-pointer"
                >
                  {isLoading ? (
                    <span>Memvalidasi Akses Wilayah...</span>
                  ) : (
                    <>
                      <span>Masuk ke Sistem SI-PUPUK</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>

                <div className="text-center pt-1">
                  <span className="text-xs text-slate-500">Belum memiliki akun petugas? </span>
                  <a
                    href="https://wa.me/+6282374444249"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-extrabold text-emerald-700 hover:text-emerald-800 underline underline-offset-2 transition"
                  >
                    Hubungi developer untuk mendapatkan akses
                  </a>
                </div>
              </div>
            </form>
          </div>

          {/* Left Footer: Security Note */}
          <div className="pt-4 mt-6 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-slate-500">
            <span className="flex items-center gap-1.5 text-emerald-800 font-bold">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              Isolasi Data Terenkripsi per Kabupaten
            </span>
            <span className="text-slate-400">Modul Bantu PUD & PPTS</span>
          </div>
        </div>

        {/* ============================================================ */}
        {/* RIGHT COLUMN: DESKRIPSI TENTANG SISTEM (SEBELAH KANAN)      */}
        {/* ============================================================ */}
        <div className="w-full lg:w-5/12 bg-gradient-to-br from-emerald-950 via-emerald-900 to-teal-950 text-white p-6 sm:p-8 lg:p-10 flex flex-col justify-between relative overflow-hidden">
          {/* Subtle Ambient Shapes */}
          <div className="absolute top-0 right-0 w-64 h-64 bg-emerald-500/10 rounded-full blur-2xl pointer-events-none" />
          <div className="absolute bottom-0 left-0 w-64 h-64 bg-teal-500/10 rounded-full blur-2xl pointer-events-none" />

          <div className="relative z-10 space-y-5">
            <div>
              <span className="px-3 py-1 rounded-full text-[10px] font-extrabold bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 uppercase tracking-widest inline-block mb-3">
                Informasi Sistem & Fitur Utama
              </span>
              <h3 className="text-xl sm:text-2xl font-black text-white tracking-tight leading-snug">
                Sistem Informasi Penyaluran Pupuk Bersubsidi & e-RDKK
              </h3>
              <p className="text-xs sm:text-sm text-emerald-100/85 mt-2 leading-relaxed">
                Platform terpadu untuk monitoring pupuk bersubsidi, rekonsiliasi kuota e-RDKK, By Name By NIK, serta penyimpanan utama <strong>MariaDB di CasaOS (Terkompresi GZIP) &amp; Local Storage</strong>.
              </p>
            </div>

            {/* Feature Cards / Description */}
            <div className="space-y-3 pt-1">
              <div className="p-3.5 rounded-2xl bg-white/10 backdrop-blur-xs border border-white/15 flex items-start gap-3 shadow-sm">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/20 text-emerald-300 flex items-center justify-center shrink-0 mt-0.5">
                  <Building2 className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-white tracking-wide">MASTER ERDKK 2026</h4>
                  <p className="text-[11px] text-emerald-100/80 leading-relaxed mt-0.5">
                    Database terhubung langsung ke MariaDB pada server SIPUPUK.
                  </p>
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-white/10 backdrop-blur-xs border border-white/15 flex items-start gap-3 shadow-sm">
                <div className="w-8 h-8 rounded-xl bg-teal-500/20 text-teal-300 flex items-center justify-center shrink-0 mt-0.5">
                  <Database className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-white tracking-wide">MariaDB CasaOS &amp; Penyimpanan Terpusat</h4>
                  <p className="text-[11px] text-emerald-100/80 leading-relaxed mt-0.5">
                    Data aplikasi disimpan terpusat di MariaDB. Super Admin mengelola sinkronisasi snapshot dari server.
                  </p>
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-white/10 backdrop-blur-xs border border-white/15 flex items-start gap-3 shadow-sm">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/20 text-emerald-300 flex items-center justify-center shrink-0 mt-0.5">
                  <FileSpreadsheet className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-white tracking-wide">Validasi NIK & Duplikasi</h4>
                  <p className="text-[11px] text-emerald-100/80 leading-relaxed mt-0.5">
                    Deteksi otomatis duplikasi NIK, alokasi ganda antar poktan/kios, serta rekapitulasi alokasi MT1 - MT3.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Right Footer Status */}
          <div className="relative z-10 pt-4 mt-6 border-t border-white/15 flex items-center justify-between text-[11px] text-emerald-200/90 font-medium">
            <span className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse shadow-sm" />
              MariaDB CasaOS
            </span>
            <span>&copy; {new Date().getFullYear()} Admin PUD</span>
          </div>
        </div>
      </div>
    </div>
  );
};

