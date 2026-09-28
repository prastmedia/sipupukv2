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
  Check,
} from 'lucide-react';
import { authenticateUser } from '../utils/auth';
import { UserAccount } from '../types/fertilizer';
import { getAllKnownKabupatenList } from '../utils/wilayahUtils';

interface LoginPageProps {
  onLoginSuccess: (user: UserAccount) => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({ onLoginSuccess }) => {
  const [knownKabupatens, setKnownKabupatens] = useState<string[]>(() =>
    getAllKnownKabupatenList()
  );
  const [selectedKabupaten, setSelectedKabupaten] = useState<string>(() => {
    const list = getAllKnownKabupatenList();
    return list.length > 0 ? list[0] : 'ALL';
  });
  const [isCustomKabupaten, setIsCustomKabupaten] = useState(false);
  const [customKabupatenInput, setCustomKabupatenInput] = useState('');

  const [username, setUsername] = useState('pihc_klt');
  const [password, setPassword] = useState('klt3310');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    const list = getAllKnownKabupatenList();
    setKnownKabupatens(list);
    if (list.length === 0) {
      setSelectedKabupaten('ALL');
    }
  }, []);

  const activeKabupatenTarget = isCustomKabupaten
    ? customKabupatenInput.trim()
    : selectedKabupaten;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!activeKabupatenTarget) {
      setErrorMsg('Wajib memilih atau mengisi nama Kabupaten terlebih dahulu.');
      return;
    }

    setIsLoading(true);

    setTimeout(() => {
      const res = authenticateUser(username, password, activeKabupatenTarget);
      setIsLoading(false);

      if (res.success && res.user) {
        onLoginSuccess(res.user);
      } else {
        setErrorMsg(
          res.error || 'Autentikasi gagal. Periksa kembali kabupaten, username, dan password Anda.'
        );
      }
    }, 200);
  };

  return (
    <div className="min-h-screen lg:h-screen w-full bg-slate-950 flex items-center justify-center p-3 sm:p-5 lg:p-6 relative overflow-x-hidden selection:bg-emerald-500 selection:text-white">
      {/* Background Ambient Glows */}
      <div className="absolute -top-32 -left-32 w-80 h-80 bg-emerald-600/15 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-32 -right-32 w-80 h-80 bg-teal-600/15 rounded-full blur-3xl pointer-events-none" />

      {/* Main Single-Screen Login Card */}
      <div className="w-full max-w-5xl bg-white rounded-3xl shadow-2xl border border-slate-200/90 overflow-hidden flex flex-col lg:flex-row relative z-10 max-h-[96vh] lg:max-h-[92vh]">
        {/* ============================================================ */}
        {/* LEFT COLUMN: FORM LOGIN (DISEBELAH KIRI)                    */}
        {/* ============================================================ */}
        <div className="w-full lg:w-7/12 p-5 sm:p-7 lg:p-8 flex flex-col justify-between overflow-y-auto">
          <div>
            {/* Header / Brand */}
            <div className="flex items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-emerald-700 to-teal-600 text-white flex items-center justify-center shadow-md shadow-emerald-800/20">
                  <Sprout className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-base font-black tracking-tight text-slate-900 leading-none">
                      SI-PUPUK
                    </span>
                    <span className="px-1.5 py-0.5 rounded text-[9px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-300">
                      ADMIN PUD
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-500 font-medium">
                    e-rdkk & manajemen petani
                  </span>
                </div>
              </div>

              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                Multi-Kabupaten
              </span>
            </div>

            <div className="mb-4">
              <h2 className="text-lg font-black text-slate-900 tracking-tight">
                Masuk ke Sistem
              </h2>
              <p className="text-xs text-slate-500">
                Pilih wilayah kerja dan masukkan kredensial akun petugas Anda.
              </p>
            </div>

            {/* Error Message */}
            {errorMsg && (
              <div className="mb-3 p-3 rounded-xl bg-rose-50 border border-rose-300 text-xs text-rose-800 flex items-start gap-2 animate-shake">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div className="font-medium leading-relaxed">{errorMsg}</div>
              </div>
            )}

            {/* Login Form */}
            <form onSubmit={handleSubmit} className="space-y-3.5">
              {/* Step 1: Kabupaten Selection (Mandatory) */}
              <div className="p-3 bg-slate-50/90 rounded-2xl border border-slate-200 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-extrabold text-slate-800 flex items-center gap-1.5">
                    <span className="w-3.5 h-3.5 rounded-full bg-emerald-700 text-white text-[9px] font-bold flex items-center justify-center">
                      1
                    </span>
                    <span>Wilayah Kabupaten:</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setIsCustomKabupaten(!isCustomKabupaten)}
                    className="text-[10px] text-emerald-700 font-bold hover:underline cursor-pointer"
                  >
                    {isCustomKabupaten ? '← Pilih dari Daftar' : '+ Kabupaten Lain'}
                  </button>
                </div>

                {!isCustomKabupaten ? (
                  <div className="relative">
                    <MapPin className="w-4 h-4 text-emerald-600 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <select
                      value={selectedKabupaten}
                      onChange={(e) => setSelectedKabupaten(e.target.value)}
                      className="w-full pl-9 pr-7 py-2 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer appearance-none"
                    >
                      {knownKabupatens.length > 0 && (
                        <optgroup label="Kabupaten Terdaftar">
                          {knownKabupatens.map((kab) => (
                            <option key={kab} value={kab}>
                              {kab}
                            </option>
                          ))}
                        </optgroup>
                      )}
                      <optgroup label="Akses Khusus Administrator">
                        <option value="ALL">
                          Semua Kabupaten (Akses Administrator Global / admin)
                        </option>
                      </optgroup>
                    </select>
                    <ChevronDown className="w-4 h-4 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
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
                      className="w-full pl-9 pr-3 py-2 bg-white border border-emerald-400 rounded-xl text-xs font-bold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                )}

                <div className="text-[10px] text-slate-500 flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />
                  <span>
                    Akses data dibatasi pada: <strong>{activeKabupatenTarget || '-'}</strong>
                  </span>
                </div>
              </div>

              {/* Step 2: Username Input */}
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1 flex items-center gap-1.5">
                  <span className="w-3.5 h-3.5 rounded-full bg-slate-700 text-white text-[9px] font-bold flex items-center justify-center">
                    2
                  </span>
                  <span>Username Pengguna</span>
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Masukkan username akun Anda"
                    className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:bg-white transition"
                  />
                </div>
              </div>

              {/* Step 3: Password Input */}
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1 flex items-center gap-1.5">
                  <span className="w-3.5 h-3.5 rounded-full bg-slate-700 text-white text-[9px] font-bold flex items-center justify-center">
                    3
                  </span>
                  <span>Kata Sandi (Password)</span>
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan kata sandi"
                    className="w-full pl-9 pr-9 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:bg-white transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 focus:outline-none cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              {/* Submit Button */}
              <div className="pt-1">
                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full py-2.5 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-black shadow-md shadow-emerald-700/30 flex items-center justify-center gap-2 transition hover:-translate-y-0.5 cursor-pointer"
                >
                  {isLoading ? (
                    <span>Memvalidasi Akses Wilayah...</span>
                  ) : (
                    <>
                      <span>Masuk ke {activeKabupatenTarget || 'Sistem SI-PUPUK'}</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>

          {/* Left Footer: Security Note */}
          <div className="pt-3 mt-3 border-t border-slate-100 flex items-center justify-between text-[10px] text-slate-500">
            <span className="flex items-center gap-1 text-emerald-800 font-semibold">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              Isolasi Data Terenkripsi per Kabupaten
            </span>
            <span>modul bantu PUD & PPTS</span>
          </div>
        </div>

        {/* ============================================================ */}
        {/* RIGHT COLUMN: DESKRIPSI SINGKAT SISTEM (SEBELAH KANAN)       */}
        {/* ============================================================ */}
        <div className="w-full lg:w-5/12 bg-gradient-to-br from-emerald-950 via-emerald-900 to-teal-950 text-white p-6 sm:p-7 flex flex-col justify-between relative overflow-hidden">
          {/* Subtle Ambient Shapes */}
          <div className="absolute top-0 right-0 w-64 h-64 bg-emerald-500/10 rounded-full blur-2xl pointer-events-none" />
          <div className="absolute bottom-0 left-0 w-64 h-64 bg-teal-500/10 rounded-full blur-2xl pointer-events-none" />

          <div className="relative z-10 space-y-4">
            <div>
              <span className="px-2.5 py-1 rounded-full text-[9px] font-extrabold bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 uppercase tracking-widest inline-block mb-2">
                Monitoring Transaksi Petani
              </span>
              <h3 className="text-xl font-black text-white tracking-tight leading-snug">
                Sistem Informasi Penyaluran Pupuk Bersubsidi & e-rdkk
              </h3>
              <p className="text-xs text-emerald-100/80 mt-1.5 leading-relaxed">
                Platform terpadu untuk monitoring pupuk bersubsidi, rekonsiliasi kuota e-RDKK, dan integrasi transaksi lapangan.
              </p>
            </div>

            {/* Feature Cards / Description */}
            <div className="space-y-2.5 pt-1">
              <div className="p-3 rounded-2xl bg-white/10 backdrop-blur-xs border border-white/15 flex items-start gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-emerald-500/20 text-emerald-300 flex items-center justify-center shrink-0 mt-0.5">
                  <Building2 className="w-3.5 h-3.5" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-white">MASTER ERDKK</h4>
                  <p className="text-[11px] text-emerald-100/75 leading-relaxed">
                    sebagai database awal sudah diupload master erdkk awal tahun 2026, apabila ada update erdkk dapat upload ulang
                  </p>
                </div>
              </div>

              <div className="p-3 rounded-2xl bg-white/10 backdrop-blur-xs border border-white/15 flex items-start gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-teal-500/20 text-teal-300 flex items-center justify-center shrink-0 mt-0.5">
                  <Database className="w-3.5 h-3.5" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-white">Database Lokal & Berkapasitas Besar</h4>
                  <p className="text-[11px] text-emerald-100/75 leading-relaxed">
                    Penyimpanan data lokal berkapasitas tinggi dengan IndexedDB, ekspor Excel, dan pencadangan JSON mandiri.
                  </p>
                </div>
              </div>

              <div className="p-3 rounded-2xl bg-white/10 backdrop-blur-xs border border-white/15 flex items-start gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-emerald-500/20 text-emerald-300 flex items-center justify-center shrink-0 mt-0.5">
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-white">Impor Standar e-RDKK</h4>
                  <p className="text-[11px] text-emerald-100/75 leading-relaxed">
                    Pemasukan data terpusat melalui berkas Excel e-RDKK dengan validasi NIK dan luas tanam MT1-MT3.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Right Footer Status */}
          <div className="relative z-10 pt-3 mt-3 border-t border-white/15 flex items-center justify-between text-[10px] text-emerald-200/80">
            <span className="flex items-center gap-1.5 font-bold">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              Sistem Aktif & Terlindungi
            </span>
            <span>&copy; {new Date().getFullYear()} Admin PUD</span>
          </div>
        </div>
      </div>
    </div>
  );
};
