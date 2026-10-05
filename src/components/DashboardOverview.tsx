import React, { useState, useMemo } from 'react';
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
  Activity,
  FileSpreadsheet,
  Edit3,
  Plus,
  Scale,
  Percent,
  CheckCircle,
  HelpCircle,
  Clock,
  Sparkles,
  ChevronRight,
  Info,
} from 'lucide-react';
import { FarmerAggregated, PetaniRecord, ActiveTab } from '../types/fertilizer';
import { TransaksiKartuTani, TransaksiIpubers } from '../types/transaksi';
import { formatKg, formatHa, aggregateCommodities } from '../utils/analytics';
import { exportMasterDataToExcel } from '../utils/excelHandler';
import { exportHtmlReportToPDF } from '../utils/pdfHandler';
import {
  AlokasiSKDinas,
  getStoredAlokasiSKDinasList,
  saveStoredAlokasiSKDinasList,
  findAlokasiSKDinasForKecamatan,
  upsertAlokasiSKDinasInList,
  removeAlokasiSKDinasFromList,
  cleanWilayahKey,
} from '../utils/skDinasStorage';
import { isSameKabupaten, normalizeKecamatan } from '../utils/wilayahUtils';
import { ModalAlokasiSKDinas } from './ModalAlokasiSKDinas';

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
    totalSp36?: number;
    totalOrganikCair?: number;
    grandTotalPupuk: number;
    totalLuasLahanHa: number;
  };
  onNavigateTab: (tab: ActiveTab) => void;
  onSelectFarmer: (farmer: FarmerAggregated) => void;
  kartuTaniRecords?: TransaksiKartuTani[];
  ipubersRecords?: TransaksiIpubers[];
  kabupaten?: string;
  kecamatan?: string;
  isKecamatanView?: boolean;
}

