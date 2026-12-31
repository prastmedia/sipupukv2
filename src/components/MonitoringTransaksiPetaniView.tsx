import React, { useState, useMemo, useEffect } from 'react';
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
import { resolvePoktanName, getPoktanCompositeKey, isPoktanNameMatch, lookupPoktanNameByCode } from '../utils/poktanUtils';
import { isValidNamaPoktan } from '../utils/erdkkHeaderUtils';
import {
  exportMonitoringTransaksiToExcel,
  exportMonitoringPoktanToExcel,
  exportMonitoringPPTSToExcel,
  MonitoringExportRow,
  MonitoringKiosExportRow,
  MonitoringPoktanExportRow,
  MonitoringPPTSExportRow,
} from '../utils/excelHandler';
import {
  computeKecamatanMonitoringData,
  FarmerMonitoringRow,
  FertilizerBreakdown,
  createEmptyBreakdown,
  sumBreakdowns,
  diffBreakdowns,
  checkExceeded,
  finalizeBreakdownTotal,
  getPoktanTransactionBreakdowns,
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
const normalizeMonitoringPoktanCode = (value?: string) =>
  String(value || '').normalize('NFKC').trim().toLocaleUpperCase('id-ID').replace(/\\s+/g, '');

const resolveMonitoringPoktanDisplayName = (
  rawName: string | undefined,
  kodePoktan: string | undefined,
  nik: string,
  sourceRecords: PetaniRecord[],
  context: { namaKios?: string; kodeKios?: string; kecamatan?: string; kabupaten?: string; desa?: string; kodeDesa?: string }
): string => {
  if (isValidNamaPoktan(rawName)) return String(rawName).trim();

  const code = normalizeMonitoringPoktanCode(kodePoktan);
  if (code) {
    const masterName = lookupPoktanNameByCode(code, sourceRecords, {
      kabupaten: context.kabupaten,
      kecamatan: context.kecamatan,
      kodeDesa: context.kodeDesa,
      kodeKios: context.kodeKios,
    });
    if (isValidNamaPoktan(masterName)) return masterName;
    const names = new Set(
      sourceRecords
        .filter((record) =>
          normalizeMonitoringPoktanCode(record.kodePoktan) === code &&
          isValidNamaPoktan(record.namaPoktan) &&
          (!context.kabupaten || !record.kabupaten || record.kabupaten.toLowerCase() === context.kabupaten.toLowerCase()) &&
          (!context.kecamatan || !record.kecamatan || record.kecamatan.toLowerCase() === context.kecamatan.toLowerCase())
        )
        .map((record) => String(record.namaPoktan).trim())
    );
    if (names.size === 1) return Array.from(names)[0];
  }

  const resolved = resolvePoktanName(nik, undefined, '', sourceRecords, context);
  return isValidNamaPoktan(resolved) ? resolved : 'Nama Poktan belum terpetakan';
};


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
  const [filterKecamatan, setFilterKecamatan] = useState(selectedKecamatan && selectedKecamatan.toUpperCase() !== 'ALL' ? selectedKecamatan : '');
  useEffect(() => {
    setFilterKecamatan(selectedKecamatan && selectedKecamatan.toUpperCase() !== 'ALL' ? selectedKecamatan : '');
  }, [selectedKecamatan]);
  const [filterDesa, setFilterDesa] = useState('');
  const [filterKios, setFilterKios] = useState('');
  const [filterPoktan, setFilterPoktan] = useState('');
  const [monitoringViewMode, setMonitoringViewMode] = useState<'per_petani' | 'rekap_ppts' | 'rekap_poktan'>('per_petani');
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 12;

  // Sorting & pagination state specifically for Tabel Rekap Kelompok Tani
  const [sortPoktanField, setSortPoktanField] = useState<
    'namaPoktan' | 'namaDesa' | 'namaPpts' | 'farmerCount' | 'alokasi' | 'kt' | 'ip' | 'tebus' | 'sisa' | 'status'
  >('namaPoktan');
  const [sortPoktanAsc, setSortPoktanAsc] = useState<boolean>(true);
  const [currentPoktanPage, setCurrentPoktanPage] = useState<number>(1);
  const poktanPageSize = 12;

  // Sorting & pagination state specifically for Tabel Rekap PPTS / Kios Pengecer
  const [sortPptsField, setSortPptsField] = useState<
    'namaKios' | 'kodeKios' | 'kecamatan' | 'statusErdkk' | 'nikErdkk' | 'nikBaru' | 'totalNik' | 'alokasi' | 'kt' | 'ip' | 'tebus' | 'sisa' | 'status'
  >('namaKios');
  const [sortPptsAsc, setSortPptsAsc] = useState<boolean>(true);
  const [currentPptsPage, setCurrentPptsPage] = useState<number>(1);
  const pptsPageSize = 12;

  // Selected farmer & initial Kios key for detail modal
  const [detailFarmerState, setDetailFarmerState] = useState<{
    farmer: FarmerMonitoringRow;
    initialKiosKey: string;
  } | null>(null);

  // Compute Monitoring Rows where each row = Composite Identity (NIK + Poktan + Desa + PPTS + Kecamatan)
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

  // Helper to get active metrics for a (NIK + Nama Pengecer) row respecting selectedBulan & selectedMT
  const getActiveRowMetrics = (row: FarmerMonitoringRow) => {
    if (selectedBulan) {
      const mEntry =
        row.monthlyBreakdowns.find((m) => m.bulan === selectedBulan) ||
        row.monthlyBreakdowns[0];
      const mtOfMonth = mEntry.musimTanam;
      let alok =
        mtOfMonth === 'MT1'
          ? row.alokasiMT1
          : mtOfMonth === 'MT2'
          ? row.alokasiMT2
          : row.alokasiMT3;
      if (row.isNonErdkkNewKiosWithSisa && alok.total === 0 && row.alokasiTahunan.total > 0 && (mEntry.tebus.total > 0 || (mtOfMonth === 'MT3' && row.alokasiMT3.total > 0))) {
        alok = row.alokasiTahunan;
      }
      const kt = mEntry.kt;
      const ip = mEntry.ip;
      const tebus = mEntry.tebus;
      const sisa = diffBreakdowns(alok, tebus);
      const chk = checkExceeded(alok, tebus);

      let status = chk.status;
      let isRedeemedViaSibling = false;
      let siblingRedeemedName = '';

      if (status === 'BELUM_TEBUS' && row.hasSiblingPoktanInSameKios) {
        const siblingWithTebusInMonth = row.kiosBreakdowns?.find(
          (s) =>
            s.rowKey !== row.rowKey &&
            isSameKios(s.kodeKios, s.namaKios, row.kodeKios, row.namaKios) &&
            (s.monthlyBreakdowns.find((sm) => sm.bulan === selectedBulan)?.tebus.total || 0) > 0
        );
        if (siblingWithTebusInMonth) {
          status = 'SESUAI';
          isRedeemedViaSibling = true;
          siblingRedeemedName = siblingWithTebusInMonth.poktanList[0] || 'Poktan Lain';
        }
      }

      return {
        alok,
        kt,
        ip,
        tebus,
        sisa,
        status,
        isRedeemedViaSibling,
        siblingRedeemedName,
        exceededList: chk.exceededList,
        ktTxCount: mEntry.ktTxCount,
        ipTxCount: mEntry.ipTxCount,
        activePeriodLabel: `Bulan ${selectedBulan} (${mtOfMonth})`,
      };
    }

    let alok =
      selectedMT === 'MT1'
        ? row.alokasiMT1
        : selectedMT === 'MT2'
        ? row.alokasiMT2
        : selectedMT === 'MT3'
        ? row.alokasiMT3
        : row.alokasiTahunan;
    if (row.isNonErdkkNewKiosWithSisa && selectedMT !== 'all' && alok.total === 0 && row.alokasiTahunan.total > 0) {
      if (
        (selectedMT === 'MT1' && row.tebusMT1.total > 0) ||
        (selectedMT === 'MT2' && row.tebusMT2.total > 0) ||
        (selectedMT === 'MT3')
      ) {
        alok = row.alokasiTahunan;
      }
    }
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
    let isRedeemedViaSibling = false;
    let siblingRedeemedName = '';

    if (selectedMT === 'MT1') {
      status = row.statusMT1;
      exceededList = row.exceededMT1List;
      if (status === 'SESUAI' && row.tebusMT1.total === 0 && row.hasSiblingPoktanInSameKios) {
        isRedeemedViaSibling = true;
        siblingRedeemedName = row.siblingPoktanRedeemedNames?.[0] || 'Poktan Lain';
      }
    } else if (selectedMT === 'MT2') {
      status = row.statusMT2;
      exceededList = row.exceededMT2List;
      if (status === 'SESUAI' && row.tebusMT2.total === 0 && row.hasSiblingPoktanInSameKios) {
        isRedeemedViaSibling = true;
        siblingRedeemedName = row.siblingPoktanRedeemedNames?.[0] || 'Poktan Lain';
      }
    } else if (selectedMT === 'MT3') {
      status = row.statusMT3;
      exceededList = row.exceededMT3List;
      if (status === 'SESUAI' && row.tebusMT3.total === 0 && row.hasSiblingPoktanInSameKios) {
        isRedeemedViaSibling = true;
        siblingRedeemedName = row.siblingPoktanRedeemedNames?.[0] || 'Poktan Lain';
      }
    } else {
      if (row.statusTahunan === 'MELEBIHI') {
        status = 'MELEBIHI';
        exceededList = row.exceededTahunanList;
      } else if (row.statusTahunan === 'SESUAI') {
        status = 'SESUAI';
        exceededList = [];
        if (row.tebusTahunan.total === 0 && row.hasSiblingPoktanInSameKios) {
          isRedeemedViaSibling = true;
          siblingRedeemedName = row.siblingPoktanRedeemedNames?.[0] || 'Poktan Lain';
        }
      } else {
        status = 'BELUM_TEBUS';
        exceededList = [];
      }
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
      isRedeemedViaSibling,
      siblingRedeemedName,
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

  // Aggregated summaries per Kelompok Tani (Poktan) segregated strictly by (Nama Poktan + Nama Desa + Nama PPTS + Kecamatan)
  const poktanSummaries = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        namaPoktan: string;
        namaDesa: string;
        kodeDesa: string;
        namaPpts: string;
        kodePpts: string;
        kecamatan: string;
        kabupaten: string;
        label: string;
        farmerCount: number;
        uniqueNiks: Set<string>;
        alokasi: FertilizerBreakdown;
        kt: FertilizerBreakdown;
        ip: FertilizerBreakdown;
        tebus: FertilizerBreakdown;
        sisa: FertilizerBreakdown;
        status: 'MELEBIHI' | 'SESUAI' | 'BELUM_TEBUS';
        exceededList: string[];
      }
    >();

    for (let i = 0; i < monitoringData.length; i++) {
      const r = monitoringData[i];
      const { alok, kt, ip, tebus, sisa } = getActiveRowMetrics(r);

      if (r.poktanDetails && r.poktanDetails.length > 0) {
        for (const pd of r.poktanDetails) {
          const p = resolveMonitoringPoktanDisplayName(pd.namaPoktan, pd.kodePoktan, r.ktp, records, {
            namaKios: r.namaKios,
            kodeKios: r.kodeKios,
            kecamatan: r.kecamatan,
            kabupaten: r.kabupaten,
            desa: pd.namaDesa || r.namaDesa,
            kodeDesa: pd.kodeDesa || r.kodeDesa,
          });
          if (!p || p === '-') continue;
          const pKey = `${getPoktanCompositeKey(p, pd.namaDesa || r.namaDesa, '', r.kecamatan)}::${pd.kodeDesa || r.kodeDesa || ''}`;
          let item = map.get(pKey);
          if (!item) {
            const desaLabel = pd.namaDesa && pd.namaDesa !== '-' ? `Desa ${pd.namaDesa}` : `Desa ${r.desa}`;
            const pptsLabel = r.namaKios && r.namaKios !== '-' ? `PPTS: ${r.namaKios}` : '';
            const labelParts = [p, desaLabel, pptsLabel].filter(Boolean);
            item = {
              key: pKey,
              namaPoktan: p,
              namaDesa: pd.namaDesa || r.namaDesa,
              kodeDesa: pd.kodeDesa || r.kodeDesa || '',
              namaPpts: r.namaKios,
              kodePpts: r.kodeKios,
              kecamatan: r.kecamatan,
              kabupaten: r.kabupaten,
              label: labelParts.join(' • '),
              farmerCount: 0,
              uniqueNiks: new Set<string>(),
              alokasi: createEmptyBreakdown(),
              kt: createEmptyBreakdown(),
              ip: createEmptyBreakdown(),
              tebus: createEmptyBreakdown(),
              sisa: createEmptyBreakdown(),
              status: 'BELUM_TEBUS',
              exceededList: [],
            };
            map.set(pKey, item);
          }
          item.farmerCount++;
          item.uniqueNiks.add(r.ktp);

          const pdAlok =
            selectedMT === 'MT1'
              ? pd.alokasiMT1
              : selectedMT === 'MT2'
              ? pd.alokasiMT2
              : selectedMT === 'MT3'
              ? pd.alokasiMT3
              : pd.alokasiTahunan;

          item.alokasi = sumBreakdowns(item.alokasi, pdAlok);
          // Atribusikan transaksi ke Poktan/Desa berdasarkan metadata transaksi,
          // bukan membagi transaksi secara proporsional terhadap alokasi.
          const { kt: pdKt, ip: pdIp } = getPoktanTransactionBreakdowns(
            r, pd, selectedBulan, selectedMT
          );
          const pdTebus = sumBreakdowns(pdKt, pdIp);
          const pdSisa = diffBreakdowns(pdAlok, pdTebus);

          item.kt = sumBreakdowns(item.kt, pdKt);
          item.ip = sumBreakdowns(item.ip, pdIp);
          item.tebus = sumBreakdowns(item.tebus, pdTebus);
          item.sisa = sumBreakdowns(item.sisa, pdSisa);
        }
      } else {
        const p = resolveMonitoringPoktanDisplayName(r.namaPoktan, '', r.ktp, records, {
          namaKios: r.namaKios,
          kodeKios: r.kodeKios,
          kecamatan: r.kecamatan,
          kabupaten: r.kabupaten,
          desa: r.namaDesa,
          kodeDesa: r.kodeDesa,
        });
        if (!p || p === '-') continue;

        const pKey = `${getPoktanCompositeKey(p, r.namaDesa || r.desa, '', r.kecamatan)}::${r.kodeDesa || ''}`;
        let item = map.get(pKey);
        if (!item) {
          const desaLabel = r.namaDesa && r.namaDesa !== '-' ? `Desa ${r.namaDesa}` : `Desa ${r.desa}`;
          const pptsLabel = r.namaKios && r.namaKios !== '-' ? `PPTS: ${r.namaKios}` : '';
          const labelParts = [p, desaLabel, pptsLabel].filter(Boolean);
          item = {
            key: pKey,
            namaPoktan: p,
            namaDesa: r.namaDesa || r.desa,
            kodeDesa: r.kodeDesa || '',
            namaPpts: r.namaKios,
            kodePpts: r.kodeKios,
            kecamatan: r.kecamatan,
            kabupaten: r.kabupaten,
            label: labelParts.join(' • '),
            farmerCount: 0,
            uniqueNiks: new Set<string>(),
            alokasi: createEmptyBreakdown(),
            kt: createEmptyBreakdown(),
            ip: createEmptyBreakdown(),
            tebus: createEmptyBreakdown(),
            sisa: createEmptyBreakdown(),
            status: 'BELUM_TEBUS',
            exceededList: [],
          };
          map.set(pKey, item);
        }

        item.farmerCount++;
        item.uniqueNiks.add(r.ktp);

        item.alokasi = sumBreakdowns(item.alokasi, alok);
        item.kt = sumBreakdowns(item.kt, kt);
        item.ip = sumBreakdowns(item.ip, ip);
        item.tebus = sumBreakdowns(item.tebus, tebus);
        item.sisa = sumBreakdowns(item.sisa, sisa);
      }
    }

    for (const item of map.values()) {
      finalizeBreakdownTotal(item.alokasi);
      finalizeBreakdownTotal(item.kt);
      finalizeBreakdownTotal(item.ip);
      finalizeBreakdownTotal(item.tebus);
      item.sisa = diffBreakdowns(item.alokasi, item.tebus);
      finalizeBreakdownTotal(item.sisa);
      const chk = checkExceeded(item.alokasi, item.tebus);
      item.status = chk.status;
      item.exceededList = chk.exceededList;
    }

    return map;
  }, [monitoringData, selectedMT, selectedBulan]);

  // Distinct Kecamatan, Desa, Kios Pengecer (PPTS) & Poktan options for filters
  const kecamatanOptions = useMemo(() => {
    const set = new Set<string>();
    for (let i = 0; i < monitoringData.length; i++) {
      const k = (monitoringData[i].kecamatan || '').trim();
      if (k && k !== '-') set.add(k);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [monitoringData]);

  const { desaOptions, kiosOptions, poktanOptions } = useMemo(() => {
    const desaMap = new Map<string, string>();
    const kiosMap = new Map<string, string>();

    for (let i = 0; i < monitoringData.length; i++) {
      const r = monitoringData[i];
      if (filterKecamatan && (r.kecamatan || '').toLowerCase() !== filterKecamatan.toLowerCase()) {
        continue;
      }
      const dName = (r.namaDesa && r.namaDesa !== '-' ? r.namaDesa : r.desa || '').trim();
      if (dName && dName !== '-') {
        const val = dName.toLowerCase();
        if (!desaMap.has(val)) {
          const code = r.kodeDesa && r.kodeDesa !== '-' && r.kodeDesa !== dName ? ` (${r.kodeDesa})` : '';
          desaMap.set(val, `Desa ${dName}${code}`);
        }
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

    const allPoktans = Array.from(poktanSummaries.values());
    const filteredPoktans = filterDesa
      ? allPoktans.filter(
          (p) =>
            (p.namaDesa && p.namaDesa.toLowerCase() === filterDesa.toLowerCase()) ||
            (p.kodeDesa && p.kodeDesa.toLowerCase() === filterDesa.toLowerCase())
        )
      : allPoktans;

    const pOptions = filteredPoktans
      .map((p) => ({
        key: p.key,
        namaPoktan: p.namaPoktan,
        namaDesa: p.namaDesa,
        kodeDesa: p.kodeDesa,
        namaPpts: p.namaPpts,
        kodePpts: p.kodePpts,
        kecamatan: p.kecamatan,
        label: `${p.namaPoktan} — Desa ${p.namaDesa}${p.kodeDesa && p.kodeDesa !== '-' ? ` (${p.kodeDesa})` : ''} — PPTS: ${p.namaPpts} — Kec. ${p.kecamatan} (${p.uniqueNiks.size} Petani)`,
        shortLabel: `${p.namaPoktan} (${p.namaDesa} - ${p.namaPpts})`,
        farmerCount: p.uniqueNiks.size,
      }))
      .sort((a, b) => a.namaPoktan.localeCompare(b.namaPoktan));

    return {
      desaOptions: Array.from(desaMap.entries()).sort((a, b) => a[1].localeCompare(b[1])),
      kiosOptions: Array.from(kiosMap.entries()).sort((a, b) => a[1].localeCompare(b[1])),
      poktanOptions: pOptions,
    };
  }, [monitoringData, poktanSummaries, filterDesa]);

  // Selected Poktan Object if filterPoktan is active
  const selectedPoktanObj = useMemo(() => {
    if (!filterPoktan) return null;
    return poktanSummaries.get(filterPoktan) || null;
  }, [filterPoktan, poktanSummaries]);

  // Filtered & Sorted Poktan summaries for the Tabel Rekap Poktan view
  const filteredPoktanSummaries = useMemo(() => {
    let list = Array.from(poktanSummaries.values());

    if (filterKecamatan) {
      const fKec = filterKecamatan.toLowerCase();
      list = list.filter((p) => (p.kecamatan || '').toLowerCase() === fKec);
    }

    if (filterDesa) {
      const fDesa = filterDesa.toLowerCase();
      list = list.filter(
        (p) =>
          (p.namaDesa && p.namaDesa.toLowerCase() === fDesa) ||
          (p.kodeDesa && p.kodeDesa.toLowerCase() === fDesa)
      );
    }

    if (filterPoktan) {
      list = list.filter((p) => p.key === filterPoktan);
    }

    if (filterKios) {
      list = list.filter((p) => {
        return monitoringData.some(
          (m) => (m.poktanKey === p.key || m.namaPoktan === p.namaPoktan) && m.kiosKey === filterKios
        );
      });
    }

    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase().trim();
      list = list.filter(
        (p) =>
          p.namaPoktan.toLowerCase().includes(q) ||
          p.namaDesa.toLowerCase().includes(q) ||
          p.kodeDesa.toLowerCase().includes(q) ||
          p.namaPpts.toLowerCase().includes(q) ||
          p.kodePpts.toLowerCase().includes(q) ||
          p.kecamatan.toLowerCase().includes(q)
      );
    }

    if (selectedStatus !== 'all') {
      if (selectedStatus === 'melebihi') list = list.filter((p) => p.status === 'MELEBIHI');
      else if (selectedStatus === 'sesuai') list = list.filter((p) => p.status === 'SESUAI');
      else if (selectedStatus === 'belum_tebus') list = list.filter((p) => p.status === 'BELUM_TEBUS');
    }

    // Sort
    list.sort((a, b) => {
      let diff = 0;
      if (sortPoktanField === 'namaPoktan') diff = a.namaPoktan.localeCompare(b.namaPoktan);
      else if (sortPoktanField === 'namaDesa') diff = a.namaDesa.localeCompare(b.namaDesa);
      else if (sortPoktanField === 'namaPpts') diff = a.namaPpts.localeCompare(b.namaPpts);
      else if (sortPoktanField === 'farmerCount') diff = a.uniqueNiks.size - b.uniqueNiks.size;
      else if (sortPoktanField === 'alokasi') diff = a.alokasi.total - b.alokasi.total;
      else if (sortPoktanField === 'kt') diff = a.kt.total - b.kt.total;
      else if (sortPoktanField === 'ip') diff = a.ip.total - b.ip.total;
      else if (sortPoktanField === 'tebus') diff = a.tebus.total - b.tebus.total;
      else if (sortPoktanField === 'sisa') diff = a.sisa.total - b.sisa.total;
      else if (sortPoktanField === 'status') diff = a.status.localeCompare(b.status);
      return sortPoktanAsc ? diff : -diff;
    });

    return list;
  }, [
    poktanSummaries,
    filterKecamatan,
    filterDesa,
    filterPoktan,
    filterKios,
    monitoringData,
    searchTerm,
    selectedStatus,
    sortPoktanField,
    sortPoktanAsc,
  ]);

  // Aggregated summaries per PPTS / Kios Pengecer
  const pptsSummaries = useMemo(() => {
    const map = new Map<
      string,
      {
        kiosKey: string;
        namaKios: string;
        kodeKios: string;
        kecamatan: string;
        kabupaten: string;
        statusKiosErdkk: string;
        nikErdkkSet: Set<string>;
        nikBaruSet: Set<string>;
        alokasi: FertilizerBreakdown;
        kt: FertilizerBreakdown;
        ip: FertilizerBreakdown;
        tebus: FertilizerBreakdown;
        sisa: FertilizerBreakdown;
        status: 'MELEBIHI' | 'SESUAI' | 'BELUM_TEBUS';
        exceededList: string[];
      }
    >();

    for (let i = 0; i < monitoringData.length; i++) {
      const r = monitoringData[i];
      const kKey = `${r.kabupaten}::${r.kecamatan}::${r.kiosKey || `${r.kodeKios}|${r.namaKios}`}`;
      const { alok, kt, ip, tebus, sisa } = getActiveRowMetrics(r);

      let item = map.get(kKey);
      if (!item) {
        const isErdkk = r.isRegisteredInErdkk;
        item = {
          kiosKey: kKey,
          namaKios: r.namaKios,
          kodeKios: r.kodeKios,
          kecamatan: r.kecamatan,
          kabupaten: r.kabupaten,
          statusKiosErdkk: isErdkk ? 'Pengecer Resmi e-RDKK' : 'Pengecer Baru (Non e-RDKK)',
          nikErdkkSet: new Set<string>(),
          nikBaruSet: new Set<string>(),
          alokasi: createEmptyBreakdown(),
          kt: createEmptyBreakdown(),
          ip: createEmptyBreakdown(),
          tebus: createEmptyBreakdown(),
          sisa: createEmptyBreakdown(),
          status: 'BELUM_TEBUS',
          exceededList: [],
        };
        map.set(kKey, item);
      }

      if (r.isRegisteredInErdkk) {
        item.nikErdkkSet.add(r.ktp);
      } else {
        item.nikBaruSet.add(r.ktp);
      }

      item.alokasi = sumBreakdowns(item.alokasi, alok);
      item.kt = sumBreakdowns(item.kt, kt);
      item.ip = sumBreakdowns(item.ip, ip);
      item.tebus = sumBreakdowns(item.tebus, tebus);
      item.sisa = sumBreakdowns(item.sisa, sisa);
    }

    for (const item of map.values()) {
      finalizeBreakdownTotal(item.alokasi);
      finalizeBreakdownTotal(item.kt);
      finalizeBreakdownTotal(item.ip);
      finalizeBreakdownTotal(item.tebus);
      item.sisa = diffBreakdowns(item.alokasi, item.tebus);
      finalizeBreakdownTotal(item.sisa);
      const chk = checkExceeded(item.alokasi, item.tebus);
      item.status = chk.status;
      item.exceededList = chk.exceededList;
    }

    return map;
  }, [monitoringData, selectedMT, selectedBulan]);

  // Filtered & Sorted PPTS summaries for the Tabel Rekap PPTS view
  const filteredPPTSSummaries = useMemo(() => {
    let list = Array.from(pptsSummaries.values());

    if (filterKecamatan) {
      const fKec = filterKecamatan.toLowerCase();
      list = list.filter((p) => (p.kecamatan || '').toLowerCase() === fKec);
    }

    if (filterKios) {
      list = list.filter((p) => p.kiosKey === filterKios);
    }

    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase().trim();
      list = list.filter(
        (p) =>
          p.namaKios.toLowerCase().includes(q) ||
          p.kodeKios.toLowerCase().includes(q) ||
          p.kecamatan.toLowerCase().includes(q)
      );
    }

    if (selectedStatus !== 'all') {
      if (selectedStatus === 'melebihi') list = list.filter((p) => p.status === 'MELEBIHI');
      else if (selectedStatus === 'sesuai') list = list.filter((p) => p.status === 'SESUAI');
      else if (selectedStatus === 'belum_tebus') list = list.filter((p) => p.status === 'BELUM_TEBUS');
    }

    list.sort((a, b) => {
      let diff = 0;
      const totalNikA = a.nikErdkkSet.size + a.nikBaruSet.size;
      const totalNikB = b.nikErdkkSet.size + b.nikBaruSet.size;

      if (sortPptsField === 'namaKios') diff = a.namaKios.localeCompare(b.namaKios);
      else if (sortPptsField === 'kodeKios') diff = a.kodeKios.localeCompare(b.kodeKios);
      else if (sortPptsField === 'kecamatan') diff = a.kecamatan.localeCompare(b.kecamatan);
      else if (sortPptsField === 'statusErdkk') diff = a.statusKiosErdkk.localeCompare(b.statusKiosErdkk);
      else if (sortPptsField === 'nikErdkk') diff = a.nikErdkkSet.size - b.nikErdkkSet.size;
      else if (sortPptsField === 'nikBaru') diff = a.nikBaruSet.size - b.nikBaruSet.size;
      else if (sortPptsField === 'totalNik') diff = totalNikA - totalNikB;
      else if (sortPptsField === 'alokasi') diff = a.alokasi.total - b.alokasi.total;
      else if (sortPptsField === 'kt') diff = a.kt.total - b.kt.total;
      else if (sortPptsField === 'ip') diff = a.ip.total - b.ip.total;
      else if (sortPptsField === 'tebus') diff = a.tebus.total - b.tebus.total;
      else if (sortPptsField === 'sisa') diff = a.sisa.total - b.sisa.total;
      else if (sortPptsField === 'status') diff = a.status.localeCompare(b.status);
      return sortPptsAsc ? diff : -diff;
    });

    return list;
  }, [
    pptsSummaries,
    filterKecamatan,
    filterKios,
    searchTerm,
    selectedStatus,
    sortPptsField,
    sortPptsAsc,
  ]);

  const totalPptsPages = Math.ceil(filteredPPTSSummaries.length / pptsPageSize) || 1;
  const paginatedPPTSSummaries = useMemo(() => {
    const start = (currentPptsPage - 1) * pptsPageSize;
    return filteredPPTSSummaries.slice(start, start + pptsPageSize);
  }, [filteredPPTSSummaries, currentPptsPage, pptsPageSize]);

  const handleSortPpts = (field: typeof sortPptsField) => {
    if (sortPptsField === field) {
      setSortPptsAsc(!sortPptsAsc);
    } else {
      setSortPptsField(field);
      setSortPptsAsc(true);
    }
    setCurrentPptsPage(1);
  };

  const renderSortPptsIcon = (field: typeof sortPptsField) => {
    if (sortPptsField !== field) {
      return <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 opacity-60 inline ml-1" />;
    }
    return sortPptsAsc ? (
      <ArrowUp className="w-3.5 h-3.5 text-purple-400 inline ml-1" />
    ) : (
      <ArrowDown className="w-3.5 h-3.5 text-purple-400 inline ml-1" />
    );
  };

  // Overall Kecamatan KPI and 7-Fertilizer Summary
  const overallStats = useMemo(() => {
    let overCountMT1 = 0;
    let overCountMT2 = 0;
    let overCountMT3 = 0;
    let overCountTotal = 0;
    let activeIdentitiesCount = 0;
    const uniqueNiksSet = new Set<string>();
    const uniqueNiksWithTebus = new Set<string>();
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
      if (m.tebus.total > 0 || m.isRedeemedViaSibling) {
        activeIdentitiesCount++;
        uniqueNiksWithTebus.add(row.ktp);
      }

      alokasiAll = sumBreakdowns(alokasiAll, m.alok);
      ktAll = sumBreakdowns(ktAll, m.kt);
      ipAll = sumBreakdowns(ipAll, m.ip);
      tebusAll = sumBreakdowns(tebusAll, m.tebus);
    }

    const sisaAll = diffBreakdowns(alokasiAll, tebusAll);
    const belumTebusNikCount = Math.max(0, uniqueNiksSet.size - uniqueNiksWithTebus.size);
    const belumTebusRowsCount = Math.max(0, monitoringData.length - activeIdentitiesCount);

    return {
      totalIdentities: monitoringData.length,
      totalUniqueNiks: uniqueNiksSet.size,
      overCountMT1,
      overCountMT2,
      overCountMT3,
      overCountTotal,
      activeIdentitiesCount,
      uniqueNiksWithTebusCount: uniqueNiksWithTebus.size,
      belumTebusCount: belumTebusNikCount,
      belumTebusRowsCount,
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
      // Kecamatan filter check
      if (filterKecamatan) {
        const fKec = filterKecamatan.toLowerCase();
        if ((row.kecamatan || '').toLowerCase() !== fKec) return false;
      }

      // Desa filter check
      if (filterDesa) {
        const fDesa = filterDesa.toLowerCase();
        const matchDesa =
          (row.namaDesa && row.namaDesa.toLowerCase() === fDesa) ||
          (row.kodeDesa && row.kodeDesa.toLowerCase() === fDesa) ||
          (row.desa && row.desa.toLowerCase().includes(fDesa));
        if (!matchDesa) return false;
      }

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

      if (filterPoktan) {
        const pObj = poktanSummaries.get(filterPoktan);
        const targetPoktanName = (pObj?.namaPoktan || filterPoktan).toLowerCase();
        const match =
          row.poktanKey === filterPoktan ||
          (row.poktanList && row.poktanList.some((pk) => isPoktanNameMatch(pk, targetPoktanName) || pk.toLowerCase().includes(targetPoktanName))) ||
          (row.poktanDetails && row.poktanDetails.some((pd) => isPoktanNameMatch(pd.namaPoktan, targetPoktanName) || pd.namaPoktan.toLowerCase().includes(targetPoktanName))) ||
          (pObj &&
            row.namaPoktan.toLowerCase().includes(targetPoktanName) &&
            (row.namaDesa.toLowerCase().includes(pObj.namaDesa.toLowerCase()) || row.kodeDesa === pObj.kodeDesa) &&
            row.namaKios.toLowerCase() === pObj.namaPpts.toLowerCase());
        if (!match) return false;
      }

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
    filterDesa,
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
  // Full filtered/sorted monitoring data for PDF export, matching the active MT/month selection.
  const monitoringPdfRows = useMemo(() => [
    ['No', 'NIK', 'Nama Petani', 'Nama Kios', 'Kode Kios', 'Kelompok Tani', 'Alokasi e-RDKK (Kg)', 'Tebus Kartu Tani (Kg)', 'Tebus i-Pubers (Kg)', 'Total Transaksi (Kg)', 'Sisa Kuota (Kg)', 'Status Monitoring'],
    ...sortedRows.map((row, index) => {
      const metrics = getActiveRowMetrics(row);
      return [
        index + 1, row.ktp, row.namaPetani, row.namaKios,
        row.kodeKios !== '-' ? row.kodeKios : 'Belum Ada Kode',
        (row.poktanList || []).join(', '),
        metrics.alok.total, metrics.kt.total, metrics.ip.total,
        metrics.tebus.total, metrics.sisa.total,
        metrics.status === 'BELUM_TEBUS' ? 'BELUM TEBUS' : metrics.status,
      ];
    }),
  ], [sortedRows, selectedMT, selectedBulan, getActiveRowMetrics]);


  // Pagination & Sorting for Poktan Summary Table
  const totalPoktanPages = Math.ceil(filteredPoktanSummaries.length / poktanPageSize) || 1;
  const paginatedPoktanSummaries = useMemo(() => {
    const start = (currentPoktanPage - 1) * poktanPageSize;
    return filteredPoktanSummaries.slice(start, start + poktanPageSize);
  }, [filteredPoktanSummaries, currentPoktanPage, poktanPageSize]);

  const handleSortPoktan = (field: typeof sortPoktanField) => {
    if (sortPoktanField === field) {
      setSortPoktanAsc(!sortPoktanAsc);
    } else {
      setSortPoktanField(field);
      setSortPoktanAsc(true);
    }
    setCurrentPoktanPage(1);
  };

  const renderSortPoktanIcon = (field: typeof sortPoktanField) => {
    if (sortPoktanField !== field) {
      return <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 opacity-60 inline ml-1" />;
    }
    return sortPoktanAsc ? (
      <ArrowUp className="w-3.5 h-3.5 text-teal-400 inline ml-1" />
    ) : (
      <ArrowDown className="w-3.5 h-3.5 text-teal-400 inline ml-1" />
    );
  };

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
        isRedeemedViaSibling,
        siblingRedeemedName,
      } = getActiveRowMetrics(r);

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
            ? isRedeemedViaSibling
              ? `SESUAI ALOKASI (Sudah Tebus di Poktan ${siblingRedeemedName})`
              : 'SESUAI ALOKASI'
            : 'BELUM TEBUS',
        keterangan: [
          r.isMultiKios
            ? `Multi-Kios (${r.kiosIndexForThisNik}/${r.totalKiosForThisNik}: ${r.namaKios} [${r.kodeKios}])`
            : `Kios: ${r.namaKios} (${r.kodeKios})`,
          r.isMultiPoktanInSameKios
            ? `Multi-Poktan PPTS (${r.poktanList.length} Poktan Diakumulasi: ${r.poktanDetails.map((pd) => `${pd.namaPoktan} [${formatKg(pd.alokasiTahunan.total)} Kg]`).join(', ')})`
            : '',
          isRedeemedViaSibling ? `Sudah tebus di Poktan ${siblingRedeemedName} pada PPTS ini` : '',
          ...exceededList,
        ]
          .filter(Boolean)
          .join(' | '),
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
            ? isRedeemedViaSibling
              ? `SESUAI ALOKASI (Sudah Tebus di Poktan ${siblingRedeemedName})`
              : 'SESUAI ALOKASI'
            : 'BELUM TEBUS',
        keterangan: [
          r.isMultiPoktanInSameKios
            ? `Multi-Poktan PPTS (${r.poktanList.length} Poktan: ${r.poktanDetails.map((pd) => `${pd.namaPoktan} [${formatKg(pd.alokasiTahunan.total)} Kg]`).join(', ')})`
            : '',
          isRedeemedViaSibling ? `Sudah tebus di Poktan ${siblingRedeemedName} pada PPTS ini` : '',
          ...exceededList,
        ]
          .filter(Boolean)
          .join(', '),
      });
    }

    const activeKecLabel = filterKecamatan || selectedKecamatan || 'Semua_Kecamatan';
    const filterInfoStr = `Kecamatan: ${activeKecLabel} | Desa: ${filterDesa || 'Semua'} | Poktan: ${filterPoktan ? selectedPoktanObj?.namaPoktan || filterPoktan : 'Semua'} | PPTS: ${filterKios || 'Semua'} | Status: ${selectedStatus}`;

    exportMonitoringTransaksiToExcel(
      rowsToExport,
      `Monitoring_NIK_Pengecer_Kec_${activeKecLabel}_${selectedBulan || selectedMT}.xlsx`,
      kiosRowsToExport,
      filterInfoStr
    );
  };

  const handleExportPoktanExcel = () => {
    const listToExport: MonitoringPoktanExportRow[] = filteredPoktanSummaries.map((p) => {
      const alok = p.alokasi;
      const kt = p.kt;
      const ip = p.ip;
      const tebus = p.tebus;
      const sisa = p.sisa;
      const persentase = alok.total > 0 ? (tebus.total / alok.total) * 100 : 0;
      return {
        namaPoktan: p.namaPoktan,
        kodeDesa: p.kodeDesa,
        namaDesa: p.namaDesa,
        namaPpts: p.namaPpts,
        kodePpts: p.kodePpts,
        kecamatan: p.kecamatan,
        kabupaten: p.kabupaten,
        periode: selectedBulan ? `Bulan ${selectedBulan}` : getMTLabel(selectedMT),
        jumlahPetani: p.uniqueNiks.size,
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
        totalTebus: tebus.total,
        tebusUrea: tebus.urea,
        tebusNpk: tebus.npk,
        tebusZa: tebus.za,
        tebusSp36: tebus.sp36,
        tebusOrganik: tebus.organik,
        tebusOrganikCair: tebus.organikCair,
        tebusNpkFormula: tebus.npkFormula,
        sisaUrea: sisa.urea,
        sisaNpk: sisa.npk,
        sisaZa: sisa.za,
        sisaSp36: sisa.sp36,
        sisaOrganik: sisa.organik,
        sisaOrganikCair: sisa.organikCair,
        sisaNpkFormula: sisa.npkFormula,
        sisaTotal: sisa.total,
        persentasePenyerapan: persentase,
        status:
          p.status === 'MELEBIHI'
            ? 'MELEBIHI ALOKASI'
            : p.status === 'SESUAI'
            ? 'SESUAI ALOKASI'
            : 'BELUM TEBUS',
      };
    });

    const activeKecLabel = filterKecamatan || selectedKecamatan || 'Semua_Kecamatan';
    const filterInfoStr = `Kecamatan: ${activeKecLabel} | Desa: ${filterDesa || 'Semua'} | Poktan: ${filterPoktan ? selectedPoktanObj?.namaPoktan || filterPoktan : 'Semua'} | PPTS: ${filterKios || 'Semua'} | Status: ${selectedStatus}`;

    exportMonitoringPoktanToExcel(
      listToExport,
      `Rekap_Per_Kelompok_Tani_Kec_${activeKecLabel}_${selectedBulan || selectedMT}.xlsx`,
      filterInfoStr
    );
  };

  const handleExportPptsExcel = () => {
    const listToExport: MonitoringPPTSExportRow[] = filteredPPTSSummaries.map((p) => {
      const alok = p.alokasi;
      const kt = p.kt;
      const ip = p.ip;
      const tebus = p.tebus;
      const sisa = p.sisa;
      const persentase = alok.total > 0 ? (tebus.total / alok.total) * 100 : 0;
      const totalNik = p.nikErdkkSet.size + p.nikBaruSet.size;

      return {
        kiosKey: p.kiosKey,
        namaKios: p.namaKios,
        kodeKios: p.kodeKios,
        kecamatan: p.kecamatan,
        statusKiosErdkk: p.statusKiosErdkk,
        jumlahNikErdkk: p.nikErdkkSet.size,
        jumlahNikBaru: p.nikBaruSet.size,
        totalNik,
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
        totalTebus: tebus.total,
        tebusUrea: tebus.urea,
        tebusNpk: tebus.npk,
        tebusZa: tebus.za,
        tebusSp36: tebus.sp36,
        tebusOrganik: tebus.organik,
        tebusOrganikCair: tebus.organikCair,
        tebusNpkFormula: tebus.npkFormula,
        sisaUrea: sisa.urea,
        sisaNpk: sisa.npk,
        sisaZa: sisa.za,
        sisaSp36: sisa.sp36,
        sisaOrganik: sisa.organik,
        sisaOrganikCair: sisa.organikCair,
        sisaNpkFormula: sisa.npkFormula,
        sisaTotal: sisa.total,
        persentasePenyerapan: persentase,
        status:
          p.status === 'MELEBIHI'
            ? 'MELEBIHI ALOKASI'
            : p.status === 'SESUAI'
            ? 'SESUAI ALOKASI'
            : 'BELUM TEBUS',
      };
    });

    const activeKecLabel = filterKecamatan || selectedKecamatan || 'Semua_Kecamatan';
    const filterInfoStr = `Kecamatan: ${activeKecLabel} | Kios: ${filterKios || 'Semua'} | Status: ${selectedStatus}`;

    exportMonitoringPPTSToExcel(
      listToExport,
      `Rekap_Per_PPTS_Pengecer_Kec_${activeKecLabel}_${selectedBulan || selectedMT}.xlsx`,
      filterInfoStr
    );
  };

  return (
    <div className="sipupuk-module sipupuk-monitoring-module space-y-6">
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
                Monitoring Alokasi e-RDKK vs Transaksi Petani (Acuan: NIK/KTP + Nama Kios Per Kecamatan)
              </span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Perhitungan alokasi, transaksi penebusan, dan sisa kuota petani murni dihitung dalam{' '}
              <strong className="text-slate-800">1 Kios dalam 1 Kecamatan</strong> per{' '}
              <strong className="text-purple-800">NIK/KTP + Nama Kios</strong> (tanpa akumulasi lintas kios).
              Riwayat transaksi di kios lain dapat dipantau secara rinci terpisah per masing-masing kios.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleExportExcel}
              className="px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold rounded-xl flex items-center gap-2 shadow-xs transition cursor-pointer"
              title="Ekspor Rincian Petani per NIK dan Kios ke Excel"
            >
              <Download className="w-4 h-4" />
              <span>Ekspor Rincian Petani (.xlsx)</span>
            </button>
            <button
              onClick={handleExportPptsExcel}
              className="px-3.5 py-2 bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold rounded-xl flex items-center gap-2 shadow-xs transition cursor-pointer"
              title="Ekspor Rekapitulasi Per PPTS / Kios Pengecer ke Excel"
            >
              <Download className="w-4 h-4" />
              <span>Ekspor Rekap Per PPTS (.xlsx)</span>
            </button>
            <button
              onClick={handleExportPoktanExcel}
              className="px-3.5 py-2 bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold rounded-xl flex items-center gap-2 shadow-xs transition cursor-pointer"
              title="Ekspor Rekapitulasi Per Kelompok Tani ke Excel"
            >
              <Download className="w-4 h-4" />
              <span>Ekspor Rekap Per Poktan (.xlsx)</span>
            </button>
          </div>
        </div>

        {/* View Mode Toggle: Per Petani vs Rekapitulasi Per PPTS vs Rekapitulasi Per Kelompok Tani */}
        <div className="flex flex-col gap-2 p-2 bg-slate-50 rounded-xl border border-slate-200">
          <div className="sipupuk-subtabs">
            <button
              onClick={() => {
                setMonitoringViewMode('per_petani');
                setCurrentPage(1);
              }}
              className={`px-4 py-2 rounded-xl text-xs font-black transition cursor-pointer flex items-center gap-2 whitespace-nowrap ${
                monitoringViewMode === 'per_petani'
                  ? 'bg-white text-emerald-950 shadow-sm ring-1 ring-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="w-4 h-4 text-emerald-600" />
              <span>Rincian Petani ({filteredRows.length})</span>
            </button>
            <button
              onClick={() => {
                setMonitoringViewMode('rekap_ppts');
                setCurrentPptsPage(1);
              }}
              className={`px-4 py-2 rounded-xl text-xs font-black transition cursor-pointer flex items-center gap-2 whitespace-nowrap ${
                monitoringViewMode === 'rekap_ppts'
                  ? 'bg-white text-purple-950 shadow-sm ring-1 ring-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Store className="w-4 h-4 text-purple-600" />
              <span>Rekap Kios ({filteredPPTSSummaries.length})</span>
            </button>
            <button
              onClick={() => {
                setMonitoringViewMode('rekap_poktan');
                setCurrentPoktanPage(1);
              }}
              className={`px-4 py-2 rounded-xl text-xs font-black transition cursor-pointer flex items-center gap-2 whitespace-nowrap ${
                monitoringViewMode === 'rekap_poktan'
                  ? 'bg-white text-teal-950 shadow-sm ring-1 ring-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Layers className="w-4 h-4 text-teal-600" />
              <span>Rekap Poktan ({filteredPoktanSummaries.length})</span>
            </button>
          </div>
          <span className="text-[10px] text-slate-500 px-1 font-medium">
            {monitoringViewMode === 'rekap_poktan'
              ? 'Dipilah mengacu: NIK + Poktan + Desa (cek kode desa) + PPTS + Kec'
              : monitoringViewMode === 'rekap_ppts'
              ? 'Dipilah mengacu: PPTS / Kios Pengecer Resmi vs Pengecer Baru (Non e-RDKK)'
              : 'Tampilan rincian identitas per (NIK + Poktan + Desa + PPTS)'}
          </span>
        </div>

        {/* Musim Tanam Sub-tabs & Bulan Selector */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="sipupuk-subtabs">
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
              <span>1 Tahun</span>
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
              <span>MT 1</span>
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
              <span>MT 2</span>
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
              <span>MT 3</span>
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
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-7 gap-3">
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
              placeholder="Cari NIK, Pengecer, Poktan..."
              className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-medium focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          {/* Filter Kecamatan */}
          <div>
            <select
              value={filterKecamatan}
              onChange={(e) => {
                const newKec = e.target.value;
                setFilterKecamatan(newKec);
                setFilterDesa('');
                setFilterPoktan('');
                setCurrentPage(1);
                setCurrentPoktanPage(1);
              }}
              className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-700"
              title="Filter Berdasarkan Kecamatan"
            >
              <option value="">Semua Kecamatan ({kecamatanOptions.length})</option>
              {kecamatanOptions.map((kec) => (
                <option key={kec} value={kec}>
                  Kec. {kec}
                </option>
              ))}
            </select>
          </div>

          {/* Filter Desa */}
          <div>
            <select
              value={filterDesa}
              onChange={(e) => {
                const newDesa = e.target.value;
                setFilterDesa(newDesa);
                setCurrentPage(1);
                setCurrentPoktanPage(1);
                if (newDesa && filterPoktan) {
                  const pObj = poktanSummaries.get(filterPoktan);
                  if (
                    pObj &&
                    pObj.namaDesa.toLowerCase() !== newDesa.toLowerCase() &&
                    pObj.kodeDesa.toLowerCase() !== newDesa.toLowerCase()
                  ) {
                    setFilterPoktan('');
                  }
                }
              }}
              className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-700"
              title="Filter Berdasarkan Desa di Kecamatan Ini"
            >
              <option value="">Semua Desa ({desaOptions.length})</option>
              {desaOptions.map(([val, label]) => (
                <option key={val} value={val}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          {/* Poktan Filter (List Muncul Sesuai Desa Terpilih) */}
          <div>
            <select
              value={filterPoktan}
              onChange={(e) => {
                setFilterPoktan(e.target.value);
                setCurrentPage(1);
                setCurrentPoktanPage(1);
              }}
              className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-700"
              title={
                filterDesa
                  ? `Kelompok Tani di ${desaOptions.find(([v]) => v === filterDesa)?.[1] || filterDesa}`
                  : 'Semua Kelompok Tani'
              }
            >
              <option value="">
                {filterDesa
                  ? `Semua Poktan di Desa Ini (${poktanOptions.length})`
                  : `Semua Kelompok Tani (${poktanOptions.length})`}
              </option>
              {poktanOptions.map((pok) => (
                <option key={pok.key} value={pok.key}>
                  {pok.label}
                </option>
              ))}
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
              <option value="">Semua Kios PPTS ({kiosOptions.length})</option>
              {kiosOptions.map(([kKey, label]) => (
                <option key={kKey} value={kKey}>
                  {label}
                </option>
              ))}
            </select>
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
              <option value="melebihi">🔴 Melebihi Alokasi</option>
              <option value="sesuai">🟢 Sesuai Alokasi</option>
              <option value="belum_tebus">⚪ Belum Ada Tebus</option>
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
              <option value="all">Semua Identitas Kios</option>
              <option value="multi_kios">
                🟣 NIK di &gt;1 Kios [{overallStats.multiKiosNiksCount}]
              </option>
              <option value="multi_erdkk">🟠 e-RDKK &gt;1 Baris</option>
              <option value="cross_kios">⚠️ Kios Non e-RDKK</option>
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
            {filterDesa && (
              <span className="ml-2 px-2 py-0.5 rounded-lg bg-teal-100 text-teal-900 font-bold">
                {desaOptions.find(([v]) => v === filterDesa)?.[1] || `Desa: ${filterDesa}`}
              </span>
            )}
            {filterKios && (
              <span className="ml-2 px-2 py-0.5 rounded-lg bg-purple-100 text-purple-900 font-bold">
                Kios: {kiosOptions.find(([k]) => k === filterKios)?.[1] || filterKios}
              </span>
            )}
            {filterPoktan && selectedPoktanObj && (
              <span className="ml-2 px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-950 font-bold">
                Poktan: {selectedPoktanObj.namaPoktan} ({selectedPoktanObj.namaDesa})
              </span>
            )}
          </div>
          {(selectedStatus !== 'all' ||
            multiKiosFilter !== 'all' ||
            filterDesa ||
            filterKios ||
            filterPoktan ||
            searchTerm ||
            selectedBulan ||
            selectedMT !== 'all') && (
            <button
              onClick={() => {
                setSelectedStatus('all');
                setMultiKiosFilter('all');
                setFilterDesa('');
                setFilterKios('');
                setFilterPoktan('');
                setSearchTerm('');
                setSelectedBulan('');
                setSelectedMT('all');
                setCurrentPage(1);
                setCurrentPoktanPage(1);
              }}
              className="font-bold text-rose-600 hover:text-rose-700 underline cursor-pointer"
            >
              Reset Semua Filter
            </button>
          )}
        </div>

        {/* Banner Informative untuk Kelompok Tani Terpilih */}
        {selectedPoktanObj && (
          <div className="bg-gradient-to-r from-emerald-50 via-teal-50 to-blue-50 border border-emerald-300 rounded-2xl p-4 sm:p-5 shadow-xs transition">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-600 text-white uppercase tracking-wider">
                    Kelompok Tani Terpilih
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-teal-100 text-teal-800 border border-teal-300 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5 text-teal-600" />
                    Tersaring Akurat (NIK + Poktan + Desa + PPTS + Kec)
                  </span>
                </div>
                <h3 className="text-base sm:text-lg font-black text-slate-900">
                  {selectedPoktanObj.namaPoktan}
                </h3>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-700">
                  <span>
                    Desa: <strong className="text-slate-900">{selectedPoktanObj.namaDesa}</strong>{' '}
                    {selectedPoktanObj.kodeDesa && selectedPoktanObj.kodeDesa !== '-'
                      ? `(Kode: ${selectedPoktanObj.kodeDesa})`
                      : ''}
                  </span>
                  <span className="text-slate-300">&bull;</span>
                  <span>
                    PPTS / Kios: <strong className="text-slate-900">{selectedPoktanObj.namaPpts}</strong>{' '}
                    {selectedPoktanObj.kodePpts && selectedPoktanObj.kodePpts !== '-'
                      ? `(Kode: ${selectedPoktanObj.kodePpts})`
                      : ''}
                  </span>
                  <span className="text-slate-300">&bull;</span>
                  <span>
                    Kecamatan: <strong className="text-slate-900">{selectedPoktanObj.kecamatan}</strong>
                  </span>
                  <span className="text-slate-300">&bull;</span>
                  <span>
                    Petani:{' '}
                    <strong className="text-emerald-800 font-extrabold">
                      {selectedPoktanObj.uniqueNiks.size} NIK
                    </strong>{' '}
                    ({selectedPoktanObj.farmerCount} Baris Identitas)
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => setFilterPoktan('')}
                  className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold rounded-xl border border-slate-300 shadow-xs cursor-pointer transition"
                >
                  Tampilkan Semua Poktan
                </button>
              </div>
            </div>

            {/* Quick 4-box metrics for selected poktan */}
            <div className="mt-4 pt-3 border-t border-emerald-200/80 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="bg-white/80 rounded-xl p-2.5 border border-emerald-200">
                <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">
                  Total Alokasi
                </span>
                <div className="text-sm font-black text-emerald-950 mt-0.5">
                  {formatKg(selectedPoktanObj.alokasi.total)} Kg
                </div>
                <div className="text-[10px] text-slate-500 leading-tight">
                  {renderFertilizerMiniSummary(selectedPoktanObj.alokasi)}
                </div>
              </div>
              <div className="bg-white/80 rounded-xl p-2.5 border border-blue-200">
                <span className="text-[10px] text-blue-700 font-bold uppercase tracking-wider">
                  Tebus Kartu Tani
                </span>
                <div className="text-sm font-black text-blue-900 mt-0.5">
                  {formatKg(selectedPoktanObj.kt.total)} Kg
                </div>
                <div className="text-[10px] text-blue-600 leading-tight">
                  {renderFertilizerMiniSummary(selectedPoktanObj.kt)}
                </div>
              </div>
              <div className="bg-white/80 rounded-xl p-2.5 border border-teal-200">
                <span className="text-[10px] text-teal-700 font-bold uppercase tracking-wider">
                  Tebus i-Pubers
                </span>
                <div className="text-sm font-black text-teal-900 mt-0.5">
                  {formatKg(selectedPoktanObj.ip.total)} Kg
                </div>
                <div className="text-[10px] text-teal-600 leading-tight">
                  {renderFertilizerMiniSummary(selectedPoktanObj.ip)}
                </div>
              </div>
              <div className="bg-white/80 rounded-xl p-2.5 border border-amber-200">
                <span className="text-[10px] text-amber-700 font-bold uppercase tracking-wider">
                  Sisa Kuota Poktan
                </span>
                <div
                  className={`text-sm font-black mt-0.5 ${
                    selectedPoktanObj.sisa.total < 0 ? 'text-rose-700' : 'text-slate-900'
                  }`}
                >
                  {formatKg(selectedPoktanObj.sisa.total)} Kg
                </div>
                <div className="text-[10px] text-slate-500 leading-tight">
                  {renderFertilizerMiniSummary(selectedPoktanObj.sisa)}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Monitoring Main Table: View Mode Conditional */}
        {monitoringViewMode === 'rekap_poktan' ? (
          <div className="space-y-4">
            <div className="overflow-x-auto rounded-2xl border border-slate-200">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-slate-800 text-white font-bold uppercase border-b border-slate-700">
                  <tr>
                    <th className="p-3 text-center">No</th>
                    <th
                      onClick={() => handleSortPoktan('namaPoktan')}
                      className="p-3 cursor-pointer hover:bg-slate-700/60 transition"
                    >
                      Kelompok Tani (Poktan) {renderSortPoktanIcon('namaPoktan')}
                    </th>
                    <th
                      onClick={() => handleSortPoktan('namaDesa')}
                      className="p-3 cursor-pointer hover:bg-slate-700/60 transition"
                    >
                      Desa (Cek Kode Desa) {renderSortPoktanIcon('namaDesa')}
                    </th>
                    <th
                      onClick={() => handleSortPoktan('namaPpts')}
                      className="p-3 cursor-pointer hover:bg-slate-700/60 transition"
                    >
                      PPTS / Pengecer Resmi {renderSortPoktanIcon('namaPpts')}
                    </th>
                    <th className="p-3">Kecamatan</th>
                    <th
                      onClick={() => handleSortPoktan('farmerCount')}
                      className="p-3 text-center cursor-pointer hover:bg-slate-700/60 transition"
                    >
                      Petani (NIK) {renderSortPoktanIcon('farmerCount')}
                    </th>
                    <th
                      onClick={() => handleSortPoktan('alokasi')}
                      className="p-3 text-right bg-slate-900 text-emerald-300 cursor-pointer hover:bg-slate-950 transition"
                    >
                      Alokasi ({selectedBulan || (selectedMT !== 'all' ? selectedMT : '1 Thn')}){' '}
                      {renderSortPoktanIcon('alokasi')}
                    </th>
                    <th
                      onClick={() => handleSortPoktan('kt')}
                      className="p-3 text-right text-blue-300 cursor-pointer hover:bg-slate-700/60 transition"
                    >
                      Tebus KT {renderSortPoktanIcon('kt')}
                    </th>
                    <th
                      onClick={() => handleSortPoktan('ip')}
                      className="p-3 text-right text-teal-300 cursor-pointer hover:bg-slate-700/60 transition"
                    >
                      Tebus i-Pubers {renderSortPoktanIcon('ip')}
                    </th>
                    <th
                      onClick={() => handleSortPoktan('tebus')}
                      className="p-3 text-right bg-slate-900 text-amber-300 font-extrabold cursor-pointer hover:bg-slate-950 transition"
                    >
                      Total Realisasi {renderSortPoktanIcon('tebus')}
                    </th>
                    <th
                      onClick={() => handleSortPoktan('sisa')}
                      className="p-3 text-right cursor-pointer hover:bg-slate-700/60 transition"
                    >
                      Sisa Kuota Poktan {renderSortPoktanIcon('sisa')}
                    </th>
                    <th
                      onClick={() => handleSortPoktan('status')}
                      className="p-3 text-center cursor-pointer hover:bg-slate-700/60 transition"
                    >
                      Status Kuota {renderSortPoktanIcon('status')}
                    </th>
                    <th className="p-3 text-center">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {paginatedPoktanSummaries.length === 0 ? (
                    <tr>
                      <td colSpan={13} className="p-8 text-center text-slate-400">
                        Tidak ditemukan data Kelompok Tani yang sesuai dengan filter.
                      </td>
                    </tr>
                  ) : (
                    paginatedPoktanSummaries.map((pok, idx) => {
                      const globalIdx = (currentPoktanPage - 1) * poktanPageSize + idx + 1;
                      const isOver = pok.status === 'MELEBIHI';
                      const isFiltered = filterPoktan === pok.key;

                      return (
                        <tr
                          key={pok.key}
                          className={`hover:bg-slate-50 transition ${
                            isFiltered
                              ? 'bg-emerald-50/70 ring-1 ring-emerald-300'
                              : isOver
                              ? 'bg-rose-50/40'
                              : ''
                          }`}
                        >
                          <td className="p-3 text-center font-mono text-slate-400">{globalIdx}</td>

                          {/* Kelompok Tani */}
                          <td className="p-3">
                            <div className="font-black text-slate-900 text-xs flex items-center gap-1.5">
                              <span>{pok.namaPoktan}</span>
                              {isFiltered && (
                                <span className="px-1.5 py-0.2 rounded text-[9px] font-black bg-emerald-600 text-white">
                                  Aktif
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                              {pok.farmerCount} Baris / {pok.uniqueNiks.size} NIK Terpilah
                            </div>
                          </td>

                          {/* Desa (Cek Kode Desa) */}
                          <td className="p-3">
                            <div className="font-bold text-slate-800 text-xs">
                              {pok.namaDesa}
                            </div>
                            <div className="text-[10px] text-slate-500 font-mono">
                              Kode: {pok.kodeDesa && pok.kodeDesa !== '-' ? pok.kodeDesa : '-'}
                            </div>
                          </td>

                          {/* PPTS / Kios */}
                          <td className="p-3">
                            <div className="font-extrabold text-purple-950 flex items-center gap-1 text-xs">
                              <Store className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                              <span>{pok.namaPpts}</span>
                            </div>
                            <div className="text-[10px] text-purple-700 font-mono">
                              Kode: {pok.kodePpts && pok.kodePpts !== '-' ? pok.kodePpts : '-'}
                            </div>
                          </td>

                          {/* Kecamatan */}
                          <td className="p-3">
                            <span className="font-medium text-slate-700">{pok.kecamatan}</span>
                          </td>

                          {/* Petani (NIK) */}
                          <td className="p-3 text-center">
                            <span className="px-2 py-1 rounded-lg text-xs font-black bg-emerald-100 text-emerald-950 border border-emerald-300">
                              {pok.uniqueNiks.size} NIK
                            </span>
                            <div className="text-[10px] text-slate-400 mt-1">{pok.farmerCount} Baris Identitas</div>
                          </td>

                          {/* Alokasi e-RDKK */}
                          <td className="p-3 text-right bg-slate-50/50">
                            <div className="font-black text-emerald-950 text-[13px]">
                              {formatKg(pok.alokasi.total)} Kg
                            </div>
                            <div className="text-[10px] text-slate-500 leading-tight max-w-[190px] ml-auto">
                              {renderFertilizerMiniSummary(pok.alokasi)}
                            </div>
                          </td>

                          {/* Tebus Kartu Tani */}
                          <td className="p-3 text-right">
                            <div className="font-bold text-blue-700">{formatKg(pok.kt.total)} Kg</div>
                            <div className="text-[10px] text-blue-600 leading-tight max-w-[170px] ml-auto">
                              {renderFertilizerMiniSummary(pok.kt)}
                            </div>
                          </td>

                          {/* Tebus i-Pubers */}
                          <td className="p-3 text-right">
                            <div className="font-bold text-teal-700">{formatKg(pok.ip.total)} Kg</div>
                            <div className="text-[10px] text-teal-600 leading-tight max-w-[170px] ml-auto">
                              {renderFertilizerMiniSummary(pok.ip)}
                            </div>
                          </td>

                          {/* Total Realisasi Penebusan */}
                          <td className="p-3 text-right bg-slate-50/80 font-bold">
                            <div
                              className={`font-black text-[13px] ${
                                isOver ? 'text-rose-700' : 'text-slate-900'
                              }`}
                            >
                              {formatKg(pok.tebus.total)} Kg
                            </div>
                            <div className="text-[10px] text-slate-500 leading-tight max-w-[190px] ml-auto">
                              {renderFertilizerMiniSummary(pok.tebus)}
                            </div>
                          </td>

                          {/* Sisa Kuota Poktan */}
                          <td className="p-3 text-right">
                            <div
                              className={`font-black text-[13px] ${
                                pok.sisa.total < 0 ? 'text-rose-600' : 'text-emerald-700'
                              }`}
                            >
                              {pok.sisa.total < 0
                                ? `-${formatKg(Math.abs(pok.sisa.total))}`
                                : `${formatKg(pok.sisa.total)}`}{' '}
                              Kg
                            </div>
                            <div className="text-[10px] text-slate-500 leading-tight max-w-[170px] ml-auto">
                              {renderFertilizerMiniSummary(pok.sisa)}
                            </div>
                          </td>

                          {/* Status Kuota */}
                          <td className="p-3 text-center">
                            {pok.status === 'MELEBIHI' ? (
                              <div className="inline-flex flex-col items-center">
                                <span className="px-2.5 py-1 rounded-full text-[10px] font-black bg-rose-600 text-white shadow-xs flex items-center gap-1">
                                  <AlertTriangle className="w-3 h-3" />
                                  <span>Melebihi Kuota</span>
                                </span>
                                {pok.exceededList.length > 0 && (
                                  <span className="text-[9px] text-rose-600 font-bold mt-0.5">
                                    {pok.exceededList.join(', ')}
                                  </span>
                                )}
                              </div>
                            ) : pok.status === 'SESUAI' ? (
                              <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300 inline-flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                <span>Sesuai Kuota</span>
                              </span>
                            ) : (
                              <span className="px-2.5 py-1 rounded-full text-[10px] font-medium bg-slate-100 text-slate-500 border border-slate-200">
                                Belum Ada Tebus
                              </span>
                            )}
                          </td>

                          {/* Aksi: Filter ke Rincian Petani */}
                          <td className="p-3 text-center">
                            <button
                              onClick={() => {
                                setFilterPoktan(pok.key);
                                setMonitoringViewMode('per_petani');
                                setCurrentPage(1);
                              }}
                              className="px-2.5 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold transition flex items-center gap-1 mx-auto cursor-pointer shadow-xs"
                              title="Tampilkan daftar seluruh petani untuk Kelompok Tani ini"
                            >
                              <Users className="w-3.5 h-3.5" />
                              <span>Petani ({pok.uniqueNiks.size})</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination for Poktan Summary Table */}
            {totalPoktanPages > 1 && (
              <div className="flex items-center justify-between pt-2">
                <div className="text-xs text-slate-500 font-medium">
                  Halaman {currentPoktanPage} dari {totalPoktanPages} ({filteredPoktanSummaries.length} Poktan)
                </div>
                <div className="flex items-center gap-1">
                  <button
                    disabled={currentPoktanPage === 1}
                    onClick={() => setCurrentPoktanPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-xs font-bold rounded-lg cursor-pointer transition"
                  >
                    Sebelumnya
                  </button>
                  {Array.from({ length: totalPoktanPages }).map((_, i) => {
                    const pageNum = i + 1;
                    if (
                      pageNum === 1 ||
                      pageNum === totalPoktanPages ||
                      (pageNum >= currentPoktanPage - 1 && pageNum <= currentPoktanPage + 1)
                    ) {
                      return (
                        <button
                          key={pageNum}
                          onClick={() => setCurrentPoktanPage(pageNum)}
                          className={`w-8 h-8 rounded-lg text-xs font-bold transition cursor-pointer ${
                            currentPoktanPage === pageNum
                              ? 'bg-teal-700 text-white'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                          }`}
                        >
                          {pageNum}
                        </button>
                      );
                    }
                    if (pageNum === currentPoktanPage - 2 || pageNum === currentPoktanPage + 2) {
                      return (
                        <span key={pageNum} className="px-1 text-slate-400">
                          ...
                        </span>
                      );
                    }
                    return null;
                  })}
                  <button
                    disabled={currentPoktanPage === totalPoktanPages}
                    onClick={() => setCurrentPoktanPage((p) => Math.min(totalPoktanPages, p + 1))}
                    className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-xs font-bold rounded-lg cursor-pointer transition"
                  >
                    Selanjutnya
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : monitoringViewMode === 'rekap_ppts' ? (
          <div className="space-y-4">
            <div className="overflow-x-auto rounded-2xl border border-slate-200">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-slate-800 text-white font-bold uppercase border-b border-slate-700">
                  <tr>
                    <th className="p-3 text-center">No</th>
                    <th
                      onClick={() => handleSortPpts('namaKios')}
                      className="p-3 cursor-pointer hover:bg-slate-700/60 transition"
                    >
                      PPTS / Kios Pengecer {renderSortPptsIcon('namaKios')}
                    </th>
                    <th
                      onClick={() => handleSortPpts('statusErdkk')}
                      className="p-3 cursor-pointer hover:bg-slate-700/60 transition"
                    >
                      Status Registrasi e-RDKK {renderSortPptsIcon('statusErdkk')}
                    </th>
                    <th
                      onClick={() => handleSortPpts('kecamatan')}
                      className="p-3 cursor-pointer hover:bg-slate-700/60 transition"
                    >
                      Kecamatan {renderSortPptsIcon('kecamatan')}
                    </th>
                    <th
                      onClick={() => handleSortPpts('totalNik')}
                      className="p-3 text-center cursor-pointer hover:bg-slate-700/60 transition"
                    >
                      Petani Terlayani (NIK) {renderSortPptsIcon('totalNik')}
                    </th>
                    <th
                      onClick={() => handleSortPpts('alokasi')}
                      className="p-3 text-right bg-slate-900 text-emerald-300 cursor-pointer hover:bg-slate-950 transition"
                    >
                      Total Alokasi Kios ({selectedBulan || (selectedMT !== 'all' ? selectedMT : '1 Thn')}){' '}
                      {renderSortPptsIcon('alokasi')}
                    </th>
                    <th
                      onClick={() => handleSortPpts('kt')}
                      className="p-3 text-right text-blue-300 cursor-pointer hover:bg-slate-700/60 transition"
                    >
                      Tebus KT {renderSortPptsIcon('kt')}
                    </th>
                    <th
                      onClick={() => handleSortPpts('ip')}
                      className="p-3 text-right text-teal-300 cursor-pointer hover:bg-slate-700/60 transition"
                    >
                      Tebus i-Pubers {renderSortPptsIcon('ip')}
                    </th>
                    <th
                      onClick={() => handleSortPpts('tebus')}
                      className="p-3 text-right bg-slate-900 text-amber-300 font-extrabold cursor-pointer hover:bg-slate-950 transition"
                    >
                      Total Realisasi Kios {renderSortPptsIcon('tebus')}
                    </th>
                    <th
                      onClick={() => handleSortPpts('sisa')}
                      className="p-3 text-right cursor-pointer hover:bg-slate-700/60 transition"
                    >
                      Sisa Kuota Kios {renderSortPptsIcon('sisa')}
                    </th>
                    <th
                      onClick={() => handleSortPpts('status')}
                      className="p-3 text-center cursor-pointer hover:bg-slate-700/60 transition"
                    >
                      Status Kuota {renderSortPptsIcon('status')}
                    </th>
                    <th className="p-3 text-center">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {paginatedPPTSSummaries.length === 0 ? (
                    <tr>
                      <td colSpan={12} className="p-8 text-center text-slate-400">
                        Tidak ditemukan data Kios PPTS / Pengecer yang sesuai dengan filter.
                      </td>
                    </tr>
                  ) : (
                    paginatedPPTSSummaries.map((ppts, idx) => {
                      const globalIdx = (currentPptsPage - 1) * pptsPageSize + idx + 1;
                      const isOver = ppts.status === 'MELEBIHI';
                      const isFiltered = filterKios === ppts.kiosKey;
                      const totalNik = ppts.nikErdkkSet.size + ppts.nikBaruSet.size;
                      const isNonErdkkKios = ppts.nikErdkkSet.size === 0 && ppts.nikBaruSet.size > 0;

                      return (
                        <tr
                          key={ppts.kiosKey}
                          className={`hover:bg-slate-50 transition ${
                            isFiltered
                              ? 'bg-purple-50/70 ring-1 ring-purple-300'
                              : isOver
                              ? 'bg-rose-50/40'
                              : ''
                          }`}
                        >
                          <td className="p-3 text-center font-mono text-slate-400">{globalIdx}</td>

                          {/* PPTS / Kios Pengecer */}
                          <td className="p-3">
                            <div className="font-extrabold text-purple-950 flex items-center gap-1 text-xs">
                              <Store className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                              <span>{ppts.namaKios}</span>
                            </div>
                            <div className="text-[10px] text-purple-700 font-mono mt-0.5">
                              Kode: {ppts.kodeKios && ppts.kodeKios !== '-' ? ppts.kodeKios : 'Tanpa Kode'}
                            </div>
                          </td>

                          {/* Status Registrasi e-RDKK */}
                          <td className="p-3">
                            {isNonErdkkKios ? (
                              <span className="px-2 py-1 rounded-lg text-[10px] font-extrabold bg-amber-100 text-amber-900 border border-amber-300 inline-flex items-center gap-1">
                                <AlertCircle className="w-3 h-3 text-amber-600 shrink-0" />
                                <span>Pengecer Baru (Non e-RDKK)</span>
                              </span>
                            ) : ppts.nikBaruSet.size > 0 ? (
                              <span className="px-2 py-1 rounded-lg text-[10px] font-extrabold bg-indigo-100 text-indigo-900 border border-indigo-300 inline-flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3 text-indigo-600 shrink-0" />
                                <span>e-RDKK + Transaksi Baru</span>
                              </span>
                            ) : (
                              <span className="px-2 py-1 rounded-lg text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300 inline-flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />
                                <span>Pengecer Resmi e-RDKK</span>
                              </span>
                            )}
                          </td>

                          {/* Kecamatan */}
                          <td className="p-3">
                            <span className="font-medium text-slate-700">{ppts.kecamatan}</span>
                          </td>

                          {/* Petani Terlayani (NIK) */}
                          <td className="p-3 text-center">
                            <div className="font-black text-slate-900 text-xs">{totalNik} NIK</div>
                            <div className="text-[10px] text-slate-500 mt-0.5 flex items-center justify-center gap-1">
                              <span className="text-emerald-700 font-semibold" title="Petani terdaftar di e-RDKK kios ini">
                                {ppts.nikErdkkSet.size} e-RDKK
                              </span>
                              {ppts.nikBaruSet.size > 0 && (
                                <span className="text-amber-700 font-bold" title="Petani transaksi baru di kios ini">
                                  + {ppts.nikBaruSet.size} Baru
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Total Alokasi Kios */}
                          <td className="p-3 text-right bg-slate-50/50">
                            <div className="font-black text-emerald-950 text-[13px]">
                              {formatKg(ppts.alokasi.total)} Kg
                            </div>
                            <div className="text-[10px] text-slate-500 leading-tight max-w-[190px] ml-auto">
                              {renderFertilizerMiniSummary(ppts.alokasi)}
                            </div>
                          </td>

                          {/* Tebus Kartu Tani */}
                          <td className="p-3 text-right">
                            <div className="font-bold text-blue-700">{formatKg(ppts.kt.total)} Kg</div>
                            <div className="text-[10px] text-blue-600 leading-tight max-w-[170px] ml-auto">
                              {renderFertilizerMiniSummary(ppts.kt)}
                            </div>
                          </td>

                          {/* Tebus i-Pubers */}
                          <td className="p-3 text-right">
                            <div className="font-bold text-teal-700">{formatKg(ppts.ip.total)} Kg</div>
                            <div className="text-[10px] text-teal-600 leading-tight max-w-[170px] ml-auto">
                              {renderFertilizerMiniSummary(ppts.ip)}
                            </div>
                          </td>

                          {/* Total Realisasi Kios */}
                          <td className="p-3 text-right bg-slate-50/80 font-bold">
                            <div
                              className={`font-black text-[13px] ${
                                isOver ? 'text-rose-700' : 'text-slate-900'
                              }`}
                            >
                              {formatKg(ppts.tebus.total)} Kg
                            </div>
                            <div className="text-[10px] text-slate-500 leading-tight max-w-[190px] ml-auto">
                              {renderFertilizerMiniSummary(ppts.tebus)}
                            </div>
                          </td>

                          {/* Sisa Kuota Kios */}
                          <td className="p-3 text-right">
                            <div
                              className={`font-black text-[13px] ${
                                ppts.sisa.total < 0 ? 'text-rose-600' : 'text-emerald-700'
                              }`}
                            >
                              {ppts.sisa.total < 0
                                ? `-${formatKg(Math.abs(ppts.sisa.total))}`
                                : `${formatKg(ppts.sisa.total)}`}{' '}
                              Kg
                            </div>
                            <div className="text-[10px] text-slate-500 leading-tight max-w-[170px] ml-auto">
                              {renderFertilizerMiniSummary(ppts.sisa)}
                            </div>
                          </td>

                          {/* Status Kuota Kios */}
                          <td className="p-3 text-center">
                            {ppts.status === 'MELEBIHI' ? (
                              <div className="inline-flex flex-col items-center">
                                <span className="px-2.5 py-1 rounded-full text-[10px] font-black bg-rose-600 text-white shadow-xs flex items-center gap-1">
                                  <AlertTriangle className="w-3 h-3" />
                                  <span>Melebihi Kuota</span>
                                </span>
                                {ppts.exceededList.length > 0 && (
                                  <span className="text-[9px] text-rose-600 font-bold mt-0.5">
                                    {ppts.exceededList.join(', ')}
                                  </span>
                                )}
                              </div>
                            ) : ppts.status === 'SESUAI' ? (
                              <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300 inline-flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                <span>Sesuai Kuota</span>
                              </span>
                            ) : (
                              <span className="px-2.5 py-1 rounded-full text-[10px] font-medium bg-slate-100 text-slate-500 border border-slate-200">
                                Belum Ada Tebus
                              </span>
                            )}
                          </td>

                          {/* Aksi: Filter ke Rincian Petani Kios Ini */}
                          <td className="p-3 text-center">
                            <button
                              onClick={() => {
                                setFilterKios(ppts.kiosKey);
                                setMonitoringViewMode('per_petani');
                                setCurrentPage(1);
                              }}
                              className="px-2.5 py-1.5 bg-purple-700 hover:bg-purple-800 text-white rounded-xl text-xs font-bold transition flex items-center gap-1 mx-auto cursor-pointer shadow-xs"
                              title="Tampilkan rincian seluruh petani yang bertransaksi di kios ini"
                            >
                              <Users className="w-3.5 h-3.5" />
                              <span>Petani ({totalNik})</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination for PPTS Summary Table */}
            {totalPptsPages > 1 && (
              <div className="flex items-center justify-between pt-2">
                <div className="text-xs text-slate-500 font-medium">
                  Halaman {currentPptsPage} dari {totalPptsPages} ({filteredPPTSSummaries.length} Kios PPTS)
                </div>
                <div className="flex items-center gap-1">
                  <button
                    disabled={currentPptsPage === 1}
                    onClick={() => setCurrentPptsPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-xs font-bold rounded-lg cursor-pointer transition"
                  >
                    Sebelumnya
                  </button>
                  {Array.from({ length: totalPptsPages }).map((_, i) => {
                    const pageNum = i + 1;
                    if (
                      pageNum === 1 ||
                      pageNum === totalPptsPages ||
                      (pageNum >= currentPptsPage - 1 && pageNum <= currentPptsPage + 1)
                    ) {
                      return (
                        <button
                          key={pageNum}
                          onClick={() => setCurrentPptsPage(pageNum)}
                          className={`w-8 h-8 rounded-lg text-xs font-bold transition cursor-pointer ${
                            currentPptsPage === pageNum
                              ? 'bg-purple-700 text-white'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                          }`}
                        >
                          {pageNum}
                        </button>
                      );
                    }
                    if (pageNum === currentPptsPage - 2 || pageNum === currentPptsPage + 2) {
                      return (
                        <span key={pageNum} className="px-1 text-slate-400">
                          ...
                        </span>
                      );
                    }
                    return null;
                  })}
                  <button
                    disabled={currentPptsPage === totalPptsPages}
                    onClick={() => setCurrentPptsPage((p) => Math.min(totalPptsPages, p + 1))}
                    className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-xs font-bold rounded-lg cursor-pointer transition"
                  >
                    Selanjutnya
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div>
            {/* Monitoring Main Table */}
            <div className="overflow-x-auto rounded-2xl border border-slate-200">
          <table data-export-title="Monitoring Transaksi Petani" data-export-rows={JSON.stringify(monitoringPdfRows)} className="w-full text-xs text-left border-collapse">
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
                    isRedeemedViaSibling,
                    siblingRedeemedName,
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
                          {row.isMultiPoktanInSameKios && (
                            <span
                              className="px-1.5 py-0.2 rounded text-[9px] font-black bg-cyan-100 text-cyan-900 border border-cyan-300"
                              title={`Petani ini terdaftar di ${row.poktanList.length} kelompok tani pada PPTS ${row.namaKios}: ${row.poktanList.join(', ')}. Alokasi dan transaksi diakumulasi menjadi 1.`}
                            >
                              Multi-Poktan PPTS ({row.poktanList.length} Poktan Diakumulasi)
                            </span>
                          )}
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
                        {row.isNonErdkkNewKiosWithSisa && (
                          <div className="mt-1">
                            <span
                              className="px-1.5 py-0.5 rounded text-[9px] font-extrabold bg-amber-50 text-amber-900 border border-amber-300 inline-flex items-center gap-1"
                              title={`Petani ini bertransaksi di Pengecer Baru (Non-eRDKK) sejak bulan ${row.firstTxBulanName || 'Oktober'}. Sisa alokasi dari ${row.transferredFromKiosName || 'Pengecer Lama'} dihitung sejak bulan transaksi.`}
                            >
                              <AlertCircle className="w-3 h-3 text-amber-600 shrink-0" />
                              <span>
                                Pengecer Baru (Non e-RDKK) • Sisa Alokasi dari {row.transferredFromKiosName || 'Pengecer Lama'} Sejak Bulan {row.firstTxBulanName || 'Oktober'}
                              </span>
                            </span>
                          </div>
                        )}
                      </td>

                      {/* Poktan & Desa */}
                      <td className="p-3">
                        {row.isMultiPoktanInSameKios ? (
                          <div className="space-y-1">
                            <div className="font-bold text-slate-900 leading-tight">
                              {row.poktanDetails.map((pd) => resolveMonitoringPoktanDisplayName(pd.namaPoktan, pd.kodePoktan, row.ktp, records, {
                                namaKios: row.namaKios, kodeKios: row.kodeKios, kecamatan: row.kecamatan,
                                kabupaten: row.kabupaten, desa: pd.namaDesa || row.namaDesa, kodeDesa: pd.kodeDesa || row.kodeDesa,
                              })).filter((name, index, all) => isValidNamaPoktan(name) && all.indexOf(name) === index).join(' • ') || 'Nama Poktan belum terpetakan'}
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {row.poktanDetails.map((pd, pIdx) => {
                                const pdAlok =
                                  selectedMT === 'MT1'
                                    ? pd.alokasiMT1.total
                                    : selectedMT === 'MT2'
                                    ? pd.alokasiMT2.total
                                    : selectedMT === 'MT3'
                                    ? pd.alokasiMT3.total
                                    : pd.alokasiTahunan.total;
                                return (
                                  <span
                                    key={pIdx}
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] bg-slate-100 text-slate-700 border border-slate-200"
                                    title={`Alokasi ${pd.namaPoktan}: ${formatKg(pdAlok)} Kg`}
                                  >
                                    <span className="font-medium">{resolveMonitoringPoktanDisplayName(pd.namaPoktan, pd.kodePoktan, row.ktp, records, {
                                      namaKios: row.namaKios, kodeKios: row.kodeKios, kecamatan: row.kecamatan,
                                      kabupaten: row.kabupaten, desa: pd.namaDesa || row.namaDesa, kodeDesa: pd.kodeDesa || row.kodeDesa,
                                    })}:</span>
                                    <span className="font-bold font-mono text-emerald-800">{formatKg(pdAlok)} Kg</span>
                                  </span>
                                );
                              })}
                            </div>
                            <div className="text-[10px] text-slate-500">Desa: {row.desa}</div>
                          </div>
                        ) : (
                          <div>
                            <div className="font-bold text-slate-900">
                              {resolveMonitoringPoktanDisplayName(row.namaPoktan, '', row.ktp, records, {
                                namaKios: row.namaKios, kodeKios: row.kodeKios, kecamatan: row.kecamatan,
                                kabupaten: row.kabupaten, desa: row.namaDesa, kodeDesa: row.kodeDesa,
                              })}
                            </div>
                            <div className="text-[10px] text-slate-500">Desa: {row.desa}</div>
                          </div>
                        )}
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
                          isRedeemedViaSibling ? (
                            <div
                              className="inline-flex flex-col items-center cursor-help"
                              title={`Petani (NIK) ini terdaftar di ${row.namaPoktan} dan telah melakukan penebusan melalui Poktan ${siblingRedeemedName} pada PPTS ${row.namaKios}.`}
                            >
                              <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-teal-50 text-teal-800 border border-teal-300 flex items-center justify-center gap-1 mx-auto w-fit shadow-xs">
                                <CheckCircle2 className="w-3 h-3 text-teal-600 shrink-0" />
                                <span>Sudah Tebus (Poktan Lain)</span>
                              </span>
                              {siblingRedeemedName && (
                                <span className="text-[9px] font-semibold text-teal-700 mt-0.5">
                                  di {siblingRedeemedName}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300 flex items-center justify-center gap-1 mx-auto w-fit">
                              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                              <span>SESUAI ALOKASI</span>
                            </span>
                          )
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
                              initialKiosKey: row.rowKey || row.kiosKey,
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
