import React, { useState, useMemo, useEffect } from 'react';
import { ModalAlokasiSKDinas } from './ModalAlokasiSKDinas';
import { RekapAlokasiRealisasiDistributorView } from './RekapAlokasiRealisasiDistributorView';
import type { KiosCoverageAssignment } from '../utils/kiosCoverage';
import {
  AlokasiSKDinas,
  getStoredAlokasiSKDinasList,
  upsertAlokasiSKDinasInList,
  removeAlokasiSKDinasFromList,
  findAlokasiSKDinasForKecamatan,
  hasMonthlySkForKecamatan,
} from '../utils/skDinasStorage';
import {
  BarChart3,
  Calendar,
  Layers,
  Sprout,
  Store,
  Users,
  Download,
  Search,
  MapPin,
  FileText,
} from 'lucide-react';
import { FarmerAggregated, PetaniRecord } from '../types/fertilizer';
import { TransaksiKartuTani, TransaksiIpubers } from '../types/transaksi';
import { formatKg, formatHa, aggregateFarmers, aggregateCommodities, aggregateByWilayah, getFarmerAllocationKey } from '../utils/analytics';
import { resolveKiosName } from '../utils/kiosUtils';
import { getResolvedNamaDesa } from '../utils/poktanUtils';
import { cleanKecamatanKey, isSameKabupaten, isSameKecamatan } from '../utils/wilayahUtils';
import {
  computeKecamatanMonitoringData,
  diffBreakdowns,
  sumBreakdowns,
  createEmptyBreakdown,
  finalizeBreakdownTotal,
  FertilizerBreakdown,
  checkExceeded,
  getPoktanTransactionBreakdowns,
} from '../utils/monitoringCalculations';
import {
  exportRekap1TahunToExcel,
  exportRekapWilayahToExcel,
  exportRekapPoktanToExcel,
  exportRekapKiosToExcel,
  exportMonitoringPoktanToExcel,
  exportMonitoringPPTSToExcel,
  MonitoringPoktanExportRow,
  MonitoringPPTSExportRow,
} from '../utils/excelHandler';
import { exportHtmlReportToPDF } from '../utils/pdfHandler';

interface RekapitulasiViewProps {
  farmers: FarmerAggregated[];
  records: PetaniRecord[];
  onSelectFarmer: (farmer: FarmerAggregated) => void;
  kartuTaniRecords?: TransaksiKartuTani[];
  ipubersRecords?: TransaksiIpubers[];
  initialKabupaten?: string;
  initialKecamatan?: string;
  coverageAssignments?: KiosCoverageAssignment[];
}

type SubTab =
  | 'per_wilayah'
  | 'per_petani'
  | 'per_musim_tanam'
  | 'per_komoditas'
  | 'per_poktan'
  | 'per_kios'
  | 'per_bulan';

