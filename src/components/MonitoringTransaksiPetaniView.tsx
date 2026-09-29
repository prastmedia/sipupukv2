import React, { useState, useMemo } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileSpreadsheet,
  Filter,
  Layers,
  Search,
  Store,
  Users,
  X,
  CreditCard,
  QrCode,
  Calendar,
  AlertCircle,
  TrendingDown,
  TrendingUp,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';
import { PetaniRecord, FarmerAggregated } from '../types/fertilizer';
import { TransaksiKartuTani, TransaksiIpubers } from '../types/transaksi';
import { formatKg, formatHa } from '../utils/analytics';
import { resolveKiosName } from '../utils/kiosUtils';
import { resolvePoktanName } from '../utils/poktanUtils';
import {
  exportMonitoringTransaksiToExcel,
  MonitoringExportRow,
} from '../utils/excelHandler';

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

interface FertilizerBreakdown {
  urea: number;
  npk: number;
  za: number;
  sp36: number;
  organik: number;
  organikCair: number;
  npkFormula: number;
  total: number;
}

interface FarmerMonitoringRow {
  ktp: string;
  namaPetani: string;
  namaKios: string;
  kodeKios: string;
  namaPoktan: string;
  gapoktan: string;
  desa: string;
  kecamatan: string;
  kabupaten: string;
  // Alokasi e-RDKK per MT
  alokasiMT1: FertilizerBreakdown;
  alokasiMT2: FertilizerBreakdown;
  alokasiMT3: FertilizerBreakdown;
  alokasiTahunan: FertilizerBreakdown;
  // Realisasi Tebus Kartu Tani per MT
  ktMT1: FertilizerBreakdown;
  ktMT2: FertilizerBreakdown;
  ktMT3: FertilizerBreakdown;
  ktTahunan: FertilizerBreakdown;
  // Realisasi Tebus i-Pubers per MT
  ipMT1: FertilizerBreakdown;
  ipMT2: FertilizerBreakdown;
  ipMT3: FertilizerBreakdown;
  ipTahunan: FertilizerBreakdown;
  // Total Tebus (KT + IP)
  tebusMT1: FertilizerBreakdown;
  tebusMT2: FertilizerBreakdown;
  tebusMT3: FertilizerBreakdown;
  tebusTahunan: FertilizerBreakdown;
  // Sisa Kuota (Alokasi - Tebus)
  sisaMT1: FertilizerBreakdown;
  sisaMT2: FertilizerBreakdown;
  sisaMT3: FertilizerBreakdown;
  sisaTahunan: FertilizerBreakdown;
  // Statuses
  statusMT1: 'MELEBIHI' | 'SESUAI' | 'BELUM_TEBUS';
  statusMT2: 'MELEBIHI' | 'SESUAI' | 'BELUM_TEBUS';
  statusMT3: 'MELEBIHI' | 'SESUAI' | 'BELUM_TEBUS';
  statusTahunan: 'MELEBIHI' | 'SESUAI' | 'BELUM_TEBUS';
  // Exceeded list
  exceededMT1List: string[];
  exceededMT2List: string[];
  exceededMT3List: string[];
  exceededTahunanList: string[];
  // Transactions matched
  ktTransactions: TransaksiKartuTani[];
  ipTransactions: TransaksiIpubers[];
}

export function getMusimTanamFromDate(tglTebus: string): 'MT1' | 'MT2' | 'MT3' {
  if (!tglTebus) return 'MT1';
  let month = 1;
  const parts = tglTebus.split(/[-/]/);
  if (parts.length >= 3) {
    if (parts[0].length === 4) {
      // YYYY-MM-DD
      month = parseInt(parts[1], 10);
    } else if (parts[2].length === 4) {
      // DD-MM-YYYY or DD/MM/YYYY
      month = parseInt(parts[1], 10);
    }
  } else {
    const d = new Date(tglTebus);
    if (!isNaN(d.getTime())) {
      month = d.getMonth() + 1;
    }
  }

  // MT 1 = Bulan Januari sampai April (1 - 4)
  // MT 2 = Bulan Mei sampai Agustus (5 - 8)
  // MT 3 = Bulan September sampai Desember (9 - 12)
  if (month >= 1 && month <= 4) return 'MT1';
  if (month >= 5 && month <= 8) return 'MT2';
  return 'MT3';
}

function createEmptyBreakdown(): FertilizerBreakdown {
  return {
    urea: 0,
    npk: 0,
    za: 0,
    sp36: 0,
    organik: 0,
    organikCair: 0,
    npkFormula: 0,
    total: 0,
  };
}

function sumBreakdowns(a: FertilizerBreakdown, b: FertilizerBreakdown): FertilizerBreakdown {
  return {
    urea: a.urea + b.urea,
    npk: a.npk + b.npk,
    za: a.za + b.za,
    sp36: a.sp36 + b.sp36,
    organik: a.organik + b.organik,
    organikCair: a.organikCair + b.organikCair,
    npkFormula: a.npkFormula + b.npkFormula,
    total: a.total + b.total,
  };
}

function diffBreakdowns(alokasi: FertilizerBreakdown, tebus: FertilizerBreakdown): FertilizerBreakdown {
  return {
    urea: alokasi.urea - tebus.urea,
    npk: alokasi.npk - tebus.npk,
    za: alokasi.za - tebus.za,
    sp36: alokasi.sp36 - tebus.sp36,
    organik: alokasi.organik - tebus.organik,
    organikCair: alokasi.organikCair - tebus.organikCair,
    npkFormula: alokasi.npkFormula - tebus.npkFormula,
    total: alokasi.total - tebus.total,
  };
}