export const DashboardOverview: React.FC<DashboardOverviewProps> = ({
  records,
  farmers,
  stats,
  onNavigateTab,
  onSelectFarmer,
  kartuTaniRecords = [],
  ipubersRecords = [],
  kabupaten = '',
  kecamatan = '',
  isKecamatanView = false,
}) => {
  const [isSKModalOpen, setIsSKModalOpen] = useState(false);
  const [skDinasList, setSkDinasList] = useState<AlokasiSKDinas[]>(() =>
    getStoredAlokasiSKDinasList()
  );

  // Active SK Dinas for current Kecamatan (or aggregated for all)
  const currentSKDinas = useMemo(() => {
    if (!kecamatan) {
      // Aggregate across all kecamatan in this kabupaten / dataset
      const matching = skDinasList.filter((item) => {
        if (!kabupaten) return true;
        return isSameKabupaten(item.kabupaten, kabupaten);
      });
      if (matching.length === 0) return null;
      return matching.reduce<AlokasiSKDinas>(
        (acc, cur) => ({
          kabupaten: kabupaten || 'Semua Kabupaten',
          kecamatan: 'Semua Kecamatan',
          urea: (acc.urea || 0) + (cur.urea || 0),
          npk: (acc.npk || 0) + (cur.npk || 0),
          npkFormula: (acc.npkFormula || 0) + (cur.npkFormula || 0),
          organik: (acc.organik || 0) + (cur.organik || 0),
          za: (acc.za || 0) + (cur.za || 0),
          sp36: (acc.sp36 || 0) + (cur.sp36 || 0),
          organikCair: (acc.organikCair || 0) + (cur.organikCair || 0),
          tahun: cur.tahun || acc.tahun,
        }),
        {
          kabupaten: kabupaten || '',
          kecamatan: '',
          urea: 0,
          npk: 0,
          npkFormula: 0,
          organik: 0,
          za: 0,
          sp36: 0,
          organikCair: 0,
        }
      );
    }
    return findAlokasiSKDinasForKecamatan(skDinasList, kabupaten, kecamatan);
  }, [skDinasList, kabupaten, kecamatan]);

  const handleSaveSKDinas = (data: AlokasiSKDinas) => {
    const updated = upsertAlokasiSKDinasInList(skDinasList, data);
    setSkDinasList(updated);
  };

  const handleDeleteSKDinas = (kab: string, kec: string) => {
    const updated = removeAlokasiSKDinasFromList(skDinasList, kab, kec);
    setSkDinasList(updated);
  };

  const commodities = useMemo(() => aggregateCommodities(records), [records]);
  const totalAnomalies =
    stats.multiPoktanCount +
    stats.multiKiosCount +
    stats.duplicateRecordCount +
    stats.exceedingLandCount;

  // Filtered transactions for the current scope (Kabupaten & Kecamatan)
  const scopedKartuTani = useMemo(() => {
    if (!kabupaten && !kecamatan) return kartuTaniRecords;
    return kartuTaniRecords.filter((r) => {
      const matchKab = !kabupaten || isSameKabupaten(r.kabupaten, kabupaten);
      const matchKec =
        !kecamatan ||
        cleanWilayahKey(r.kecamatan) === cleanWilayahKey(kecamatan) ||
        normalizeKecamatan(r.kecamatan).toLowerCase() === normalizeKecamatan(kecamatan).toLowerCase();
      return matchKab && matchKec;
    });
  }, [kartuTaniRecords, kabupaten, kecamatan]);

  const scopedIpubers = useMemo(() => {
    if (!kabupaten && !kecamatan) return ipubersRecords;
    return ipubersRecords.filter((r) => {
      const matchKab = !kabupaten || isSameKabupaten(r.kabupaten, kabupaten);
      const matchKec =
        !kecamatan ||
        cleanWilayahKey(r.kecamatan) === cleanWilayahKey(kecamatan) ||
        normalizeKecamatan(r.kecamatan).toLowerCase() === normalizeKecamatan(kecamatan).toLowerCase();
      return matchKab && matchKec;
    });
  }, [ipubersRecords, kabupaten, kecamatan]);

  // Aggregate Total Penebusan by Farmers per Fertilizer Type
  const tebusSummary = useMemo(() => {
    let ktUrea = 0, ktNpk = 0, ktNpkFormula = 0, ktOrganik = 0, ktZa = 0, ktSp36 = 0, ktOrganikCair = 0;
    let ipUrea = 0, ipNpk = 0, ipNpkFormula = 0, ipOrganik = 0, ipZa = 0, ipSp36 = 0, ipOrganikCair = 0;

    const farmerNikSet = new Set<string>();

    for (let i = 0; i < scopedKartuTani.length; i++) {
      const r = scopedKartuTani[i];
      if (r.nik) farmerNikSet.add(r.nik);
      ktUrea += Number(r.urea) || 0;
      ktNpk += Number(r.npk) || 0;
      ktNpkFormula += Number(r.npkFormula) || 0;
      ktOrganik += Number(r.organik) || 0;
      ktZa += Number(r.za) || 0;
      ktSp36 += Number(r.sp36) || 0;
      ktOrganikCair += Number(r.organikCair) || 0;
    }

    for (let i = 0; i < scopedIpubers.length; i++) {
      const r = scopedIpubers[i];
      if (r.nik) farmerNikSet.add(r.nik);
      ipUrea += Number(r.urea) || 0;
      ipNpk += Number(r.npk) || 0;
      ipNpkFormula += Number(r.npkFormula) || 0;
      ipOrganik += Number(r.organik) || 0;
      ipZa += Number(r.za) || 0;
      ipSp36 += Number(r.sp36) || 0;
      ipOrganikCair += Number(r.organikCair) || 0;
    }

    const urea = ktUrea + ipUrea;
    const npk = ktNpk + ipNpk;
    const npkFormula = ktNpkFormula + ipNpkFormula;
    const organik = ktOrganik + ipOrganik;
    const za = ktZa + ipZa;
    const sp36 = ktSp36 + ipSp36;
    const organikCair = ktOrganikCair + ipOrganikCair;
    const grandTotal = urea + npk + npkFormula + organik + za + sp36 + organikCair;

    return {
      ktCount: scopedKartuTani.length,
      ipCount: scopedIpubers.length,
      totalTxCount: scopedKartuTani.length + scopedIpubers.length,
      uniqueFarmersTebus: farmerNikSet.size,
      byType: {
        urea: { kt: ktUrea, ip: ipUrea, total: urea },
        npk: { kt: ktNpk, ip: ipNpk, total: npk },
        npkFormula: { kt: ktNpkFormula, ip: ipNpkFormula, total: npkFormula },
        organik: { kt: ktOrganik, ip: ipOrganik, total: organik },
        za: { kt: ktZa, ip: ipZa, total: za },
        sp36: { kt: ktSp36, ip: ipSp36, total: sp36 },
        organikCair: { kt: ktOrganikCair, ip: ipOrganikCair, total: organikCair },
      },
      grandTotal,
    };
  }, [scopedKartuTani, scopedIpubers]);

  // Detailed MT totals (memoized for instant re-renders)
  const detailedMtTotals = useMemo(
    () =>
      records.reduce(
        (acc, r) => {
          const u1 = Number(r.pupukUreaMT1) || 0;
          const n1 = Number(r.pupukNpkMT1) || 0;
          const nf1 = Number(r.pupukNpkFormulaMT1) || 0;
          const o1 = Number(r.pupukOrganikMT1) || 0;
          const z1 = Number(r.pupukZaMT1) || 0;
          const sp1 = Number(r.pupukSp36MT1) || 0;
          const oc1 = Number(r.pupukOrganikCairMT1) || 0;
          const l1 = Number(r.luasLahanMT1) || 0;

          const u2 = Number(r.pupukUreaMT2) || 0;
          const n2 = Number(r.pupukNpkMT2) || 0;
          const nf2 = Number(r.pupukNpkFormulaMT2) || 0;
          const o2 = Number(r.pupukOrganikMT2) || 0;
          const z2 = Number(r.pupukZaMT2) || 0;
          const sp2 = Number(r.pupukSp36MT2) || 0;
          const oc2 = Number(r.pupukOrganikCairMT2) || 0;
          const l2 = Number(r.luasLahanMT2) || 0;

          const u3 = Number(r.pupukUreaMT3) || 0;
          const n3 = Number(r.pupukNpkMT3) || 0;
          const nf3 = Number(r.pupukNpkFormulaMT3) || 0;
          const o3 = Number(r.pupukOrganikMT3) || 0;
          const z3 = Number(r.pupukZaMT3) || 0;
          const sp3 = Number(r.pupukSp36MT3) || 0;
          const oc3 = Number(r.pupukOrganikCairMT3) || 0;
          const l3 = Number(r.luasLahanMT3) || 0;

          acc.mt1.urea += u1;
          acc.mt1.npk += n1;
          acc.mt1.npkFormula += nf1;
          acc.mt1.organik += o1;
          acc.mt1.za += z1;
          acc.mt1.sp36 += sp1;
          acc.mt1.organikCair += oc1;
          acc.mt1.lahan += l1;
          acc.mt1.pupuk += u1 + n1 + nf1 + o1 + z1 + sp1 + oc1;

          acc.mt2.urea += u2;
          acc.mt2.npk += n2;
          acc.mt2.npkFormula += nf2;
          acc.mt2.organik += o2;
          acc.mt2.za += z2;
          acc.mt2.sp36 += sp2;
          acc.mt2.organikCair += oc2;
          acc.mt2.lahan += l2;
          acc.mt2.pupuk += u2 + n2 + nf2 + o2 + z2 + sp2 + oc2;

          acc.mt3.urea += u3;
          acc.mt3.npk += n3;
          acc.mt3.npkFormula += nf3;
          acc.mt3.organik += o3;
          acc.mt3.za += z3;
          acc.mt3.sp36 += sp3;
          acc.mt3.organikCair += oc3;
          acc.mt3.lahan += l3;
          acc.mt3.pupuk += u3 + n3 + nf3 + o3 + z3 + sp3 + oc3;

          return acc;
        },
        {
          mt1: { urea: 0, npk: 0, npkFormula: 0, organik: 0, za: 0, sp36: 0, organikCair: 0, pupuk: 0, lahan: 0 },
          mt2: { urea: 0, npk: 0, npkFormula: 0, organik: 0, za: 0, sp36: 0, organikCair: 0, pupuk: 0, lahan: 0 },
          mt3: { urea: 0, npk: 0, npkFormula: 0, organik: 0, za: 0, sp36: 0, organikCair: 0, pupuk: 0, lahan: 0 },
        }
      ),
    [records]
  );

  const mtTotals = {
    mt1: { pupuk: detailedMtTotals.mt1.pupuk, lahan: detailedMtTotals.mt1.lahan },
    mt2: { pupuk: detailedMtTotals.mt2.pupuk, lahan: detailedMtTotals.mt2.lahan },
    mt3: { pupuk: detailedMtTotals.mt3.pupuk, lahan: detailedMtTotals.mt3.lahan },
  };

  const anomalyFarmers = useMemo(
    () =>
      farmers.filter(
        (f) => f.isMultiPoktan || f.isMultiKios || f.isDuplicateEntry || f.isExceedingMaxLand
      ),
    [farmers]
  );

  // Side-by-Side Comparison Matrix Rows (per fertilizer type) - All 7 types strictly present
  const comparisonRows = useMemo(() => {
    const list = [
      {
        id: 'urea',
        nama: 'Pupuk Urea',
        kode: 'Urea (N)',
        badgeColor: 'bg-blue-100 text-blue-800 border-blue-200',
        barColor: 'bg-blue-600',
        erdkk: stats.totalUrea,
        sk: currentSKDinas?.urea || 0,
        tebus: tebusSummary.byType.urea.total,
        kt: tebusSummary.byType.urea.kt,
        ip: tebusSummary.byType.urea.ip,
      },
      {
        id: 'npk',
        nama: 'Pupuk NPK Phonska',
        kode: 'NPK 15-10-12',
        badgeColor: 'bg-emerald-100 text-emerald-800 border-emerald-200',
        barColor: 'bg-emerald-600',
        erdkk: stats.totalNpk,
        sk: currentSKDinas?.npk || 0,
        tebus: tebusSummary.byType.npk.total,
        kt: tebusSummary.byType.npk.kt,
        ip: tebusSummary.byType.npk.ip,
      },
      {
        id: 'sp36',
        nama: 'Pupuk SP-36',
        kode: 'Fosfat Super',
        badgeColor: 'bg-purple-100 text-purple-800 border-purple-200',
        barColor: 'bg-purple-600',
        erdkk: stats.totalSp36 || 0,
        sk: currentSKDinas?.sp36 || 0,
        tebus: tebusSummary.byType.sp36.total,
        kt: tebusSummary.byType.sp36.kt,
        ip: tebusSummary.byType.sp36.ip,
      },
      {
        id: 'za',
        nama: 'Pupuk ZA',
        kode: 'Amonium Sulfat',
        badgeColor: 'bg-indigo-100 text-indigo-800 border-indigo-200',
        barColor: 'bg-indigo-600',
        erdkk: stats.totalZa,
        sk: currentSKDinas?.za || 0,
        tebus: tebusSummary.byType.za.total,
        kt: tebusSummary.byType.za.kt,
        ip: tebusSummary.byType.za.ip,
      },
      {
        id: 'organik',
        nama: 'Pupuk Organik',
        kode: 'Petroganik / Granul',
        badgeColor: 'bg-amber-100 text-amber-800 border-amber-200',
        barColor: 'bg-amber-600',
        erdkk: stats.totalOrganik,
        sk: currentSKDinas?.organik || 0,
        tebus: tebusSummary.byType.organik.total,
        kt: tebusSummary.byType.organik.kt,
        ip: tebusSummary.byType.organik.ip,
      },
      {
        id: 'organik_cair',
        nama: 'Organik Cair',
        kode: 'POC (Liter)',
        badgeColor: 'bg-lime-100 text-lime-800 border-lime-200',
        barColor: 'bg-lime-600',
        erdkk: stats.totalOrganikCair || 0,
        sk: currentSKDinas?.organikCair || 0,
        tebus: tebusSummary.byType.organikCair.total,
        kt: tebusSummary.byType.organikCair.kt,
        ip: tebusSummary.byType.organikCair.ip,
      },
      {
        id: 'npk_formula',
        nama: 'NPK Formula Khusus',
        kode: 'Kakao/Kopi/Horti',
        badgeColor: 'bg-teal-100 text-teal-800 border-teal-200',
        barColor: 'bg-teal-600',
        erdkk: stats.totalNpkFormula,
        sk: currentSKDinas?.npkFormula || 0,
        tebus: tebusSummary.byType.npkFormula.total,
        kt: tebusSummary.byType.npkFormula.kt,
        ip: tebusSummary.byType.npkFormula.ip,
      },
    ];

    return list.map((item) => {
      const sisaErdkk = item.erdkk - item.tebus;
      const pctErdkk = item.erdkk > 0 ? (item.tebus / item.erdkk) * 100 : 0;

      const sisaSK = item.sk - item.tebus;
      const pctSK = item.sk > 0 ? (item.tebus / item.sk) * 100 : 0;
      const selisihKuota = item.sk - item.erdkk;

      return {
        ...item,
        sisaErdkk,
        pctErdkk,
        sisaSK,
        pctSK,
        selisihKuota,
      };
    });
  }, [stats, currentSKDinas, tebusSummary]);

  // Grand totals for comparisons
  const grandTotalSK = useMemo(() => {
    if (!currentSKDinas) return 0;
    return (
      (currentSKDinas.urea || 0) +
      (currentSKDinas.npk || 0) +
      (currentSKDinas.npkFormula || 0) +
      (currentSKDinas.organik || 0) +
      (currentSKDinas.za || 0) +
      (currentSKDinas.sp36 || 0) +
      (currentSKDinas.organikCair || 0)
    );
  }, [currentSKDinas]);

  const grandTotalTebus = tebusSummary.grandTotal;
  const grandTotalErdkk = stats.grandTotalPupuk;

  const grandSisaErdkk = grandTotalErdkk - grandTotalTebus;
  const grandPctErdkk = grandTotalErdkk > 0 ? (grandTotalTebus / grandTotalErdkk) * 100 : 0;

  const grandSisaSK = grandTotalSK - grandTotalTebus;
  const grandPctSK = grandTotalSK > 0 ? (grandTotalTebus / grandTotalSK) * 100 : 0;
  const grandSelisihSKvsErdkk = grandTotalSK - grandTotalErdkk;

  const handleExportExcel = () => {
    exportMasterDataToExcel(records, `Dashboard_${kecamatan || 'All'}_Pupuk.xlsx`);
  };

  const handleExportPDF = () => {
    const summaryHtml = `
      <div class="summary-cards">
        <div class="card">
          <div class="label">Total Petani (NIK)</div>
          <div class="value">${stats.totalPetani.toLocaleString('id-ID')}</div>
        </div>
        <div class="card">
          <div class="label">Total Tebus Petani</div>
          <div class="value">${formatKg(grandTotalTebus)} Kg</div>
        </div>
        <div class="card">
          <div class="label">Alokasi e-RDKK (Realisasi: ${grandPctErdkk.toFixed(1)}%)</div>
          <div class="value">${formatKg(grandTotalErdkk)} Kg</div>
        </div>
        <div class="card">
          <div class="label">Alokasi SK Dinas (Realisasi: ${grandPctSK.toFixed(1)}%)</div>
          <div class="value">${formatKg(grandTotalSK)} Kg</div>
        </div>
      </div>
    `;

    const tableHtml = `
      <table>
        <thead>
          <tr>
            <th>Jenis Pupuk</th>
            <th>Realisasi Tebus (Kg)</th>
            <th>Alokasi e-RDKK (Kg)</th>
            <th>Sisa e-RDKK (Kg)</th>
            <th>% e-RDKK</th>
            <th>Alokasi SK Dinas (Kg)</th>
            <th>Sisa SK Dinas (Kg)</th>
            <th>% SK Dinas</th>
          </tr>
        </thead>
        <tbody>
          ${comparisonRows
            .map(
              (r) => `
            <tr>
              <td><strong>${r.nama}</strong></td>
              <td style="color:#0f766e;font-weight:bold;">${formatKg(r.tebus)}</td>
              <td>${formatKg(r.erdkk)}</td>
              <td style="color:${r.sisaErdkk < 0 ? '#b91c1c' : '#15803d'}">${formatKg(r.sisaErdkk)}</td>
              <td><strong>${r.pctErdkk.toFixed(1)}%</strong></td>
              <td>${formatKg(r.sk)}</td>
              <td style="color:${r.sisaSK < 0 ? '#b91c1c' : '#15803d'}">${formatKg(r.sisaSK)}</td>
              <td><strong>${r.pctSK.toFixed(1)}%</strong></td>
            </tr>
          `
            )
            .join('')}
        </tbody>
        <tfoot>
          <tr style="background:#0f172a;color:white;font-weight:bold;">
            <td>TOTAL SEMUA JENIS PUPUK</td>
            <td style="color:#2dd4bf;">${formatKg(grandTotalTebus)}</td>
            <td>${formatKg(grandTotalErdkk)}</td>
            <td>${formatKg(grandSisaErdkk)}</td>
            <td>${grandPctErdkk.toFixed(1)}%</td>
            <td>${formatKg(grandTotalSK)}</td>
            <td>${formatKg(grandSisaSK)}</td>
            <td>${grandPctSK.toFixed(1)}%</td>
          </tr>
        </tfoot>
      </table>
    `;

    exportHtmlReportToPDF(
      `Dashboard & Rekapitulasi Komparasi e-RDKK vs SK Dinas ${kecamatan ? `Kecamatan ${kecamatan}` : ''}`,
      `Rincian Alokasi e-RDKK, Alokasi SK Dinas, Penebusan Transaksi Petani, dan Sisa Kuota Realisasi`,
      tableHtml,
      summaryHtml
    );
  };

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-sm sm:text-base font-black text-slate-900 flex items-center gap-2">
              <Scale className="w-4 h-4 text-teal-600" />
              <span>
                {isKecamatanView
                  ? `Dashboard Realisasi & Komparasi Alokasi Kecamatan ${kecamatan}`
                  : 'Dashboard Utama & Konsolidasi Alokasi Pupuk Bersubsidi'}
              </span>
            </h3>
            {kecamatan && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-teal-100 text-teal-800 border border-teal-200">
                {kabupaten}
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Monitoring perbandingan Realisasi Penebusan Petani vs Alokasi e-RDKK dan Alokasi SK Dinas per jenis pupuk
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          {isKecamatanView && (
            <button
              onClick={() => setIsSKModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-600 text-white text-xs font-bold transition shadow-xs cursor-pointer"
              title="Input atau ubah kuota SK Dinas per Kecamatan"
            >
              {currentSKDinas ? <Edit3 className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
              <span>{currentSKDinas ? 'Edit Alokasi SK Dinas' : 'Input Alokasi SK Dinas'}</span>
            </button>
          )}

          <button
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold transition shadow-xs cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Excel</span>
          </button>

          <button
            onClick={handleExportPDF}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold transition shadow-xs cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Export PDF</span>
          </button>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* SIDE-BY-SIDE HERO COMPARISON PANEL: e-RDKK VS SK DINAS VS REALISASI TEBUS */}
      {/* ========================================================================= */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        {/* Panel 1: REALISASI TRANSAKSI PENEBUSAN PETANI (Kartu Tani + i-Pubers) */}
        <div className="bg-gradient-to-br from-slate-900 via-slate-850 to-teal-950 text-white rounded-2xl p-4 border border-teal-800/40 shadow-md flex flex-col justify-between relative overflow-hidden">
          <div className="absolute top-0 right-0 w-32 h-32 bg-teal-500/10 rounded-full blur-2xl pointer-events-none"></div>

          <div>
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black uppercase tracking-wider text-teal-300 flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-teal-400" />
                <span>Realisasi Penebusan Petani</span>
              </span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-teal-500/20 text-teal-200 border border-teal-400/30">
                {tebusSummary.totalTxCount.toLocaleString('id-ID')} Transaksi
              </span>
            </div>

            <div className="mt-2.5">
              <div className="text-2xl sm:text-3xl font-black text-white tracking-tight">
                {formatKg(grandTotalTebus)}{' '}
                <span className="text-xs sm:text-sm font-medium text-teal-300">
                  Kg ({(grandTotalTebus / 1000).toFixed(2)} Ton)
                </span>
              </div>
              <div className="text-[11px] text-teal-200/80 mt-1 flex items-center gap-2">
                <span>{tebusSummary.uniqueFarmersTebus.toLocaleString('id-ID')} Petani Penebus</span>
                <span>&bull;</span>
                <span>KT: {tebusSummary.ktCount} | IP: {tebusSummary.ipCount}</span>
              </div>
            </div>
          </div>

          <div className="mt-3.5 pt-3 border-t border-teal-700/30 flex items-center justify-between text-xs">
            <button
              onClick={() => onNavigateTab('transaksi_petani')}
              className="text-[11px] font-bold text-teal-300 hover:text-white flex items-center gap-1 transition cursor-pointer"
            >
              <span>Buka Log Transaksi Detail</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
            <span className="text-[10px] text-slate-400">Penebusan Resmi</span>
          </div>
        </div>

        {/* Panel 2: ALOKASI e-RDKK & SISA KUOTA */}
        <div className="bg-white rounded-2xl p-4 border-t-4 border-t-emerald-600 border-x border-b border-slate-200/90 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-emerald-600" />
                <span>Alokasi e-RDKK</span>
              </span>
              <span
                className={`text-[10px] font-black px-2 py-0.5 rounded-full border ${
                  grandPctErdkk > 100
                    ? 'bg-rose-100 text-rose-800 border-rose-300'
                    : grandPctErdkk >= 85
                    ? 'bg-amber-100 text-amber-800 border-amber-300'
                    : 'bg-emerald-100 text-emerald-800 border-emerald-300'
                }`}
              >
                Realisasi: {grandPctErdkk.toFixed(1)}%
              </span>
            </div>

            <div className="mt-2.5">
              <div className="text-xl sm:text-2xl font-black text-slate-900">
                {formatKg(grandTotalErdkk)}{' '}
                <span className="text-xs font-semibold text-slate-500">
                  Kg ({(grandTotalErdkk / 1000).toFixed(2)} Ton)
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between text-xs">
                <span className="text-slate-500">Sisa Kuota e-RDKK:</span>
                <span
                  className={`font-black ${
                    grandSisaErdkk < 0 ? 'text-rose-600' : 'text-emerald-700'
                  }`}
                >
                  {formatKg(grandSisaErdkk)} Kg
                </span>
              </div>
            </div>

            {/* Progress Bar */}
            <div className="mt-2.5">
              <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                <div
                  className={`h-2 rounded-full transition-all duration-500 ${
                    grandPctErdkk > 100
                      ? 'bg-rose-500'
                      : grandPctErdkk >= 85
                      ? 'bg-amber-500'
                      : 'bg-emerald-600'
                  }`}
                  style={{ width: `${Math.min(grandPctErdkk, 100)}%` }}
                ></div>
              </div>
            </div>
          </div>

          <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
            <span>By Name By NIK: {stats.totalPetani.toLocaleString('id-ID')} NIK</span>
            <span className="font-bold text-slate-700">{formatHa(stats.totalLuasLahanHa)} Ha</span>
          </div>
        </div>

        {/* Panel 3: ALOKASI SK DINAS & SISA KUOTA */}
        <div className="bg-white rounded-2xl p-4 border-t-4 border-t-teal-600 border-x border-b border-slate-200/90 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <FileSpreadsheet className="w-3.5 h-3.5 text-teal-600" />
                <span>Alokasi SK Dinas</span>
              </span>
              {currentSKDinas ? (
                <span
                  className={`text-[10px] font-black px-2 py-0.5 rounded-full border ${
                    grandPctSK > 100
                      ? 'bg-rose-100 text-rose-800 border-rose-300'
                      : grandPctSK >= 85
                      ? 'bg-amber-100 text-amber-800 border-amber-300'
                      : 'bg-teal-100 text-teal-800 border-teal-300'
                  }`}
                >
                  Realisasi: {grandPctSK.toFixed(1)}%
                </span>
              ) : (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                  Belum Diisi
                </span>
              )}
            </div>

            <div className="mt-2.5">
              <div className="text-xl sm:text-2xl font-black text-slate-900">
                {currentSKDinas ? (
                  <>
                    {formatKg(grandTotalSK)}{' '}
                    <span className="text-xs font-semibold text-slate-500">
                      Kg ({(grandTotalSK / 1000).toFixed(2)} Ton)
                    </span>
                  </>
                ) : (
                  <span className="text-slate-400 text-base font-bold">
                    0 Kg (Klik tombol input)
                  </span>
                )}
              </div>

              <div className="mt-1 flex items-center justify-between text-xs">
                <span className="text-slate-500">Sisa Kuota SK Dinas:</span>
                <span
                  className={`font-black ${
                    grandSisaSK < 0 ? 'text-rose-600' : 'text-teal-700'
                  }`}
                >
                  {formatKg(grandSisaSK)} Kg
                </span>
              </div>
            </div>

            {/* Progress Bar */}
            <div className="mt-2.5">
              <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                <div
                  className={`h-2 rounded-full transition-all duration-500 ${
                    grandPctSK > 100
                      ? 'bg-rose-500'
                      : grandPctSK >= 85
                      ? 'bg-amber-500'
                      : 'bg-teal-600'
                  }`}
                  style={{ width: `${Math.min(grandPctSK, 100)}%` }}
                ></div>
              </div>
            </div>
          </div>

          <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px]">
            {currentSKDinas?.nomorSK ? (
              <span className="text-slate-500 truncate max-w-[180px]" title={currentSKDinas.nomorSK}>
                SK: {currentSKDinas.nomorSK}
              </span>
            ) : (
              <span className="text-slate-400 italic">SK belum ditetapkan</span>
            )}
            {isKecamatanView && (
              <button
                type="button"
                onClick={() => setIsSKModalOpen(true)}
                className="text-[11px] font-bold text-teal-700 hover:text-teal-900 underline cursor-pointer"
              >
                {currentSKDinas ? 'Edit Kuota SK' : 'Input SK Sekarang'}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* SIDE-BY-SIDE REKAPITULASI COMPARISON TABLE: e-RDKK VS SK DINAS PER PUPUK */}
      {/* ========================================================================= */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-gradient-to-r from-slate-50 via-teal-50/40 to-emerald-50/40">
          <div>
            <h4 className="text-xs sm:text-sm font-black text-slate-900 flex items-center gap-2">
              <Scale className="w-4 h-4 text-teal-700" />
              <span>
                Matriks Rekapitulasi Komparasi Berdampingan: e-RDKK vs SK Dinas vs Realisasi Penebusan
              </span>
            </h4>
            <p className="text-[11px] text-slate-600 mt-0.5">
              Perhitungan terpadu realisasi tebus, sisa kuota, persentase penyerapan, dan selisih per jenis pupuk
            </p>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
              <span>e-RDKK Resmi</span>
            </span>
            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-teal-100 text-teal-800">
              <span className="w-1.5 h-1.5 rounded-full bg-teal-500"></span>
              <span>SK Dinas</span>
            </span>
          </div>
        </div>

        {/* Responsive Table */}
        <div className="overflow-x-auto max-h-[65vh]">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-900 text-white font-black text-[10px] uppercase tracking-wider sticky top-0 z-20 shadow-xs">
              <tr>
                <th rowSpan={2} className="py-3 px-3 bg-slate-900 border-r border-slate-750">
                  Jenis Pupuk Bersubsidi
                </th>
                <th colSpan={3} className="py-2 px-2 text-center bg-teal-950 border-r border-slate-750 text-teal-300">
                  Realisasi Penebusan Petani
                </th>
                <th colSpan={3} className="py-2 px-2 text-center bg-emerald-950 border-r border-slate-750 text-emerald-300">
                  Alokasi e-RDKK & Rekap Sisa
                </th>
                <th colSpan={3} className="py-2 px-2 text-center bg-cyan-950 border-r border-slate-750 text-cyan-300">
                  Alokasi SK Dinas & Rekap Sisa
                </th>
                <th rowSpan={2} className="py-3 px-3 text-right bg-slate-900">
                  Selisih (SK - eRDKK)
                </th>
              </tr>
              <tr className="border-t border-slate-750 text-[9px]">
                {/* Penebusan */}
                <th className="py-1.5 px-2 text-right bg-teal-900/90 text-teal-200">Kartu Tani</th>
                <th className="py-1.5 px-2 text-right bg-teal-900/90 text-teal-200">i-Pubers</th>
                <th className="py-1.5 px-2 text-right bg-teal-950 font-black text-white border-r border-slate-750">
                  Total Tebus
                </th>

                {/* e-RDKK */}
                <th className="py-1.5 px-2 text-right bg-emerald-900/90 text-emerald-200">Alokasi (Kg)</th>
                <th className="py-1.5 px-2 text-right bg-emerald-900/90 text-emerald-200">Sisa (Kg)</th>
                <th className="py-1.5 px-2 text-right bg-emerald-950 font-black text-emerald-300 border-r border-slate-750">
                  % Realisasi
                </th>

                {/* SK Dinas */}
                <th className="py-1.5 px-2 text-right bg-cyan-900/90 text-cyan-200">Alokasi (Kg)</th>
                <th className="py-1.5 px-2 text-right bg-cyan-900/90 text-cyan-200">Sisa (Kg)</th>
                <th className="py-1.5 px-2 text-right bg-cyan-950 font-black text-cyan-300 border-r border-slate-750">
                  % Realisasi
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100 font-medium text-slate-800">
              {comparisonRows.map((r, idx) => {
                const isOverErdkk = r.sisaErdkk < 0;
                const isOverSK = r.sisaSK < 0;

                return (
                  <tr key={idx} className="hover:bg-teal-50/40 transition">
                    {/* Fertilizer Name */}
                    <td className="py-2.5 px-3 border-r border-slate-100">
                      <div className="flex items-center gap-2">
                        <span className={`w-2 h-2 rounded-full ${r.barColor}`}></span>
                        <div>
                          <span className="font-bold text-slate-900 block">{r.nama}</span>
                          <span className="text-[10px] text-slate-500">{r.kode}</span>
                        </div>
                      </div>
                    </td>

                    {/* Tebus Kartu Tani */}
                    <td className="py-2.5 px-2 text-right font-semibold text-slate-600">
                      {formatKg(r.kt)}
                    </td>

                    {/* Tebus i-Pubers */}
                    <td className="py-2.5 px-2 text-right font-semibold text-slate-600">
                      {formatKg(r.ip)}
                    </td>

                    {/* Total Tebus */}
                    <td className="py-2.5 px-2 text-right font-black text-teal-800 bg-teal-50/50 border-r border-slate-200">
                      {formatKg(r.tebus)}
                    </td>

                    {/* Alokasi e-RDKK */}
                    <td className="py-2.5 px-2 text-right font-bold text-slate-800">
                      {formatKg(r.erdkk)}
                    </td>

                    {/* Sisa e-RDKK */}
                    <td
                      className={`py-2.5 px-2 text-right font-black ${
                        isOverErdkk ? 'text-rose-600 bg-rose-50/60' : 'text-emerald-700'
                      }`}
                    >
                      {formatKg(r.sisaErdkk)}
                    </td>

                    {/* % Realisasi e-RDKK */}
                    <td className="py-2.5 px-2 text-right border-r border-slate-200">
                      <span
                        className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-black ${
                          r.pctErdkk > 100
                            ? 'bg-rose-100 text-rose-800'
                            : r.pctErdkk >= 85
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {r.pctErdkk.toFixed(1)}%
                      </span>
                    </td>

                    {/* Alokasi SK Dinas */}
                    <td className="py-2.5 px-2 text-right font-bold text-slate-800">
                      {formatKg(r.sk)}
                    </td>

                    {/* Sisa SK Dinas */}
                    <td
                      className={`py-2.5 px-2 text-right font-black ${
                        isOverSK ? 'text-rose-600 bg-rose-50/60' : 'text-teal-700'
                      }`}
                    >
                      {formatKg(r.sisaSK)}
                    </td>

                    {/* % Realisasi SK Dinas */}
                    <td className="py-2.5 px-2 text-right border-r border-slate-200">
                      <span
                        className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-black ${
                          r.pctSK > 100
                            ? 'bg-rose-100 text-rose-800'
                            : r.pctSK >= 85
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-teal-100 text-teal-800'
                        }`}
                      >
                        {r.pctSK.toFixed(1)}%
                      </span>
                    </td>

                    {/* Selisih SK vs e-RDKK */}
                    <td
                      className={`py-2.5 px-3 text-right font-bold ${
                        r.selisihKuota > 0
                          ? 'text-teal-700'
                          : r.selisihKuota < 0
                          ? 'text-amber-700'
                          : 'text-slate-400'
                      }`}
                    >
                      {r.selisihKuota > 0 ? `+${formatKg(r.selisihKuota)}` : formatKg(r.selisihKuota)}
                    </td>
                  </tr>
                );
              })}
            </tbody>

            {/* Sticky Table Footer (Grand Totals) */}
            <tfoot className="bg-slate-950 text-white font-black text-xs border-t-2 border-slate-700 sticky bottom-0 z-20 shadow-lg">
              <tr>
                <td className="py-3 px-3 uppercase tracking-wide bg-slate-950 border-r border-slate-800">
                  TOTAL SEMUA JENIS (Kg)
                </td>

                <td className="py-3 px-2 text-right text-teal-300 bg-teal-950/60">
                  {formatKg(
                    comparisonRows.reduce((sum, r) => sum + r.kt, 0)
                  )}
                </td>

                <td className="py-3 px-2 text-right text-teal-300 bg-teal-950/60">
                  {formatKg(
                    comparisonRows.reduce((sum, r) => sum + r.ip, 0)
                  )}
                </td>

                <td className="py-3 px-2 text-right text-teal-300 font-extrabold text-sm bg-teal-950 border-r border-slate-800">
                  {formatKg(grandTotalTebus)}
                </td>

                {/* e-RDKK Grand Totals */}
                <td className="py-3 px-2 text-right text-emerald-300 bg-emerald-950/60">
                  {formatKg(grandTotalErdkk)}
                </td>

                <td
                  className={`py-3 px-2 text-right font-bold ${
                    grandSisaErdkk < 0 ? 'text-rose-400' : 'text-emerald-300'
                  } bg-emerald-950/60`}
                >
                  {formatKg(grandSisaErdkk)}
                </td>

                <td className="py-3 px-2 text-right text-emerald-200 font-extrabold bg-emerald-950 border-r border-slate-800">
                  {grandPctErdkk.toFixed(1)}%
                </td>

                {/* SK Dinas Grand Totals */}
                <td className="py-3 px-2 text-right text-cyan-300 bg-cyan-950/60">
                  {formatKg(grandTotalSK)}
                </td>

                <td
                  className={`py-3 px-2 text-right font-bold ${
                    grandSisaSK < 0 ? 'text-rose-400' : 'text-cyan-300'
                  } bg-cyan-950/60`}
                >
                  {formatKg(grandSisaSK)}
                </td>

                <td className="py-3 px-2 text-right text-cyan-200 font-extrabold bg-cyan-950 border-r border-slate-800">
                  {grandPctSK.toFixed(1)}%
                </td>

                {/* Delta */}
                <td
                  className={`py-3 px-3 text-right ${
                    grandSelisihSKvsErdkk > 0
                      ? 'text-teal-300'
                      : grandSelisihSKvsErdkk < 0
                      ? 'text-amber-300'
                      : 'text-slate-400'
                  }`}
                >
                  {grandSelisihSKvsErdkk > 0
                    ? `+${formatKg(grandSelisihSKvsErdkk)}`
                    : formatKg(grandSelisihSKvsErdkk)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* KPI STATS CARDS & EARLY WARNING */}
      {/* ========================================================================= */}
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

      {/* Main KPI Stats Cards */}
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
            <span className="text-lg sm:text-xl font-black text-slate-900">{stats.totalPetani.toLocaleString('id-ID')}</span>
            <span className="text-[10px] text-slate-500 font-medium">petani unik</span>
          </div>
          <div className="mt-1.5 text-[10px] text-slate-500 flex items-center justify-between border-t border-slate-100 pt-1.5">
            <span>Baris Record Master:</span>
            <span className="font-bold text-slate-800">{stats.totalRecords.toLocaleString('id-ID')} baris</span>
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

      {/* Row: Musim Tanam Comparison & Top Commodities */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
        {/* Musim Tanam Breakdown */}
        <div className="bg-white rounded-xl p-4 border border-slate-200/80 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <h4 className="text-xs sm:text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-emerald-600" />
                <span>Alokasi per Musim Tanam (MT)</span>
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
                <span>Alokasi Berdasarkan Komoditas</span>
              </h4>
              <span className="text-[10px] font-semibold text-slate-400">Prioritas</span>
            </div>

            <div className="space-y-2">
              {commodities.slice(0, 4).map((com, idx) => (
                <div key={idx} className="flex items-center justify-between p-2 rounded-lg bg-slate-50 border border-slate-100 text-xs">
                  <div>
                    <div className="font-bold text-slate-800">{com.komoditas}</div>
                    <div className="text-[10px] text-slate-500">{com.totalPetani.toLocaleString('id-ID')} Petani</div>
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
                <span>Indikasi Anomali NIK Terbaru</span>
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

      {/* Modal Input/Edit Alokasi SK Dinas */}
      {isKecamatanView && (
        <ModalAlokasiSKDinas
          isOpen={isSKModalOpen}
          onClose={() => setIsSKModalOpen(false)}
          kabupaten={kabupaten}
          kecamatan={kecamatan}
          existingData={currentSKDinas}
          erdkkStats={stats}
          onSave={handleSaveSKDinas}
          onDelete={handleDeleteSKDinas}
        />
      )}
    </div>
  );
};
