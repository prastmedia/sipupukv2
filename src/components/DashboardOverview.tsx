import React from 'react';
import {
  Users,
  ShieldAlert,
  Layers,
  Sprout,
  ArrowRight,
  AlertTriangle,
  CheckCircle2,
  TrendingUp,
  MapPin,
  Store,
  FileCheck,
} from 'lucide-react';
import { FarmerAggregated, PetaniRecord, ActiveTab } from '../types/fertilizer';
import { formatKg, formatHa, aggregateCommodities } from '../utils/analytics';

interface DashboardOverviewProps {
  records: PetaniRecord[];
  farmers: FarmerAggregated[];
  stats: {
    totalRecords: number;
    totalPetani: number;
    multiPoktanCount: number;
    multiKiosCount: number;
    duplicateRecordCount: number;
    exceedingLandCount: number;
    totalUrea: number;
    totalNpk: number;
    totalNpkFormula: number;
    totalOrganik: number;
    totalZa: number;
    grandTotalPupuk: number;
    totalLuasLahanHa: number;
  };
  onNavigateTab: (tab: ActiveTab) => void;
  onSelectFarmer: (farmer: FarmerAggregated) => void;
}

export const DashboardOverview: React.FC<DashboardOverviewProps> = ({
  records,
  farmers,
  stats,
  onNavigateTab,
  onSelectFarmer,
}) => {
  const commodities = aggregateCommodities(records);
  const totalAnomalies =
    stats.multiPoktanCount +
    stats.multiKiosCount +
    stats.duplicateRecordCount +
    stats.exceedingLandCount;

  // MT comparisons detailed
  const detailedMtTotals = records.reduce(
    (acc, r) => {
      const u1 = Number(r.pupukUreaMT1) || 0;
      const n1 = Number(r.pupukNpkMT1) || 0;
      const nf1 = Number(r.pupukNpkFormulaMT1) || 0;
      const o1 = Number(r.pupukOrganikMT1) || 0;
      const z1 = Number(r.pupukZaMT1) || 0;
      const l1 = Number(r.luasLahanMT1) || 0;

      const u2 = Number(r.pupukUreaMT2) || 0;
      const n2 = Number(r.pupukNpkMT2) || 0;
      const nf2 = Number(r.pupukNpkFormulaMT2) || 0;
      const o2 = Number(r.pupukOrganikMT2) || 0;
      const z2 = Number(r.pupukZaMT2) || 0;
      const l2 = Number(r.luasLahanMT2) || 0;

      const u3 = Number(r.pupukUreaMT3) || 0;
      const n3 = Number(r.pupukNpkMT3) || 0;
      const nf3 = Number(r.pupukNpkFormulaMT3) || 0;
      const o3 = Number(r.pupukOrganikMT3) || 0;
      const z3 = Number(r.pupukZaMT3) || 0;
      const l3 = Number(r.luasLahanMT3) || 0;

      acc.mt1.urea += u1;
      acc.mt1.npk += n1;
      acc.mt1.npkFormula += nf1;
      acc.mt1.organik += o1;
      acc.mt1.za += z1;
      acc.mt1.lahan += l1;
      acc.mt1.pupuk += u1 + n1 + nf1 + o1 + z1;

      acc.mt2.urea += u2;
      acc.mt2.npk += n2;
      acc.mt2.npkFormula += nf2;
      acc.mt2.organik += o2;
      acc.mt2.za += z2;
      acc.mt2.lahan += l2;
      acc.mt2.pupuk += u2 + n2 + nf2 + o2 + z2;

      acc.mt3.urea += u3;
      acc.mt3.npk += n3;
      acc.mt3.npkFormula += nf3;
      acc.mt3.organik += o3;
      acc.mt3.za += z3;
      acc.mt3.lahan += l3;
      acc.mt3.pupuk += u3 + n3 + nf3 + o3 + z3;

      return acc;
    },
    {
      mt1: { urea: 0, npk: 0, npkFormula: 0, organik: 0, za: 0, pupuk: 0, lahan: 0 },
      mt2: { urea: 0, npk: 0, npkFormula: 0, organik: 0, za: 0, pupuk: 0, lahan: 0 },
      mt3: { urea: 0, npk: 0, npkFormula: 0, organik: 0, za: 0, pupuk: 0, lahan: 0 },
    }
  );

  const mtTotals = {
    mt1: { pupuk: detailedMtTotals.mt1.pupuk, lahan: detailedMtTotals.mt1.lahan },
    mt2: { pupuk: detailedMtTotals.mt2.pupuk, lahan: detailedMtTotals.mt2.lahan },
    mt3: { pupuk: detailedMtTotals.mt3.pupuk, lahan: detailedMtTotals.mt3.lahan },
  };

  const anomalyFarmers = farmers.filter(
    (f) => f.isMultiPoktan || f.isMultiKios || f.isDuplicateEntry || f.isExceedingMaxLand
  );

  const fertilizerCards = [
    {
      nama: 'Pupuk Urea',
      kode: 'Urea (N)',
      total: stats.totalUrea,
      color: 'border-blue-500 bg-blue-50/50 text-blue-900',
      badge: 'bg-blue-100 text-blue-800',
      bar: 'bg-blue-600',
    },
    {
      nama: 'Pupuk NPK',
      kode: 'NPK Phonska',
      total: stats.totalNpk,
      color: 'border-emerald-500 bg-emerald-50/50 text-emerald-900',
      badge: 'bg-emerald-100 text-emerald-800',
      bar: 'bg-emerald-600',
    },
    {
      nama: 'NPK Khusus / Formula',
      kode: 'Kakao/Kopi/Horti',
      total: stats.totalNpkFormula,
      color: 'border-teal-500 bg-teal-50/50 text-teal-900',
      badge: 'bg-teal-100 text-teal-800',
      bar: 'bg-teal-600',
    },
    {
      nama: 'Pupuk Organik',
      kode: 'Petroganik / Kompos',
      total: stats.totalOrganik,
      color: 'border-amber-500 bg-amber-50/50 text-amber-900',
      badge: 'bg-amber-100 text-amber-800',
      bar: 'bg-amber-600',
    },
    {
      nama: 'Pupuk ZA',
      kode: 'ZA (Amonium Sulfat)',
      total: stats.totalZa,
      color: 'border-indigo-500 bg-indigo-50/50 text-indigo-900',
      badge: 'bg-indigo-100 text-indigo-800',
      bar: 'bg-indigo-600',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Early Warning Anomaly Banner */}
      {totalAnomalies > 0 ? (
        <div className="bg-gradient-to-r from-rose-50 via-amber-50 to-orange-50 border-l-4 border-rose-500 p-4 sm:p-5 rounded-xl shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-lg bg-rose-100 text-rose-700 shrink-0">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  Peringatan Integritas Data e-RDKK!
                  <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-rose-600 text-white">
                    {anomalyFarmers.length} NIK Bermasalah
                  </span>
                </h3>
                <p className="text-sm text-slate-600 mt-1">
                  Ditemukan NIK yang terdaftar di lebih dari 1 Poktan ({stats.multiPoktanCount}), multi Kios Pengecer ({stats.multiKiosCount}),
                  duplikasi entri ({stats.duplicateRecordCount}), atau luas lahan melampaui 2 Ha ({stats.exceedingLandCount}).
                </p>
              </div>
            </div>
            <button
              onClick={() => onNavigateTab('audit')}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold shadow-xs transition shrink-0"
            >
              <span>Audit & Verifikasi NIK</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      ) : (
        <div className="bg-emerald-50/80 border border-emerald-200 p-4 rounded-xl flex items-center gap-3">
          <div className="p-2 rounded-lg bg-emerald-100 text-emerald-700">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-sm font-bold text-emerald-900">Data Master Bersih & Terverifikasi</h4>
            <p className="text-xs text-emerald-700">Tidak ada duplikasi NIK, pendaftaran multi-poktan, atau pelanggaran batas kuota subsidi 2 Ha.</p>
          </div>
        </div>
      )}

      {/* Main KPI Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Total Petani */}
        <div className="bg-white rounded-xl p-5 border border-slate-200/80 shadow-xs hover:shadow-md transition">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Total Petani (NIK)</span>
            <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
              <Users className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-extrabold text-slate-900">{stats.totalPetani}</span>
            <span className="text-xs text-slate-500">petani unik</span>
          </div>
          <div className="mt-2 text-xs text-slate-500 flex items-center justify-between border-t border-slate-100 pt-2">
            <span>Total Record Baris:</span>
            <span className="font-semibold text-slate-700">{stats.totalRecords} baris</span>
          </div>
        </div>

        {/* Card 2: Total Alokasi Pupuk 1 Tahun */}
        <div className="bg-white rounded-xl p-5 border border-slate-200/80 shadow-xs hover:shadow-md transition">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Total Pupuk 1 Tahun</span>
            <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <TrendingUp className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-extrabold text-slate-900">{formatKg(stats.grandTotalPupuk)}</span>
            <span className="text-xs text-slate-500">Kg ({(stats.grandTotalPupuk / 1000).toFixed(1)} Ton)</span>
          </div>
          <div className="mt-2 text-xs text-slate-500 flex items-center justify-between border-t border-slate-100 pt-2">
            <span>3 Musim Tanam:</span>
            <span className="font-semibold text-emerald-700">MT1 + MT2 + MT3</span>
          </div>
        </div>

        {/* Card 3: Total Luas Lahan */}
        <div className="bg-white rounded-xl p-5 border border-slate-200/80 shadow-xs hover:shadow-md transition">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Total Luas Lahan</span>
            <div className="w-9 h-9 rounded-lg bg-teal-50 text-teal-600 flex items-center justify-center">
              <Sprout className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-extrabold text-slate-900">{formatHa(stats.totalLuasLahanHa)}</span>
            <span className="text-xs text-slate-500">Hektar (Ha)</span>
          </div>
          <div className="mt-2 text-xs text-slate-500 flex items-center justify-between border-t border-slate-100 pt-2">
            <span>Rerata Luas per Petani:</span>
            <span className="font-semibold text-slate-700">
              {stats.totalPetani > 0 ? (stats.totalLuasLahanHa / stats.totalPetani).toFixed(2) : 0} Ha
            </span>
          </div>
        </div>

        {/* Card 4: Audit Anomali NIK */}
        <div
          onClick={() => onNavigateTab('audit')}
          className={`cursor-pointer rounded-xl p-5 border transition shadow-xs hover:shadow-md ${
            anomalyFarmers.length > 0
              ? 'bg-rose-50/70 border-rose-200 text-rose-950 hover:bg-rose-50'
              : 'bg-white border-slate-200/80 hover:bg-slate-50'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Integritas Data</span>
            <div
              className={`w-9 h-9 rounded-lg flex items-center justify-center ${
                anomalyFarmers.length > 0 ? 'bg-rose-100 text-rose-700' : 'bg-emerald-50 text-emerald-600'
              }`}
            >
              <ShieldAlert className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-extrabold text-rose-600">
              {anomalyFarmers.length}
            </span>
            <span className="text-xs text-rose-700 font-medium">NIK perlu audit</span>
          </div>
          <div className="mt-2 text-xs text-slate-600 flex items-center justify-between border-t border-rose-100 pt-2">
            <span className="text-rose-700 font-semibold">Klik untuk audit &rarr;</span>
            <span className="text-xs text-slate-500">
              {stats.multiPoktanCount} Poktan | {stats.multiKiosCount} Kios
            </span>
          </div>
        </div>
      </div>

      {/* Row: Breakdown per Jenis Pupuk Bersubsidi 1 Tahun */}
      <div className="bg-white rounded-xl p-5 sm:p-6 border border-slate-200/80 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-100 gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900">Rekapitulasi Alokasi Pupuk 1 Tahun (MT1, MT2, MT3)</h3>
            <p className="text-xs text-slate-500">Alokasi kumulatif berdasarkan 5 jenis pupuk bersubsidi sesuai ketetapan e-RDKK</p>
          </div>
          <button
            onClick={() => onNavigateTab('rekapitulasi')}
            className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 flex items-center gap-1 self-start sm:self-auto"
          >
            <span>Lihat Tabel Rekap Detail</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 mt-5">
          {fertilizerCards.map((item, idx) => {
            const percentage = stats.grandTotalPupuk > 0 ? (item.total / stats.grandTotalPupuk) * 100 : 0;
            return (
              <div key={idx} className={`p-4 rounded-xl border ${item.color} flex flex-col justify-between`}>
                <div>
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <span className="text-xs font-bold">{item.nama}</span>
                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${item.badge}`}>
                      {percentage.toFixed(1)}%
                    </span>
                  </div>
                  <div className="text-[11px] opacity-75">{item.kode}</div>
                  <div className="text-xl font-black mt-2">{formatKg(item.total)} <span className="text-xs font-medium">Kg</span></div>
                </div>
                <div className="mt-3">
                  <div className="w-full bg-slate-200/60 rounded-full h-1.5 overflow-hidden">
                    <div className={`h-1.5 rounded-full ${item.bar}`} style={{ width: `${percentage}%` }}></div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Row: Musim Tanam Comparison & Top Commodities */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Musim Tanam Breakdown */}
        <div className="bg-white rounded-xl p-5 border border-slate-200/80 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Layers className="w-4 h-4 text-emerald-600" />
                Alokasi per Musim Tanam (MT)
              </h4>
              <span className="text-[11px] font-semibold text-slate-400">Pola Tanam 1 Tahun</span>
            </div>

            <div className="space-y-4">
              {/* MT1 */}
              <div className="p-3.5 rounded-lg bg-emerald-50/60 border border-emerald-100">
                <div className="flex items-center justify-between text-xs font-semibold text-emerald-950 mb-1">
                  <span>Musim Tanam 1 (MT1 - Rendeng)</span>
                  <span className="font-bold text-emerald-800">{formatKg(mtTotals.mt1.pupuk)} Kg</span>
                </div>
                <div className="text-[11px] text-slate-500 flex justify-between">
                  <span>Luas Lahan Terdaftar:</span>
                  <span className="font-semibold text-slate-700">{formatHa(mtTotals.mt1.lahan)} Ha</span>
                </div>
                <div className="mt-2 w-full bg-emerald-200/70 rounded-full h-2">
                  <div
                    className="bg-emerald-600 h-2 rounded-full"
                    style={{
                      width: `${stats.grandTotalPupuk > 0 ? (mtTotals.mt1.pupuk / stats.grandTotalPupuk) * 100 : 0}%`,
                    }}
                  ></div>
                </div>
              </div>

              {/* MT2 */}
              <div className="p-3.5 rounded-lg bg-teal-50/60 border border-teal-100">
                <div className="flex items-center justify-between text-xs font-semibold text-teal-950 mb-1">
                  <span>Musim Tanam 2 (MT2 - Gadu I)</span>
                  <span className="font-bold text-teal-800">{formatKg(mtTotals.mt2.pupuk)} Kg</span>
                </div>
                <div className="text-[11px] text-slate-500 flex justify-between">
                  <span>Luas Lahan Terdaftar:</span>
                  <span className="font-semibold text-slate-700">{formatHa(mtTotals.mt2.lahan)} Ha</span>
                </div>
                <div className="mt-2 w-full bg-teal-200/70 rounded-full h-2">
                  <div
                    className="bg-teal-600 h-2 rounded-full"
                    style={{
                      width: `${stats.grandTotalPupuk > 0 ? (mtTotals.mt2.pupuk / stats.grandTotalPupuk) * 100 : 0}%`,
                    }}
                  ></div>
                </div>
              </div>

              {/* MT3 */}
              <div className="p-3.5 rounded-lg bg-amber-50/60 border border-amber-100">
                <div className="flex items-center justify-between text-xs font-semibold text-amber-950 mb-1">
                  <span>Musim Tanam 3 (MT3 - Gadu II / Palawija)</span>
                  <span className="font-bold text-amber-800">{formatKg(mtTotals.mt3.pupuk)} Kg</span>
                </div>
                <div className="text-[11px] text-slate-500 flex justify-between">
                  <span>Luas Lahan Terdaftar:</span>
                  <span className="font-semibold text-slate-700">{formatHa(mtTotals.mt3.lahan)} Ha</span>
                </div>
                <div className="mt-2 w-full bg-amber-200/70 rounded-full h-2">
                  <div
                    className="bg-amber-600 h-2 rounded-full"
                    style={{
                      width: `${stats.grandTotalPupuk > 0 ? (mtTotals.mt3.pupuk / stats.grandTotalPupuk) * 100 : 0}%`,
                    }}
                  ></div>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 text-xs text-slate-500">
            Total distribusi pupuk bersubsidi dialokasikan merata per siklus kalender tanam.
          </div>
        </div>

        {/* Top Commodities Distribution */}
        <div className="bg-white rounded-xl p-5 border border-slate-200/80 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Sprout className="w-4 h-4 text-emerald-600" />
                Alokasi Berdasarkan Komoditas
              </h4>
              <span className="text-[11px] font-semibold text-slate-400">9 Komoditas Prioritas</span>
            </div>

            <div className="space-y-3">
              {commodities.slice(0, 5).map((com, idx) => (
                <div key={idx} className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                  <div>
                    <div className="text-xs font-bold text-slate-800">{com.komoditas}</div>
                    <div className="text-[10px] text-slate-500">
                      {com.subsektor} &bull; {com.totalPetani} Petani
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-xs font-extrabold text-emerald-700">{formatKg(com.totalPupukKg)} Kg</div>
                    <div className="text-[10px] text-slate-500">{formatHa(com.totalLuasHa)} Ha</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <button
            onClick={() => onNavigateTab('rekapitulasi')}
            className="mt-4 pt-3 border-t border-slate-100 text-xs font-semibold text-emerald-700 hover:text-emerald-800 flex items-center justify-between"
          >
            <span>Lihat semua {commodities.length} komoditas</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Quick Anomaly Preview Card */}
        <div className="bg-white rounded-xl p-5 border border-slate-200/80 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-rose-600" />
                Indikasi Anomali NIK Terbaru
              </h4>
              <span className="text-[11px] font-bold text-rose-600 bg-rose-50 px-2 py-0.5 rounded">
                {anomalyFarmers.length} Kasus
              </span>
            </div>

            {anomalyFarmers.length === 0 ? (
              <div className="p-8 text-center text-slate-400 text-xs">
                <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
                Semua data valid tanpa pelanggaran multi-kios / multi-poktan.
              </div>
            ) : (
              <div className="space-y-2.5">
                {anomalyFarmers.slice(0, 4).map((f, idx) => (
                  <div
                    key={idx}
                    onClick={() => {
                      onSelectFarmer(f);
                    }}
                    className="p-3 rounded-lg border border-rose-100 bg-rose-50/40 hover:bg-rose-50 transition cursor-pointer"
                  >
                    <div className="flex items-center justify-between">
                      <div className="text-xs font-bold text-slate-900">{f.namaPetani}</div>
                      <span className="text-[10px] font-mono font-medium text-slate-600">{f.ktp}</span>
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {f.isMultiPoktan && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-semibold">
                          {f.poktanList.length} Poktan
                        </span>
                      )}
                      {f.isMultiKios && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 font-semibold">
                          {f.kiosList.length} Kios PPTS
                        </span>
                      )}
                      {f.isDuplicateEntry && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 font-semibold">
                          {f.records.length} Entri Duplikat
                        </span>
                      )}
                      {f.isExceedingMaxLand && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-orange-100 text-orange-800 font-semibold">
                          Lahan &gt; 2 Ha ({f.maxLuasLahanMT.toFixed(2)} Ha)
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <button
            onClick={() => onNavigateTab('audit')}
            className="mt-4 pt-3 border-t border-slate-100 text-xs font-semibold text-rose-700 hover:text-rose-800 flex items-center justify-between"
          >
            <span>Buka Dashboard Audit Lengkap</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Matriks Konsolidasi Alokasi Pupuk per Musim Tanam (MT1, MT2, MT3) e-RDKK */}
      <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h4 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
              <Layers className="w-4 h-4 text-emerald-600" />
              <span>Matriks Konsolidasi Alokasi Pupuk per Musim Tanam (MT1, MT2, MT3) e-RDKK</span>
            </h4>
            <p className="text-xs text-slate-500">
              Sinkronisasi 5 jenis pupuk bersubsidi resmi dengan rincian Luas Lahan (Ha) dan Alokasi Pupuk (Kg)
            </p>
          </div>
          <button
            onClick={() => onNavigateTab('rekapitulasi')}
            className="text-xs font-bold text-emerald-700 hover:text-emerald-900 flex items-center gap-1 self-start sm:self-auto cursor-pointer"
          >
            <span>Buka Rekapitulasi Lengkap</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-100 text-slate-700 font-extrabold uppercase text-[10px] tracking-wider border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3">Musim Tanam (Siklus)</th>
                <th className="py-2.5 px-3 text-right">Luas Lahan (Ha)</th>
                <th className="py-2.5 px-3 text-right text-blue-800">Pupuk Urea (Kg)</th>
                <th className="py-2.5 px-3 text-right text-emerald-800">Pupuk NPK (Kg)</th>
                <th className="py-2.5 px-3 text-right text-teal-800">Pupuk NPK Formula (Kg)</th>
                <th className="py-2.5 px-3 text-right text-amber-800">Pupuk Organik (Kg)</th>
                <th className="py-2.5 px-3 text-right text-indigo-800">Pupuk ZA (Kg)</th>
                <th className="py-2.5 px-3 text-right font-black text-slate-900">Total Pupuk (Kg)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium">
              <tr className="hover:bg-slate-50 transition">
                <td className="py-2.5 px-3 font-bold text-slate-800 flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                  <span>MT1 &bull; Musim Rendeng</span>
                </td>
                <td className="py-2.5 px-3 text-right text-slate-700">{formatHa(detailedMtTotals.mt1.lahan)}</td>
                <td className="py-2.5 px-3 text-right font-bold text-blue-700">{formatKg(detailedMtTotals.mt1.urea)}</td>
                <td className="py-2.5 px-3 text-right font-bold text-emerald-700">{formatKg(detailedMtTotals.mt1.npk)}</td>
                <td className="py-2.5 px-3 text-right font-bold text-teal-700">{formatKg(detailedMtTotals.mt1.npkFormula)}</td>
                <td className="py-2.5 px-3 text-right font-bold text-amber-700">{formatKg(detailedMtTotals.mt1.organik)}</td>
                <td className="py-2.5 px-3 text-right font-bold text-indigo-700">{formatKg(detailedMtTotals.mt1.za)}</td>
                <td className="py-2.5 px-3 text-right font-black text-slate-900 bg-slate-50/60">{formatKg(detailedMtTotals.mt1.pupuk)}</td>
              </tr>
              <tr className="hover:bg-slate-50 transition">
                <td className="py-2.5 px-3 font-bold text-slate-800 flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-teal-500"></span>
                  <span>MT2 &bull; Musim Gadu I</span>
                </td>
                <td className="py-2.5 px-3 text-right text-slate-700">{formatHa(detailedMtTotals.mt2.lahan)}</td>
                <td className="py-2.5 px-3 text-right font-bold text-blue-700">{formatKg(detailedMtTotals.mt2.urea)}</td>
                <td className="py-2.5 px-3 text-right font-bold text-emerald-700">{formatKg(detailedMtTotals.mt2.npk)}</td>
                <td className="py-2.5 px-3 text-right font-bold text-teal-700">{formatKg(detailedMtTotals.mt2.npkFormula)}</td>
                <td className="py-2.5 px-3 text-right font-bold text-amber-700">{formatKg(detailedMtTotals.mt2.organik)}</td>
                <td className="py-2.5 px-3 text-right font-bold text-indigo-700">{formatKg(detailedMtTotals.mt2.za)}</td>
                <td className="py-2.5 px-3 text-right font-black text-slate-900 bg-slate-50/60">{formatKg(detailedMtTotals.mt2.pupuk)}</td>
              </tr>
              <tr className="hover:bg-slate-50 transition">
                <td className="py-2.5 px-3 font-bold text-slate-800 flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-amber-500"></span>
                  <span>MT3 &bull; Musim Gadu II / Palawija</span>
                </td>
                <td className="py-2.5 px-3 text-right text-slate-700">{formatHa(detailedMtTotals.mt3.lahan)}</td>
                <td className="py-2.5 px-3 text-right font-bold text-blue-700">{formatKg(detailedMtTotals.mt3.urea)}</td>
                <td className="py-2.5 px-3 text-right font-bold text-emerald-700">{formatKg(detailedMtTotals.mt3.npk)}</td>
                <td className="py-2.5 px-3 text-right font-bold text-teal-700">{formatKg(detailedMtTotals.mt3.npkFormula)}</td>
                <td className="py-2.5 px-3 text-right font-bold text-amber-700">{formatKg(detailedMtTotals.mt3.organik)}</td>
                <td className="py-2.5 px-3 text-right font-bold text-indigo-700">{formatKg(detailedMtTotals.mt3.za)}</td>
                <td className="py-2.5 px-3 text-right font-black text-slate-900 bg-slate-50/60">{formatKg(detailedMtTotals.mt3.pupuk)}</td>
              </tr>
            </tbody>
            <tfoot className="bg-slate-900 text-white font-black text-xs border-t-2 border-slate-700">
              <tr>
                <td className="py-3 px-3 uppercase tracking-wide">GRAND TOTAL (3 MT)</td>
                <td className="py-3 px-3 text-right text-amber-300">{formatHa(stats.totalLuasLahanHa)}</td>
                <td className="py-3 px-3 text-right text-blue-300">{formatKg(stats.totalUrea)}</td>
                <td className="py-3 px-3 text-right text-emerald-300">{formatKg(stats.totalNpk)}</td>
                <td className="py-3 px-3 text-right text-teal-300">{formatKg(stats.totalNpkFormula)}</td>
                <td className="py-3 px-3 text-right text-amber-300">{formatKg(stats.totalOrganik)}</td>
                <td className="py-3 px-3 text-right text-indigo-300">{formatKg(stats.totalZa)}</td>
                <td className="py-3 px-3 text-right text-white font-extrabold text-sm">{formatKg(stats.grandTotalPupuk)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
};
