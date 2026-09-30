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
} from '../utils/monitoringCalculations';
import { ModalDetailMonitoringKios } from './ModalDetailMonitoringKios';
import { getMusimTanamFromDate } from '../utils/transaksiStorage';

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
  const [selectedStatus, setSelectedStatus] = useState<StatusFilter>('all');
  const [multiKiosFilter, setMultiKiosFilter] = useState<MultiKiosFilter>('all');
  const [filterKios, setFilterKios] = useState('');
  const [filterPoktan, setFilterPoktan] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 12;

  // Selected farmer & optional initial Kios key for detail modal
  const [detailFarmerState, setDetailFarmerState] = useState<{
    farmer: FarmerMonitoringRow;
    initialKiosKey: string;
  } | null>(null);

  // Compute comprehensive per-farmer & per-Kios monitoring rows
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
      for (let j = 0; j < r.kiosBreakdowns.length; j++) {
        const kb = r.kiosBreakdowns[j];
        if (kb.namaKios && kb.namaKios !== '-') {
          const label =
            kb.kodeKios && kb.kodeKios !== '-'
              ? `${kb.namaKios} (${kb.kodeKios})`
              : kb.namaKios;
          if (!kiosMap.has(kb.namaKios)) {
            kiosMap.set(kb.namaKios, label);
          }
        }
      }
    }

    return {
      kiosOptions: Array.from(kiosMap.entries()).sort((a, b) => a[0].localeCompare(b[0])),
      poktanOptions: Array.from(poktanSet).sort((a, b) => a.localeCompare(b)),
    };
  }, [monitoringData]);

  // Overall Kecamatan KPI and 7-Fertilizer Summary
  const overallStats = useMemo(() => {
    let overCountMT1 = 0;
    let overCountMT2 = 0;
    let overCountMT3 = 0;
    let overCountTotal = 0;
    let activeFarmersCount = 0;
    let multiKiosFarmersCount = 0;
    let multiErdkkFarmersCount = 0;

    let alokasiAll = createEmptyBreakdown();
    let ktAll = createEmptyBreakdown();
    let ipAll = createEmptyBreakdown();
    let tebusAll = createEmptyBreakdown();

    for (let i = 0; i < monitoringData.length; i++) {
      const row = monitoringData[i];
      if (row.statusMT1 === 'MELEBIHI') overCountMT1++;
      if (row.statusMT2 === 'MELEBIHI') overCountMT2++;
      if (row.statusMT3 === 'MELEBIHI') overCountMT3++;

      const isAnyOver =
        row.statusMT1 === 'MELEBIHI' ||
        row.statusMT2 === 'MELEBIHI' ||
        row.statusMT3 === 'MELEBIHI' ||
        row.statusTahunan === 'MELEBIHI';
      if (isAnyOver) overCountTotal++;

      if (row.tebusTahunan.total > 0) activeFarmersCount++;
      if (row.isMultiKios) multiKiosFarmersCount++;
      if (row.isMultiErdkk) multiErdkkFarmersCount++;

      const rowAlok =
        selectedMT === 'MT1'
          ? row.alokasiMT1
          : selectedMT === 'MT2'
          ? row.alokasiMT2
          : selectedMT === 'MT3'
          ? row.alokasiMT3
          : row.alokasiTahunan;
      const rowKt =
        selectedMT === 'MT1'
          ? row.ktMT1
          : selectedMT === 'MT2'
          ? row.ktMT2
          : selectedMT === 'MT3'
          ? row.ktMT3
          : row.ktTahunan;
      const rowIp =
        selectedMT === 'MT1'
          ? row.ipMT1
          : selectedMT === 'MT2'
          ? row.ipMT2
          : selectedMT === 'MT3'
          ? row.ipMT3
          : row.ipTahunan;
      const rowTebus =
        selectedMT === 'MT1'
          ? row.tebusMT1
          : selectedMT === 'MT2'
          ? row.tebusMT2
          : selectedMT === 'MT3'
          ? row.tebusMT3
          : row.tebusTahunan;

      alokasiAll = sumBreakdowns(alokasiAll, rowAlok);
      ktAll = sumBreakdowns(ktAll, rowKt);
      ipAll = sumBreakdowns(ipAll, rowIp);
      tebusAll = sumBreakdowns(tebusAll, rowTebus);
    }

    const sisaAll = diffBreakdowns(alokasiAll, tebusAll);

    return {
      totalPetani: monitoringData.length,
      overCountMT1,
      overCountMT2,
      overCountMT3,
      overCountTotal,
      activeFarmersCount,
      belumTebusCount: monitoringData.length - activeFarmersCount,
      multiKiosFarmersCount,
      multiErdkkFarmersCount,
      alokasiAll,
      ktAll,
      ipAll,
      tebusAll,
      sisaAll,
    };
  }, [monitoringData, selectedMT]);

  // Helper to get active metrics for a row (either full farmer or specific Kios if filterKios is active)
  const getActiveRowMetrics = (row: FarmerMonitoringRow) => {
    const matchedKios = filterKios
      ? row.kiosBreakdowns.find((kb) =>
          isSameKios(kb.kodeKios, kb.namaKios, undefined, filterKios)
        )
      : null;

    const source = matchedKios || row;

    const alok =
      selectedMT === 'MT1'
        ? source.alokasiMT1
        : selectedMT === 'MT2'
        ? source.alokasiMT2
        : selectedMT === 'MT3'
        ? source.alokasiMT3
        : source.alokasiTahunan;
    const kt =
      selectedMT === 'MT1'
        ? source.ktMT1
        : selectedMT === 'MT2'
        ? source.ktMT2
        : selectedMT === 'MT3'
        ? source.ktMT3
        : source.ktTahunan;
    const ip =
      selectedMT === 'MT1'
        ? source.ipMT1
        : selectedMT === 'MT2'
        ? source.ipMT2
        : selectedMT === 'MT3'
        ? source.ipMT3
        : source.ipTahunan;
    const tebus =
      selectedMT === 'MT1'
        ? source.tebusMT1
        : selectedMT === 'MT2'
        ? source.tebusMT2
        : selectedMT === 'MT3'
        ? source.tebusMT3
        : source.tebusTahunan;
    const sisa =
      selectedMT === 'MT1'
        ? source.sisaMT1
        : selectedMT === 'MT2'
        ? source.sisaMT2
        : selectedMT === 'MT3'
        ? source.sisaMT3
        : source.sisaTahunan;

    let status: 'MELEBIHI' | 'SESUAI' | 'BELUM_TEBUS';
    let exceededList: string[];

    if (selectedMT === 'MT1') {
      status = source.statusMT1;
      exceededList = source.exceededMT1List;
    } else if (selectedMT === 'MT2') {
      status = source.statusMT2;
      exceededList = source.exceededMT2List;
    } else if (selectedMT === 'MT3') {
      status = source.statusMT3;
      exceededList = source.exceededMT3List;
    } else {
      if (
        source.statusMT1 === 'MELEBIHI' ||
        source.statusMT2 === 'MELEBIHI' ||
        source.statusMT3 === 'MELEBIHI' ||
        source.statusTahunan === 'MELEBIHI'
      ) {
        status = 'MELEBIHI';
      } else if (source.statusTahunan === 'SESUAI') {
        status = 'SESUAI';
      } else {
        status = 'BELUM_TEBUS';
      }
      exceededList = source.exceededTahunanList;
    }

    return {
      matchedKios,
      alok,
      kt,
      ip,
      tebus,
      sisa,
      status,
      exceededList,
      ktTxCount: source.ktTransactions.length,
      ipTxCount: source.ipTransactions.length,
    };
  };

  // Filtered monitoring rows
  const filteredRows = useMemo(() => {
    return monitoringData.filter((row) => {
      // Kios filter check (matches any Kios in farmer's kiosBreakdowns)
      if (filterKios) {
        const hasKios = row.kiosBreakdowns.some((kb) =>
          isSameKios(kb.kodeKios, kb.namaKios, undefined, filterKios)
        );
        if (!hasKios) return false;
      }

      // Multi-Kios / Multi-eRDKK filter check
      if (multiKiosFilter === 'multi_kios' && !row.isMultiKios) return false;
      if (multiKiosFilter === 'multi_erdkk' && !row.isMultiErdkk) return false;
      if (multiKiosFilter === 'cross_kios' && !row.hasCrossKiosTx) return false;

      // Status check (respecting selectedMT and filterKios)
      const { status } = getActiveRowMetrics(row);
      if (selectedStatus === 'melebihi' && status !== 'MELEBIHI') return false;
      if (selectedStatus === 'sesuai' && status !== 'SESUAI') return false;
      if (selectedStatus === 'belum_tebus' && status !== 'BELUM_TEBUS') return false;

      if (filterPoktan && !row.namaPoktan.includes(filterPoktan)) return false;

      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase().trim();
        const match =
          row.ktp.toLowerCase().includes(q) ||
          row.namaPetani.toLowerCase().includes(q) ||
          row.namaKios.toLowerCase().includes(q) ||
          row.kodeKios.toLowerCase().includes(q) ||
          row.namaPoktan.toLowerCase().includes(q) ||
          row.desa.toLowerCase().includes(q);
        if (!match) return false;
      }

      return true;
    });
  }, [
    monitoringData,
    selectedMT,
    selectedStatus,
    multiKiosFilter,
    filterKios,
    filterPoktan,
    searchTerm,
  ]);

  // Sorting State
  const [sortKey, setSortKey] = useState<string>('namaPetani');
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
  }, [filteredRows, sortKey, sortDir, selectedMT, filterKios]);

  // Pagination
  const totalPages = Math.ceil(sortedRows.length / pageSize) || 1;
  const paginatedRows = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return sortedRows.slice(start, start + pageSize);
  }, [sortedRows, currentPage, pageSize]);

  // Active MT Label
  const getMTLabel = (mt: MusimTanamFilter) => {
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

  // Export to Excel handler (Sheet 1: Per Petani, Sheet 2: Detail Per Kios Pengecer)
  const handleExportExcel = () => {
    const rowsToExport: MonitoringExportRow[] = [];
    const kiosRowsToExport: MonitoringKiosExportRow[] = [];

    for (let i = 0; i < sortedRows.length; i++) {
      const r = sortedRows[i];
      const { alok, kt, ip, tebus, sisa, status, exceededList } = getActiveRowMetrics(r);

      rowsToExport.push({
        nik: r.ktp,
        namaPetani: r.namaPetani,
        kodeKios: r.kodeKios,
        namaKios: r.namaKios,
        jumlahRegistrasiErdkk: r.erdkkCount,
        jumlahKios: r.kiosBreakdowns.length,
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
        keterangan: exceededList.join(', '),
      });

      // Sheet 2: Rincian Per Kios Pengecer (PPTS)
      for (let j = 0; j < r.kiosBreakdowns.length; j++) {
        const kb = r.kiosBreakdowns[j];
        const kAlok =
          selectedMT === 'MT1'
            ? kb.alokasiMT1
            : selectedMT === 'MT2'
            ? kb.alokasiMT2
            : selectedMT === 'MT3'
            ? kb.alokasiMT3
            : kb.alokasiTahunan;
        const kKt =
          selectedMT === 'MT1'
            ? kb.ktMT1
            : selectedMT === 'MT2'
            ? kb.ktMT2
            : selectedMT === 'MT3'
            ? kb.ktMT3
            : kb.ktTahunan;
        const kIp =
          selectedMT === 'MT1'
            ? kb.ipMT1
            : selectedMT === 'MT2'
            ? kb.ipMT2
            : selectedMT === 'MT3'
            ? kb.ipMT3
            : kb.ipTahunan;
        const kTebus =
          selectedMT === 'MT1'
            ? kb.tebusMT1
            : selectedMT === 'MT2'
            ? kb.tebusMT2
            : selectedMT === 'MT3'
            ? kb.tebusMT3
            : kb.tebusTahunan;
        const kSisa =
          selectedMT === 'MT1'
            ? kb.sisaMT1
            : selectedMT === 'MT2'
            ? kb.sisaMT2
            : selectedMT === 'MT3'
            ? kb.sisaMT3
            : kb.sisaTahunan;
        const kStatus =
          selectedMT === 'MT1'
            ? kb.statusMT1
            : selectedMT === 'MT2'
            ? kb.statusMT2
            : selectedMT === 'MT3'
            ? kb.statusMT3
            : kb.statusTahunan;
        const kExceeded =
          selectedMT === 'MT1'
            ? kb.exceededMT1List
            : selectedMT === 'MT2'
            ? kb.exceededMT2List
            : selectedMT === 'MT3'
            ? kb.exceededMT3List
            : kb.exceededTahunanList;

        kiosRowsToExport.push({
          nik: r.ktp,
          namaPetani: r.namaPetani,
          kecamatan: r.kecamatan,
          desa: kb.desaList.join(', ') || r.desa,
          namaPoktan: kb.poktanList.join(', ') || r.namaPoktan,
          kodeKios: kb.kodeKios,
          namaKios: kb.namaKios,
          statusKios: kb.isRegisteredInErdkk
            ? `Terdaftar e-RDKK (${kb.erdkkRecordCount}x)`
            : 'Transaksi Lintas Kios (Non e-RDKK)',
          musimTanam: getMTLabel(selectedMT),
          alokasiUrea: kAlok.urea,
          alokasiNpk: kAlok.npk,
          alokasiZa: kAlok.za,
          alokasiSp36: kAlok.sp36,
          alokasiOrganik: kAlok.organik,
          alokasiOrganikCair: kAlok.organikCair,
          alokasiNpkFormula: kAlok.npkFormula,
          totalAlokasi: kAlok.total,
          ktTotal: kKt.total,
          ipTotal: kIp.total,
          totalTebusUrea: kTebus.urea,
          totalTebusNpk: kTebus.npk,
          totalTebusZa: kTebus.za,
          totalTebusSp36: kTebus.sp36,
          totalTebusOrganik: kTebus.organik,
          totalTebusOrganikCair: kTebus.organikCair,
          totalTebusNpkFormula: kTebus.npkFormula,
          grandTotalTebus: kTebus.total,
          sisaTotal: kSisa.total,
          jumlahTransaksiKT: kb.ktTransactions.length,
          jumlahTransaksiIP: kb.ipTransactions.length,
          status:
            kStatus === 'MELEBIHI'
              ? 'MELEBIHI ALOKASI'
              : kStatus === 'SESUAI'
              ? 'SESUAI ALOKASI'
              : 'BELUM TEBUS',
          keterangan: kExceeded.join(', '),
        });
      }
    }

    exportMonitoringTransaksiToExcel(
      rowsToExport,
      `Monitoring_Transaksi_Petani_Kec_${selectedKecamatan}_${selectedMT}.xlsx`,
      kiosRowsToExport
    );
  };

  return (
    <div className="space-y-6">
      {/* Top Warning Banner if any farmers exceed allocation */}
      {overallStats.overCountTotal > 0 && (
        <div className="bg-gradient-to-r from-rose-50 via-red-50 to-orange-50 border-l-4 border-rose-600 p-4 sm:p-5 rounded-2xl shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-rose-600 text-white shrink-0">
                <AlertTriangle className="w-6 h-6 animate-pulse" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
                  <span>Peringatan Transaksi Melebihi Alokasi e-RDKK!</span>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-rose-600 text-white">
                    {overallStats.overCountTotal} Petani
                  </span>
                </h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Terdeteksi transaksi Kartu Tani atau i-Pubers yang melebihi batas alokasi e-RDKK
                  (mencakup Urea, NPK, ZA, SP36, Organik, Organik Cair, atau NPK Formula Khusus):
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

      {/* KPI Cards (5 Cards including Multi-Kios / Multi-Registrasi e-RDKK) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {/* Total Petani */}
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              Total Petani e-RDKK
            </span>
            <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold text-slate-900">
              {overallStats.totalPetani}
            </span>
            <span className="text-xs text-slate-500">petani</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex justify-between">
            <span>Alokasi ({selectedMT === 'all' ? '1 Thn' : selectedMT}):</span>
            <span className="font-bold text-slate-800">
              {formatKg(overallStats.alokasiAll.total)} Kg
            </span>
          </div>
        </div>

        {/* Penebusan Aktif */}
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              Penebusan Aktif
            </span>
            <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold text-blue-700">
              {overallStats.activeFarmersCount}
            </span>
            <span className="text-xs text-slate-500">petani tebus</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex justify-between">
            <span>Total Tebus ({selectedMT === 'all' ? '1 Thn' : selectedMT}):</span>
            <span className="font-bold text-blue-800">
              {formatKg(overallStats.tebusAll.total)} Kg
            </span>
          </div>
        </div>

        {/* Multi-Registrasi e-RDKK & Multi-Kios Card */}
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
              Multi-Kios &amp; Multi-RDKK
            </span>
            <div className="w-8 h-8 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center">
              <Store className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold text-purple-700">
              {overallStats.multiKiosFarmersCount}
            </span>
            <span className="text-xs font-semibold text-purple-800">petani &gt;1 Kios</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-purple-100 pt-2 flex justify-between">
            <span>Multi-Reg e-RDKK:</span>
            <span className="font-bold text-purple-900">
              {overallStats.multiErdkkFarmersCount} Petani
            </span>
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
                Monitoring Transaksi Penebusan Pupuk (Kartu Tani &amp; i-Pubers) vs e-RDKK
              </span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Perhitungan mengacu pada 7 jenis pupuk (Urea, NPK, ZA, SP36, Organik, Organik Cair,
              NPK Formula Khusus) berdasarkan{' '}
              <span className="font-bold text-slate-700">NIK Petani</span> &amp;{' '}
              <span className="font-bold text-purple-700">Nama Pengecer / PPTS</span> per
              Kecamatan, terpisah per periode MT1, MT2, MT3 serta akumulasi 1 Tahun.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleExportExcel}
              className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold rounded-xl flex items-center gap-2 shadow-xs transition cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Ekspor Monitoring &amp; Detail Kios (.xlsx)</span>
            </button>
          </div>
        </div>

        {/* Musim Tanam Sub-tabs */}
        <div className="flex items-center gap-1.5 p-1.5 bg-slate-100 rounded-2xl overflow-x-auto">
          <button
            onClick={() => {
              setSelectedMT('all');
              setCurrentPage(1);
            }}
            className={`px-4 py-2 rounded-xl text-xs font-extrabold transition whitespace-nowrap cursor-pointer ${
              selectedMT === 'all'
                ? 'bg-white text-emerald-950 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span>Monitoring 1 Tahun (Akumulasi MT1 + MT2 + MT3)</span>
          </button>

          <button
            onClick={() => {
              setSelectedMT('MT1');
              setCurrentPage(1);
            }}
            className={`px-4 py-2 rounded-xl text-xs font-extrabold transition whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
              selectedMT === 'MT1'
                ? 'bg-white text-emerald-950 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Calendar className="w-3.5 h-3.5 text-emerald-600" />
            <span>MT 1 (Januari - April)</span>
            {overallStats.overCountMT1 > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] font-black bg-rose-600 text-white">
                {overallStats.overCountMT1} Lebih
              </span>
            )}
          </button>

          <button
            onClick={() => {
              setSelectedMT('MT2');
              setCurrentPage(1);
            }}
            className={`px-4 py-2 rounded-xl text-xs font-extrabold transition whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
              selectedMT === 'MT2'
                ? 'bg-white text-emerald-950 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Calendar className="w-3.5 h-3.5 text-teal-600" />
            <span>MT 2 (Mei - Agustus)</span>
            {overallStats.overCountMT2 > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] font-black bg-rose-600 text-white">
                {overallStats.overCountMT2} Lebih
              </span>
            )}
          </button>

          <button
            onClick={() => {
              setSelectedMT('MT3');
              setCurrentPage(1);
            }}
            className={`px-4 py-2 rounded-xl text-xs font-extrabold transition whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
              selectedMT === 'MT3'
                ? 'bg-white text-emerald-950 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Calendar className="w-3.5 h-3.5 text-amber-600" />
            <span>MT 3 (September - Desember)</span>
            {overallStats.overCountMT3 > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] font-black bg-rose-600 text-white">
                {overallStats.overCountMT3} Lebih
              </span>
            )}
          </button>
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
              placeholder="Cari NIK, Nama, Kios PPTS, Poktan..."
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

          {/* Multi-Registrasi e-RDKK / Multi-Kios Filter */}
          <div>
            <select
              value={multiKiosFilter}
              onChange={(e) => {
                setMultiKiosFilter(e.target.value as MultiKiosFilter);
                setCurrentPage(1);
              }}
              className="w-full p-2 bg-purple-50/70 border border-purple-300 rounded-xl text-xs font-bold text-purple-950"
            >
              <option value="all">Semua Registrasi e-RDKK &amp; Kios</option>
              <option value="multi_kios">
                🟣 Multi-Kios Pengecer (&gt;1 Kios) [{overallStats.multiKiosFarmersCount}]
              </option>
              <option value="multi_erdkk">
                🟠 Registrasi e-RDKK &gt;1 Baris [{overallStats.multiErdkkFarmersCount}]
              </option>
              <option value="cross_kios">⚠️ Transaksi Lintas Kios (Di Luar e-RDKK)</option>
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
              <option value="">Semua Pengecer / PPTS ({kiosOptions.length})</option>
              {kiosOptions.map(([nama, label]) => (
                <option key={nama} value={nama}>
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
            dari total <span className="font-bold text-slate-800">{monitoringData.length}</span>{' '}
            petani di Kec. {selectedKecamatan}
            {filterKios && (
              <span className="ml-2 px-2 py-0.5 rounded-lg bg-purple-100 text-purple-900 font-bold">
                Mode Per-Kios Aktif: {filterKios}
              </span>
            )}
          </div>
          {(selectedStatus !== 'all' ||
            multiKiosFilter !== 'all' ||
            filterKios ||
            filterPoktan ||
            searchTerm ||
            selectedMT !== 'all') && (
            <button
              onClick={() => {
                setSelectedStatus('all');
                setMultiKiosFilter('all');
                setFilterKios('');
                setFilterPoktan('');
                setSearchTerm('');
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
                  onClick={() => handleSort('namaPetani')}
                  className="p-3 cursor-pointer hover:bg-slate-700/60 transition"
                >
                  Identitas Petani {renderSortIcon('namaPetani')}
                </th>
                <th
                  onClick={() => handleSort('namaKios')}
                  className="p-3 cursor-pointer hover:bg-slate-700/60 transition"
                >
                  Nama Pengecer / PPTS (Kios) {renderSortIcon('namaKios')}
                </th>
                <th className="p-3">Kelompok Tani &amp; Desa</th>
                <th
                  onClick={() => handleSort('alokasi')}
                  className="p-3 text-right bg-slate-900 text-emerald-300 cursor-pointer hover:bg-slate-950 transition"
                >
                  Alokasi e-RDKK ({selectedMT !== 'all' ? selectedMT : '1 Thn'}){' '}
                  {renderSortIcon('alokasi')}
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
                  Total Realisasi Tebus {renderSortIcon('tebusTotal')}
                </th>
                <th
                  onClick={() => handleSort('sisaTotal')}
                  className="p-3 text-right cursor-pointer hover:bg-slate-700/60 transition"
                >
                  Sisa Kuota {renderSortIcon('sisaTotal')}
                </th>
                <th
                  onClick={() => handleSort('status')}
                  className="p-3 text-center cursor-pointer hover:bg-slate-700/60 transition"
                >
                  Status Monitoring {renderSortIcon('status')}
                </th>
                <th className="p-3 text-center">Detail Per Kios</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {paginatedRows.length === 0 ? (
                <tr>
                  <td colSpan={11} className="p-8 text-center text-slate-400">
                    Tidak ditemukan data transaksi petani yang sesuai dengan filter.
                  </td>
                </tr>
              ) : (
                paginatedRows.map((row, idx) => {
                  const globalIdx = (currentPage - 1) * pageSize + idx + 1;
                  const {
                    matchedKios,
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
                      key={row.ktp}
                      className={`hover:bg-slate-50 transition ${isOver ? 'bg-rose-50/40' : ''}`}
                    >
                      <td className="p-3 text-center font-mono text-slate-400">{globalIdx}</td>

                      {/* Identitas Petani */}
                      <td className="p-3">
                        <div className="font-extrabold text-slate-900">{row.namaPetani}</div>
                        <div className="font-mono text-[11px] text-slate-500 font-semibold">
                          NIK: {row.ktp}
                        </div>
                        <div className="flex flex-wrap items-center gap-1 mt-1">
                          {row.isMultiErdkk && (
                            <span className="px-1.5 py-0.2 rounded text-[9px] font-black bg-amber-100 text-amber-900 border border-amber-300">
                              {row.erdkkCount}x Reg e-RDKK
                            </span>
                          )}
                          {row.isMultiKios && (
                            <span className="px-1.5 py-0.2 rounded text-[9px] font-black bg-purple-600 text-white">
                              {row.kiosBreakdowns.length} Kios Berbeda
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Nama Pengecer / PPTS (Kios) — interactive per-Kios chips */}
                      <td className="p-3">
                        {row.kiosBreakdowns.length <= 1 ? (
                          <div>
                            <div className="font-bold text-slate-900">{row.namaKios}</div>
                            <div className="text-[10px] font-mono font-bold text-purple-700">
                              {row.kodeKios !== '-' ? `Kode: ${row.kodeKios}` : 'Kios PPTS'}
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-1">
                            {row.kiosBreakdowns.map((kb, kIdx) => {
                              const kbTebus =
                                selectedMT === 'MT1'
                                  ? kb.tebusMT1.total
                                  : selectedMT === 'MT2'
                                  ? kb.tebusMT2.total
                                  : selectedMT === 'MT3'
                                  ? kb.tebusMT3.total
                                  : kb.tebusTahunan.total;
                              const kbAlok =
                                selectedMT === 'MT1'
                                  ? kb.alokasiMT1.total
                                  : selectedMT === 'MT2'
                                  ? kb.alokasiMT2.total
                                  : selectedMT === 'MT3'
                                  ? kb.alokasiMT3.total
                                  : kb.alokasiTahunan.total;
                              return (
                                <button
                                  key={kb.kiosKey}
                                  type="button"
                                  onClick={() =>
                                    setDetailFarmerState({
                                      farmer: row,
                                      initialKiosKey: kb.kiosKey,
                                    })
                                  }
                                  title="Klik untuk cek riwayat transaksi detail di Kios ini"
                                  className={`w-full text-left px-2 py-1 rounded-lg border text-[10px] transition cursor-pointer flex items-center justify-between gap-1.5 ${
                                    matchedKios?.kiosKey === kb.kiosKey
                                      ? 'bg-purple-100 border-purple-400 text-purple-950 font-bold'
                                      : 'bg-slate-50 hover:bg-purple-50 border-slate-200 text-slate-800'
                                  }`}
                                >
                                  <span className="truncate font-bold">
                                    {kIdx + 1}. {kb.namaKios}
                                  </span>
                                  <span className="font-mono text-[9px] px-1.5 py-0.2 rounded bg-white border border-slate-200 shrink-0">
                                    {formatKg(kbTebus)}/{formatKg(kbAlok)}Kg
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </td>

                      {/* Poktan & Desa */}
                      <td className="p-3">
                        <div className="font-bold text-slate-900">
                          {resolvePoktanName(row.ktp, row.namaPetani, row.namaPoktan, records)}
                        </div>
                        <div className="text-[10px] text-slate-500">Desa: {row.desa}</div>
                      </td>

                      {/* Alokasi e-RDKK */}
                      <td className="p-3 text-right bg-slate-50/50">
                        <div className="font-black text-emerald-950 text-[13px]">
                          {formatKg(alok.total)} Kg
                        </div>
                        <div className="text-[10px] text-slate-500 leading-tight max-w-[190px] ml-auto">
                          {renderFertilizerMiniSummary(alok)}
                        </div>
                      </td>

                      {/* Tebus Kartu Tani */}
                      <td className="p-3 text-right">
                        <div className="font-bold text-blue-700">{formatKg(kt.total)} Kg</div>
                        <div className="text-[10px] text-slate-400">{ktTxCount} transaksi</div>
                      </td>

                      {/* Tebus i-Pubers */}
                      <td className="p-3 text-right">
                        <div className="font-bold text-teal-700">{formatKg(ip.total)} Kg</div>
                        <div className="text-[10px] text-slate-400">{ipTxCount} transaksi</div>
                      </td>

                      {/* Total Tebus */}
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
                      </td>

                      {/* Sisa Alokasi */}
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
                          {sisa.total < 0 ? 'Kuota Terlampaui' : 'Sisa Kuota'}
                        </div>
                      </td>

                      {/* Status */}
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
                              initialKiosKey: matchedKios ? matchedKios.kiosKey : 'ALL',
                            })
                          }
                          className={`px-2.5 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1 mx-auto cursor-pointer ${
                            row.isMultiKios
                              ? 'bg-purple-600 hover:bg-purple-700 text-white shadow-xs'
                              : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                          }`}
                          title="Cek Riwayat Transaksi Detail Per Kios Pengecer (PPTS)"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>{row.isMultiKios ? 'Cek Per Kios' : 'Rincian'}</span>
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

      {/* Modal Detail Monitoring & Riwayat Transaksi Per Kios Pengecer */}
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
