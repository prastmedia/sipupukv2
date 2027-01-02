import React, { useState, useMemo } from 'react';
import { FarmerHarvestLoader } from './FarmerHarvestLoader';
import {
  MapPin,
  Building2,
  Users,
  Store,
  Layers,
  Sprout,
  Plus,
  Search,
  Filter,
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  TrendingUp,
  Download,
  Upload,
  Eye,
  Edit3,
  Trash2,
  Calendar,
  Wheat,
  BarChart3,
  TableProperties,
  LayoutDashboard,
  ShieldAlert,
  UserCheck,
  FileSpreadsheet,
  Info,
  Activity,
} from 'lucide-react';
import { PetaniRecord, FarmerAggregated, ActiveTab } from '../types/fertilizer';
import { TransaksiKartuTani, TransaksiIpubers } from '../types/transaksi';
import { formatKg, formatHa, aggregateFarmers, getFarmerAllocationKey } from '../utils/analytics';
import { resolveKiosName } from '../utils/kiosUtils';
import { getResolvedNamaDesa } from '../utils/poktanUtils';
import { exportMasterDataToExcel, exportRekapWilayahToExcel } from '../utils/excelHandler';
import {
  normalizeKabupaten,
  normalizeKecamatan,
  getWilayahHierarchy,
  RegisteredWilayah,
} from '../utils/wilayahUtils';

// Sub-components
import { DashboardOverview } from './DashboardOverview';
import { AuditDashboard } from './AuditDashboard';
const WilayahKerjaPPTSView = React.lazy(() => import('./WilayahKerjaPPTSView').then((module) => ({ default: module.WilayahKerjaPPTSView })));
import type { KiosCoverageState } from '../utils/kiosCoverage';
import type { AlokasiSKDinas } from '../utils/skDinasStorage';

const ByNameByNik = React.lazy(() => import('./ByNameByNik').then((module) => ({ default: module.ByNameByNik })));
const RekapitulasiView = React.lazy(() => import('./RekapitulasiView').then((module) => ({ default: module.RekapitulasiView })));
const MonitoringTransaksiPetaniView = React.lazy(() => import('./MonitoringTransaksiPetaniView').then((module) => ({ default: module.MonitoringTransaksiPetaniView })));

export type KecamatanSubTab =
  | 'dashboard'
  | 'audit'
  | 'by_name_nik'
  | 'rekapitulasi'
  | 'monitoring_transaksi'
  | 'wilayah_kerja_ppts'
  | 'master_data';

interface KecamatanDataViewProps {
  records: PetaniRecord[];
  farmers: FarmerAggregated[];
  selectedKabupaten: string;
  selectedKecamatan: string;
  activeSubTab?: KecamatanSubTab;
  onSubTabChange?: (tab: KecamatanSubTab) => void;
  selectedFarmer: FarmerAggregated | null;
  onSelectWilayah: (kab: string, kec: string) => void;
  onSelectFarmer: (farmer: FarmerAggregated) => void;
  onAddNewFarmerInKecamatan?: (kab: string, kec: string) => void;
  onOpenAddKecamatan: () => void;
  onRequestDeleteKecamatan?: (kab: string, kec: string) => void;
  onRequestDeleteKabupaten?: (kab: string) => void;
  onEditFarmer: (rec: PetaniRecord) => void;
  onDeleteFarmer: (id: string) => void;
  onOpenImport?: (kabupaten?: string, kecamatan?: string) => void;
  registeredWilayah?: RegisteredWilayah[];
  kartuTaniRecords?: TransaksiKartuTani[];
  ipubersRecords?: TransaksiIpubers[];
  kiosCoverage?: KiosCoverageState;
  skDinasList?: AlokasiSKDinas[];
}

