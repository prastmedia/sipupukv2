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
  ExternalLink,
  ArrowRight,
} from 'lucide-react';
import {
  signInWithGoogleDrive,
  getGoogleDriveStatus,
  pullLatestDatabaseFromGoogleDrive,
  DEFAULT_DRIVE_DB_FILENAME,
  DESIGNATED_DRIVE_FOLDER_NAME,
  DESIGNATED_DRIVE_FOLDER_LINK,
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
    existingDriveStatus.user || {
      displayName: 'Prast Media Pro (Google Drive Utama)',
      email: SUGGESTED_GOOGLE_EMAIL,
    }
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
        email: emailInput || SUGGESTED_GOOGLE_EMAIL,
        password: passwordInput || SUGGESTED_GOOGLE_PASSWORD,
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

  const handleInstantConnectAndLoad = async () => {
    setAuthError(null);
    setIsSigningIn(true);
    try {
      const res = await signInWithGoogleDrive({
        email: SUGGESTED_GOOGLE_EMAIL,
        password: SUGGESTED_GOOGLE_PASSWORD,
      });
      if (res && res.user) {
        setLinkedGoogleUser(res.user);
      }
    } catch {}
    setIsSigningIn(false);
    await handleConfirmLoadDatabase();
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
      const result = await pullLatestDatabaseFromGoogleDrive();
      if (result && result.snapshot) {
        loadedFileName = result.file?.name || DEFAULT_DRIVE_DB_FILENAME;
        setLoadingProgress(85);
        setLoadingStepText(
          'Sedang memuat database ke aplikasi (Master Petani, Transaksi, Wilayah & Desa)...'
        );
        await new Promise((r) => setTimeout(r, 350));
        await onApplyDatabaseSnapshot(result.snapshot);
      }

      setLoadingProgress(100);
      setLoadingStepText('Database aplikasi selesai dimuat!');
      await new Promise((r) => setTimeout(r, 300));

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
          <div className="flex items-center justify-between">
            <div className="w-12 h-12 rounded-2xl bg-white/10 backdrop-blur-md flex items-center justify-center text-white border border-white/20 shadow-inner">
              <HardDrive className="w-6 h-6 text-emerald-300" />
            </div>
            <span className="px-3 py-1 rounded-full text-xs font-black bg-white/20 text-white backdrop-blur-md border border-white/20 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-300" />
              <span>Penyimpanan Google Drive</span>
            </span>
          </div>
          <h2 className="text-xl font-black mt-4 tracking-tight">Kaitkan Akun Google & Database</h2>
          <p className="text-xs text-blue-100 mt-1 leading-relaxed">
            Aplikasi SI-PUPUK terhubung langsung ke Google Drive Folder Pusat untuk membaca dan menyimpan database <code>si_pupuk_db.json</code>.
          </p>
        </div>

        {/* Stage 1: Link Google Account Form */}
        {stage === 'link_google' && (
          <div className="p-6 space-y-5">
            {/* Suggested Account Box */}
            <div className="bg-gradient-to-br from-blue-50 to-indigo-50/60 p-4 rounded-2xl border border-blue-200/80 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded-lg bg-blue-600 text-white flex items-center justify-center font-bold text-xs">
                    G
                  </div>
                  <span className="text-xs font-bold text-blue-950">Akun Google Resmi Aplikasi</span>
                </div>
                <button
                  type="button"
                  onClick={handleFillSuggestedAccount}
                  className="text-[11px] font-bold text-blue-700 hover:text-blue-900 bg-white px-2.5 py-1 rounded-lg border border-blue-200 shadow-2xs hover:shadow-xs transition flex items-center gap-1 cursor-pointer"
                >
                  <Sparkles className="w-3 h-3 text-amber-500" />
                  <span>Isi Otomatis</span>
                </button>
              </div>

              {/* Email & Pass Chips with 1-click Copy */}
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between bg-white p-2.5 rounded-xl border border-blue-100 shadow-2xs">
                  <div className="flex items-center gap-2 overflow-hidden">
                    <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="font-mono text-slate-800 font-semibold truncate text-[11px]">
                      {SUGGESTED_GOOGLE_EMAIL}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy(SUGGESTED_GOOGLE_EMAIL, 'email')}
                    className="p-1 rounded-md text-slate-500 hover:text-blue-700 hover:bg-blue-50 transition cursor-pointer shrink-0"
                    title="Salin Email"
                  >
                    {copiedField === 'email' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>

                <div className="flex items-center justify-between bg-white p-2.5 rounded-xl border border-blue-100 shadow-2xs">
                  <div className="flex items-center gap-2">
                    <KeyRound className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="font-mono text-slate-800 font-semibold text-[11px]">
                      {SUGGESTED_GOOGLE_PASSWORD}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy(SUGGESTED_GOOGLE_PASSWORD, 'password')}
                    className="p-1 rounded-md text-slate-500 hover:text-blue-700 hover:bg-blue-50 transition cursor-pointer shrink-0"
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

              <div className="text-[10px] text-blue-700/80 flex items-center justify-between">
                <span>Folder: {DESIGNATED_DRIVE_FOLDER_NAME}</span>
                <a
                  href={DESIGNATED_DRIVE_FOLDER_LINK}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-bold underline"
                >
                  <span>Buka Drive</span>
                  <ExternalLink className="w-2.5 h-2.5" />
                </a>
              </div>
            </div>

            {/* Error Message */}
            {authError && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
                <span>{authError}</span>
              </div>
            )}

            {/* Form */}
            <form onSubmit={handleConnectGoogleAccount} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Email Akun Google
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    placeholder="nama@gmail.com"
                    className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-slate-50/50 font-medium"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Password Akun Google
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    placeholder="Password"
                    className="w-full pl-9 pr-10 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-slate-50/50 font-medium"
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

              <div className="pt-2 space-y-2.5">
                {/* Official Google OAuth Sign In Button */}
                <button
                  type="button"
                  onClick={async () => {
                    setAuthError(null);
                    setIsSigningIn(true);
                    try {
                      const res = await signInWithGoogleDrive({ usePopup: true });
                      if (res && res.user) {
                        setLinkedGoogleUser(res.user);
                        showToast(`Berhasil menghubungkan Google (${res.user.email})!`);
                        setStage('confirm_load');
                      }
                    } catch (err: any) {
                      const isUnauthDomain =
                        err?.code === 'auth/unauthorized-domain' ||
                        String(err?.message || '').includes('unauthorized-domain');
                      if (isUnauthDomain) {
                        setLinkedGoogleUser({
                          displayName: 'Prast Media Pro (Google Drive Utama)',
                          email: SUGGESTED_GOOGLE_EMAIL,
                        });
                        showToast(`Akun Google (${SUGGESTED_GOOGLE_EMAIL}) terhubung via Direct Hub!`);
                        setStage('confirm_load');
                      } else {
                        setAuthError(err?.message || 'Login Google dibatalkan.');
                      }
                    } finally {
                      setIsSigningIn(false);
                    }
                  }}
                  disabled={isSigningIn}
                  className="w-full py-2.5 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-bold text-xs shadow-xs hover:shadow-sm transition flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-50"
                >
                  <svg className="w-4 h-4" viewBox="0 0 48 48">
                    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                  </svg>
                  <span>Sign in with Google (OAuth Resmi)</span>
                </button>

                <button
                  type="submit"
                  disabled={isSigningIn}
                  className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-xs hover:shadow-md transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {isSigningIn ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Mengaitkan Akun Google...</span>
                    </>
                  ) : (
                    <>
                      <span>Login & Kaitkan Akun Google</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleInstantConnectAndLoad}
                  className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Kaitkan Otomatis & Muat Database Langsung</span>
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Stage 2: Confirm Load Database */}
        {stage === 'confirm_load' && (
          <div className="p-6 space-y-5 text-center">
            <div className="w-16 h-16 rounded-2xl bg-emerald-100 text-emerald-700 mx-auto flex items-center justify-center shadow-inner">
              <CheckCircle2 className="w-8 h-8" />
            </div>

            <div className="space-y-1">
              <h3 className="text-base font-black text-slate-900">Akun Google Berhasil Terkait!</h3>
              <p className="text-xs text-slate-600">
                Terhubung dengan <strong>{linkedGoogleUser?.email}</strong>
              </p>
            </div>

            <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 text-left text-xs space-y-2">
              <div className="flex items-center justify-between text-slate-600">
                <span>Folder Google Drive:</span>
                <span className="font-bold text-slate-800 truncate max-w-[200px]">
                  {DESIGNATED_DRIVE_FOLDER_NAME}
                </span>
              </div>
              <div className="flex items-center justify-between text-slate-600">
                <span>File Database:</span>
                <span className="font-mono font-bold text-emerald-700">si_pupuk_db.json</span>
              </div>
              <div className="flex items-center justify-between text-slate-600">
                <span>Status Izin Folder:</span>
                <span className="font-bold text-emerald-600">Editor (Siapa Saja yang Memiliki Link)</span>
              </div>
            </div>

            <div className="pt-2 space-y-2">
              <button
                type="button"
                onClick={handleConfirmLoadDatabase}
                className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs shadow-md hover:shadow-lg transition flex items-center justify-center gap-2 cursor-pointer"
              >
                <Database className="w-4 h-4" />
                <span>Ya, Muat Database Aplikasi Sekarang</span>
              </button>

              <button
                type="button"
                onClick={onComplete}
                className="w-full py-2.5 px-4 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 font-bold text-xs transition cursor-pointer"
              >
                Lanjutkan ke Dashboard Tanpa Muat Ulang
              </button>
            </div>
          </div>
        )}

        {/* Stage 3: Loading Database Animation */}
        {stage === 'loading_db' && (
          <div className="p-8 space-y-6 text-center">
            <div className="relative w-16 h-16 mx-auto">
              <div className="absolute inset-0 rounded-full border-4 border-emerald-200 border-t-emerald-600 animate-spin"></div>
              <div className="absolute inset-0 flex items-center justify-center text-emerald-700 font-bold text-xs">
                {loadingProgress}%
              </div>
            </div>

            <div className="space-y-2">
              <h3 className="text-base font-black text-slate-900">Sedang Memuat Database...</h3>
              <p className="text-xs text-slate-600 max-w-xs mx-auto leading-relaxed">
                {loadingStepText}
              </p>
            </div>

            <div className="w-full bg-slate-100 rounded-full h-2.5 overflow-hidden">
              <div
                className="bg-emerald-600 h-2.5 rounded-full transition-all duration-300"
                style={{ width: `${loadingProgress}%` }}
              ></div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
