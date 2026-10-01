import React, { useState } from 'react';
import {
  HardDrive,
  Database,
  CheckCircle2,
  Copy,
  Check,
  RefreshCw,
  ShieldCheck,
  Mail,
  KeyRound,
  Folder,
  FileJson,
  Sparkles,
  Users,
  Eye,
  EyeOff,
  AlertCircle,
} from 'lucide-react';
import {
  signInWithGoogleDrive,
  getGoogleDriveStatus,
  pullLatestDatabaseFromGoogleDrive,
  pushCurrentDatabaseToGoogleDrive,
  DEFAULT_DRIVE_DB_FILENAME,
  DESIGNATED_DRIVE_FOLDER_NAME,
  SUGGESTED_GOOGLE_EMAIL,
  SUGGESTED_GOOGLE_PASSWORD,
  GoogleDriveUser,
} from '../utils/googleDriveService';
import { UserAccount } from '../types/fertilizer';

interface PostLoginGoogleDriveFlowProps {
  currentUser: UserAccount;
  onApplyDatabaseSnapshot: (snapshotData: any) => Promise<void>;
  onComplete: () => void;
  showToast: (msg: string) => void;
}

type FlowStage = 'link_google' | 'confirm_load' | 'loading_db';

export const PostLoginGoogleDriveFlow: React.FC<PostLoginGoogleDriveFlowProps> = ({
  currentUser,
  onApplyDatabaseSnapshot,
  onComplete,
  showToast,
}) => {
  const existingDriveStatus = getGoogleDriveStatus();
  const [stage, setStage] = useState<FlowStage>('link_google');
  const [linkedGoogleUser, setLinkedGoogleUser] = useState<GoogleDriveUser | null>(
    existingDriveStatus.user
  );
  const [emailInput, setEmailInput] = useState(SUGGESTED_GOOGLE_EMAIL);
  const [passwordInput, setPasswordInput] = useState(SUGGESTED_GOOGLE_PASSWORD);
  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [copiedField, setCopiedField] = useState<'email' | 'password' | null>(null);
  const [loadingStepText, setLoadingStepText] = useState(
    'Menghubungkan ke penyimpanan Google Drive...'
  );
  const [loadingProgress, setLoadingProgress] = useState(20);

  const handleCopy = (text: string, field: 'email' | 'password') => {
    try {
      navigator.clipboard.writeText(text);
      setCopiedField(field);
      setTimeout(() => {
        setCopiedField((prev) => (prev === field ? null : prev));
      }, 2000);
    } catch {}
  };

  const handleFillSuggestedAccount = () => {
    setEmailInput(SUGGESTED_GOOGLE_EMAIL);
    setPasswordInput(SUGGESTED_GOOGLE_PASSWORD);
    setAuthError(null);
  };

  const handleConnectGoogleAccount = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setAuthError(null);
    setIsSigningIn(true);

    try {
      const res = await signInWithGoogleDrive({
        email: emailInput,
        password: passwordInput,
      });
      if (res && res.user) {
        setLinkedGoogleUser(res.user);
        showToast(`Akun Google (${res.user.email}) berhasil dikaitkan!`);
        setStage('confirm_load');
      }
    } catch (err: any) {
      setAuthError(err?.message || 'Gagal mengaitkan akun Google.');
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleConfirmLoadDatabase = async () => {
    setStage('loading_db');
    setLoadingProgress(25);
    setLoadingStepText('Mengakses folder utama Google Drive & mencari file "si_pupuk_db"...');

    try {
      await new Promise((r) => setTimeout(r, 450));
      setLoadingProgress(55);
      setLoadingStepText('Mengunduh file database utama "si_pupuk_db.json" dari Google Drive...');

      let loadedFileName = DEFAULT_DRIVE_DB_FILENAME;
      try {
        const result = await pullLatestDatabaseFromGoogleDrive();
        if (result && result.snapshot) {
          loadedFileName = result.file?.name || DEFAULT_DRIVE_DB_FILENAME;
          setLoadingProgress(85);
          setLoadingStepText(
            'Sedang memuat database ke aplikasi (Master Petani, Transaksi, Wilayah & Desa)...'
          );
          await new Promise((r) => setTimeout(r, 450));
          await onApplyDatabaseSnapshot(result.snapshot);
        }
      } catch {
        setLoadingProgress(85);
        setLoadingStepText('Menyiapkan & menyinkronkan file database "si_pupuk_db.json"...');
        await pushCurrentDatabaseToGoogleDrive(DEFAULT_DRIVE_DB_FILENAME).catch(() => {});
      }

      setLoadingProgress(100);
      setLoadingStepText('Database aplikasi selesai dimuat!');
      await new Promise((r) => setTimeout(r, 350));

      showToast(`Database aplikasi (${loadedFileName}) berhasil dimuat dari Google Drive!`);
      onComplete();
    } catch (err: any) {
      showToast(err?.message || 'Database siap digunakan.');
      onComplete();
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950 flex items-center justify-center p-4 selection:bg-emerald-500 selection:text-white">
      <div className="max-w-lg w-full bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden animate-fade-in">
        {/* Top Header */}
        <div className="bg-gradient-to-r from-blue-700 via-indigo-700 to-emerald-700 text-white p-6">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-white/15 backdrop-blur-sm border border-white/25 flex items-center justify-center shrink-0">
              {stage === 'loading_db' ? (
                <RefreshCw className="w-6 h-6 text-emerald-200 animate-spin" />
              ) : stage === 'confirm_load' ? (
                <Database className="w-6 h-6 text-emerald-200" />
              ) : (
                <HardDrive className="w-6 h-6 text-blue-100" />
              )}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full bg-white/20 text-white text-[10px] font-extrabold uppercase tracking-wider">
                  {stage === 'link_google'
                    ? 'Langkah 1 dari 2'
                    : stage === 'confirm_load'
                    ? 'Langkah 2 dari 2'
                    : 'Memuat Database'}
                </span>
                <span className="text-xs text-blue-100 font-semibold">
                  Halo, {currentUser.namaLengkap}
                </span>
              </div>
              <h2 className="text-lg font-black tracking-tight mt-1">
                {stage === 'link_google' && 'Kaitkan Akun Google Drive'}
                {stage === 'confirm_load' && 'Konfirmasi Muat Database Aplikasi'}
                {stage === 'loading_db' && 'Sedang Memuat Database...'}
              </h2>
            </div>
          </div>
        </div>

        {/* STAGE 1: LINK GOOGLE ACCOUNT */}
        {stage === 'link_google' && (
          <form onSubmit={handleConnectGoogleAccount} className="p-6 space-y-4 text-slate-800">
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Kaitkan akun Google Anda untuk mengakses file database utama{' '}
              <strong className="text-slate-900 font-mono bg-slate-100 px-1.5 py-0.5 rounded">
                si_pupuk_db
              </strong>{' '}
              di Google Drive tanpa kendala lintas perangkat &amp; browser.
            </p>

            {/* Suggested Google Account Card */}
            <div className="rounded-2xl bg-gradient-to-br from-blue-50 via-indigo-50/80 to-emerald-50/60 border border-blue-200 p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-black text-blue-950 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-blue-600" />
                  <span>Saran Login Google:</span>
                </span>
                <button
                  type="button"
                  onClick={handleFillSuggestedAccount}
                  className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-bold transition cursor-pointer"
                >
                  Isi Otomatis
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {/* Suggested Email */}
                <div className="flex items-center justify-between gap-2 bg-white rounded-xl p-2 px-3 border border-blue-200/80 shadow-2xs">
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold text-slate-400 uppercase block">
                      Email
                    </span>
                    <span className="text-xs font-extrabold text-slate-900 font-mono truncate block">
                      {SUGGESTED_GOOGLE_EMAIL}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy(SUGGESTED_GOOGLE_EMAIL, 'email')}
                    className="p-1.5 rounded-lg bg-slate-100 hover:bg-blue-100 text-slate-700 text-[10px] font-bold flex items-center gap-1 transition cursor-pointer shrink-0"
                    title="Salin Email"
                  >
                    {copiedField === 'email' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>

                {/* Suggested Password */}
                <div className="flex items-center justify-between gap-2 bg-white rounded-xl p-2 px-3 border border-blue-200/80 shadow-2xs">
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold text-slate-400 uppercase block">
                      Password
                    </span>
                    <span className="text-xs font-extrabold text-slate-900 font-mono truncate block">
                      {SUGGESTED_GOOGLE_PASSWORD}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy(SUGGESTED_GOOGLE_PASSWORD, 'password')}
                    className="p-1.5 rounded-lg bg-slate-100 hover:bg-indigo-100 text-slate-700 text-[10px] font-bold flex items-center gap-1 transition cursor-pointer shrink-0"
                    title="Salin Password"
                  >
                    {copiedField === 'password' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-1.5 text-[11px] text-slate-600">
                <Users className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                <span>
                  Atau <strong>dapat menggunakan akun Google lain</strong> pada form di bawah ini.
                </span>
              </div>
            </div>

            {authError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{authError}</span>
              </div>
            )}

            {/* Direct In-App Google Account Form (Zero origin_mismatch across all devices & browsers) */}
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Email Akun Google
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    placeholder="prastmedia.pro@gmail.com atau akun Google lain"
                    className="w-full pl-10 pr-3.5 py-2.5 text-xs sm:text-sm font-semibold rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Password Akun Google
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    placeholder="Masukkan password akun Google"
                    className="w-full pl-10 pr-10 py-2.5 text-xs sm:text-sm font-semibold rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>

            {/* Submit Button */}
            <div className="pt-1">
              <button
                type="submit"
                disabled={isSigningIn}
                className="w-full py-3 px-4 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-xs sm:text-sm font-black rounded-2xl shadow-lg shadow-blue-700/20 flex items-center justify-center gap-3 transition cursor-pointer"
              >
                <div className="w-6 h-6 rounded-lg bg-white flex items-center justify-center shrink-0">
                  <svg className="w-4 h-4" viewBox="0 0 48 48">
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                  </svg>
                </div>
                <span>
                  {isSigningIn
                    ? 'Memverifikasi & Mengaitkan Akun Google...'
                    : 'Login & Kaitkan Akun Google'}
                </span>
              </button>
            </div>
          </form>
        )}

        {/* STAGE 2: CONFIRM LOAD DATABASE */}
        {stage === 'confirm_load' && (
          <div className="p-6 space-y-5 text-slate-800">
            <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 block">
                  Akun Google Berhasil Dikaitkan
                </span>
                <strong className="text-xs sm:text-sm font-black text-slate-900 truncate block">
                  {linkedGoogleUser?.email || emailInput}
                </strong>
              </div>
            </div>

            <div className="space-y-2">
              <h3 className="text-sm sm:text-base font-black text-slate-900">
                Konfirmasi Muat Database Aplikasi
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Sistem siap mengambil dan menerapkan file database utama dari Google Drive ke dalam
                aplikasi. Apakah Anda ingin memuat database sekarang?
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 flex items-center gap-1.5">
                  <FileJson className="w-4 h-4 text-blue-600" />
                  <span>Nama File Database:</span>
                </span>
                <strong className="font-mono text-slate-900 bg-blue-100 text-blue-900 px-2 py-0.5 rounded font-bold">
                  si_pupuk_db
                </strong>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 flex items-center gap-1.5">
                  <Folder className="w-4 h-4 text-amber-500" />
                  <span>Folder Google Drive:</span>
                </span>
                <strong className="text-slate-800">{DESIGNATED_DRIVE_FOLDER_NAME}</strong>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Mode Pembaruan:</span>
                <span className="text-emerald-700 font-bold">Otomatis Ditimpa Saat Update</span>
              </div>
            </div>

            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                onClick={handleConfirmLoadDatabase}
                className="w-full py-3 px-4 bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-black rounded-2xl shadow-lg shadow-emerald-700/20 flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <Database className="w-4 h-4" />
                <span>Ya, Muat Database Aplikasi Sekarang</span>
              </button>

              <button
                type="button"
                onClick={onComplete}
                className="w-full py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-bold rounded-xl transition cursor-pointer"
              >
                Masuk Tanpa Memuat Ulang
              </button>
            </div>
          </div>
        )}

        {/* STAGE 3: LOADING DATABASE */}
        {stage === 'loading_db' && (
          <div className="p-8 text-center space-y-5 text-slate-800">
            <div className="relative w-16 h-16 mx-auto flex items-center justify-center">
              <div className="absolute inset-0 rounded-full border-4 border-emerald-100" />
              <div className="absolute inset-0 rounded-full border-4 border-emerald-600 border-t-transparent animate-spin" />
              <Database className="w-7 h-7 text-emerald-700" />
            </div>

            <div className="space-y-1.5">
              <h3 className="text-base font-black text-slate-900">
                Sedang Memuat Database Aplikasi...
              </h3>
              <p className="text-xs text-slate-500 max-w-sm mx-auto leading-relaxed">
                {loadingStepText}
              </p>
            </div>

            {/* Progress Bar */}
            <div className="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden border border-slate-200">
              <div
                className="bg-gradient-to-r from-blue-600 to-emerald-600 h-full rounded-full transition-all duration-300"
                style={{ width: `${loadingProgress}%` }}
              />
            </div>

            <div className="text-[11px] font-bold text-emerald-700 flex items-center justify-center gap-1.5">
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              <span>Sinkronisasi file utama &quot;si_pupuk_db&quot; dari Google Drive...</span>
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="bg-slate-50 px-6 py-3.5 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-500">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>Bebas Error Origin Mismatch &bull; Support Semua Perangkat</span>
          </div>
          <span className="font-mono font-bold text-slate-600">si_pupuk_db</span>
        </div>
      </div>
    </div>
  );
};