export const KecamatanDataView: React.FC<KecamatanDataViewProps> = ({
  records,
  farmers,
  selectedKabupaten,
  selectedKecamatan,
  activeSubTab = 'dashboard',
  onSubTabChange,
  selectedFarmer,
  onSelectWilayah,
  onSelectFarmer,
  onAddNewFarmerInKecamatan,
  onOpenAddKecamatan,
  onRequestDeleteKecamatan,
  onRequestDeleteKabupaten,
  onEditFarmer,
  onDeleteFarmer,
  onOpenImport,
  registeredWilayah,
  kartuTaniRecords = [],
  ipubersRecords = [],
  kiosCoverage,
  skDinasList = [],
}) => {
  const [internalSubTab, setInternalSubTab] = useState<KecamatanSubTab>(activeSubTab);
  const currentSubTab = onSubTabChange ? activeSubTab : internalSubTab;

  const handleSwitchTab = (tab: KecamatanSubTab) => {
    if (onSubTabChange) {
      onSubTabChange(tab);
    } else {
      setInternalSubTab(tab);
    }
  };

  // Master data table filters
  const [searchTerm, setSearchTerm] = useState('');
  const [filterDesa, setFilterDesa] = useState('');
  const [filterKomoditas, setFilterKomoditas] = useState('');
  const [filterPoktan, setFilterPoktan] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 15;

  // Normalize imported payloads once: Excel/legacy rows may contain nulls or numeric cells
  // in optional text columns. This component calculates several views before a tab is selected,
  // so one malformed field must never crash the entire Kecamatan screen.
  const safeRecords = useMemo<PetaniRecord[]>(() => {
    const source = (Array.isArray(records) ? records : []).filter(
      (r): r is PetaniRecord => !!r && typeof r === 'object'
    );
    const textFields = [
      'id', 'kabupaten', 'kecamatan', 'namaPenyuluh', 'kodeDesa', 'kodeKios',
      'namaKios', 'gapoktan', 'namaPoktan', 'namaPetani', 'ktp', 'desa',
      'tempatLahir', 'tanggalLahir', 'namaIbuKandung', 'alamat', 'subsektor',
      'komoditasMT1', 'komoditasMT2', 'komoditasMT3',
    ];
    const numberFields = [
      'luasLahanMT1', 'luasLahanMT2', 'luasLahanMT3',
      ...['Urea', 'Npk', 'NpkFormula', 'Organik', 'Za', 'Sp36', 'OrganikCair']
        .flatMap((name) => [`pupuk${name}MT1`, `pupuk${name}MT2`, `pupuk${name}MT3`]),
    ];

    // Most imported/current records are already normalized. Keep their original object
    // references and avoid allocating a second copy of every row on this screen.
    let needsNormalization = source.length !== records.length;
    if (!needsNormalization) {
      for (let i = 0; i < source.length && !needsNormalization; i++) {
        const row = source[i] as unknown as Record<string, unknown>;
        for (const key of textFields) {
          if (row[key] == null || typeof row[key] !== 'string') {
            needsNormalization = true;
            break;
          }
        }
        if (!needsNormalization) {
          for (const key of numberFields) {
            const value = Number(row[key]);
            if (!Number.isFinite(value) || typeof row[key] !== 'number') {
              needsNormalization = true;
              break;
            }
          }
        }
      }
    }
    if (!needsNormalization) return source;

    return source.map((r) => {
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

  const safeKartuTaniRecords = useMemo(() => {
    if (currentSubTab !== 'rekapitulasi') return [];
    return (Array.isArray(kartuTaniRecords) ? kartuTaniRecords : [])
    .filter((r) => !!r && typeof r === 'object')
    .map((r) => ({
      ...r,
      nik: String(r.nik ?? ''), namaPetani: String(r.namaPetani ?? ''),
      kabupaten: String(r.kabupaten ?? ''), kecamatan: String(r.kecamatan ?? ''),
      kodeKios: String(r.kodeKios ?? ''), namaKios: String(r.namaKios ?? ''),
      desa: String(r.desa ?? ''), kodeDesa: String(r.kodeDesa ?? ''), poktan: String(r.poktan ?? ''),
      bulan: String(r.bulan ?? ''), status: String(r.status ?? ''),
      tglTebus: String(r.tglTebus ?? ''), tglInput: String(r.tglInput ?? ''),
      urea: Number(r.urea) || 0, npk: Number(r.npk) || 0, sp36: Number(r.sp36) || 0,
      za: Number(r.za) || 0, npkFormula: Number(r.npkFormula) || 0,
      organik: Number(r.organik) || 0, organikCair: Number(r.organikCair) || 0,
    }));
  }, [kartuTaniRecords, currentSubTab]);

  const safeIpubersRecords = useMemo(() => {
    if (currentSubTab !== 'rekapitulasi') return [];
    return (Array.isArray(ipubersRecords) ? ipubersRecords : [])
    .filter((r) => !!r && typeof r === 'object')
    .map((r) => ({
      ...r,
      nik: String(r.nik ?? ''), namaPetani: String(r.namaPetani ?? ''),
      kabupaten: String(r.kabupaten ?? ''), kecamatan: String(r.kecamatan ?? ''),
      kodeKios: String(r.kodeKios ?? ''), namaKios: String(r.namaKios ?? ''),
      poktan: String(r.poktan ?? ''), komoditas: String(r.komoditas ?? ''),
      desa: String(r.desa ?? ''), kodeDesa: String(r.kodeDesa ?? ''),
      bulan: String(r.bulan ?? ''), status: String(r.status ?? ''),
      tglTebus: String(r.tglTebus ?? ''), tglInput: String(r.tglInput ?? ''),
      urea: Number(r.urea) || 0, npk: Number(r.npk) || 0, sp36: Number(r.sp36) || 0,
      za: Number(r.za) || 0, npkFormula: Number(r.npkFormula) || 0,
      organik: Number(r.organik) || 0, organikCair: Number(r.organikCair) || 0,
    }));
  }, [ipubersRecords, currentSubTab]);

  // Hierarchy of all Wilayah (including registered kecamatan with 0 records)
  const hierarchy = useMemo(
    () => getWilayahHierarchy(safeRecords, farmers, registeredWilayah),
    [safeRecords, farmers, registeredWilayah]
  );

  // Current active Kabupaten & Kecamatan
  const currentKabGroup =
    hierarchy.find(
      (g) => g.namaKabupaten.toLowerCase() === selectedKabupaten.toLowerCase()
    ) || hierarchy[0];

  const currentKecSummary =
    currentKabGroup?.kecamatanList.find(
      (k) => k.namaKecamatan.toLowerCase() === selectedKecamatan.toLowerCase()
    ) || currentKabGroup?.kecamatanList[0];

  const activeKabupaten = currentKabGroup?.namaKabupaten || selectedKabupaten;
  const activeKecamatan = currentKecSummary?.namaKecamatan || selectedKecamatan;

  // Filter records specifically for this Kecamatan using cached O(1) key comparison
  const kecamatanRecords = useMemo(() => {
    const targetKab = normalizeKabupaten(activeKabupaten).toLowerCase();
    const targetKec = normalizeKecamatan(activeKecamatan).toLowerCase();
    return safeRecords.filter(
      (r) =>
        normalizeKabupaten(r.kabupaten).toLowerCase() === targetKab &&
        normalizeKecamatan(r.kecamatan).toLowerCase() === targetKec
    );
  }, [safeRecords, activeKabupaten, activeKecamatan]);

  // Aggregate stats and farmers specifically for this Kecamatan
  const { farmers: kecamatanFarmers, stats: kecamatanStats } = useMemo(() => {
    return aggregateFarmers(kecamatanRecords);
  }, [kecamatanRecords]);

  // Filtered master records for the table (short-circuits when no filters active)
  const filteredMasterRecords = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();
    if (!q && !filterDesa && !filterKomoditas && !filterPoktan) {
      return kecamatanRecords;
    }

    return kecamatanRecords.filter((r) => {
      const matchSearch =
        !q ||
        String(r.namaPetani ?? '').toLowerCase().includes(q) ||
        String(r.ktp ?? '').toLowerCase().includes(q) ||
        String(r.namaPoktan ?? '').toLowerCase().includes(q) ||
        String(r.namaKios ?? '').toLowerCase().includes(q) ||
        String(r.kodeDesa ?? '').toLowerCase().includes(q) ||
        String(r.alamat ?? '').toLowerCase().includes(q);

      const matchDesa = !filterDesa || r.kodeDesa === filterDesa;

      const matchKomoditas =
        !filterKomoditas ||
        r.komoditasMT1 === filterKomoditas ||
        r.komoditasMT2 === filterKomoditas ||
        r.komoditasMT3 === filterKomoditas;

      const matchPoktan = !filterPoktan || r.namaPoktan === filterPoktan;

      return matchSearch && matchDesa && matchKomoditas && matchPoktan;
    });
  }, [kecamatanRecords, searchTerm, filterDesa, filterKomoditas, filterPoktan]);

  // Pagination for master table
  const totalPages = Math.ceil(filteredMasterRecords.length / pageSize) || 1;
  const paginatedRecords = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredMasterRecords.slice(start, start + pageSize);
  }, [filteredMasterRecords, currentPage]);

  // Export source uses the complete filtered result, not only the current pagination page.
  const exportRows = useMemo(() => [
    ['No', 'KTP (NIK)', 'Nama Petani', 'Kode / Desa', 'Nama Kelompok Tani (Poktan)', 'Nama Kios Pengecer (PPTS)', 'Luas Lahan (Ha)', 'Urea (Kg)', 'NPK (Kg)', 'Total (Kg)'],
    ...filteredMasterRecords.map((r, index) => {
      const totalLahan = (Number(r.luasLahanMT1) || 0) + (Number(r.luasLahanMT2) || 0) + (Number(r.luasLahanMT3) || 0);
      const totalUrea = (Number(r.pupukUreaMT1) || 0) + (Number(r.pupukUreaMT2) || 0) + (Number(r.pupukUreaMT3) || 0);
      const totalNpk = (Number(r.pupukNpkMT1) || 0) + (Number(r.pupukNpkMT2) || 0) + (Number(r.pupukNpkMT3) || 0);
      const totalNpkFormula = (Number(r.pupukNpkFormulaMT1) || 0) + (Number(r.pupukNpkFormulaMT2) || 0) + (Number(r.pupukNpkFormulaMT3) || 0);
      const totalOrganik = (Number(r.pupukOrganikMT1) || 0) + (Number(r.pupukOrganikMT2) || 0) + (Number(r.pupukOrganikMT3) || 0);
      const totalZa = (Number(r.pupukZaMT1) || 0) + (Number(r.pupukZaMT2) || 0) + (Number(r.pupukZaMT3) || 0);
      return [index + 1, r.ktp || '', r.namaPetani || '', r.kodeDesa || '-', r.namaPoktan || '-', resolveKiosName(r.kodeKios, r.namaKios), totalLahan, totalUrea, totalNpk, totalUrea + totalNpk + totalNpkFormula + totalOrganik + totalZa];
    }),
  ], [filteredMasterRecords]);

  // Distinct Desa in this Kecamatan
  const desaInKec = useMemo(() => {
    const map = new Map<string, string>();
    kecamatanRecords.forEach((r) => {
      const raw = (r.kodeDesa || '').trim();
      if (raw) {
        const resolved = getResolvedNamaDesa(raw, r.kabupaten, r.kecamatan);
        const label = resolved && resolved !== '-' ? `Desa ${resolved} (${raw})` : `Desa ${raw}`;
        map.set(raw, label);
      }
    });
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [kecamatanRecords]);

  // Distinct commodities in this Kecamatan
  const commoditiesInKec = useMemo(() => {
    const set = new Set<string>();
    kecamatanRecords.forEach((r) => {
      if (r.komoditasMT1) set.add(r.komoditasMT1);
      if (r.komoditasMT2) set.add(r.komoditasMT2);
      if (r.komoditasMT3) set.add(r.komoditasMT3);
    });
    return Array.from(set).sort();
  }, [kecamatanRecords]);

  // Distinct Poktan in this Kecamatan (dynamically filtered by selected Desa)
  const poktanInKec = useMemo(() => {
    const set = new Set<string>();
    kecamatanRecords.forEach((r) => {
      if (!filterDesa || r.kodeDesa === filterDesa) {
        if (r.namaPoktan) set.add(String(r.namaPoktan).trim());
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [kecamatanRecords, filterDesa]);

  // Handler for navigation from inside DashboardOverview
  const handleDashboardNavigate = (tab: ActiveTab) => {
    if (tab === 'audit') handleSwitchTab('audit');
    else if (tab === 'by_name_nik') handleSwitchTab('by_name_nik');
    else if (tab === 'rekapitulasi') handleSwitchTab('rekapitulasi');
    else if (tab === 'master_data') handleSwitchTab('master_data');
    else handleSwitchTab('dashboard');
  };

  const anomalyCountKec =
    kecamatanStats.multiPoktanCount +
    kecamatanStats.multiKiosCount +
    kecamatanStats.duplicateRecordCount +
    kecamatanStats.exceedingLandCount;

  return (
    <div className="space-y-6">
      {/* Compact Wilayah Header & Navigation (With Accent Border) */}
      <div className="bg-white rounded-xl p-3 border-t-3 border-t-emerald-500 border-x border-b border-slate-200/90 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
            <MapPin className="w-4 h-4" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-slate-500">{activeKabupaten}</span>
              <span className="text-slate-300">/</span>
              <h2 className="text-xs sm:text-sm font-black text-slate-900">Kecamatan {activeKecamatan}</h2>
              {anomalyCountKec > 0 ? (
                <span className="px-2 py-0.2 rounded-full text-[10px] font-bold bg-rose-600 text-white flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3" />
                  {anomalyCountKec} Anomali
                </span>
              ) : (
                <span className="px-2 py-0.2 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                  Status Integritas Valid
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Quick Selectors & Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Quick Select Kabupaten */}
          <select
            aria-label="Pilih Kabupaten"
            value={activeKabupaten}
            onChange={(e) => {
              const newKab = e.target.value;
              const targetKabGroup = hierarchy.find(
                (g) => g.namaKabupaten.toLowerCase() === newKab.toLowerCase()
              );
              const firstKec = targetKabGroup?.kecamatanList[0]?.namaKecamatan || '';
              onSelectWilayah(newKab, firstKec);
            }}
            className="bg-slate-50 border border-slate-300 text-slate-700 text-xs font-bold rounded-xl px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
          >
            {hierarchy.map((kab) => (
              <option key={kab.namaKabupaten} value={kab.namaKabupaten}>
                {kab.namaKabupaten}
              </option>
            ))}
          </select>

          {/* Quick Select Kecamatan */}
          <select
            aria-label="Pilih Kecamatan"
            value={activeKecamatan}
            onChange={(e) => onSelectWilayah(activeKabupaten, e.target.value)}
            className="bg-slate-50 border border-slate-300 text-slate-700 text-xs font-bold rounded-xl px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
          >
            {currentKabGroup?.kecamatanList.map((kec) => (
              <option key={kec.namaKecamatan} value={kec.namaKecamatan}>
                Kec. {kec.namaKecamatan} ({kec.totalPetani})
              </option>
            ))}
          </select>

          {/* Add New Kecamatan Button */}
          <button
            onClick={() =>
              onOpenImport
                ? onOpenImport(activeKabupaten, activeKecamatan)
                : onOpenAddKecamatan()
            }
            className="px-2.5 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold rounded-xl flex items-center gap-1 transition shadow-xs cursor-pointer"
            title="Impor e-RDKK Kecamatan"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Tambah</span>
          </button>

          {/* Export Excel */}
          {kecamatanRecords.length > 0 && (
            <button
              onClick={() => exportMasterDataToExcel(kecamatanRecords)}
              className="p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl border border-slate-300 flex items-center transition cursor-pointer"
              title="Unduh Data Excel Kecamatan"
            >
              <Download className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Ringkasan angka utama ditampilkan satu kali pada DashboardOverview.
          Bagian ini sengaja tidak mengulang KPI di atas tabel/submodul. */}
      {/* ============================================================ */}
      {/* Empty State Banner (if new kecamatan has 0 records yet)      */}
      {/* ============================================================ */}
      {kecamatanRecords.length === 0 && (
        <div className="bg-white rounded-3xl p-8 border border-emerald-200 shadow-sm text-center space-y-4">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <Sprout className="w-8 h-8" />
          </div>
          <div className="max-w-md mx-auto space-y-2">
            <h3 className="text-lg font-bold text-slate-900">
              Kecamatan {activeKecamatan} Belum Memiliki Data e-RDKK
            </h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              Kecamatan ini telah resmi terdaftar di sistem dan tersimpan otomatis di MariaDB.
              Anda dapat mulai menambahkan data petani perseorangan atau mengimpor file Excel e-RDKK untuk kecamatan ini.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {onOpenImport && (
              <button
                onClick={() => onOpenImport(activeKabupaten, activeKecamatan)}
                className="px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold rounded-xl flex items-center gap-2 shadow-md cursor-pointer transition"
              >
                <FileSpreadsheet className="w-4 h-4 text-emerald-200" />
                <span>Impor File Excel e-RDKK</span>
              </button>
            )}
            {onRequestDeleteKecamatan && (
              <button
                type="button"
                onClick={() => onRequestDeleteKecamatan(activeKabupaten, activeKecamatan)}
                className="px-5 py-2.5 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold rounded-xl flex items-center gap-2 border border-rose-200 cursor-pointer transition"
                title={`Hapus Kecamatan ${activeKecamatan} dari sistem`}
              >
                <Trash2 className="w-4 h-4 text-rose-600" />
                <span>Hapus Kecamatan {activeKecamatan}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* Tab 1: Dashboard Utama Per Kecamatan                         */}
      {/* ============================================================ */}
      {currentSubTab === 'dashboard' && (
        <div className="space-y-6">
          <DashboardOverview
            records={kecamatanRecords}
            farmers={kecamatanFarmers}
            stats={kecamatanStats}
            onNavigateTab={handleDashboardNavigate}
            onSelectFarmer={onSelectFarmer}
            kartuTaniRecords={kartuTaniRecords}
            ipubersRecords={ipubersRecords}
            kabupaten={activeKabupaten}
            kecamatan={activeKecamatan}
            isKecamatanView={true}
          />
        </div>
      )}

      {/* ============================================================ */}
      {/* Tab 2: Audit Integritas & Deteksi Anomali NIK Per Kecamatan  */}
      {/* ============================================================ */}
      {currentSubTab === 'audit' && (
        <div className="space-y-6">
          <AuditDashboard
            farmers={kecamatanFarmers}
            records={kecamatanRecords}
            onSelectFarmer={onSelectFarmer}
          />
        </div>
      )}

      {/* ============================================================ */}
      {/* Tab 3: By Name By NIK Per Kecamatan                          */}
      {/* ============================================================ */}
      {currentSubTab === 'by_name_nik' && (
        <div className="space-y-6">
          <React.Suspense fallback={<div className="rounded-xl border border-emerald-100 bg-white p-3"><FarmerHarvestLoader compact label="Memuat By Name By NIK..." /></div>}>
            <ByNameByNik
              farmers={kecamatanFarmers}
              selectedFarmer={selectedFarmer}
              onSelectFarmer={onSelectFarmer}
              kartuTaniRecords={kartuTaniRecords}
              ipubersRecords={ipubersRecords}
            />
          </React.Suspense>
        </div>
      )}

      {/* ============================================================ */}
      {/* Tab 4: Rekapitulasi Alokasi Per Kecamatan                    */}
      {/* ============================================================ */}
      {currentSubTab === 'rekapitulasi' && (
        <div className="space-y-6">
          <React.Suspense fallback={<div className="rounded-xl border border-emerald-100 bg-white p-3"><FarmerHarvestLoader compact label="Memuat Rekapitulasi Alokasi..." /></div>}>
            <RekapitulasiView
              farmers={kecamatanFarmers}
              records={kecamatanRecords}
              onSelectFarmer={onSelectFarmer}
              kartuTaniRecords={safeKartuTaniRecords}
              ipubersRecords={safeIpubersRecords}
              initialKabupaten={activeKabupaten}
              initialKecamatan={activeKecamatan}
            />
          </React.Suspense>
        </div>
      )}

      {/* ============================================================ */}
      {/* Tab 5: Monitoring Transaksi Per Petani vs Alokasi e-RDKK     */}
      {/* ============================================================ */}
      {currentSubTab === 'monitoring_transaksi' && (
        <div className="space-y-6">
          <React.Suspense fallback={<div className="rounded-xl border border-emerald-100 bg-white p-3"><FarmerHarvestLoader compact label="Memuat Monitoring Transaksi..." /></div>}>
            <MonitoringTransaksiPetaniView
              records={kecamatanRecords}
              farmers={kecamatanFarmers}
              kartuTaniRecords={kartuTaniRecords}
              ipubersRecords={ipubersRecords}
              selectedKabupaten={activeKabupaten}
              selectedKecamatan={activeKecamatan}
            />
          </React.Suspense>
        </div>
      )}

      {currentSubTab === 'wilayah_kerja_ppts' && (
        <React.Suspense fallback={<div className="rounded-xl border border-emerald-100 bg-white p-3"><FarmerHarvestLoader compact label="Memuat Wilayah Kerja PPTS..." /></div>}>
          <WilayahKerjaPPTSView
            records={kecamatanRecords}
            kabupaten={activeKabupaten}
            kecamatan={activeKecamatan}
            kiosCoverage={kiosCoverage || { version: 1, officialKiosks: [], assignments: [], migrations: [], unmappedTransactions: [], newFarmers: [] }}
            skDinasList={skDinasList}
          />
        </React.Suspense>
      )}

      {/* ============================================================ */}
      {/* Tab 6: Master Data e-RDKK Per Kecamatan                      */}
      {/* ============================================================ */}
      {currentSubTab === 'master_data' && (
        <div className="bg-white rounded-3xl p-6 shadow-sm border border-slate-200 space-y-5">
          {/* Header & Filters */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                <TableProperties className="w-5 h-5 text-emerald-600" />
                <span>Master Data e-RDKK &bull; Kec. {activeKecamatan}</span>
              </h3>
              <p className="text-xs text-slate-500">
                Menampilkan {filteredMasterRecords.length} dari total {kecamatanRecords.length} baris pengajuan
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {/* Search Bar */}
              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => {
                    setSearchTerm(e.target.value);
                    setCurrentPage(1);
                  }}
                  placeholder="Cari NIK, Nama, Desa, Poktan..."
                  className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-emerald-500 font-medium"
                />
              </div>

              {/* Desa Filter */}
              {desaInKec.length > 0 && (
                <select
                  value={filterDesa}
                  onChange={(e) => {
                    const newDesa = e.target.value;
                    setFilterDesa(newDesa);
                    setFilterPoktan('');
                    setCurrentPage(1);
                  }}
                  className="p-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold text-slate-700"
                  title="Filter Berdasarkan Desa"
                >
                  <option value="">Semua Desa ({desaInKec.length})</option>
                  {desaInKec.map(([code, label]) => (
                    <option key={code} value={code}>
                      {label}
                    </option>
                  ))}
                </select>
              )}

              {/* Poktan Filter */}
              {poktanInKec.length > 0 && (
                <select
                  value={filterPoktan}
                  onChange={(e) => {
                    setFilterPoktan(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="p-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold text-slate-700"
                  title={filterDesa ? `Poktan di Desa Terpilih` : 'Semua Poktan'}
                >
                  <option value="">
                    {filterDesa ? `Semua Poktan di Desa Ini (${poktanInKec.length})` : `Semua Poktan (${poktanInKec.length})`}
                  </option>
                  {poktanInKec.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              )}

              {/* Commodity Filter */}
              {commoditiesInKec.length > 0 && (
                <select
                  value={filterKomoditas}
                  onChange={(e) => {
                    setFilterKomoditas(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="p-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold text-slate-700"
                >
                  <option value="">Semua Komoditas</option>
                  {commoditiesInKec.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {/* Table Container */}
          <div className="overflow-x-auto rounded-2xl border border-slate-200">
            <table data-export-title={`Data Petani Kecamatan ${activeKecamatan}`} data-export-filter={`Kabupaten: ${activeKabupaten || "Semua"} | Kecamatan: ${activeKecamatan || "Semua"} | Desa: ${filterDesa || "Semua"} | Komoditas: ${filterKomoditas || "Semua"} | Poktan: ${filterPoktan || "Semua"} | Pencarian: ${searchTerm || "Semua"}`} data-export-rows={JSON.stringify(exportRows)} className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-100 text-slate-700 font-extrabold uppercase text-[10px] tracking-wider border-b border-slate-200">
                <tr>
                  <th className="py-3 px-3">No</th>
                  <th className="py-3 px-3">KTP (NIK)</th>
                  <th className="py-3 px-3">Nama Petani</th>
                  <th className="py-3 px-3">Kode / Desa</th>
                  <th className="py-3 px-3">Nama Kelompok Tani (Poktan)</th>
                  <th className="py-3 px-3">Nama Kios Pengecer (PPTS)</th>
                  <th className="py-3 px-3 text-right">Luas Lahan (Ha)</th>
                  <th className="py-3 px-3 text-right">Urea (Kg)</th>
                  <th className="py-3 px-3 text-right">NPK (Kg)</th>
                  <th className="py-3 px-3 text-right">Total (Kg)</th>
                  <th className="py-3 px-3 text-center">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginatedRecords.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="py-8 text-center text-slate-400">
                      Tidak ada data petani yang sesuai filter di Kecamatan {activeKecamatan}.
                    </td>
                  </tr>
                ) : (
                  paginatedRecords.map((r, idx) => {
                    const totalLahan =
                      (Number(r.luasLahanMT1) || 0) +
                      (Number(r.luasLahanMT2) || 0) +
                      (Number(r.luasLahanMT3) || 0);

                    const totalUrea =
                      (Number(r.pupukUreaMT1) || 0) +
                      (Number(r.pupukUreaMT2) || 0) +
                      (Number(r.pupukUreaMT3) || 0);

                    const totalNpk =
                      (Number(r.pupukNpkMT1) || 0) +
                      (Number(r.pupukNpkMT2) || 0) +
                      (Number(r.pupukNpkMT3) || 0);

                    const grandTotal =
                      totalUrea +
                      totalNpk +
                      ((Number(r.pupukNpkFormulaMT1) || 0) +
                        (Number(r.pupukNpkFormulaMT2) || 0) +
                        (Number(r.pupukNpkFormulaMT3) || 0)) +
                      ((Number(r.pupukOrganikMT1) || 0) +
                        (Number(r.pupukOrganikMT2) || 0) +
                        (Number(r.pupukOrganikMT3) || 0)) +
                      ((Number(r.pupukZaMT1) || 0) +
                        (Number(r.pupukZaMT2) || 0) +
                        (Number(r.pupukZaMT3) || 0));

                    const cleanNik = (r.ktp || '').replace(/\s+/g, '');
                    const agg = farmers.find((f) => getFarmerAllocationKey(f) === getFarmerAllocationKey(r));

                    return (
                      <tr key={r.id || idx} className="hover:bg-slate-50 transition">
                        <td className="py-2.5 px-3 text-slate-500">
                          {(currentPage - 1) * pageSize + idx + 1}
                        </td>
                        <td className="py-2.5 px-3 font-mono font-bold text-slate-800">
                          {r.ktp}
                        </td>
                        <td className="py-2.5 px-3 font-bold text-slate-900">
                          <div>{r.namaPetani}</div>
                          <div className="text-[10px] text-slate-400 font-normal">
                            Ibu: {r.namaIbuKandung || '-'}
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="font-semibold text-slate-700">{r.kodeDesa || '-'}</span>
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-emerald-800">
                          {r.namaPoktan || '-'}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-bold text-slate-900">
                            {resolveKiosName(r.kodeKios, r.namaKios)}
                          </div>
                          {r.kodeKios && (
                            <div className="text-[10px] font-mono text-purple-700 font-semibold">
                              Kode: {r.kodeKios}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-semibold text-amber-700">
                          {formatHa(totalLahan)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-semibold text-teal-700">
                          {formatKg(totalUrea)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-semibold text-blue-700">
                          {formatKg(totalNpk)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-extrabold text-slate-900">
                          {formatKg(grandTotal)}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            {agg && (
                              <button
                                onClick={() => {
                                  onSelectFarmer(agg);
                                  handleSwitchTab('by_name_nik');
                                }}
                                className="p-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 transition cursor-pointer"
                                title="Lihat Kartu Kendali Petani"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              onClick={() => onEditFarmer(r)}
                              className="p-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 transition cursor-pointer"
                              title="Edit Data Baris e-RDKK"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => onDeleteFarmer(r.id)}
                              className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 transition cursor-pointer"
                              title="Hapus Data Baris"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Controls */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between text-xs text-slate-600 pt-2">
              <div>
                Halaman <strong className="text-slate-900">{currentPage}</strong> dari{' '}
                <strong className="text-slate-900">{totalPages}</strong>
              </div>
              <div className="flex items-center gap-1">
                <button
                  disabled={currentPage === 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 disabled:opacity-40 hover:bg-slate-50 cursor-pointer font-bold"
                >
                  &larr; Sebelumnya
                </button>
                <button
                  disabled={currentPage === totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 disabled:opacity-40 hover:bg-slate-50 cursor-pointer font-bold"
                >
                  Selanjutnya &rarr;
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
