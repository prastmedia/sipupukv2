import React, { useState, useMemo } from 'react';
import {
  LayoutDashboard,
  ClipboardList,
  UserCheck,
  BarChart3,
  TableProperties,
  Users,
  Database,
  Upload,
  Plus,
  Download,
  LogOut,
  Sprout,
  MapPin,
  Building2,
  Store,
  ChevronDown,
  ChevronRight,
  X,
  HardDrive,
  ShieldAlert,
  Trash2,
  CreditCard,
  Smartphone,
  Activity,
  PanelLeftClose,
} from 'lucide-react';
import { ActiveTab, UserAccount, PetaniRecord, FarmerAggregated } from '../types/fertilizer';
import { TransaksiSubTab } from '../types/transaksi';
import { getWilayahHierarchy, RegisteredWilayah, isSameKabupaten } from '../utils/wilayahUtils';
import { isUserGlobalAdmin, getUserAllowedKabupatens } from '../utils/auth';
import { KecamatanSubTab } from './KecamatanDataView';

interface SidebarProps {
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  kecamatanSubTab: KecamatanSubTab;
  setKecamatanSubTab: (subTab: KecamatanSubTab) => void;
  currentUser: UserAccount | null;
  onLogout: () => void;
  anomalyCount: number;
  totalPetani: number;
  totalRecords: number;
  records: PetaniRecord[];
  farmers: FarmerAggregated[];
  selectedKabupaten: string;
  selectedKecamatan: string;
  onSelectKecamatan: (kabupaten: string, kecamatan: string, subTab?: KecamatanSubTab) => void;
  onOpenAddKecamatan: () => void;
  onRequestDeleteKabupaten?: (kabupaten: string) => void;
  onRequestDeleteKecamatan?: (kabupaten: string, kecamatan: string) => void;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
  onOpenImport: () => void;
  onAddNewFarmer?: () => void;
  onExportMaster: () => void;
  registeredWilayah?: RegisteredWilayah[];
  transaksiSubTab?: TransaksiSubTab;
  setTransaksiSubTab?: (subTab: TransaksiSubTab) => void;
  totalKartuTani?: number;
  totalIpubers?: number;
  onOpenMariaDBPull?: () => void;
  hasMariaDbUpdates?: boolean;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  setActiveTab,
  kecamatanSubTab,
  setKecamatanSubTab,
  currentUser,
  onLogout,
  anomalyCount,
  totalPetani,
  totalRecords,
  records,
  farmers,
  selectedKabupaten,
  selectedKecamatan,
  onSelectKecamatan,
  onOpenAddKecamatan,
  onRequestDeleteKabupaten,
  onRequestDeleteKecamatan,
  isOpenMobile,
  onCloseMobile,
  isCollapsed = false,
  onToggleCollapse,
  onOpenImport,
  onAddNewFarmer,
  onExportMaster,
  registeredWilayah,
  transaksiSubTab = 'kartu_tani',
  setTransaksiSubTab,
  totalKartuTani = 0,
  totalIpubers = 0,
  onOpenMariaDBPull,
  hasMariaDbUpdates = false,
}) => {
  const [expandedKab, setExpandedKab] = useState<Record<string, boolean>>({
    'Kabupaten Karawang': true,
  });
  const [isMainMenuExpanded, setIsMainMenuExpanded] = useState(false);

  const isGlobalAdmin = isUserGlobalAdmin(currentUser);
  const allowedKabs = useMemo(() => getUserAllowedKabupatens(currentUser), [currentUser]);

  const hierarchy = useMemo(() => {
    const raw = getWilayahHierarchy(records, farmers, registeredWilayah);
    if (isGlobalAdmin) return raw;
    const filtered = raw.filter((g) => allowedKabs.some((k) => isSameKabupaten(k, g.namaKabupaten)));
    if (filtered.length === 0 && allowedKabs.length > 0) {
      return allowedKabs.map((kab) => ({
        namaKabupaten: kab,
        totalRecords: 0,
        totalPetani: 0,
        kecamatanList: [],
      }));
    }
    return filtered;
  }, [records, farmers, registeredWilayah, isGlobalAdmin, allowedKabs]);

  const toggleKabExpand = (kabName: string) => {
    setExpandedKab((prev) => ({
      ...prev,
      [kabName]: prev[kabName] !== undefined ? !prev[kabName] : true,
    }));
  };

  const handleSelectKecamatanSubmenu = (
    kab: string,
    kec: string,
    subTab: KecamatanSubTab = 'dashboard'
  ) => {
    onSelectKecamatan(kab, kec, subTab);
    setActiveTab('wilayah_kecamatan');
    setKecamatanSubTab(subTab);
    onCloseMobile();
  };

  const handleSelectGlobalTab = (tab: ActiveTab) => {
    setActiveTab(tab);
    onCloseMobile();
  };

  const activeScopeLabel = isGlobalAdmin
    ? currentUser?.activeKabupaten === 'ALL' || !currentUser?.activeKabupaten
      ? 'Semua Kabupaten (Global)'
      : currentUser.activeKabupaten
    : allowedKabs[0] || currentUser?.activeKabupaten || selectedKabupaten;

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpenMobile && (
        <div
          onClick={onCloseMobile}
          className="fixed inset-0 z-40 bg-slate-950/60 backdrop-blur-xs lg:hidden transition-opacity"
        />
      )}

      {/* Main Sidebar Container */}
      <aside
        className={`sipupuk-sidebar fixed top-0 bottom-0 left-0 z-50 w-72 bg-slate-900 text-slate-100 flex flex-col border-r border-slate-800 shadow-2xl transition-all duration-300 lg:z-40 ${
          isCollapsed ? 'lg:-translate-x-full' : 'lg:translate-x-0'
        } ${
          isOpenMobile ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand Header */}
        <div className="px-4 py-3.5 border-b border-slate-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-[#1685E0] to-[#43A5F4] flex items-center justify-center text-white shadow-md shadow-sky-950/50 shrink-0">
              <Sprout className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-black tracking-tight text-white">SI-PUPUK</span>
                <span className="text-[10px] font-bold text-sky-400">· Admin PUD</span>
              </div>
              <p className="text-[11px] text-slate-400 truncate">e-RDKK &amp; Validasi Wilayah</p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {/* Desktop hide button */}
            {onToggleCollapse && (
              <button
                type="button"
                onClick={onToggleCollapse}
                className="hidden lg:flex w-8 h-8 rounded-lg bg-slate-800 text-slate-400 hover:text-white items-center justify-center cursor-pointer transition hover:bg-slate-700"
                title="Sembunyikan Sidebar Menu"
                aria-label="Sembunyikan Sidebar Menu"
              >
                <PanelLeftClose className="w-4 h-4" />
              </button>
            )}

            {/* Mobile close button */}
            <button
              type="button"
              onClick={onCloseMobile}
              className="lg:hidden w-8 h-8 rounded-lg bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
              aria-label="Tutup Menu"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Unified Context & Storage Strip */}
        <div className="px-4 py-2.5 bg-slate-950/60 border-b border-slate-800/80 space-y-1.5 shrink-0">
          <div className="flex items-center justify-between text-[11px]">
            <div className="flex items-center gap-1.5 text-sky-400 font-semibold min-w-0">
              <MapPin className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate text-slate-200 font-bold">{activeScopeLabel}</span>
            </div>
            <span className="text-[10px] text-sky-400 font-semibold shrink-0">
              {isGlobalAdmin ? 'Global' : 'Terisolasi'}
            </span>
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span className="flex items-center gap-1.5">
              <HardDrive className="w-3 h-3 text-sky-400" />
              <span>Local Storage DB</span>
            </span>
            <span className="font-mono tabular-nums text-slate-300 font-semibold">
              {totalPetani.toLocaleString('id-ID')} Petani · {totalRecords.toLocaleString('id-ID')} Data
            </span>
          </div>
        </div>

        {/* Navigation Menus (Scrollable) */}
        <div className="flex-1 overflow-y-auto px-3 py-3.5 space-y-5">
          {/* 1. WILAYAH KECAMATAN & KABUPATEN */}
          <div hidden={currentUser?.permissions?.canViewWilayahKecamatan === false}>
            <div className="flex items-center justify-between px-2.5 mb-1.5">
              <span className="text-[11px] font-bold text-slate-400 tracking-wide">
                Wilayah Kecamatan
              </span>
              <button
                hidden={currentUser?.permissions?.canManageWilayah === false}
                type="button"
                onClick={onOpenAddKecamatan}
                className="text-[10px] px-2 py-0.5 rounded-md bg-slate-800 hover:bg-sky-700 text-sky-300 hover:text-white font-bold flex items-center gap-1 transition cursor-pointer border border-slate-700"
                title="Tambah Kecamatan Baru"
              >
                <Plus className="w-3 h-3" />
                <span>Kecamatan</span>
              </button>
            </div>

            <div className="space-y-1.5">
              {hierarchy.map((kab) => {
                const isExpanded =
                  expandedKab[kab.namaKabupaten] !== undefined
                    ? expandedKab[kab.namaKabupaten]
                    : selectedKabupaten.toLowerCase() === kab.namaKabupaten.toLowerCase();
                const isKabSelected =
                  activeTab === 'wilayah_kecamatan' &&
                  selectedKabupaten.toLowerCase() === kab.namaKabupaten.toLowerCase();

                return (
                  <div
                    key={kab.namaKabupaten}
                    className={`rounded-xl border transition overflow-hidden ${
                      isKabSelected
                        ? 'border-sky-600/50 bg-slate-900/90'
                        : 'border-slate-800/90 bg-slate-950/30'
                    }`}
                  >
                    {/* Kabupaten Accordion Header */}
                    <div className="w-full px-2.5 py-2 flex items-center justify-between hover:bg-slate-800/40 transition">
                      <button
                        type="button"
                        onClick={() => toggleKabExpand(kab.namaKabupaten)}
                        className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <Building2 className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-100 truncate">
                            {kab.namaKabupaten}
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono tabular-nums">
                            {kab.kecamatanList.length} Kec · {kab.totalPetani} Petani
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        {isGlobalAdmin && currentUser?.permissions?.canManageWilayah !== false && onRequestDeleteKabupaten && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onRequestDeleteKabupaten(kab.namaKabupaten);
                            }}
                            className="p-1 rounded-md text-slate-500 hover:text-rose-400 hover:bg-rose-950/40 transition opacity-60 hover:opacity-100 cursor-pointer"
                            title={`Hapus ${kab.namaKabupaten}`}
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => toggleKabExpand(kab.namaKabupaten)}
                          className="text-slate-400 p-1 hover:text-white cursor-pointer"
                          aria-label="Toggle Kecamatan"
                        >
                          {isExpanded ? (
                            <ChevronDown className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Submenu Kecamatan */}
                    {isExpanded && (
                      <div className="px-2 pb-2 pt-1 border-t border-slate-800/60 space-y-1">
                        {kab.kecamatanList.map((kec) => {
                          const isCurrentActiveKec =
                            activeTab === 'wilayah_kecamatan' &&
                            selectedKabupaten.toLowerCase() === kab.namaKabupaten.toLowerCase() &&
                            selectedKecamatan.toLowerCase() === kec.namaKecamatan.toLowerCase();

                          return (
                            <div key={kec.namaKecamatan} className="space-y-1">
                              <div
                                className={`w-full px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between transition ${
                                  isCurrentActiveKec
                                    ? 'bg-sky-600/90 text-white font-bold'
                                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleSelectKecamatanSubmenu(
                                      kab.namaKabupaten,
                                      kec.namaKecamatan,
                                      'dashboard'
                                    )
                                  }
                                  className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                                >
                                  <MapPin
                                    className={`w-3 h-3 shrink-0 ${
                                      isCurrentActiveKec ? 'text-white' : 'text-sky-400'
                                    }`}
                                  />
                                  <span className="text-xs truncate">Kec. {kec.namaKecamatan}</span>
                                </button>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  {kec.hasAnomaly && (
                                    <span
                                      className="w-1.5 h-1.5 rounded-full bg-rose-400"
                                      title="Terdapat Anomali di Kecamatan ini"
                                    />
                                  )}
                                  <span
                                    className={`text-[10px] font-mono tabular-nums ${
                                      isCurrentActiveKec ? 'text-sky-100' : 'text-slate-400'
                                    }`}
                                  >
                                    {kec.totalPetani}
                                  </span>

                                  {currentUser?.permissions?.canManageWilayah !== false && onRequestDeleteKecamatan && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onRequestDeleteKecamatan(
                                          kab.namaKabupaten,
                                          kec.namaKecamatan
                                        );
                                      }}
                                      className={`p-0.5 rounded transition cursor-pointer ${
                                        isCurrentActiveKec
                                          ? 'text-sky-200 hover:text-white'
                                          : 'text-slate-500 hover:text-rose-400 opacity-60 hover:opacity-100'
                                      }`}
                                      title={`Hapus Kecamatan ${kec.namaKecamatan}`}
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  )}
                                </div>
                              </div>

                              {/* Sub-navigation for active Kecamatan */}
                              {isCurrentActiveKec && (
                                <div className="pl-3 pr-1 py-1 space-y-0.5 border-l border-sky-500/50 ml-2.5">
                                  <button
                                    hidden={currentUser?.permissions?.canViewDashboard === false}
                                    type="button"
                                    onClick={() =>
                                      handleSelectKecamatanSubmenu(
                                        kab.namaKabupaten,
                                        kec.namaKecamatan,
                                        'dashboard'
                                      )
                                    }
                                    className={`w-full px-2 py-1 rounded-md text-[11px] text-left flex items-center gap-2 transition cursor-pointer ${
                                      kecamatanSubTab === 'dashboard'
                                        ? 'bg-sky-800/70 text-white font-semibold'
                                        : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
                                    }`}
                                  >
                                    <LayoutDashboard className="w-3 h-3 text-sky-400" />
                                    <span>Ringkasan Kecamatan</span>
                                  </button>

                                  <button
                                    hidden={currentUser?.permissions?.canViewMonitoringTebusan === false}
                                    type="button"
                                    onClick={() =>
                                      handleSelectKecamatanSubmenu(
                                        kab.namaKabupaten,
                                        kec.namaKecamatan,
                                        'monitoring_transaksi'
                                      )
                                    }
                                    className={`w-full px-2 py-1 rounded-md text-[11px] text-left flex items-center gap-2 transition cursor-pointer ${
                                      kecamatanSubTab === 'monitoring_transaksi'
                                        ? 'bg-sky-800/70 text-white font-semibold'
                                        : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
                                    }`}
                                  >
                                    <Activity className="w-3 h-3 text-sky-400" />
                                    <span>Monitoring Tebusan</span>
                                  </button>

                                  <button
                                    hidden={currentUser?.permissions?.canViewAudit === false}
                                    type="button"
                                    onClick={() =>
                                      handleSelectKecamatanSubmenu(
                                        kab.namaKabupaten,
                                        kec.namaKecamatan,
                                        'audit'
                                      )
                                    }
                                    className={`w-full px-2 py-1 rounded-md text-[11px] text-left flex items-center justify-between transition cursor-pointer ${
                                      kecamatanSubTab === 'audit'
                                        ? 'bg-sky-800/70 text-white font-semibold'
                                        : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
                                    }`}
                                  >
                                    <div className="flex items-center gap-2">
                                      <ShieldAlert className="w-3 h-3 text-rose-400" />
                                      <span>Audit Integritas NIK</span>
                                    </div>
                                  </button>

                                  <button
                                    hidden={currentUser?.permissions?.canViewByNameNik === false}
                                    type="button"
                                    onClick={() =>
                                      handleSelectKecamatanSubmenu(
                                        kab.namaKabupaten,
                                        kec.namaKecamatan,
                                        'by_name_nik'
                                      )
                                    }
                                    className={`w-full px-2 py-1 rounded-md text-[11px] text-left flex items-center gap-2 transition cursor-pointer ${
                                      kecamatanSubTab === 'by_name_nik'
                                        ? 'bg-sky-800/70 text-white font-semibold'
                                        : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
                                    }`}
                                  >
                                    <UserCheck className="w-3 h-3 text-sky-400" />
                                    <span>By Name By NIK</span>
                                  </button>

                                  <button
                                    hidden={currentUser?.permissions?.canViewRekapitulasi === false}
                                    type="button"
                                    onClick={() =>
                                      handleSelectKecamatanSubmenu(
                                        kab.namaKabupaten,
                                        kec.namaKecamatan,
                                        'rekapitulasi'
                                      )
                                    }
                                    className={`w-full px-2 py-1 rounded-md text-[11px] text-left flex items-center gap-2 transition cursor-pointer ${
                                      kecamatanSubTab === 'rekapitulasi'
                                        ? 'bg-sky-800/70 text-white font-semibold'
                                        : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
                                    }`}
                                  >
                                    <BarChart3 className="w-3 h-3 text-blue-400" />
                                    <span>Rekapitulasi Alokasi</span>
                                  </button>

                                  <button
                                    hidden={currentUser?.permissions?.canViewMasterWilayah === false}
                                    type="button"
                                    onClick={() =>
                                      handleSelectKecamatanSubmenu(
                                        kab.namaKabupaten,
                                        kec.namaKecamatan,
                                        'wilayah_kerja_ppts'
                                      )
                                    }
                                    className={`w-full px-2 py-1 rounded-md text-[11px] text-left flex items-center gap-2 transition cursor-pointer ${
                                      kecamatanSubTab === 'wilayah_kerja_ppts'
                                        ? 'bg-sky-800/70 text-white font-semibold'
                                        : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
                                    }`}
                                  >
                                    <Store className="w-3 h-3 text-sky-400" />
                                    <span>Wilayah Kerja PPTS</span>
                                  </button>

                                  <button
                                    hidden={currentUser?.permissions?.canViewMasterData === false}
                                    type="button"
                                    onClick={() =>
                                      handleSelectKecamatanSubmenu(
                                        kab.namaKabupaten,
                                        kec.namaKecamatan,
                                        'master_data'
                                      )
                                    }
                                    className={`w-full px-2 py-1 rounded-md text-[11px] text-left flex items-center gap-2 transition cursor-pointer ${
                                      kecamatanSubTab === 'master_data'
                                        ? 'bg-sky-800/70 text-white font-semibold'
                                        : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
                                    }`}
                                  >
                                    <TableProperties className="w-3 h-3 text-amber-400" />
                                    <span>Master Data e-RDKK</span>
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* 2. TRANSAKSI PENYALURAN */}
          <div hidden={currentUser?.permissions?.canViewTransaksiPetani === false}>
            <div className="flex items-center justify-between px-2.5 mb-1.5">
              <span className="text-[11px] font-bold text-slate-400 tracking-wide">
                Transaksi Penyaluran
              </span>
              <span className="text-[10px] font-mono tabular-nums text-sky-400 font-semibold">
                {(totalKartuTani + totalIpubers).toLocaleString('id-ID')} Trx
              </span>
            </div>

            <div className="space-y-1">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('transaksi_petani');
                  if (setTransaksiSubTab) setTransaksiSubTab('kartu_tani');
                  if (isOpenMobile) onCloseMobile();
                }}
                className={`w-full px-3 py-2 rounded-xl flex items-center justify-between text-left transition cursor-pointer ${
                  activeTab === 'transaksi_petani' && transaksiSubTab === 'kartu_tani'
                    ? 'bg-sky-600 text-white font-bold shadow-sm'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <CreditCard
                    className={`w-4 h-4 shrink-0 ${
                      activeTab === 'transaksi_petani' && transaksiSubTab === 'kartu_tani'
                        ? 'text-white'
                        : 'text-sky-400'
                    }`}
                  />
                  <span className="text-xs truncate">Transaksi Kartu Tani</span>
                </div>
                <span
                  className={`text-[10px] font-mono tabular-nums shrink-0 ${
                    activeTab === 'transaksi_petani' && transaksiSubTab === 'kartu_tani'
                      ? 'text-sky-100'
                      : 'text-slate-400'
                  }`}
                >
                  {totalKartuTani.toLocaleString('id-ID')}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveTab('transaksi_petani');
                  if (setTransaksiSubTab) setTransaksiSubTab('ipubers');
                  if (isOpenMobile) onCloseMobile();
                }}
                className={`w-full px-3 py-2 rounded-xl flex items-center justify-between text-left transition cursor-pointer ${
                  activeTab === 'transaksi_petani' && transaksiSubTab === 'ipubers'
                    ? 'bg-sky-600 text-white font-bold shadow-sm'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Smartphone
                    className={`w-4 h-4 shrink-0 ${
                      activeTab === 'transaksi_petani' && transaksiSubTab === 'ipubers'
                        ? 'text-white'
                        : 'text-sky-400'
                    }`}
                  />
                  <span className="text-xs truncate">Transaksi i-Pubers</span>
                </div>
                <span
                  className={`text-[10px] font-mono tabular-nums shrink-0 ${
                    activeTab === 'transaksi_petani' && transaksiSubTab === 'ipubers'
                      ? 'text-sky-100'
                      : 'text-slate-400'
                  }`}
                >
                  {totalIpubers.toLocaleString('id-ID')}
                </span>
              </button>
            </div>
          </div>

          {/* 3. MENU UTAMA & ANALISIS */}
          <div>
            <button
              type="button"
              onClick={() => setIsMainMenuExpanded((expanded) => !expanded)}
              className="w-full px-2.5 mb-1.5 flex items-center justify-between text-[11px] font-bold text-slate-400 tracking-wide hover:text-slate-200 transition cursor-pointer"
              aria-expanded={isMainMenuExpanded}
              aria-controls="sidebar-main-analysis-menu"
            >
              <span>Menu Utama &amp; Analisis</span>
              {isMainMenuExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
            </button>
            {isMainMenuExpanded && (
            <div id="sidebar-main-analysis-menu" className="space-y-1">
              <button
                  hidden={currentUser?.permissions?.canViewDashboard === false}
                type="button"
                onClick={() => handleSelectGlobalTab('dashboard')}
                className={`w-full px-3 py-2 rounded-xl flex items-center justify-between text-left transition cursor-pointer ${
                  activeTab === 'dashboard'
                    ? 'bg-sky-600 text-white font-bold shadow-sm'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <LayoutDashboard
                    className={`w-4 h-4 shrink-0 ${
                      activeTab === 'dashboard' ? 'text-white' : 'text-sky-400'
                    }`}
                  />
                  <span className="text-xs truncate">Dashboard Utama</span>
                </div>
              </button>

              <button
                hidden={currentUser?.permissions?.canViewRekapitulasi === false}
                type="button"
                onClick={() => handleSelectGlobalTab('sk_dinas_kecamatan')}
                className={`w-full px-3 py-2 rounded-xl flex items-center justify-between text-left transition cursor-pointer ${
                  activeTab === 'sk_dinas_kecamatan'
                    ? 'bg-sky-600 text-white font-bold shadow-sm'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <ClipboardList className={`w-4 h-4 shrink-0 ${activeTab === 'sk_dinas_kecamatan' ? 'text-white' : 'text-amber-400'}`} />
                  <span className="text-xs truncate">Input SK Dinas Kecamatan</span>
                </div>
              </button>

              <button
                  hidden={currentUser?.permissions?.canViewTransaksiPetani === false}
                type="button"
                onClick={() => handleSelectGlobalTab('transaksi_petani')}
                className={`w-full px-3 py-2 rounded-xl flex items-center justify-between text-left transition cursor-pointer ${
                  activeTab === 'transaksi_petani'
                    ? 'bg-sky-600 text-white font-bold shadow-sm'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Activity
                    className={`w-4 h-4 shrink-0 ${
                      activeTab === 'transaksi_petani' ? 'text-white' : 'text-sky-400'
                    }`}
                  />
                  <span className="text-xs truncate">Monitoring Transaksi</span>
                </div>
              </button>

              {isGlobalAdmin && (
                <button
                  hidden={currentUser?.permissions?.canViewKiosCoverage === false}
                  type="button"
                  onClick={() => handleSelectGlobalTab('kios_coverage')}
                  className={`w-full px-3 py-2 rounded-xl flex items-center justify-between text-left transition cursor-pointer ${
                    activeTab === 'kios_coverage'
                      ? 'bg-sky-600 text-white font-bold shadow-sm'
                      : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <MapPin className={`w-4 h-4 shrink-0 ${activeTab === 'kios_coverage' ? 'text-white' : 'text-sky-400'}`} />
                    <span className="text-xs truncate">Manajemen Cakupan Kios</span>
                  </div>
                </button>
              )}

              <button
                  hidden={currentUser?.permissions?.canViewMonitoringTebusan === false}
                type="button"
                onClick={() => handleSelectGlobalTab('monitoring_tebusan')}
                className={`w-full px-3 py-2 rounded-xl flex items-center justify-between text-left transition cursor-pointer ${
                  activeTab === 'monitoring_tebusan'
                    ? 'bg-sky-600 text-white font-bold shadow-sm'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Activity
                    className={`w-4 h-4 shrink-0 ${
                      activeTab === 'monitoring_tebusan' ? 'text-white' : 'text-sky-400'
                    }`}
                  />
                  <span className="text-xs truncate">Monitoring Tebusan</span>
                </div>
              </button>

              {(isGlobalAdmin || currentUser?.permissions?.canViewAudit !== false) && (
                <button
                  hidden={currentUser?.permissions?.canViewAudit === false}
                  type="button"
                  onClick={() => handleSelectGlobalTab('audit')}
                  className={`w-full px-3 py-2 rounded-xl flex items-center justify-between text-left transition cursor-pointer ${
                    activeTab === 'audit'
                      ? 'bg-sky-600 text-white font-bold shadow-sm'
                      : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <ShieldAlert
                      className={`w-4 h-4 shrink-0 ${
                        activeTab === 'audit' ? 'text-white' : 'text-rose-400'
                      }`}
                    />
                    <span className="text-xs truncate">Audit Integritas NIK</span>
                  </div>
                  {anomalyCount > 0 && (
                    <span
                      className={`text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded font-bold shrink-0 ${
                        activeTab === 'audit'
                          ? 'bg-white/20 text-white'
                          : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      {anomalyCount}
                    </span>
                  )}
                </button>
              )}

              <button
                  hidden={currentUser?.permissions?.canViewByNameNik === false}
                type="button"
                onClick={() => handleSelectGlobalTab('by_name_nik')}
                className={`w-full px-3 py-2 rounded-xl flex items-center justify-between text-left transition cursor-pointer ${
                  activeTab === 'by_name_nik'
                    ? 'bg-sky-600 text-white font-bold shadow-sm'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <UserCheck
                    className={`w-4 h-4 shrink-0 ${
                      activeTab === 'by_name_nik' ? 'text-white' : 'text-sky-400'
                    }`}
                  />
                  <span className="text-xs truncate">By Name By NIK</span>
                </div>
              </button>

              <button
                  hidden={currentUser?.permissions?.canViewRekapitulasi === false}
                type="button"
                onClick={() => handleSelectGlobalTab('rekapitulasi')}
                className={`w-full px-3 py-2 rounded-xl flex items-center justify-between text-left transition cursor-pointer ${
                  activeTab === 'rekapitulasi'
                    ? 'bg-sky-600 text-white font-bold shadow-sm'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <BarChart3
                    className={`w-4 h-4 shrink-0 ${
                      activeTab === 'rekapitulasi' ? 'text-white' : 'text-blue-400'
                    }`}
                  />
                  <span className="text-xs truncate">Rekapitulasi Alokasi</span>
                </div>
              </button>

              <button
                hidden={currentUser?.permissions?.canViewRekapitulasi === false}
                type="button"
                onClick={() => handleSelectGlobalTab('rekap_distributor_f6')}
                className={`w-full px-3 py-2 rounded-xl flex items-center justify-between text-left transition cursor-pointer ${
                  activeTab === 'rekap_distributor_f6'
                    ? 'bg-sky-600 text-white font-bold shadow-sm'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Activity className={`w-4 h-4 shrink-0 ${activeTab === 'rekap_distributor_f6' ? 'text-white' : 'text-amber-400'}`} />
                  <span className="text-xs truncate">Alokasi & Realisasi F6 Distributor</span>
                </div>
              </button>

              <button
                  hidden={currentUser?.permissions?.canViewMasterData === false}
                type="button"
                onClick={() => handleSelectGlobalTab('master_data')}
                className={`w-full px-3 py-2 rounded-xl flex items-center justify-between text-left transition cursor-pointer ${
                  activeTab === 'master_data'
                    ? 'bg-sky-600 text-white font-bold shadow-sm'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <TableProperties
                    className={`w-4 h-4 shrink-0 ${
                      activeTab === 'master_data' ? 'text-white' : 'text-amber-400'
                    }`}
                  />
                  <span className="text-xs truncate">Master Data e-RDKK</span>
                </div>
                <span
                  className={`text-[10px] font-mono tabular-nums shrink-0 ${
                    activeTab === 'master_data' ? 'text-sky-100' : 'text-slate-400'
                  }`}
                >
                  {totalRecords.toLocaleString('id-ID')}
                </span>
              </button>
            </div>
            )}
          </div>

          {/* 4. ADMINISTRASI SISTEM & DATABASE */}
          {(isGlobalAdmin ||
            currentUser?.permissions?.canManageWilayah ||
            currentUser?.permissions?.canManageUsers ||
            currentUser?.permissions?.canManageDatabase) && (
            <div>
              <div className="px-2.5 mb-1.5 text-[11px] font-bold text-slate-400 tracking-wide">
                Administrasi &amp; Database
              </div>
              <div className="space-y-1">
                {(isGlobalAdmin || currentUser?.permissions?.canManageWilayah) && (
                  <button
                  hidden={currentUser?.permissions?.canViewMasterWilayah === false}
                    type="button"
                    onClick={() => handleSelectGlobalTab('master_wilayah')}
                    className={`w-full px-3 py-2 rounded-xl flex items-center justify-between text-left transition cursor-pointer ${
                      activeTab === 'master_wilayah'
                        ? 'bg-sky-600 text-white font-bold shadow-sm'
                        : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Building2
                        className={`w-4 h-4 shrink-0 ${
                          activeTab === 'master_wilayah' ? 'text-white' : 'text-sky-400'
                        }`}
                      />
                      <span className="text-xs truncate">Master Wilayah &amp; Desa</span>
                    </div>
                  </button>
                )}

                {(isGlobalAdmin || currentUser?.permissions?.canManageUsers) && (
                  <button
                  hidden={currentUser?.permissions?.canManageUsers === false}
                    type="button"
                    onClick={() => handleSelectGlobalTab('users_management')}
                    className={`w-full px-3 py-2 rounded-xl flex items-center justify-between text-left transition cursor-pointer ${
                      activeTab === 'users_management'
                        ? 'bg-sky-600 text-white font-bold shadow-sm'
                        : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Users
                        className={`w-4 h-4 shrink-0 ${
                          activeTab === 'users_management' ? 'text-white' : 'text-sky-400'
                        }`}
                      />
                      <span className="text-xs truncate">Hak Akses &amp; Pengguna</span>
                    </div>
                  </button>
                )}

                {(isGlobalAdmin || currentUser?.permissions?.canManageDatabase) && (
                  <button
                  hidden={currentUser?.permissions?.canManageDatabase === false}
                    type="button"
                    onClick={() => handleSelectGlobalTab('database_management')}
                    className={`w-full px-3 py-2 rounded-xl flex items-center justify-between text-left transition cursor-pointer ${
                      activeTab === 'database_management'
                        ? 'bg-sky-600 text-white font-bold shadow-sm'
                        : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Database
                        className={`w-4 h-4 shrink-0 ${
                          activeTab === 'database_management' ? 'text-white' : 'text-sky-400'
                        }`}
                      />
                      <span className="text-xs truncate">Manajemen Database</span>
                    </div>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* 5. PINTASAN AKSI DATA */}
          <div>
            <div className="px-2.5 mb-1.5 text-[11px] font-bold text-slate-400 tracking-wide">
              Pintasan Data e-RDKK
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {onAddNewFarmer && (
                <button
                  type="button"
                  onClick={() => {
                    onAddNewFarmer();
                    if (isOpenMobile) onCloseMobile();
                  }}
                  className="p-2 bg-slate-800/70 hover:bg-slate-800 border border-slate-700/80 rounded-xl text-center transition flex flex-col items-center gap-1 text-slate-200 cursor-pointer"
                  title="Tambah Data Petani Baru"
                >
                  <Plus className="w-3.5 h-3.5 text-sky-400" />
                  <span className="text-[10px] font-semibold leading-tight">+ Petani</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  onOpenImport();
                  if (isOpenMobile) onCloseMobile();
                }}
                className="p-2 bg-slate-800/70 hover:bg-slate-800 border border-slate-700/80 rounded-xl text-center transition flex flex-col items-center gap-1 text-slate-200 cursor-pointer"
                title="Impor Master Data e-RDKK Excel"
              >
                <Upload className="w-3.5 h-3.5 text-sky-400" />
                <span className="text-[10px] font-semibold leading-tight">Impor XLS</span>
              </button>

              <button
                type="button"
                onClick={onExportMaster}
                className="p-2 bg-slate-800/70 hover:bg-slate-800 border border-slate-700/80 rounded-xl text-center transition flex flex-col items-center gap-1 text-slate-200 cursor-pointer"
                title="Ekspor Data e-RDKK ke Excel"
              >
                <Download className="w-3.5 h-3.5 text-amber-400" />
                <span className="text-[10px] font-semibold leading-tight">Ekspor XLS</span>
              </button>
            </div>

            {onOpenMariaDBPull && (
              <button
                type="button"
                onClick={() => {
                  onOpenMariaDBPull();
                  if (isOpenMobile) onCloseMobile();
                }}
                className={`w-full mt-2 p-2 rounded-xl text-center transition flex items-center justify-center gap-2 cursor-pointer border ${
                  hasMariaDbUpdates
                    ? 'bg-amber-500 hover:bg-amber-600 border-amber-400 text-white font-extrabold animate-pulse'
                    : 'bg-sky-950/60 hover:bg-sky-900/80 border-sky-800/80 text-sky-200 font-bold'
                }`}
                title="Pintasan User Umum: Cek & Muat Ulang Database MariaDB (Pull Only)"
              >
                <Download className={`w-3.5 h-3.5 ${hasMariaDbUpdates ? 'text-white' : 'text-sky-400'}`} />
                <span className="text-xs">
                  {hasMariaDbUpdates ? '⚠️ Update Data Tersedia' : 'Cek & Pull DB MariaDB'}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* User Profile & Sign Out Bar */}
        <div className="p-3.5 border-t border-slate-800 bg-slate-950/80 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-sky-600/20 border border-sky-500/40 flex items-center justify-center font-black text-xs text-sky-300 shrink-0">
                {(currentUser?.namaLengkap || currentUser?.username || 'P')
                  .charAt(0)
                  .toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-100 truncate">
                  {currentUser?.namaLengkap || currentUser?.username || 'Petugas'}
                </div>
                <div className="text-[10px] text-sky-400 truncate">
                  @{currentUser?.username} · {currentUser?.role}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onLogout}
              className="px-2.5 py-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-900 border border-rose-800/60 text-rose-300 hover:text-white transition cursor-pointer flex items-center gap-1 text-xs font-bold shrink-0"
              title="Keluar dari Aplikasi"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Keluar</span>
            </button>
          </div>
        </div>
      </aside>
    </>
  );
};
