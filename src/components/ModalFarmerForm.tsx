import React, { useState, useEffect } from 'react';
import { X, Save, AlertCircle } from 'lucide-react';
import { PetaniRecord } from '../types/fertilizer';

interface ModalFarmerFormProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (record: PetaniRecord) => void;
  initialData?: PetaniRecord | null;
  prefilledKabupaten?: string;
  prefilledKecamatan?: string;
  isLockedKabupaten?: boolean;
}

export const ModalFarmerForm: React.FC<ModalFarmerFormProps> = ({
  isOpen,
  onClose,
  onSave,
  initialData,
  prefilledKabupaten,
  prefilledKecamatan,
  isLockedKabupaten = false,
}) => {
  const [formData, setFormData] = useState<Partial<PetaniRecord>>({
    kabupaten: 'Kabupaten Karawang',
    kecamatan: 'Rawamerta',
    namaPenyuluh: '',
    kodeDesa: '',
    kodeKios: '',
    namaKios: '',
    gapoktan: '',
    namaPoktan: '',
    namaPetani: '',
    ktp: '',
    tempatLahir: '',
    tanggalLahir: '',
    namaIbuKandung: '',
    alamat: '',
    subsektor: 'Tanaman Pangan',

    komoditasMT1: 'Padi',
    luasLahanMT1: 1.0,
    pupukUreaMT1: 200,
    pupukNpkMT1: 150,
    pupukNpkFormulaMT1: 0,
    pupukOrganikMT1: 300,
    pupukZaMT1: 0,

    komoditasMT2: 'Padi',
    luasLahanMT2: 1.0,
    pupukUreaMT2: 200,
    pupukNpkMT2: 150,
    pupukNpkFormulaMT2: 0,
    pupukOrganikMT2: 300,
    pupukZaMT2: 0,

    komoditasMT3: 'Jagung',
    luasLahanMT3: 0.8,
    pupukUreaMT3: 160,
    pupukNpkMT3: 120,
    pupukNpkFormulaMT3: 0,
    pupukOrganikMT3: 200,
    pupukZaMT3: 0,

    statusVerifikasi: 'valid',
  });

  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (initialData) {
      setFormData(initialData);
    } else {
      setFormData({
        kabupaten: prefilledKabupaten || 'Kabupaten Karawang',
        kecamatan: prefilledKecamatan || 'Rawamerta',
        namaPenyuluh: '',
        kodeDesa: '',
        kodeKios: '',
        namaKios: '',
        gapoktan: '',
        namaPoktan: '',
        namaPetani: '',
        ktp: '',
        tempatLahir: '',
        tanggalLahir: '',
        namaIbuKandung: '',
        alamat: '',
        subsektor: 'Tanaman Pangan',

        komoditasMT1: 'Padi',
        luasLahanMT1: 1.0,
        pupukUreaMT1: 200,
        pupukNpkMT1: 150,
        pupukNpkFormulaMT1: 0,
        pupukOrganikMT1: 300,
        pupukZaMT1: 0,

        komoditasMT2: 'Padi',
        luasLahanMT2: 1.0,
        pupukUreaMT2: 200,
        pupukNpkMT2: 150,
        pupukNpkFormulaMT2: 0,
        pupukOrganikMT2: 300,
        pupukZaMT2: 0,

        komoditasMT3: 'Jagung',
        luasLahanMT3: 0.8,
        pupukUreaMT3: 160,
        pupukNpkMT3: 120,
        pupukNpkFormulaMT3: 0,
        pupukOrganikMT3: 200,
        pupukZaMT3: 0,

        statusVerifikasi: 'valid',
      });
    }
    setErrorMsg('');
  }, [initialData, isOpen, prefilledKabupaten, prefilledKecamatan]);

  if (!isOpen) return null;

  const handleChange = (field: keyof PetaniRecord, val: any) => {
    setFormData((prev) => ({ ...prev, [field]: val }));
  };

  const handleNumChange = (field: keyof PetaniRecord, val: string) => {
    const num = parseFloat(val) || 0;
    setFormData((prev) => ({ ...prev, [field]: num }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.namaPetani?.trim()) {
      setErrorMsg('Nama Petani wajib diisi.');
      return;
    }
    if (!formData.ktp?.trim()) {
      setErrorMsg('Nomor KTP / NIK wajib diisi.');
      return;
    }
    if (!formData.namaPoktan?.trim()) {
      setErrorMsg('Nama Poktan wajib diisi.');
      return;
    }

    const recordToSave: PetaniRecord = {
      id: initialData?.id || 'rec-' + Date.now(),
      kabupaten: formData.kabupaten || prefilledKabupaten || 'Kabupaten Karawang',
      kecamatan: formData.kecamatan || prefilledKecamatan || 'Rawamerta',
      namaPenyuluh: formData.namaPenyuluh || 'Penyuluh Umum',
      kodeDesa: formData.kodeDesa || '',
      kodeKios: formData.kodeKios || '',
      namaKios: formData.namaKios || '',
      gapoktan: formData.gapoktan || '',
      namaPoktan: formData.namaPoktan || '',
      namaPetani: formData.namaPetani || '',
      ktp: formData.ktp.replace(/[^\d]/g, ''),
      tempatLahir: formData.tempatLahir || '',
      tanggalLahir: formData.tanggalLahir || '',
      namaIbuKandung: formData.namaIbuKandung || '',
      alamat: formData.alamat || '',
      subsektor: formData.subsektor || 'Tanaman Pangan',

      komoditasMT1: formData.komoditasMT1 || '',
      luasLahanMT1: Number(formData.luasLahanMT1) || 0,
      pupukUreaMT1: Number(formData.pupukUreaMT1) || 0,
      pupukNpkMT1: Number(formData.pupukNpkMT1) || 0,
      pupukNpkFormulaMT1: Number(formData.pupukNpkFormulaMT1) || 0,
      pupukOrganikMT1: Number(formData.pupukOrganikMT1) || 0,
      pupukZaMT1: Number(formData.pupukZaMT1) || 0,

      komoditasMT2: formData.komoditasMT2 || '',
      luasLahanMT2: Number(formData.luasLahanMT2) || 0,
      pupukUreaMT2: Number(formData.pupukUreaMT2) || 0,
      pupukNpkMT2: Number(formData.pupukNpkMT2) || 0,
      pupukNpkFormulaMT2: Number(formData.pupukNpkFormulaMT2) || 0,
      pupukOrganikMT2: Number(formData.pupukOrganikMT2) || 0,
      pupukZaMT2: Number(formData.pupukZaMT2) || 0,

      komoditasMT3: formData.komoditasMT3 || '',
      luasLahanMT3: Number(formData.luasLahanMT3) || 0,
      pupukUreaMT3: Number(formData.pupukUreaMT3) || 0,
      pupukNpkMT3: Number(formData.pupukNpkMT3) || 0,
      pupukNpkFormulaMT3: Number(formData.pupukNpkFormulaMT3) || 0,
      pupukOrganikMT3: Number(formData.pupukOrganikMT3) || 0,
      pupukZaMT3: Number(formData.pupukZaMT3) || 0,

      statusVerifikasi: formData.statusVerifikasi || 'valid',
    };

    onSave(recordToSave);
    onClose();
  };

  return (
    <div className="sipupuk-modal-shell fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-xs">
      <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
        {/* Header */}
        <div className="p-5 bg-emerald-900 text-white flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold text-white">
              {initialData ? 'Edit Data Master Petani' : 'Tambah Baris Petani Baru (e-RDKK)'}
            </h3>
            <p className="text-xs text-emerald-200 mt-0.5">
              Formulir lengkap 34 atribut master data alokasi pupuk bersubsidi
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-emerald-800 text-emerald-200 hover:text-white flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-6">
          {errorMsg && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Section 1: Identitas & Lembaga */}
          <div>
            <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-3 pb-1 border-b border-slate-200">
              1. Identitas Wilayah & Petani
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block text-slate-600 font-semibold mb-1">
                  Nama Kabupaten * {isLockedKabupaten && <span className="text-[10px] text-emerald-700 font-bold">(Terkunci)</span>}
                </label>
                <input
                  type="text"
                  required
                  disabled={isLockedKabupaten}
                  value={formData.kabupaten || ''}
                  onChange={(e) => handleChange('kabupaten', e.target.value)}
                  placeholder="Contoh: Kabupaten Karawang"
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500 font-semibold text-slate-900 disabled:opacity-80 disabled:cursor-not-allowed"
                />
              </div>

              <div>
                <label className="block text-slate-600 font-semibold mb-1">Nama Kecamatan *</label>
                <input
                  type="text"
                  required
                  value={formData.kecamatan || ''}
                  onChange={(e) => handleChange('kecamatan', e.target.value)}
                  placeholder="Contoh: Rawamerta"
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500 font-semibold text-slate-900"
                />
              </div>

              <div>
                <label className="block text-slate-600 font-semibold mb-1">Nama Petani *</label>
                <input
                  type="text"
                  required
                  value={formData.namaPetani || ''}
                  onChange={(e) => handleChange('namaPetani', e.target.value)}
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-slate-600 font-semibold mb-1">Nomor KTP (NIK 16 Digit) *</label>
                <input
                  type="text"
                  required
                  maxLength={16}
                  value={formData.ktp || ''}
                  onChange={(e) => handleChange('ktp', e.target.value)}
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg font-mono focus:ring-1 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-slate-600 font-semibold mb-1">Nama Ibu Kandung</label>
                <input
                  type="text"
                  value={formData.namaIbuKandung || ''}
                  onChange={(e) => handleChange('namaIbuKandung', e.target.value)}
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-slate-600 font-semibold mb-1">Tempat Lahir</label>
                <input
                  type="text"
                  value={formData.tempatLahir || ''}
                  onChange={(e) => handleChange('tempatLahir', e.target.value)}
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-slate-600 font-semibold mb-1">Tanggal Lahir</label>
                <input
                  type="date"
                  value={formData.tanggalLahir || ''}
                  onChange={(e) => handleChange('tanggalLahir', e.target.value)}
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-slate-600 font-semibold mb-1">Subsektor</label>
                <select
                  value={formData.subsektor || 'Tanaman Pangan'}
                  onChange={(e) => handleChange('subsektor', e.target.value)}
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500"
                >
                  <option value="Tanaman Pangan">Tanaman Pangan</option>
                  <option value="Hortikultura">Hortikultura</option>
                  <option value="Perkebunan">Perkebunan</option>
                  <option value="Peternakan">Peternakan</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-slate-600 font-semibold mb-1">Alamat Lengkap</label>
                <input
                  type="text"
                  value={formData.alamat || ''}
                  onChange={(e) => handleChange('alamat', e.target.value)}
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-slate-600 font-semibold mb-1">Kode Desa</label>
                <input
                  type="text"
                  value={formData.kodeDesa || ''}
                  onChange={(e) => handleChange('kodeDesa', e.target.value)}
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500"
                />
              </div>
            </div>
          </div>

          {/* Section 2: Kelembagaan & Kios */}
          <div>
            <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-3 pb-1 border-b border-slate-200">
              2. Kelembagaan Kelompok Tani & Kios Pengecer
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block text-slate-600 font-semibold mb-1">Nama Penyuluh</label>
                <input
                  type="text"
                  value={formData.namaPenyuluh || ''}
                  onChange={(e) => handleChange('namaPenyuluh', e.target.value)}
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-slate-600 font-semibold mb-1">Gapoktan</label>
                <input
                  type="text"
                  value={formData.gapoktan || ''}
                  onChange={(e) => handleChange('gapoktan', e.target.value)}
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-slate-600 font-semibold mb-1">Nama Kelompok Tani (Poktan) *</label>
                <input
                  type="text"
                  required
                  value={formData.namaPoktan || ''}
                  onChange={(e) => handleChange('namaPoktan', e.target.value)}
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-slate-600 font-semibold mb-1">Kode Kios Pengecer</label>
                <input
                  type="text"
                  value={formData.kodeKios || ''}
                  onChange={(e) => handleChange('kodeKios', e.target.value)}
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-slate-600 font-semibold mb-1">Nama Kios Pengecer (PPTS)</label>
                <input
                  type="text"
                  value={formData.namaKios || ''}
                  onChange={(e) => handleChange('namaKios', e.target.value)}
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500"
                />
              </div>
            </div>
          </div>

          {/* Section 3: MT1 Alokasi */}
          <div className="p-3.5 bg-emerald-50/50 rounded-xl border border-emerald-200">
            <h4 className="text-xs font-bold text-emerald-950 uppercase tracking-wider mb-2">
              3. Alokasi Musim Tanam 1 (MT1)
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2 text-xs">
              <div className="col-span-2 sm:col-span-1">
                <label className="block text-slate-600 mb-0.5">Komoditas</label>
                <input
                  type="text"
                  value={formData.komoditasMT1 || ''}
                  onChange={(e) => handleChange('komoditasMT1', e.target.value)}
                  className="w-full p-1.5 bg-white border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-0.5">Luas (Ha)</label>
                <input
                  type="number"
                  step="0.01"
                  value={formData.luasLahanMT1 ?? ''}
                  onChange={(e) => handleNumChange('luasLahanMT1', e.target.value)}
                  className="w-full p-1.5 bg-white border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-0.5">Urea (Kg)</label>
                <input
                  type="number"
                  value={formData.pupukUreaMT1 ?? ''}
                  onChange={(e) => handleNumChange('pupukUreaMT1', e.target.value)}
                  className="w-full p-1.5 bg-white border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-0.5">NPK (Kg)</label>
                <input
                  type="number"
                  value={formData.pupukNpkMT1 ?? ''}
                  onChange={(e) => handleNumChange('pupukNpkMT1', e.target.value)}
                  className="w-full p-1.5 bg-white border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-0.5">NPK Form (Kg)</label>
                <input
                  type="number"
                  value={formData.pupukNpkFormulaMT1 ?? ''}
                  onChange={(e) => handleNumChange('pupukNpkFormulaMT1', e.target.value)}
                  className="w-full p-1.5 bg-white border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-0.5">Organik (Kg)</label>
                <input
                  type="number"
                  value={formData.pupukOrganikMT1 ?? ''}
                  onChange={(e) => handleNumChange('pupukOrganikMT1', e.target.value)}
                  className="w-full p-1.5 bg-white border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-0.5">ZA (Kg)</label>
                <input
                  type="number"
                  value={formData.pupukZaMT1 ?? ''}
                  onChange={(e) => handleNumChange('pupukZaMT1', e.target.value)}
                  className="w-full p-1.5 bg-white border border-slate-300 rounded"
                />
              </div>
            </div>
          </div>

          {/* Section 4: MT2 Alokasi */}
          <div className="p-3.5 bg-teal-50/50 rounded-xl border border-teal-200">
            <h4 className="text-xs font-bold text-teal-950 uppercase tracking-wider mb-2">
              4. Alokasi Musim Tanam 2 (MT2)
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2 text-xs">
              <div className="col-span-2 sm:col-span-1">
                <label className="block text-slate-600 mb-0.5">Komoditas</label>
                <input
                  type="text"
                  value={formData.komoditasMT2 || ''}
                  onChange={(e) => handleChange('komoditasMT2', e.target.value)}
                  className="w-full p-1.5 bg-white border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-0.5">Luas (Ha)</label>
                <input
                  type="number"
                  step="0.01"
                  value={formData.luasLahanMT2 ?? ''}
                  onChange={(e) => handleNumChange('luasLahanMT2', e.target.value)}
                  className="w-full p-1.5 bg-white border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-0.5">Urea (Kg)</label>
                <input
                  type="number"
                  value={formData.pupukUreaMT2 ?? ''}
                  onChange={(e) => handleNumChange('pupukUreaMT2', e.target.value)}
                  className="w-full p-1.5 bg-white border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-0.5">NPK (Kg)</label>
                <input
                  type="number"
                  value={formData.pupukNpkMT2 ?? ''}
                  onChange={(e) => handleNumChange('pupukNpkMT2', e.target.value)}
                  className="w-full p-1.5 bg-white border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-0.5">NPK Form (Kg)</label>
                <input
                  type="number"
                  value={formData.pupukNpkFormulaMT2 ?? ''}
                  onChange={(e) => handleNumChange('pupukNpkFormulaMT2', e.target.value)}
                  className="w-full p-1.5 bg-white border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-0.5">Organik (Kg)</label>
                <input
                  type="number"
                  value={formData.pupukOrganikMT2 ?? ''}
                  onChange={(e) => handleNumChange('pupukOrganikMT2', e.target.value)}
                  className="w-full p-1.5 bg-white border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-0.5">ZA (Kg)</label>
                <input
                  type="number"
                  value={formData.pupukZaMT2 ?? ''}
                  onChange={(e) => handleNumChange('pupukZaMT2', e.target.value)}
                  className="w-full p-1.5 bg-white border border-slate-300 rounded"
                />
              </div>
            </div>
          </div>

          {/* Section 5: MT3 Alokasi */}
          <div className="p-3.5 bg-amber-50/50 rounded-xl border border-amber-200">
            <h4 className="text-xs font-bold text-amber-950 uppercase tracking-wider mb-2">
              5. Alokasi Musim Tanam 3 (MT3)
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2 text-xs">
              <div className="col-span-2 sm:col-span-1">
                <label className="block text-slate-600 mb-0.5">Komoditas</label>
                <input
                  type="text"
                  value={formData.komoditasMT3 || ''}
                  onChange={(e) => handleChange('komoditasMT3', e.target.value)}
                  className="w-full p-1.5 bg-white border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-0.5">Luas (Ha)</label>
                <input
                  type="number"
                  step="0.01"
                  value={formData.luasLahanMT3 ?? ''}
                  onChange={(e) => handleNumChange('luasLahanMT3', e.target.value)}
                  className="w-full p-1.5 bg-white border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-0.5">Urea (Kg)</label>
                <input
                  type="number"
                  value={formData.pupukUreaMT3 ?? ''}
                  onChange={(e) => handleNumChange('pupukUreaMT3', e.target.value)}
                  className="w-full p-1.5 bg-white border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-0.5">NPK (Kg)</label>
                <input
                  type="number"
                  value={formData.pupukNpkMT3 ?? ''}
                  onChange={(e) => handleNumChange('pupukNpkMT3', e.target.value)}
                  className="w-full p-1.5 bg-white border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-0.5">NPK Form (Kg)</label>
                <input
                  type="number"
                  value={formData.pupukNpkFormulaMT3 ?? ''}
                  onChange={(e) => handleNumChange('pupukNpkFormulaMT3', e.target.value)}
                  className="w-full p-1.5 bg-white border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-0.5">Organik (Kg)</label>
                <input
                  type="number"
                  value={formData.pupukOrganikMT3 ?? ''}
                  onChange={(e) => handleNumChange('pupukOrganikMT3', e.target.value)}
                  className="w-full p-1.5 bg-white border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-0.5">ZA (Kg)</label>
                <input
                  type="number"
                  value={formData.pupukZaMT3 ?? ''}
                  onChange={(e) => handleNumChange('pupukZaMT3', e.target.value)}
                  className="w-full p-1.5 bg-white border border-slate-300 rounded"
                />
              </div>
            </div>
          </div>

          {/* Modal Footer */}
          <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Simpan Data</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