export const RekapitulasiView: React.FC<RekapitulasiViewProps> = ({
  farmers,
  records,
  onSelectFarmer,
  kartuTaniRecords = [],
  ipubersRecords = [],
  initialKabupaten = '',
  initialKecamatan = '',
  coverageAssignments = [],
}) => {
  // Normalisasi defensif atas payload impor. File e-RDKK dari sumber berbeda
  // dapat berisi null/string kosong pada kolom opsional; seluruh kalkulasi rekap
  // harus menerima bentuk data yang konsisten tanpa mengubah data sumber.
  const safeRecords = useMemo<PetaniRecord[]>(() => {
    const textFields = [
      'id', 'kabupaten', 'kecamatan', 'namaPenyuluh', 'kodeDesa', 'kodeKios',
      'namaKios', 'gapoktan', 'namaPoktan', 'namaPetani', 'ktp', 'desa', 'tempatLahir',
      'tanggalLahir', 'namaIbuKandung', 'alamat', 'subsektor',
      'komoditasMT1', 'komoditasMT2', 'komoditasMT3',
    ];
    const numberFields = [
      'luasLahanMT1', 'luasLahanMT2', 'luasLahanMT3',
      ...['Urea', 'Npk', 'NpkFormula', 'Organik', 'Za', 'Sp36', 'OrganikCair']
        .flatMap((name) => [`pupuk${name}MT1`, `pupuk${name}MT2`, `pupuk${name}MT3`]),
    ];
    return (Array.isArray(records) ? records : [])
      .filter((r): r is PetaniRecord => !!r && typeof r === 'object')
      .map((r) => {
        const normalized: Record<string, unknown> = { ...r };
        for (const key of textFields) {
          normalized[key] = r[key as keyof PetaniRecord] == null ? '' : String(r[key as keyof PetaniRecord]);
        }
        for (const key of numberFields) {
          const value = Number(r[key as keyof PetaniRecord]);
          normalized[key] = Number.isFinite(value) ? value : 0;
        }
        return normalized as unknown as PetaniRecord;
      });
  }, [records]);

  const safeFarmers = useMemo<FarmerAggregated[]>(() =>
    (Array.isArray(farmers) ? farmers : [])
      .filter((f): f is FarmerAggregated => !!f && typeof f === 'object')
      .map((f) => ({
        ...f,
        ktp: f.ktp == null ? '' : String(f.ktp),
        namaPetani: f.namaPetani == null ? '' : String(f.namaPetani),
        kabupatenList: Array.isArray(f.kabupatenList) ? f.kabupatenList.filter(Boolean).map(String) : [],
        kecamatanList: Array.isArray(f.kecamatanList) ? f.kecamatanList.filter(Boolean).map(String) : [],
        poktanList: Array.isArray(f.poktanList) ? f.poktanList.filter(Boolean).map(String) : [],
        kiosList: Array.isArray(f.kiosList) ? f.kiosList.filter(Boolean).map((k) => ({
          kode: String(k?.kode ?? ''), nama: String(k?.nama ?? ''),
        })) : [],
        komoditasList: Array.isArray(f.komoditasList) ? f.komoditasList.filter(Boolean).map(String) : [],
        records: Array.isArray(f.records) ? f.records : [],
      }))
  , [farmers]);

  const safeKartuTaniRecords = Array.isArray(kartuTaniRecords) ? kartuTaniRecords.filter(Boolean) : [];
  const safeIpubersRecords = Array.isArray(ipubersRecords) ? ipubersRecords.filter(Boolean) : [];

  const [skDinasList, setSkDinasList] = useState<AlokasiSKDinas[]>(() => getStoredAlokasiSKDinasList());
  const [isSkModalOpen, setIsSkModalOpen] = useState(false);
  const [skModalKecamatan, setSkModalKecamatan] = useState('');
  const [recapSource, setRecapSource] = useState<'erdkk' | 'sk_dinas'>('erdkk');

  useEffect(() => {
    const refresh = () => setSkDinasList(getStoredAlokasiSKDinasList());
    window.addEventListener('sipupuk:sk-dinas-updated', refresh);
    window.addEventListener('sipupuk:sk-dinas-monthly-updated', refresh);
    return () => {
      window.removeEventListener('sipupuk:sk-dinas-updated', refresh);
      window.removeEventListener('sipupuk:sk-dinas-monthly-updated', refresh);
    };
  }, []);

  const getSkFor = (kabupaten: string, kecamatan: string) =>
    findAlokasiSKDinasForKecamatan(skDinasList, kabupaten, kecamatan);

  type SkStats = { totalUrea:number; totalNpk:number; totalNpkFormula:number; totalOrganik:number; totalZa:number; totalSp36:number; totalOrganikCair:number };
  // Pre-aggregate e-RDKK totals once per kecamatan. The former lookup filtered
  // the full 80k+ record array for every farmer/row, producing quadratic work.
  const skStatsByScope = useMemo(() => {
    const grouped = new Map<string,SkStats>();
    for (const row of safeRecords) {
      const key = [row.kabupaten,row.kecamatan].join('|');
      const stats = grouped.get(key) || {totalUrea:0,totalNpk:0,totalNpkFormula:0,totalOrganik:0,totalZa:0,totalSp36:0,totalOrganikCair:0};
      stats.totalUrea += Number(row.pupukUreaMT1||0)+Number(row.pupukUreaMT2||0)+Number(row.pupukUreaMT3||0);
      stats.totalNpk += Number(row.pupukNpkMT1||0)+Number(row.pupukNpkMT2||0)+Number(row.pupukNpkMT3||0);
      stats.totalNpkFormula += Number(row.pupukNpkFormulaMT1||0)+Number(row.pupukNpkFormulaMT2||0)+Number(row.pupukNpkFormulaMT3||0);
      stats.totalOrganik += Number(row.pupukOrganikMT1||0)+Number(row.pupukOrganikMT2||0)+Number(row.pupukOrganikMT3||0);
      stats.totalZa += Number(row.pupukZaMT1||0)+Number(row.pupukZaMT2||0)+Number(row.pupukZaMT3||0);
      stats.totalSp36 += Number(row.pupukSp36MT1||0)+Number(row.pupukSp36MT2||0)+Number(row.pupukSp36MT3||0);
      stats.totalOrganikCair += Number(row.pupukOrganikCairMT1||0)+Number(row.pupukOrganikCairMT2||0)+Number(row.pupukOrganikCairMT3||0);
      grouped.set(key,stats);
    }
    return grouped;
  },[safeRecords]);

  const getSkStatsFor = (kabupaten: string, kecamatan: string): SkStats =>
    skStatsByScope.get([kabupaten,kecamatan].join('|')) ||
    {totalUrea:0,totalNpk:0,totalNpkFormula:0,totalOrganik:0,totalZa:0,totalSp36:0,totalOrganikCair:0};
  type SkBreakdown = {
    urea: number; npk: number; npkFormula: number; organik: number;
    za: number; sp36: number; organikCair: number; total: number;
  };
  type SkDistribution = { annual: SkBreakdown; mt1: SkBreakdown; mt2: SkBreakdown; mt3: SkBreakdown };
  const emptySkBreakdown = (): SkBreakdown => ({
    urea: 0, npk: 0, npkFormula: 0, organik: 0, za: 0, sp36: 0, organikCair: 0, total: 0,
  });
  const finishSkBreakdown = (value: SkBreakdown): SkBreakdown => ({
    ...value,
    total: value.urea + value.npk + value.npkFormula + value.organik + value.za + value.sp36 + value.organikCair,
  });

  // Distribusi SK memakai rasio SK/e-RDKK per kecamatan dan per jenis pupuk.
  // Nilai sumber e-RDKK tidak ditulis ulang; helper ini hanya membentuk angka tampilan SK.
  const getSkAllocationForRows = (rows: PetaniRecord[]): SkDistribution => {
    const result: SkDistribution = {
      annual: emptySkBreakdown(), mt1: emptySkBreakdown(), mt2: emptySkBreakdown(), mt3: emptySkBreakdown(),
    };
    const fertilizerFields = [
      { key: 'urea', record: 'pupukUrea', sk: 'urea', denominator: 'totalUrea' },
      { key: 'npk', record: 'pupukNpk', sk: 'npk', denominator: 'totalNpk' },
      { key: 'npkFormula', record: 'pupukNpkFormula', sk: 'npkFormula', denominator: 'totalNpkFormula' },
      { key: 'organik', record: 'pupukOrganik', sk: 'organik', denominator: 'totalOrganik' },
      { key: 'za', record: 'pupukZa', sk: 'za', denominator: 'totalZa' },
      { key: 'sp36', record: 'pupukSp36', sk: 'sp36', denominator: 'totalSp36' },
      { key: 'organikCair', record: 'pupukOrganikCair', sk: 'organikCair', denominator: 'totalOrganikCair' },
    ] as const;

    for (const row of rows) {
      const sk = getSkFor(String(row.kabupaten || ''), String(row.kecamatan || ''));
      if (!sk) continue;
      const stats = getSkStatsFor(String(row.kabupaten || ''), String(row.kecamatan || ''));
      for (const field of fertilizerFields) {
        const denominator = Number(stats[field.denominator]) || 0;
        const ratio = denominator > 0 ? (Number(sk[field.sk]) || 0) / denominator : 0;
        for (let mt = 1; mt <= 3; mt++) {
          const recordValue = Number((row as unknown as Record<string, unknown>)[field.record + 'MT' + mt]) || 0;
          const amount = recordValue * ratio;
          result[('mt' + mt) as 'mt1' | 'mt2' | 'mt3'][field.key] += amount;
          result.annual[field.key] += amount;
        }
      }
    }
    result.annual = finishSkBreakdown(result.annual);
    result.mt1 = finishSkBreakdown(result.mt1);
    result.mt2 = finishSkBreakdown(result.mt2);
    result.mt3 = finishSkBreakdown(result.mt3);
    return result;
  };

  const scaleBreakdownForScope = (source: FertilizerBreakdown, kabupaten: string, kecamatan: string): SkBreakdown => {
    const sk = getSkFor(kabupaten, kecamatan);
    const stats = getSkStatsFor(kabupaten, kecamatan);
    const ratio = (value: number, skValue: number, total: number) => total > 0 ? value * skValue / total : 0;
    return finishSkBreakdown({
      urea: ratio(source.urea, Number(sk?.urea || 0), stats.totalUrea),
      npk: ratio(source.npk, Number(sk?.npk || 0), stats.totalNpk),
      npkFormula: ratio(source.npkFormula, Number(sk?.npkFormula || 0), stats.totalNpkFormula),
      organik: ratio(source.organik, Number(sk?.organik || 0), stats.totalOrganik),
      za: ratio(source.za, Number(sk?.za || 0), stats.totalZa),
      sp36: ratio(source.sp36, Number(sk?.sp36 || 0), stats.totalSp36),
      organikCair: ratio(source.organikCair, Number(sk?.organikCair || 0), stats.totalOrganikCair),
      total: 0,
    });
  };




  const openSkEditor = (kabupaten: string, kecamatan: string) => {
    if (hasMonthlySkForKecamatan(kabupaten, kecamatan)) return;
    setSkModalKecamatan(kecamatan);
    setIsSkModalOpen(true);
  };

  const [activeSubTab, setActiveSubTab] = useState<SubTab>(initialKecamatan ? 'per_petani' : 'per_wilayah');
  const [displayUnit, setDisplayUnit] = useState<'KG' | 'TON'>('KG');
  const displayKg = (value: number) => {
    const amount = Number(value) || 0;
    return displayUnit === 'TON'
      ? (amount / 1000).toLocaleString('id-ID', { maximumFractionDigits: 3 })
      : formatKg(amount);
  };
  const displayUnitLabel = displayUnit === 'TON' ? 'Ton' : 'Kg';
  const [filterKabupaten, setFilterKabupaten] = useState(initialKabupaten);
  const [filterKecamatan, setFilterKecamatan] = useState(initialKecamatan);
  useEffect(() => {
    if (initialKabupaten) setFilterKabupaten(initialKabupaten);
    if (initialKecamatan) setFilterKecamatan(initialKecamatan);
  }, [initialKabupaten, initialKecamatan]);
  const [searchTerm, setSearchTerm] = useState('');
  const [searchPoktan, setSearchPoktan] = useState('');
  const [searchKios, setSearchKios] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [currentPoktanPage, setCurrentPoktanPage] = useState(1);
  const [currentKiosPage, setCurrentKiosPage] = useState(1);
  const itemsPerPage = 12;
  const skModalErdkkStats = useMemo(() => {
    if (!isSkModalOpen) {
      return {
        totalUrea: 0, totalNpk: 0, totalNpkFormula: 0, totalOrganik: 0,
        totalZa: 0, totalSp36: 0, totalOrganikCair: 0, grandTotalPupuk: 0,
      };
    }
    const stats = getSkStatsFor(filterKabupaten, skModalKecamatan);
    return {
      ...stats,
      grandTotalPupuk: Object.values(stats).reduce((sum, value) => sum + Number(value || 0), 0),
    };
  }, [isSkModalOpen, safeRecords, filterKabupaten, skModalKecamatan]);

  // Unique options for Kabupaten & Kecamatan filters
  const kabupatenOptions = useMemo(() => {
    return Array.from(new Set(safeRecords.map((r) => r.kabupaten).filter(Boolean))) as string[];
  }, [safeRecords]);

  const kecamatanOptions = useMemo(() => {
    let source = safeRecords;
    if (filterKabupaten) {
      source = source.filter((r) => r.kabupaten === filterKabupaten);
    }
    return Array.from(new Set(source.map((r) => r.kecamatan).filter(Boolean))) as string[];
  }, [safeRecords, filterKabupaten]);

  // Filter safeRecords & safeFarmers by active Kabupaten and Kecamatan
  const activeRecords = useMemo(() => {
    return safeRecords.filter((r) => {
      const matchKab = !filterKabupaten || isSameKabupaten(r.kabupaten, filterKabupaten);
      const matchKec = !filterKecamatan || isSameKecamatan(r.kecamatan, filterKecamatan);
      return matchKab && matchKec;
    });
  }, [safeRecords, filterKabupaten, filterKecamatan]);

  const skDesaSummary = useMemo(() => {
    if (activeSubTab !== 'per_wilayah') return [];
    const groups = new Map<string, { kabupaten: string; kecamatan: string; desa: string; kodeDesa: string; rows: PetaniRecord[] }>();
    for (const row of activeRecords) {
      const resolvedDesa = getResolvedNamaDesa(row.kodeDesa, row.kabupaten, row.kecamatan);
      const desa = resolvedDesa && resolvedDesa !== '-' ? resolvedDesa : (row.kodeDesa || 'Tanpa Desa');
      const key = [row.kabupaten, row.kecamatan, desa].join('|').toLowerCase();
      const group: { kabupaten: string; kecamatan: string; desa: string; kodeDesa: string; rows: PetaniRecord[] } = groups.get(key) || {
        kabupaten: String(row.kabupaten || ''), kecamatan: String(row.kecamatan || ''),
        desa, kodeDesa: String(row.kodeDesa || ''), rows: [],
      };
      group.rows.push(row);
      groups.set(key, group);
    }
    return Array.from(groups.values()).map((group) => {
      const erdkk = emptySkBreakdown();
      for (const row of group.rows) {
        erdkk.urea += Number(row.pupukUreaMT1 || 0) + Number(row.pupukUreaMT2 || 0) + Number(row.pupukUreaMT3 || 0);
        erdkk.npk += Number(row.pupukNpkMT1 || 0) + Number(row.pupukNpkMT2 || 0) + Number(row.pupukNpkMT3 || 0);
        erdkk.npkFormula += Number(row.pupukNpkFormulaMT1 || 0) + Number(row.pupukNpkFormulaMT2 || 0) + Number(row.pupukNpkFormulaMT3 || 0);
        erdkk.organik += Number(row.pupukOrganikMT1 || 0) + Number(row.pupukOrganikMT2 || 0) + Number(row.pupukOrganikMT3 || 0);
        erdkk.za += Number(row.pupukZaMT1 || 0) + Number(row.pupukZaMT2 || 0) + Number(row.pupukZaMT3 || 0);
        erdkk.sp36 += Number(row.pupukSp36MT1 || 0) + Number(row.pupukSp36MT2 || 0) + Number(row.pupukSp36MT3 || 0);
        erdkk.organikCair += Number(row.pupukOrganikCairMT1 || 0) + Number(row.pupukOrganikCairMT2 || 0) + Number(row.pupukOrganikCairMT3 || 0);
      }
      return { ...group, erdkk: finishSkBreakdown(erdkk), sk: getSkAllocationForRows(group.rows).annual };
    }).sort((a, b) => a.kecamatan.localeCompare(b.kecamatan) || a.desa.localeCompare(b.desa));
  }, [activeSubTab, activeRecords, skDinasList]);

  // Expensive farmer and transaction aggregates are built only when their sub-tab is active.
  const activeFarmers = useMemo(() =>
    activeSubTab === 'per_petani' || activeSubTab === 'per_poktan' || activeSubTab === 'per_kios'
      ? aggregateFarmers(activeRecords).farmers
      : [],
  [activeSubTab, activeRecords]);

  const activeKartuTaniRecords = useMemo(() => {
    if (activeSubTab !== 'per_poktan' && activeSubTab !== 'per_kios') return [];
    return safeKartuTaniRecords.filter((tx) => {
    const matchKab = !filterKabupaten || isSameKabupaten(tx.kabupaten, filterKabupaten);
    const matchKec = !filterKecamatan || !tx.kecamatan || cleanKecamatanKey(tx.kecamatan) === cleanKecamatanKey(filterKecamatan);
    return matchKab && matchKec;
    });
  }, [activeSubTab, safeKartuTaniRecords, filterKabupaten, filterKecamatan]);

  const activeIpubersRecords = useMemo(() => {
    if (activeSubTab !== 'per_poktan' && activeSubTab !== 'per_kios') return [];
    return safeIpubersRecords.filter((tx) => {
    const matchKab = !filterKabupaten || isSameKabupaten(tx.kabupaten, filterKabupaten);
    const matchKec = !filterKecamatan || !tx.kecamatan || cleanKecamatanKey(tx.kecamatan) === cleanKecamatanKey(filterKecamatan);
    return matchKab && matchKec;
    });
  }, [activeSubTab, safeIpubersRecords, filterKabupaten, filterKecamatan]);

  // Wilayah summary data is needed only by the Per Wilayah sub-tab.
  const wilayahSummary = useMemo(() => {
    return activeSubTab === 'per_wilayah' ? aggregateByWilayah(activeRecords) : [];
  }, [activeSubTab, activeRecords]);

  // Filtered safeFarmers for 'per_petani'
  const filteredFarmers = useMemo(() => {
    if (!searchTerm.trim()) return activeFarmers;
    const q = searchTerm.toLowerCase().trim();
    return activeFarmers.filter(
      (f) =>
        (f.namaPetani || '').toString().toLowerCase().includes(q) ||
        (f.ktp || '').toString().toLowerCase().includes(q) ||
        (Array.isArray(f.poktanList) ? f.poktanList : []).some((p) => (p || '').toString().toLowerCase().includes(q)) ||
        (Array.isArray(f.kiosList) ? f.kiosList : []).some((k) => (k?.nama || '').toString().toLowerCase().includes(q)) ||
        (Array.isArray(f.komoditasList) ? f.komoditasList : []).some((k) => (k || '').toString().toLowerCase().includes(q))
    );
  }, [activeFarmers, searchTerm]);

  // Pagination for 'per_petani'
  const totalPages = Math.ceil(filteredFarmers.length / itemsPerPage);
  const paginatedFarmers = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return filteredFarmers.slice(start, start + itemsPerPage);
  }, [filteredFarmers, currentPage]);
  const recordsByFarmerKey = useMemo(() => {
    const grouped = new Map<string, PetaniRecord[]>();
    if (activeSubTab !== 'per_petani') return grouped;
    for (const record of activeRecords) {
      const key = getFarmerAllocationKey(record);
      const rows = grouped.get(key);
      if (rows) rows.push(record);
      else grouped.set(key, [record]);
    }
    return grouped;
  }, [activeSubTab, activeRecords]);

  const filteredFarmersPdfRows = useMemo(() => {
    const header = ['NIK', 'Nama Petani', 'Kelompok Tani', 'Kios Pengecer', 'Komoditas', 'Luas (Ha)', 'Urea', 'NPK', 'SP-36', 'ZA', 'Organik', 'Organik Cair', 'NPK Khusus', 'Grand Total'];
    if (activeSubTab !== 'per_petani') return [header];
    return [
    header,
    ...filteredFarmers.map((farmer) => {
      const allocation = recapSource === 'erdkk' ? {
        urea: farmer.totalUrea1Tahun, npk: farmer.totalNpk1Tahun, sp36: farmer.totalSp361Tahun || 0,
        za: farmer.totalZa1Tahun, organik: farmer.totalOrganik1Tahun, organikCair: farmer.totalOrganikCair1Tahun || 0,
        npkFormula: farmer.totalNpkFormula1Tahun, total: farmer.grandTotalPupuk1Tahun,
      } : getSkAllocationForRows(
        recordsByFarmerKey.get(getFarmerAllocationKey(farmer)) || []
      ).annual;
      return [
        farmer.ktp, farmer.namaPetani, farmer.poktanList.join(', '),
        farmer.kiosList.map((k) => resolveKiosName(k.kode, k.nama)).join(', '),
        farmer.komoditasList.join(', ') || '-', formatHa(farmer.maxLuasLahanMT),
        formatKg(allocation.urea), formatKg(allocation.npk), formatKg(allocation.sp36),
        formatKg(allocation.za), formatKg(allocation.organik), formatKg(allocation.organikCair),
        formatKg(allocation.npkFormula), formatKg(allocation.total),
      ];
    }),
    ];
  }, [activeSubTab, filteredFarmers, recordsByFarmerKey, recapSource]);
  const filteredFarmersPdfRowsJson = useMemo(() => JSON.stringify(filteredFarmersPdfRows), [filteredFarmersPdfRows]);


  // Aggregate by Musim Tanam (All 7 Fertilizers)
  const mtSummary = useMemo(() => {
    if (activeSubTab !== 'per_musim_tanam') {
      const empty = { urea: 0, npk: 0, npkFormula: 0, organik: 0, za: 0, sp36: 0, organikCair: 0, total: 0, luas: 0 };
      return { mt1: { ...empty }, mt2: { ...empty }, mt3: { ...empty }, grand: { ...empty } };
    }
    let u1 = 0, n1 = 0, nf1 = 0, o1 = 0, z1 = 0, sp1 = 0, oc1 = 0, l1 = 0;
    let u2 = 0, n2 = 0, nf2 = 0, o2 = 0, z2 = 0, sp2 = 0, oc2 = 0, l2 = 0;
    let u3 = 0, n3 = 0, nf3 = 0, o3 = 0, z3 = 0, sp3 = 0, oc3 = 0, l3 = 0;

    activeRecords.forEach((r) => {
      u1 += Number(r.pupukUreaMT1) || 0;
      n1 += Number(r.pupukNpkMT1) || 0;
      nf1 += Number(r.pupukNpkFormulaMT1) || 0;
      o1 += Number(r.pupukOrganikMT1) || 0;
      z1 += Number(r.pupukZaMT1) || 0;
      sp1 += Number(r.pupukSp36MT1) || 0;
      oc1 += Number(r.pupukOrganikCairMT1) || 0;
      l1 += Number(r.luasLahanMT1) || 0;

      u2 += Number(r.pupukUreaMT2) || 0;
      n2 += Number(r.pupukNpkMT2) || 0;
      nf2 += Number(r.pupukNpkFormulaMT2) || 0;
      o2 += Number(r.pupukOrganikMT2) || 0;
      z2 += Number(r.pupukZaMT2) || 0;
      sp2 += Number(r.pupukSp36MT2) || 0;
      oc2 += Number(r.pupukOrganikCairMT2) || 0;
      l2 += Number(r.luasLahanMT2) || 0;

      u3 += Number(r.pupukUreaMT3) || 0;
      n3 += Number(r.pupukNpkMT3) || 0;
      nf3 += Number(r.pupukNpkFormulaMT3) || 0;
      o3 += Number(r.pupukOrganikMT3) || 0;
      z3 += Number(r.pupukZaMT3) || 0;
      sp3 += Number(r.pupukSp36MT3) || 0;
      oc3 += Number(r.pupukOrganikCairMT3) || 0;
      l3 += Number(r.luasLahanMT3) || 0;
    });

    const tot1 = u1 + n1 + nf1 + o1 + z1 + sp1 + oc1;
    const tot2 = u2 + n2 + nf2 + o2 + z2 + sp2 + oc2;
    const tot3 = u3 + n3 + nf3 + o3 + z3 + sp3 + oc3;

    return {
      mt1: { urea: u1, npk: n1, npkFormula: nf1, organik: o1, za: z1, sp36: sp1, organikCair: oc1, total: tot1, luas: l1 },
      mt2: { urea: u2, npk: n2, npkFormula: nf2, organik: o2, za: z2, sp36: sp2, organikCair: oc2, total: tot2, luas: l2 },
      mt3: { urea: u3, npk: n3, npkFormula: nf3, organik: o3, za: z3, sp36: sp3, organikCair: oc3, total: tot3, luas: l3 },
      grand: {
        urea: u1 + u2 + u3,
        npk: n1 + n2 + n3,
        npkFormula: nf1 + nf2 + nf3,
        organik: o1 + o2 + o3,
        za: z1 + z2 + z3,
        sp36: sp1 + sp2 + sp3,
        organikCair: oc1 + oc2 + oc3,
        total: tot1 + tot2 + tot3,
        luas: l1 + l2 + l3,
      },
    };
  }, [activeSubTab, activeRecords]);

  const skMtDistribution = useMemo(
    () => activeSubTab === 'per_musim_tanam' ? getSkAllocationForRows(activeRecords) : null,
    [activeSubTab, activeRecords, skDinasList]
  );

  const displayMtDistribution = recapSource === 'erdkk' ? mtSummary : (skMtDistribution || mtSummary);
  // Keep the annual footer available while the Musim Tanam aggregate is deferred.
  const annualDistribution = recapSource === 'erdkk' ? mtSummary.grand : (skMtDistribution?.annual || mtSummary.grand);

  // Aggregate by Commodity
  const commodityList = useMemo(
    () => activeSubTab === 'per_komoditas' ? aggregateCommodities(activeRecords) : [],
    [activeSubTab, activeRecords]
  );

  // View Modes for Poktan and Kios tables
  const [poktanViewMode, setPoktanViewMode] = useState<'all' | 'alokasi' | 'tebus' | 'sisa'>('all');
  const [kiosViewMode, setKiosViewMode] = useState<'all' | 'alokasi' | 'tebus' | 'sisa'>('all');

  // Master monitoring data aggregated across all e-RDKK safeRecords and transaction safeRecords (Kartu Tani + i-Pubers)
  const monitoringData = useMemo(() => {
    // Perhitungan rekonsiliasi transaksi hanya dibutuhkan pada sub-tab Poktan/Kios.
    // Sub-tab wilayah, petani, musim tanam, dan komoditas tetap memakai sumber
    // agregatnya sendiri sehingga tidak perlu menunggu kalkulasi transaksi penuh.
    if (activeSubTab !== 'per_poktan' && activeSubTab !== 'per_kios') return [];

    // Rekap alokasi harus tetap dapat dibuka meskipun ada satu baris transaksi lama
    // yang tidak lengkap. Isolasi kegagalan kalkulasi monitoring agar tab alokasi
    // (wilayah, petani, musim tanam, dan komoditas) tetap dapat dirender.
    try {
      return computeKecamatanMonitoringData(
        activeFarmers,
        Array.isArray(activeRecords) ? activeRecords : [],
        activeKartuTaniRecords,
        activeIpubersRecords,
        filterKabupaten || '',
        filterKecamatan || ''
      );
    } catch (error) {
      console.error('[RekapitulasiView] Gagal menghitung monitoring alokasi:', error);
      return [];
    }
  }, [activeSubTab, activeFarmers, activeRecords, activeKartuTaniRecords, activeIpubersRecords, filterKabupaten, filterKecamatan]);

  // Aggregate by Kios Pengecer Resmi (PPTS) - All 7 Fertilizers with Alokasi, Tebus (Transaksi), & Sisa Alokasi
  const kiosSummary = useMemo(() => {
    const map = new Map<string, {
      kode: string;
      nama: string;
      kiosKey: string;
      kecamatan: string;
      kabupaten: string;
      statusKiosErdkk: string;
      isRegisteredInErdkk: boolean;
      desa: Set<string>;
      petani: Set<string>;
      nikErdkkSet: Set<string>;
      nikBaruSet: Set<string>;
      alokasi: FertilizerBreakdown;
      tebus: FertilizerBreakdown;
      sisa: FertilizerBreakdown;
      ktTotal: number;
      ipTotal: number;
      status: 'MELEBIHI' | 'SESUAI' | 'BELUM_TEBUS';
      exceededList: string[];
    }>();

    for (let i = 0; i < monitoringData.length; i++) {
      const r = monitoringData[i];
      const kKey = `${r.kabupaten}::${r.kecamatan}::${r.kiosKey || `${r.kodeKios}|${r.namaKios}`}`;
      let item = map.get(kKey);
      if (!item) {
        const isErdkk = r.isRegisteredInErdkk;
        item = {
          kode: r.kodeKios,
          nama: r.namaKios,
          kiosKey: kKey,
          kecamatan: r.kecamatan,
          kabupaten: r.kabupaten,
          statusKiosErdkk: isErdkk ? 'Pengecer Resmi e-RDKK' : 'Pengecer Baru (Non e-RDKK)',
          isRegisteredInErdkk: isErdkk,
          desa: new Set<string>(),
          petani: new Set<string>(),
          nikErdkkSet: new Set<string>(),
          nikBaruSet: new Set<string>(),
          alokasi: createEmptyBreakdown(),
          tebus: createEmptyBreakdown(),
          sisa: createEmptyBreakdown(),
          ktTotal: 0,
          ipTotal: 0,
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
      item.petani.add(r.ktp);
      if (r.namaDesa && r.namaDesa !== '-') item.desa.add(r.namaDesa);

      item.alokasi = sumBreakdowns(item.alokasi, r.alokasiTahunan);
      item.tebus = sumBreakdowns(item.tebus, r.tebusTahunan);
      item.ktTotal += r.ktTahunan.total;
      item.ipTotal += r.ipTahunan.total;
    }

    for (const item of map.values()) {
      finalizeBreakdownTotal(item.alokasi);
      finalizeBreakdownTotal(item.tebus);
      item.sisa = diffBreakdowns(item.alokasi, item.tebus);
      finalizeBreakdownTotal(item.sisa);
      const chk = checkExceeded(item.alokasi, item.tebus);
      item.status = chk.status;
      item.exceededList = chk.exceededList;
    }

    const result = Array.from(map.values());
    result.sort((a, b) => b.alokasi.total - a.alokasi.total || b.tebus.total - a.tebus.total);
    return result;
  }, [monitoringData]);

  // Aggregate by Kelompok Tani (Poktan) - Grouped per Desa + Poktan + PPTS with Alokasi, Tebus & Sisa
  const poktanSummary = useMemo(() => {
    const map = new Map<string, {
      key: string;
      namaPoktan: string;
      namaDesa: string;
      kodeDesa: string;
      namaKecamatan: string;
      namaKabupaten: string;
      namaPpts: string;
      kodePpts: string;
      gapoktan: string;
      petani: Set<string>;
      luasLahan: number;
      alokasi: FertilizerBreakdown;
      tebus: FertilizerBreakdown;
      sisa: FertilizerBreakdown;
      ktTotal: number;
      ipTotal: number;
      status: 'MELEBIHI' | 'SESUAI' | 'BELUM_TEBUS';
      exceededList: string[];
    }>();

    for (let i = 0; i < monitoringData.length; i++) {
      const r = monitoringData[i];

      if (r.poktanDetails && r.poktanDetails.length > 1) {
        for (const pd of r.poktanDetails) {
          const p = String(pd?.namaPoktan ?? '').trim();
          if (!p || p === '-') continue;
          const pDesa = String(pd?.namaDesa || r.namaDesa || '-');
          const key = `${r.kabupaten}_${r.kecamatan}_${pDesa}_${pd?.kodeDesa || r.kodeDesa}_${p}_${r.kodeKios}_${r.namaKios}`.toLowerCase();
          let item = map.get(key);
          if (!item) {
            item = {
              key,
              namaPoktan: p,
              namaDesa: pDesa,
              kodeDesa: String(pd?.kodeDesa || r.kodeDesa || ''),
              namaKecamatan: r.kecamatan,
              namaKabupaten: r.kabupaten,
              namaPpts: r.namaKios,
              kodePpts: r.kodeKios,
              gapoktan: String(pd?.gapoktan || r.gapoktan || '-'),
              petani: new Set<string>(),
              luasLahan: 0,
              alokasi: createEmptyBreakdown(),
              tebus: createEmptyBreakdown(),
              sisa: createEmptyBreakdown(),
              ktTotal: 0,
              ipTotal: 0,
              status: 'BELUM_TEBUS',
              exceededList: [],
            };
            map.set(key, item);
          }
          item.petani.add(r.ktp);
          const pdLuas = Math.max(Number(pd?.luasLahanMT1) || 0, Number(pd?.luasLahanMT2) || 0, Number(pd?.luasLahanMT3) || 0);
          item.luasLahan += pdLuas;

          const pdAlok = pd?.alokasiTahunan || createEmptyBreakdown();
          item.alokasi = sumBreakdowns(item.alokasi, pdAlok);

          // Transaksi Poktan diambil dari metadata transaksi dan kode desa,
          // tidak dibagi rata berdasarkan proporsi alokasi.
          const { kt: pdKt, ip: pdIp } = getPoktanTransactionBreakdowns(r, pd);
          const pdTebus = sumBreakdowns(pdKt, pdIp);
          item.tebus = sumBreakdowns(item.tebus, pdTebus);
          item.ktTotal += pdKt.total;
          item.ipTotal += pdIp.total;
        }
      } else {
        const p = (r.namaPoktan || '').trim() || 'Tanpa Poktan';
        const key = `${r.kabupaten}_${r.kecamatan}_${r.namaDesa}_${r.kodeDesa}_${p}_${r.kodeKios}_${r.namaKios}`.toLowerCase();
        let item = map.get(key);
        if (!item) {
          item = {
            key,
            namaPoktan: p,
            namaDesa: r.namaDesa || r.desa,
            kodeDesa: r.kodeDesa || '',
            namaKecamatan: r.kecamatan,
            namaKabupaten: r.kabupaten,
            namaPpts: r.namaKios,
            kodePpts: r.kodeKios,
            gapoktan: r.gapoktan || '-',
            petani: new Set<string>(),
            luasLahan: 0,
            alokasi: createEmptyBreakdown(),
            tebus: createEmptyBreakdown(),
            sisa: createEmptyBreakdown(),
            ktTotal: 0,
            ipTotal: 0,
            status: 'BELUM_TEBUS',
            exceededList: [],
          };
          map.set(key, item);
        }
        item.petani.add(r.ktp);
        item.luasLahan += Math.max(r.luasLahanMT1, r.luasLahanMT2, r.luasLahanMT3);
        item.alokasi = sumBreakdowns(item.alokasi, r.alokasiTahunan);
        item.tebus = sumBreakdowns(item.tebus, r.tebusTahunan);
        item.ktTotal += r.ktTahunan.total;
        item.ipTotal += r.ipTahunan.total;
      }
    }

    for (const item of map.values()) {
      finalizeBreakdownTotal(item.alokasi);
      finalizeBreakdownTotal(item.tebus);
      item.sisa = diffBreakdowns(item.alokasi, item.tebus);
      finalizeBreakdownTotal(item.sisa);
      const chk = checkExceeded(item.alokasi, item.tebus);
      item.status = chk.status;
      item.exceededList = chk.exceededList;
    }

    const result = Array.from(map.values());
    result.sort((a, b) => b.alokasi.total - a.alokasi.total || b.tebus.total - a.tebus.total);
    return result;
  }, [monitoringData]);

  // Filtered Poktan
  const filteredPoktanList = useMemo(() => {
    if (!searchPoktan.trim()) return poktanSummary;
    const q = searchPoktan.toLowerCase().trim();
    return poktanSummary.filter(
      (p) =>
        String(p.namaPoktan ?? '').toLowerCase().includes(q) ||
        String(p.gapoktan ?? '').toLowerCase().includes(q) ||
        String(p.namaDesa ?? '').toLowerCase().includes(q) ||
        String(p.namaKecamatan ?? '').toLowerCase().includes(q) ||
        String(p.namaKabupaten ?? '').toLowerCase().includes(q) ||
        String(p.namaPpts ?? '').toLowerCase().includes(q)
    );
  }, [poktanSummary, searchPoktan]);

  // Filtered Kios
  const filteredKiosList = useMemo(() => {
    if (!searchKios.trim()) return kiosSummary;
    const q = searchKios.toLowerCase().trim();
    return kiosSummary.filter(
      (k) =>
        String(k.kode ?? '').toLowerCase().includes(q) ||
        String(k.nama ?? '').toLowerCase().includes(q) ||
        String(k.statusKiosErdkk ?? '').toLowerCase().includes(q) ||
        Array.from(k.desa || []).some((d) => String(d ?? '').toLowerCase().includes(q))
    );
  }, [kiosSummary, searchKios]);

  const totalPoktanPages = Math.max(1, Math.ceil(filteredPoktanList.length / itemsPerPage));
  const paginatedPoktanList = useMemo(() => {
    const start = (currentPoktanPage - 1) * itemsPerPage;
    return filteredPoktanList.slice(start, start + itemsPerPage);
  }, [filteredPoktanList, currentPoktanPage, itemsPerPage]);

  const totalKiosPages = Math.max(1, Math.ceil(filteredKiosList.length / itemsPerPage));
  const paginatedKiosList = useMemo(() => {
    const start = (currentKiosPage - 1) * itemsPerPage;
    return filteredKiosList.slice(start, start + itemsPerPage);
  }, [filteredKiosList, currentKiosPage, itemsPerPage]);
  useEffect(() => {
    if (currentPoktanPage > totalPoktanPages) setCurrentPoktanPage(totalPoktanPages);
    if (currentKiosPage > totalKiosPages) setCurrentKiosPage(totalKiosPages);
    if (currentPage > Math.max(1, totalPages)) setCurrentPage(Math.max(1, totalPages));
  }, [currentPoktanPage, currentKiosPage, currentPage, totalPoktanPages, totalKiosPages, totalPages]);

  useEffect(() => {
    setCurrentPage(1);
    setCurrentPoktanPage(1);
    setCurrentKiosPage(1);
  }, [searchTerm, searchPoktan, searchKios, filterKabupaten, filterKecamatan]);

  const activeFilterText = useMemo(() => {
    return [
      filterKabupaten && `Kabupaten: ${filterKabupaten}`,
      filterKecamatan && `Kecamatan: ${filterKecamatan}`,
      searchPoktan && `Poktan: "${searchPoktan}"`,
      searchKios && `Kios: "${searchKios}"`,
      searchTerm && `Pencarian: "${searchTerm}"`,
    ].filter(Boolean).join(' | ') || 'Semua Data / Global';
  }, [filterKabupaten, filterKecamatan, searchPoktan, searchKios, searchTerm]);

  const handleExportExcel = () => {
    if (activeSubTab === 'per_wilayah') {
      exportRekapWilayahToExcel(wilayahSummary, 'Rekapitulasi_Alokasi_Per_Wilayah.xlsx', activeFilterText);
    } else if (activeSubTab === 'per_poktan') {
      const exportRows: MonitoringPoktanExportRow[] = filteredPoktanList.map((p) => {
        const penyerapan = p.alokasi.total > 0 ? (p.tebus.total / p.alokasi.total) * 100 : 0;
        return {
          namaPoktan: p.namaPoktan,
          kodeDesa: p.kodeDesa,
          namaDesa: p.namaDesa,
          namaPpts: p.namaPpts,
          kodePpts: p.kodePpts,
          kecamatan: p.namaKecamatan,
          kabupaten: p.namaKabupaten,
          periode: '1 Tahun (MT1+MT2+MT3)',
          jumlahPetani: p.petani.size,
          alokasiUrea: p.alokasi.urea,
          alokasiNpk: p.alokasi.npk,
          alokasiZa: p.alokasi.za,
          alokasiSp36: p.alokasi.sp36,
          alokasiOrganik: p.alokasi.organik,
          alokasiOrganikCair: p.alokasi.organikCair,
          alokasiNpkFormula: p.alokasi.npkFormula,
          totalAlokasi: p.alokasi.total,
          ktTotal: p.ktTotal,
          ipTotal: p.ipTotal,
          totalTebus: p.tebus.total,
          tebusUrea: p.tebus.urea,
          tebusNpk: p.tebus.npk,
          tebusZa: p.tebus.za,
          tebusSp36: p.tebus.sp36,
          tebusOrganik: p.tebus.organik,
          tebusOrganikCair: p.tebus.organikCair,
          tebusNpkFormula: p.tebus.npkFormula,
          sisaUrea: p.sisa.urea,
          sisaNpk: p.sisa.npk,
          sisaZa: p.sisa.za,
          sisaSp36: p.sisa.sp36,
          sisaOrganik: p.sisa.organik,
          sisaOrganikCair: p.sisa.organikCair,
          sisaNpkFormula: p.sisa.npkFormula,
          sisaTotal: p.sisa.total,
          persentasePenyerapan: penyerapan,
          status: p.status === 'MELEBIHI' ? 'MELEBIHI ALOKASI' : p.status === 'SESUAI' ? 'SESUAI KUOTA' : 'BELUM TEBUS',
        };
      });
      exportMonitoringPoktanToExcel(exportRows, 'Rekapitulasi_Alokasi_Dan_Transaksi_Per_Poktan.xlsx', activeFilterText);
    } else if (activeSubTab === 'per_kios') {
      const exportRows: MonitoringPPTSExportRow[] = filteredKiosList.map((k) => {
        const penyerapan = k.alokasi.total > 0 ? (k.tebus.total / k.alokasi.total) * 100 : 0;
        return {
          kiosKey: k.kiosKey,
          namaKios: k.nama,
          kodeKios: k.kode,
          kecamatan: k.kecamatan,
          statusKiosErdkk: k.statusKiosErdkk,
          jumlahNikErdkk: k.nikErdkkSet.size,
          jumlahNikBaru: k.nikBaruSet.size,
          totalNik: k.petani.size,
          alokasiUrea: k.alokasi.urea,
          alokasiNpk: k.alokasi.npk,
          alokasiZa: k.alokasi.za,
          alokasiSp36: k.alokasi.sp36,
          alokasiOrganik: k.alokasi.organik,
          alokasiOrganikCair: k.alokasi.organikCair,
          alokasiNpkFormula: k.alokasi.npkFormula,
          totalAlokasi: k.alokasi.total,
          ktTotal: k.ktTotal,
          ipTotal: k.ipTotal,
          totalTebus: k.tebus.total,
          tebusUrea: k.tebus.urea,
          tebusNpk: k.tebus.npk,
          tebusZa: k.tebus.za,
          tebusSp36: k.tebus.sp36,
          tebusOrganik: k.tebus.organik,
          tebusOrganikCair: k.tebus.organikCair,
          tebusNpkFormula: k.tebus.npkFormula,
          sisaUrea: k.sisa.urea,
          sisaNpk: k.sisa.npk,
          sisaZa: k.sisa.za,
          sisaSp36: k.sisa.sp36,
          sisaOrganik: k.sisa.organik,
          sisaOrganikCair: k.sisa.organikCair,
          sisaNpkFormula: k.sisa.npkFormula,
          sisaTotal: k.sisa.total,
          persentasePenyerapan: penyerapan,
          status: k.status === 'MELEBIHI' ? 'MELEBIHI ALOKASI' : k.status === 'SESUAI' ? 'SESUAI KUOTA' : 'BELUM TEBUS',
        };
      });
      exportMonitoringPPTSToExcel(exportRows, 'Rekapitulasi_Alokasi_Dan_Transaksi_Per_PPTS_Kios.xlsx', activeFilterText);
    } else {
      exportRekap1TahunToExcel(activeFarmers, 'Rekapitulasi_Alokasi_Pupuk_1Tahun.xlsx', activeFilterText);
    }
  };

  const handleExportPDF = () => {
    let title = 'Rekapitulasi Alokasi Pupuk Bersubsidi';
    let tableHtml = '';

    if (activeSubTab === 'per_wilayah') {
      title = 'Rekapitulasi Alokasi per Wilayah (Kabupaten & Kecamatan)';
      let sumPetani = 0, sumLuas = 0, sumUrea = 0, sumNpk = 0, sumTotal = 0;
      const rows = wilayahSummary
        .map(
          (w, i) => {
            sumPetani += w.totalPetani || 0;
            sumLuas += w.totalLuasHa || 0;
            sumUrea += w.ureaKg || 0;
            sumNpk += w.npkKg || 0;
            sumTotal += w.totalPupukKg || 0;
            return `
        <tr>
          <td>${i + 1}</td>
          <td>${w.kabupaten}</td>
          <td>${w.kecamatan}</td>
          <td>${w.totalPetani} NIK</td>
          <td>${formatHa(w.totalLuasHa)} Ha</td>
          <td>${formatKg(w.ureaKg)} Kg</td>
          <td>${formatKg(w.npkKg)} Kg</td>
          <td>${formatKg(w.totalPupukKg)} Kg</td>
        </tr>
      `;
          }
        )
        .join('');
      tableHtml = `<table><thead><tr><th>No</th><th>Kabupaten</th><th>Kecamatan</th><th>Petani</th><th>Luas (Ha)</th><th>Urea</th><th>NPK</th><th>Total</th></tr></thead><tbody>${rows}</tbody><tfoot><tr style="background:#d1fae5;font-weight:bold;"><td colspan="3" style="text-align:right;">JUMLAH TOTAL (SUM):</td><td>${sumPetani} NIK</td><td>${formatHa(sumLuas)} Ha</td><td>${formatKg(sumUrea)} Kg</td><td>${formatKg(sumNpk)} Kg</td><td>${formatKg(sumTotal)} Kg</td></tr></tfoot></table>`;
    } else if (activeSubTab === 'per_petani') {
      title = 'Rekapitulasi Alokasi per Petani (1 Tahun)';
      let sumLuas = 0, sumTotal = 0;
      const rows = filteredFarmers
        .map(
          (f) => {
            sumLuas += f.maxLuasLahanMT || 0;
            sumTotal += f.grandTotalPupuk1Tahun || 0;
            return `
        <tr>
          <td>${f.ktp}</td>
          <td>${f.namaPetani}</td>
          <td>${f.poktanList.join(', ')}</td>
          <td>${formatHa(f.maxLuasLahanMT)} Ha</td>
          <td>${formatKg(f.grandTotalPupuk1Tahun)} Kg</td>
        </tr>
      `;
          }
        )
        .join('');
      tableHtml = `<table><thead><tr><th>NIK</th><th>Nama</th><th>Poktan</th><th>Luas (Ha)</th><th>Total Pupuk</th></tr></thead><tbody>${rows}</tbody><tfoot><tr style="background:#d1fae5;font-weight:bold;"><td colspan="3" style="text-align:right;">JUMLAH TOTAL (SUM):</td><td>${formatHa(sumLuas)} Ha</td><td>${formatKg(sumTotal)} Kg</td></tr></tfoot></table>`;
    } else if (activeSubTab === 'per_musim_tanam') {
      title = 'Rekapitulasi Alokasi per Musim Tanam (MT1, MT2, MT3)';
      const totalLuas = mtSummary.mt1.luas + mtSummary.mt2.luas + mtSummary.mt3.luas;
      const totalUrea = mtSummary.mt1.urea + mtSummary.mt2.urea + mtSummary.mt3.urea;
      const totalNpk = mtSummary.mt1.npk + mtSummary.mt2.npk + mtSummary.mt3.npk;
      const totalAll = mtSummary.mt1.total + mtSummary.mt2.total + mtSummary.mt3.total;
      tableHtml = `
        <table>
          <thead><tr><th>Musim Tanam</th><th>Luas (Ha)</th><th>Urea</th><th>NPK</th><th>Total</th></tr></thead>
          <tbody>
            <tr><td>MT1</td><td>${formatHa(mtSummary.mt1.luas)}</td><td>${formatKg(displayMtDistribution.mt1.urea)}</td><td>${formatKg(displayMtDistribution.mt1.npk)}</td><td>${formatKg(displayMtDistribution.mt1.total)}</td></tr>
            <tr><td>MT2</td><td>${formatHa(mtSummary.mt2.luas)}</td><td>${formatKg(displayMtDistribution.mt2.urea)}</td><td>${formatKg(displayMtDistribution.mt2.npk)}</td><td>${formatKg(displayMtDistribution.mt2.total)}</td></tr>
            <tr><td>MT3</td><td>${formatHa(mtSummary.mt3.luas)}</td><td>${formatKg(displayMtDistribution.mt3.urea)}</td><td>${formatKg(displayMtDistribution.mt3.npk)}</td><td>${formatKg(displayMtDistribution.mt3.total)}</td></tr>
          </tbody>
          <tfoot>
            <tr style="background:#d1fae5;font-weight:bold;"><td>JUMLAH TOTAL (SUM):</td><td>${formatHa(totalLuas)} Ha</td><td>${formatKg(totalUrea)} Kg</td><td>${formatKg(totalNpk)} Kg</td><td>${formatKg(totalAll)} Kg</td></tr>
          </tfoot>
        </table>
      `;
    } else if (activeSubTab === 'per_komoditas') {
      title = 'Rekapitulasi Alokasi per Komoditas';
      let sumPetani = 0, sumLuas = 0, sumTotal = 0;
      const rows = commodityList
        .map(
          (c) => {
            sumPetani += c.totalPetani || 0;
            sumLuas += c.totalLuasHa || 0;
            sumTotal += c.totalPupukKg || 0;
            return `
        <tr>
          <td>${c.komoditas}</td>
          <td>${c.subsektor}</td>
          <td>${c.totalPetani} Petani</td>
          <td>${formatHa(c.totalLuasHa)} Ha</td>
          <td>${formatKg(c.totalPupukKg)} Kg</td>
        </tr>
      `;
          }
        )
        .join('');
      tableHtml = `<table><thead><tr><th>Komoditas</th><th>Subsektor</th><th>Petani</th><th>Luas (Ha)</th><th>Total Pupuk</th></tr></thead><tbody>${rows}</tbody><tfoot><tr style="background:#d1fae5;font-weight:bold;"><td colspan="2" style="text-align:right;">JUMLAH TOTAL (SUM):</td><td>${sumPetani} Petani</td><td>${formatHa(sumLuas)} Ha</td><td>${formatKg(sumTotal)} Kg</td></tr></tfoot></table>`;
    } else if (activeSubTab === 'per_poktan') {
      title = 'Rekapitulasi Alokasi per Kelompok Tani (Poktan)';
      let sumPetani = 0, sumLuas = 0, sumTotal = 0;
      const rows = filteredPoktanList
        .map(
          (p, i) => {
            sumPetani += p.petani.size || 0;
            sumLuas += p.luasLahan || 0;
            sumTotal += p.alokasi.total || 0;
            return `
        <tr>
          <td>${i + 1}</td>
          <td>${p.namaPoktan}</td>
          <td>${p.gapoktan}</td>
          <td>${p.petani.size} Petani</td>
          <td>${formatHa(p.luasLahan)} Ha</td>
          <td>${formatKg(p.alokasi.total)} Kg</td>
        </tr>
      `;
          }
        )
        .join('');
      tableHtml = `<table><thead><tr><th>No</th><th>Poktan</th><th>Gapoktan</th><th>Petani</th><th>Luas (Ha)</th><th>Total Pupuk</th></tr></thead><tbody>${rows}</tbody><tfoot><tr style="background:#d1fae5;font-weight:bold;"><td colspan="3" style="text-align:right;">JUMLAH TOTAL (SUM):</td><td>${sumPetani} Petani</td><td>${formatHa(sumLuas)} Ha</td><td>${formatKg(sumTotal)} Kg</td></tr></tfoot></table>`;
    } else {
      title = 'Rekapitulasi Kios Pengecer Resmi (PPTS)';
      let sumPetani = 0, sumTotal = 0;
      const rows = filteredKiosList
        .map(
          (k, i) => {
            sumPetani += k.petani.size || 0;
            sumTotal += k.alokasi.total || 0;
            return `
        <tr>
          <td>${i + 1}</td>
          <td>${k.kode}</td>
          <td>${k.nama}</td>
          <td>${k.petani.size} Petani</td>
          <td>${formatKg(k.alokasi.total)} Kg</td>
        </tr>
      `;
          }
        )
        .join('');
      tableHtml = `<table><thead><tr><th>No</th><th>Kode</th><th>Kios Pengecer</th><th>Petani Dilayani</th><th>Total Kuota</th></tr></thead><tbody>${rows}</tbody><tfoot><tr style="background:#d1fae5;font-weight:bold;"><td colspan="3" style="text-align:right;">JUMLAH TOTAL (SUM):</td><td>${sumPetani} Petani</td><td>${formatKg(sumTotal)} Kg</td></tr></tfoot></table>`;
    }

    exportHtmlReportToPDF(title, activeFilterText, tableHtml, '', activeFilterText);
  };

  return (
    <div className="sipupuk-module space-y-3.5">
      {/* Top Banner and Tabs (Compact with Accent Border) */}
      <div className="bg-white rounded-xl p-3 border-t-3 border-t-sky-500 border-x border-b border-slate-200/90 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-2.5">
        <div className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white p-0.5" aria-label="Satuan tampilan rekapitulasi">
          <button type="button" onClick={() => setDisplayUnit('KG')} className={displayUnit === 'KG' ? 'rounded-md bg-sky-700 px-2.5 py-1.5 text-[11px] font-bold text-white' : 'rounded-md px-2.5 py-1.5 text-[11px] font-bold text-slate-600 hover:bg-slate-100'}>Kg</button>
          <button type="button" onClick={() => setDisplayUnit('TON')} className={displayUnit === 'TON' ? 'rounded-md bg-sky-700 px-2.5 py-1.5 text-[11px] font-bold text-white' : 'rounded-md px-2.5 py-1.5 text-[11px] font-bold text-slate-600 hover:bg-slate-100'}>Ton</button>
        </div>
        <div>
          <h2 className="text-xs sm:text-sm font-black text-slate-900 flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-teal-600" />
            Rekapitulasi Alokasi Pupuk Bersubsidi
          </h2>
        </div>

        <div className="flex items-center gap-1.5 self-start md:self-auto flex-wrap shrink-0">
          <button
            onClick={handleExportExcel}
            className="sipupuk-export-control inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold transition shadow-2xs cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Excel</span>
          </button>
          <button
            onClick={handleExportPDF}
            className="sipupuk-export-control inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-[11px] font-bold transition shadow-2xs cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Export PDF</span>
          </button>
        </div>
      </div>

      {/* Wilayah Filter Bar (Compact) */}
      {!initialKecamatan && (
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-xs">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
          <MapPin className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>Pilah Wilayah:</span>
        </div>

        <div className="flex items-center gap-2 flex-wrap flex-1 sm:max-w-xl">
          <div className="flex-1 min-w-[140px]">
            <select
              value={filterKabupaten}
              onChange={(e) => {
                setFilterKabupaten(e.target.value);
                setFilterKecamatan('');
                setCurrentPage(1);
              }}
              className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 focus:ring-2 focus:ring-emerald-500"
            >
              <option value="">Semua Kabupaten ({kabupatenOptions.length})</option>
              {kabupatenOptions.map((k, i) => (
                <option key={i} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </div>

          <div className="flex-1 min-w-[140px]">
            <select
              value={filterKecamatan}
              onChange={(e) => {
                setFilterKecamatan(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 focus:ring-2 focus:ring-emerald-500"
            >
              <option value="">Semua Kecamatan ({kecamatanOptions.length})</option>
              {kecamatanOptions.map((kc, i) => (
                <option key={i} value={kc}>
                  {kc}
                </option>
              ))}
            </select>
          </div>

          {(filterKabupaten || filterKecamatan) && (
            <button
              onClick={() => {
                setFilterKabupaten('');
                setFilterKecamatan('');
                setCurrentPage(1);
              }}
              className="px-2.5 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-bold transition cursor-pointer"
            >
              Reset
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <label className="text-[11px] font-bold text-slate-600">Tampilkan rekapitulasi berdasarkan:</label>
          <select value={recapSource} onChange={(e) => setRecapSource(e.target.value as 'erdkk' | 'sk_dinas')} className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-800">
            <option value="erdkk">e-RDKK</option>
            <option value="sk_dinas">SK Dinas</option>
          </select>
          <span className="text-[11px] font-medium text-slate-500">{activeSubTab === 'per_petani' || activeSubTab === 'per_poktan' || activeSubTab === 'per_kios' ? activeFarmers.length : '—'} Petani Terpilih</span>
        </div>
      </div>

      )}

      {/* Sub-tab Switcher (Compact) */}
      <div className="sipupuk-subtabs text-xs">
        {!initialKecamatan && (
        <button
          onClick={() => setActiveSubTab('per_wilayah')}
          className={`px-3.5 py-2 font-bold border-b-2 transition whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
            activeSubTab === 'per_wilayah'
              ? 'border-emerald-600 text-emerald-800 bg-emerald-50/50'
              : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <MapPin className="w-3.5 h-3.5 text-emerald-600" />
          <span>Per Wilayah</span>
          <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-emerald-100 text-emerald-800 font-bold">
            {wilayahSummary.length}
          </span>
        </button>
        )}

        <button
          onClick={() => setActiveSubTab('per_petani')}
          className={`px-3.5 py-2 font-bold border-b-2 transition whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
            activeSubTab === 'per_petani'
              ? 'border-emerald-600 text-emerald-800 bg-emerald-50/50'
              : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          <span>Per Petani (1 Thn)</span>
          <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-slate-200 text-slate-800 font-bold">
            {activeSubTab === 'per_petani' ? activeFarmers.length : '—'}
          </span>
        </button>

        <button
          onClick={() => setActiveSubTab('per_musim_tanam')}
          className={`px-3.5 py-2 font-bold border-b-2 transition whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
            activeSubTab === 'per_musim_tanam'
              ? 'border-emerald-600 text-emerald-800 bg-emerald-50/50'
              : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <Calendar className="w-3.5 h-3.5" />
          <span>Per Musim Tanam</span>
        </button>

        <button
          onClick={() => setActiveSubTab('per_komoditas')}
          className={`px-3.5 py-2 font-bold border-b-2 transition whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
            activeSubTab === 'per_komoditas'
              ? 'border-emerald-600 text-emerald-800 bg-emerald-50/50'
              : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <Sprout className="w-3.5 h-3.5" />
          <span>Per Komoditas</span>
        </button>

        <button
          onClick={() => setActiveSubTab('per_poktan')}
          className={`px-3.5 py-2 font-bold border-b-2 transition whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
            activeSubTab === 'per_poktan'
              ? 'border-emerald-600 text-emerald-800 bg-emerald-50/50'
              : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <Users className="w-3.5 h-3.5 text-emerald-600" />
          <span>Per Poktan</span>
          <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-emerald-100 text-emerald-800 font-bold">
            {poktanSummary.length}
          </span>
        </button>

        <button
          onClick={() => setActiveSubTab('per_bulan')}
          className={`px-3.5 py-2 font-bold border-b-2 transition whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
            activeSubTab === 'per_bulan'
              ? 'border-sky-600 text-sky-800 bg-sky-50/50'
              : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <Calendar className="w-3.5 h-3.5 text-sky-600" />
          <span>Alokasi Bulanan & F6</span>
        </button>

        <button
          onClick={() => setActiveSubTab('per_kios')}
          className={`px-3.5 py-2 font-bold border-b-2 transition whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
            activeSubTab === 'per_kios'
              ? 'border-emerald-600 text-emerald-800 bg-emerald-50/50'
              : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <Store className="w-3.5 h-3.5 text-purple-600" />
          <span>Kios PPTS</span>
          <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-purple-100 text-purple-800 font-bold">
            {kiosSummary.length}
          </span>
        </button>
      </div>

      {/* Sub-tab 0: Rekap per Wilayah with Sticky Table Header */}
      {activeSubTab === 'per_wilayah' && !initialKecamatan && (
        <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs overflow-hidden space-y-3 p-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-xs sm:text-sm font-bold text-slate-900">
                Rekapitulasi Alokasi Pupuk per Kabupaten & Kecamatan
              </h3>
            </div>
          </div>

          <div className="max-h-[65vh] overflow-y-auto border border-slate-200 rounded-xl shadow-xs">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-slate-800 text-white font-bold uppercase border-b border-slate-700 sticky top-0 z-20 shadow-xs text-[10px]">
                <tr className="bg-teal-950 text-teal-100">
                  <th colSpan={16} className="p-2.5 text-left">
                    <div className="flex items-center justify-between gap-2">
                      <span>Persentase SK Dinas dibanding total e-RDKK per jenis pupuk — proporsi diturunkan ke rincian berdasarkan alokasi e-RDKK.</span>
                      {filterKabupaten && filterKecamatan && (
                        hasMonthlySkForKecamatan(filterKabupaten, filterKecamatan)
                          ? <span className="rounded-lg bg-white/15 px-2.5 py-1 text-[10px] font-bold text-white">Sumber: breakdown SK bulanan</span>
                          : <button type="button" onClick={() => openSkEditor(filterKabupaten, filterKecamatan)} className="px-2.5 py-1 rounded-lg bg-white text-teal-900 text-[10px] font-black">
                              {getSkFor(filterKabupaten, filterKecamatan) ? 'Edit SK Dinas Legacy' : 'Input SK Dinas Legacy'}
                            </button>
                      )}
                    </div>
                  </th>
                </tr>

                <tr>
                  <th className="p-2.5 bg-slate-800">No</th>
                  <th className="p-2.5 bg-slate-800">Kabupaten</th>
                  <th className="p-2.5 bg-slate-800">Kecamatan</th>
                  <th className="p-2.5 bg-slate-800 text-center">Desa</th>
                  <th className="p-2.5 bg-slate-800 text-center">Poktan</th>
                  <th className="p-2.5 bg-slate-800 text-center">Kios</th>
                  <th className="p-2.5 bg-slate-800 text-center">Petani</th>
                  <th className="p-2.5 bg-slate-800 text-right">Luas (Ha)</th>
                  <th className="p-2.5 bg-slate-800 text-right text-blue-300">Urea</th>
                  <th className="p-2.5 bg-slate-800 text-right text-emerald-300">NPK</th>
                  <th className="p-2.5 bg-slate-800 text-right text-purple-300">SP-36</th>
                  <th className="p-2.5 bg-slate-800 text-right text-indigo-300">ZA</th>
                  <th className="p-2.5 bg-slate-800 text-right text-amber-300">Organik</th>
                  <th className="p-2.5 bg-slate-800 text-right text-lime-300">Org Cair</th>
                  <th className="p-2.5 bg-slate-800 text-right text-teal-300">NPK Khusus</th>
                  <th className="p-2.5 bg-slate-800 text-right text-teal-100">Basis: {recapSource === 'erdkk' ? 'e-RDKK' : 'SK Dinas'}</th>
                  <th className="p-2.5 bg-slate-800 text-right bg-emerald-950 text-emerald-200 font-black">
                    e-RDKK / SK Dinas
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {wilayahSummary.length === 0 ? (
                  <tr>
                    <td colSpan={16} className="p-6 text-center text-slate-400">
                      Tidak ada data wilayah yang sesuai filter.
                    </td>
                  </tr>
                ) : (
                  wilayahSummary.map((w, idx) => {
                    const sk = getSkFor(w.kabupaten, w.kecamatan);
                    const skStats = getSkStatsFor(w.kabupaten, w.kecamatan);
                    const scale = (skValue: number, base: number, original: number) => base > 0 ? original * skValue / base : 0;
                    const skUrea = scale(Number(sk?.urea || 0), skStats.totalUrea, w.ureaKg);
                    const skNpk = scale(Number(sk?.npk || 0), skStats.totalNpk, w.npkKg);
                    const skSp36 = scale(Number(sk?.sp36 || 0), skStats.totalSp36, w.sp36Kg);
                    const skZa = scale(Number(sk?.za || 0), skStats.totalZa, w.zaKg);
                    const skOrganik = scale(Number(sk?.organik || 0), skStats.totalOrganik, w.organikKg);
                    const skOrganikCair = scale(Number(sk?.organikCair || 0), skStats.totalOrganikCair, w.organikCairKg);
                    const skNpkFormula = scale(Number(sk?.npkFormula || 0), skStats.totalNpkFormula, w.npkFormulaKg);
                    const skTotal = skUrea + skNpk + skSp36 + skZa + skOrganik + skOrganikCair + skNpkFormula;
                    return (
                    <tr key={idx} className="hover:bg-slate-50 transition">
                      <td className="p-2.5 font-mono text-slate-400">{idx + 1}</td>
                      <td className="p-2.5 font-extrabold text-emerald-900">{w.kabupaten}</td>
                      <td className="p-2.5 font-bold text-teal-900">
                        {w.kecamatan}
                        <div className="mt-1 text-[9px]">
                          {hasMonthlySkForKecamatan(w.kabupaten, w.kecamatan)
                            ? <span className="font-bold text-emerald-700">Dari breakdown bulanan</span>
                            : <button type="button" onClick={() => openSkEditor(w.kabupaten, w.kecamatan)} className="text-teal-700 underline font-bold">
                                {sk ? 'Edit SK Dinas Legacy' : 'Input SK Dinas Legacy'}
                              </button>}
                        </div>
                      </td>
                      <td className="p-2.5 text-center font-semibold text-slate-700">{w.totalDesa}</td>
                      <td className="p-2.5 text-center font-semibold text-slate-700">{w.totalPoktan}</td>
                      <td className="p-2.5 text-center font-semibold text-purple-700">{w.totalKios}</td>
                      <td className="p-2.5 text-center font-bold text-slate-900 bg-slate-50/50">
                        {w.totalPetani} NIK
                      </td>
                      <td className="p-2.5 text-right font-semibold text-slate-800">{formatHa(w.totalLuasHa)}</td>
                      <td className="p-2.5 text-right font-medium text-blue-700">{recapSource === 'erdkk' ? formatKg(w.ureaKg) : (sk ? formatKg(skUrea) : '—')}</td>
                      <td className="p-2.5 text-right font-medium text-emerald-700">{recapSource === 'erdkk' ? formatKg(w.npkKg) : (sk ? formatKg(skNpk) : '—')}</td>
                      <td className="p-2.5 text-right font-medium text-purple-700">{recapSource === 'erdkk' ? formatKg(w.sp36Kg) : (sk ? formatKg(skSp36) : '—')}</td>
                      <td className="p-2.5 text-right font-medium text-indigo-700">{recapSource === 'erdkk' ? formatKg(w.zaKg) : (sk ? formatKg(skZa) : '—')}</td>
                      <td className="p-2.5 text-right font-medium text-amber-700">{recapSource === 'erdkk' ? formatKg(w.organikKg) : (sk ? formatKg(skOrganik) : '—')}</td>
                      <td className="p-2.5 text-right font-medium text-lime-700">{recapSource === 'erdkk' ? formatKg(w.organikCairKg) : (sk ? formatKg(skOrganikCair) : '—')}</td>
                      <td className="p-2.5 text-right font-medium text-teal-700">{recapSource === 'erdkk' ? formatKg(w.npkFormulaKg) : (sk ? formatKg(skNpkFormula) : '—')}</td>
                      <td className="p-2.5 text-right font-black text-emerald-900 bg-emerald-50">
                        {recapSource === 'erdkk' ? formatKg(w.totalPupukKg) : (sk ? formatKg(skTotal) : '—')}
                        {sk && <div className="text-[9px] text-teal-700 font-bold mt-1">SK: {displayKg(skTotal)} {displayUnitLabel}</div>}
                        {sk && <div className="text-[9px] text-slate-500 leading-relaxed">
                          Urea {skStats.totalUrea > 0 ? ((sk.urea / skStats.totalUrea) * 100).toFixed(2) : '—'}% ·
                          NPK {skStats.totalNpk > 0 ? ((sk.npk / skStats.totalNpk) * 100).toFixed(2) : '—'}% ·
                          SP-36 {skStats.totalSp36 > 0 ? ((Number(sk.sp36 || 0) / skStats.totalSp36) * 100).toFixed(2) : '—'}% ·
                          ZA {skStats.totalZa > 0 ? ((sk.za / skStats.totalZa) * 100).toFixed(2) : '—'}% ·
                          Organik {skStats.totalOrganik > 0 ? ((sk.organik / skStats.totalOrganik) * 100).toFixed(2) : '—'}% ·
                          Org Cair {skStats.totalOrganikCair > 0 ? ((Number(sk.organikCair || 0) / skStats.totalOrganikCair) * 100).toFixed(2) : '—'}% ·
                          NPK Khusus {skStats.totalNpkFormula > 0 ? ((Number(sk.npkFormula || 0) / skStats.totalNpkFormula) * 100).toFixed(2) : '—'}%
                        </div>}
                      </td>
                    </tr>
                    );
                  })
                )}
              </tbody>
              {wilayahSummary.length > 0 && (
                <tfoot className="bg-slate-900 text-white font-bold border-t-2 border-slate-700 sticky bottom-0 z-20 text-[10px]">
                  <tr>
                    <td colSpan={3} className="p-2.5 text-right uppercase font-black bg-slate-900">
                      Total Seluruh Wilayah
                    </td>
                    <td className="p-2.5 text-center bg-slate-900">
                      {new Set(activeRecords.map((r) => r.kodeDesa).filter(Boolean)).size}
                    </td>
                    <td className="p-2.5 text-center bg-slate-900">
                      {new Set(activeRecords.map((r) => (r.namaPoktan || '').trim()).filter(Boolean)).size}
                    </td>
                    <td className="p-2.5 text-center text-purple-300 bg-slate-900">
                      {new Set(activeRecords.map((r) => (r.kodeKios || r.namaKios || '').trim()).filter(Boolean)).size}
                    </td>
                    <td className="p-2.5 text-center text-emerald-300 font-black bg-slate-900">
                      {activeFarmers.length} NIK
                    </td>
                    <td className="p-2.5 text-right bg-slate-900">
                      {formatHa(wilayahSummary.reduce((acc, w) => acc + w.totalLuasHa, 0))}
                    </td>
                    <td className="p-2.5 text-right text-blue-300 bg-slate-900">
                      {displayKg(recapSource === 'erdkk' ? wilayahSummary.reduce((acc, w) => acc + w.ureaKg, 0) : annualDistribution.urea)}
                    </td>
                    <td className="p-2.5 text-right text-emerald-300 bg-slate-900">
                      {displayKg(recapSource === 'erdkk' ? wilayahSummary.reduce((acc, w) => acc + w.npkKg, 0) : annualDistribution.npk)}
                    </td>
                    <td className="p-2.5 text-right text-purple-300 bg-slate-900">
                      {displayKg(recapSource === 'erdkk' ? wilayahSummary.reduce((acc, w) => acc + w.sp36Kg, 0) : annualDistribution.sp36)}
                    </td>
                    <td className="p-2.5 text-right text-indigo-300 bg-slate-900">
                      {displayKg(recapSource === 'erdkk' ? wilayahSummary.reduce((acc, w) => acc + w.zaKg, 0) : annualDistribution.za)}
                    </td>
                    <td className="p-2.5 text-right text-amber-300 bg-slate-900">
                      {displayKg(recapSource === 'erdkk' ? wilayahSummary.reduce((acc, w) => acc + w.organikKg, 0) : annualDistribution.organik)}
                    </td>
                    <td className="p-2.5 text-right text-lime-300 bg-slate-900">
                      {displayKg(recapSource === 'erdkk' ? wilayahSummary.reduce((acc, w) => acc + w.organikCairKg, 0) : annualDistribution.organikCair)}
                    </td>
                    <td className="p-2.5 text-right text-teal-300 bg-slate-900">
                      {displayKg(recapSource === 'erdkk' ? wilayahSummary.reduce((acc, w) => acc + w.npkFormulaKg, 0) : annualDistribution.npkFormula)}
                    </td>
                    <td className="p-2.5 text-right bg-emerald-800 text-white font-black">
                      {displayKg(recapSource === 'erdkk' ? wilayahSummary.reduce((acc, w) => acc + w.totalPupukKg, 0) : annualDistribution.total)}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}

          {activeSubTab === 'per_wilayah' && (
          <div className="space-y-2 pt-3">
            <div>
              <h4 className="text-xs font-black text-slate-900">Rincian Alokasi per Desa</h4>
              <p className="text-[10px] text-slate-500">Angka SK Dinas dibagikan proporsional terhadap alokasi e-RDKK setiap jenis pupuk pada kecamatan terkait.</p>
            </div>
            <div className="max-h-[55vh] overflow-auto border border-slate-200 rounded-xl">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-slate-800 text-white sticky top-0 z-10 text-[10px]">
                  <tr>
                    <th className="p-2.5">Kabupaten</th><th className="p-2.5">Kecamatan</th><th className="p-2.5">Desa</th>
                    <th className="p-2.5 text-right">Urea</th><th className="p-2.5 text-right">NPK</th>
                    <th className="p-2.5 text-right">SP-36</th><th className="p-2.5 text-right">ZA</th>
                    <th className="p-2.5 text-right">Organik</th><th className="p-2.5 text-right">Org Cair</th>
                    <th className="p-2.5 text-right">NPK Khusus</th><th className="p-2.5 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {skDesaSummary.map((d, idx) => {
                    const value = recapSource === 'erdkk' ? d.erdkk : d.sk;
                    return <tr key={idx} className="hover:bg-slate-50">
                      <td className="p-2.5 font-semibold">{d.kabupaten}</td><td className="p-2.5">{d.kecamatan}</td>
                      <td className="p-2.5 font-bold text-emerald-800">{d.desa}</td>
                      <td className="p-2.5 text-right">{displayKg(value.urea)}</td><td className="p-2.5 text-right">{displayKg(value.npk)}</td>
                      <td className="p-2.5 text-right">{displayKg(value.sp36)}</td><td className="p-2.5 text-right">{displayKg(value.za)}</td>
                      <td className="p-2.5 text-right">{displayKg(value.organik)}</td><td className="p-2.5 text-right">{displayKg(value.organikCair)}</td>
                      <td className="p-2.5 text-right">{displayKg(value.npkFormula)}</td>
                      <td className="p-2.5 text-right font-black text-emerald-900">{displayKg(value.total)}</td>
                    </tr>;
                  })}
                  {skDesaSummary.length === 0 && <tr><td colSpan={11} className="p-5 text-center text-slate-400">Tidak ada data desa.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
          )}




      {/* Sub-tab 1: Rekap per Petani with Sticky Table Header */}
      {activeSubTab === 'per_petani' && (
        <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs overflow-hidden space-y-3 p-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder="Cari Petani, NIK, Poktan..."
                className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div className="text-[11px] text-slate-500">
              Menampilkan {paginatedFarmers.length} dari {filteredFarmers.length} Petani
            </div>
          </div>

          <div className="max-h-[65vh] overflow-y-auto border border-slate-200 rounded-xl shadow-xs">
            <table data-export-title="Rekapitulasi Alokasi per Petani" data-export-filter={activeFilterText} data-export-rows={filteredFarmersPdfRowsJson} className="w-full text-xs text-left border-collapse">
              <thead className="bg-slate-100 text-slate-700 font-bold uppercase border-b border-slate-200 sticky top-0 z-20 shadow-xs text-[10px]">
                <tr>
                  <th className="p-2.5 bg-slate-100">No KTP (NIK)</th>
                  <th className="p-2.5 bg-slate-100">Nama Petani</th>
                  <th className="p-2.5 bg-slate-100">Kelompok Tani (Poktan)</th>
                  <th className="p-2.5 bg-slate-100">Kios Pengecer (PPTS)</th>
                  <th className="p-2.5 bg-slate-100">Komoditas</th>
                  <th className="p-2.5 bg-slate-100 text-right">Luas (Ha)</th>
                  <th className="p-2.5 bg-slate-100 text-right text-blue-800">Urea</th>
                  <th className="p-2.5 bg-slate-100 text-right text-emerald-800">NPK</th>
                  <th className="p-2.5 bg-slate-100 text-right text-purple-800">SP-36</th>
                  <th className="p-2.5 bg-slate-100 text-right text-indigo-800">ZA</th>
                  <th className="p-2.5 bg-slate-100 text-right text-amber-800">Organik</th>
                  <th className="p-2.5 bg-slate-100 text-right text-lime-800">Org Cair</th>
                  <th className="p-2.5 bg-slate-100 text-right text-teal-800">NPK Khusus</th>
                  <th className="p-2.5 bg-slate-100 text-right bg-emerald-100 text-emerald-950 font-black">Grand Total</th>
                  <th className="p-2.5 bg-slate-100 text-center">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {paginatedFarmers.map((f) => {
                  const displayAllocation = recapSource === 'erdkk' ? {
                    urea: f.totalUrea1Tahun, npk: f.totalNpk1Tahun, sp36: f.totalSp361Tahun || 0,
                    za: f.totalZa1Tahun, organik: f.totalOrganik1Tahun, organikCair: f.totalOrganikCair1Tahun || 0,
                    npkFormula: f.totalNpkFormula1Tahun, total: f.grandTotalPupuk1Tahun,
                  } : getSkAllocationForRows(
                    recordsByFarmerKey.get(getFarmerAllocationKey(f)) || []
                  ).annual;
                  return (
                  <tr key={getFarmerAllocationKey(f)} className="hover:bg-slate-50">
                    <td className="p-2.5 font-mono font-medium text-slate-700">{f.ktp}</td>
                    <td className="p-2.5 font-bold text-slate-900">{f.namaPetani}</td>
                    <td className="p-2.5 font-medium text-slate-700">{f.poktanList.join(', ')}</td>
                    <td className="p-2.5">
                      {f.kiosList.map((k, kIdx) => (
                        <div key={kIdx} className="text-[11px]">
                          <span className="font-bold text-slate-900">{resolveKiosName(k.kode, k.nama)}</span>
                        </div>
                      ))}
                    </td>
                    <td className="p-2.5 text-slate-600">{f.komoditasList.join(', ') || '-'}</td>
                    <td className="p-2.5 text-right font-medium">{formatHa(f.maxLuasLahanMT)}</td>
                    <td className="p-2.5 text-right font-semibold text-blue-700">{displayKg(displayAllocation.urea)}</td>
                    <td className="p-2.5 text-right font-semibold text-emerald-700">{displayKg(displayAllocation.npk)}</td>
                    <td className="p-2.5 text-right font-semibold text-purple-700">{displayKg(displayAllocation.sp36)}</td>
                    <td className="p-2.5 text-right font-semibold text-indigo-700">{displayKg(displayAllocation.za)}</td>
                    <td className="p-2.5 text-right font-semibold text-amber-700">{displayKg(displayAllocation.organik)}</td>
                    <td className="p-2.5 text-right font-semibold text-lime-700">{displayKg(displayAllocation.organikCair)}</td>
                    <td className="p-2.5 text-right font-semibold text-teal-700">{displayKg(displayAllocation.npkFormula)}</td>
                    <td className="p-2.5 text-right font-black text-emerald-900 bg-emerald-50">{displayKg(displayAllocation.total)}</td>
                    <td className="p-2.5 text-center">
                      <button
                        onClick={() => onSelectFarmer(f)}
                        className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold cursor-pointer"
                      >
                        Detail
                      </button>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-2 text-xs">
              <span className="text-slate-500">
                Halaman {currentPage} dari {totalPages}
              </span>
              <div className="flex gap-1">
                <button
                  disabled={currentPage === 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="px-2.5 py-1 rounded bg-slate-100 disabled:opacity-50 font-semibold cursor-pointer"
                >
                  Sebelumnya
                </button>
                <button
                  disabled={currentPage === totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="px-2.5 py-1 rounded bg-slate-100 disabled:opacity-50 font-semibold cursor-pointer"
                >
                  Selanjutnya
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Sub-tab 2: Rekap per Musim Tanam */}
      {activeSubTab === 'per_musim_tanam' && (
        <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs p-4 space-y-4">
          <div>
            <h3 className="text-xs sm:text-sm font-bold text-slate-900">Perbandingan Alokasi Antar Musim Tanam (MT)</h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {/* MT1 */}
            <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/40 text-xs">
              <div className="flex items-center justify-between pb-2.5 border-b border-emerald-200 font-bold">
                <span className="flex items-center gap-1.5 text-emerald-950">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-600"></span>
                  MT1 (Rendeng)
                </span>
                <span className="text-emerald-700">{formatHa(mtSummary.mt1.luas)} Ha</span>
              </div>
              <div className="mt-3 space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-600">Urea:</span>
                  <span className="font-bold text-blue-700">{displayKg(displayMtDistribution.mt1.urea)} {displayUnitLabel}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">NPK Phonska:</span>
                  <span className="font-bold text-emerald-700">{displayKg(displayMtDistribution.mt1.npk)} {displayUnitLabel}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">SP-36:</span>
                  <span className="font-bold text-purple-700">{displayKg(displayMtDistribution.mt1.sp36)} {displayUnitLabel}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">ZA:</span>
                  <span className="font-bold text-indigo-700">{displayKg(displayMtDistribution.mt1.za)} {displayUnitLabel}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Organik:</span>
                  <span className="font-bold text-amber-700">{displayKg(displayMtDistribution.mt1.organik)} {displayUnitLabel}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Organik Cair:</span>
                  <span className="font-bold text-lime-700">{displayKg(displayMtDistribution.mt1.organikCair)} L</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">NPK Formula Khusus:</span>
                  <span className="font-bold text-teal-700">{displayKg(displayMtDistribution.mt1.npkFormula)} {displayUnitLabel}</span>
                </div>
                <div className="flex justify-between pt-2 text-xs font-black text-emerald-950 border-t border-emerald-200">
                  <span>Total MT1:</span>
                  <span>{displayKg(displayMtDistribution.mt1.total)} {displayUnitLabel}</span>
                </div>
              </div>
            </div>

            {/* MT2 */}
            <div className="p-4 rounded-xl border border-teal-200 bg-teal-50/40 text-xs">
              <div className="flex items-center justify-between pb-2.5 border-b border-teal-200 font-bold">
                <span className="flex items-center gap-1.5 text-teal-950">
                  <span className="w-2.5 h-2.5 rounded-full bg-teal-600"></span>
                  MT2 (Gadu I)
                </span>
                <span className="text-teal-700">{formatHa(mtSummary.mt2.luas)} Ha</span>
              </div>
              <div className="mt-3 space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-600">Urea:</span>
                  <span className="font-bold text-blue-700">{displayKg(displayMtDistribution.mt2.urea)} {displayUnitLabel}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">NPK Phonska:</span>
                  <span className="font-bold text-emerald-700">{displayKg(displayMtDistribution.mt2.npk)} {displayUnitLabel}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">SP-36:</span>
                  <span className="font-bold text-purple-700">{displayKg(displayMtDistribution.mt2.sp36)} {displayUnitLabel}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">ZA:</span>
                  <span className="font-bold text-indigo-700">{displayKg(displayMtDistribution.mt2.za)} {displayUnitLabel}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Organik:</span>
                  <span className="font-bold text-amber-700">{displayKg(displayMtDistribution.mt2.organik)} {displayUnitLabel}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Organik Cair:</span>
                  <span className="font-bold text-lime-700">{displayKg(displayMtDistribution.mt2.organikCair)} L</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">NPK Formula Khusus:</span>
                  <span className="font-bold text-teal-700">{displayKg(displayMtDistribution.mt2.npkFormula)} {displayUnitLabel}</span>
                </div>
                <div className="flex justify-between pt-2 text-xs font-black text-teal-950 border-t border-teal-200">
                  <span>Total MT2:</span>
                  <span>{displayKg(displayMtDistribution.mt2.total)} {displayUnitLabel}</span>
                </div>
              </div>
            </div>

            {/* MT3 */}
            <div className="p-4 rounded-xl border border-amber-200 bg-amber-50/40 text-xs">
              <div className="flex items-center justify-between pb-2.5 border-b border-amber-200 font-bold">
                <span className="flex items-center gap-1.5 text-amber-950">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-600"></span>
                  MT3 (Palawija)
                </span>
                <span className="text-amber-700">{formatHa(mtSummary.mt3.luas)} Ha</span>
              </div>
              <div className="mt-3 space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-600">Urea:</span>
                  <span className="font-bold text-blue-700">{displayKg(displayMtDistribution.mt3.urea)} {displayUnitLabel}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">NPK Phonska:</span>
                  <span className="font-bold text-emerald-700">{displayKg(displayMtDistribution.mt3.npk)} {displayUnitLabel}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">SP-36:</span>
                  <span className="font-bold text-purple-700">{displayKg(displayMtDistribution.mt3.sp36)} {displayUnitLabel}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">ZA:</span>
                  <span className="font-bold text-indigo-700">{displayKg(displayMtDistribution.mt3.za)} {displayUnitLabel}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Organik:</span>
                  <span className="font-bold text-amber-700">{displayKg(displayMtDistribution.mt3.organik)} {displayUnitLabel}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Organik Cair:</span>
                  <span className="font-bold text-lime-700">{displayKg(displayMtDistribution.mt3.organikCair)} L</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">NPK Formula Khusus:</span>
                  <span className="font-bold text-teal-700">{displayKg(displayMtDistribution.mt3.npkFormula)} {displayUnitLabel}</span>
                </div>
                <div className="flex justify-between pt-2 text-xs font-black text-amber-950 border-t border-amber-200">
                  <span>Total MT3:</span>
                  <span>{displayKg(displayMtDistribution.mt3.total)} {displayUnitLabel}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}



      {/* Sub-tab 3: Rekap per Komoditas with Sticky Table Header */}
      {activeSubTab === 'per_komoditas' && (
        <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs p-4 space-y-3">
          <div>
            <h3 className="text-xs sm:text-sm font-bold text-slate-900">Rekapitulasi Alokasi Berdasarkan Komoditas</h3>
          </div>

          <div className="max-h-[65vh] overflow-y-auto border border-slate-200 rounded-xl shadow-xs">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-slate-100 text-slate-700 font-bold uppercase border-b border-slate-200 sticky top-0 z-20 shadow-xs text-[10px]">
                <tr>
                  <th className="p-2.5 bg-slate-100">Komoditas</th>
                  <th className="p-2.5 bg-slate-100">Subsektor</th>
                  <th className="p-2.5 bg-slate-100 text-center">Petani</th>
                  <th className="p-2.5 bg-slate-100 text-right">Luas (Ha)</th>
                  <th className="p-2.5 bg-slate-100 text-right text-blue-800">Urea</th>
                  <th className="p-2.5 bg-slate-100 text-right text-emerald-800">NPK</th>
                  <th className="p-2.5 bg-slate-100 text-right text-purple-800">SP-36</th>
                  <th className="p-2.5 bg-slate-100 text-right text-indigo-800">ZA</th>
                  <th className="p-2.5 bg-slate-100 text-right text-amber-800">Organik</th>
                  <th className="p-2.5 bg-slate-100 text-right text-lime-800">Org Cair</th>
                  <th className="p-2.5 bg-slate-100 text-right text-teal-800">NPK Khusus</th>
                  <th className="p-2.5 bg-slate-100 text-right bg-emerald-100 text-emerald-950 font-black">Total Pupuk</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {commodityList.map((c, i) => (
                  <tr key={i} className="hover:bg-slate-50">
                    <td className="p-2.5 font-bold text-slate-900">{c.komoditas}</td>
                    <td className="p-2.5 text-slate-600">{c.subsektor}</td>
                    <td className="p-2.5 text-center font-semibold text-slate-800">{c.totalPetani} NIK</td>
                    <td className="p-2.5 text-right font-medium">{formatHa(c.totalLuasHa)}</td>
                    <td className="p-2.5 text-right font-semibold text-blue-700">{displayKg(c.ureaKg)}</td>
                    <td className="p-2.5 text-right font-semibold text-emerald-700">{displayKg(c.npkKg)}</td>
                    <td className="p-2.5 text-right font-semibold text-purple-700">{displayKg(c.sp36Kg)}</td>
                    <td className="p-2.5 text-right font-semibold text-indigo-700">{displayKg(c.zaKg)}</td>
                    <td className="p-2.5 text-right font-semibold text-amber-700">{displayKg(c.organikKg)}</td>
                    <td className="p-2.5 text-right font-semibold text-lime-700">{displayKg(c.organikCairKg)}</td>
                    <td className="p-2.5 text-right font-semibold text-teal-700">{displayKg(c.npkFormulaKg)}</td>
                    <td className="p-2.5 text-right font-black text-emerald-900 bg-emerald-50">{displayKg(c.totalPupukKg)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Sub-tab 4: Rekap per Poktan with Alokasi, Transaksi & Sisa Alokasi */}
      {activeSubTab === 'per_poktan' && (
        <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs p-4 space-y-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchPoktan}
                onChange={(e) => setSearchPoktan(e.target.value)}
                placeholder="Cari Kelompok Tani, Gapoktan, Desa..."
                className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            {/* View Mode Switcher for Poktan */}
            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200 self-start md:self-auto flex-wrap">
              <button
                type="button"
                onClick={() => setPoktanViewMode('all')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-extrabold cursor-pointer transition ${
                  poktanViewMode === 'all'
                    ? 'bg-emerald-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                ⚡ Rekap Utama (Alokasi, Tebus, Sisa)
              </button>
              <button
                type="button"
                onClick={() => setPoktanViewMode('alokasi')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-extrabold cursor-pointer transition ${
                  poktanViewMode === 'alokasi'
                    ? 'bg-blue-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                📊 Alokasi {recapSource === 'erdkk' ? 'e-RDKK' : 'SK Dinas'}
              </button>
              <button
                type="button"
                onClick={() => setPoktanViewMode('tebus')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-extrabold cursor-pointer transition ${
                  poktanViewMode === 'tebus'
                    ? 'bg-indigo-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                🛒 Realisasi Transaksi
              </button>
              <button
                type="button"
                onClick={() => setPoktanViewMode('sisa')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-extrabold cursor-pointer transition ${
                  poktanViewMode === 'sisa'
                    ? 'bg-amber-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                📉 Sisa Alokasi
              </button>
            </div>
          </div>

          <div className="text-[11px] text-slate-500 flex items-center justify-between">
            <span>Total {filteredPoktanList.length} Kelompok Tani Terpilah Per Desa & PPTS</span>
            <span className="font-semibold text-slate-600">
              Mode: {poktanViewMode === 'all' ? 'Rekap Ringkas & Monitoring' : poktanViewMode === 'alokasi' ? 'Detail Alokasi e-RDKK' : poktanViewMode === 'tebus' ? 'Detail Realisasi Transaksi' : 'Detail Sisa Alokasi'}
            </span>
          </div>

          <div className="max-h-[65vh] overflow-y-auto border border-slate-200 rounded-xl shadow-xs">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-slate-100 text-slate-700 font-bold uppercase border-b border-slate-200 sticky top-0 z-20 shadow-xs text-[10px]">
                {poktanViewMode === 'all' && (
                  <tr>
                    <th className="p-2.5 bg-slate-100">No</th>
                    <th className="p-2.5 bg-slate-100">Kelompok Tani (Poktan) & Wilayah</th>
                    <th className="p-2.5 bg-slate-100">PPTS Pengecer</th>
                    <th className="p-2.5 bg-slate-100 text-center">Petani</th>
                    <th className="p-2.5 bg-slate-100 text-right text-blue-900 bg-blue-50/80">Total Alokasi</th>
                    <th className="p-2.5 bg-slate-100 text-right text-indigo-900 bg-indigo-50/80">Total Tebus (KT+IP)</th>
                    <th className="p-2.5 bg-slate-100 text-right text-emerald-950 bg-emerald-100/90 font-black">Sisa Alokasi</th>
                    <th className="p-2.5 bg-slate-100 text-center">Penyerapan</th>
                    <th className="p-2.5 bg-slate-100 text-center">Status Kuota</th>
                  </tr>
                )}
                {poktanViewMode === 'alokasi' && (
                  <tr>
                    <th className="p-2.5 bg-slate-100">No</th>
                    <th className="p-2.5 bg-slate-100">Kelompok Tani</th>
                    <th className="p-2.5 bg-slate-100">Desa & Wilayah</th>
                    <th className="p-2.5 bg-slate-100">Gapoktan</th>
                    <th className="p-2.5 bg-slate-100 text-center">Petani</th>
                    <th className="p-2.5 bg-slate-100 text-right">Luas (Ha)</th>
                    <th className="p-2.5 bg-slate-100 text-right text-blue-800">Urea</th>
                    <th className="p-2.5 bg-slate-100 text-right text-emerald-800">NPK</th>
                    <th className="p-2.5 bg-slate-100 text-right text-purple-800">SP-36</th>
                    <th className="p-2.5 bg-slate-100 text-right text-indigo-800">ZA</th>
                    <th className="p-2.5 bg-slate-100 text-right text-amber-800">Organik</th>
                    <th className="p-2.5 bg-slate-100 text-right text-lime-800">Org Cair</th>
                    <th className="p-2.5 bg-slate-100 text-right text-teal-800">NPK Khusus</th>
                    <th className="p-2.5 bg-slate-100 text-right bg-blue-100 text-blue-950 font-black">Total Alokasi</th>
                  </tr>
                )}
                {poktanViewMode === 'tebus' && (
                  <tr>
                    <th className="p-2.5 bg-slate-100">No</th>
                    <th className="p-2.5 bg-slate-100">Kelompok Tani</th>
                    <th className="p-2.5 bg-slate-100">Desa & Wilayah</th>
                    <th className="p-2.5 bg-slate-100">PPTS Pengecer</th>
                    <th className="p-2.5 bg-slate-100 text-center">Petani</th>
                    <th className="p-2.5 bg-slate-100 text-right text-blue-800">Urea Tebus</th>
                    <th className="p-2.5 bg-slate-100 text-right text-emerald-800">NPK Tebus</th>
                    <th className="p-2.5 bg-slate-100 text-right text-purple-800">SP-36 Tebus</th>
                    <th className="p-2.5 bg-slate-100 text-right text-indigo-800">ZA Tebus</th>
                    <th className="p-2.5 bg-slate-100 text-right text-amber-800">Organik Tebus</th>
                    <th className="p-2.5 bg-slate-100 text-right text-lime-800">Org Cair Tebus</th>
                    <th className="p-2.5 bg-slate-100 text-right text-teal-800">NPK Khusus</th>
                    <th className="p-2.5 bg-slate-100 text-right bg-indigo-100 text-indigo-950 font-black">Total Tebus</th>
                  </tr>
                )}
                {poktanViewMode === 'sisa' && (
                  <tr>
                    <th className="p-2.5 bg-slate-100">No</th>
                    <th className="p-2.5 bg-slate-100">Kelompok Tani</th>
                    <th className="p-2.5 bg-slate-100">Desa & Wilayah</th>
                    <th className="p-2.5 bg-slate-100">PPTS Pengecer</th>
                    <th className="p-2.5 bg-slate-100 text-center">Petani</th>
                    <th className="p-2.5 bg-slate-100 text-right text-blue-800">Sisa Urea</th>
                    <th className="p-2.5 bg-slate-100 text-right text-emerald-800">Sisa NPK</th>
                    <th className="p-2.5 bg-slate-100 text-right text-purple-800">Sisa SP-36</th>
                    <th className="p-2.5 bg-slate-100 text-right text-indigo-800">Sisa ZA</th>
                    <th className="p-2.5 bg-slate-100 text-right text-amber-800">Sisa Organik</th>
                    <th className="p-2.5 bg-slate-100 text-right text-lime-800">Sisa Org Cair</th>
                    <th className="p-2.5 bg-slate-100 text-right text-teal-800">Sisa NPK Khusus</th>
                    <th className="p-2.5 bg-slate-100 text-right bg-emerald-100 text-emerald-950 font-black">Total Sisa</th>
                  </tr>
                )}
              </thead>
              <tbody className="divide-y divide-slate-200">
                {paginatedPoktanList.map((p, idx) => {
                  const displayAllocation = recapSource === 'erdkk' ? p.alokasi : scaleBreakdownForScope(p.alokasi, p.namaKabupaten, p.namaKecamatan);
                  const penyerapan = p.alokasi.total > 0 ? (p.tebus.total / p.alokasi.total) * 100 : 0;
                  return (
                    <React.Fragment key={idx}>
                      {poktanViewMode === 'all' && (
                        <tr className="hover:bg-slate-50">
                          <td className="p-2.5 font-mono text-slate-400">{(currentPoktanPage - 1) * itemsPerPage + idx + 1}</td>
                          <td className="p-2.5">
                            <div className="font-extrabold text-slate-900">{p.namaPoktan}</div>
                            <div className="text-[10px] text-slate-500 font-semibold mt-0.5">
                              Desa {p.namaDesa} &bull; Kec. {p.namaKecamatan}
                            </div>
                          </td>
                          <td className="p-2.5 font-medium text-slate-700">{p.namaPpts}</td>
                          <td className="p-2.5 text-center font-bold text-slate-800">{p.petani.size} NIK</td>
                          <td className="p-2.5 text-right font-bold text-blue-700 bg-blue-50/40">{displayKg(p.alokasi.total)} {displayUnitLabel}{recapSource === 'sk_dinas' && <div className="text-[9px] text-teal-700 font-bold">SK Dinas: {displayKg(displayAllocation.total)} {displayUnitLabel}</div>}</td>
                          <td className="p-2.5 text-right font-bold text-indigo-700 bg-indigo-50/40">{displayKg(p.tebus.total)} {displayUnitLabel}</td>
                          <td className="p-2.5 text-right font-black text-emerald-900 bg-emerald-50">{displayKg(p.sisa.total)} {displayUnitLabel}</td>
                          <td className="p-2.5 text-center font-bold font-mono text-slate-700">{penyerapan.toFixed(1)}%</td>
                          <td className="p-2.5 text-center">
                            {p.status === 'MELEBIHI' ? (
                              <span className="px-2 py-0.5 rounded text-[10px] font-black bg-rose-100 text-rose-800 border border-rose-300">
                                MELEBIHI
                              </span>
                            ) : p.status === 'SESUAI' ? (
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                                SESUAI
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded text-[10px] font-medium bg-slate-100 text-slate-600 border border-slate-300">
                                BELUM TEBUS
                              </span>
                            )}
                          </td>
                        </tr>
                      )}

                      {poktanViewMode === 'alokasi' && (
                        <tr className="hover:bg-slate-50">
                          <td className="p-2.5 font-mono text-slate-400">{(currentPoktanPage - 1) * itemsPerPage + idx + 1}</td>
                          <td className="p-2.5 font-bold text-slate-900">{p.namaPoktan}</td>
                          <td className="p-2.5">
                            <div className="font-extrabold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md inline-block text-[11px]">
                              {p.namaDesa}
                            </div>
                            <div className="text-[10px] text-slate-500 font-semibold mt-0.5">
                              Kec. {p.namaKecamatan} &bull; {p.namaKabupaten}
                            </div>
                          </td>
                          <td className="p-2.5 text-slate-600">{p.gapoktan}</td>
                          <td className="p-2.5 text-center font-bold text-slate-800">{p.petani.size} NIK</td>
                          <td className="p-2.5 text-right font-medium">{formatHa(p.luasLahan)}</td>
                          <td className="p-2.5 text-right font-semibold text-blue-700">{displayKg(displayAllocation.urea)}</td>
                          <td className="p-2.5 text-right font-semibold text-emerald-700">{displayKg(displayAllocation.npk)}</td>
                          <td className="p-2.5 text-right font-semibold text-purple-700">{displayKg(displayAllocation.sp36)}</td>
                          <td className="p-2.5 text-right font-semibold text-indigo-700">{displayKg(displayAllocation.za)}</td>
                          <td className="p-2.5 text-right font-semibold text-amber-700">{displayKg(displayAllocation.organik)}</td>
                          <td className="p-2.5 text-right font-semibold text-lime-700">{displayKg(displayAllocation.organikCair)}</td>
                          <td className="p-2.5 text-right font-semibold text-teal-700">{displayKg(displayAllocation.npkFormula)}</td>
                          <td className="p-2.5 text-right font-black text-blue-900 bg-blue-50">{displayKg(displayAllocation.total)}</td>
                        </tr>
                      )}

                      {poktanViewMode === 'tebus' && (
                        <tr className="hover:bg-slate-50">
                          <td className="p-2.5 font-mono text-slate-400">{(currentPoktanPage - 1) * itemsPerPage + idx + 1}</td>
                          <td className="p-2.5 font-bold text-slate-900">{p.namaPoktan}</td>
                          <td className="p-2.5">
                            <div className="font-extrabold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md inline-block text-[11px]">
                              {p.namaDesa}
                            </div>
                          </td>
                          <td className="p-2.5 font-medium text-slate-700">{p.namaPpts}</td>
                          <td className="p-2.5 text-center font-bold text-slate-800">{p.petani.size} NIK</td>
                          <td className="p-2.5 text-right font-semibold text-blue-700">{displayKg(p.tebus.urea)}</td>
                          <td className="p-2.5 text-right font-semibold text-emerald-700">{displayKg(p.tebus.npk)}</td>
                          <td className="p-2.5 text-right font-semibold text-purple-700">{displayKg(p.tebus.sp36)}</td>
                          <td className="p-2.5 text-right font-semibold text-indigo-700">{displayKg(p.tebus.za)}</td>
                          <td className="p-2.5 text-right font-semibold text-amber-700">{displayKg(p.tebus.organik)}</td>
                          <td className="p-2.5 text-right font-semibold text-lime-700">{displayKg(p.tebus.organikCair)}</td>
                          <td className="p-2.5 text-right font-semibold text-teal-700">{displayKg(p.tebus.npkFormula)}</td>
                          <td className="p-2.5 text-right font-black text-indigo-900 bg-indigo-50">{displayKg(p.tebus.total)}</td>
                        </tr>
                      )}

                      {poktanViewMode === 'sisa' && (
                        <tr className="hover:bg-slate-50">
                          <td className="p-2.5 font-mono text-slate-400">{(currentPoktanPage - 1) * itemsPerPage + idx + 1}</td>
                          <td className="p-2.5 font-bold text-slate-900">{p.namaPoktan}</td>
                          <td className="p-2.5">
                            <div className="font-extrabold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md inline-block text-[11px]">
                              {p.namaDesa}
                            </div>
                          </td>
                          <td className="p-2.5 font-medium text-slate-700">{p.namaPpts}</td>
                          <td className="p-2.5 text-center font-bold text-slate-800">{p.petani.size} NIK</td>
                          <td className="p-2.5 text-right font-semibold text-blue-700">{displayKg(p.sisa.urea)}</td>
                          <td className="p-2.5 text-right font-semibold text-emerald-700">{displayKg(p.sisa.npk)}</td>
                          <td className="p-2.5 text-right font-semibold text-purple-700">{displayKg(p.sisa.sp36)}</td>
                          <td className="p-2.5 text-right font-semibold text-indigo-700">{displayKg(p.sisa.za)}</td>
                          <td className="p-2.5 text-right font-semibold text-amber-700">{displayKg(p.sisa.organik)}</td>
                          <td className="p-2.5 text-right font-semibold text-lime-700">{displayKg(p.sisa.organikCair)}</td>
                          <td className="p-2.5 text-right font-semibold text-teal-700">{displayKg(p.sisa.npkFormula)}</td>
                          <td className="p-2.5 text-right font-black text-emerald-900 bg-emerald-50">{displayKg(p.sisa.total)}</td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
          {filteredPoktanList.length > 0 && (
            <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
              <span className="text-xs text-slate-500">Menampilkan {((currentPoktanPage - 1) * itemsPerPage + 1).toLocaleString('id-ID')}–{Math.min(currentPoktanPage * itemsPerPage, filteredPoktanList.length).toLocaleString('id-ID')} dari {filteredPoktanList.length.toLocaleString('id-ID')} Poktan</span>
              <div className="flex items-center gap-2">
                <button type="button" disabled={currentPoktanPage <= 1} onClick={() => setCurrentPoktanPage(page => Math.max(1, page - 1))} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold disabled:opacity-40">Sebelumnya</button>
                <span className="text-xs font-bold text-slate-600">{currentPoktanPage}/{totalPoktanPages}</span>
                <button type="button" disabled={currentPoktanPage >= totalPoktanPages} onClick={() => setCurrentPoktanPage(page => Math.min(totalPoktanPages, page + 1))} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold disabled:opacity-40">Berikutnya</button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Sub-tab 5: Kios Pengecer Resmi (PPTS) with Alokasi, Transaksi & Sisa Alokasi */}
      {activeSubTab === 'per_kios' && (
        <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs p-4 space-y-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchKios}
                onChange={(e) => setSearchKios(e.target.value)}
                placeholder="Cari Kode, Nama Kios Pengecer, Status..."
                className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            {/* View Mode Switcher for Kios */}
            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200 self-start md:self-auto flex-wrap">
              <button
                type="button"
                onClick={() => setKiosViewMode('all')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-extrabold cursor-pointer transition ${
                  kiosViewMode === 'all'
                    ? 'bg-emerald-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                ⚡ Rekap Utama (Alokasi, Tebus, Sisa)
              </button>
              <button
                type="button"
                onClick={() => setKiosViewMode('alokasi')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-extrabold cursor-pointer transition ${
                  kiosViewMode === 'alokasi'
                    ? 'bg-blue-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                📊 Alokasi {recapSource === 'erdkk' ? 'e-RDKK' : 'SK Dinas'}
              </button>
              <button
                type="button"
                onClick={() => setKiosViewMode('tebus')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-extrabold cursor-pointer transition ${
                  kiosViewMode === 'tebus'
                    ? 'bg-indigo-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                🛒 Realisasi Transaksi
              </button>
              <button
                type="button"
                onClick={() => setKiosViewMode('sisa')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-extrabold cursor-pointer transition ${
                  kiosViewMode === 'sisa'
                    ? 'bg-amber-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                📉 Sisa Alokasi
              </button>
            </div>
          </div>

          <div className="text-[11px] text-slate-500 flex items-center justify-between">
            <span>Total {filteredKiosList.length} Kios Pengecer (PPTS) & Pengecer Baru (Non e-RDKK)</span>
            <span className="font-semibold text-slate-600">
              Mode: {kiosViewMode === 'all' ? 'Rekap Ringkas & Monitoring' : kiosViewMode === 'alokasi' ? 'Detail Alokasi Kios' : kiosViewMode === 'tebus' ? 'Detail Realisasi Transaksi Kios' : 'Detail Sisa Alokasi Kios'}
            </span>
          </div>

          <div className="max-h-[65vh] overflow-y-auto border border-slate-200 rounded-xl shadow-xs">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-slate-100 text-slate-700 font-bold uppercase border-b border-slate-200 sticky top-0 z-20 shadow-xs text-[10px]">
                {kiosViewMode === 'all' && (
                  <tr>
                    <th className="p-2.5 bg-slate-100">No</th>
                    <th className="p-2.5 bg-slate-100">Kode & Status PPTS</th>
                    <th className="p-2.5 bg-slate-100">Nama Kios Pengecer Resmi</th>
                    <th className="p-2.5 bg-slate-100 text-center">Petani Dilayani</th>
                    <th className="p-2.5 bg-slate-100 text-right text-blue-900 bg-blue-50/80">Total Alokasi Kios</th>
                    <th className="p-2.5 bg-slate-100 text-right text-indigo-900 bg-indigo-50/80">Total Tebus (KT+IP)</th>
                    <th className="p-2.5 bg-slate-100 text-right text-emerald-950 bg-emerald-100/90 font-black">Total Sisa Alokasi</th>
                    <th className="p-2.5 bg-slate-100 text-center">Penyerapan</th>
                    <th className="p-2.5 bg-slate-100 text-center">Status Kuota</th>
                  </tr>
                )}
                {kiosViewMode === 'alokasi' && (
                  <tr>
                    <th className="p-2.5 bg-slate-100">No</th>
                    <th className="p-2.5 bg-slate-100">Kode PPTS</th>
                    <th className="p-2.5 bg-slate-100">Nama Kios Pengecer</th>
                    <th className="p-2.5 bg-slate-100">Status Registrasi</th>
                    <th className="p-2.5 bg-slate-100 text-center">Petani</th>
                    <th className="p-2.5 bg-slate-100 text-right text-blue-800">Urea</th>
                    <th className="p-2.5 bg-slate-100 text-right text-emerald-800">NPK</th>
                    <th className="p-2.5 bg-slate-100 text-right text-purple-800">SP-36</th>
                    <th className="p-2.5 bg-slate-100 text-right text-indigo-800">ZA</th>
                    <th className="p-2.5 bg-slate-100 text-right text-amber-800">Organik</th>
                    <th className="p-2.5 bg-slate-100 text-right text-lime-800">Org Cair</th>
                    <th className="p-2.5 bg-slate-100 text-right text-teal-800">NPK Khusus</th>
                    <th className="p-2.5 bg-slate-100 text-right bg-blue-100 text-blue-950 font-black">Total Alokasi</th>
                  </tr>
                )}
                {kiosViewMode === 'tebus' && (
                  <tr>
                    <th className="p-2.5 bg-slate-100">No</th>
                    <th className="p-2.5 bg-slate-100">Kode PPTS</th>
                    <th className="p-2.5 bg-slate-100">Nama Kios Pengecer</th>
                    <th className="p-2.5 bg-slate-100 text-center">Petani</th>
                    <th className="p-2.5 bg-slate-100 text-right text-blue-800">Urea Tebus</th>
                    <th className="p-2.5 bg-slate-100 text-right text-emerald-800">NPK Tebus</th>
                    <th className="p-2.5 bg-slate-100 text-right text-purple-800">SP-36 Tebus</th>
                    <th className="p-2.5 bg-slate-100 text-right text-indigo-800">ZA Tebus</th>
                    <th className="p-2.5 bg-slate-100 text-right text-amber-800">Organik Tebus</th>
                    <th className="p-2.5 bg-slate-100 text-right text-lime-800">Org Cair Tebus</th>
                    <th className="p-2.5 bg-slate-100 text-right text-teal-800">NPK Khusus</th>
                    <th className="p-2.5 bg-slate-100 text-right bg-indigo-100 text-indigo-950 font-black">Total Tebus</th>
                  </tr>
                )}
                {kiosViewMode === 'sisa' && (
                  <tr>
                    <th className="p-2.5 bg-slate-100">No</th>
                    <th className="p-2.5 bg-slate-100">Kode PPTS</th>
                    <th className="p-2.5 bg-slate-100">Nama Kios Pengecer</th>
                    <th className="p-2.5 bg-slate-100 text-center">Petani</th>
                    <th className="p-2.5 bg-slate-100 text-right text-blue-800">Sisa Urea</th>
                    <th className="p-2.5 bg-slate-100 text-right text-emerald-800">Sisa NPK</th>
                    <th className="p-2.5 bg-slate-100 text-right text-purple-800">Sisa SP-36</th>
                    <th className="p-2.5 bg-slate-100 text-right text-indigo-800">Sisa ZA</th>
                    <th className="p-2.5 bg-slate-100 text-right text-amber-800">Sisa Organik</th>
                    <th className="p-2.5 bg-slate-100 text-right text-lime-800">Sisa Org Cair</th>
                    <th className="p-2.5 bg-slate-100 text-right text-teal-800">Sisa NPK Khusus</th>
                    <th className="p-2.5 bg-slate-100 text-right bg-emerald-100 text-emerald-950 font-black">Total Sisa</th>
                  </tr>
                )}
              </thead>
              <tbody className="divide-y divide-slate-200">
                {paginatedKiosList.map((k, idx) => {
                  const displayName = resolveKiosName(k.kode, k.nama);
                  const displayAllocation = recapSource === 'erdkk' ? k.alokasi : scaleBreakdownForScope(k.alokasi, k.kabupaten, k.kecamatan);
                  const penyerapan = k.alokasi.total > 0 ? (k.tebus.total / k.alokasi.total) * 100 : 0;
                  return (
                    <React.Fragment key={idx}>
                      {kiosViewMode === 'all' && (
                        <tr className="hover:bg-slate-50">
                          <td className="p-2.5 font-mono text-slate-400">{(currentKiosPage - 1) * itemsPerPage + idx + 1}</td>
                          <td className="p-2.5 font-mono">
                            <div className="font-bold text-purple-700">{k.kode !== '-' ? k.kode : 'Tanpa Kode'}</div>
                            <div className="mt-0.5">
                              {k.isRegisteredInErdkk ? (
                                <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-100 text-emerald-800">
                                  Resmi e-RDKK
                                </span>
                              ) : (
                                <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                                  Pengecer Baru (Non e-RDKK)
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="p-2.5 font-extrabold text-slate-900">{displayName}</td>
                          <td className="p-2.5 text-center font-bold text-slate-800">{k.petani.size} NIK</td>
                          <td className="p-2.5 text-right font-bold text-blue-700 bg-blue-50/40">{displayKg(k.alokasi.total)} {displayUnitLabel}{recapSource === 'sk_dinas' && <div className="text-[9px] text-teal-700 font-bold">SK Dinas: {displayKg(displayAllocation.total)} {displayUnitLabel}</div>}</td>
                          <td className="p-2.5 text-right font-bold text-indigo-700 bg-indigo-50/40">{displayKg(k.tebus.total)} {displayUnitLabel}</td>
                          <td className="p-2.5 text-right font-black text-emerald-900 bg-emerald-50">{displayKg(k.sisa.total)} {displayUnitLabel}</td>
                          <td className="p-2.5 text-center font-bold font-mono text-slate-700">{penyerapan.toFixed(1)}%</td>
                          <td className="p-2.5 text-center">
                            {k.status === 'MELEBIHI' ? (
                              <span className="px-2 py-0.5 rounded text-[10px] font-black bg-rose-100 text-rose-800 border border-rose-300">
                                MELEBIHI
                              </span>
                            ) : k.status === 'SESUAI' ? (
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                                SESUAI
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded text-[10px] font-medium bg-slate-100 text-slate-600 border border-slate-300">
                                BELUM TEBUS
                              </span>
                            )}
                          </td>
                        </tr>
                      )}

                      {kiosViewMode === 'alokasi' && (
                        <tr className="hover:bg-slate-50">
                          <td className="p-2.5 font-mono text-slate-400">{(currentKiosPage - 1) * itemsPerPage + idx + 1}</td>
                          <td className="p-2.5 font-mono font-bold text-purple-700">{k.kode}</td>
                          <td className="p-2.5 font-extrabold text-slate-900">{displayName}</td>
                          <td className="p-2.5">
                            {k.isRegisteredInErdkk ? (
                              <span className="text-emerald-700 font-bold text-[10px]">Pengecer Resmi</span>
                            ) : (
                              <span className="text-amber-800 font-bold text-[10px]">Non e-RDKK</span>
                            )}
                          </td>
                          <td className="p-2.5 text-center font-bold text-slate-800">{k.petani.size} NIK</td>
                          <td className="p-2.5 text-right font-semibold text-blue-700">{displayKg(displayAllocation.urea)}</td>
                          <td className="p-2.5 text-right font-semibold text-emerald-700">{displayKg(displayAllocation.npk)}</td>
                          <td className="p-2.5 text-right font-semibold text-purple-700">{displayKg(displayAllocation.sp36)}</td>
                          <td className="p-2.5 text-right font-semibold text-indigo-700">{displayKg(displayAllocation.za)}</td>
                          <td className="p-2.5 text-right font-semibold text-amber-700">{displayKg(displayAllocation.organik)}</td>
                          <td className="p-2.5 text-right font-semibold text-lime-700">{displayKg(displayAllocation.organikCair)}</td>
                          <td className="p-2.5 text-right font-semibold text-teal-700">{displayKg(displayAllocation.npkFormula)}</td>
                          <td className="p-2.5 text-right font-black text-blue-900 bg-blue-50">{displayKg(displayAllocation.total)}</td>
                        </tr>
                      )}

                      {kiosViewMode === 'tebus' && (
                        <tr className="hover:bg-slate-50">
                          <td className="p-2.5 font-mono text-slate-400">{(currentKiosPage - 1) * itemsPerPage + idx + 1}</td>
                          <td className="p-2.5 font-mono font-bold text-purple-700">{k.kode}</td>
                          <td className="p-2.5 font-extrabold text-slate-900">{displayName}</td>
                          <td className="p-2.5 text-center font-bold text-slate-800">{k.petani.size} NIK</td>
                          <td className="p-2.5 text-right font-semibold text-blue-700">{displayKg(k.tebus.urea)}</td>
                          <td className="p-2.5 text-right font-semibold text-emerald-700">{displayKg(k.tebus.npk)}</td>
                          <td className="p-2.5 text-right font-semibold text-purple-700">{displayKg(k.tebus.sp36)}</td>
                          <td className="p-2.5 text-right font-semibold text-indigo-700">{displayKg(k.tebus.za)}</td>
                          <td className="p-2.5 text-right font-semibold text-amber-700">{displayKg(k.tebus.organik)}</td>
                          <td className="p-2.5 text-right font-semibold text-lime-700">{displayKg(k.tebus.organikCair)}</td>
                          <td className="p-2.5 text-right font-semibold text-teal-700">{displayKg(k.tebus.npkFormula)}</td>
                          <td className="p-2.5 text-right font-black text-indigo-900 bg-indigo-50">{displayKg(k.tebus.total)}</td>
                        </tr>
                      )}

                      {kiosViewMode === 'sisa' && (
                        <tr className="hover:bg-slate-50">
                          <td className="p-2.5 font-mono text-slate-400">{(currentKiosPage - 1) * itemsPerPage + idx + 1}</td>
                          <td className="p-2.5 font-mono font-bold text-purple-700">{k.kode}</td>
                          <td className="p-2.5 font-extrabold text-slate-900">{displayName}</td>
                          <td className="p-2.5 text-center font-bold text-slate-800">{k.petani.size} NIK</td>
                          <td className="p-2.5 text-right font-semibold text-blue-700">{displayKg(k.sisa.urea)}</td>
                          <td className="p-2.5 text-right font-semibold text-emerald-700">{displayKg(k.sisa.npk)}</td>
                          <td className="p-2.5 text-right font-semibold text-purple-700">{displayKg(k.sisa.sp36)}</td>
                          <td className="p-2.5 text-right font-semibold text-indigo-700">{displayKg(k.sisa.za)}</td>
                          <td className="p-2.5 text-right font-semibold text-amber-700">{displayKg(k.sisa.organik)}</td>
                          <td className="p-2.5 text-right font-semibold text-lime-700">{displayKg(k.sisa.organikCair)}</td>
                          <td className="p-2.5 text-right font-semibold text-teal-700">{displayKg(k.sisa.npkFormula)}</td>
                          <td className="p-2.5 text-right font-black text-emerald-900 bg-emerald-50">{displayKg(k.sisa.total)}</td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
          {filteredKiosList.length > 0 && (
            <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
              <span className="text-xs text-slate-500">Menampilkan {((currentKiosPage - 1) * itemsPerPage + 1).toLocaleString('id-ID')}–{Math.min(currentKiosPage * itemsPerPage, filteredKiosList.length).toLocaleString('id-ID')} dari {filteredKiosList.length.toLocaleString('id-ID')} kios</span>
              <div className="flex items-center gap-2">
                <button type="button" disabled={currentKiosPage <= 1} onClick={() => setCurrentKiosPage(page => Math.max(1, page - 1))} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold disabled:opacity-40">Sebelumnya</button>
                <span className="text-xs font-bold text-slate-600">{currentKiosPage}/{totalKiosPages}</span>
                <button type="button" disabled={currentKiosPage >= totalKiosPages} onClick={() => setCurrentKiosPage(page => Math.min(totalKiosPages, page + 1))} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold disabled:opacity-40">Berikutnya</button>
              </div>
            </div>
          )}
        </div>
      )}
      {activeSubTab === 'per_bulan' && (
      <section className="mt-8 border-t-2 border-sky-200 pt-6">
        <div className="mb-3">
          <h2 className="text-lg font-black text-slate-900">Rekapitulasi Alokasi Bulanan & Realisasi F6 Distributor</h2>
          <p className="mt-1 text-xs text-slate-500">Bagian ini terintegrasi dalam Rekapitulasi Alokasi. Gunakan filter kabupaten dan kecamatan pada bagian ini untuk membatasi rincian bulanan, distributor, realisasi F6, dan pembagian SK ke PPTS.</p>
        </div>
        <RekapAlokasiRealisasiDistributorView
          records={safeRecords}
          kartuTaniRecords={safeKartuTaniRecords}
          ipubersRecords={safeIpubersRecords}
          coverageAssignments={coverageAssignments}
          initialKabupaten={filterKabupaten}
          initialKecamatan={filterKecamatan}
        />
      </section>
      )}
      <ModalAlokasiSKDinas
        isOpen={isSkModalOpen}
        onClose={() => setIsSkModalOpen(false)}
        kabupaten={filterKabupaten}
        kecamatan={skModalKecamatan}
        existingData={getSkFor(filterKabupaten, skModalKecamatan)}
        erdkkStats={skModalErdkkStats}
        onSave={(entry) => setSkDinasList(upsertAlokasiSKDinasInList(skDinasList, entry))}
        onDelete={(kabupaten, kecamatan) => setSkDinasList(removeAlokasiSKDinasFromList(skDinasList, kabupaten, kecamatan))}
      />
    </div>
  );
};