function checkExceeded(
  alokasi: FertilizerBreakdown,
  tebus: FertilizerBreakdown
): { status: 'MELEBIHI' | 'SESUAI' | 'BELUM_TEBUS'; exceededList: string[] } {
  const exceededList: string[] = [];

  if (tebus.urea > alokasi.urea) {
    exceededList.push(`Urea (+${formatKg(tebus.urea - alokasi.urea)} Kg)`);
  }
  if (tebus.npk > alokasi.npk) {
    exceededList.push(`NPK (+${formatKg(tebus.npk - alokasi.npk)} Kg)`);
  }
  if (tebus.za > alokasi.za) {
    exceededList.push(`ZA (+${formatKg(tebus.za - alokasi.za)} Kg)`);
  }
  if (tebus.sp36 > alokasi.sp36) {
    exceededList.push(`SP36 (+${formatKg(tebus.sp36 - alokasi.sp36)} Kg)`);
  }
  if (tebus.organik > alokasi.organik) {
    exceededList.push(`Organik (+${formatKg(tebus.organik - alokasi.organik)} Kg)`);
  }
  if (tebus.organikCair > alokasi.organikCair) {
    exceededList.push(`Organik Cair (+${formatKg(tebus.organikCair - alokasi.organikCair)} L)`);
  }
  if (tebus.npkFormula > alokasi.npkFormula) {
    exceededList.push(`NPK Formula (+${formatKg(tebus.npkFormula - alokasi.npkFormula)} Kg)`);
  }

  if (exceededList.length > 0 || tebus.total > alokasi.total) {
    return { status: 'MELEBIHI', exceededList };
  }
  if (tebus.total > 0) {
    return { status: 'SESUAI', exceededList: [] };
  }
  return { status: 'BELUM_TEBUS', exceededList: [] };
}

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
  const [filterKios, setFilterKios] = useState('');
  const [filterPoktan, setFilterPoktan] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 12;

  // Selected farmer for detail modal
  const [detailFarmer, setDetailFarmer] = useState<FarmerMonitoringRow | null>(null);

  // Clean NIK helper
  const cleanNik = (s?: string) => (s || '').replace(/[^\d]/g, '').trim();

  // Aggregate Monitoring Rows for each farmer in this Kecamatan using O(1) pre-indexed Hash Maps
  const monitoringData: FarmerMonitoringRow[] = useMemo(() => {
    const ktByNik = new Map<string, TransaksiKartuTani[]>();
    const ktByName = new Map<string, TransaksiKartuTani[]>();
    for (let i = 0; i < kartuTaniRecords.length; i++) {
      const kt = kartuTaniRecords[i];
      const n = cleanNik(kt.nik);
      if (n) {
        const arr = ktByNik.get(n);
        if (arr) arr.push(kt);
        else ktByNik.set(n, [kt]);
      }
      const nm = (kt.namaPetani || '').trim().toLowerCase();
      if (nm) {
        const arr = ktByName.get(nm);
        if (arr) arr.push(kt);
        else ktByName.set(nm, [kt]);
      }
    }

    const ipByNik = new Map<string, TransaksiIpubers[]>();
    const ipByName = new Map<string, TransaksiIpubers[]>();
    for (let i = 0; i < ipubersRecords.length; i++) {
      const ip = ipubersRecords[i];
      const n = cleanNik(ip.nik);
      if (n) {
        const arr = ipByNik.get(n);
        if (arr) arr.push(ip);
        else ipByNik.set(n, [ip]);
      }
      const nm = (ip.namaPetani || '').trim().toLowerCase();
      if (nm) {
        const arr = ipByName.get(nm);
        if (arr) arr.push(ip);
        else ipByName.set(nm, [ip]);
      }
    }

    return farmers.map((farmer) => {
      const fRecords = farmer.records;
      const fNik = cleanNik(farmer.ktp);
      const fNama = farmer.namaPetani.trim().toLowerCase();

      // e-RDKK Master Alokasi
      const alokasiMT1 = createEmptyBreakdown();
      const alokasiMT2 = createEmptyBreakdown();
      const alokasiMT3 = createEmptyBreakdown();

      let namaKios = '';
      let kodeKios = '';
      let namaPoktan = '';
      let gapoktan = '';
      let desa = '';

      fRecords.forEach((r) => {
        if (!namaKios && r.namaKios) namaKios = r.namaKios.trim();
        if (!kodeKios && r.kodeKios) kodeKios = r.kodeKios.trim();
        if (!namaPoktan && r.namaPoktan) namaPoktan = r.namaPoktan.trim();
        if (!gapoktan && r.gapoktan) gapoktan = r.gapoktan.trim();
        if (!desa && r.kodeDesa) desa = r.kodeDesa.trim();

        // MT1
        alokasiMT1.urea += Number(r.pupukUreaMT1) || 0;
        alokasiMT1.npk += Number(r.pupukNpkMT1) || 0;
        alokasiMT1.za += Number(r.pupukZaMT1) || 0;
        alokasiMT1.organik += Number(r.pupukOrganikMT1) || 0;
        alokasiMT1.npkFormula += Number(r.pupukNpkFormulaMT1) || 0;

        // MT2
        alokasiMT2.urea += Number(r.pupukUreaMT2) || 0;
        alokasiMT2.npk += Number(r.pupukNpkMT2) || 0;
        alokasiMT2.za += Number(r.pupukZaMT2) || 0;
        alokasiMT2.organik += Number(r.pupukOrganikMT2) || 0;
        alokasiMT2.npkFormula += Number(r.pupukNpkFormulaMT2) || 0;

        // MT3
        alokasiMT3.urea += Number(r.pupukUreaMT3) || 0;
        alokasiMT3.npk += Number(r.pupukNpkMT3) || 0;
        alokasiMT3.za += Number(r.pupukZaMT3) || 0;
        alokasiMT3.organik += Number(r.pupukOrganikMT3) || 0;
        alokasiMT3.npkFormula += Number(r.pupukNpkFormulaMT3) || 0;
      });

      alokasiMT1.total =
        alokasiMT1.urea +
        alokasiMT1.npk +
        alokasiMT1.za +
        alokasiMT1.sp36 +
        alokasiMT1.organik +
        alokasiMT1.organikCair +
        alokasiMT1.npkFormula;

      alokasiMT2.total =
        alokasiMT2.urea +
        alokasiMT2.npk +
        alokasiMT2.za +
        alokasiMT2.sp36 +
        alokasiMT2.organik +
        alokasiMT2.organikCair +
        alokasiMT2.npkFormula;

      alokasiMT3.total =
        alokasiMT3.urea +
        alokasiMT3.npk +
        alokasiMT3.za +
        alokasiMT3.sp36 +
        alokasiMT3.organik +
        alokasiMT3.organikCair +
        alokasiMT3.npkFormula;

      const alokasiTahunan = sumBreakdowns(sumBreakdowns(alokasiMT1, alokasiMT2), alokasiMT3);

      // O(1) Kartu Tani Transactions lookup matching this farmer
      const matchedKT = (fNik ? ktByNik.get(fNik) : undefined) || (fNama ? ktByName.get(fNama) : undefined) || [];

      const ktMT1 = createEmptyBreakdown();
      const ktMT2 = createEmptyBreakdown();
      const ktMT3 = createEmptyBreakdown();

      matchedKT.forEach((tx) => {
        const mt = getMusimTanamFromDate(tx.tglTebus);
        const target = mt === 'MT1' ? ktMT1 : mt === 'MT2' ? ktMT2 : ktMT3;
        target.urea += Number(tx.urea) || 0;
        target.npk += Number(tx.npk) || 0;
        target.za += Number(tx.za) || 0;
        target.sp36 += Number(tx.sp36) || 0;
        target.organik += Number(tx.organik) || 0;
        target.organikCair += Number(tx.organikCair) || 0;
        target.npkFormula += Number(tx.npkFormula) || 0;
      });

      ktMT1.total = ktMT1.urea + ktMT1.npk + ktMT1.za + ktMT1.sp36 + ktMT1.organik + ktMT1.organikCair + ktMT1.npkFormula;
      ktMT2.total = ktMT2.urea + ktMT2.npk + ktMT2.za + ktMT2.sp36 + ktMT2.organik + ktMT2.organikCair + ktMT2.npkFormula;
      ktMT3.total = ktMT3.urea + ktMT3.npk + ktMT3.za + ktMT3.sp36 + ktMT3.organik + ktMT3.organikCair + ktMT3.npkFormula;
      const ktTahunan = sumBreakdowns(sumBreakdowns(ktMT1, ktMT2), ktMT3);

      // O(1) i-Pubers Transactions lookup matching this farmer
      const matchedIP = (fNik ? ipByNik.get(fNik) : undefined) || (fNama ? ipByName.get(fNama) : undefined) || [];

      const ipMT1 = createEmptyBreakdown();
      const ipMT2 = createEmptyBreakdown();
      const ipMT3 = createEmptyBreakdown();

      matchedIP.forEach((tx) => {
        const mt = getMusimTanamFromDate(tx.tglTebus);
        const target = mt === 'MT1' ? ipMT1 : mt === 'MT2' ? ipMT2 : ipMT3;
        target.urea += Number(tx.urea) || 0;
        target.npk += Number(tx.npk) || 0;
        target.za += Number(tx.za) || 0;
        target.sp36 += Number(tx.sp36) || 0;
        target.organik += Number(tx.organik) || 0;
        target.organikCair += Number(tx.organikCair) || 0;
        target.npkFormula += Number(tx.npkFormula) || 0;
      });

      ipMT1.total = ipMT1.urea + ipMT1.npk + ipMT1.za + ipMT1.sp36 + ipMT1.organik + ipMT1.organikCair + ipMT1.npkFormula;
      ipMT2.total = ipMT2.urea + ipMT2.npk + ipMT2.za + ipMT2.sp36 + ipMT2.organik + ipMT2.organikCair + ipMT2.npkFormula;
      ipMT3.total = ipMT3.urea + ipMT3.npk + ipMT3.za + ipMT3.sp36 + ipMT3.organik + ipMT3.organikCair + ipMT3.npkFormula;
      const ipTahunan = sumBreakdowns(sumBreakdowns(ipMT1, ipMT2), ipMT3);

      // Total Tebus (Kartu Tani + i-Pubers)
      const tebusMT1 = sumBreakdowns(ktMT1, ipMT1);
      const tebusMT2 = sumBreakdowns(ktMT2, ipMT2);
      const tebusMT3 = sumBreakdowns(ktMT3, ipMT3);
      const tebusTahunan = sumBreakdowns(ktTahunan, ipTahunan);

      // Sisa Kuota (Alokasi e-RDKK - Total Tebus)
      const sisaMT1 = diffBreakdowns(alokasiMT1, tebusMT1);
      const sisaMT2 = diffBreakdowns(alokasiMT2, tebusMT2);
      const sisaMT3 = diffBreakdowns(alokasiMT3, tebusMT3);
      const sisaTahunan = diffBreakdowns(alokasiTahunan, tebusTahunan);

      // Status per Musim Tanam
      const check1 = checkExceeded(alokasiMT1, tebusMT1);
      const check2 = checkExceeded(alokasiMT2, tebusMT2);
      const check3 = checkExceeded(alokasiMT3, tebusMT3);
      const checkThn = checkExceeded(alokasiTahunan, tebusTahunan);

      return {
        ktp: farmer.ktp,
        namaPetani: farmer.namaPetani,
        namaKios: resolveKiosName(
          kodeKios || farmer.kiosList[0]?.kode,
          namaKios || farmer.kiosList[0]?.nama
        ),
        kodeKios: kodeKios || farmer.kiosList[0]?.kode || '-',
        namaPoktan: resolvePoktanName(farmer.ktp, farmer.namaPetani, namaPoktan || farmer.poktanList[0] || '-', records),
        gapoktan: gapoktan || '-',
        desa: desa || farmer.desaList[0] || '-',
        kecamatan: selectedKecamatan,
        kabupaten: selectedKabupaten,
        alokasiMT1,
        alokasiMT2,
        alokasiMT3,
        alokasiTahunan,
        ktMT1,
        ktMT2,
        ktMT3,
        ktTahunan,
        ipMT1,
        ipMT2,
        ipMT3,
        ipTahunan,
        tebusMT1,
        tebusMT2,
        tebusMT3,
        tebusTahunan,
        sisaMT1,
        sisaMT2,
        sisaMT3,
        sisaTahunan,
        statusMT1: check1.status,
        statusMT2: check2.status,
        statusMT3: check3.status,
        statusTahunan: checkThn.status,
        exceededMT1List: check1.exceededList,
        exceededMT2List: check2.exceededList,
        exceededMT3List: check3.exceededList,
        exceededTahunanList: checkThn.exceededList,
        ktTransactions: matchedKT,
        ipTransactions: matchedIP,
      };
    });
  }, [farmers, kartuTaniRecords, ipubersRecords, selectedKabupaten, selectedKecamatan]);

  // Unique options for Kios and Poktan filters
  const kiosOptions = useMemo(() => {
    const map = new Map<string, string>();
    monitoringData.forEach((row) => {
      const label = `${row.namaKios}${row.kodeKios !== '-' ? ' (' + row.kodeKios + ')' : ''}`;
      map.set(row.namaKios, label);
    });
    return Array.from(map.entries());
  }, [monitoringData]);

  const poktanOptions = useMemo(() => {
    const set = new Set<string>();
    monitoringData.forEach((row) => {
      if (row.namaPoktan && row.namaPoktan !== '-') set.add(row.namaPoktan);
    });
    return Array.from(set).sort();
  }, [monitoringData]);

  // Overall Statistics
  const overallStats = useMemo(() => {
    let overCountMT1 = 0;
    let overCountMT2 = 0;
    let overCountMT3 = 0;
    let overCountTotal = 0;
    let activeFarmersCount = 0;
    let totalAlokasiKg = 0;
    let totalTebusKg = 0;

    monitoringData.forEach((row) => {
      if (row.statusMT1 === 'MELEBIHI') overCountMT1++;
      if (row.statusMT2 === 'MELEBIHI') overCountMT2++;
      if (row.statusMT3 === 'MELEBIHI') overCountMT3++;
      if (
        row.statusMT1 === 'MELEBIHI' ||
        row.statusMT2 === 'MELEBIHI' ||
        row.statusMT3 === 'MELEBIHI' ||
        row.statusTahunan === 'MELEBIHI'
      ) {
        overCountTotal++;
      }
      if (row.tebusTahunan.total > 0) activeFarmersCount++;
      totalAlokasiKg += row.alokasiTahunan.total;
      totalTebusKg += row.tebusTahunan.total;
    });

    return {
      totalPetani: monitoringData.length,
      overCountMT1,
      overCountMT2,
      overCountMT3,
      overCountTotal,
      activeFarmersCount,
      belumTebusCount: monitoringData.length - activeFarmersCount,
      totalAlokasiKg,
      totalTebusKg,
      totalSisaKg: totalAlokasiKg - totalTebusKg,
    };
  }, [monitoringData]);

  // Filtered monitoring rows
  const filteredRows = useMemo(() => {
    return monitoringData.filter((row) => {
      // MT Status check
      let currentStatus: 'MELEBIHI' | 'SESUAI' | 'BELUM_TEBUS';
      if (selectedMT === 'MT1') currentStatus = row.statusMT1;
      else if (selectedMT === 'MT2') currentStatus = row.statusMT2;
      else if (selectedMT === 'MT3') currentStatus = row.statusMT3;
      else {
        // all (tahunan or any exceeded)
        if (
          row.statusMT1 === 'MELEBIHI' ||
          row.statusMT2 === 'MELEBIHI' ||
          row.statusMT3 === 'MELEBIHI' ||
          row.statusTahunan === 'MELEBIHI'
        ) {
          currentStatus = 'MELEBIHI';
        } else if (row.statusTahunan === 'SESUAI') {
          currentStatus = 'SESUAI';
        } else {
          currentStatus = 'BELUM_TEBUS';
        }
      }

      if (selectedStatus === 'melebihi' && currentStatus !== 'MELEBIHI') return false;
      if (selectedStatus === 'sesuai' && currentStatus !== 'SESUAI') return false;
      if (selectedStatus === 'belum_tebus' && currentStatus !== 'BELUM_TEBUS') return false;

      if (filterKios && row.namaKios !== filterKios) return false;
      if (filterPoktan && row.namaPoktan !== filterPoktan) return false;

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
  }, [monitoringData, selectedMT, selectedStatus, filterKios, filterPoktan, searchTerm]);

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
      let valA: any = (a as any)[sortKey];
      let valB: any = (b as any)[sortKey];

      // Custom numeric keys for breakdowns depending on selectedMT
      if (sortKey === 'alokasi') {
        const aObj = selectedMT === 'MT1' ? a.alokasiMT1 : selectedMT === 'MT2' ? a.alokasiMT2 : selectedMT === 'MT3' ? a.alokasiMT3 : a.alokasiTahunan;
        const bObj = selectedMT === 'MT1' ? b.alokasiMT1 : selectedMT === 'MT2' ? b.alokasiMT2 : selectedMT === 'MT3' ? b.alokasiMT3 : b.alokasiTahunan;
        valA = aObj.total;
        valB = bObj.total;
      } else if (sortKey === 'ktTotal') {
        const aObj = selectedMT === 'MT1' ? a.ktMT1 : selectedMT === 'MT2' ? a.ktMT2 : selectedMT === 'MT3' ? a.ktMT3 : a.ktTahunan;
        const bObj = selectedMT === 'MT1' ? b.ktMT1 : selectedMT === 'MT2' ? b.ktMT2 : selectedMT === 'MT3' ? b.ktMT3 : b.ktTahunan;
        valA = aObj.total;
        valB = bObj.total;
      } else if (sortKey === 'ipTotal') {
        const aObj = selectedMT === 'MT1' ? a.ipMT1 : selectedMT === 'MT2' ? a.ipMT2 : selectedMT === 'MT3' ? a.ipMT3 : a.ipTahunan;
        const bObj = selectedMT === 'MT1' ? b.ipMT1 : selectedMT === 'MT2' ? b.ipMT2 : selectedMT === 'MT3' ? b.ipMT3 : b.ipTahunan;
        valA = aObj.total;
        valB = bObj.total;
      } else if (sortKey === 'tebusTotal') {
        const aObj = selectedMT === 'MT1' ? a.tebusMT1 : selectedMT === 'MT2' ? a.tebusMT2 : selectedMT === 'MT3' ? a.tebusMT3 : a.tebusTahunan;
        const bObj = selectedMT === 'MT1' ? b.tebusMT1 : selectedMT === 'MT2' ? b.tebusMT2 : selectedMT === 'MT3' ? b.tebusMT3 : b.tebusTahunan;
        valA = aObj.total;
        valB = bObj.total;
      } else if (sortKey === 'sisaTotal') {
        const aObj = selectedMT === 'MT1' ? a.sisaMT1 : selectedMT === 'MT2' ? a.sisaMT2 : selectedMT === 'MT3' ? a.sisaMT3 : a.sisaTahunan;
        const bObj = selectedMT === 'MT1' ? b.sisaMT1 : selectedMT === 'MT2' ? b.sisaMT2 : selectedMT === 'MT3' ? b.sisaMT3 : b.sisaTahunan;
        valA = aObj.total;
        valB = bObj.total;
      } else if (sortKey === 'status') {
        valA = selectedMT === 'MT1' ? a.statusMT1 : selectedMT === 'MT2' ? a.statusMT2 : selectedMT === 'MT3' ? a.statusMT3 : a.statusTahunan;
        valB = selectedMT === 'MT1' ? b.statusMT1 : selectedMT === 'MT2' ? b.statusMT2 : selectedMT === 'MT3' ? b.statusMT3 : b.statusTahunan;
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
  }, [filteredRows, sortKey, sortDir, selectedMT]);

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

  // Export to Excel handler
  const handleExportExcel = () => {
    const rowsToExport: MonitoringExportRow[] = filteredRows.map((r) => {
      let alok = r.alokasiTahunan;
      let kt = r.ktTahunan;
      let ip = r.ipTahunan;
      let tebus = r.tebusTahunan;
      let sisa = r.sisaTahunan;
      let statusStr = r.statusTahunan;
      let ketStr = r.exceededTahunanList.join(', ');

      if (selectedMT === 'MT1') {
        alok = r.alokasiMT1;
        kt = r.ktMT1;
        ip = r.ipMT1;
        tebus = r.tebusMT1;
        sisa = r.sisaMT1;
        statusStr = r.statusMT1;
        ketStr = r.exceededMT1List.join(', ');
      } else if (selectedMT === 'MT2') {
        alok = r.alokasiMT2;
        kt = r.ktMT2;
        ip = r.ipMT2;
        tebus = r.tebusMT2;
        sisa = r.sisaMT2;
        statusStr = r.statusMT2;
        ketStr = r.exceededMT2List.join(', ');
      } else if (selectedMT === 'MT3') {
        alok = r.alokasiMT3;
        kt = r.ktMT3;
        ip = r.ipMT3;
        tebus = r.tebusMT3;
        sisa = r.sisaMT3;
        statusStr = r.statusMT3;
        ketStr = r.exceededMT3List.join(', ');
      }

      return {
        nik: r.ktp,
        namaPetani: r.namaPetani,
        kodeKios: r.kodeKios,
        namaKios: r.namaKios,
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
        ktUrea: kt.urea,
        ktNpk: kt.npk,
        ktTotal: kt.total,
        ipUrea: ip.urea,
        ipNpk: ip.npk,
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
        sisaTotal: sisa.total,
        status:
          statusStr === 'MELEBIHI'
            ? 'MELEBIHI ALOKASI'
            : statusStr === 'SESUAI'
            ? 'SESUAI ALOKASI'
            : 'BELUM TEBUS',
        keterangan: ketStr,
      };
    });

    exportMonitoringTransaksiToExcel(
      rowsToExport,
      `Monitoring_Transaksi_Petani_Kec_${selectedKecamatan}_${selectedMT}.xlsx`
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
                  Terdeteksi transaksi Kartu Tani atau i-Pubers yang volume penebusannya melebihi batas kuota e-RDKK
                  pada musim tanam berjalan:
                  <span className="font-bold text-rose-700 ml-1">
                    MT1 ({overallStats.overCountMT1} kasus), MT2 ({overallStats.overCountMT2} kasus), MT3 ({overallStats.overCountMT3} kasus)
                  </span>.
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

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Petani */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Total Petani e-RDKK</span>
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <Users className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-extrabold text-slate-900">{overallStats.totalPetani}</span>
            <span className="text-xs text-slate-500">petani di Kec. {selectedKecamatan}</span>
          </div>
          <div className="mt-2 text-xs text-slate-500 border-t border-slate-100 pt-2 flex justify-between">
            <span>Alokasi 1 Tahun:</span>
            <span className="font-bold text-slate-800">{formatKg(overallStats.totalAlokasiKg)} Kg</span>
          </div>
        </div>

        {/* Petani Sudah Tebus */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Penebusan Aktif</span>
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <CheckCircle2 className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-extrabold text-blue-700">{overallStats.activeFarmersCount}</span>
            <span className="text-xs text-slate-500">petani telah tebus</span>
          </div>
          <div className="mt-2 text-xs text-slate-500 border-t border-slate-100 pt-2 flex justify-between">
            <span>Volume Tertebus:</span>
            <span className="font-bold text-blue-800">{formatKg(overallStats.totalTebusKg)} Kg</span>
          </div>
        </div>

        {/* Kasus Melebihi Kuota */}
        <div
          onClick={() => {
            setSelectedStatus(selectedStatus === 'melebihi' ? 'all' : 'melebihi');
            setCurrentPage(1);
          }}
          className={`cursor-pointer rounded-2xl p-5 border transition shadow-xs ${
            overallStats.overCountTotal > 0
              ? 'bg-rose-50/70 border-rose-200 hover:bg-rose-100/50'
              : 'bg-white border-slate-200/80'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Status Over-Quota</span>
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                overallStats.overCountTotal > 0 ? 'bg-rose-600 text-white' : 'bg-emerald-50 text-emerald-600'
              }`}
            >
              <AlertTriangle className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span
              className={`text-2xl sm:text-3xl font-extrabold ${
                overallStats.overCountTotal > 0 ? 'text-rose-600' : 'text-emerald-700'
              }`}
            >
              {overallStats.overCountTotal}
            </span>
            <span className="text-xs font-semibold text-rose-700">petani melebihi alokasi</span>
          </div>
          <div className="mt-2 text-xs text-slate-500 border-t border-rose-100 pt-2 flex justify-between">
            <span className="text-rose-700 font-semibold">Klik untuk filter data &rarr;</span>
            <span className="font-bold text-slate-700">{overallStats.belumTebusCount} Belum Tebus</span>
          </div>
        </div>

        {/* Sisa Kuota Kecamatan */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Sisa Kuota Subsidi</span>
            <div className="w-9 h-9 rounded-xl bg-teal-50 text-teal-600 flex items-center justify-center">
              <TrendingUp className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-extrabold text-teal-700">{formatKg(overallStats.totalSisaKg)}</span>
            <span className="text-xs text-slate-500">Kg tersisa</span>
          </div>
          <div className="mt-2 text-xs text-slate-500 border-t border-slate-100 pt-2 flex justify-between">
            <span>Realisasi Penyerapan:</span>
            <span className="font-bold text-teal-800">
              {overallStats.totalAlokasiKg > 0
                ? ((overallStats.totalTebusKg / overallStats.totalAlokasiKg) * 100).toFixed(1)
                : 0}
              %
            </span>
          </div>
        </div>
      </div>

      {/* Main Monitoring Filter Card & Table */}
      <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm space-y-5">
        {/* Header & Title */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
              <Activity className="w-5 h-5 text-emerald-600" />
              <span>Monitoring Transaksi Petani vs Master Alokasi e-RDKK</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Sinkronisasi data e-RDKK dengan realisasi transaksi gabungan <span className="font-bold text-blue-700">Kartu Tani</span> dan{' '}
              <span className="font-bold text-teal-700">i-Pubers</span> per musim tanam: MT1 (Jan-Apr), MT2 (Mei-Agt), MT3 (Sep-Des).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleExportExcel}
              className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold rounded-xl flex items-center gap-2 shadow-xs transition cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Ekspor Hasil Monitoring (.xlsx)</span>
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
            <span>Semua MT (1 Tahun)</span>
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
            <span>Musim Tanam 1 (Jan - Apr)</span>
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
            <span>Musim Tanam 2 (Mei - Agt)</span>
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
            <span>Musim Tanam 3 (Sep - Des)</span>
            {overallStats.overCountMT3 > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] font-black bg-rose-600 text-white">
                {overallStats.overCountMT3} Lebih
              </span>
            )}
          </button>
        </div>

        {/* Filter Controls Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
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
              placeholder="Cari NIK, Nama, Kios, Poktan..."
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
              <option value="">Semua Kios Pengecer Resmi ({kiosOptions.length})</option>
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
        <div className="flex flex-wrap items-center justify-between text-xs text-slate-500 pt-1">
          <div>
            Menampilkan <span className="font-bold text-slate-800">{filteredRows.length}</span> dari total{' '}
            <span className="font-bold text-slate-800">{monitoringData.length}</span> petani terdaftar di Kec. {selectedKecamatan}
          </div>
          {(selectedStatus !== 'all' || filterKios || filterPoktan || searchTerm || selectedMT !== 'all') && (
            <button
              onClick={() => {
                setSelectedStatus('all');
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
                <th className="p-3">Identitas Petani</th>
                <th className="p-3">Kios Pengecer Resmi (PPTS)</th>
                <th className="p-3">Nama Kelompok Tani (Poktan) & Desa</th>
                <th className="p-3 text-right bg-slate-900 text-emerald-300">
                  Alokasi e-RDKK {selectedMT !== 'all' ? selectedMT : '1 Thn'}
                </th>
                <th className="p-3 text-right text-blue-300">Tebus Kartu Tani</th>
                <th className="p-3 text-right text-teal-300">Tebus i-Pubers</th>
                <th className="p-3 text-right bg-slate-900 text-amber-300 font-extrabold">
                  Total Tebus Realisasi
                </th>
                <th className="p-3 text-right">Sisa Alokasi</th>
                <th className="p-3 text-center">Status Transaksi</th>
                <th className="p-3 text-center">Aksi</th>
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

                  // Determine active MT data
                  let alok = row.alokasiTahunan;
                  let kt = row.ktTahunan;
                  let ip = row.ipTahunan;
                  let tebus = row.tebusTahunan;
                  let sisa = row.sisaTahunan;
                  let status = row.statusTahunan;
                  let exceededList = row.exceededTahunanList;

                  if (selectedMT === 'MT1') {
                    alok = row.alokasiMT1;
                    kt = row.ktMT1;
                    ip = row.ipMT1;
                    tebus = row.tebusMT1;
                    sisa = row.sisaMT1;
                    status = row.statusMT1;
                    exceededList = row.exceededMT1List;
                  } else if (selectedMT === 'MT2') {
                    alok = row.alokasiMT2;
                    kt = row.ktMT2;
                    ip = row.ipMT2;
                    tebus = row.tebusMT2;
                    sisa = row.sisaMT2;
                    status = row.statusMT2;
                    exceededList = row.exceededMT2List;
                  } else if (selectedMT === 'MT3') {
                    alok = row.alokasiMT3;
                    kt = row.ktMT3;
                    ip = row.ipMT3;
                    tebus = row.tebusMT3;
                    sisa = row.sisaMT3;
                    status = row.statusMT3;
                    exceededList = row.exceededMT3List;
                  }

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
                        <div className="font-mono text-[11px] text-slate-500 font-semibold">{row.ktp}</div>
                      </td>

                      {/* Kios Pengecer Resmi */}
                      <td className="p-3">
                        <div className="font-bold text-slate-900">{row.namaKios}</div>
                        <div className="text-[10px] font-mono font-bold text-purple-700">
                          {row.kodeKios !== '-' ? `Kode: ${row.kodeKios}` : 'Kios PPTS'}
                        </div>
                      </td>

                      {/* Poktan & Desa */}
                      <td className="p-3">
                        <div className="font-bold text-slate-900">{resolvePoktanName(row.ktp, row.namaPetani, row.namaPoktan, records)}</div>
                        <div className="text-[10px] text-slate-500">{row.desa}</div>
                      </td>

                      {/* Alokasi e-RDKK */}
                      <td className="p-3 text-right bg-slate-50/50">
                        <div className="font-black text-emerald-950 text-[13px]">{formatKg(alok.total)} Kg</div>
                        <div className="text-[10px] text-slate-500">
                          U:{alok.urea} &bull; N:{alok.npk} &bull; Z:{alok.za} &bull; O:{alok.organik}
                        </div>
                      </td>

                      {/* Tebus Kartu Tani */}
                      <td className="p-3 text-right">
                        <div className="font-bold text-blue-700">{formatKg(kt.total)} Kg</div>
                        <div className="text-[10px] text-slate-400">{row.ktTransactions.length} transaksi</div>
                      </td>

                      {/* Tebus i-Pubers */}
                      <td className="p-3 text-right">
                        <div className="font-bold text-teal-700">{formatKg(ip.total)} Kg</div>
                        <div className="text-[10px] text-slate-400">{row.ipTransactions.length} transaksi</div>
                      </td>

                      {/* Total Tebus */}
                      <td className="p-3 text-right bg-slate-50/80 font-bold">
                        <div className={`font-black text-[13px] ${isOver ? 'text-rose-700' : 'text-slate-900'}`}>
                          {formatKg(tebus.total)} Kg
                        </div>
                        <div className="text-[10px] text-slate-500">
                          U:{tebus.urea} &bull; N:{tebus.npk} &bull; Z:{tebus.za}
                        </div>
                      </td>

                      {/* Sisa Alokasi */}
                      <td className="p-3 text-right">
                        <div
                          className={`font-black text-[13px] ${
                            sisa.total < 0 ? 'text-rose-600' : 'text-emerald-700'
                          }`}
                        >
                          {sisa.total < 0 ? `-${formatKg(Math.abs(sisa.total))}` : `${formatKg(sisa.total)}`} Kg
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
                              <span className="text-[9px] font-bold text-rose-700 mt-1 max-w-[130px] leading-tight text-center">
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
                          onClick={() => setDetailFarmer(row)}
                          className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition flex items-center gap-1 mx-auto cursor-pointer"
                          title="Lihat Komparasi Lengkap & Riwayat Transaksi"
                        >
                          <Eye className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Rincian</span>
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

      {/* ============================================================ */}
      {/* Detail Comparison & Transactions Modal                      */}
      {/* ============================================================ */}
      {detailFarmer && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-4xl w-full p-6 shadow-2xl border border-slate-200 space-y-6 max-h-[90vh] overflow-y-auto">
            {/* Modal Header */}
            <div className="flex items-start justify-between border-b border-slate-100 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-emerald-100 text-emerald-800">
                    Kartu Kendali Monitoring Transaksi
                  </span>
                  {detailFarmer.statusTahunan === 'MELEBIHI' && (
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-rose-600 text-white">
                      Status: Melebihi Alokasi
                    </span>
                  )}
                </div>
                <h3 className="text-xl font-extrabold text-slate-900 mt-1">{detailFarmer.namaPetani}</h3>
                <p className="text-xs text-slate-500 font-mono">
                  NIK: <span className="font-bold text-slate-800">{detailFarmer.ktp}</span> &bull; Poktan:{' '}
                  <span className="font-bold text-slate-900">{resolvePoktanName(detailFarmer.ktp, detailFarmer.namaPetani, detailFarmer.namaPoktan, records)}</span> &bull; Desa:{' '}
                  <span className="font-semibold text-slate-700">{detailFarmer.desa}</span>
                </p>
                <p className="text-xs text-purple-700 font-semibold mt-0.5">
                  Kios Pengecer Resmi: {detailFarmer.namaKios} (Kode: {detailFarmer.kodeKios})
                </p>
              </div>
              <button
                onClick={() => setDetailFarmer(null)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Matrix Comparison Table: Alokasi e-RDKK vs Tebus KT vs Tebus IP per MT */}
            <div className="space-y-3">
              <h4 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <Layers className="w-4 h-4 text-emerald-600" />
                <span>Matriks Komparasi Realisasi Transaksi per Musim Tanam (Kg)</span>
              </h4>

              <div className="overflow-x-auto rounded-2xl border border-slate-200">
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="bg-slate-800 text-white font-bold uppercase">
                    <tr>
                      <th className="p-2.5">Musim Tanam</th>
                      <th className="p-2.5 text-right text-blue-300">Urea</th>
                      <th className="p-2.5 text-right text-emerald-300">NPK</th>
                      <th className="p-2.5 text-right text-indigo-300">ZA</th>
                      <th className="p-2.5 text-right text-cyan-300">SP36</th>
                      <th className="p-2.5 text-right text-amber-300">Organik</th>
                      <th className="p-2.5 text-right text-purple-300">NPK Formula</th>
                      <th className="p-2.5 text-right bg-slate-900 text-yellow-300 font-black">
                        Total Pupuk
                      </th>
                      <th className="p-2.5 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {/* MT1 Row */}
                    <tr className="bg-slate-50/60 font-semibold">
                      <td colSpan={9} className="p-2 text-xs font-bold text-emerald-900 bg-emerald-50">
                        1. Musim Tanam 1 (MT1 - Bulan Januari s.d April)
                      </td>
                    </tr>
                    <tr>
                      <td className="p-2 font-medium text-slate-600 pl-4">&bull; Alokasi e-RDKK</td>
                      <td className="p-2 text-right">{detailFarmer.alokasiMT1.urea}</td>
                      <td className="p-2 text-right">{detailFarmer.alokasiMT1.npk}</td>
                      <td className="p-2 text-right">{detailFarmer.alokasiMT1.za}</td>
                      <td className="p-2 text-right">{detailFarmer.alokasiMT1.sp36}</td>
                      <td className="p-2 text-right">{detailFarmer.alokasiMT1.organik}</td>
                      <td className="p-2 text-right">{detailFarmer.alokasiMT1.npkFormula}</td>
                      <td className="p-2 text-right font-bold text-slate-900">{detailFarmer.alokasiMT1.total}</td>
                      <td rowSpan={3} className="p-2 text-center align-middle border-l border-slate-200">
                        {detailFarmer.statusMT1 === 'MELEBIHI' ? (
                          <span className="px-2 py-1 rounded text-[10px] font-black bg-rose-600 text-white block">
                            MELEBIHI ALOKASI
                          </span>
                        ) : detailFarmer.statusMT1 === 'SESUAI' ? (
                          <span className="px-2 py-1 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800 block">
                            SESUAI
                          </span>
                        ) : (
                          <span className="px-2 py-1 rounded text-[10px] text-slate-400 block">Belum Tebus</span>
                        )}
                      </td>
                    </tr>
                    <tr className="text-slate-600">
                      <td className="p-2 pl-4">&bull; Tebus (Kartu Tani + iPubers)</td>
                      <td className="p-2 text-right font-bold text-blue-700">{detailFarmer.tebusMT1.urea}</td>
                      <td className="p-2 text-right font-bold text-emerald-700">{detailFarmer.tebusMT1.npk}</td>
                      <td className="p-2 text-right font-bold text-indigo-700">{detailFarmer.tebusMT1.za}</td>
                      <td className="p-2 text-right font-bold text-cyan-700">{detailFarmer.tebusMT1.sp36}</td>
                      <td className="p-2 text-right font-bold text-amber-700">{detailFarmer.tebusMT1.organik}</td>
                      <td className="p-2 text-right font-bold text-purple-700">{detailFarmer.tebusMT1.npkFormula}</td>
                      <td className="p-2 text-right font-black text-slate-900">{detailFarmer.tebusMT1.total}</td>
                    </tr>
                    <tr className="bg-slate-100/60 font-semibold">
                      <td className="p-2 pl-4 font-bold text-slate-700">&bull; Sisa Kuota MT1</td>
                      <td className={`p-2 text-right ${detailFarmer.sisaMT1.urea < 0 ? 'text-rose-600 font-black' : ''}`}>
                        {detailFarmer.sisaMT1.urea}
                      </td>
                      <td className={`p-2 text-right ${detailFarmer.sisaMT1.npk < 0 ? 'text-rose-600 font-black' : ''}`}>
                        {detailFarmer.sisaMT1.npk}
                      </td>
                      <td className={`p-2 text-right ${detailFarmer.sisaMT1.za < 0 ? 'text-rose-600 font-black' : ''}`}>
                        {detailFarmer.sisaMT1.za}
                      </td>
                      <td className={`p-2 text-right ${detailFarmer.sisaMT1.sp36 < 0 ? 'text-rose-600 font-black' : ''}`}>
                        {detailFarmer.sisaMT1.sp36}
                      </td>
                      <td className={`p-2 text-right ${detailFarmer.sisaMT1.organik < 0 ? 'text-rose-600 font-black' : ''}`}>
                        {detailFarmer.sisaMT1.organik}
                      </td>
                      <td className={`p-2 text-right ${detailFarmer.sisaMT1.npkFormula < 0 ? 'text-rose-600 font-black' : ''}`}>
                        {detailFarmer.sisaMT1.npkFormula}
                      </td>
                      <td className={`p-2 text-right font-black ${detailFarmer.sisaMT1.total < 0 ? 'text-rose-600' : 'text-emerald-800'}`}>
                        {detailFarmer.sisaMT1.total}
                      </td>
                    </tr>

                    {/* MT2 Row */}
                    <tr className="bg-slate-50/60 font-semibold">
                      <td colSpan={9} className="p-2 text-xs font-bold text-teal-900 bg-teal-50">
                        2. Musim Tanam 2 (MT2 - Bulan Mei s.d Agustus)
                      </td>
                    </tr>
                    <tr>
                      <td className="p-2 font-medium text-slate-600 pl-4">&bull; Alokasi e-RDKK</td>
                      <td className="p-2 text-right">{detailFarmer.alokasiMT2.urea}</td>
                      <td className="p-2 text-right">{detailFarmer.alokasiMT2.npk}</td>
                      <td className="p-2 text-right">{detailFarmer.alokasiMT2.za}</td>
                      <td className="p-2 text-right">{detailFarmer.alokasiMT2.sp36}</td>
                      <td className="p-2 text-right">{detailFarmer.alokasiMT2.organik}</td>
                      <td className="p-2 text-right">{detailFarmer.alokasiMT2.npkFormula}</td>
                      <td className="p-2 text-right font-bold text-slate-900">{detailFarmer.alokasiMT2.total}</td>
                      <td rowSpan={3} className="p-2 text-center align-middle border-l border-slate-200">
                        {detailFarmer.statusMT2 === 'MELEBIHI' ? (
                          <span className="px-2 py-1 rounded text-[10px] font-black bg-rose-600 text-white block">
                            MELEBIHI ALOKASI
                          </span>
                        ) : detailFarmer.statusMT2 === 'SESUAI' ? (
                          <span className="px-2 py-1 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800 block">
                            SESUAI
                          </span>
                        ) : (
                          <span className="px-2 py-1 rounded text-[10px] text-slate-400 block">Belum Tebus</span>
                        )}
                      </td>
                    </tr>
                    <tr className="text-slate-600">
                      <td className="p-2 pl-4">&bull; Tebus (Kartu Tani + iPubers)</td>
                      <td className="p-2 text-right font-bold text-blue-700">{detailFarmer.tebusMT2.urea}</td>
                      <td className="p-2 text-right font-bold text-emerald-700">{detailFarmer.tebusMT2.npk}</td>
                      <td className="p-2 text-right font-bold text-indigo-700">{detailFarmer.tebusMT2.za}</td>
                      <td className="p-2 text-right font-bold text-cyan-700">{detailFarmer.tebusMT2.sp36}</td>
                      <td className="p-2 text-right font-bold text-amber-700">{detailFarmer.tebusMT2.organik}</td>
                      <td className="p-2 text-right font-bold text-purple-700">{detailFarmer.tebusMT2.npkFormula}</td>
                      <td className="p-2 text-right font-black text-slate-900">{detailFarmer.tebusMT2.total}</td>
                    </tr>
                    <tr className="bg-slate-100/60 font-semibold">
                      <td className="p-2 pl-4 font-bold text-slate-700">&bull; Sisa Kuota MT2</td>
                      <td className={`p-2 text-right ${detailFarmer.sisaMT2.urea < 0 ? 'text-rose-600 font-black' : ''}`}>
                        {detailFarmer.sisaMT2.urea}
                      </td>
                      <td className={`p-2 text-right ${detailFarmer.sisaMT2.npk < 0 ? 'text-rose-600 font-black' : ''}`}>
                        {detailFarmer.sisaMT2.npk}
                      </td>
                      <td className={`p-2 text-right ${detailFarmer.sisaMT2.za < 0 ? 'text-rose-600 font-black' : ''}`}>
                        {detailFarmer.sisaMT2.za}
                      </td>
                      <td className={`p-2 text-right ${detailFarmer.sisaMT2.sp36 < 0 ? 'text-rose-600 font-black' : ''}`}>
                        {detailFarmer.sisaMT2.sp36}
                      </td>
                      <td className={`p-2 text-right ${detailFarmer.sisaMT2.organik < 0 ? 'text-rose-600 font-black' : ''}`}>
                        {detailFarmer.sisaMT2.organik}
                      </td>
                      <td className={`p-2 text-right ${detailFarmer.sisaMT2.npkFormula < 0 ? 'text-rose-600 font-black' : ''}`}>
                        {detailFarmer.sisaMT2.npkFormula}
                      </td>
                      <td className={`p-2 text-right font-black ${detailFarmer.sisaMT2.total < 0 ? 'text-rose-600' : 'text-emerald-800'}`}>
                        {detailFarmer.sisaMT2.total}
                      </td>
                    </tr>

                    {/* MT3 Row */}
                    <tr className="bg-slate-50/60 font-semibold">
                      <td colSpan={9} className="p-2 text-xs font-bold text-amber-900 bg-amber-50">
                        3. Musim Tanam 3 (MT3 - Bulan September s.d Desember)
                      </td>
                    </tr>
                    <tr>
                      <td className="p-2 font-medium text-slate-600 pl-4">&bull; Alokasi e-RDKK</td>
                      <td className="p-2 text-right">{detailFarmer.alokasiMT3.urea}</td>
                      <td className="p-2 text-right">{detailFarmer.alokasiMT3.npk}</td>
                      <td className="p-2 text-right">{detailFarmer.alokasiMT3.za}</td>
                      <td className="p-2 text-right">{detailFarmer.alokasiMT3.sp36}</td>
                      <td className="p-2 text-right">{detailFarmer.alokasiMT3.organik}</td>
                      <td className="p-2 text-right">{detailFarmer.alokasiMT3.npkFormula}</td>
                      <td className="p-2 text-right font-bold text-slate-900">{detailFarmer.alokasiMT3.total}</td>
                      <td rowSpan={3} className="p-2 text-center align-middle border-l border-slate-200">
                        {detailFarmer.statusMT3 === 'MELEBIHI' ? (
                          <span className="px-2 py-1 rounded text-[10px] font-black bg-rose-600 text-white block">
                            MELEBIHI ALOKASI
                          </span>
                        ) : detailFarmer.statusMT3 === 'SESUAI' ? (
                          <span className="px-2 py-1 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800 block">
                            SESUAI
                          </span>
                        ) : (
                          <span className="px-2 py-1 rounded text-[10px] text-slate-400 block">Belum Tebus</span>
                        )}
                      </td>
                    </tr>
                    <tr className="text-slate-600">
                      <td className="p-2 pl-4">&bull; Tebus (Kartu Tani + iPubers)</td>
                      <td className="p-2 text-right font-bold text-blue-700">{detailFarmer.tebusMT3.urea}</td>
                      <td className="p-2 text-right font-bold text-emerald-700">{detailFarmer.tebusMT3.npk}</td>
                      <td className="p-2 text-right font-bold text-indigo-700">{detailFarmer.tebusMT3.za}</td>
                      <td className="p-2 text-right font-bold text-cyan-700">{detailFarmer.tebusMT3.sp36}</td>
                      <td className="p-2 text-right font-bold text-amber-700">{detailFarmer.tebusMT3.organik}</td>
                      <td className="p-2 text-right font-bold text-purple-700">{detailFarmer.tebusMT3.npkFormula}</td>
                      <td className="p-2 text-right font-black text-slate-900">{detailFarmer.tebusMT3.total}</td>
                    </tr>
                    <tr className="bg-slate-100/60 font-semibold">
                      <td className="p-2 pl-4 font-bold text-slate-700">&bull; Sisa Kuota MT3</td>
                      <td className={`p-2 text-right ${detailFarmer.sisaMT3.urea < 0 ? 'text-rose-600 font-black' : ''}`}>
                        {detailFarmer.sisaMT3.urea}
                      </td>
                      <td className={`p-2 text-right ${detailFarmer.sisaMT3.npk < 0 ? 'text-rose-600 font-black' : ''}`}>
                        {detailFarmer.sisaMT3.npk}
                      </td>
                      <td className={`p-2 text-right ${detailFarmer.sisaMT3.za < 0 ? 'text-rose-600 font-black' : ''}`}>
                        {detailFarmer.sisaMT3.za}
                      </td>
                      <td className={`p-2 text-right ${detailFarmer.sisaMT3.sp36 < 0 ? 'text-rose-600 font-black' : ''}`}>
                        {detailFarmer.sisaMT3.sp36}
                      </td>
                      <td className={`p-2 text-right ${detailFarmer.sisaMT3.organik < 0 ? 'text-rose-600 font-black' : ''}`}>
                        {detailFarmer.sisaMT3.organik}
                      </td>
                      <td className={`p-2 text-right ${detailFarmer.sisaMT3.npkFormula < 0 ? 'text-rose-600 font-black' : ''}`}>
                        {detailFarmer.sisaMT3.npkFormula}
                      </td>
                      <td className={`p-2 text-right font-black ${detailFarmer.sisaMT3.total < 0 ? 'text-rose-600' : 'text-emerald-800'}`}>
                        {detailFarmer.sisaMT3.total}
                      </td>
                    </tr>
                  </tbody>
                  {/* Kumulatif 1 Tahun TFoot */}
                  <tfoot className="bg-slate-800 text-white font-bold border-t-2 border-slate-700">
                    <tr>
                      <td className="p-2.5 uppercase font-black">TOTAL 1 TAHUN (ALOKASI)</td>
                      <td className="p-2.5 text-right">{detailFarmer.alokasiTahunan.urea}</td>
                      <td className="p-2.5 text-right">{detailFarmer.alokasiTahunan.npk}</td>
                      <td className="p-2.5 text-right">{detailFarmer.alokasiTahunan.za}</td>
                      <td className="p-2.5 text-right">{detailFarmer.alokasiTahunan.sp36}</td>
                      <td className="p-2.5 text-right">{detailFarmer.alokasiTahunan.organik}</td>
                      <td className="p-2.5 text-right">{detailFarmer.alokasiTahunan.npkFormula}</td>
                      <td className="p-2.5 text-right font-black text-emerald-300">
                        {detailFarmer.alokasiTahunan.total}
                      </td>
                      <td rowSpan={3} className="p-2.5 text-center align-middle bg-slate-900 border-l border-slate-700">
                        {detailFarmer.statusTahunan === 'MELEBIHI' ? (
                          <span className="px-2 py-1 rounded text-[10px] font-black bg-rose-600 text-white block">
                            OVER KUOTA
                          </span>
                        ) : detailFarmer.statusTahunan === 'SESUAI' ? (
                          <span className="px-2 py-1 rounded text-[10px] font-bold bg-emerald-500 text-white block">
                            AMAN
                          </span>
                        ) : (
                          <span className="px-2 py-1 rounded text-[10px] text-slate-400 block">Belum Tebus</span>
                        )}
                      </td>
                    </tr>
                    <tr className="bg-slate-900 text-yellow-300">
                      <td className="p-2.5 uppercase font-black">TOTAL TEBUS (KT + IP)</td>
                      <td className="p-2.5 text-right">{detailFarmer.tebusTahunan.urea}</td>
                      <td className="p-2.5 text-right">{detailFarmer.tebusTahunan.npk}</td>
                      <td className="p-2.5 text-right">{detailFarmer.tebusTahunan.za}</td>
                      <td className="p-2.5 text-right">{detailFarmer.tebusTahunan.sp36}</td>
                      <td className="p-2.5 text-right">{detailFarmer.tebusTahunan.organik}</td>
                      <td className="p-2.5 text-right">{detailFarmer.tebusTahunan.npkFormula}</td>
                      <td className="p-2.5 text-right font-black text-yellow-400">
                        {detailFarmer.tebusTahunan.total}
                      </td>
                    </tr>
                    <tr className="bg-slate-950 text-white">
                      <td className="p-2.5 uppercase font-black">SISA KUOTA 1 TAHUN</td>
                      <td className={`p-2.5 text-right ${detailFarmer.sisaTahunan.urea < 0 ? 'text-rose-400 font-black' : ''}`}>
                        {detailFarmer.sisaTahunan.urea}
                      </td>
                      <td className={`p-2.5 text-right ${detailFarmer.sisaTahunan.npk < 0 ? 'text-rose-400 font-black' : ''}`}>
                        {detailFarmer.sisaTahunan.npk}
                      </td>
                      <td className={`p-2.5 text-right ${detailFarmer.sisaTahunan.za < 0 ? 'text-rose-400 font-black' : ''}`}>
                        {detailFarmer.sisaTahunan.za}
                      </td>
                      <td className={`p-2.5 text-right ${detailFarmer.sisaTahunan.sp36 < 0 ? 'text-rose-400 font-black' : ''}`}>
                        {detailFarmer.sisaTahunan.sp36}
                      </td>
                      <td className={`p-2.5 text-right ${detailFarmer.sisaTahunan.organik < 0 ? 'text-rose-400 font-black' : ''}`}>
                        {detailFarmer.sisaTahunan.organik}
                      </td>
                      <td className={`p-2.5 text-right ${detailFarmer.sisaTahunan.npkFormula < 0 ? 'text-rose-400 font-black' : ''}`}>
                        {detailFarmer.sisaTahunan.npkFormula}
                      </td>
                      <td className={`p-2.5 text-right font-black ${detailFarmer.sisaTahunan.total < 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
                        {detailFarmer.sisaTahunan.total}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            {/* Riwayat Transaksi Kartu Tani & i-Pubers */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
              {/* Kartu Tani Transactions */}
              <div className="border border-slate-200 rounded-2xl p-4 space-y-3 bg-slate-50/50">
                <div className="flex items-center justify-between">
                  <h5 className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                    <CreditCard className="w-4 h-4 text-blue-600" />
                    <span>Riwayat Transaksi Kartu Tani</span>
                  </h5>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800">
                    {detailFarmer.ktTransactions.length} Transaksi
                  </span>
                </div>

                {detailFarmer.ktTransactions.length === 0 ? (
                  <div className="text-center py-6 text-xs text-slate-400">
                    Belum ada riwayat transaksi Kartu Tani untuk petani ini.
                  </div>
                ) : (
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                    {detailFarmer.ktTransactions.map((tx, i) => (
                      <div key={i} className="p-2.5 bg-white border border-slate-200 rounded-xl text-xs space-y-1">
                        <div className="flex justify-between font-bold text-slate-800">
                          <span>{tx.tglTebus}</span>
                          <span className="text-blue-700">MT: {getMusimTanamFromDate(tx.tglTebus)}</span>
                        </div>
                        <div className="text-[11px] text-slate-600 font-medium">
                          Kios PPTS: <span className="font-bold text-slate-800">{resolveKiosName(tx.kodeKios, tx.namaKios)}</span>
                          {tx.kodeKios && <span className="text-slate-400 font-mono text-[10px] ml-1">({tx.kodeKios})</span>}
                        </div>
                        <div className="text-[11px] font-mono text-slate-700 flex flex-wrap gap-x-2 pt-1 border-t border-slate-100">
                          {tx.urea > 0 && <span>Urea: {tx.urea}Kg</span>}
                          {tx.npk > 0 && <span>NPK: {tx.npk}Kg</span>}
                          {tx.za > 0 && <span>ZA: {tx.za}Kg</span>}
                          {tx.sp36 > 0 && <span>SP36: {tx.sp36}Kg</span>}
                          {tx.organik > 0 && <span>Org: {tx.organik}Kg</span>}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* i-Pubers Transactions */}
              <div className="border border-slate-200 rounded-2xl p-4 space-y-3 bg-slate-50/50">
                <div className="flex items-center justify-between">
                  <h5 className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                    <QrCode className="w-4 h-4 text-teal-600" />
                    <span>Riwayat Transaksi i-Pubers</span>
                  </h5>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-teal-100 text-teal-800">
                    {detailFarmer.ipTransactions.length} Transaksi
                  </span>
                </div>

                {detailFarmer.ipTransactions.length === 0 ? (
                  <div className="text-center py-6 text-xs text-slate-400">
                    Belum ada riwayat transaksi i-Pubers untuk petani ini.
                  </div>
                ) : (
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                    {detailFarmer.ipTransactions.map((tx, i) => (
                      <div key={i} className="p-2.5 bg-white border border-slate-200 rounded-xl text-xs space-y-1">
                        <div className="flex justify-between font-bold text-slate-800">
                          <span>{tx.noTransaksi || tx.tglTebus}</span>
                          <span className="text-teal-700">MT: {getMusimTanamFromDate(tx.tglTebus)}</span>
                        </div>
                        <div className="text-[11px] text-slate-600 font-medium">
                          Komoditas: {tx.komoditas || '-'} &bull; Kios: <span className="font-bold text-slate-800">{resolveKiosName(tx.kodeKios, tx.namaKios)}</span>
                          {tx.kodeKios && <span className="text-slate-400 font-mono text-[10px] ml-1">({tx.kodeKios})</span>}
                        </div>
                        <div className="text-[11px] font-mono text-slate-700 flex flex-wrap gap-x-2 pt-1 border-t border-slate-100">
                          {tx.urea > 0 && <span>Urea: {tx.urea}Kg</span>}
                          {tx.npk > 0 && <span>NPK: {tx.npk}Kg</span>}
                          {tx.za > 0 && <span>ZA: {tx.za}Kg</span>}
                          {tx.sp36 > 0 && <span>SP36: {tx.sp36}Kg</span>}
                          {tx.organik > 0 && <span>Org: {tx.organik}Kg</span>}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="flex justify-end pt-2 border-t border-slate-100">
              <button
                onClick={() => setDetailFarmer(null)}
                className="px-5 py-2.5 bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold rounded-xl transition cursor-pointer"
              >
                Tutup Kartu Kendali
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
