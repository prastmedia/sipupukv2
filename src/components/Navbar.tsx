import React, { useRef } from 'react';
import {
  LayoutDashboard,
  ShieldAlert,
  UserCheck,
  TableProperties,
  BarChart3,
  FileSpreadsheet,
  Upload,
  Download,
  FileText,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { ActiveTab } from '../types/fertilizer';

interface NavbarProps {
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  anomalyCount: number;
  totalPetani: number;
  totalRecords: number;
  onOpenImport: () => void;
  onExportMaster: () => void;
  onDownloadTemplate: () => void;
  onResetSample: () => void;
  onAddNewFarmer?: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  setActiveTab,
  anomalyCount,
  totalPetani,
  totalRecords,
  onOpenImport,
  onExportMaster,
  onDownloadTemplate,
  onResetSample,
  onAddNewFarmer,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const navItems = [
    {
      id: 'dashboard' as ActiveTab,
      label: 'Dashboard Utama',
      icon: LayoutDashboard,
    },
    {
      id: 'audit' as ActiveTab,
      label: 'Audit Integritas & Anomali',
      icon: ShieldAlert,
      badge: anomalyCount > 0 ? anomalyCount : undefined,
      badgeColor: 'bg-rose-500 text-white',
    },
    {
      id: 'by_name_nik' as ActiveTab,
      label: 'By Name By NIK',
      icon: UserCheck,
    },
    {
      id: 'rekapitulasi' as ActiveTab,
      label: 'Rekapitulasi 1 Tahun',
      icon: BarChart3,
    },
    {
      id: 'master_data' as ActiveTab,
      label: 'Master Data e-RDKK',
      icon: TableProperties,
      badge: totalRecords,
      badgeColor: 'bg-emerald-100 text-emerald-800',
    },
  ];

  return (
    <header className="bg-emerald-900 text-white shadow-lg sticky top-0 z-40">
      {/* Top Banner Branding */}
      <div className="border-b border-emerald-800/80 px-4 lg:px-8 py-3 bg-emerald-950/60">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-emerald-500 to-teal-400 flex items-center justify-center shadow-md shadow-emerald-950/40 text-white font-black text-xl">
              🌾
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-extrabold text-base lg:text-lg tracking-tight text-white flex items-center gap-2">
                  SI-PUPUK <span className="text-emerald-400 font-semibold text-sm lg:text-base">| e-RDKK & Validasi NIK</span>
                </h1>
                <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-800 text-emerald-200 border border-emerald-700">
                  Permentan RI
                </span>
              </div>
              <p className="text-xs text-emerald-200/80">
                Sistem Pengawasan Alokasi Pupuk Bersubsidi, Rekap MT1-MT3 & Audit Tepat Sasaran
              </p>
            </div>
          </div>

          {/* Quick Action Buttons */}
          <div className="flex items-center flex-wrap gap-2">
            <button
              onClick={onResetSample}
              title="Muat Ulang Contoh Data Realistis"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-800/60 hover:bg-emerald-800 text-emerald-200 hover:text-white text-xs font-medium transition border border-emerald-700/60"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Data Demo</span>
            </button>

            <button
              onClick={onDownloadTemplate}
              title="Unduh Format Template Excel e-RDKK"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-800/60 hover:bg-emerald-800 text-emerald-200 hover:text-white text-xs font-medium transition border border-emerald-700/60"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Template Excel</span>
            </button>

            <button
              onClick={onOpenImport}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow-sm transition"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Import Excel/CSV</span>
            </button>

            <button
              onClick={onExportMaster}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold shadow-sm transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Export Master</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Tab Navigation */}
      <div className="px-4 lg:px-8 bg-emerald-900">
        <div className="max-w-7xl mx-auto flex items-center justify-between overflow-x-auto scrollbar-none">
          <nav className="flex items-center gap-1 py-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-lg font-medium text-xs sm:text-sm whitespace-nowrap transition-all ${
                    isActive
                      ? 'bg-emerald-800/90 text-white shadow-inner font-semibold border-b-2 border-emerald-400'
                      : 'text-emerald-100 hover:bg-emerald-800/50 hover:text-white'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${isActive ? 'text-emerald-300' : 'text-emerald-400/80'}`} />
                  <span>{item.label}</span>
                  {item.badge !== undefined && (
                    <span
                      className={`ml-1 text-[11px] px-1.5 py-0.2 rounded-full font-bold shadow-xs ${
                        item.badgeColor || 'bg-slate-700 text-white'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="hidden lg:flex items-center text-xs text-emerald-300 gap-4 pl-4 border-l border-emerald-800">
            <div>
              <span className="text-emerald-400 font-bold">{totalPetani}</span> Petani Terdata
            </div>
            {anomalyCount > 0 ? (
              <div className="flex items-center gap-1 text-rose-300 font-medium">
                <span className="w-2 h-2 rounded-full bg-rose-400 animate-pulse"></span>
                {anomalyCount} Anomali NIK
              </div>
            ) : (
              <div className="flex items-center gap-1 text-emerald-300">
                <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
                Data Bersih
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};
