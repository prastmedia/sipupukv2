import React from 'react';
import { AlertTriangle, Trash2, X, Building2, MapPin, Users, FileText } from 'lucide-react';

interface ModalDeleteWilayahProps {
  isOpen: boolean;
  onClose: () => void;
  type: 'kabupaten' | 'kecamatan';
  namaKabupaten: string;
  namaKecamatan?: string;
  recordCount: number;
  petaniCount: number;
  kecamatanCount?: number;
  onConfirm: () => void;
}

export const ModalDeleteWilayah: React.FC<ModalDeleteWilayahProps> = ({
  isOpen,
  onClose,
  type,
  namaKabupaten,
  namaKecamatan,
  recordCount,
  petaniCount,
  kecamatanCount,
  onConfirm,
}) => {
  if (!isOpen) return null;

  const isKab = type === 'kabupaten';
  const titleText = isKab
    ? `Hapus ${namaKabupaten}`
    : `Hapus Kecamatan ${namaKecamatan}`;

  return (
    <div className="sipupuk-modal-shell fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-xs">
      <div className="relative w-full max-w-md bg-white rounded-3xl shadow-2xl border border-rose-200 overflow-hidden animate-fade-in">
        {/* Header */}
        <div className="bg-gradient-to-r from-rose-700 via-red-700 to-rose-800 px-6 py-5 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/20 border border-white/30 flex items-center justify-center text-white">
              <Trash2 className="w-5 h-5 text-white" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-white">
                Konfirmasi Hapus {isKab ? 'Kabupaten' : 'Kecamatan'}
              </h3>
              <p className="text-xs text-rose-200">
                Peringatan: Tindakan ini permanen
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-black/20 hover:bg-black/40 text-rose-200 hover:text-white flex items-center justify-center transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-4">
          <div className="flex items-start gap-3 p-3.5 bg-rose-50 rounded-2xl border border-rose-200 text-rose-900">
            <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <div className="text-xs leading-relaxed">
              Anda akan menghapus{' '}
              <strong className="font-extrabold text-rose-950">
                {isKab ? namaKabupaten : `Kecamatan ${namaKecamatan} (${namaKabupaten})`}
              </strong>{' '}
              dari sistem dan LocalStorage.
            </div>
          </div>

          {/* Details / Impact Summary */}
          <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 space-y-2.5 text-xs text-slate-700">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
              Data Yang Akan Terhapus:
            </div>

            {isKab && kecamatanCount !== undefined && (
              <div className="flex items-center justify-between py-1 border-b border-slate-200/60">
                <span className="flex items-center gap-1.5 text-slate-600">
                  <MapPin className="w-3.5 h-3.5 text-slate-400" />
                  Jumlah Kecamatan
                </span>
                <span className="font-extrabold text-slate-900">
                  {kecamatanCount} Kecamatan
                </span>
              </div>
            )}

            <div className="flex items-center justify-between py-1 border-b border-slate-200/60">
              <span className="flex items-center gap-1.5 text-slate-600">
                <Users className="w-3.5 h-3.5 text-slate-400" />
                Jumlah Petani (NIK)
              </span>
              <span className="font-extrabold text-slate-900">
                {petaniCount.toLocaleString()} Petani
              </span>
            </div>

            <div className="flex items-center justify-between py-1">
              <span className="flex items-center gap-1.5 text-slate-600">
                <FileText className="w-3.5 h-3.5 text-slate-400" />
                Jumlah Baris e-RDKK
              </span>
              <span className="font-extrabold text-rose-700">
                {recordCount.toLocaleString()} Baris Data
              </span>
            </div>
          </div>

          {recordCount > 0 ? (
            <p className="text-[11px] text-slate-500 leading-normal">
              Seluruh data pengajuan kuota pupuk (Urea, NPK, dst.) untuk wilayah ini akan ikut dihapus dari database LocalStorage. Pastikan Anda telah mengunduh cadangan (ekspor Excel) jika diperlukan.
            </p>
          ) : (
            <p className="text-[11px] text-emerald-700 leading-normal bg-emerald-50 p-2.5 rounded-xl border border-emerald-200 font-medium">
              Wilayah ini tidak memiliki baris data petani, penghapusan hanya akan membersihkan entri dari daftar wilayah.
            </p>
          )}

          {/* Action Buttons */}
          <div className="pt-3 flex items-center justify-end gap-2.5 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-bold transition cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={() => {
                onConfirm();
                onClose();
              }}
              className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition flex items-center gap-2 shadow-md shadow-rose-900/20 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              <span>Ya, Hapus {isKab ? 'Kabupaten' : 'Kecamatan'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
