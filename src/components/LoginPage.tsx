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
  MapPin,
  ArrowRight,
  ChevronDown,
  Database,
  RefreshCw,
} from 'lucide-react';
import {
  isUserGlobalAdmin,
  getUserAllowedKabupatens,
  getStoredUsers,
} from '../utils/auth';
import { UserAccount } from '../types/fertilizer';
import { isSameKabupaten } from '../utils/wilayahUtils';

interface LoginPageProps {
  onLoginSuccess: (user: UserAccount) => void | Promise<void>;
  availableKabupatens?: string[];
  users?: UserAccount[];
  isSyncing?: boolean;
  isMariaDbConnected?: boolean;
  totalMariaDbRecords?: number;
}

const APP_BUILD_VERSION = import.meta.env.VITE_APP_VERSION || 'development';

export const LoginPage: React.FC<LoginPageProps> = ({
  onLoginSuccess,
  availableKabupatens,
  users,
  isSyncing = false,
  isMariaDbConnected = false,
  totalMariaDbRecords = 0,
}) => {
  const [knownKabupatens, setKnownKabupatens] = useState<string[]>(() =>
    availableKabupatens && availableKabupatens.length > 0
      ? availableKabupatens
      : []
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
    [users, totalMariaDbRecords]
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
    <main
      className="sipupuk-login-screen min-h-[100svh] w-full flex items-end justify-between gap-6 px-4 py-6 sm:px-8 lg:px-12 xl:px-14"
      style={{ backgroundImage: "linear-gradient(90deg, rgba(2, 24, 21, .34) 0%, rgba(2, 24, 21, .12) 34%, rgba(2, 24, 21, 0) 62%), url('/sipupuk-login-bg.webp')", backgroundSize: 'cover', backgroundPosition: 'center center', backgroundRepeat: 'no-repeat' }}
    >
      <section className="sipupuk-login-card w-full max-w-[420px] rounded-3xl border border-white/25 bg-slate-950/30 p-5 shadow-2xl shadow-black/30 backdrop-blur-md sm:p-6">
        <header className="mb-5 flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-white/30 bg-emerald-500/25 text-emerald-100 shadow-lg">
            <Sprout className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl font-black tracking-tight text-white">sipupuk</h1>
            <p className="text-[11px] font-medium text-emerald-100/85">Masuk ke akun Anda</p>
          </div>
          <span className="ml-auto rounded-full border border-emerald-200/30 bg-emerald-300/15 px-2.5 py-1 text-[10px] font-bold text-emerald-50">SIPUPUK</span>
        </header>

        <div className={`mb-3 flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-[10px] font-semibold ${
          isSyncing ? 'border-amber-200/40 bg-amber-300/15 text-amber-50' : 'border-emerald-200/40 bg-emerald-300/15 text-emerald-50'
        }`}>
          <span className="flex min-w-0 items-center gap-2">
            {isSyncing ? <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin" /> : <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-300" />}
            <span className="truncate">{isSyncing ? 'Menghubungkan database...' : `Database aktif · ${totalMariaDbRecords.toLocaleString('id-ID')} data`}</span>
          </span>
          <span className="shrink-0 rounded-md bg-white/10 px-2 py-0.5">MariaDB</span>
        </div>

        {errorMsg && (
          <div className="mb-3 flex items-start gap-2 rounded-xl border border-rose-300/50 bg-rose-950/55 p-3 text-xs text-rose-50">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <label className="block text-[11px] font-bold text-white/90">
              Tahun Database
              <span className="relative mt-1 block">
                <Database className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-700" />
                <select
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(Number(e.target.value))}
                  className="w-full appearance-none rounded-xl border border-white/45 bg-white/95 py-2.5 pl-9 pr-7 text-xs font-bold text-slate-900 outline-none focus:ring-2 focus:ring-emerald-400"
                >
                  {availableYears.map((year) => <option key={year} value={year}>Tahun {year}</option>)}
                </select>
                <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              </span>
            </label>

            <label className="block text-[11px] font-bold text-white/90">
              Kabupaten
              {!isMatchedUserRestricted && (
                <button type="button" onClick={() => setIsCustomKabupaten(!isCustomKabupaten)} className="ml-1 text-[10px] font-bold text-emerald-200 underline underline-offset-2">
                  {isCustomKabupaten ? 'Daftar' : 'Lain'}
                </button>
              )}
              {!isCustomKabupaten || isMatchedUserRestricted ? (
                <span className="relative mt-1 block">
                  <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-700" />
                  <select
                    value={effectiveSelectedKabupaten}
                    onChange={(e) => setSelectedKabupaten(e.target.value)}
                    disabled={isMatchedUserRestricted && matchedUserAllowedKabs.length === 1}
                    className="w-full appearance-none rounded-xl border border-white/45 bg-white/95 py-2.5 pl-9 pr-7 text-xs font-bold text-slate-900 outline-none focus:ring-2 focus:ring-emerald-400 disabled:bg-emerald-50"
                  >
                    {isMatchedUserRestricted ? (
                      <optgroup label="Kabupaten sesuai hak akses">
                        {matchedUserAllowedKabs.map((kab) => <option key={kab} value={kab}>{kab}</option>)}
                      </optgroup>
                    ) : (
                      knownKabupatens.map((kab) => <option key={kab} value={kab}>{kab}</option>)
                    )}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                </span>
              ) : (
                <input
                  type="text"
                  required
                  value={customKabupatenInput}
                  onChange={(e) => setCustomKabupatenInput(e.target.value)}
                  placeholder="Nama kabupaten"
                  className="mt-1 w-full rounded-xl border border-white/45 bg-white/95 px-3 py-2.5 text-xs font-semibold text-slate-900 outline-none focus:ring-2 focus:ring-emerald-400"
                />
              )}
            </label>
          </div>

          <label className="block text-[11px] font-bold text-white/90">
            Username
            <span className="relative mt-1 block">
              <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                required
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Masukkan username"
                className="w-full rounded-xl border border-white/45 bg-white/95 py-2.5 pl-9 pr-3 text-xs font-semibold text-slate-900 outline-none placeholder:text-slate-400 focus:ring-2 focus:ring-emerald-400"
              />
            </span>
          </label>

          <label className="block text-[11px] font-bold text-white/90">
            Password
            <span className="relative mt-1 block">
              <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Masukkan password"
                className="w-full rounded-xl border border-white/45 bg-white/95 py-2.5 pl-9 pr-10 text-xs font-semibold text-slate-900 outline-none placeholder:text-slate-400 focus:ring-2 focus:ring-emerald-400"
              />
              <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-emerald-700">
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </span>
          </label>

          <div className="flex justify-end">
            <a
              href={`https://wa.me/6285647123039?text=${encodeURIComponent(`Halo Admin Pusat SIPUPUK, saya lupa password akun saya. Username: ${username.trim() || '(belum diisi)'}. Mohon bantuan verifikasi dan pemulihan akses akun. Terima kasih.`)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[10px] font-semibold text-emerald-100 underline underline-offset-2 hover:text-white"
            >
              Lupa password?
            </a>
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-xs font-black text-white shadow-lg shadow-emerald-950/30 transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isLoading ? 'Memvalidasi akses...' : <>Masuk <ArrowRight className="h-4 w-4" /></>}
          </button>
        </form>

        <div className="mt-4 border-t border-white/15 pt-3 text-center">
          <p className="text-[10px] font-semibold tracking-wide text-white/80">Versi aplikasi <span className="font-black text-white">{APP_BUILD_VERSION}</span></p>
          <p className="mt-0.5 text-[9px] text-white/60">Versi build dari branch main</p>
        </div>
      </section>

      <aside className="sipupuk-login-description w-full max-w-xl text-left text-black sm:text-right">
        <p className="text-xs font-black uppercase tracking-[0.24em] text-black [text-shadow:0_0_2px_#fff,0_0_4px_#fff,1px_1px_0_#fff,-1px_-1px_0_#fff,1px_-1px_0_#fff,-1px_1px_0_#fff]">Sistem Informasi Pupuk Subsidi</p>
        <h2 className="mt-2 text-2xl font-black leading-tight text-black [text-shadow:0_0_2px_#fff,0_0_4px_#fff,1px_1px_0_#fff,-1px_-1px_0_#fff,1px_-1px_0_#fff,-1px_1px_0_#fff] sm:text-3xl lg:text-4xl">Pengelolaan Alokasi dan Monitoring Pupuk Bersubsidi</h2>
        <p className="mt-3 max-w-xl text-sm font-bold leading-relaxed text-black [text-shadow:0_0_2px_#fff,0_0_4px_#fff,1px_1px_0_#fff,-1px_-1px_0_#fff,1px_-1px_0_#fff,-1px_1px_0_#fff] sm:ml-auto">
          SIPUPUK membantu pengelolaan data e-RDKK, alokasi pupuk, wilayah kerja kios pengecer, serta pemantauan penyaluran dan transaksi pupuk bersubsidi secara terintegrasi.
        </p>
        <p className="mt-4 text-[11px] font-black text-black [text-shadow:0_0_2px_#fff,0_0_4px_#fff,1px_1px_0_#fff,-1px_-1px_0_#fff,1px_-1px_0_#fff,-1px_1px_0_#fff]">sipupuk · by Prastmedia@admin_PUD Klaten</p>
      </aside>
    </main>
  );
};

