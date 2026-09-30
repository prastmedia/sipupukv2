import React, { useState, useMemo } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  Layers,
  Search,
  Store,
  Users,
  Calendar,
  AlertCircle,
  TrendingUp,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';
import { PetaniRecord, FarmerAggregated } from '../types/fertilizer';
import { TransaksiKartuTani, TransaksiIpubers } from '../types/transaksi';
import { formatKg } from '../utils/analytics';
import { isSameKios } from '../utils/kiosUtils';
import { resolvePoktanName } from '../utils/poktanUtils';
import {
  exportMonitoringTransaksiToExcel,
  MonitoringExportRow,
  MonitoringKiosExportRow,
} from '../utils/excelHandler';
import {
  computeKecamatanMonitoringData,
  FarmerMonitoringRow,
  FertilizerBreakdown,
  createEmptyBreakdown,
  sumBreakdowns,
  diffBreakdowns,
  checkExceeded,
} from '../utils/monitoringCalculations';
import { ModalDetailMonitoringKios } from './ModalDetailMonitoringKios';
import { BULAN_LIST, getMusimTanamFromDate } from '../utils/transaksiStorage';

export { getMusimTanamFromDate };

interface MonitoringTransaksiPetaniViewProps {
  records: PetaniRecord[];
  farmers: FarmerAggregated[];
  kartuTaniRecords?: TransaksiKartuTani[];
  ipubersRecords?: TransaksiIpubers[];
  selectedKabupaten: string;
  selectedKecamatan: string;
}

export type MusimTanamFilter = 'all' | 'MT1' | 'MT2' | 'MT3';
export type StatusFilter = 'all' | 'melebihi' | 'sesuai' | 'belum_tebus';
export type MultiKiosFilter = 'all' | 'multi_kios' | 'multi_erdkk' | 'cross_kios';

