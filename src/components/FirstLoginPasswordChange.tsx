import React, { useState } from 'react';
import { KeyRound, Lock, Eye, EyeOff, ShieldCheck, LogOut } from 'lucide-react';
import type { UserAccount } from '../types/fertilizer';

interface FirstLoginPasswordChangeProps {
  user: UserAccount;
  onComplete: () => void;
  onLogout: () => void;
}

export const FirstLoginPasswordChange: React.FC<FirstLoginPasswordChangeProps> = ({ user, onComplete, onLogout }) => {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\\d).{6,}$/.test(newPassword)) {
      setError('Password baru minimal 6 karakter dan wajib mengandung huruf besar, huruf kecil, serta angka.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Konfirmasi password baru tidak sama.');
      return;
    }
    setLoading(true);
    try {
      const response = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'Gagal mengganti password.');
      onComplete();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Layanan perubahan password tidak tersedia.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen flex items-center justify-center bg-slate-950 px-4 py-8">
      <section className="w-full max-w-md rounded-3xl border border-emerald-200/20 bg-white p-6 shadow-2xl sm:p-8">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-800">
          <ShieldCheck className="h-7 w-7" />
        </div>
        <h1 className="text-center text-xl font-black text-slate-900">Ganti Password Awal</h1>
        <p className="mt-2 text-center text-sm leading-relaxed text-slate-600">
          Halo {user.namaLengkap || user.username}. Demi keamanan akun, buat password baru sebelum melanjutkan ke aplikasi SIPUPUK.
        </p>
        {error && <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <label className="block text-xs font-bold text-slate-700">
            Password awal
            <span className="relative mt-1.5 block">
              <Lock className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input required type={showPassword ? 'text' : 'password'} autoComplete="current-password" value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} className="w-full rounded-xl border border-slate-300 py-3 pl-10 pr-11 text-sm outline-none focus:ring-2 focus:ring-emerald-500" placeholder="Masukkan password awal" />
              <button type="button" onClick={() => setShowPassword(v => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500" aria-label="Tampilkan password">{showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
            </span>
          </label>
          <label className="block text-xs font-bold text-slate-700">
            Password baru
            <span className="relative mt-1.5 block">
              <KeyRound className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input required type={showPassword ? 'text' : 'password'} autoComplete="new-password" value={newPassword} onChange={e => setNewPassword(e.target.value)} className="w-full rounded-xl border border-slate-300 py-3 pl-10 pr-3 text-sm outline-none focus:ring-2 focus:ring-emerald-500" placeholder="Buat password baru" />
            </span>
          </label>
          <label className="block text-xs font-bold text-slate-700">
            Konfirmasi password baru
            <input required type={showPassword ? 'text' : 'password'} autoComplete="new-password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-3 text-sm outline-none focus:ring-2 focus:ring-emerald-500" placeholder="Ulangi password baru" />
          </label>
          <p className="text-[11px] text-slate-500">Minimal 6 karakter, mengandung huruf besar, huruf kecil, dan angka.</p>
          <button disabled={loading} type="submit" className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 text-sm font-bold text-white transition hover:bg-emerald-800 disabled:opacity-60">
            {loading ? 'Menyimpan...' : 'Simpan Password Baru'}
          </button>
        </form>
        <button type="button" onClick={onLogout} className="mt-4 flex w-full items-center justify-center gap-2 py-2 text-xs font-semibold text-slate-500 hover:text-slate-800">
          <LogOut className="h-4 w-4" /> Keluar dari akun
        </button>
      </section>
    </main>
  );
};
