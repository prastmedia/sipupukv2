import React, { useState } from 'react';
import { MapPin, Building2, Plus, X, Check, AlertCircle } from 'lucide-react';

interface ModalAddKecamatanProps {
  isOpen: boolean;
  onClose: () => void;
  existingKabupaten: string[];
  defaultKabupaten?: string;
  isLockedKabupaten?: boolean;
  onAddKecamatan: (kabupaten: string, kecamatan: string) => void;
}

export const ModalAddKecamatan: React.FC<ModalAddKecamatanProps> = ({
  isOpen,
  onClose,
  existingKabupaten,
  defaultKabupaten,
  isLockedKabupaten = false,
  onAddKecamatan,
}) => {
  const [selectedKabupaten, setSelectedKabupaten] = useState<string>(
    defaultKabupaten || existingKabupaten[0] || 'Kabupaten Karawang'
  );
  const [isCustomKabupaten, setIsCustomKabupaten] = useState(false);
  const [customKabupaten, setCustomKabupaten] = useState('');
  const [namaKecamatan, setNamaKecamatan] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const targetKab = isCustomKabupaten
      ? customKabupaten.trim()
      : selectedKabupaten.trim();
    const targetKec = namaKecamatan.trim();

    if (!targetKab) {
      setErrorMsg('Nama Kabupaten tidak boleh kosong.');
      return;
    }

    if (!targetKec) {
      setErrorMsg('Nama Kecamatan tidak boleh kosong.');
      return;
    }

    onAddKecamatan(targetKab, targetKec);
    setNamaKecamatan('');
    setCustomKabupaten('');
    setIsCustomKabupaten(false);
    onClose();
  };

  return (
    <div className="sipupuk-modal-shell fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-xs">
      <div className="relative w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden animate-fade-in">
        {/* Header */}
        <div className="bg-gradient-to-r from-emerald-800 to-teal-800 px-6 py-5 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-700/60 border border-emerald-500/40 flex items-center justify-center text-emerald-200">
              <MapPin className="w-5 h-5 text-emerald-300" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-white">Tambah Kecamatan Baru</h3>
              <p className="text-xs text-emerald-200">Tersimpan permanen di LocalStorage</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-emerald-900/60 hover:bg-emerald-900 text-emerald-300 hover:text-white flex items-center justify-center transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Kabupaten Selection */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Kabupaten / Kota *
            </label>
            {!isCustomKabupaten ? (
              <div className="space-y-2">
                <select
                  value={selectedKabupaten}
                  disabled={isLockedKabupaten}
                  onChange={(e) => setSelectedKabupaten(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:opacity-80 disabled:cursor-not-allowed"
                >
                  {existingKabupaten.map((kab) => (
                    <option key={kab} value={kab}>
                      {kab}
                    </option>
                  ))}
                </select>
                {!isLockedKabupaten && (
                  <button
                    type="button"
                    onClick={() => setIsCustomKabupaten(true)}
                    className="text-[11px] text-emerald-700 font-bold hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Ketik Nama Kabupaten Baru</span>
                  </button>
                )}
                {isLockedKabupaten && (
                  <p className="text-[10px] text-emerald-700 font-semibold">
                    ✓ Kabupaten dikunci sesuai hak akses login Anda
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                <input
                  type="text"
                  value={customKabupaten}
                  onChange={(e) => setCustomKabupaten(e.target.value)}
                  placeholder="Contoh: Kabupaten Karawang / Subang"
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <button
                  type="button"
                  onClick={() => setIsCustomKabupaten(false)}
                  className="text-[11px] text-slate-500 font-semibold hover:underline"
                >
                  &larr; Pilih dari daftar Kabupaten yang ada
                </button>
              </div>
            )}
          </div>

          {/* Kecamatan Name */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Nama Kecamatan Baru *
            </label>
            <input
              type="text"
              required
              value={namaKecamatan}
              onChange={(e) => setNamaKecamatan(e.target.value)}
              placeholder="Contoh: Tempuran / Cilamaya Kulon"
              className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          {/* Informational Callout */}
          <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200 text-xs text-emerald-900 space-y-1">
            <div className="font-extrabold flex items-center gap-1.5 text-emerald-950">
              <Check className="w-4 h-4 text-emerald-600" />
              <span>Semua Data Kecamatan Tersimpan</span>
            </div>
            <p className="text-[11px] text-emerald-800 leading-relaxed">
              Menambahkan kecamatan baru tidak akan menghapus data kecamatan sebelumnya.
              Semua kecamatan dan seluruh data petani e-RDKK tetap aman dan tersimpan di LocalStorage.
            </p>
          </div>

          {/* Action Buttons */}
          <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-bold transition cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold transition flex items-center gap-2 shadow-md shadow-emerald-900/20 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Simpan Kecamatan</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