export const MonitoringTransaksiPetaniView: React.FC<MonitoringTransaksiPetaniViewProps> = ({
  records,
  farmers,
  kartuTaniRecords = [],
  ipubersRecords = [],
  selectedKabupaten,
  selectedKecamatan,
}) => {
  const [selectedMT, setSelectedMT] = useState<MusimTanamFilter>('all');
  const [selectedBulan, setSelectedBulan] = useState<string>('');
  const [selectedStatus, setSelectedStatus] = useState<StatusFilter>('all');
  const [multiKiosFilter, setMultiKiosFilter] = useState<MultiKiosFilter>('all');
  const [filterKios, setFilterKios] = useState('');
  const [filterPoktan, setFilterPoktan] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 12;

  // Selected farmer & initial Kios key for detail modal
  const [detailFarmerState, setDetailFarmerState] = useState<{
    farmer: FarmerMonitoringRow;
    initialKiosKey: string;
  } | null>(null);

  // Compute Monitoring Rows where each row = Composite Identity (NIK/KTP + Nama Pengecer)
  const monitoringData: FarmerMonitoringRow[] = useMemo(() => {
    return computeKecamatanMonitoringData(
      farmers,
      records,
      kartuTaniRecords,
      ipubersRecords,
      selectedKabupaten,
      selectedKecamatan
    );
  }, [
    farmers,
    records,
    kartuTaniRecords,
    ipubersRecords,
    selectedKabupaten,
    selectedKecamatan,
  ]);

  // Distinct Kios Pengecer (PPTS) & Poktan options for filters
  const { kiosOptions, poktanOptions } = useMemo(() => {
    const kiosMap = new Map<string, string>();
    const poktanSet = new Set<string>();

    for (let i = 0; i < monitoringData.length; i++) {
      const r = monitoringData[i];
      if (r.namaPoktan && r.namaPoktan !== '-') {
        r.namaPoktan.split(',').forEach((p) => {
          const cleanP = p.trim();
          if (cleanP) poktanSet.add(cleanP);
        });
      }
      if (r.kiosKey && (r.namaKios !== '-' || r.kodeKios !== '-')) {
        const label =
          r.kodeKios && r.kodeKios !== '-'
            ? `${r.namaKios} — Kode: ${r.kodeKios}`
            : `${r.namaKios} (Tanpa Kode)`;
        if (!kiosMap.has(r.kiosKey)) {
          kiosMap.set(r.kiosKey, label);
        }
      }
    }

    return {
      kiosOptions: Array.from(kiosMap.entries()).sort((a, b) => a[1].localeCompare(b[1])),
      poktanOptions: Array.from(poktanSet).sort((a, b) => a.localeCompare(b)),
    };
  }, [monitoringData]);

  // Helper to get active metrics for a (NIK + Nama Pengecer) row respecting selectedBulan & selectedMT
  const getActiveRowMetrics = (row: FarmerMonitoringRow) => {
    if (selectedBulan) {
      const mEntry =
        row.monthlyBreakdowns.find((m) => m.bulan === selectedBulan) ||
        row.monthlyBreakdowns[0];
      const mtOfMonth = mEntry.musimTanam;
      const alok =
        mtOfMonth === 'MT1'
          ? row.alokasiMT1
          : mtOfMonth === 'MT2'
          ? row.alokasiMT2
          : row.alokasiMT3;
      const kt = mEntry.kt;
      const ip = mEntry.ip;
      const tebus = mEntry.tebus;
      const sisa = diffBreakdowns(alok, tebus);
      const chk = checkExceeded(alok, tebus);

      return {
        alok,
        kt,
        ip,
        tebus,
        sisa,
        status: chk.status,
        exceededList: chk.exceededList,
        ktTxCount: mEntry.ktTxCount,
        ipTxCount: mEntry.ipTxCount,
        activePeriodLabel: `Bulan ${selectedBulan} (${mtOfMonth})`,
      };
    }

    const alok =
      selectedMT === 'MT1'
        ? row.alokasiMT1
        : selectedMT === 'MT2'
        ? row.alokasiMT2
        : selectedMT === 'MT3'
        ? row.alokasiMT3
        : row.alokasiTahunan;
    const kt =
      selectedMT === 'MT1'
        ? row.ktMT1
        : selectedMT === 'MT2'
        ? row.ktMT2
        : selectedMT === 'MT3'
        ? row.ktMT3
        : row.ktTahunan;
    const ip =
      selectedMT === 'MT1'
        ? row.ipMT1
        : selectedMT === 'MT2'
        ? row.ipMT2
        : selectedMT === 'MT3'
        ? row.ipMT3
        : row.ipTahunan;
    const tebus =
      selectedMT === 'MT1'
        ? row.tebusMT1
        : selectedMT === 'MT2'
        ? row.tebusMT2
        : selectedMT === 'MT3'
        ? row.tebusMT3
        : row.tebusTahunan;
    const sisa =
      selectedMT === 'MT1'
        ? row.sisaMT1
        : selectedMT === 'MT2'
        ? row.sisaMT2
        : selectedMT === 'MT3'
        ? row.sisaMT3
        : row.sisaTahunan;

    let status: 'MELEBIHI' | 'SESUAI' | 'BELUM_TEBUS';
    let exceededList: string[];

    if (selectedMT === 'MT1') {
      status = row.statusMT1;
      exceededList = row.exceededMT1List;
    } else if (selectedMT === 'MT2') {
      status = row.statusMT2;
      exceededList = row.exceededMT2List;
    } else if (selectedMT === 'MT3') {
      status = row.statusMT3;
      exceededList = row.exceededMT3List;
    } else {
      if (
        row.statusMT1 === 'MELEBIHI' ||
        row.statusMT2 === 'MELEBIHI' ||
        row.statusMT3 === 'MELEBIHI' ||
        row.statusTahunan === 'MELEBIHI'
      ) {
        status = 'MELEBIHI';
      } else if (row.statusTahunan === 'SESUAI') {
        status = 'SESUAI';
      } else {
        status = 'BELUM_TEBUS';
      }
      exceededList = row.exceededTahunanList;
    }

    // Count transactions in active MT
    const ktTxCount =
      selectedMT === 'all'
        ? row.ktTransactions.length
        : row.monthlyBreakdowns
            .filter((m) => m.musimTanam === selectedMT)
            .reduce((acc, m) => acc + m.ktTxCount, 0);
    const ipTxCount =
      selectedMT === 'all'
        ? row.ipTransactions.length
        : row.monthlyBreakdowns
            .filter((m) => m.musimTanam === selectedMT)
            .reduce((acc, m) => acc + m.ipTxCount, 0);

    return {
      alok,
      kt,
      ip,
      tebus,
      sisa,
      status,
      exceededList,
      ktTxCount,
      ipTxCount,
      activePeriodLabel:
        selectedMT === 'MT1'
          ? 'MT1 (Januari - April)'
          : selectedMT === 'MT2'
          ? 'MT2 (Mei - Agustus)'
          : selectedMT === 'MT3'
          ? 'MT3 (September - Desember)'
          : '1 Tahun (MT1 + MT2 + MT3)',
    };
  };

  // Overall Kecamatan KPI and 7-Fertilizer Summary
  const overallStats = useMemo(() => {
    let overCountMT1 = 0;
    let overCountMT2 = 0;
    let overCountMT3 = 0;
    let overCountTotal = 0;
    let activeIdentitiesCount = 0;
    const uniqueNiksSet = new Set<string>();
    const multiKiosNiksSet = new Set<string>();
    let multiKiosRowsCount = 0;

    let alokasiAll = createEmptyBreakdown();
    let ktAll = createEmptyBreakdown();
    let ipAll = createEmptyBreakdown();
    let tebusAll = createEmptyBreakdown();

    for (let i = 0; i < monitoringData.length; i++) {
      const row = monitoringData[i];
      uniqueNiksSet.add(row.ktp);
      if (row.isMultiKios) {
        multiKiosNiksSet.add(row.ktp);
        multiKiosRowsCount++;
      }

      if (row.statusMT1 === 'MELEBIHI') overCountMT1++;
      if (row.statusMT2 === 'MELEBIHI') overCountMT2++;
      if (row.statusMT3 === 'MELEBIHI') overCountMT3++;

      const isAnyOver =
        row.statusMT1 === 'MELEBIHI' ||
        row.statusMT2 === 'MELEBIHI' ||
        row.statusMT3 === 'MELEBIHI' ||
        row.statusTahunan === 'MELEBIHI';
      if (isAnyOver) overCountTotal++;

      const m = getActiveRowMetrics(row);
      if (m.tebus.total > 0) activeIdentitiesCount++;

      alokasiAll = sumBreakdowns(alokasiAll, m.alok);
      ktAll = sumBreakdowns(ktAll, m.kt);
      ipAll = sumBreakdowns(ipAll, m.ip);
      tebusAll = sumBreakdowns(tebusAll, m.tebus);
    }

    const sisaAll = diffBreakdowns(alokasiAll, tebusAll);

    return {
      totalIdentities: monitoringData.length,
      totalUniqueNiks: uniqueNiksSet.size,
      overCountMT1,
      overCountMT2,
      overCountMT3,
      overCountTotal,
      activeIdentitiesCount,
      belumTebusCount: monitoringData.length - activeIdentitiesCount,
      multiKiosNiksCount: multiKiosNiksSet.size,
      multiKiosRowsCount,
      alokasiAll,
      ktAll,
      ipAll,
      tebusAll,
      sisaAll,
    };
  }, [monitoringData, selectedMT, selectedBulan]);

  // Filtered monitoring rows
  const filteredRows = useMemo(() => {
    return monitoringData.filter((row) => {
      // Kios filter check (strict match on this row's Nama Pengecer + Kode Kios Pengecer)
      if (filterKios && row.kiosKey !== filterKios) {
        return false;
      }

      // Multi-Kios / Multi-eRDKK filter check
      if (multiKiosFilter === 'multi_kios' && !row.isMultiKios) return false;
      if (multiKiosFilter === 'multi_erdkk' && !row.isMultiErdkk) return false;
      if (multiKiosFilter === 'cross_kios' && !row.hasCrossKiosTx) return false;

      // Status check (respecting selectedMT and selectedBulan for this NIK + Nama Pengecer row)
      const { status } = getActiveRowMetrics(row);
      if (selectedStatus === 'melebihi' && status !== 'MELEBIHI') return false;
      if (selectedStatus === 'sesuai' && status !== 'SESUAI') return false;
      if (selectedStatus === 'belum_tebus' && status !== 'BELUM_TEBUS') return false;

      if (filterPoktan && !row.namaPoktan.includes(filterPoktan)) return false;

      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase().trim();
        const match =
          row.ktp.toLowerCase().includes(q) ||
          row.namaKios.toLowerCase().includes(q) ||
          row.kodeKios.toLowerCase().includes(q) ||
          row.namaPetani.toLowerCase().includes(q) ||
          row.namaPoktan.toLowerCase().includes(q) ||
          row.desa.toLowerCase().includes(q);
        if (!match) return false;
      }

      return true;
    });
  }, [
    monitoringData,
    selectedMT,
    selectedBulan,
    selectedStatus,
    multiKiosFilter,
    filterKios,
    filterPoktan,
    searchTerm,
  ]);

  // Sorting State
  const [sortKey, setSortKey] = useState<string>('ktp');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const handleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const renderSortIcon = (key: string) => {
    if (sortKey !== key) {
      return <ArrowUpDown className="w-3 h-3 text-slate-400 opacity-60 inline-block ml-1" />;
    }
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-emerald-400 inline-block ml-1" />
    ) : (
      <ArrowDown className="w-3 h-3 text-emerald-400 inline-block ml-1" />
    );
  };

  // Sorted Rows
  const sortedRows = useMemo(() => {
    const list = [...filteredRows];
    if (!sortKey) return list;

    list.sort((a, b) => {
      const mA = getActiveRowMetrics(a);
      const mB = getActiveRowMetrics(b);

      let valA: any = (a as any)[sortKey];
      let valB: any = (b as any)[sortKey];

      if (sortKey === 'alokasi') {
        valA = mA.alok.total;
        valB = mB.alok.total;
      } else if (sortKey === 'ktTotal') {
        valA = mA.kt.total;
        valB = mB.kt.total;
      } else if (sortKey === 'ipTotal') {
        valA = mA.ip.total;
        valB = mB.ip.total;
      } else if (sortKey === 'tebusTotal') {
        valA = mA.tebus.total;
        valB = mB.tebus.total;
      } else if (sortKey === 'sisaTotal') {
        valA = mA.sisa.total;
        valB = mB.sisa.total;
      } else if (sortKey === 'status') {
        valA = mA.status;
        valB = mB.status;
      }

      if (valA === undefined || valA === null) valA = '';
      if (valB === undefined || valB === null) valB = '';

      const numA = Number(valA);
      const numB = Number(valB);
      if (!isNaN(numA) && !isNaN(numB) && typeof valA !== 'string') {
        return sortDir === 'asc' ? numA - numB : numB - numA;
      }

      const strA = String(valA).toLowerCase();
      const strB = String(valB).toLowerCase();
      if (strA < strB) return sortDir === 'asc' ? -1 : 1;
      if (strA > strB) return sortDir === 'asc' ? 1 : -1;
      return 0;
    });

    return list;
  }, [filteredRows, sortKey, sortDir, selectedMT, selectedBulan]);

  // Pagination
  const totalPages = Math.ceil(sortedRows.length / pageSize) || 1;
  const paginatedRows = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return sortedRows.slice(start, start + pageSize);
  }, [sortedRows, currentPage, pageSize]);

  // Active MT Label
  const getMTLabel = (mt: MusimTanamFilter) => {
    if (selectedBulan) {
      const mMt = getMusimTanamFromDate(undefined, selectedBulan);
      return `Periode Bulan ${selectedBulan} (${mMt})`;
    }
    switch (mt) {
      case 'MT1':
        return 'Musim Tanam 1 (Januari - April)';
      case 'MT2':
        return 'Musim Tanam 2 (Mei - Agustus)';
      case 'MT3':
        return 'Musim Tanam 3 (September - Desember)';
      default:
        return '1 Tahun (Kumulatif MT1 + MT2 + MT3)';
    }
  };

  // Format non-zero fertilizer breakdown chips
  const renderFertilizerMiniSummary = (b: FertilizerBreakdown) => {
    const items: string[] = [];
    if (b.urea > 0) items.push(`Urea:${formatKg(b.urea)}`);
    if (b.npk > 0) items.push(`NPK:${formatKg(b.npk)}`);
    if (b.za > 0) items.push(`ZA:${formatKg(b.za)}`);
    if (b.sp36 > 0) items.push(`SP36:${formatKg(b.sp36)}`);
    if (b.organik > 0) items.push(`Org:${formatKg(b.organik)}`);
    if (b.organikCair > 0) items.push(`OC:${formatKg(b.organikCair)}L`);
    if (b.npkFormula > 0) items.push(`NPK-FK:${formatKg(b.npkFormula)}`);
    if (items.length === 0) return 'Belum ada volume';
    return items.join(' • ');
  };

  // Format active months with transactions for this (NIK + Nama Pengecer)
  const renderMonthlyMiniChips = (row: FarmerMonitoringRow) => {
    const activeMonths = row.monthlyBreakdowns.filter((m) => {
      if (selectedBulan) return m.bulan === selectedBulan && m.tebus.total > 0;
      if (selectedMT !== 'all' && m.musimTanam !== selectedMT) return false;
      return m.tebus.total > 0;
    });
    if (activeMonths.length === 0) return null;
    return (
      <div className="flex flex-wrap justify-end gap-1 mt-1">
        {activeMonths.map((m) => (
          <span
            key={m.bulan}
            className="px-1.5 py-0.2 rounded bg-emerald-50 border border-emerald-200 text-emerald-900 font-mono text-[9px] font-bold"
          >
            {m.bulan.slice(0, 3)}: {formatKg(m.tebus.total)}Kg
          </span>
        ))}
      </div>
    );
  };

  // Export to Excel handler (Every row is strictly 1 NIK + Nama Pengecer identity)
  const handleExportExcel = () => {
    const rowsToExport: MonitoringExportRow[] = [];
    const kiosRowsToExport: MonitoringKiosExportRow[] = [];

    for (let i = 0; i < sortedRows.length; i++) {
      const r = sortedRows[i];
      const { alok, kt, ip, tebus, sisa, status, exceededList, ktTxCount, ipTxCount } =
        getActiveRowMetrics(r);

      rowsToExport.push({
        nik: r.ktp,
        namaPetani: r.namaPetani,
        kodeKios: r.kodeKios,
        namaKios: r.namaKios,
        jumlahRegistrasiErdkk: r.erdkkCount,
        jumlahKios: r.totalKiosForThisNik,
        namaPoktan: r.namaPoktan,
        desa: r.desa,
        kecamatan: r.kecamatan,
        musimTanam: getMTLabel(selectedMT),
        alokasiUrea: alok.urea,
        alokasiNpk: alok.npk,
        alokasiZa: alok.za,
        alokasiSp36: alok.sp36,
        alokasiOrganik: alok.organik,
        alokasiOrganikCair: alok.organikCair,
        alokasiNpkFormula: alok.npkFormula,
        totalAlokasi: alok.total,
        ktUrea: kt.urea,
        ktNpk: kt.npk,
        ktZa: kt.za,
        ktSp36: kt.sp36,
        ktOrganik: kt.organik,
        ktOrganikCair: kt.organikCair,
        ktNpkFormula: kt.npkFormula,
        ktTotal: kt.total,
        ipUrea: ip.urea,
        ipNpk: ip.npk,
        ipZa: ip.za,
        ipSp36: ip.sp36,
        ipOrganik: ip.organik,
        ipOrganikCair: ip.organikCair,
        ipNpkFormula: ip.npkFormula,
        ipTotal: ip.total,
        totalTebusUrea: tebus.urea,
        totalTebusNpk: tebus.npk,
        totalTebusZa: tebus.za,
        totalTebusSp36: tebus.sp36,
        totalTebusOrganik: tebus.organik,
        totalTebusOrganikCair: tebus.organikCair,
        totalTebusNpkFormula: tebus.npkFormula,
        grandTotalTebus: tebus.total,
        sisaUrea: sisa.urea,
        sisaNpk: sisa.npk,
        sisaZa: sisa.za,
        sisaSp36: sisa.sp36,
        sisaOrganik: sisa.organik,
        sisaOrganikCair: sisa.organikCair,
        sisaNpkFormula: sisa.npkFormula,
        sisaTotal: sisa.total,
        status:
          status === 'MELEBIHI'
            ? 'MELEBIHI ALOKASI'
            : status === 'SESUAI'
            ? 'SESUAI ALOKASI'
            : 'BELUM TEBUS',
        keterangan: [
          r.isMultiKios
            ? `Multi-Kios (${r.kiosIndexForThisNik}/${r.totalKiosForThisNik}: ${r.namaKios} [${r.kodeKios}])`
            : `Kios: ${r.namaKios} (${r.kodeKios})`,
          ...exceededList,
        ].join(' | '),
      });

      kiosRowsToExport.push({
        nik: r.ktp,
        namaPetani: r.namaPetani,
        kecamatan: r.kecamatan,
        kodeKios: r.kodeKios,
        namaKios: r.namaKios,
        statusKios: r.isRegisteredInErdkk
          ? `Terdaftar e-RDKK (${r.erdkkCount} baris)`
          : 'Transaksi Kios Lain (Non e-RDKK)',
        namaPoktan: r.namaPoktan,
        desa: r.desa,
        musimTanam: getMTLabel(selectedMT),
        alokasiUrea: alok.urea,
        alokasiNpk: alok.npk,
        alokasiZa: alok.za,
        alokasiSp36: alok.sp36,
        alokasiOrganik: alok.organik,
        alokasiOrganikCair: alok.organikCair,
        alokasiNpkFormula: alok.npkFormula,
        totalAlokasi: alok.total,
        ktTotal: kt.total,
        ipTotal: ip.total,
        tebusUrea: tebus.urea,
        tebusNpk: tebus.npk,
        tebusZa: tebus.za,
        tebusSp36: tebus.sp36,
        tebusOrganik: tebus.organik,
        tebusOrganikCair: tebus.organikCair,
        tebusNpkFormula: tebus.npkFormula,
        totalTebus: tebus.total,
        sisaTotal: sisa.total,
        jumlahTrxKt: ktTxCount,
        jumlahTrxIp: ipTxCount,
        status:
          status === 'MELEBIHI'
            ? 'MELEBIHI ALOKASI'
            : status === 'SESUAI'
            ? 'SESUAI ALOKASI'
            : 'BELUM TEBUS',
        keterangan: exceededList.join(', '),
      });
    }

    exportMonitoringTransaksiToExcel(
      rowsToExport,
      `Monitoring_NIK_Pengecer_Kec_${selectedKecamatan}_${selectedBulan || selectedMT}.xlsx`,
      kiosRowsToExport
    );
  };

  return (
    <div className="space-y-6">
      {/* Top Warning Banner if any (NIK + Nama Pengecer) exceeds allocation */}
      {overallStats.overCountTotal > 0 && (
        <div className="bg-gradient-to-r from-rose-50 via-red-50 to-orange-50 border-l-4 border-rose-600 p-4 sm:p-5 rounded-2xl shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-rose-600 text-white shrink-0">
                <AlertTriangle className="w-6 h-6 animate-pulse" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
                  <span>Peringatan Transaksi Melebihi Alokasi (Per NIK &amp; Nama Pengecer)!</span>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-rose-600 text-white">
                    {overallStats.overCountTotal} Identitas (NIK + Kios)
                  </span>
                </h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Terdeteksi transaksi Kartu Tani atau i-Pubers yang melebihi alokasi e-RDKK pada
                  pasangan <strong>NIK/KTP + Nama Pengecer</strong>:
                  <span className="font-bold text-rose-700 ml-1">
                    MT1 ({overallStats.overCountMT1} kasus), MT2 ({overallStats.overCountMT2}{' '}
                    kasus), MT3 ({overallStats.overCountMT3} kasus)
                  </span>
                  .
                </p>
              </div>
            </div>
            <button
              onClick={() => {
                setSelectedStatus('melebihi');
                setCurrentPage(1);
              }}
              className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl shadow-xs shrink-0 cursor-pointer flex items-center gap-1.5 transition"
            >
              <span>Filter Kasus Melebihi</span>
              <AlertCircle className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* KPI Cards (5 Cards) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {/* Total Identitas (NIK + Pengecer) */}
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              Identitas (NIK + Pengecer)
            </span>
            <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold text-slate-900">
              {overallStats.totalIdentities}
            </span>
            <span className="text-xs text-slate-500">
              baris ({overallStats.totalUniqueNiks} NIK)
            </span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex justify-between">
            <span>Alokasi Aktif:</span>
            <span className="font-bold text-slate-800">
              {formatKg(overallStats.alokasiAll.total)} Kg
            </span>
          </div>
        </div>

        {/* Penebusan Aktif */}
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              Realisasi Tebus Aktif
            </span>
            <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold text-blue-700">
              {overallStats.activeIdentitiesCount}
            </span>
            <span className="text-xs text-slate-500">NIK+Kios tebus</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex justify-between">
            <span>Total Tebus:</span>
            <span className="font-bold text-blue-800">
              {formatKg(overallStats.tebusAll.total)} Kg
            </span>
          </div>
        </div>

        {/* Petani Multi-Kios (Dipisah Per Pengecer) */}
        <div
          onClick={() => {
            setMultiKiosFilter(multiKiosFilter === 'multi_kios' ? 'all' : 'multi_kios');
            setCurrentPage(1);
          }}
          className={`cursor-pointer rounded-2xl p-4 border transition shadow-xs ${
            multiKiosFilter !== 'all'
              ? 'bg-purple-50 border-purple-300 ring-2 ring-purple-500/20'
              : 'bg-white border-slate-200/80 hover:bg-purple-50/40'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-purple-800 uppercase tracking-wider">
              NIK &gt;1 Kios Pengecer
            </span>
            <div className="w-8 h-8 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center">
              <Store className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold text-purple-700">
              {overallStats.multiKiosNiksCount}
            </span>
            <span className="text-xs font-semibold text-purple-800">
              NIK ({overallStats.multiKiosRowsCount} baris Kios)
            </span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-purple-100 pt-2 flex justify-between">
            <span className="text-purple-800 font-semibold">Dipisah per Pengecer &rarr;</span>
          </div>
        </div>

        {/* Kasus Melebihi Kuota */}
        <div
          onClick={() => {
            setSelectedStatus(selectedStatus === 'melebihi' ? 'all' : 'melebihi');
            setCurrentPage(1);
          }}
          className={`cursor-pointer rounded-2xl p-4 border transition shadow-xs ${
            overallStats.overCountTotal > 0
              ? 'bg-rose-50/70 border-rose-200 hover:bg-rose-100/50'
              : 'bg-white border-slate-200/80'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              Status Over-Quota
            </span>
            <div
              className={`w-8 h-8 rounded-xl flex items-center justify-center ${
                overallStats.overCountTotal > 0
                  ? 'bg-rose-600 text-white'
                  : 'bg-emerald-50 text-emerald-600'
              }`}
            >
              <AlertTriangle className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            <span
              className={`text-2xl font-extrabold ${
                overallStats.overCountTotal > 0 ? 'text-rose-600' : 'text-emerald-700'
              }`}
            >
              {overallStats.overCountTotal}
            </span>
            <span className="text-xs font-semibold text-rose-700">melebihi alokasi</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-rose-100 pt-2 flex justify-between">
            <span className="text-rose-700 font-semibold">Filter Over-Quota &rarr;</span>
            <span className="font-bold text-slate-700">
              {overallStats.belumTebusCount} Belum Tebus
            </span>
          </div>
        </div>

        {/* Sisa Kuota Kecamatan */}
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              Sisa Kuota Subsidi
            </span>
            <div className="w-8 h-8 rounded-xl bg-teal-50 text-teal-600 flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold text-teal-700">
              {formatKg(overallStats.sisaAll.total)}
            </span>
            <span className="text-xs text-slate-500">Kg tersisa</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex justify-between">
            <span>Penyerapan:</span>
            <span className="font-bold text-teal-800">
              {overallStats.alokasiAll.total > 0
                ? ((overallStats.tebusAll.total / overallStats.alokasiAll.total) * 100).toFixed(1)
                : 0}
              %
            </span>
          </div>
        </div>
      </div>

      {/* 7-Fertilizer Breakdown Summary Bar for Selected Period */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-emerald-600" />
            <h4 className="text-xs font-extrabold text-slate-800 uppercase tracking-wider">
              Rekapitulasi 7 Jenis Pupuk Bersubsidi — {getMTLabel(selectedMT)}
            </h4>
          </div>
          <span className="text-[11px] text-slate-500">
            Kartu Tani:{' '}
            <strong className="text-blue-700">{formatKg(overallStats.ktAll.total)} Kg</strong>{' '}
            &bull; i-Pubers:{' '}
            <strong className="text-teal-700">{formatKg(overallStats.ipAll.total)} Kg</strong>
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 text-xs">
          {[
            {
              label: 'UREA',
              unit: 'Kg',
              alok: overallStats.alokasiAll.urea,
              tebus: overallStats.tebusAll.urea,
              color: 'border-blue-200 bg-blue-50/40 text-blue-900',
            },
            {
              label: 'NPK Phonska',
              unit: 'Kg',
              alok: overallStats.alokasiAll.npk,
              tebus: overallStats.tebusAll.npk,
              color: 'border-emerald-200 bg-emerald-50/40 text-emerald-900',
            },
            {
              label: 'ZA',
              unit: 'Kg',
              alok: overallStats.alokasiAll.za,
              tebus: overallStats.tebusAll.za,
              color: 'border-indigo-200 bg-indigo-50/40 text-indigo-900',
            },
            {
              label: 'SP-36',
              unit: 'Kg',
              alok: overallStats.alokasiAll.sp36,
              tebus: overallStats.tebusAll.sp36,
              color: 'border-cyan-200 bg-cyan-50/40 text-cyan-900',
            },
            {
              label: 'Organik',
              unit: 'Kg',
              alok: overallStats.alokasiAll.organik,
              tebus: overallStats.tebusAll.organik,
              color: 'border-amber-200 bg-amber-50/40 text-amber-900',
            },
            {
              label: 'Organik Cair',
              unit: 'L',
              alok: overallStats.alokasiAll.organikCair,
              tebus: overallStats.tebusAll.organikCair,
              color: 'border-lime-200 bg-lime-50/40 text-lime-900',
            },
            {
              label: 'NPK Formula Khusus',
              unit: 'Kg',
              alok: overallStats.alokasiAll.npkFormula,
              tebus: overallStats.tebusAll.npkFormula,
              color: 'border-purple-200 bg-purple-50/40 text-purple-900',
            },
          ].map((item) => (
            <div key={item.label} className={`p-2.5 rounded-xl border ${item.color}`}>
              <div className="text-[10px] font-extrabold uppercase opacity-75">{item.label}</div>
              <div className="mt-1 font-mono font-black text-sm">
                {formatKg(item.tebus)}{' '}
                <span className="text-[10px] font-normal opacity-75">
                  / {formatKg(item.alok)} {item.unit}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Main Monitoring Filter Card & Table */}
      <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm space-y-5">
        {/* Header & Title */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
              <Activity className="w-5 h-5 text-emerald-600" />
              <span>
                Monitoring Alokasi e-RDKK vs Transaksi Petani (Acuan: NIK/KTP + Nama Pengecer + Kode
                Kios Pengecer)
              </span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Identitas petani adalah gabungan{' '}
              <span className="font-bold text-slate-800">NIK/KTP</span> +{' '}
              <span className="font-bold text-purple-700">Nama Pengecer</span> +{' '}
              <span className="font-bold text-purple-900">Kode Kios Pengecer</span> (mengabaikan
              nama petani). Jika satu NIK bertransaksi di lebih dari 1 kios pengecer, perhitungannya
              dikelompokkan terpisah sesuai nama &amp; kode kios pengecer dan tidak digabungkan.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleExportExcel}
              className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold rounded-xl flex items-center gap-2 shadow-xs transition cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Ekspor Monitoring Per (NIK + Pengecer) (.xlsx)</span>
            </button>
          </div>
        </div>

        {/* Musim Tanam Sub-tabs & Bulan Selector */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 p-1.5 bg-slate-100 rounded-2xl overflow-x-auto">
            <button
              onClick={() => {
                setSelectedMT('all');
                setSelectedBulan('');
                setCurrentPage(1);
              }}
              className={`px-4 py-2 rounded-xl text-xs font-extrabold transition whitespace-nowrap cursor-pointer ${
                selectedMT === 'all' && !selectedBulan
                  ? 'bg-white text-emerald-950 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span>Monitoring 1 Tahun (MT1 + MT2 + MT3)</span>
            </button>

            <button
              onClick={() => {
                setSelectedMT('MT1');
                setSelectedBulan('');
                setCurrentPage(1);
              }}
              className={`px-4 py-2 rounded-xl text-xs font-extrabold transition whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                selectedMT === 'MT1' && !selectedBulan
                  ? 'bg-white text-emerald-950 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Calendar className="w-3.5 h-3.5 text-emerald-600" />
              <span>MT 1 (Jan - Apr)</span>
              {overallStats.overCountMT1 > 0 && (
                <span className="px-1.5 py-0.2 rounded-full text-[10px] font-black bg-rose-600 text-white">
                  {overallStats.overCountMT1} Lebih
                </span>
              )}
            </button>

            <button
              onClick={() => {
                setSelectedMT('MT2');
                setSelectedBulan('');
                setCurrentPage(1);
              }}
              className={`px-4 py-2 rounded-xl text-xs font-extrabold transition whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                selectedMT === 'MT2' && !selectedBulan
                  ? 'bg-white text-emerald-950 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Calendar className="w-3.5 h-3.5 text-teal-600" />
              <span>MT 2 (Mei - Agt)</span>
              {overallStats.overCountMT2 > 0 && (
                <span className="px-1.5 py-0.2 rounded-full text-[10px] font-black bg-rose-600 text-white">
                  {overallStats.overCountMT2} Lebih
                </span>
              )}
            </button>

            <button
              onClick={() => {
                setSelectedMT('MT3');
                setSelectedBulan('');
                setCurrentPage(1);
              }}
              className={`px-4 py-2 rounded-xl text-xs font-extrabold transition whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                selectedMT === 'MT3' && !selectedBulan
                  ? 'bg-white text-emerald-950 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Calendar className="w-3.5 h-3.5 text-amber-600" />
              <span>MT 3 (Sep - Des)</span>
              {overallStats.overCountMT3 > 0 && (
                <span className="px-1.5 py-0.2 rounded-full text-[10px] font-black bg-rose-600 text-white">
                  {overallStats.overCountMT3} Lebih
                </span>
              )}
            </button>
          </div>

          {/* Filter Periode Per Bulan */}
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs font-bold text-slate-600 whitespace-nowrap">
              Periode Bulan:
            </span>
            <select
              value={selectedBulan}
              onChange={(e) => {
                const val = e.target.value;
                setSelectedBulan(val);
                if (val) {
                  setSelectedMT(getMusimTanamFromDate(undefined, val));
                }
                setCurrentPage(1);
              }}
              className="p-2 bg-emerald-50/70 border border-emerald-300 rounded-xl text-xs font-extrabold text-emerald-950"
            >
              <option value="">Semua Bulan ({selectedMT === 'all' ? '1 Tahun' : selectedMT})</option>
              <optgroup label="Musim Tanam 1 (MT1: Jan - Apr)">
                {BULAN_LIST.slice(0, 4).map((b) => (
                  <option key={b} value={b}>
                    Bulan {b} (MT1)
                  </option>
                ))}
              </optgroup>
              <optgroup label="Musim Tanam 2 (MT2: Mei - Agt)">
                {BULAN_LIST.slice(4, 8).map((b) => (
                  <option key={b} value={b}>
                    Bulan {b} (MT2)
                  </option>
                ))}
              </optgroup>
              <optgroup label="Musim Tanam 3 (MT3: Sep - Des)">
                {BULAN_LIST.slice(8, 12).map((b) => (
                  <option key={b} value={b}>
                    Bulan {b} (MT3)
                  </option>
                ))}
              </optgroup>
            </select>
          </div>
        </div>

        {/* Filter Controls Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {/* Search Input */}
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
              placeholder="Cari NIK/KTP, Nama Pengecer, atau Kode Kios..."
              className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-medium focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          {/* Status Filter */}
          <div>
            <select
              value={selectedStatus}
              onChange={(e) => {
                setSelectedStatus(e.target.value as StatusFilter);
                setCurrentPage(1);
              }}
              className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-700"
            >
              <option value="all">Semua Status Transaksi</option>
              <option value="melebihi">🔴 Melebihi Alokasi (Over-quota)</option>
              <option value="sesuai">🟢 Sesuai Alokasi (Pernah Tebus)</option>
              <option value="belum_tebus">⚪ Belum Ada Transaksi Tebus</option>
            </select>
          </div>

          {/* Multi-Kios / Multi-Registrasi e-RDKK Filter */}
          <div>
            <select
              value={multiKiosFilter}
              onChange={(e) => {
                setMultiKiosFilter(e.target.value as MultiKiosFilter);
                setCurrentPage(1);
              }}
              className="w-full p-2 bg-purple-50/70 border border-purple-300 rounded-xl text-xs font-bold text-purple-950"
            >
              <option value="all">Semua Identitas (NIK + Nama + Kode Kios)</option>
              <option value="multi_kios">
                🟣 NIK di &gt;1 Kios Pengecer [{overallStats.multiKiosNiksCount} NIK /{' '}
                {overallStats.multiKiosRowsCount} Baris]
              </option>
              <option value="multi_erdkk">🟠 Registrasi e-RDKK &gt;1 Baris</option>
              <option value="cross_kios">⚠️ Transaksi di Kios Non e-RDKK</option>
            </select>
          </div>

          {/* Kios Pengecer Filter */}
          <div>
            <select
              value={filterKios}
              onChange={(e) => {
                setFilterKios(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-700"
            >
              <option value="">Semua Nama &amp; Kode Kios Pengecer ({kiosOptions.length})</option>
              {kiosOptions.map(([kKey, label]) => (
                <option key={kKey} value={kKey}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          {/* Poktan Filter */}
          <div>
            <select
              value={filterPoktan}
              onChange={(e) => {
                setFilterPoktan(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-700"
            >
              <option value="">Semua Kelompok Tani ({poktanOptions.length})</option>
              {poktanOptions.map((pok) => (
                <option key={pok} value={pok}>
                  {pok}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Results Counter & Active Filter Tags */}
        <div className="flex flex-wrap items-center justify-between text-xs text-slate-500 pt-1 gap-2">
          <div>
            Menampilkan <span className="font-bold text-slate-800">{filteredRows.length}</span>{' '}
            baris identitas <strong>(NIK/KTP + Nama Pengecer + Kode Kios Pengecer)</strong> dari
            total <span className="font-bold text-slate-800">{monitoringData.length}</span> pasangan
            di Kec. {selectedKecamatan}
            {selectedBulan && (
              <span className="ml-2 px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-900 font-bold">
                Periode Bulan: {selectedBulan}
              </span>
            )}
            {filterKios && (
              <span className="ml-2 px-2 py-0.5 rounded-lg bg-purple-100 text-purple-900 font-bold">
                Kios Terpilih: {kiosOptions.find(([k]) => k === filterKios)?.[1] || filterKios}
              </span>
            )}
          </div>
          {(selectedStatus !== 'all' ||
            multiKiosFilter !== 'all' ||
            filterKios ||
            filterPoktan ||
            searchTerm ||
            selectedBulan ||
            selectedMT !== 'all') && (
            <button
              onClick={() => {
                setSelectedStatus('all');
                setMultiKiosFilter('all');
                setFilterKios('');
                setFilterPoktan('');
                setSearchTerm('');
                setSelectedBulan('');
                setSelectedMT('all');
                setCurrentPage(1);
              }}
              className="font-bold text-rose-600 hover:text-rose-700 underline cursor-pointer"
            >
              Reset Semua Filter
            </button>
          )}
        </div>

        {/* Monitoring Main Table */}
        <div className="overflow-x-auto rounded-2xl border border-slate-200">
          <table className="w-full text-xs text-left border-collapse">
            <thead className="bg-slate-800 text-white font-bold uppercase border-b border-slate-700">
              <tr>
                <th className="p-3 text-center">No</th>
                <th
                  onClick={() => handleSort('ktp')}
                  className="p-3 cursor-pointer hover:bg-slate-700/60 transition"
                >
                  Identitas NIK/KTP Petani {renderSortIcon('ktp')}
                </th>
                <th
                  onClick={() => handleSort('namaKios')}
                  className="p-3 cursor-pointer hover:bg-slate-700/60 transition"
                >
                  Nama &amp; Kode Kios Pengecer {renderSortIcon('namaKios')}
                </th>
                <th className="p-3">Kelompok Tani &amp; Desa</th>
                <th
                  onClick={() => handleSort('alokasi')}
                  className="p-3 text-right bg-slate-900 text-emerald-300 cursor-pointer hover:bg-slate-950 transition"
                >
                  Alokasi e-RDKK (NIK+Kios) {renderSortIcon('alokasi')}
                </th>
                <th
                  onClick={() => handleSort('ktTotal')}
                  className="p-3 text-right text-blue-300 cursor-pointer hover:bg-slate-700/60 transition"
                >
                  Tebus Kartu Tani {renderSortIcon('ktTotal')}
                </th>
                <th
                  onClick={() => handleSort('ipTotal')}
                  className="p-3 text-right text-teal-300 cursor-pointer hover:bg-slate-700/60 transition"
                >
                  Tebus i-Pubers {renderSortIcon('ipTotal')}
                </th>
                <th
                  onClick={() => handleSort('tebusTotal')}
                  className="p-3 text-right bg-slate-900 text-amber-300 font-extrabold cursor-pointer hover:bg-slate-950 transition"
                >
                  Total Transaksi ({selectedBulan || (selectedMT !== 'all' ? selectedMT : '1 Thn')}){' '}
                  {renderSortIcon('tebusTotal')}
                </th>
                <th
                  onClick={() => handleSort('sisaTotal')}
                  className="p-3 text-right cursor-pointer hover:bg-slate-700/60 transition"
                >
                  Sisa Kuota Kios {renderSortIcon('sisaTotal')}
                </th>
                <th
                  onClick={() => handleSort('status')}
                  className="p-3 text-center cursor-pointer hover:bg-slate-700/60 transition"
                >
                  Status Monitoring {renderSortIcon('status')}
                </th>
                <th className="p-3 text-center">Rincian</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {paginatedRows.length === 0 ? (
                <tr>
                  <td colSpan={11} className="p-8 text-center text-slate-400">
                    Tidak ditemukan data identitas (NIK + Nama Pengecer) yang sesuai dengan filter.
                  </td>
                </tr>
              ) : (
                paginatedRows.map((row, idx) => {
                  const globalIdx = (currentPage - 1) * pageSize + idx + 1;
                  const {
                    alok,
                    kt,
                    ip,
                    tebus,
                    sisa,
                    status,
                    exceededList,
                    ktTxCount,
                    ipTxCount,
                  } = getActiveRowMetrics(row);

                  const isOver = status === 'MELEBIHI';

                  return (
                    <tr
                      key={row.rowKey}
                      className={`hover:bg-slate-50 transition ${isOver ? 'bg-rose-50/40' : ''}`}
                    >
                      <td className="p-3 text-center font-mono text-slate-400">{globalIdx}</td>

                      {/* Identitas NIK/KTP Petani */}
                      <td className="p-3">
                        <div className="font-mono text-xs font-black text-slate-900">
                          {row.ktp}
                        </div>
                        <div className="text-[11px] font-semibold text-slate-600">
                          {row.namaPetani}
                        </div>
                        <div className="flex flex-wrap items-center gap-1 mt-1">
                          {row.erdkkCount > 1 && (
                            <span className="px-1.5 py-0.2 rounded text-[9px] font-black bg-amber-100 text-amber-900 border border-amber-300">
                              {row.erdkkCount}x Baris e-RDKK di Kios Ini
                            </span>
                          )}
                          {row.isMultiKios && (
                            <span className="px-1.5 py-0.2 rounded text-[9px] font-black bg-purple-700 text-white">
                              Kios #{row.kiosIndexForThisNik} dari {row.totalKiosForThisNik}{' '}
                              Pengecer (Terpisah)
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Identitas Nama Pengecer & Kode Kios Pengecer */}
                      <td className="p-3">
                        <div className="font-extrabold text-purple-950 flex items-center gap-1">
                          <Store className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                          <span>{row.namaKios}</span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1">
                          <span className="px-1.5 py-0.5 rounded bg-purple-100 text-purple-900 border border-purple-300 font-mono text-[10px] font-black">
                            Kode Kios: {row.kodeKios !== '-' ? row.kodeKios : 'Belum Ada Kode'}
                          </span>
                          {row.isRegisteredInErdkk ? (
                            <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-100 text-emerald-800">
                              Terdaftar e-RDKK
                            </span>
                          ) : (
                            <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-100 text-amber-900">
                              Transaksi Lintas Kios (Non e-RDKK)
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Poktan & Desa */}
                      <td className="p-3">
                        <div className="font-bold text-slate-900">
                          {resolvePoktanName(row.ktp, row.namaPetani, row.namaPoktan, records)}
                        </div>
                        <div className="text-[10px] text-slate-500">Desa: {row.desa}</div>
                      </td>

                      {/* Alokasi e-RDKK untuk (NIK + Nama Pengecer) ini */}
                      <td className="p-3 text-right bg-slate-50/50">
                        <div className="font-black text-emerald-950 text-[13px]">
                          {formatKg(alok.total)} Kg
                        </div>
                        <div className="text-[10px] text-slate-500 leading-tight max-w-[190px] ml-auto">
                          {renderFertilizerMiniSummary(alok)}
                        </div>
                      </td>

                      {/* Tebus Kartu Tani di Kios ini */}
                      <td className="p-3 text-right">
                        <div className="font-bold text-blue-700">{formatKg(kt.total)} Kg</div>
                        <div className="text-[10px] text-slate-400">{ktTxCount} transaksi</div>
                      </td>

                      {/* Tebus i-Pubers di Kios ini */}
                      <td className="p-3 text-right">
                        <div className="font-bold text-teal-700">{formatKg(ip.total)} Kg</div>
                        <div className="text-[10px] text-slate-400">{ipTxCount} transaksi</div>
                      </td>

                      {/* Total Tebus di Kios ini (dengan rincian per pupuk & per bulan) */}
                      <td className="p-3 text-right bg-slate-50/80 font-bold">
                        <div
                          className={`font-black text-[13px] ${
                            isOver ? 'text-rose-700' : 'text-slate-900'
                          }`}
                        >
                          {formatKg(tebus.total)} Kg
                        </div>
                        <div className="text-[10px] text-slate-500 leading-tight max-w-[190px] ml-auto">
                          {renderFertilizerMiniSummary(tebus)}
                        </div>
                        {renderMonthlyMiniChips(row)}
                      </td>

                      {/* Sisa Alokasi di Kios ini */}
                      <td className="p-3 text-right">
                        <div
                          className={`font-black text-[13px] ${
                            sisa.total < 0 ? 'text-rose-600' : 'text-emerald-700'
                          }`}
                        >
                          {sisa.total < 0
                            ? `-${formatKg(Math.abs(sisa.total))}`
                            : `${formatKg(sisa.total)}`}{' '}
                          Kg
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {sisa.total < 0 ? 'Kuota Kios Terlampaui' : 'Sisa Kuota Kios'}
                        </div>
                      </td>

                      {/* Status di Kios ini */}
                      <td className="p-3 text-center">
                        {status === 'MELEBIHI' ? (
                          <div className="inline-flex flex-col items-center">
                            <span className="px-2.5 py-1 rounded-full text-[10px] font-black bg-rose-600 text-white shadow-xs flex items-center gap-1">
                              <AlertTriangle className="w-3 h-3" />
                              <span>MELEBIHI ALOKASI</span>
                            </span>
                            {exceededList.length > 0 && (
                              <span className="text-[9px] font-bold text-rose-700 mt-1 max-w-[150px] leading-tight text-center">
                                {exceededList.join(', ')}
                              </span>
                            )}
                          </div>
                        ) : status === 'SESUAI' ? (
                          <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300 flex items-center justify-center gap-1 mx-auto w-fit">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                            <span>SESUAI ALOKASI</span>
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-100 text-slate-500 border border-slate-200">
                            Belum Ada Tebus
                          </span>
                        )}
                      </td>

                      {/* Action Detail */}
                      <td className="p-3 text-center">
                        <button
                          onClick={() =>
                            setDetailFarmerState({
                              farmer: row,
                              initialKiosKey: row.kiosKey,
                            })
                          }
                          className={`px-2.5 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1 mx-auto cursor-pointer ${
                            row.isMultiKios
                              ? 'bg-purple-600 hover:bg-purple-700 text-white shadow-xs'
                              : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                          }`}
                          title="Cek Rincian Per Bulan, Per MT & Riwayat Transaksi di Kios Pengecer Ini"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>{row.isMultiKios ? 'Cek Kios' : 'Rincian'}</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between pt-2">
            <div className="text-xs text-slate-500 font-medium">
              Halaman {currentPage} dari {totalPages}
            </div>
            <div className="flex items-center gap-1">
              <button
                disabled={currentPage === 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-xs font-bold rounded-lg cursor-pointer transition"
              >
                Sebelumnya
              </button>
              {Array.from({ length: totalPages }).map((_, i) => {
                const pageNum = i + 1;
                if (
                  pageNum === 1 ||
                  pageNum === totalPages ||
                  (pageNum >= currentPage - 1 && pageNum <= currentPage + 1)
                ) {
                  return (
                    <button
                      key={pageNum}
                      onClick={() => setCurrentPage(pageNum)}
                      className={`w-8 h-8 rounded-lg text-xs font-bold transition cursor-pointer ${
                        currentPage === pageNum
                          ? 'bg-emerald-700 text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      {pageNum}
                    </button>
                  );
                }
                if (pageNum === currentPage - 2 || pageNum === currentPage + 2) {
                  return (
                    <span key={pageNum} className="px-1 text-slate-400">
                      ...
                    </span>
                  );
                }
                return null;
              })}
              <button
                disabled={currentPage === totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-xs font-bold rounded-lg cursor-pointer transition"
              >
                Selanjutnya
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modal Detail Monitoring & Riwayat Transaksi Per (NIK + Nama Pengecer) */}
      {detailFarmerState && (
        <ModalDetailMonitoringKios
          farmer={detailFarmerState.farmer}
          initialKiosKey={detailFarmerState.initialKiosKey}
          records={records}
          onClose={() => setDetailFarmerState(null)}
        />
      )}
    </div>
  );
};
