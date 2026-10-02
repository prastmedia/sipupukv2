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
  HardDrive,
  KeyRound,
} from 'lucide-react';
import {
  authenticateUser,
  getStoredUsers,
  isUserGlobalAdmin,
  getUserAllowedKabupatens,
  getSessionExpiredNotice,
  setSessionExpiredNotice,
} from '../utils/auth';
import { UserAccount } from '../types/fertilizer';
import { getAllKnownKabupatenList, isSameKabupaten } from '../utils/wilayahUtils';

interface LoginPageProps {
  onLoginSuccess: (user: UserAccount) => void;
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
}) => {
  const [knownKabupatens, setKnownKabupatens] = useState<string[]>(() =>
    availableKabupatens && availableKabupatens.length > 0
      ? availableKabupatens
      : getAllKnownKabupatenList()
  );
  const [selectedKabupaten, setSelectedKabupaten] = useState<string>('ALL');
  const [isCustomKabupaten, setIsCustomKabupaten] = useState(false);
  const [customKabupatenInput, setCustomKabupatenInput] = useState('');

  const [username, setUsername] = useState('pihc_klt');
  const [password, setPassword] = useState('klt3310');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [sessionExpiredMsg, setSessionExpiredMsg] = useState<string | null>(() =>
    getSessionExpiredNotice()
  );
  const [isLoading, setIsLoading] = useState(false);

  const allUsersList = React.useMemo(
    () => (users && users.length > 0 ? users : getStoredUsers()),
    [users]
  );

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
    const baseList =
      availableKabupatens && availableKabupatens.length > 0
        ? availableKabupatens
        : getAllKnownKabupatenList();

    const combined = [...baseList];
    allUsersList.forEach((u) => {
      const kabs = getUserAllowedKabupatens(u, baseList);
      kabs.forEach((k) => {
        if (k && k !== 'ALL' && !combined.some((c) => isSameKabupaten(c, k))) {
          combined.push(k);
        }
      });
    });

    setKnownKabupatens(combined);
  }, [availableKabupatens, allUsersList]);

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

  const handleQuickFillAccount = (u: UserAccount) => {
    setErrorMsg('');
    setUsername(u.username);
    setPassword(u.password);
    setIsCustomKabupaten(false);
    if (isUserGlobalAdmin(u)) {
      setSelectedKabupaten('ALL');
    } else {
      const kabs = getUserAllowedKabupatens(u, knownKabupatens);
      if (kabs.length > 0) {
        setSelectedKabupaten(kabs[0]);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;
    setErrorMsg('');
    setSessionExpiredMsg(null);
    setSessionExpiredNotice(null);

    if (!activeKabupatenTarget) {
      setErrorMsg('Wajib memilih atau mengisi nama Kabupaten terlebih dahulu.');
      return;
    }

    setIsLoading(true);
    await new Promise((r) => setTimeout(r, 250));
    const res = authenticateUser(username, password, activeKabupatenTarget);
    setIsLoading(false);

    if (res.success && res.user) {
      onLoginSuccess(res.user);
    } else {
      setErrorMsg(
        res.error || 'Autentikasi gagal. Periksa kembali kabupaten, username, dan password Anda.'
      );
    }
  };

  return (
    <div className="min-h-screen w-full bg-slate-950 flex items-center justify-center p-4 sm:p-6 lg:p-8 relative overflow-x-hidden selection:bg-emerald-500 selection:text-white">
      {/* Background Ambient Glows */}
      <div className="absolute -top-32 -left-32 w-96 h-96 bg-emerald-600/15 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-32 -right-32 w-96 h-96 bg-teal-600/15 rounded-full blur-3xl pointer-events-none" />

      {/* Main Single-Screen Login Card */}
      <div className="w-full max-w-5xl bg-white rounded-3xl shadow-2xl border border-slate-200/90 overflow-hidden flex flex-col lg:flex-row relative z-10 my-auto">
        {/* LEFT COLUMN: FORM LOGIN */}
        <div className="w-full lg:w-7/12 p-6 sm:p-8 lg:p-10 flex flex-col justify-between bg-white">
          <div>
            {/* Header / Brand */}
            <div className="flex items-center justify-between gap-3 mb-5">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-emerald-700 to-teal-600 text-white flex items-center justify-center shadow-md shadow-emerald-800/20">
                  <Sprout className="w-6 h-6" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-lg font-black tracking-tight text-slate-900 leading-none">
                      SI-PUPUK
                    </span>
                    <span className="text-[11px] font-bold text-emerald-700">
                      · Admin PUD
                    </span>
                  </div>
                  <span className="text-xs text-slate-500 font-medium">
                    Sistem Manajemen e-RDKK &amp; Pupuk Bersubsidi
                  </span>
                </div>
              </div>

              <div className="hidden sm:flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                <HardDrive className="w-3.5 h-3.5" />
                <span>Local Storage DB</span>
              </div>
            </div>

            <div className="mb-4">
              <h2 className="text-xl font-black text-slate-900 tracking-tight">
                Masuk ke Sistem
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Pilih wilayah kerja kabupaten dan masukkan kredensial akun petugas Anda.
              </p>
            </div>

            {/* Quick Account Switcher */}
            <div className="mb-4 p-3 rounded-2xl bg-slate-50 border border-slate-200/90">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-bold text-slate-600 flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-emerald-600" />
                  Pilih Cepat Akun Petugas Aktif:
                </span>
                <span className="text-[11px] text-emerald-700 font-semibold">
                  Semua Akun Aktif
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {allUsersList.slice(0, 5).map((u) => {
                  const isSelected = u.username.toLowerCase() === username.trim().toLowerCase();
                  return (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => handleQuickFillAccount(u)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer border ${
                        isSelected
                          ? 'bg-emerald-700 text-white border-emerald-700 shadow-xs'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-300 hover:bg-emerald-50/50'
                      }`}
                    >
                      <span>@{u.username}</span>
                      <span
                        className={`text-[10px] ${
                          isSelected ? 'text-emerald-100' : 'text-slate-400'
                        }`}
                      >
                        ({u.role === 'super_admin' ? 'Admin' : u.role})
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Session Expired Notice Banner */}
            {sessionExpiredMsg && !errorMsg && (
              <div className="mb-4 p-3.5 rounded-2xl bg-amber-50 border border-amber-300 text-xs text-amber-900 flex items-start gap-2.5 shadow-xs">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div className="font-semibold leading-relaxed">{sessionExpiredMsg}</div>
              </div>
            )}

            {/* Error Message */}
            {errorMsg && (
              <div className="mb-4 p-3.5 rounded-2xl bg-rose-50 border border-rose-300 text-xs text-rose-800 flex items-start gap-2.5 shadow-xs">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div className="font-medium leading-relaxed">{errorMsg}</div>
              </div>
            )}

            {/* Login Form */}
            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Step 1: Kabupaten Selection */}
              <div className="p-3.5 bg-slate-50/90 rounded-2xl border border-slate-200/90 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-extrabold text-slate-800 flex items-center gap-2">
                    <span className="w-4 h-4 rounded-full bg-emerald-700 text-white text-[10px] font-bold flex items-center justify-center">
                      1
                    </span>
                    <span>Wilayah Kabupaten Kerja</span>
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
                    <span className="text-[11px] font-semibold text-emerald-700 flex items-center gap-1">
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
                          <optgroup label="Akses Administrator Global">
                            <option value="ALL">
                              Semua Kabupaten (Akses Administrator Global)
                            </option>
                          </optgroup>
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
                      Cakupan akses data: <strong>{activeKabupatenTarget === 'ALL' ? 'Semua Kabupaten (Global)' : activeKabupatenTarget || '-'}</strong>
                    </span>
                  </div>
                  {isMatchedUserRestricted && (
                    <span className="text-[11px] font-semibold text-amber-800">
                      Wilayah: {matchedUserAllowedKabs.join(', ')}
                    </span>
                  )}
                </div>
              </div>

              {/* Step 2: Username Input */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-2">
                  <span className="w-4 h-4 rounded-full bg-slate-700 text-white text-[10px] font-bold flex items-center justify-center">
                    2
                  </span>
                  <span>Username Pengguna</span>
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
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
                    3
                  </span>
                  <span>Kata Sandi (Password)</span>
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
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

              {/* Submit Button */}
              <div className="pt-2 space-y-2">
                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full py-3 px-5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-black shadow-md shadow-emerald-700/30 flex items-center justify-center gap-2 transition hover:-translate-y-0.5 cursor-pointer"
                >
                  {isLoading ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Memvalidasi Akses &amp; Memuat Sesi...</span>
                    </>
                  ) : (
                    <>
                      <span>Masuk ke Sistem SI-PUPUK</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>

          {/* Left Footer: Security Note */}
          <div className="pt-4 mt-6 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-slate-500">
            <span className="flex items-center gap-1.5 text-emerald-800 font-bold">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              Isolasi Data Wilayah per Kabupaten
            </span>
            <span className="text-slate-400">Modul Bantu PUD &amp; PPTS</span>
          </div>
        </div>

        {/* RIGHT COLUMN: DESKRIPSI TENTANG SISTEM */}
        <div className="w-full lg:w-5/12 bg-gradient-to-br from-emerald-950 via-emerald-900 to-teal-950 text-white p-6 sm:p-8 lg:p-10 flex flex-col justify-between relative overflow-hidden">
          <div className="absolute top-0 right-0 w-64 h-64 bg-emerald-500/10 rounded-full blur-2xl pointer-events-none" />
          <div className="absolute bottom-0 left-0 w-64 h-64 bg-teal-500/10 rounded-full blur-2xl pointer-events-none" />

          <div className="relative z-10 space-y-5">
            <div>
              <span className="text-[11px] font-bold text-emerald-300 tracking-wide block mb-2">
                Informasi Sistem &amp; Fitur Utama
              </span>
              <h3 className="text-xl sm:text-2xl font-black text-white tracking-tight leading-snug">
                Sistem Informasi Penyaluran Pupuk Bersubsidi &amp; e-RDKK
              </h3>
              <p className="text-xs sm:text-sm text-emerald-100/85 mt-2 leading-relaxed">
                Platform terpadu untuk monitoring pupuk bersubsidi, rekonsiliasi kuota e-RDKK, By Name By NIK, serta pencatatan transaksi penyaluran berbasis Local Storage &amp; Single JSON Database.
              </p>
            </div>

            <div className="space-y-3 pt-1">
              <div className="p-3.5 rounded-2xl bg-white/10 backdrop-blur-xs border border-white/15 flex items-start gap-3 shadow-xs">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/20 text-emerald-300 flex items-center justify-center shrink-0 mt-0.5">
                  <Building2 className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-white tracking-wide">Master e-RDKK Terpadu</h4>
                  <p className="text-[11px] text-emerald-100/80 leading-relaxed mt-0.5">
                    Database master 34 kolom baku Kementan dengan dukungan impor/ekspor Excel dan pemilahan otomatis per kecamatan.
                  </p>
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-white/10 backdrop-blur-xs border border-white/15 flex items-start gap-3 shadow-xs">
                <div className="w-8 h-8 rounded-xl bg-teal-500/20 text-teal-300 flex items-center justify-center shrink-0 mt-0.5">
                  <Database className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-white tracking-wide">Local Storage &amp; 1 File JSON</h4>
                  <p className="text-[11px] text-emerald-100/80 leading-relaxed mt-0.5">
                    Penyimpanan mandiri berkapasitas tinggi di IndexedDB &amp; LocalStorage yang dapat dicadangkan menjadi 1 file JSON utuh.
                  </p>
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-white/10 backdrop-blur-xs border border-white/15 flex items-start gap-3 shadow-xs">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/20 text-emerald-300 flex items-center justify-center shrink-0 mt-0.5">
                  <FileSpreadsheet className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-white tracking-wide">Audit Integritas NIK &amp; Transaksi</h4>
                  <p className="text-[11px] text-emerald-100/80 leading-relaxed mt-0.5">
                    Deteksi otomatis duplikasi NIK, alokasi ganda antar poktan/kios, serta monitoring tebusan Kartu Tani &amp; i-Pubers.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="relative z-10 pt-4 mt-6 border-t border-white/15 flex items-center justify-between text-[11px] text-emerald-200/90 font-medium">
            <span className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-400" />
              Local Storage &amp; IndexedDB Aktif
            </span>
            <span>&copy; {new Date().getFullYear()} Admin PUD</span>
          </div>
        </div>
      </div>
    </div>
  );
};
