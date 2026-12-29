import React, { useState, useEffect, useMemo } from 'react';
import { X, CreditCard, Save, Users } from 'lucide-react';
import { TransaksiKartuTani } from '../types/transaksi';
import { PetaniRecord } from '../types/fertilizer';
import { resolvePoktanName } from '../utils/poktanUtils';
import { BULAN_LIST, getBulanFromDate } from '../utils/transaksiStorage';

interface ModalTransaksiKartuTaniProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (record: TransaksiKartuTani) => void;
  initialData?: TransaksiKartuTani | null;
  kabupatenList: string[];
  kecamatanList: string[];
  masterRecords?: PetaniRecord[];
}

export const ModalTransaksiKartuTani: React.FC<ModalTransaksiKartuTaniProps> = ({
  isOpen,
  onClose,
  onSave,
  initialData,
  kabupatenList,
  kecamatanList,
  masterRecords = [],
}) => {
  const [formData, setFormData] = useState<Partial<TransaksiKartuTani>>({
    kabupaten: kabupatenList[0] || 'Kabupaten Karawang',
    kecamatan: kecamatanList[0] || 'Rawamerta',
    kodeKios: 'KS-RWM-01',
    namaKios: 'UD Tani Sejahtera Rawamerta',
    nik: '',
    namaPetani: '',
    bulan: 'Maret',
    urea: 0,
    npk: 0,
    sp36: 0,
    za: 0,
    npkFormula: 0,
    organik: 0,
    organikCair: 0,
    tglTebus: new Date().toISOString().split('T')[0],
    tglInput: new Date().toISOString().split('T')[0],
    status: 'Berhasil',
  });

  useEffect(() => {
    if (initialData) {
      setFormData({
        ...initialData,
        bulan: initialData.bulan || getBulanFromDate(initialData.tglTebus),
      });
    } else {
      const today = new Date().toISOString().split('T')[0];
      setFormData({
        kabupaten: kabupatenList[0] || 'Kabupaten Karawang',
        kecamatan: kecamatanList[0] || 'Rawamerta',
        kodeKios: 'KS-RWM-01',
        namaKios: 'UD Tani Sejahtera Rawamerta',
        nik: '',
        namaPetani: '',
        bulan: getBulanFromDate(today),
        urea: 0,
        npk: 0,
        sp36: 0,
        za: 0,
        npkFormula: 0,
        organik: 0,
        organikCair: 0,
        tglTebus: today,
        tglInput: today,
        status: 'Berhasil',
      });
    }
  }, [initialData, isOpen, kabupatenList, kecamatanList]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.namaPetani || !formData.nik) {
      alert('Nama Petani dan NIK wajib diisi!');
      return;
    }

    const payload: TransaksiKartuTani = {
      id: initialData?.id || `tkt-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
      kabupaten: formData.kabupaten || 'Kabupaten Karawang',
      kecamatan: formData.kecamatan || 'Rawamerta',
      kodeKios: formData.kodeKios || 'KS-01',
      namaKios: formData.namaKios || 'Kios Tani',
      nik: formData.nik || '',
      namaPetani: formData.namaPetani || '',
      bulan: formData.bulan || getBulanFromDate(formData.tglTebus),
      urea: Number(formData.urea) || 0,
      npk: Number(formData.npk) || 0,
      sp36: Number(formData.sp36) || 0,
      za: Number(formData.za) || 0,
      npkFormula: Number(formData.npkFormula) || 0,
      organik: Number(formData.organik) || 0,
      organikCair: Number(formData.organikCair) || 0,
      tglTebus: formData.tglTebus || new Date().toISOString().split('T')[0],
      tglInput: formData.tglInput || new Date().toISOString().split('T')[0],
      status: formData.status || 'Berhasil',
    };

    onSave(payload);
    onClose();
  };

  return (
    <div className="sipupuk-modal-shell fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-xs">
      <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
        {/* Header */}
        <div className="p-5 bg-gradient-to-r from-emerald-800 to-teal-800 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-white/10 text-white">
              <CreditCard className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">
                {initialData ? 'Edit Transaksi Kartu Tani' : 'Catat Transaksi Kartu Tani'}
              </h3>
              <p className="text-xs text-emerald-200">
                Penebusan pupuk bersubsidi resmi menggunakan Kartu Tani
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">Kabupaten *</label>
              <input
                type="text"
                list="modal-kab-list"
                value={formData.kabupaten || ''}
                onChange={(e) => setFormData({ ...formData, kabupaten: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                required
              />
              <datalist id="modal-kab-list">
                {kabupatenList.map((k) => (
                  <option key={k} value={k} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">Kecamatan *</label>
              <input
                type="text"
                list="modal-kec-list"
                value={formData.kecamatan || ''}
                onChange={(e) => setFormData({ ...formData, kecamatan: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                required
              />
              <datalist id="modal-kec-list">
                {kecamatanList.map((k) => (
                  <option key={k} value={k} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">Kode Kios *</label>
              <input
                type="text"
                value={formData.kodeKios || ''}
                onChange={(e) => setFormData({ ...formData, kodeKios: e.target.value })}
                placeholder="Contoh: KS-RWM-01"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                required
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">Nama Kios *</label>
              <input
                type="text"
                value={formData.namaKios || ''}
                onChange={(e) => setFormData({ ...formData, namaKios: e.target.value })}
                placeholder="Contoh: UD Tani Sejahtera"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                required
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">No. KTP (NIK) *</label>
              <input
                type="text"
                maxLength={16}
                value={formData.nik || ''}
                onChange={(e) => setFormData({ ...formData, nik: e.target.value })}
                placeholder="16 Digit NIK Petani"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-mono font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                required
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">Nama Petani *</label>
              <input
                type="text"
                value={formData.namaPetani || ''}
                onChange={(e) => setFormData({ ...formData, namaPetani: e.target.value })}
                placeholder="Nama Lengkap Petani"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                required
              />
            </div>

            {/* Resolved Poktan from Master e-RDKK */}
            <div className="sm:col-span-2 p-2.5 bg-emerald-50/80 border border-emerald-200 rounded-xl flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-emerald-700 shrink-0" />
                <span className="text-[11px] font-bold text-emerald-950">Nama Kelompok Tani (Poktan) Master e-RDKK:</span>
              </div>
              <span className="text-xs font-extrabold text-emerald-900 bg-white px-2 py-0.5 rounded-lg border border-emerald-300 shadow-2xs font-mono">
                {resolvePoktanName(formData.nik, formData.namaPetani, '-', masterRecords)}
              </span>
            </div>
          </div>

          {/* Volume Pupuk Ditebus */}
          <div className="p-3.5 bg-emerald-50/70 border border-emerald-200 rounded-xl space-y-2">
            <div className="text-xs font-extrabold text-emerald-900">Alokasi Pupuk yang Ditebus (Kg / Liter)</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-0.5">Urea (Kg)</label>
                <input
                  type="number"
                  min={0}
                  value={formData.urea ?? 0}
                  onChange={(e) => setFormData({ ...formData, urea: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono font-bold"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-0.5">NPK (Kg)</label>
                <input
                  type="number"
                  min={0}
                  value={formData.npk ?? 0}
                  onChange={(e) => setFormData({ ...formData, npk: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono font-bold"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-0.5">SP36 (Kg)</label>
                <input
                  type="number"
                  min={0}
                  value={formData.sp36 ?? 0}
                  onChange={(e) => setFormData({ ...formData, sp36: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono font-bold"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-0.5">ZA (Kg)</label>
                <input
                  type="number"
                  min={0}
                  value={formData.za ?? 0}
                  onChange={(e) => setFormData({ ...formData, za: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono font-bold"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-0.5">NPK Formula (Kg)</label>
                <input
                  type="number"
                  min={0}
                  value={formData.npkFormula ?? 0}
                  onChange={(e) => setFormData({ ...formData, npkFormula: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono font-bold"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-0.5">Organik (Kg)</label>
                <input
                  type="number"
                  min={0}
                  value={formData.organik ?? 0}
                  onChange={(e) => setFormData({ ...formData, organik: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono font-bold"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-0.5">Organik Cair (L)</label>
                <input
                  type="number"
                  min={0}
                  value={formData.organikCair ?? 0}
                  onChange={(e) => setFormData({ ...formData, organikCair: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono font-bold"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-0.5">Status</label>
                <select
                  value={formData.status || 'Berhasil'}
                  onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                  className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-bold"
                >
                  <option value="Berhasil">Berhasil</option>
                  <option value="Menunggu">Menunggu</option>
                  <option value="Dibatalkan">Dibatalkan</option>
                </select>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">Bulan Penyaluran *</label>
              <select
                value={formData.bulan || getBulanFromDate(formData.tglTebus)}
                onChange={(e) => setFormData({ ...formData, bulan: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-semibold text-slate-800"
              >
                {BULAN_LIST.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">Tanggal Tebus *</label>
              <input
                type="date"
                value={formData.tglTebus || ''}
                onChange={(e) => {
                  const newDate = e.target.value;
                  setFormData({
                    ...formData,
                    tglTebus: newDate,
                    bulan: getBulanFromDate(newDate),
                  });
                }}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-semibold text-slate-800"
                required
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">Tanggal Input *</label>
              <input
                type="date"
                value={formData.tglInput || ''}
                onChange={(e) => setFormData({ ...formData, tglInput: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-semibold text-slate-800"
                required
              />
            </div>
          </div>

          {/* Action Buttons */}
          <div className="pt-4 flex items-center justify-end gap-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl transition cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 shadow-md shadow-emerald-950/20 transition cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>Simpan Transaksi</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
