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
  Download,
  FileText,
} from 'lucide-react';
import { FarmerAggregated, PetaniRecord, ActiveTab } from '../types/fertilizer';
import { formatKg, formatHa, aggregateCommodities } from '../utils/analytics';
import { exportMasterDataToExcel } from '../utils/excelHandler';
import { exportHtmlReportToPDF } from '../utils/pdfHandler';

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

  // Detailed MT totals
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

  const handleExportExcel = () => {
    exportMasterDataToExcel(records, 'Dashboard_Master_Data_Pupuk.xlsx');
  };

  const handleExportPDF = () => {
    const summaryHtml = `
      <div class="summary-cards">
        <div class="card">
          <div class="label">Total Petani (NIK)</div>
          <div class="value">${stats.totalPetani}</div>
        </div>
        <div class="card">
          <div class="label">Total Pupuk 1 Tahun</div>
          <div class="value">${formatKg(stats.grandTotalPupuk)} Kg</div>
        </div>
        <div class="card">
          <div class="label">Total Luas Lahan</div>
          <div class="value">${formatHa(stats.totalLuasLahanHa)} Ha</div>
        </div>
        <div class="card">
          <div class="label">NIK Anomali</div>
          <div class="value">${anomalyFarmers.length}</div>
        </div>
      </div>
    `;

    const tableHtml = `
      <table>
        <thead>
          <tr>
            <th>Musim Tanam</th>
            <th>Luas Lahan (Ha)</th>
            <th>Urea (Kg)</th>
            <th>NPK (Kg)</th>
            <th>NPK Formula (Kg)</th>
            <th>Organik (Kg)</th>
            <th>ZA (Kg)</th>
            <th>Total Pupuk (Kg)</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>MT1 &bull; Rendeng</td>
            <td>${formatHa(detailedMtTotals.mt1.lahan)}</td>
            <td>${formatKg(detailedMtTotals.mt1.urea)}</td>
            <td>${formatKg(detailedMtTotals.mt1.npk)}</td>
            <td>${formatKg(detailedMtTotals.mt1.npkFormula)}</td>
            <td>${formatKg(detailedMtTotals.mt1.organik)}</td>
            <td>${formatKg(detailedMtTotals.mt1.za)}</td>
            <td><strong>${formatKg(detailedMtTotals.mt1.pupuk)}</strong></td>
          </tr>
          <tr>
            <td>MT2 &bull; Gadu I</td>
            <td>${formatHa(detailedMtTotals.mt2.lahan)}</td>
            <td>${formatKg(detailedMtTotals.mt2.urea)}</td>
            <td>${formatKg(detailedMtTotals.mt2.npk)}</td>
            <td>${formatKg(detailedMtTotals.mt2.npkFormula)}</td>
            <td>${formatKg(detailedMtTotals.mt2.organik)}</td>
            <td>${formatKg(detailedMtTotals.mt2.za)}</td>
            <td><strong>${formatKg(detailedMtTotals.mt2.pupuk)}</strong></td>
          </tr>
          <tr>
            <td>MT3 &bull; Gadu II / Palawija</td>
            <td>${formatHa(detailedMtTotals.mt3.lahan)}</td>
            <td>${formatKg(detailedMtTotals.mt3.urea)}</td>
            <td>${formatKg(detailedMtTotals.mt3.npk)}</td>
            <td>${formatKg(detailedMtTotals.mt3.npkFormula)}</td>
            <td>${formatKg(detailedMtTotals.mt3.organik)}</td>
            <td>${formatKg(detailedMtTotals.mt3.za)}</td>
            <td><strong>${formatKg(detailedMtTotals.mt3.pupuk)}</strong></td>
          </tr>
        </tbody>
        <tfoot>
          <tr style="background: #065f46; color: white; font-weight: bold;">
            <td>GRAND TOTAL (3 MT)</td>
            <td>${formatHa(stats.totalLuasLahanHa)}</td>
            <td>${formatKg(stats.totalUrea)}</td>
            <td>${formatKg(stats.totalNpk)}</td>
            <td>${formatKg(stats.totalNpkFormula)}</td>
            <td>${formatKg(stats.totalOrganik)}</td>
            <td>${formatKg(stats.totalZa)}</td>
            <td>${formatKg(stats.grandTotalPupuk)}</td>
          </tr>
        </tfoot>
      </table>
    `;

    exportHtmlReportToPDF('Dashboard Utama & Matriks Alokasi e-RDKK', 'Ringkasan kuota pupuk bersubsidi, komoditas, dan anomali NIK', tableHtml, summaryHtml);
  };

  return (
    <div className="space-y-3.5">
      {/* IDENTIFIKASI SEMUA MODUL SISTEM (Compact Color-Accented Container) */}
      <div className="bg-slate-900 rounded-xl p-3.5 border-t-4 border-t-emerald-500 border border-slate-800 shadow-sm text-white">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 pb-2.5 border-b border-slate-800/80 mb-2.5">
          <div>
            <h2 className="text-xs sm:text-sm font-black text-white flex items-center gap-2 tracking-tight">
              <Layers className="w-4 h-4 text-emerald-400" />
              IDENTIFIKASI MODUL UTAMA SI-PUPUK BERSUBSIDI
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                10 Modul Terintegrasi Realtime
              </span>
            </h2>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Pusat identifikasi dan akses cepat seluruh sub-sistem pengelolaan e-RDKK, transaksi, audit, dan hak akses.
            </p>
          </div>
          <div className="flex items-center gap-2 self-start md:self-auto shrink-0">
            <button
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold transition shadow-2xs cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Excel</span>
            </button>
            <button
              onClick={handleExportPDF}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold transition border border-slate-700 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Export PDF</span>
            </button>
          </div>
        </div>

        {/* 10 Module Quick Cards Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
          <button
            onClick={() => onNavigateTab('master_wilayah')}
            className="p-2 rounded-lg bg-slate-800/80 hover:bg-slate-800 border-t-2 border-emerald-500 border-x border-b border-slate-700/60 text-left transition cursor-pointer group"
          >
            <div className="text-[10px] font-extrabold text-emerald-400 uppercase tracking-wider">Modul 01</div>
            <div className="text-xs font-bold text-slate-100 group-hover:text-emerald-300 truncate">Master Wilayah</div>
            <div className="text-[10px] text-slate-400 truncate">Kabupaten & Hak Akses</div>
          </button>

          <button
            onClick={() => onNavigateTab('dashboard')}
            className="p-2 rounded-lg bg-slate-800/80 hover:bg-slate-800 border-t-2 border-teal-500 border-x border-b border-slate-700/60 text-left transition cursor-pointer group"
          >
            <div className="text-[10px] font-extrabold text-teal-400 uppercase tracking-wider">Modul 02</div>
            <div className="text-xs font-bold text-slate-100 group-hover:text-teal-300 truncate">Dashboard Utama</div>
            <div className="text-[10px] text-slate-400 truncate">Monitoring & Analitik</div>
          </button>

          <button
            onClick={() => onNavigateTab('audit')}
            className="p-2 rounded-lg bg-slate-800/80 hover:bg-slate-800 border-t-2 border-rose-500 border-x border-b border-slate-700/60 text-left transition cursor-pointer group"
          >
            <div className="text-[10px] font-extrabold text-rose-400 uppercase tracking-wider">Modul 03</div>
            <div className="text-xs font-bold text-slate-100 group-hover:text-rose-300 truncate">Audit Anomali NIK</div>
            <div className="text-[10px] text-slate-400 truncate">Deteksi Duplikasi Data</div>
          </button>

          <button
            onClick={() => onNavigateTab('by_name_nik')}
            className="p-2 rounded-lg bg-slate-800/80 hover:bg-slate-800 border-t-2 border-amber-500 border-x border-x border-b border-slate-700/60 text-left transition cursor-pointer group"
          >
            <div className="text-[10px] font-extrabold text-amber-400 uppercase tracking-wider">Modul 04</div>
            <div className="text-xs font-bold text-slate-100 group-hover:text-amber-300 truncate">By Name By NIK</div>
            <div className="text-[10px] text-slate-400 truncate">Kartu Alokasi Petani</div>
          </button>

          <button
            onClick={() => onNavigateTab('rekapitulasi')}
            className="p-2 rounded-lg bg-slate-800/80 hover:bg-slate-800 border-t-2 border-cyan-500 border-x border-b border-slate-700/60 text-left transition cursor-pointer group"
          >
            <div className="text-[10px] font-extrabold text-cyan-400 uppercase tracking-wider">Modul 05</div>
            <div className="text-xs font-bold text-slate-100 group-hover:text-cyan-300 truncate">Rekapitulasi Pupuk</div>
            <div className="text-[10px] text-slate-400 truncate">Tabel MT1-MT3 & Komoditas</div>
          </button>

          <button
            onClick={() => onNavigateTab('master_data')}
            className="p-2 rounded-lg bg-slate-800/80 hover:bg-slate-800 border-t-2 border-indigo-500 border-x border-b border-slate-700/60 text-left transition cursor-pointer group"
          >
            <div className="text-[10px] font-extrabold text-indigo-400 uppercase tracking-wider">Modul 06</div>
            <div className="text-xs font-bold text-slate-100 group-hover:text-indigo-300 truncate">Master Data 34 Kolom</div>
            <div className="text-[10px] text-slate-400 truncate">Tabel e-RDKK Baku</div>
          </button>

          <button
            onClick={() => onNavigateTab('transaksi_petani')}
            className="p-2 rounded-lg bg-slate-800/80 hover:bg-slate-800 border-t-2 border-blue-500 border-x border-b border-slate-700/60 text-left transition cursor-pointer group"
          >
            <div className="text-[10px] font-extrabold text-blue-400 uppercase tracking-wider">Modul 07</div>
            <div className="text-xs font-bold text-slate-100 group-hover:text-blue-300 truncate">Transaksi Petani</div>
            <div className="text-[10px] text-slate-400 truncate">Kartu Tani & i-Pubers</div>
          </button>

          <button
            onClick={() => onNavigateTab('wilayah_kecamatan')}
            className="p-2 rounded-lg bg-slate-800/80 hover:bg-slate-800 border-t-2 border-emerald-400 border-x border-b border-slate-700/60 text-left transition cursor-pointer group"
          >
            <div className="text-[10px] font-extrabold text-emerald-300 uppercase tracking-wider">Modul 08</div>
            <div className="text-xs font-bold text-slate-100 group-hover:text-emerald-200 truncate">Detail Kecamatan</div>
            <div className="text-[10px] text-slate-400 truncate">Desa, Poktan, & Kios</div>
          </button>

          <button
            onClick={() => onNavigateTab('users_management')}
            className="p-2 rounded-lg bg-slate-800/80 hover:bg-slate-800 border-t-2 border-purple-500 border-x border-b border-slate-700/60 text-left transition cursor-pointer group"
          >
            <div className="text-[10px] font-extrabold text-purple-400 uppercase tracking-wider">Modul 09</div>
            <div className="text-xs font-bold text-slate-100 group-hover:text-purple-300 truncate">Hak Akses & User</div>
            <div className="text-[10px] text-slate-400 truncate">Role & Otentikasi</div>
          </button>

          <button
            onClick={() => onNavigateTab('database_management')}
            className="p-2 rounded-lg bg-slate-800/80 hover:bg-slate-800 border-t-2 border-pink-500 border-x border-b border-slate-700/60 text-left transition cursor-pointer group"
          >
            <div className="text-[10px] font-extrabold text-pink-400 uppercase tracking-wider">Modul 10</div>
            <div className="text-xs font-bold text-slate-100 group-hover:text-pink-300 truncate">Database & Security</div>
            <div className="text-[10px] text-slate-400 truncate">Backup, Restore & Firestore</div>
          </button>
        </div>
      </div>

      {/* Early Warning Anomaly Banner */}
      {totalAnomalies > 0 ? (
        <div className="bg-gradient-to-r from-rose-50 via-amber-50 to-orange-50 border-t-3 border-t-rose-500 border-x border-b border-rose-200 p-3 rounded-xl shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-start gap-2.5">
              <div className="p-1.5 rounded-lg bg-rose-100 text-rose-700 shrink-0">
                <AlertTriangle className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-extrabold text-slate-900 flex items-center gap-2">
                  Peringatan Integritas Data e-RDKK!
                  <span className="px-2 py-0.2 rounded-full text-[10px] font-bold bg-rose-600 text-white">
                    {anomalyFarmers.length} NIK Bermasalah
                  </span>
                </h3>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  Ditemukan NIK terdaftar di &gt;1 Poktan ({stats.multiPoktanCount}), multi Kios ({stats.multiKiosCount}), atau lahan &gt;2 Ha ({stats.exceedingLandCount}).
                </p>
              </div>
            </div>
            <button
              onClick={() => onNavigateTab('audit')}
              className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold shadow-xs transition shrink-0 cursor-pointer"
            >
              <span>Audit NIK</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      ) : (
        <div className="bg-emerald-50/90 border-t-3 border-t-emerald-500 border-x border-b border-emerald-200 p-2.5 rounded-xl flex items-center gap-2.5 shadow-xs">
          <div className="p-1.5 rounded-lg bg-emerald-100 text-emerald-700 shrink-0">
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-xs font-bold text-emerald-950">Data Master Bersih & Terverifikasi Realtime</h4>
            <p className="text-[11px] text-emerald-800">Seluruh NIK valid tanpa duplikasi multi-poktan atau kuota berlebih.</p>
          </div>
        </div>
      )}

      {/* Main KPI Stats Cards (Compact with Accent Borders) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        {/* Card 1: Total Petani */}
        <div className="bg-white rounded-xl p-3 border-t-3 border-t-blue-500 border-x border-b border-slate-200/90 shadow-2xs hover:shadow-xs transition">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Total Petani (NIK)</span>
            <div className="w-7 h-7 rounded-lg bg-blue-100/80 text-blue-700 flex items-center justify-center shrink-0">
              <Users className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span className="text-lg sm:text-xl font-black text-slate-900">{stats.totalPetani}</span>
            <span className="text-[10px] text-slate-500 font-medium">petani unik</span>
          </div>
          <div className="mt-1.5 text-[10px] text-slate-500 flex items-center justify-between border-t border-slate-100 pt-1.5">
            <span>Baris Record Master:</span>
            <span className="font-bold text-slate-800">{stats.totalRecords} baris</span>
          </div>
        </div>

        {/* Card 2: Total Alokasi Pupuk 1 Tahun */}
        <div className="bg-white rounded-xl p-3 border-t-3 border-t-emerald-500 border-x border-b border-slate-200/90 shadow-2xs hover:shadow-xs transition">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Total Pupuk 1 Tahun</span>
            <div className="w-7 h-7 rounded-lg bg-emerald-100/80 text-emerald-700 flex items-center justify-center shrink-0">
              <TrendingUp className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span className="text-lg sm:text-xl font-black text-emerald-900">{formatKg(stats.grandTotalPupuk)}</span>
            <span className="text-[10px] text-slate-500 font-medium">Kg ({(stats.grandTotalPupuk / 1000).toFixed(1)} Ton)</span>
          </div>
          <div className="mt-1.5 text-[10px] text-slate-500 flex items-center justify-between border-t border-slate-100 pt-1.5">
            <span>Aktivitas Tanam:</span>
            <span className="font-bold text-emerald-700">MT1 + MT2 + MT3</span>
          </div>
        </div>

        {/* Card 3: Total Luas Lahan */}
        <div className="bg-white rounded-xl p-3 border-t-3 border-t-teal-500 border-x border-b border-slate-200/90 shadow-2xs hover:shadow-xs transition">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Total Luas Lahan</span>
            <div className="w-7 h-7 rounded-lg bg-teal-100/80 text-teal-700 flex items-center justify-center shrink-0">
              <Sprout className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span className="text-lg sm:text-xl font-black text-slate-900">{formatHa(stats.totalLuasLahanHa)}</span>
            <span className="text-[10px] text-slate-500 font-medium">Hektar (Ha)</span>
          </div>
          <div className="mt-1.5 text-[10px] text-slate-500 flex items-center justify-between border-t border-slate-100 pt-1.5">
            <span>Rerata per Petani:</span>
            <span className="font-bold text-slate-800">
              {stats.totalPetani > 0 ? (stats.totalLuasLahanHa / stats.totalPetani).toFixed(2) : 0} Ha
            </span>
          </div>
        </div>

        {/* Card 4: Audit Anomali NIK */}
        <div
          onClick={() => onNavigateTab('audit')}
          className={`cursor-pointer rounded-xl p-3 border-t-3 border-x border-b transition shadow-2xs hover:shadow-xs ${
            anomalyFarmers.length > 0
              ? 'border-t-rose-500 border-x-rose-200 border-b-rose-200 bg-rose-50/80 text-rose-950 hover:bg-rose-50'
              : 'border-t-emerald-500 border-x-slate-200/90 border-b-slate-200/90 bg-white hover:bg-slate-50'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Integritas Data</span>
            <div
              className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                anomalyFarmers.length > 0 ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'
              }`}
            >
              <ShieldAlert className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span className="text-lg sm:text-xl font-black text-rose-600">
              {anomalyFarmers.length}
            </span>
            <span className="text-[10px] text-rose-700 font-bold">NIK perlu audit</span>
          </div>
          <div className="mt-1.5 text-[10px] text-slate-600 flex items-center justify-between border-t border-rose-200/60 pt-1.5">
            <span className="text-rose-700 font-bold">Periksa Anomali &rarr;</span>
            <span className="text-[10px] text-slate-500">
              {stats.multiPoktanCount} Poktan | {stats.multiKiosCount} Kios
            </span>
          </div>
        </div>
      </div>

      {/* Row: Breakdown per Jenis Pupuk Bersubsidi 1 Tahun (Compact) */}
      <div className="bg-white rounded-xl p-4 border border-slate-200/80 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-100 gap-2">
          <div>
            <h3 className="text-xs sm:text-sm font-bold text-slate-900">Rekapitulasi Alokasi Pupuk 1 Tahun (MT1, MT2, MT3)</h3>
            <p className="text-[11px] text-slate-500">Alokasi kumulatif 5 jenis pupuk bersubsidi sesuai e-RDKK</p>
          </div>
          <button
            onClick={() => onNavigateTab('rekapitulasi')}
            className="text-[11px] font-semibold text-emerald-700 hover:text-emerald-800 flex items-center gap-1 self-start sm:self-auto cursor-pointer"
          >
            <span>Tabel Rekap Detail</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 mt-3">
          {fertilizerCards.map((item, idx) => {
            const percentage = stats.grandTotalPupuk > 0 ? (item.total / stats.grandTotalPupuk) * 100 : 0;
            return (
              <div key={idx} className={`p-3 rounded-xl border ${item.color} flex flex-col justify-between shadow-xs`}>
                <div>
                  <div className="flex items-center justify-between gap-1 mb-0.5">
                    <span className="text-[11px] font-bold">{item.nama}</span>
                    <span className={`text-[9px] font-bold px-1 py-0.2 rounded ${item.badge}`}>
                      {percentage.toFixed(1)}%
                    </span>
                  </div>
                  <div className="text-[10px] opacity-75">{item.kode}</div>
                  <div className="text-base sm:text-lg font-black mt-1.5">{formatKg(item.total)} <span className="text-[11px] font-medium">Kg</span></div>
                </div>
                <div className="mt-2">
                  <div className="w-full bg-slate-200/60 rounded-full h-1 overflow-hidden">
                    <div className={`h-1 rounded-full ${item.bar}`} style={{ width: `${percentage}%` }}></div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Row: Musim Tanam Comparison & Top Commodities (Compact) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Musim Tanam Breakdown */}
        <div className="bg-white rounded-xl p-4 border border-slate-200/80 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <h4 className="text-xs sm:text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-emerald-600" />
                Alokasi per Musim Tanam (MT)
              </h4>
              <span className="text-[10px] font-semibold text-slate-400">Pola Tanam</span>
            </div>

            <div className="space-y-2.5">
              {/* MT1 */}
              <div className="p-3 rounded-lg bg-emerald-50/60 border border-emerald-100">
                <div className="flex items-center justify-between text-[11px] font-semibold text-emerald-950 mb-0.5">
                  <span>MT1 (Rendeng)</span>
                  <span className="font-bold text-emerald-800">{formatKg(mtTotals.mt1.pupuk)} Kg</span>
                </div>
                <div className="text-[10px] text-slate-500 flex justify-between">
                  <span>Luas Lahan:</span>
                  <span className="font-semibold text-slate-700">{formatHa(mtTotals.mt1.lahan)} Ha</span>
                </div>
                <div className="mt-1.5 w-full bg-emerald-200/70 rounded-full h-1.5">
                  <div
                    className="bg-emerald-600 h-1.5 rounded-full"
                    style={{
                      width: `${stats.grandTotalPupuk > 0 ? (mtTotals.mt1.pupuk / stats.grandTotalPupuk) * 100 : 0}%`,
                    }}
                  ></div>
                </div>
              </div>

              {/* MT2 */}
              <div className="p-3 rounded-lg bg-teal-50/60 border border-teal-100">
                <div className="flex items-center justify-between text-[11px] font-semibold text-teal-950 mb-0.5">
                  <span>MT2 (Gadu I)</span>
                  <span className="font-bold text-teal-800">{formatKg(mtTotals.mt2.pupuk)} Kg</span>
                </div>
                <div className="text-[10px] text-slate-500 flex justify-between">
                  <span>Luas Lahan:</span>
                  <span className="font-semibold text-slate-700">{formatHa(mtTotals.mt2.lahan)} Ha</span>
                </div>
                <div className="mt-1.5 w-full bg-teal-200/70 rounded-full h-1.5">
                  <div
                    className="bg-teal-600 h-1.5 rounded-full"
                    style={{
                      width: `${stats.grandTotalPupuk > 0 ? (mtTotals.mt2.pupuk / stats.grandTotalPupuk) * 100 : 0}%`,
                    }}
                  ></div>
                </div>
              </div>

              {/* MT3 */}
              <div className="p-3 rounded-lg bg-amber-50/60 border border-amber-100">
                <div className="flex items-center justify-between text-[11px] font-semibold text-amber-950 mb-0.5">
                  <span>MT3 (Gadu II / Palawija)</span>
                  <span className="font-bold text-amber-800">{formatKg(mtTotals.mt3.pupuk)} Kg</span>
                </div>
                <div className="text-[10px] text-slate-500 flex justify-between">
                  <span>Luas Lahan:</span>
                  <span className="font-semibold text-slate-700">{formatHa(mtTotals.mt3.lahan)} Ha</span>
                </div>
                <div className="mt-1.5 w-full bg-amber-200/70 rounded-full h-1.5">
                  <div
                    className="bg-amber-600 h-1.5 rounded-full"
                    style={{
                      width: `${stats.grandTotalPupuk > 0 ? (mtTotals.mt3.pupuk / stats.grandTotalPupuk) * 100 : 0}%`,
                    }}
                  ></div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Top Commodities Distribution */}
        <div className="bg-white rounded-xl p-4 border border-slate-200/80 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <h4 className="text-xs sm:text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Sprout className="w-4 h-4 text-emerald-600" />
                Alokasi Berdasarkan Komoditas
              </h4>
              <span className="text-[10px] font-semibold text-slate-400">Prioritas</span>
            </div>

            <div className="space-y-2">
              {commodities.slice(0, 4).map((com, idx) => (
                <div key={idx} className="flex items-center justify-between p-2 rounded-lg bg-slate-50 border border-slate-100 text-xs">
                  <div>
                    <div className="font-bold text-slate-800">{com.komoditas}</div>
                    <div className="text-[10px] text-slate-500">{com.totalPetani} Petani</div>
                  </div>
                  <div className="text-right">
                    <div className="font-extrabold text-emerald-700">{formatKg(com.totalPupukKg)} Kg</div>
                    <div className="text-[10px] text-slate-500">{formatHa(com.totalLuasHa)} Ha</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <button
            onClick={() => onNavigateTab('rekapitulasi')}
            className="mt-3 pt-2.5 border-t border-slate-100 text-[11px] font-semibold text-emerald-700 hover:text-emerald-800 flex items-center justify-between cursor-pointer"
          >
            <span>Lihat semua {commodities.length} komoditas</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Quick Anomaly Preview Card */}
        <div className="bg-white rounded-xl p-4 border border-slate-200/80 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <h4 className="text-xs sm:text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 text-rose-600" />
                Indikasi Anomali NIK Terbaru
              </h4>
              <span className="text-[10px] font-bold text-rose-600 bg-rose-50 px-2 py-0.5 rounded">
                {anomalyFarmers.length} Kasus
              </span>
            </div>

            {anomalyFarmers.length === 0 ? (
              <div className="p-6 text-center text-slate-400 text-xs">
                <CheckCircle2 className="w-6 h-6 text-emerald-500 mx-auto mb-1.5" />
                Semua data valid tanpa pelanggaran.
              </div>
            ) : (
              <div className="space-y-2">
                {anomalyFarmers.slice(0, 3).map((f, idx) => (
                  <div
                    key={idx}
                    onClick={() => onSelectFarmer(f)}
                    className="p-2.5 rounded-lg border border-rose-100 bg-rose-50/40 hover:bg-rose-50 transition cursor-pointer text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <div className="font-bold text-slate-900 truncate">{f.namaPetani}</div>
                      <span className="text-[10px] font-mono text-slate-600">{f.ktp}</span>
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {f.isMultiPoktan && (
                        <span className="text-[9px] px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 font-semibold">
                          {f.poktanList.length} Poktan
                        </span>
                      )}
                      {f.isMultiKios && (
                        <span className="text-[9px] px-1.5 py-0.2 rounded bg-purple-100 text-purple-800 font-semibold">
                          {f.kiosList.length} Kios
                        </span>
                      )}
                      {f.isDuplicateEntry && (
                        <span className="text-[9px] px-1.5 py-0.2 rounded bg-rose-100 text-rose-800 font-semibold">
                          Duplikat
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
            className="mt-3 pt-2.5 border-t border-slate-100 text-[11px] font-semibold text-rose-700 hover:text-rose-800 flex items-center justify-between cursor-pointer"
          >
            <span>Buka Dashboard Audit</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Matriks Konsolidasi Alokasi Pupuk per Musim Tanam (MT1, MT2, MT3) e-RDKK with Freeze Pane Sticky Headers */}
      <div className="bg-white rounded-xl p-4 border border-slate-200/90 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
          <div>
            <h4 className="text-xs sm:text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
              <Layers className="w-4 h-4 text-emerald-600" />
              <span>Matriks Konsolidasi Alokasi Pupuk per Musim Tanam (MT1, MT2, MT3) e-RDKK</span>
            </h4>
            <p className="text-[11px] text-slate-500">
              Sinkronisasi 5 jenis pupuk bersubsidi resmi dengan rincian Luas Lahan (Ha) dan Alokasi Pupuk (Kg)
            </p>
          </div>
          <button
            onClick={() => onNavigateTab('rekapitulasi')}
            className="text-[11px] font-bold text-emerald-700 hover:text-emerald-900 flex items-center gap-1 self-start sm:self-auto cursor-pointer"
          >
            <span>Buka Rekapitulasi Lengkap</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto rounded-xl border border-slate-200">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-100 text-slate-700 font-extrabold uppercase text-[10px] tracking-wider border-b border-slate-200 sticky top-0 z-20 shadow-xs">
              <tr>
                <th className="py-2.5 px-3 bg-slate-100">Musim Tanam (Siklus)</th>
                <th className="py-2.5 px-3 text-right bg-slate-100">Luas Lahan (Ha)</th>
                <th className="py-2.5 px-3 text-right text-blue-800 bg-slate-100">Pupuk Urea (Kg)</th>
                <th className="py-2.5 px-3 text-right text-emerald-800 bg-slate-100">Pupuk NPK (Kg)</th>
                <th className="py-2.5 px-3 text-right text-teal-800 bg-slate-100">Pupuk NPK Formula (Kg)</th>
                <th className="py-2.5 px-3 text-right text-amber-800 bg-slate-100">Pupuk Organik (Kg)</th>
                <th className="py-2.5 px-3 text-right text-indigo-800 bg-slate-100">Pupuk ZA (Kg)</th>
                <th className="py-2.5 px-3 text-right font-black text-slate-900 bg-slate-100">Total Pupuk (Kg)</th>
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
            <tfoot className="bg-slate-900 text-white font-black text-xs border-t-2 border-slate-700 sticky bottom-0 z-20">
              <tr>
                <td className="py-3 px-3 uppercase tracking-wide bg-slate-900">GRAND TOTAL (3 MT)</td>
                <td className="py-3 px-3 text-right text-amber-300 bg-slate-900">{formatHa(stats.totalLuasLahanHa)}</td>
                <td className="py-3 px-3 text-right text-blue-300 bg-slate-900">{formatKg(stats.totalUrea)}</td>
                <td className="py-3 px-3 text-right text-emerald-300 bg-slate-900">{formatKg(stats.totalNpk)}</td>
                <td className="py-3 px-3 text-right text-teal-300 bg-slate-900">{formatKg(stats.totalNpkFormula)}</td>
                <td className="py-3 px-3 text-right text-amber-300 bg-slate-900">{formatKg(stats.totalOrganik)}</td>
                <td className="py-3 px-3 text-right text-indigo-300 bg-slate-900">{formatKg(stats.totalZa)}</td>
                <td className="py-3 px-3 text-right text-white font-extrabold text-sm bg-slate-900">{formatKg(stats.grandTotalPupuk)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
};
