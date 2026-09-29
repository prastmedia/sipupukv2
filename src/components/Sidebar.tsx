import React, { useState, useMemo } from 'react';
import {
  LayoutDashboard,
  AlertTriangle,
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
  ChevronDown,
  ChevronRight,
  X,
  Globe,
  HardDrive,
  ShieldAlert,
  Trash2,
  CreditCard,
  Smartphone,
  Receipt,
  ShoppingBag,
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
  onOpenImport: () => void;
  onAddNewFarmer?: () => void;
  onExportMaster: () => void;
  registeredWilayah?: RegisteredWilayah[];
  transaksiSubTab?: TransaksiSubTab;
  setTransaksiSubTab?: (subTab: TransaksiSubTab) => void;
  totalKartuTani?: number;
  totalIpubers?: number;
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
  onOpenImport,
  onAddNewFarmer,
  onExportMaster,
  registeredWilayah,
  transaksiSubTab = 'kartu_tani',
  setTransaksiSubTab,
  totalKartuTani = 0,
  totalIpubers = 0,
}) => {
  // Collapsible state for each kabupaten accordion
  const [expandedKab, setExpandedKab] = useState<Record<string, boolean>>({
    'Kabupaten Karawang': true,
    'Kabupaten Subang': true,
  });

  const isGlobalAdmin = isUserGlobalAdmin(currentUser);
  const allowedKabs = useMemo(() => getUserAllowedKabupatens(currentUser), [currentUser]);

  // Compute Kabupaten -> Kecamatan hierarchy, strictly scoped to allowedKabs for restricted users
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
      [kabName]: prev[kabName] !== undefined ? !prev[kabName] : false,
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

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpenMobile && (
        <div
          onClick={onCloseMobile}
          className="fixed inset-0 z-40 bg-slate-900/60 backdrop-blur-xs lg:hidden transition-opacity"
        />
      )}

      {/* Main Sidebar Container */}
      <aside
        className={`fixed top-0 bottom-0 left-0 z-50 w-72 bg-slate-900 text-slate-100 flex flex-col border-r border-slate-800 shadow-2xl transition-transform duration-300 lg:translate-x-0 ${
          isOpenMobile ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand Header */}
        <div className="p-5 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-emerald-600 to-teal-500 flex items-center justify-center text-white shadow-lg shadow-emerald-900/40">
              <Sprout className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-base font-black tracking-tight text-white">SI-PUPUK</span>
                <span className="px-1.5 py-0.5 rounded text-[9px] font-extrabold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                  Admin PUD
                </span>
              </div>
              <p className="text-[11px] text-slate-400 font-medium">e-RDKK & Validasi Wilayah</p>
            </div>
          </div>

          <button
            onClick={onCloseMobile}
            className="lg:hidden w-8 h-8 rounded-lg bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* LocalStorage Status Pill */}
        <div className="px-5 py-2.5 border-b border-slate-800/80 bg-slate-950/50 flex items-center justify-between text-[11px]">
          <div className="flex items-center gap-1.5 text-emerald-400 font-bold">
            <HardDrive className="w-3.5 h-3.5" />
            <span>LocalStorage Aktif</span>
          </div>
          <div className="text-slate-400">
            <strong className="text-slate-200">{totalPetani.toLocaleString()}</strong> Petani
          </div>
        </div>

        {/* Active Kabupaten Pill */}
        <div className="px-5 py-2 bg-emerald-950/50 border-b border-emerald-800/40 flex items-center justify-between text-[11px]">
          <div className="flex items-center gap-1.5 text-emerald-300 font-bold min-w-0">
            <MapPin className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span className="truncate">
              {isGlobalAdmin
                ? currentUser?.activeKabupaten || selectedKabupaten
                : allowedKabs[0] || currentUser?.activeKabupaten || selectedKabupaten}
            </span>
          </div>
          <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-900/80 text-emerald-200 border border-emerald-600/50 font-bold shrink-0">
            {isGlobalAdmin ? 'Global' : 'Terisolasi'}
          </span>
        </div>

        {/* Navigation Menus (Scrollable) */}
        <div className="flex-1 overflow-y-auto p-4 space-y-6">
          {/* ======================================================== */}
          {/* 1. PRIMARY HIERARCHY: MENU KABUPATEN & KECAMATAN         */}
          {/* ======================================================== */}
          <div>
            <div className="flex items-center justify-between px-2 mb-2">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-400">
                Menu Kabupaten & Kecamatan
              </span>
              <button
                onClick={onOpenImport}
                className="text-[10px] px-2 py-0.5 rounded-md bg-emerald-800/80 hover:bg-emerald-700 text-white font-bold flex items-center gap-1 transition cursor-pointer border border-emerald-600/40"
                title="Tambah Kecamatan via Impor File Excel e-RDKK"
              >
                <Upload className="w-3 h-3 text-teal-300" />
                <span>Tambah Kec</span>
              </button>
            </div>

            <div className="space-y-2">
              {hierarchy.map((kab) => {
                const isExpanded = expandedKab[kab.namaKabupaten] !== false;
                const isKabSelected =
                  activeTab === 'wilayah_kecamatan' &&
                  selectedKabupaten.toLowerCase() === kab.namaKabupaten.toLowerCase();

                return (
                  <div
                    key={kab.namaKabupaten}
                    className={`rounded-2xl border transition overflow-hidden ${
                      isKabSelected
                        ? 'border-emerald-600/60 bg-emerald-950/20'
                        : 'border-slate-800/80 bg-slate-950/30'
                    }`}
                  >
                    {/* Kabupaten Accordion Header */}
                    <div className="w-full px-3 py-2.5 flex items-center justify-between hover:bg-slate-800/40 transition">
                      <button
                        type="button"
                        onClick={() => toggleKabExpand(kab.namaKabupaten)}
                        className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <Building2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-black text-slate-100 truncate">
                            {kab.namaKabupaten}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {kab.kecamatanList.length} Kec &bull; {kab.totalPetani} Petani
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenImport();
                          }}
                          className="p-1 rounded-md text-slate-500 hover:text-teal-300 hover:bg-slate-800 transition opacity-60 hover:opacity-100 cursor-pointer"
                          title={`Tambah Kecamatan di ${kab.namaKabupaten} via Impor Excel`}
                        >
                          <Upload className="w-3.5 h-3.5" />
                        </button>

                        {isGlobalAdmin && onRequestDeleteKabupaten && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onRequestDeleteKabupaten(kab.namaKabupaten);
                            }}
                            className="p-1 rounded-md text-slate-500 hover:text-rose-400 hover:bg-rose-950/40 transition opacity-60 hover:opacity-100 cursor-pointer"
                            title={`Hapus ${kab.namaKabupaten}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => toggleKabExpand(kab.namaKabupaten)}
                          className="text-slate-400 p-0.5 cursor-pointer"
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
                              {/* Kecamatan Item */}
                              <div
                                className={`w-full px-2.5 py-1.5 rounded-xl text-left flex items-center justify-between transition ${
                                  isCurrentActiveKec
                                    ? 'bg-emerald-600 text-white font-bold shadow-md shadow-emerald-950/50'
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
                                    className={`w-3.5 h-3.5 shrink-0 ${
                                      isCurrentActiveKec ? 'text-white' : 'text-emerald-400'
                                    }`}
                                  />
                                  <span className="text-xs truncate">Kec. {kec.namaKecamatan}</span>
                                </button>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  {kec.hasAnomaly && (
                                    <span
                                      className="w-2 h-2 rounded-full bg-rose-500 animate-pulse"
                                      title="Terdapat Anomali di Kecamatan ini"
                                    />
                                  )}
                                  <span
                                    className={`text-[10px] px-1.5 py-0.5 rounded font-mono ${
                                      isCurrentActiveKec
                                        ? 'bg-emerald-800 text-emerald-100'
                                        : 'bg-slate-800 text-slate-400'
                                    }`}
                                  >
                                    {kec.totalPetani}
                                  </span>

                                  {onRequestDeleteKecamatan && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onRequestDeleteKecamatan(
                                          kab.namaKabupaten,
                                          kec.namaKecamatan
                                        );
                                      }}
                                      className={`p-1 rounded-md transition cursor-pointer ${
                                        isCurrentActiveKec
                                          ? 'text-emerald-200 hover:text-white hover:bg-emerald-700'
                                          : 'text-slate-500 hover:text-rose-400 hover:bg-slate-800 opacity-60 hover:opacity-100'
                                      }`}
                                      title={`Hapus Kecamatan ${kec.namaKecamatan}`}
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  )}
                                </div>
                              </div>

                              {/* Nested Sub-menus: Dashboard, Audit, By Name By NIK, Rekapitulasi */}
                              {isCurrentActiveKec && (
                                <div className="pl-4 pr-1 py-1 space-y-1 border-l-2 border-emerald-500 ml-3">
                                  {/* 1. Dashboard Utama */}
                                  <button
                                    onClick={() =>
                                      handleSelectKecamatanSubmenu(
                                        kab.namaKabupaten,
                                        kec.namaKecamatan,
                                        'dashboard'
                                      )
                                    }
                                    className={`w-full px-2 py-1 rounded-lg text-[11px] text-left flex items-center gap-2 transition cursor-pointer ${
                                      kecamatanSubTab === 'dashboard'
                                        ? 'bg-emerald-800/80 text-white font-bold'
                                        : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
                                    }`}
                                  >
                                    <LayoutDashboard className="w-3 h-3 text-emerald-400" />
                                    <span>Dashboard Utama</span>
                                  </button>

                                  {/* 2. Audit Integritas & Anomali */}
                                  <button
                                    onClick={() =>
                                      handleSelectKecamatanSubmenu(
                                        kab.namaKabupaten,
                                        kec.namaKecamatan,
                                        'audit'
                                      )
                                    }
                                    className={`w-full px-2 py-1 rounded-lg text-[11px] text-left flex items-center justify-between transition cursor-pointer ${
                                      kecamatanSubTab === 'audit'
                                        ? 'bg-emerald-800/80 text-white font-bold'
                                        : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
                                    }`}
                                  >
                                    <div className="flex items-center gap-2">
                                      <ShieldAlert className="w-3 h-3 text-rose-400" />
                                      <span>Audit Integritas NIK</span>
                                    </div>
                                    {kec.hasAnomaly && (
                                      <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                                    )}
                                  </button>

                                  {/* 3. By Name By NIK */}
                                  <button
                                    onClick={() =>
                                      handleSelectKecamatanSubmenu(
                                        kab.namaKabupaten,
                                        kec.namaKecamatan,
                                        'by_name_nik'
                                      )
                                    }
                                    className={`w-full px-2 py-1 rounded-lg text-[11px] text-left flex items-center gap-2 transition cursor-pointer ${
                                      kecamatanSubTab === 'by_name_nik'
                                        ? 'bg-emerald-800/80 text-white font-bold'
                                        : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
                                    }`}
                                  >
                                    <UserCheck className="w-3 h-3 text-teal-400" />
                                    <span>By Name By NIK</span>
                                  </button>

                                  {/* 4. Rekapitulasi Alokasi */}
                                  <button
                                    onClick={() =>
                                      handleSelectKecamatanSubmenu(
                                        kab.namaKabupaten,
                                        kec.namaKecamatan,
                                        'rekapitulasi'
                                      )
                                    }
                                    className={`w-full px-2 py-1 rounded-lg text-[11px] text-left flex items-center gap-2 transition cursor-pointer ${
                                      kecamatanSubTab === 'rekapitulasi'
                                        ? 'bg-emerald-800/80 text-white font-bold'
                                        : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
                                    }`}
                                  >
                                    <BarChart3 className="w-3 h-3 text-blue-400" />
                                    <span>Rekapitulasi Alokasi</span>
                                  </button>

                                  {/* 5. Master Data e-RDKK */}
                                  <button
                                    onClick={() =>
                                      handleSelectKecamatanSubmenu(
                                        kab.namaKabupaten,
                                        kec.namaKecamatan,
                                        'master_data'
                                      )
                                    }
                                    className={`w-full px-2 py-1 rounded-lg text-[11px] text-left flex items-center gap-2 transition cursor-pointer ${
                                      kecamatanSubTab === 'master_data'
                                        ? 'bg-emerald-800/80 text-white font-bold'
                                        : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
                                    }`}
                                  >
                                    <TableProperties className="w-3 h-3 text-amber-400" />
                                    <span>Master Data e-RDKK</span>
                                  </button>

                                  {/* 6. Hapus Kecamatan Ini */}
                                  {onRequestDeleteKecamatan && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onRequestDeleteKecamatan(
                                          kab.namaKabupaten,
                                          kec.namaKecamatan
                                        )
                                      }
                                      className="w-full px-2 py-1 rounded-lg text-[11px] text-left flex items-center gap-2 text-rose-400 hover:text-rose-200 hover:bg-rose-950/40 transition cursor-pointer pt-1.5 border-t border-slate-800/60"
                                      title={`Hapus Kecamatan ${kec.namaKecamatan}`}
                                    >
                                      <Trash2 className="w-3 h-3 text-rose-400" />
                                      <span>Hapus Kecamatan</span>
                                    </button>
                                  )}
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

          {/* ======================================================== */}
          {/* 2. KONSOLIDASI SELURUH WILAYAH                           */}
          {/* ======================================================== */}
          <div>
            <div className="px-2 mb-2 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
              Konsolidasi Seluruh Wilayah
            </div>
            <div className="space-y-1">
              <button
                onClick={() => handleSelectGlobalTab('dashboard')}
                className={`w-full p-2.5 rounded-xl flex items-center gap-3 transition cursor-pointer ${
                  activeTab === 'dashboard'
                    ? 'bg-emerald-600 text-white font-bold shadow-lg shadow-emerald-950/40'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Globe className="w-4 h-4 text-emerald-400 shrink-0" />
                <div className="text-left min-w-0">
                  <div className="text-xs font-bold leading-tight">Dashboard Konsolidasi</div>
                  <div className="text-[10px] opacity-70">Total agregat semua kabupaten</div>
                </div>
              </button>

              <button
                onClick={() => handleSelectGlobalTab('master_data')}
                className={`w-full p-2.5 rounded-xl flex items-center gap-3 transition cursor-pointer ${
                  activeTab === 'master_data'
                    ? 'bg-emerald-600 text-white font-bold shadow-lg shadow-emerald-950/40'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <TableProperties className="w-4 h-4 text-amber-400 shrink-0" />
                <div className="text-left min-w-0 flex-1">
                  <div className="text-xs font-bold leading-tight">Master Data Nasional/Provinsi</div>
                  <div className="text-[10px] opacity-70">Seluruh {totalRecords} baris data</div>
                </div>
              </button>
            </div>
          </div>

          {/* ======================================================== */}
          {/* 3. MENU TRANSAKSI PETANI (KARTU TANI & IPUBERS)          */}
          {/* ======================================================== */}
          <div>
            <div className="flex items-center justify-between px-2 mb-2">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-400">
                Menu Transaksi Petani
              </span>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-950/80 text-emerald-300 border border-emerald-800/60 font-bold">
                {totalKartuTani + totalIpubers} Trx
              </span>
            </div>

            <div className="space-y-1">
              {/* Submenu 1: Transaksi Kartu Tani */}
              <button
                type="button"
                onClick={() => {
                  setActiveTab('transaksi_petani');
                  if (setTransaksiSubTab) setTransaksiSubTab('kartu_tani');
                  if (isOpenMobile) onCloseMobile();
                }}
                className={`w-full p-2.5 rounded-xl flex items-center justify-between transition cursor-pointer ${
                  activeTab === 'transaksi_petani' && transaksiSubTab === 'kartu_tani'
                    ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white font-bold shadow-lg shadow-emerald-950/40'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <CreditCard className="w-4 h-4 text-emerald-400 shrink-0" />
                  <div className="text-left min-w-0">
                    <div className="text-xs font-bold leading-tight">Transaksi Kartu Tani</div>
                    <div className="text-[10px] opacity-70">Penebusan via Kartu Tani</div>
                  </div>
                </div>
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-900/60 border border-slate-700/50 font-bold shrink-0">
                  {totalKartuTani}
                </span>
              </button>

              {/* Submenu 2: Transaksi Ipubers */}
              <button
                type="button"
                onClick={() => {
                  setActiveTab('transaksi_petani');
                  if (setTransaksiSubTab) setTransaksiSubTab('ipubers');
                  if (isOpenMobile) onCloseMobile();
                }}
                className={`w-full p-2.5 rounded-xl flex items-center justify-between transition cursor-pointer ${
                  activeTab === 'transaksi_petani' && transaksiSubTab === 'ipubers'
                    ? 'bg-gradient-to-r from-teal-600 to-cyan-600 text-white font-bold shadow-lg shadow-teal-950/40'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Smartphone className="w-4 h-4 text-teal-300 shrink-0" />
                  <div className="text-left min-w-0">
                    <div className="text-xs font-bold leading-tight">Transaksi Ipubers</div>
                    <div className="text-[10px] opacity-70">Aplikasi i-Pubers Kementan</div>
                  </div>
                </div>
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-900/60 border border-slate-700/50 font-bold shrink-0">
                  {totalIpubers}
                </span>
              </button>
            </div>
          </div>

          {/* ======================================================== */}
          {/* 4. ADMINISTRASI SISTEM & DATABASE                         */}
          {/* ======================================================== */}
          {(isGlobalAdmin ||
            currentUser?.permissions?.canManageWilayah ||
            currentUser?.permissions?.canManageUsers ||
            currentUser?.permissions?.canManageDatabase) && (
            <div>
              <div className="px-2 mb-2 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                Administrasi Sistem
              </div>
              <div className="space-y-1">
                {/* Menu Master Wilayah */}
                {(isGlobalAdmin || currentUser?.permissions?.canManageWilayah) && (
                  <button
                    onClick={() => handleSelectGlobalTab('master_wilayah')}
                    className={`w-full p-2.5 rounded-xl flex items-center justify-between transition cursor-pointer ${
                      activeTab === 'master_wilayah'
                        ? 'bg-emerald-600 text-white font-bold shadow-lg shadow-emerald-950/40'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Building2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      <div className="text-left min-w-0">
                        <div className="text-xs font-bold leading-tight">Master Wilayah</div>
                        <div className="text-[10px] opacity-70">Sinkronisasi & pemilahan kab</div>
                      </div>
                    </div>
                    <span className="text-[9px] px-1.5 py-0.5 rounded-md bg-emerald-950/80 text-emerald-300 border border-emerald-700/60 font-mono font-bold">
                      Sync
                    </span>
                  </button>
                )}

                {(isGlobalAdmin || currentUser?.permissions?.canManageUsers) && (
                  <button
                    onClick={() => handleSelectGlobalTab('users_management')}
                    className={`w-full p-2.5 rounded-xl flex items-center gap-3 transition cursor-pointer ${
                      activeTab === 'users_management'
                        ? 'bg-emerald-600 text-white font-bold shadow-lg shadow-emerald-950/40'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    <Users className="w-4 h-4 text-emerald-400 shrink-0" />
                    <div className="text-left min-w-0">
                      <div className="text-xs font-bold leading-tight">Hak Akses & Pengguna</div>
                      <div className="text-[10px] opacity-70">Kelola akun & hak verifikator</div>
                    </div>
                  </button>
                )}

                {(isGlobalAdmin || currentUser?.permissions?.canManageDatabase) && (
                  <button
                    onClick={() => handleSelectGlobalTab('database_management')}
                    className={`w-full p-2.5 rounded-xl flex items-center gap-3 transition cursor-pointer ${
                      activeTab === 'database_management'
                        ? 'bg-emerald-600 text-white font-bold shadow-lg shadow-emerald-950/40'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    <Database className="w-4 h-4 text-indigo-400 shrink-0" />
                    <div className="text-left min-w-0">
                      <div className="text-xs font-bold leading-tight">Manajemen Database</div>
                      <div className="text-[10px] opacity-70">Cadangan & Penyimpanan Cloud</div>
                    </div>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* ======================================================== */}
          {/* 5. PINTASAN AKSI DATA                                    */}
          {/* ======================================================== */}
          <div>
            <div className="px-2 mb-2 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
              Pintasan Aksi Data
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={onOpenImport}
                className="p-2.5 bg-slate-800/80 hover:bg-slate-800 border border-slate-700 rounded-xl text-left transition flex flex-col gap-1 text-slate-200 cursor-pointer"
                title="Impor Master Data e-RDKK Excel"
              >
                <Upload className="w-4 h-4 text-teal-400" />
                <span className="text-[11px] font-bold leading-tight">Impor Excel</span>
              </button>

              <button
                onClick={onExportMaster}
                className="p-2.5 bg-slate-800/80 hover:bg-slate-800 border border-slate-700 rounded-xl text-left transition flex flex-col gap-1 text-slate-200 cursor-pointer"
                title="Ekspor Semua Data e-RDKK ke Excel"
              >
                <Download className="w-4 h-4 text-amber-400" />
                <span className="text-[11px] font-bold leading-tight">Ekspor Semua</span>
              </button>
            </div>
          </div>
        </div>

        {/* User Profile & Sign Out Bar */}
        <div className="p-4 border-t border-slate-800 bg-slate-950/60">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-emerald-600/30 border border-emerald-500/40 flex items-center justify-center font-black text-xs text-emerald-300">
                {currentUser?.namaLengkap?.charAt(0) || 'U'}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-100 truncate">
                  {currentUser?.namaLengkap || 'Petugas'}
                </div>
                <div className="text-[10px] text-emerald-400 truncate">
                  @{currentUser?.username} &bull; {currentUser?.role}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onLogout}
              className="px-2.5 py-1.5 rounded-xl bg-rose-950/60 hover:bg-rose-900 border border-rose-800/60 text-rose-300 hover:text-white transition cursor-pointer flex items-center gap-1.5 text-xs font-bold shrink-0"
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
