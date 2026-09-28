import React, { useState, useMemo, useRef } from 'react';
import {
  Search,
  User,
  CreditCard,
  Building,
  Store,
  MapPin,
  Calendar,
  Layers,
  Sprout,
  Printer,
  FileCheck,
  ShieldAlert,
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Download,
  Users,
} from 'lucide-react';
import { FarmerAggregated } from '../types/fertilizer';
import { formatKg, formatHa } from '../utils/analytics';
import { resolveKiosName } from '../utils/kiosUtils';

interface ByNameByNikProps {
  farmers: FarmerAggregated[];
  selectedFarmer: FarmerAggregated | null;
  onSelectFarmer: (farmer: FarmerAggregated) => void;
}

export const ByNameByNik: React.FC<ByNameByNikProps> = ({
  farmers,
  selectedFarmer,
  onSelectFarmer,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterAnomalyOnly, setFilterAnomalyOnly] = useState(false);
  const printRef = useRef<HTMLDivElement>(null);

  // Filtered farmers list
  const filteredList = useMemo(() => {
    let list = farmers;
    if (filterAnomalyOnly) {
      list = list.filter(
        (f) => f.isMultiPoktan || f.isMultiKios || f.isDuplicateEntry || f.isExceedingMaxLand
      );
    }
    if (!searchQuery.trim()) return list;

    const q = searchQuery.toLowerCase().trim();
    return list.filter(
      (f) =>
        f.ktp.toLowerCase().includes(q) ||
        f.namaPetani.toLowerCase().includes(q) ||
        (f.namaIbuKandung && f.namaIbuKandung.toLowerCase().includes(q)) ||
        f.poktanList.some((p) => p.toLowerCase().includes(q)) ||
        f.kiosList.some((k) => k.nama.toLowerCase().includes(q) || k.kode.toLowerCase().includes(q)) ||
        f.desaList.some((d) => d.toLowerCase().includes(q))
    );
  }, [farmers, searchQuery, filterAnomalyOnly]);

  // Current active farmer (fallback to first if none selected)
  const activeFarmer = useMemo(() => {
    if (selectedFarmer) return selectedFarmer;
    if (filteredList.length > 0) return filteredList[0];
    return null;
  }, [selectedFarmer, filteredList]);

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-6">
      {/* Top Search & Filter Bar */}
      <div className="bg-white rounded-xl p-4 sm:p-5 border border-slate-200/80 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
          <div>
            <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
              <User className="w-5 h-5 text-emerald-600" />
              Identifikasi Petani: By Name By NIK
            </h2>
            <p className="text-xs text-slate-500">
              Pencarian instan profil petani, verifikasi keanggotaan Poktan, Kios Pengecer, dan rincian alokasi MT1, MT2, MT3.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setFilterAnomalyOnly(!filterAnomalyOnly)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition border ${
                filterAnomalyOnly
                  ? 'bg-rose-50 border-rose-300 text-rose-700'
                  : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
              }`}
            >
              Hanya NIK Anomali
            </button>
            <span className="text-xs text-slate-400">
              Menampilkan {filteredList.length} dari {farmers.length} NIK
            </span>
          </div>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari berdasarkan NIK 16 digit, Nama Petani, Nama Ibu Kandung, Desa, atau Kios..."
            className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:bg-white transition"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-slate-600"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Main Two-Column Layout: Farmer List on Left, Detailed Dossier on Right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left List: Farmers selector (4 cols) */}
        <div className="lg:col-span-4 space-y-2 max-h-[800px] overflow-y-auto pr-1">
          {filteredList.length === 0 ? (
            <div className="bg-white rounded-xl p-8 text-center border border-slate-200 text-xs text-slate-500">
              Tidak ada petani yang cocok dengan pencarian Anda.
            </div>
          ) : (
            filteredList.map((farmer) => {
              const isSelected = activeFarmer?.ktp === farmer.ktp;
              const hasAnomaly =
                farmer.isMultiPoktan ||
                farmer.isMultiKios ||
                farmer.isDuplicateEntry ||
                farmer.isExceedingMaxLand;

              return (
                <div
                  key={farmer.ktp}
                  onClick={() => onSelectFarmer(farmer)}
                  className={`p-3.5 rounded-xl border cursor-pointer transition flex items-start justify-between gap-3 ${
                    isSelected
                      ? 'bg-emerald-50 border-emerald-500 shadow-sm ring-1 ring-emerald-500'
                      : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/70'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-extrabold text-xs sm:text-sm text-slate-900 truncate">
                        {farmer.namaPetani}
                      </span>
                      {hasAnomaly && (
                        <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" title="Ada catatan anomali"></span>
                      )}
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 mt-0.5">{farmer.ktp}</div>
                    <div className="text-[11px] text-slate-600 mt-1 truncate">
                      {farmer.poktanList[0] || 'Tanpa Poktan'} &bull; {farmer.desaList[0] || 'Desa'}
                    </div>

                    <div className="mt-2 flex flex-wrap gap-1">
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-semibold">
                        {farmer.poktanList.length} Poktan
                      </span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-teal-100 text-teal-800 font-semibold">
                        {farmer.kiosList.length} Kios
                      </span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold">
                        {formatKg(farmer.grandTotalPupuk1Tahun)} Kg
                      </span>
                    </div>
                  </div>

                  <ChevronRight
                    className={`w-4 h-4 shrink-0 mt-1 ${
                      isSelected ? 'text-emerald-600' : 'text-slate-300'
                    }`}
                  />
                </div>
              );
            })
          )}
        </div>

        {/* Right Detail: Full Farmer Dossier Card (8 cols) */}
        <div className="lg:col-span-8">
          {activeFarmer ? (
            <div
              ref={printRef}
              className="bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden"
            >
              {/* Dossier Header Banner */}
              <div className="bg-gradient-to-r from-emerald-800 via-teal-800 to-emerald-900 text-white p-6">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div>
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-700/80 border border-emerald-500/40 text-emerald-100 mb-2">
                      <FileCheck className="w-3.5 h-3.5 text-emerald-300" />
                      KARTU ALOKASI PUPUK BERSUBSIDI (e-RDKK)
                    </div>
                    <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
                      {activeFarmer.namaPetani}
                    </h1>
                    <div className="flex items-center gap-3 mt-1.5 text-xs text-emerald-100 font-mono">
                      <span>NIK: {activeFarmer.ktp}</span>
                      <span>&bull;</span>
                      <span>Subsektor: {activeFarmer.subsektor}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 self-start sm:self-auto shrink-0 print:hidden">
                    <button
                      onClick={handlePrint}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold backdrop-blur-xs transition border border-white/20"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Cetak Kartu Petani</span>
                    </button>
                  </div>
                </div>

                {/* Identity Summary Badges */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-5 pt-4 border-t border-emerald-700/60 text-xs">
                  <div>
                    <div className="text-emerald-300/80 text-[11px]">Nama Ibu Kandung</div>
                    <div className="font-semibold text-white mt-0.5 truncate">
                      {activeFarmer.namaIbuKandung || '-'}
                    </div>
                  </div>
                  <div>
                    <div className="text-emerald-300/80 text-[11px]">Tempat / Tgl Lahir</div>
                    <div className="font-semibold text-white mt-0.5 truncate">
                      {activeFarmer.tempatLahir ? `${activeFarmer.tempatLahir}, ${activeFarmer.tanggalLahir}` : '-'}
                    </div>
                  </div>
                  <div>
                    <div className="text-emerald-300/80 text-[11px]">Desa & Alamat</div>
                    <div className="font-semibold text-white mt-0.5 truncate">
                      {activeFarmer.desaList[0] || '-'}
                    </div>
                  </div>
                  <div>
                    <div className="text-emerald-300/80 text-[11px]">Total Kuota 1 Tahun</div>
                    <div className="font-extrabold text-amber-300 mt-0.5">
                      {formatKg(activeFarmer.grandTotalPupuk1Tahun)} Kg
                    </div>
                  </div>
                </div>
              </div>

              {/* Status Compliance Bar */}
              <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-700">Hasil Audit & Validasi:</span>
                  {activeFarmer.anomalyReasons.length > 0 ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-100 text-rose-800">
                      <AlertCircle className="w-3.5 h-3.5" />
                      Perlu Tinjauan ({activeFarmer.anomalyReasons.length} Catatan)
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Data Bersih & Valid (Tepat Sasaran)
                    </span>
                  )}
                </div>

                <div className="text-xs text-slate-500">
                  Total {activeFarmer.records.length} Baris Entri Database
                </div>
              </div>

              {/* Warning box if anomalies exist */}
              {activeFarmer.anomalyReasons.length > 0 && (
                <div className="m-6 mb-0 p-3.5 rounded-xl bg-rose-50 border border-rose-200">
                  <div className="text-xs font-bold text-rose-900 mb-1 flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4 text-rose-600" />
                    Peringatan Deteksi Dini:
                  </div>
                  <ul className="text-xs text-rose-800 space-y-0.5 pl-5 list-disc">
                    {activeFarmer.anomalyReasons.map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Association Cards: Poktan & Kios Pengecer Identification */}
              <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Poktan Card */}
                <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/50">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <Users className="w-4 h-4 text-emerald-700" />
                      <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                        Nama Kelompok Tani (Poktan) Terdaftar
                      </h4>
                    </div>
                    <span
                      className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                        activeFarmer.isMultiPoktan
                          ? 'bg-amber-100 text-amber-800 border border-amber-300'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {activeFarmer.poktanList.length} Poktan
                    </span>
                  </div>

                  <div className="space-y-1.5 mt-2">
                    {activeFarmer.poktanList.map((pok, idx) => (
                      <div
                        key={idx}
                        className="p-2.5 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-800 flex items-center justify-between"
                      >
                        <span>{pok}</span>
                        <span className="text-[10px] text-slate-400 font-mono">POKTAN #{idx + 1}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Kios Pengecer Card */}
                <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/50">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <Store className="w-4 h-4 text-purple-700" />
                      <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                        Nama Kios Pengecer (PPTS) Resmi
                      </h4>
                    </div>
                    <span
                      className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                        activeFarmer.isMultiKios
                          ? 'bg-purple-100 text-purple-800 border border-purple-300'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {activeFarmer.kiosList.length} Kios PPTS
                    </span>
                  </div>

                    <div className="space-y-1.5 mt-2">
                      {activeFarmer.kiosList.map((kios, idx) => (
                        <div
                          key={idx}
                          className="p-2.5 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-800 flex items-center justify-between"
                        >
                          <span className="truncate font-bold text-slate-900">{resolveKiosName(kios.kode, kios.nama)}</span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 font-mono font-bold">
                            Kode: {kios.kode}
                          </span>
                        </div>
                      ))}
                    </div>
                </div>
              </div>

              {/* Comprehensive Breakdown Table: MT1, MT2, MT3 & Total 1 Tahun */}
              <div className="p-6 pt-0">
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Rincian Alokasi per Musim Tanam (MT) & Total 1 Tahun
                    </h3>
                    <p className="text-xs text-slate-500">
                      Rekap alokasi pupuk bersubsidi per jenis pupuk: Urea, NPK, NPK Formula, Organik, dan ZA
                    </p>
                  </div>
                  <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg">
                    Maks Lahan: {formatHa(activeFarmer.maxLuasLahanMT)} Ha
                  </span>
                </div>

                <div className="border border-slate-200 rounded-xl overflow-x-auto shadow-xs">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-100/90 text-slate-700 font-extrabold uppercase border-b border-slate-200">
                      <tr>
                        <th className="p-3">Musim Tanam</th>
                        <th className="p-3">Komoditas</th>
                        <th className="p-3 text-right">Luas Lahan (Ha)</th>
                        <th className="p-3 text-right">Urea (Kg)</th>
                        <th className="p-3 text-right">NPK (Kg)</th>
                        <th className="p-3 text-right">NPK Formula (Kg)</th>
                        <th className="p-3 text-right">Organik (Kg)</th>
                        <th className="p-3 text-right">ZA (Kg)</th>
                        <th className="p-3 text-right bg-emerald-50 text-emerald-900">Total MT (Kg)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {/* MT1 */}
                      <tr className="hover:bg-slate-50">
                        <td className="p-3 font-bold text-slate-900 flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                          MT1 (Musim Rendeng)
                        </td>
                        <td className="p-3 font-semibold text-slate-700">
                          {activeFarmer.records[0]?.komoditasMT1 || '-'}
                        </td>
                        <td className="p-3 text-right font-medium">{formatHa(activeFarmer.totalLuasLahanMT1)}</td>
                        <td className="p-3 text-right font-medium text-blue-700">{formatKg(activeFarmer.ureaMT1)}</td>
                        <td className="p-3 text-right font-medium text-emerald-700">{formatKg(activeFarmer.npkMT1)}</td>
                        <td className="p-3 text-right font-medium text-teal-700">{formatKg(activeFarmer.npkFormulaMT1)}</td>
                        <td className="p-3 text-right font-medium text-amber-700">{formatKg(activeFarmer.organikMT1)}</td>
                        <td className="p-3 text-right font-medium text-indigo-700">{formatKg(activeFarmer.zaMT1)}</td>
                        <td className="p-3 text-right font-extrabold text-emerald-900 bg-emerald-50/60">
                          {formatKg(activeFarmer.totalMT1)}
                        </td>
                      </tr>

                      {/* MT2 */}
                      <tr className="hover:bg-slate-50">
                        <td className="p-3 font-bold text-slate-900 flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-teal-500"></span>
                          MT2 (Musim Gadu I)
                        </td>
                        <td className="p-3 font-semibold text-slate-700">
                          {activeFarmer.records[0]?.komoditasMT2 || '-'}
                        </td>
                        <td className="p-3 text-right font-medium">{formatHa(activeFarmer.totalLuasLahanMT2)}</td>
                        <td className="p-3 text-right font-medium text-blue-700">{formatKg(activeFarmer.ureaMT2)}</td>
                        <td className="p-3 text-right font-medium text-emerald-700">{formatKg(activeFarmer.npkMT2)}</td>
                        <td className="p-3 text-right font-medium text-teal-700">{formatKg(activeFarmer.npkFormulaMT2)}</td>
                        <td className="p-3 text-right font-medium text-amber-700">{formatKg(activeFarmer.organikMT2)}</td>
                        <td className="p-3 text-right font-medium text-indigo-700">{formatKg(activeFarmer.zaMT2)}</td>
                        <td className="p-3 text-right font-extrabold text-emerald-900 bg-emerald-50/60">
                          {formatKg(activeFarmer.totalMT2)}
                        </td>
                      </tr>

                      {/* MT3 */}
                      <tr className="hover:bg-slate-50">
                        <td className="p-3 font-bold text-slate-900 flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-amber-500"></span>
                          MT3 (Musim Gadu II / Palawija)
                        </td>
                        <td className="p-3 font-semibold text-slate-700">
                          {activeFarmer.records[0]?.komoditasMT3 || '-'}
                        </td>
                        <td className="p-3 text-right font-medium">{formatHa(activeFarmer.totalLuasLahanMT3)}</td>
                        <td className="p-3 text-right font-medium text-blue-700">{formatKg(activeFarmer.ureaMT3)}</td>
                        <td className="p-3 text-right font-medium text-emerald-700">{formatKg(activeFarmer.npkMT3)}</td>
                        <td className="p-3 text-right font-medium text-teal-700">{formatKg(activeFarmer.npkFormulaMT3)}</td>
                        <td className="p-3 text-right font-medium text-amber-700">{formatKg(activeFarmer.organikMT3)}</td>
                        <td className="p-3 text-right font-medium text-indigo-700">{formatKg(activeFarmer.zaMT3)}</td>
                        <td className="p-3 text-right font-extrabold text-emerald-900 bg-emerald-50/60">
                          {formatKg(activeFarmer.totalMT3)}
                        </td>
                      </tr>

                      {/* TOTAL 1 TAHUN */}
                      <tr className="bg-emerald-100/70 font-extrabold text-slate-900 border-t-2 border-emerald-300">
                        <td className="p-3 text-emerald-950 uppercase tracking-wider">
                          TOTAL 1 TAHUN (3 MT)
                        </td>
                        <td className="p-3 text-emerald-950 font-bold">
                          {activeFarmer.komoditasList.join(', ') || '-'}
                        </td>
                        <td className="p-3 text-right text-emerald-950">
                          {formatHa(activeFarmer.maxLuasLahanMT)} Ha
                        </td>
                        <td className="p-3 text-right text-blue-900">
                          {formatKg(activeFarmer.totalUrea1Tahun)}
                        </td>
                        <td className="p-3 text-right text-emerald-900">
                          {formatKg(activeFarmer.totalNpk1Tahun)}
                        </td>
                        <td className="p-3 text-right text-teal-900">
                          {formatKg(activeFarmer.totalNpkFormula1Tahun)}
                        </td>
                        <td className="p-3 text-right text-amber-900">
                          {formatKg(activeFarmer.totalOrganik1Tahun)}
                        </td>
                        <td className="p-3 text-right text-indigo-900">
                          {formatKg(activeFarmer.totalZa1Tahun)}
                        </td>
                        <td className="p-3 text-right text-emerald-950 bg-emerald-200/80 text-sm">
                          {formatKg(activeFarmer.grandTotalPupuk1Tahun)} Kg
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Visual Ratio of Fertilizers for this Farmer */}
                <div className="mt-4 p-4 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-xs font-bold text-slate-700 mb-2">Komposisi Pupuk 1 Tahun Petani:</div>
                  <div className="flex items-center gap-1 h-3 rounded-full overflow-hidden bg-slate-200">
                    {activeFarmer.grandTotalPupuk1Tahun > 0 && (
                      <>
                        <div
                          style={{
                            width: `${(activeFarmer.totalUrea1Tahun / activeFarmer.grandTotalPupuk1Tahun) * 100}%`,
                          }}
                          className="bg-blue-600 h-full"
                          title={`Urea: ${formatKg(activeFarmer.totalUrea1Tahun)} Kg`}
                        ></div>
                        <div
                          style={{
                            width: `${(activeFarmer.totalNpk1Tahun / activeFarmer.grandTotalPupuk1Tahun) * 100}%`,
                          }}
                          className="bg-emerald-600 h-full"
                          title={`NPK: ${formatKg(activeFarmer.totalNpk1Tahun)} Kg`}
                        ></div>
                        <div
                          style={{
                            width: `${(activeFarmer.totalNpkFormula1Tahun / activeFarmer.grandTotalPupuk1Tahun) * 100}%`,
                          }}
                          className="bg-teal-600 h-full"
                          title={`NPK Formula: ${formatKg(activeFarmer.totalNpkFormula1Tahun)} Kg`}
                        ></div>
                        <div
                          style={{
                            width: `${(activeFarmer.totalOrganik1Tahun / activeFarmer.grandTotalPupuk1Tahun) * 100}%`,
                          }}
                          className="bg-amber-600 h-full"
                          title={`Organik: ${formatKg(activeFarmer.totalOrganik1Tahun)} Kg`}
                        ></div>
                        <div
                          style={{
                            width: `${(activeFarmer.totalZa1Tahun / activeFarmer.grandTotalPupuk1Tahun) * 100}%`,
                          }}
                          className="bg-indigo-600 h-full"
                          title={`ZA: ${formatKg(activeFarmer.totalZa1Tahun)} Kg`}
                        ></div>
                      </>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 mt-2">
                    <span className="flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-full bg-blue-600"></span> Urea (
                      {formatKg(activeFarmer.totalUrea1Tahun)} Kg)
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-600"></span> NPK (
                      {formatKg(activeFarmer.totalNpk1Tahun)} Kg)
                    </span>
                    {activeFarmer.totalNpkFormula1Tahun > 0 && (
                      <span className="flex items-center gap-1">
                        <span className="w-2.5 h-2.5 rounded-full bg-teal-600"></span> NPK Formula (
                        {formatKg(activeFarmer.totalNpkFormula1Tahun)} Kg)
                      </span>
                    )}
                    <span className="flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-full bg-amber-600"></span> Organik (
                      {formatKg(activeFarmer.totalOrganik1Tahun)} Kg)
                    </span>
                    {activeFarmer.totalZa1Tahun > 0 && (
                      <span className="flex items-center gap-1">
                        <span className="w-2.5 h-2.5 rounded-full bg-indigo-600"></span> ZA (
                        {formatKg(activeFarmer.totalZa1Tahun)} Kg)
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-white rounded-2xl p-12 text-center border border-slate-200">
              Pilih petani dari daftar di sebelah kiri untuk melihat profil lengkap.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
