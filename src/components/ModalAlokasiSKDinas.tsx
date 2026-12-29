import React, { useState, useEffect } from 'react';
import {
  X,
  FileSpreadsheet,
  Save,
  Trash2,
  Copy,
  Info,
  Building2,
  Calendar,
  Layers,
  Sparkles,
} from 'lucide-react';
import { AlokasiSKDinas } from '../utils/skDinasStorage';
import { formatKg } from '../utils/analytics';

interface ModalAlokasiSKDinasProps {
  isOpen: boolean;
  onClose: () => void;
  kabupaten: string;
  kecamatan: string;
  existingData: AlokasiSKDinas | null;
  erdkkStats?: {
    totalUrea: number;
    totalNpk: number;
    totalNpkFormula: number;
    totalOrganik: number;
    totalZa: number;
    totalSp36?: number;
    totalOrganikCair?: number;
    grandTotalPupuk: number;
  };
  onSave: (data: AlokasiSKDinas) => void;
  onDelete?: (kabupaten: string, kecamatan: string) => void;
}

export const ModalAlokasiSKDinas: React.FC<ModalAlokasiSKDinasProps> = ({
  isOpen,
  onClose,
  kabupaten,
  kecamatan,
  existingData,
  erdkkStats,
  onSave,
  onDelete,
}) => {
  const [nomorSK, setNomorSK] = useState('');
  const [tanggalSK, setTanggalSK] = useState('');
  const [tahun, setTahun] = useState(new Date().getFullYear());
  const [urea, setUrea] = useState<number | ''>(0);
  const [npk, setNpk] = useState<number | ''>(0);
  const [npkFormula, setNpkFormula] = useState<number | ''>(0);
  const [organik, setOrganik] = useState<number | ''>(0);
  const [za, setZa] = useState<number | ''>(0);
  const [sp36, setSp36] = useState<number | ''>(0);
  const [organikCair, setOrganikCair] = useState<number | ''>(0);
  const [keterangan, setKeterangan] = useState('');

  useEffect(() => {
    if (isOpen) {
      if (existingData) {
        setNomorSK(existingData.nomorSK || '');
        setTanggalSK(existingData.tanggalSK || '');
        setTahun(existingData.tahun || new Date().getFullYear());
        setUrea(existingData.urea || 0);
        setNpk(existingData.npk || 0);
        setNpkFormula(existingData.npkFormula || 0);
        setOrganik(existingData.organik || 0);
        setZa(existingData.za || 0);
        setSp36(existingData.sp36 || 0);
        setOrganikCair(existingData.organikCair || 0);
        setKeterangan(existingData.keterangan || '');
      } else {
        setNomorSK('');
        setTanggalSK(new Date().toISOString().slice(0, 10));
        setTahun(new Date().getFullYear());
        setUrea(erdkkStats?.totalUrea || 0);
        setNpk(erdkkStats?.totalNpk || 0);
        setNpkFormula(erdkkStats?.totalNpkFormula || 0);
        setOrganik(erdkkStats?.totalOrganik || 0);
        setZa(erdkkStats?.totalZa || 0);
        setSp36(erdkkStats?.totalSp36 || 0);
        setOrganikCair(erdkkStats?.totalOrganikCair || 0);
        setKeterangan('');
      }
    }
  }, [isOpen, existingData, erdkkStats]);

  if (!isOpen) return null;

  const grandTotal =
    (Number(urea) || 0) +
    (Number(npk) || 0) +
    (Number(npkFormula) || 0) +
    (Number(organik) || 0) +
    (Number(za) || 0) +
    (Number(sp36) || 0) +
    (Number(organikCair) || 0);

  const handleCopyFromErdkk = () => {
    if (erdkkStats) {
      setUrea(erdkkStats.totalUrea || 0);
      setNpk(erdkkStats.totalNpk || 0);
      setNpkFormula(erdkkStats.totalNpkFormula || 0);
      setOrganik(erdkkStats.totalOrganik || 0);
      setZa(erdkkStats.totalZa || 0);
      setSp36(erdkkStats.totalSp36 || 0);
      setOrganikCair(erdkkStats.totalOrganikCair || 0);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const payload: AlokasiSKDinas = {
      id: existingData?.id || `sk_${Date.now()}`,
      kabupaten,
      kecamatan,
      nomorSK: nomorSK.trim(),
      tanggalSK: tanggalSK.trim(),
      tahun: Number(tahun) || new Date().getFullYear(),
      urea: Number(urea) || 0,
      npk: Number(npk) || 0,
      npkFormula: Number(npkFormula) || 0,
      organik: Number(organik) || 0,
      za: Number(za) || 0,
      sp36: Number(sp36) || 0,
      organikCair: Number(organikCair) || 0,
      keterangan: keterangan.trim(),
    };
    onSave(payload);
    onClose();
  };

  const handleDelete = () => {
    if (
      window.confirm(
        `Hapus alokasi SK Dinas untuk Kecamatan ${kecamatan}, ${kabupaten}?`
      )
    ) {
      if (onDelete) {
        onDelete(kabupaten, kecamatan);
      }
      onClose();
    }
  };

  return (
    <div className="sipupuk-modal-shell fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs overflow-y-auto animate-fade-in">
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-2xl overflow-hidden my-6">
        {/* Header */}
        <div className="bg-gradient-to-r from-teal-700 via-emerald-800 to-slate-900 text-white p-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/10 backdrop-blur-md flex items-center justify-center text-teal-300 border border-white/10 shadow-inner">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-black tracking-tight">
                {existingData ? 'Edit Alokasi SK Dinas' : 'Input Alokasi SK Dinas'}
              </h3>
              <p className="text-xs text-teal-100 flex items-center gap-1.5 mt-0.5">
                <Building2 className="w-3.5 h-3.5" />
                <span>
                  Kecamatan <strong>{kecamatan}</strong> &bull; {kabupaten}
                </span>
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {/* SK Reference & Tahun */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 bg-slate-50 p-4 rounded-2xl border border-slate-200/80">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Nomor SK Dinas
              </label>
              <input
                type="text"
                value={nomorSK}
                onChange={(e) => setNomorSK(e.target.value)}
                placeholder="Contoh: 521.1/SK-DISPERTA/2026"
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-500 bg-white font-medium"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Tanggal Penetapan SK
              </label>
              <div className="relative">
                <input
                  type="date"
                  value={tanggalSK}
                  onChange={(e) => setTanggalSK(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-500 bg-white font-medium"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Tahun Anggaran
              </label>
              <input
                type="number"
                min="2020"
                max="2035"
                value={tahun}
                onChange={(e) => setTahun(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-500 bg-white font-bold"
              />
            </div>
          </div>

          {/* Fertilizer Inputs */}
          <div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-1.5 text-xs font-black text-slate-900">
                <Layers className="w-4 h-4 text-teal-600" />
                <span>Rincian Kuota Pupuk SK Dinas (Kilogram / Liter)</span>
              </div>
              {erdkkStats && erdkkStats.grandTotalPupuk > 0 && (
                <button
                  type="button"
                  onClick={handleCopyFromErdkk}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-teal-700 bg-teal-50 hover:bg-teal-100 border border-teal-200 px-2.5 py-1 rounded-lg transition cursor-pointer self-start sm:self-auto"
                  title="Salin nilai kuota dari data e-RDKK yang tersimpan"
                >
                  <Sparkles className="w-3 h-3 text-teal-600" />
                  <span>Salin dari Kuota e-RDKK</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {/* Urea */}
              <div className="bg-blue-50/60 p-3 rounded-xl border border-blue-200/80">
                <label className="block text-[11px] font-bold text-blue-900 mb-1">
                  Pupuk Urea (Kg)
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={urea === '' ? '' : urea}
                  onChange={(e) => setUrea(e.target.value === '' ? '' : Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs font-black rounded-lg border border-blue-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 text-blue-950"
                  placeholder="0"
                />
                {erdkkStats && (
                  <div className="text-[10px] text-blue-600 mt-1">
                    e-RDKK: {formatKg(erdkkStats.totalUrea)} Kg
                  </div>
                )}
              </div>

              {/* NPK */}
              <div className="bg-emerald-50/60 p-3 rounded-xl border border-emerald-200/80">
                <label className="block text-[11px] font-bold text-emerald-900 mb-1">
                  Pupuk NPK Phonska (Kg)
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={npk === '' ? '' : npk}
                  onChange={(e) => setNpk(e.target.value === '' ? '' : Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs font-black rounded-lg border border-emerald-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 text-emerald-950"
                  placeholder="0"
                />
                {erdkkStats && (
                  <div className="text-[10px] text-emerald-600 mt-1">
                    e-RDKK: {formatKg(erdkkStats.totalNpk)} Kg
                  </div>
                )}
              </div>

              {/* NPK Formula */}
              <div className="bg-teal-50/60 p-3 rounded-xl border border-teal-200/80">
                <label className="block text-[11px] font-bold text-teal-900 mb-1">
                  NPK Formula / Khusus (Kg)
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={npkFormula === '' ? '' : npkFormula}
                  onChange={(e) =>
                    setNpkFormula(e.target.value === '' ? '' : Number(e.target.value))
                  }
                  className="w-full px-3 py-2 text-xs font-black rounded-lg border border-teal-300 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500 text-teal-950"
                  placeholder="0"
                />
                {erdkkStats && (
                  <div className="text-[10px] text-teal-600 mt-1">
                    e-RDKK: {formatKg(erdkkStats.totalNpkFormula)} Kg
                  </div>
                )}
              </div>

              {/* Organik */}
              <div className="bg-amber-50/60 p-3 rounded-xl border border-amber-200/80">
                <label className="block text-[11px] font-bold text-amber-900 mb-1">
                  Pupuk Organik (Kg)
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={organik === '' ? '' : organik}
                  onChange={(e) =>
                    setOrganik(e.target.value === '' ? '' : Number(e.target.value))
                  }
                  className="w-full px-3 py-2 text-xs font-black rounded-lg border border-amber-300 bg-white focus:outline-none focus:ring-2 focus:ring-amber-500 text-amber-950"
                  placeholder="0"
                />
                {erdkkStats && (
                  <div className="text-[10px] text-amber-600 mt-1">
                    e-RDKK: {formatKg(erdkkStats.totalOrganik)} Kg
                  </div>
                )}
              </div>

              {/* ZA */}
              <div className="bg-indigo-50/60 p-3 rounded-xl border border-indigo-200/80">
                <label className="block text-[11px] font-bold text-indigo-900 mb-1">
                  Pupuk ZA (Kg)
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={za === '' ? '' : za}
                  onChange={(e) => setZa(e.target.value === '' ? '' : Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs font-black rounded-lg border border-indigo-300 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 text-indigo-950"
                  placeholder="0"
                />
                {erdkkStats && (
                  <div className="text-[10px] text-indigo-600 mt-1">
                    e-RDKK: {formatKg(erdkkStats.totalZa)} Kg
                  </div>
                )}
              </div>

              {/* SP-36 / Organik Cair */}
              <div className="bg-purple-50/60 p-3 rounded-xl border border-purple-200/80">
                <label className="block text-[11px] font-bold text-purple-900 mb-1">
                  Pupuk SP-36 / Lainnya (Kg)
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={sp36 === '' ? '' : sp36}
                  onChange={(e) => setSp36(e.target.value === '' ? '' : Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs font-black rounded-lg border border-purple-300 bg-white focus:outline-none focus:ring-2 focus:ring-purple-500 text-purple-950"
                  placeholder="0"
                />
                {erdkkStats && (
                  <div className="text-[10px] text-purple-600 mt-1">
                    e-RDKK: {formatKg(erdkkStats.totalSp36 || 0)} Kg
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Grand Total Summary Callout */}
          <div className="bg-gradient-to-r from-teal-900 via-emerald-900 to-slate-900 p-4 rounded-2xl text-white flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-md">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-teal-300 font-bold">
                Total Alokasi SK Dinas (Semua Jenis Pupuk)
              </div>
              <div className="text-xl sm:text-2xl font-black text-white mt-0.5">
                {formatKg(grandTotal)}{' '}
                <span className="text-xs font-medium text-teal-200">
                  Kg ({(grandTotal / 1000).toFixed(2)} Ton)
                </span>
              </div>
            </div>
            {erdkkStats && (
              <div className="text-right sm:border-l sm:border-white/20 sm:pl-4">
                <div className="text-[10px] text-teal-200 font-semibold">Total e-RDKK</div>
                <div className="text-sm font-bold text-teal-300">
                  {formatKg(erdkkStats.grandTotalPupuk)} Kg
                </div>
                <div className="text-[10px] text-white/80">
                  Selisih: {formatKg(grandTotal - erdkkStats.grandTotalPupuk)} Kg
                </div>
              </div>
            )}
          </div>

          {/* Action Buttons */}
          <div className="flex items-center justify-between pt-2 border-t border-slate-200">
            <div>
              {existingData && onDelete && (
                <button
                  type="button"
                  onClick={handleDelete}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 text-xs font-bold transition cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Hapus SK Dinas</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold transition cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-black shadow-md hover:shadow-lg transition cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>Simpan Alokasi SK Dinas</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
