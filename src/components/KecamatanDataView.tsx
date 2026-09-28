import React, { useState, useMemo } from 'react';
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
import { formatKg, formatHa, aggregateFarmers } from '../utils/analytics';
import { resolveKiosName } from '../utils/kiosUtils';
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
import { ByNameByNik } from './ByNameByNik';
import { RekapitulasiView } from './RekapitulasiView';
import { MonitoringTransaksiPetaniView } from './MonitoringTransaksiPetaniView';

export type KecamatanSubTab =
  | 'dashboard'
  | 'audit'
  | 'by_name_nik'
  | 'rekapitulasi'
  | 'monitoring_transaksi'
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
  onOpenImport?: () => void;
  registeredWilayah?: RegisteredWilayah[];
  kartuTaniRecords?: TransaksiKartuTani[];
  ipubersRecords?: TransaksiIpubers[];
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
  const [filterKomoditas, setFilterKomoditas] = useState('');
  const [filterPoktan, setFilterPoktan] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 15;

  // Hierarchy of all Wilayah (including registered kecamatan with 0 records)
  const hierarchy = useMemo(
    () => getWilayahHierarchy(records, farmers, registeredWilayah),
    [records, farmers, registeredWilayah]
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

  // Filter records specifically for this Kecamatan
  const kecamatanRecords = useMemo(() => {
    return records.filter((r) => {
      const kab = normalizeKabupaten(r.kabupaten);
      const kec = normalizeKecamatan(r.kecamatan);
      return (
        kab.toLowerCase() === activeKabupaten.toLowerCase() &&
        kec.toLowerCase() === activeKecamatan.toLowerCase()
      );
    });
  }, [records, activeKabupaten, activeKecamatan]);

  // Aggregate stats and farmers specifically for this Kecamatan
  const { farmers: kecamatanFarmers, stats: kecamatanStats } = useMemo(() => {
    return aggregateFarmers(kecamatanRecords);
  }, [kecamatanRecords]);

  // Count of farmers in this kecamatan whose transactions exceed allocation
  const overQuotaCountInKec = useMemo(() => {
    if (!kartuTaniRecords?.length && !ipubersRecords?.length) return 0;
    let count = 0;
    const cleanNik = (s?: string) => (s || '').replace(/[^\d]/g, '').trim();

    kecamatanFarmers.forEach((farmer) => {
      const fNik = cleanNik(farmer.ktp);
      const fNama = farmer.namaPetani.trim().toLowerCase();

      // Alokasi per MT
      let uMT1 = 0, nMT1 = 0, zMT1 = 0;
      let uMT2 = 0, nMT2 = 0, zMT2 = 0;
      let uMT3 = 0, nMT3 = 0, zMT3 = 0;

      farmer.records.forEach((r) => {
        uMT1 += Number(r.pupukUreaMT1) || 0;
        nMT1 += Number(r.pupukNpkMT1) || 0;
        zMT1 += Number(r.pupukZaMT1) || 0;

        uMT2 += Number(r.pupukUreaMT2) || 0;
        nMT2 += Number(r.pupukNpkMT2) || 0;
        zMT2 += Number(r.pupukZaMT2) || 0;

        uMT3 += Number(r.pupukUreaMT3) || 0;
        nMT3 += Number(r.pupukNpkMT3) || 0;
        zMT3 += Number(r.pupukZaMT3) || 0;
      });

      // Tebus KT & IP
      let tUreaMT1 = 0, tNpkMT1 = 0, tZaMT1 = 0;
      let tUreaMT2 = 0, tNpkMT2 = 0, tZaMT2 = 0;
      let tUreaMT3 = 0, tNpkMT3 = 0, tZaMT3 = 0;

      kartuTaniRecords?.forEach((tx) => {
        const ktNik = cleanNik(tx.nik);
        const match = fNik && ktNik ? fNik === ktNik : tx.namaPetani?.trim().toLowerCase() === fNama;
        if (!match) return;
        const m = parseInt(tx.tglTebus?.split('-')[1] || '1', 10);
        if (m <= 4) {
          tUreaMT1 += Number(tx.urea) || 0;
          tNpkMT1 += Number(tx.npk) || 0;
          tZaMT1 += Number(tx.za) || 0;
        } else if (m <= 8) {
          tUreaMT2 += Number(tx.urea) || 0;
          tNpkMT2 += Number(tx.npk) || 0;
          tZaMT2 += Number(tx.za) || 0;
        } else {
          tUreaMT3 += Number(tx.urea) || 0;
          tNpkMT3 += Number(tx.npk) || 0;
          tZaMT3 += Number(tx.za) || 0;
        }
      });

      ipubersRecords?.forEach((tx) => {
        const ipNik = cleanNik(tx.nik);
        const match = fNik && ipNik ? fNik === ipNik : tx.namaPetani?.trim().toLowerCase() === fNama;
        if (!match) return;
        const m = parseInt(tx.tglTebus?.split('-')[1] || '1', 10);
        if (m <= 4) {
          tUreaMT1 += Number(tx.urea) || 0;
          tNpkMT1 += Number(tx.npk) || 0;
          tZaMT1 += Number(tx.za) || 0;
        } else if (m <= 8) {
          tUreaMT2 += Number(tx.urea) || 0;
          tNpkMT2 += Number(tx.npk) || 0;
          tZaMT2 += Number(tx.za) || 0;
        } else {
          tUreaMT3 += Number(tx.urea) || 0;
          tNpkMT3 += Number(tx.npk) || 0;
          tZaMT3 += Number(tx.za) || 0;
        }
      });

      if (
        tUreaMT1 > uMT1 || tNpkMT1 > nMT1 || tZaMT1 > zMT1 ||
        tUreaMT2 > uMT2 || tNpkMT2 > nMT2 || tZaMT2 > zMT2 ||
        tUreaMT3 > uMT3 || tNpkMT3 > nMT3 || tZaMT3 > zMT3
      ) {
        count++;
      }
    });

    return count;
  }, [kecamatanFarmers, kartuTaniRecords, ipubersRecords]);

  // Filtered master records for the table
  const filteredMasterRecords = useMemo(() => {
    return kecamatanRecords.filter((r) => {
      const q = searchTerm.toLowerCase().trim();
      const matchSearch =
        !q ||
        r.namaPetani.toLowerCase().includes(q) ||
        r.ktp.includes(q) ||
        r.namaPoktan.toLowerCase().includes(q) ||
        r.namaKios.toLowerCase().includes(q) ||
        r.kodeDesa.toLowerCase().includes(q) ||
        (r.alamat && r.alamat.toLowerCase().includes(q));

      const matchKomoditas =
        !filterKomoditas ||
        r.komoditasMT1 === filterKomoditas ||
        r.komoditasMT2 === filterKomoditas ||
        r.komoditasMT3 === filterKomoditas;

      const matchPoktan = !filterPoktan || r.namaPoktan === filterPoktan;

      return matchSearch && matchKomoditas && matchPoktan;
    });
  }, [kecamatanRecords, searchTerm, filterKomoditas, filterPoktan]);

  // Pagination for master table
  const totalPages = Math.ceil(filteredMasterRecords.length / pageSize) || 1;
  const paginatedRecords = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredMasterRecords.slice(start, start + pageSize);
  }, [filteredMasterRecords, currentPage]);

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

  // Distinct Poktan in this Kecamatan
  const poktanInKec = useMemo(() => {
    const set = new Set<string>();
    kecamatanRecords.forEach((r) => {
      if (r.namaPoktan) set.add(r.namaPoktan);
    });
    return Array.from(set).sort();
  }, [kecamatanRecords]);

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
      {/* ============================================================ */}
      {/* Wilayah Navigation Header & Quick Switcher Banner            */}
      {/* ============================================================ */}
      <div className="bg-gradient-to-r from-emerald-900 via-teal-900 to-slate-900 rounded-3xl p-6 text-white shadow-xl border border-emerald-800/50">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          {/* Title & Hierarchy Breadcrumb */}
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-300">
              <span className="flex items-center gap-1">
                <Building2 className="w-3.5 h-3.5" />
                {activeKabupaten}
              </span>
              <ChevronRight className="w-3.5 h-3.5 text-emerald-400/60" />
              <span className="flex items-center gap-1 text-white bg-emerald-700/60 px-2 py-0.5 rounded-lg border border-emerald-500/40">
                <MapPin className="w-3.5 h-3.5 text-emerald-300" />
                Kecamatan {activeKecamatan}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
                Kecamatan {activeKecamatan}
              </h2>
              {anomalyCountKec > 0 ? (
                <span className="px-3 py-1 rounded-full text-xs font-black bg-rose-500 text-white border border-rose-400 flex items-center gap-1.5 shadow-md">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  {anomalyCountKec} Temuan Anomali
                </span>
              ) : (
                <span className="px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  Status Integritas Valid
                </span>
              )}
            </div>

            <p className="text-xs sm:text-sm text-emerald-200/80 max-w-2xl">
              Data e-RDKK pupuk bersubsidi resmi untuk wilayah Kecamatan {activeKecamatan},{' '}
              {activeKabupaten}. Tersimpan aman di LocalStorage.
            </p>
          </div>

          {/* Quick Selectors & Action Buttons */}
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Quick Select Kabupaten & Delete Kabupaten Button */}
            <div className="flex items-center gap-1.5 bg-emerald-950/80 border border-emerald-700/60 rounded-xl px-2 py-1">
              <Building2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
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
                className="bg-transparent text-emerald-100 text-xs font-bold pr-2 focus:outline-none cursor-pointer"
              >
                {hierarchy.map((kab) => (
                  <option key={kab.namaKabupaten} value={kab.namaKabupaten} className="bg-slate-900 text-white">
                    {kab.namaKabupaten}
                  </option>
                ))}
              </select>

              {onRequestDeleteKabupaten && (
                <button
                  type="button"
                  onClick={() => onRequestDeleteKabupaten(activeKabupaten)}
                  className="p-1 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-950/50 transition cursor-pointer"
                  title={`Hapus Seluruh ${activeKabupaten}`}
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </div>

            {/* Quick Select Kecamatan */}
            <div className="relative">
              <select
                aria-label="Pilih Kecamatan"
                value={activeKecamatan}
                onChange={(e) => onSelectWilayah(activeKabupaten, e.target.value)}
                className="bg-emerald-950/80 border border-emerald-700/60 text-emerald-100 text-xs font-bold rounded-xl px-3 py-2 pr-7 focus:outline-none focus:ring-2 focus:ring-emerald-400 cursor-pointer"
              >
                {currentKabGroup?.kecamatanList.map((kec) => (
                  <option key={kec.namaKecamatan} value={kec.namaKecamatan} className="bg-slate-900 text-white">
                    Kec. {kec.namaKecamatan} ({kec.totalPetani} Petani)
                  </option>
                ))}
              </select>
            </div>

            {/* Add New Kecamatan Button */}
            <button
              onClick={onOpenImport || onOpenAddKecamatan}
              className="px-3 py-2 bg-emerald-800/80 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl border border-emerald-500/50 flex items-center gap-1.5 transition shadow-sm cursor-pointer"
              title="Tambah Kecamatan baru via Impor File Excel e-RDKK"
            >
              <Upload className="w-3.5 h-3.5 text-teal-300" />
              <span>Tambah Kecamatan</span>
            </button>

            {/* Delete this Kecamatan Button */}
            {onRequestDeleteKecamatan && (
              <button
                type="button"
                onClick={() => onRequestDeleteKecamatan(activeKabupaten, activeKecamatan)}
                className="px-3 py-2 bg-rose-950/60 hover:bg-rose-700 text-rose-300 hover:text-white text-xs font-bold rounded-xl border border-rose-600/50 flex items-center gap-1.5 transition cursor-pointer"
                title={`Hapus Kecamatan ${activeKecamatan}`}
              >
                <Trash2 className="w-3.5 h-3.5 text-rose-400 group-hover:text-white" />
                <span>Hapus Kec</span>
              </button>
            )}

            {/* Export Excel for this Kecamatan */}
            {kecamatanRecords.length > 0 && (
              <button
                onClick={() => exportMasterDataToExcel(kecamatanRecords)}
                className="p-2 bg-white/10 hover:bg-white/20 text-white text-xs font-bold rounded-xl border border-white/20 flex items-center gap-1 transition cursor-pointer"
                title="Unduh Data Excel Kecamatan"
              >
                <Download className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Kecamatan KPI Quick Stats Strip */}
        <div className="mt-6 pt-5 border-t border-emerald-800/60 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
          <div className="bg-emerald-950/40 p-2.5 rounded-xl border border-emerald-800/40">
            <span className="text-[10px] text-emerald-300 font-semibold block">Total Petani (NIK)</span>
            <span className="text-lg font-black text-white">{kecamatanStats.totalPetani.toLocaleString()}</span>
          </div>

          <div className="bg-emerald-950/40 p-2.5 rounded-xl border border-emerald-800/40">
            <span className="text-[10px] text-emerald-300 font-semibold block">Baris e-RDKK</span>
            <span className="text-lg font-black text-emerald-200">{kecamatanStats.totalRecords.toLocaleString()}</span>
          </div>

          <div className="bg-emerald-950/40 p-2.5 rounded-xl border border-emerald-800/40">
            <span className="text-[10px] text-emerald-300 font-semibold block">Luas Lahan</span>
            <span className="text-lg font-black text-amber-300">{formatHa(kecamatanStats.totalLuasLahanHa)}</span>
          </div>

          <div className="bg-emerald-950/40 p-2.5 rounded-xl border border-emerald-800/40">
            <span className="text-[10px] text-emerald-300 font-semibold block">Total Urea</span>
            <span className="text-lg font-black text-teal-300">{formatKg(kecamatanStats.totalUrea)}</span>
          </div>

          <div className="bg-emerald-950/40 p-2.5 rounded-xl border border-emerald-800/40">
            <span className="text-[10px] text-emerald-300 font-semibold block">Total NPK</span>
            <span className="text-lg font-black text-blue-300">{formatKg(kecamatanStats.totalNpk)}</span>
          </div>

          <div className="bg-emerald-950/40 p-2.5 rounded-xl border border-emerald-800/40">
            <span className="text-[10px] text-emerald-300 font-semibold block">Grand Total Pupuk</span>
            <span className="text-lg font-black text-white">{formatKg(kecamatanStats.grandTotalPupuk)}</span>
          </div>
        </div>

        {/* ============================================================ */}
        {/* Navigation Tabs (As requested by user)                       */}
        {/* 1. Dashboard Utama per kecamatan                             */}
        {/* 2. Audit Integritas & Deteksi Anomali NIK                     */}
        {/* 3. By Name By NIK                                            */}
        {/* 4. Rekapitulasi Alokasi                                      */}
        {/* 5. Master Data e-RDKK                                        */}
        {/* ============================================================ */}
        <div className="mt-6 flex flex-wrap gap-2 border-t border-emerald-800/60 pt-4">
          <button
            onClick={() => handleSwitchTab('dashboard')}
            className={`px-4 py-2.5 rounded-xl text-xs font-extrabold flex items-center gap-2 transition cursor-pointer ${
              currentSubTab === 'dashboard'
                ? 'bg-white text-emerald-950 shadow-md shadow-emerald-950/50 scale-102'
                : 'bg-emerald-950/60 text-emerald-200 hover:bg-emerald-900 hover:text-white border border-emerald-700/40'
            }`}
          >
            <LayoutDashboard className="w-4 h-4 text-emerald-600" />
            <span>1. Dashboard Utama</span>
          </button>

          <button
            onClick={() => handleSwitchTab('audit')}
            className={`px-4 py-2.5 rounded-xl text-xs font-extrabold flex items-center gap-2 transition cursor-pointer ${
              currentSubTab === 'audit'
                ? 'bg-white text-emerald-950 shadow-md shadow-emerald-950/50 scale-102'
                : 'bg-emerald-950/60 text-emerald-200 hover:bg-emerald-900 hover:text-white border border-emerald-700/40'
            }`}
          >
            <ShieldAlert className={`w-4 h-4 ${anomalyCountKec > 0 ? 'text-rose-500' : 'text-emerald-500'}`} />
            <span>2. Audit Integritas & Anomali NIK</span>
            {anomalyCountKec > 0 && (
              <span className="ml-1 px-1.5 py-0.5 rounded-full text-[10px] font-black bg-rose-500 text-white">
                {anomalyCountKec}
              </span>
            )}
          </button>

          <button
            onClick={() => handleSwitchTab('by_name_nik')}
            className={`px-4 py-2.5 rounded-xl text-xs font-extrabold flex items-center gap-2 transition cursor-pointer ${
              currentSubTab === 'by_name_nik'
                ? 'bg-white text-emerald-950 shadow-md shadow-emerald-950/50 scale-102'
                : 'bg-emerald-950/60 text-emerald-200 hover:bg-emerald-900 hover:text-white border border-emerald-700/40'
            }`}
          >
            <UserCheck className="w-4 h-4 text-emerald-600" />
            <span>3. By Name By NIK</span>
          </button>

          <button
            onClick={() => handleSwitchTab('rekapitulasi')}
            className={`px-4 py-2.5 rounded-xl text-xs font-extrabold flex items-center gap-2 transition cursor-pointer ${
              currentSubTab === 'rekapitulasi'
                ? 'bg-white text-emerald-950 shadow-md shadow-emerald-950/50 scale-102'
                : 'bg-emerald-950/60 text-emerald-200 hover:bg-emerald-900 hover:text-white border border-emerald-700/40'
            }`}
          >
            <BarChart3 className="w-4 h-4 text-emerald-600" />
            <span>4. Rekapitulasi Alokasi</span>
          </button>

          <button
            onClick={() => handleSwitchTab('monitoring_transaksi')}
            className={`px-4 py-2.5 rounded-xl text-xs font-extrabold flex items-center gap-2 transition cursor-pointer ${
              currentSubTab === 'monitoring_transaksi'
                ? 'bg-white text-emerald-950 shadow-md shadow-emerald-950/50 scale-102'
                : 'bg-emerald-950/60 text-emerald-200 hover:bg-emerald-900 hover:text-white border border-emerald-700/40'
            }`}
          >
            <Activity className="w-4 h-4 text-emerald-600" />
            <span>5. Monitoring Transaksi Petani</span>
            {overQuotaCountInKec > 0 && (
              <span className="ml-1 px-1.5 py-0.5 rounded-full text-[10px] font-black bg-rose-500 text-white animate-pulse">
                {overQuotaCountInKec} Lebih
              </span>
            )}
          </button>

          <button
            onClick={() => handleSwitchTab('master_data')}
            className={`px-4 py-2.5 rounded-xl text-xs font-extrabold flex items-center gap-2 transition cursor-pointer ${
              currentSubTab === 'master_data'
                ? 'bg-white text-emerald-950 shadow-md shadow-emerald-950/50 scale-102'
                : 'bg-emerald-950/60 text-emerald-200 hover:bg-emerald-900 hover:text-white border border-emerald-700/40'
            }`}
          >
            <TableProperties className="w-4 h-4 text-emerald-600" />
            <span>6. Master Data e-RDKK</span>
            <span className="ml-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-800 text-slate-300">
              {kecamatanRecords.length}
            </span>
          </button>
        </div>
      </div>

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
              Kecamatan ini telah resmi terdaftar di sistem dan tersimpan di LocalStorage.
              Anda dapat mulai menambahkan data petani perseorangan atau mengimpor file Excel e-RDKK untuk kecamatan ini.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {onOpenImport && (
              <button
                onClick={onOpenImport}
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
          <ByNameByNik
            farmers={kecamatanFarmers}
            selectedFarmer={selectedFarmer}
            onSelectFarmer={onSelectFarmer}
          />
        </div>
      )}

      {/* ============================================================ */}
      {/* Tab 4: Rekapitulasi Alokasi Per Kecamatan                    */}
      {/* ============================================================ */}
      {currentSubTab === 'rekapitulasi' && (
        <div className="space-y-6">
          <RekapitulasiView
            farmers={kecamatanFarmers}
            records={kecamatanRecords}
            onSelectFarmer={onSelectFarmer}
          />
        </div>
      )}

      {/* ============================================================ */}
      {/* Tab 5: Monitoring Transaksi Per Petani vs Alokasi e-RDKK     */}
      {/* ============================================================ */}
      {currentSubTab === 'monitoring_transaksi' && (
        <div className="space-y-6">
          <MonitoringTransaksiPetaniView
            records={kecamatanRecords}
            farmers={kecamatanFarmers}
            kartuTaniRecords={kartuTaniRecords}
            ipubersRecords={ipubersRecords}
            selectedKabupaten={activeKabupaten}
            selectedKecamatan={activeKecamatan}
          />
        </div>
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

              {/* Poktan Filter */}
              {poktanInKec.length > 0 && (
                <select
                  value={filterPoktan}
                  onChange={(e) => {
                    setFilterPoktan(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="p-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold text-slate-700"
                >
                  <option value="">Semua Poktan ({poktanInKec.length})</option>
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
            <table className="w-full text-left text-xs border-collapse">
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
                    const agg = farmers.find((f) => f.ktp === cleanNik);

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
