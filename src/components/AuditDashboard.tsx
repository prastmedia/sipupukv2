import React, { useState, useMemo } from 'react';
import {
  ShieldAlert,
  AlertTriangle,
  FileCheck,
  Search,
  Filter,
  Download,
  ExternalLink,
  ChevronRight,
  Eye,
  Store,
  Users,
  Copy,
  Info,
  CheckCircle,
  X,
  FileSpreadsheet,
} from 'lucide-react';
import { FarmerAggregated, PetaniRecord } from '../types/fertilizer';
import { formatKg, formatHa } from '../utils/analytics';
import { resolveKiosName } from '../utils/kiosUtils';
import { exportAuditReportToExcel } from '../utils/excelHandler';

interface AuditDashboardProps {
  farmers: FarmerAggregated[];
  records: PetaniRecord[];
  onSelectFarmer: (farmer: FarmerAggregated) => void;
  onUpdateRecordStatus?: (recordId: string, status: 'valid' | 'perlu_tinjauan' | 'ditolak') => void;
}

type FilterCategory = 'all_anomalies' | 'multi_poktan' | 'multi_kios' | 'duplicate_record' | 'exceeding_land';

export const AuditDashboard: React.FC<AuditDashboardProps> = ({
  farmers,
  records,
  onSelectFarmer,
  onUpdateRecordStatus,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<FilterCategory>('all_anomalies');
  const [searchTerm, setSearchTerm] = useState('');
  const [inspectingFarmer, setInspectingFarmer] = useState<FarmerAggregated | null>(null);

  // Categorized counts
  const multiPoktanList = useMemo(() => farmers.filter((f) => f.isMultiPoktan), [farmers]);
  const multiKiosList = useMemo(() => farmers.filter((f) => f.isMultiKios), [farmers]);
  const duplicateList = useMemo(() => farmers.filter((f) => f.isDuplicateEntry), [farmers]);
  const exceedingLandList = useMemo(() => farmers.filter((f) => f.isExceedingMaxLand), [farmers]);
  const allAnomaliesList = useMemo(
    () =>
      farmers.filter(
        (f) => f.isMultiPoktan || f.isMultiKios || f.isDuplicateEntry || f.isExceedingMaxLand
      ),
    [farmers]
  );

  // Filtered farmers based on category & search
  const displayedFarmers = useMemo(() => {
    let baseList = allAnomaliesList;
    if (selectedCategory === 'multi_poktan') baseList = multiPoktanList;
    if (selectedCategory === 'multi_kios') baseList = multiKiosList;
    if (selectedCategory === 'duplicate_record') baseList = duplicateList;
    if (selectedCategory === 'exceeding_land') baseList = exceedingLandList;

    if (!searchTerm.trim()) return baseList;

    const term = searchTerm.toLowerCase().trim();
    return baseList.filter(
      (f) =>
        f.ktp.toLowerCase().includes(term) ||
        f.namaPetani.toLowerCase().includes(term) ||
        f.poktanList.some((p) => p.toLowerCase().includes(term)) ||
        f.kiosList.some((k) => k.nama.toLowerCase().includes(term) || k.kode.toLowerCase().includes(term)) ||
        f.desaList.some((d) => d.toLowerCase().includes(term))
    );
  }, [
    selectedCategory,
    searchTerm,
    allAnomaliesList,
    multiPoktanList,
    multiKiosList,
    duplicateList,
    exceedingLandList,
  ]);

  const handleExportAudit = () => {
    exportAuditReportToExcel(allAnomaliesList, 'Laporan_Audit_Integritas_NIK_Pupuk_Subsidi.xlsx');
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-rose-950 to-slate-900 text-white rounded-2xl p-6 shadow-md border border-rose-900/50">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="p-3 bg-rose-600/30 border border-rose-500/40 rounded-xl text-rose-400 shrink-0">
              <ShieldAlert className="w-8 h-8" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-xl sm:text-2xl font-black tracking-tight text-white">
                  Pusat Pengawasan & Audit Integritas NIK
                </h2>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-500 text-white">
                  Anti-Fraud & Tepat Sasaran
                </span>
              </div>
              <p className="text-sm text-slate-300 mt-1 max-w-3xl leading-relaxed">
                Modul deteksi dini otomatis untuk menyaring nomor induk kependudukan (NIK) petani yang terdaftar ganda di lebih dari satu Kelompok Tani (Poktan), terdaftar di lebih dari satu Kios Pengecer (PPTS), entri duplikasi data, dan alokasi luas lahan melebihi 2 Hektar.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-start md:self-auto shrink-0">
            <button
              onClick={handleExportAudit}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs shadow-sm transition"
            >
              <Download className="w-4 h-4" />
              <span>Export Laporan Audit (.xlsx)</span>
            </button>
          </div>
        </div>

        {/* Quick Audit Metrics inside Banner */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6 pt-5 border-t border-rose-900/60">
          <div className="bg-rose-900/30 border border-rose-800/40 p-3 rounded-xl">
            <div className="text-xs text-rose-200">Total NIK Terindikasi</div>
            <div className="text-2xl font-black text-white mt-1">{allAnomaliesList.length}</div>
          </div>
          <div className="bg-rose-900/30 border border-rose-800/40 p-3 rounded-xl">
            <div className="text-xs text-rose-200">Multi Poktan (&gt;1)</div>
            <div className="text-2xl font-black text-amber-300 mt-1">{multiPoktanList.length}</div>
          </div>
          <div className="bg-rose-900/30 border border-rose-800/40 p-3 rounded-xl">
            <div className="text-xs text-rose-200">Multi Kios (&gt;1 PPTS)</div>
            <div className="text-2xl font-black text-purple-300 mt-1">{multiKiosList.length}</div>
          </div>
          <div className="bg-rose-900/30 border border-rose-800/40 p-3 rounded-xl">
            <div className="text-xs text-rose-200">Duplikat & Lahan &gt;2 Ha</div>
            <div className="text-2xl font-black text-rose-300 mt-1">
              {duplicateList.length + exceedingLandList.length}
            </div>
          </div>
        </div>
      </div>

      {/* Filter Tabs & Search Bar */}
      <div className="bg-white rounded-xl p-4 sm:p-5 border border-slate-200/80 shadow-xs space-y-4">
        {/* Category Pills */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setSelectedCategory('all_anomalies')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
              selectedCategory === 'all_anomalies'
                ? 'bg-rose-700 text-white shadow-xs'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
            }`}
          >
            <span>Semua Anomali</span>
            <span
              className={`text-[11px] px-1.5 py-0.2 rounded-full ${
                selectedCategory === 'all_anomalies' ? 'bg-rose-900 text-white' : 'bg-slate-200 text-slate-800'
              }`}
            >
              {allAnomaliesList.length}
            </span>
          </button>

          <button
            onClick={() => setSelectedCategory('multi_poktan')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
              selectedCategory === 'multi_poktan'
                ? 'bg-amber-600 text-white shadow-xs'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Terdaftar &gt; 1 Poktan</span>
            <span
              className={`text-[11px] px-1.5 py-0.2 rounded-full ${
                selectedCategory === 'multi_poktan' ? 'bg-amber-800 text-white' : 'bg-slate-200 text-slate-800'
              }`}
            >
              {multiPoktanList.length}
            </span>
          </button>

          <button
            onClick={() => setSelectedCategory('multi_kios')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
              selectedCategory === 'multi_kios'
                ? 'bg-purple-600 text-white shadow-xs'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
            }`}
          >
            <Store className="w-3.5 h-3.5" />
            <span>Terdaftar &gt; 1 Kios Pengecer</span>
            <span
              className={`text-[11px] px-1.5 py-0.2 rounded-full ${
                selectedCategory === 'multi_kios' ? 'bg-purple-800 text-white' : 'bg-slate-200 text-slate-800'
              }`}
            >
              {multiKiosList.length}
            </span>
          </button>

          <button
            onClick={() => setSelectedCategory('duplicate_record')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
              selectedCategory === 'duplicate_record'
                ? 'bg-rose-600 text-white shadow-xs'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
            }`}
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Duplikasi Baris Record</span>
            <span
              className={`text-[11px] px-1.5 py-0.2 rounded-full ${
                selectedCategory === 'duplicate_record' ? 'bg-rose-800 text-white' : 'bg-slate-200 text-slate-800'
              }`}
            >
              {duplicateList.length}
            </span>
          </button>

          <button
            onClick={() => setSelectedCategory('exceeding_land')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
              selectedCategory === 'exceeding_land'
                ? 'bg-orange-600 text-white shadow-xs'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>Luas Lahan &gt; 2 Ha</span>
            <span
              className={`text-[11px] px-1.5 py-0.2 rounded-full ${
                selectedCategory === 'exceeding_land' ? 'bg-orange-800 text-white' : 'bg-slate-200 text-slate-800'
              }`}
            >
              {exceedingLandList.length}
            </span>
          </button>
        </div>

        {/* Search input */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Cari berdasarkan NIK 16 digit, Nama Petani, Nama Poktan, atau Kios Pengecer..."
            className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-rose-500 focus:bg-white transition"
          />
          {searchTerm && (
            <button
              onClick={() => setSearchTerm('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-slate-600"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Main Audit List */}
      {displayedFarmers.length === 0 ? (
        <div className="bg-white rounded-xl p-12 text-center border border-slate-200/80">
          <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto mb-3">
            <CheckCircle className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-slate-800">Tidak Ditemukan Kasus Anomali</h3>
          <p className="text-xs text-slate-500 mt-1">
            {searchTerm
              ? 'Tidak ada data anomali yang sesuai dengan kata kunci pencarian Anda.'
              : 'Semua NIK petani pada kategori ini telah sesuai dengan regulasi dan bersih dari pelanggaran.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {displayedFarmers.map((farmer) => (
            <div
              key={farmer.ktp}
              className="bg-white rounded-xl border border-rose-100 shadow-xs hover:shadow-md transition overflow-hidden"
            >
              <div className="p-5 sm:p-6">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-lg font-extrabold text-slate-900">{farmer.namaPetani}</h3>
                      <span className="font-mono text-xs font-semibold px-2.5 py-1 rounded bg-slate-100 text-slate-700 border border-slate-200">
                        NIK: {farmer.ktp}
                      </span>
                      {farmer.isMultiPoktan && (
                        <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-200 flex items-center gap-1">
                          <Users className="w-3 h-3" />
                          Multi-Poktan ({farmer.poktanList.length})
                        </span>
                      )}
                      {farmer.isMultiKios && (
                        <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-purple-100 text-purple-800 border border-purple-200 flex items-center gap-1">
                          <Store className="w-3 h-3" />
                          Multi-Kios ({farmer.kiosList.length})
                        </span>
                      )}
                      {farmer.isDuplicateEntry && (
                        <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-rose-100 text-rose-800 border border-rose-200 flex items-center gap-1">
                          <Copy className="w-3 h-3" />
                          {farmer.records.length} Baris Duplikat
                        </span>
                      )}
                      {farmer.isExceedingMaxLand && (
                        <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-orange-100 text-orange-800 border border-orange-200 flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3" />
                          Lahan &gt; 2 Ha ({farmer.maxLuasLahanMT.toFixed(2)} Ha)
                        </span>
                      )}
                    </div>

                    <div className="text-xs text-slate-500 mt-2 flex flex-wrap gap-x-4 gap-y-1">
                      <span>Ibu Kandung: <strong className="text-slate-700">{farmer.namaIbuKandung || '-'}</strong></span>
                      <span>Alamat: <strong className="text-slate-700">{farmer.alamat || '-'}</strong></span>
                      <span>Desa: <strong className="text-slate-700">{farmer.desaList.join(', ')}</strong></span>
                      <span>Subsektor: <strong className="text-slate-700">{farmer.subsektor}</strong></span>
                    </div>
                  </div>

                  {/* Actions for this farmer */}
                  <div className="flex items-center gap-2 self-start lg:self-auto shrink-0">
                    <button
                      onClick={() => setInspectingFarmer(farmer)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold transition border border-rose-200"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Bandingkan {farmer.records.length} Baris Data</span>
                    </button>
                    <button
                      onClick={() => onSelectFarmer(farmer)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition shadow-xs"
                    >
                      <span>Lihat Profil & Rekap</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Audit Analysis Details */}
                <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-4">
                  {/* Poktan Breakdown */}
                  <div className="p-3 rounded-lg bg-amber-50/50 border border-amber-200/60">
                    <div className="flex items-center justify-between text-xs font-bold text-amber-900 mb-1.5">
                      <span className="flex items-center gap-1">
                        <Users className="w-3.5 h-3.5 text-amber-700" />
                        Kelompok Tani (Poktan)
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-amber-200 text-amber-900 text-[10px]">
                        {farmer.poktanList.length} Terdaftar
                      </span>
                    </div>
                    <ul className="text-xs text-amber-950 space-y-1">
                      {farmer.poktanList.map((pok, i) => (
                        <li key={i} className="flex items-start gap-1 font-medium">
                          <span className="text-amber-500 font-bold">&bull;</span>
                          <span>{pok}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Kios Pengecer Breakdown */}
                  <div className="p-3 rounded-lg bg-purple-50/50 border border-purple-200/60">
                    <div className="flex items-center justify-between text-xs font-bold text-purple-900 mb-1.5">
                      <span className="flex items-center gap-1">
                        <Store className="w-3.5 h-3.5 text-purple-700" />
                        Kios Pengecer Resmi (PPTS)
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-purple-200 text-purple-900 text-[10px]">
                        {farmer.kiosList.length} Terdaftar
                      </span>
                    </div>
                    <ul className="text-xs text-purple-950 space-y-1">
                      {farmer.kiosList.map((k, i) => (
                        <li key={i} className="flex items-start gap-1 font-medium">
                          <span className="text-purple-500 font-bold">&bull;</span>
                          <span>
                            {k.nama} <span className="text-[10px] text-purple-600">({k.kode})</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Total Alokasi Summary */}
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                    <div className="flex items-center justify-between text-xs font-bold text-slate-800 mb-1.5">
                      <span>Total Alokasi 1 Tahun</span>
                      <span className="font-extrabold text-emerald-700">
                        {formatKg(farmer.grandTotalPupuk1Tahun)} Kg
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-600 space-y-0.5">
                      <div className="flex justify-between">
                        <span>Urea:</span>
                        <span className="font-semibold text-slate-800">{formatKg(farmer.totalUrea1Tahun)} Kg</span>
                      </div>
                      <div className="flex justify-between">
                        <span>NPK + Formula:</span>
                        <span className="font-semibold text-slate-800">
                          {formatKg(farmer.totalNpk1Tahun + farmer.totalNpkFormula1Tahun)} Kg
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>Organik & ZA:</span>
                        <span className="font-semibold text-slate-800">
                          {formatKg(farmer.totalOrganik1Tahun + farmer.totalZa1Tahun)} Kg
                        </span>
                      </div>
                      <div className="flex justify-between pt-1 border-t border-slate-200 text-rose-700 font-medium">
                        <span>Luas Terdaftar:</span>
                        <span>Maks {formatHa(farmer.maxLuasLahanMT)} Ha</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Specific Warning Reasons */}
                <div className="mt-3 p-2.5 rounded-lg bg-rose-50 border border-rose-200 flex items-start gap-2">
                  <Info className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <div className="text-xs text-rose-900">
                    <strong>Catatan Hasil Audit: </strong>
                    {farmer.anomalyReasons.join(' &bull; ')}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Comparison Inspection Modal */}
      {inspectingFarmer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-5xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
            {/* Modal Header */}
            <div className="p-5 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded text-xs font-bold bg-rose-600 text-white">
                    Inspeksi Discrepancy Data
                  </span>
                  <h3 className="text-lg font-bold text-white">
                    Perbandingan Baris Data: {inspectingFarmer.namaPetani}
                  </h3>
                </div>
                <p className="text-xs text-slate-300 mt-1">
                  Nomor Induk Kependudukan (NIK): <strong className="text-white font-mono">{inspectingFarmer.ktp}</strong> &bull; Ditemukan {inspectingFarmer.records.length} baris data terkait
                </p>
              </div>
              <button
                onClick={() => setInspectingFarmer(null)}
                className="w-8 h-8 rounded-lg bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body: Side by side comparison table */}
            <div className="p-6 overflow-y-auto space-y-4">
              <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-xs text-amber-900">
                <strong>Panduan Audit:</strong> Periksa perbedaan nama Poktan, Kios Pengecer, dan kuota alokasi pupuk di bawah ini. Jika terjadi duplikasi input, salah satu baris harus dibatalkan agar subsidi pupuk tidak teralokasi dobel.
              </div>

              <div className="border border-slate-200 rounded-xl overflow-x-auto shadow-xs">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200 uppercase">
                    <tr>
                      <th className="p-3"># Baris</th>
                      <th className="p-3">Nama Kelompok Tani (Poktan)</th>
                      <th className="p-3">Nama Kios Pengecer (PPTS)</th>
                      <th className="p-3">Kode Desa</th>
                      <th className="p-3">Penyuluh</th>
                      <th className="p-3 text-center">Komoditas &amp; Luas MT1</th>
                      <th className="p-3 text-center">Komoditas &amp; Luas MT2</th>
                      <th className="p-3 text-center">Komoditas &amp; Luas MT3</th>
                      <th className="p-3 text-right">Total Urea (Kg)</th>
                      <th className="p-3 text-right">Total NPK (Kg)</th>
                      <th className="p-3 text-right font-black">Grand Total (Kg)</th>
                      <th className="p-3 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {inspectingFarmer.records.map((r, idx) => {
                      const totalUreaRow =
                        Number(r.pupukUreaMT1 || 0) +
                        Number(r.pupukUreaMT2 || 0) +
                        Number(r.pupukUreaMT3 || 0);
                      const totalNpkRow =
                        Number(r.pupukNpkMT1 || 0) +
                        Number(r.pupukNpkMT2 || 0) +
                        Number(r.pupukNpkMT3 || 0);
                      const grandTotalRow =
                        totalUreaRow +
                        totalNpkRow +
                        (Number(r.pupukNpkFormulaMT1 || 0) +
                          Number(r.pupukNpkFormulaMT2 || 0) +
                          Number(r.pupukNpkFormulaMT3 || 0)) +
                        (Number(r.pupukOrganikMT1 || 0) +
                          Number(r.pupukOrganikMT2 || 0) +
                          Number(r.pupukOrganikMT3 || 0)) +
                        (Number(r.pupukZaMT1 || 0) +
                          Number(r.pupukZaMT2 || 0) +
                          Number(r.pupukZaMT3 || 0));

                      return (
                        <tr key={r.id || idx} className="hover:bg-slate-50">
                          <td className="p-3 font-bold text-slate-600">Baris #{idx + 1}</td>
                          <td className="p-3 font-semibold text-amber-900 bg-amber-50/40">
                            {r.namaPoktan}
                          </td>
                          <td className="p-3 bg-purple-50/40">
                            <div className="font-bold text-slate-900">{resolveKiosName(r.kodeKios, r.namaKios)}</div>
                            {r.kodeKios && (
                              <div className="text-[10px] font-mono text-purple-700">Kode: {r.kodeKios}</div>
                            )}
                          </td>
                          <td className="p-3 text-slate-600">{r.kodeDesa}</td>
                          <td className="p-3 text-slate-600">{r.namaPenyuluh}</td>
                          <td className="p-3 text-center">
                            <span className="font-semibold">{r.komoditasMT1 || '-'}</span> ({r.luasLahanMT1 || 0} Ha)
                          </td>
                          <td className="p-3 text-center">
                            <span className="font-semibold">{r.komoditasMT2 || '-'}</span> ({r.luasLahanMT2 || 0} Ha)
                          </td>
                          <td className="p-3 text-center">
                            <span className="font-semibold">{r.komoditasMT3 || '-'}</span> ({r.luasLahanMT3 || 0} Ha)
                          </td>
                          <td className="p-3 text-right font-bold text-blue-700">
                            {formatKg(totalUreaRow)}
                          </td>
                          <td className="p-3 text-right font-bold text-emerald-700">
                            {formatKg(totalNpkRow)}
                          </td>
                          <td className="p-3 text-right font-black text-slate-900 bg-slate-50/60">
                            {formatKg(grandTotalRow)}
                          </td>
                          <td className="p-3 text-center">
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-800">
                              {r.statusVerifikasi || 'Perlu Tinjauan'}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
              <span className="text-xs text-slate-500">
                Pemeriksaan berpedoman pada Peraturan Menteri Pertanian tentang Alokasi dan HET Pupuk Bersubsidi.
              </span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setInspectingFarmer(null)}
                  className="px-4 py-2 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-semibold"
                >
                  Tutup
                </button>
                <button
                  onClick={() => {
                    const target = inspectingFarmer;
                    setInspectingFarmer(null);
                    onSelectFarmer(target);
                  }}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-xs"
                >
                  Buka Kartu Alokasi Petani
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
