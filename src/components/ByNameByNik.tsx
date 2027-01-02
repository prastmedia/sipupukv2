import React, { useState, useMemo, useRef, useDeferredValue, useEffect } from 'react';
import {
  Search,
  User,
  Store,
  Printer,
  FileCheck,
  ShieldAlert,
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Download,
  Users,
  FileText,
  CreditCard,
  QrCode,
  Eye,
} from 'lucide-react';
import { FarmerAggregated } from '../types/fertilizer';
import { TransaksiKartuTani, TransaksiIpubers } from '../types/transaksi';
import { formatKg, formatHa, getFarmerAllocationKey } from '../utils/analytics';
import { resolveKiosName } from '../utils/kiosUtils';
import { exportRekap1TahunToExcel } from '../utils/excelHandler';
import { exportHtmlReportToPDF } from '../utils/pdfHandler';
import { computeKecamatanMonitoringData } from '../utils/monitoringCalculations';
import { ModalDetailMonitoringKios } from './ModalDetailMonitoringKios';

interface ByNameByNikProps {
  farmers: FarmerAggregated[];
  selectedFarmer: FarmerAggregated | null;
  onSelectFarmer: (farmer: FarmerAggregated) => void;
  kartuTaniRecords?: TransaksiKartuTani[];
  ipubersRecords?: TransaksiIpubers[];
}

export const ByNameByNik: React.FC<ByNameByNikProps> = ({
  farmers,
  selectedFarmer,
  onSelectFarmer,
  kartuTaniRecords = [],
  ipubersRecords = [],
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 30;
  const [filterAnomalyOnly, setFilterAnomalyOnly] = useState(false);
  const [showKiosDetailModal, setShowKiosDetailModal] = useState<string | null>(null);
  const printRef = useRef<HTMLDivElement>(null);

  // Filtered farmers list
  const filteredList = useMemo(() => {
    let list = farmers;
    if (filterAnomalyOnly) {
      list = list.filter(
        (f) => f.isMultiPoktan || f.isMultiKios || f.isDuplicateEntry || f.isExceedingMaxLand
      );
    }
    if (!deferredSearchQuery.trim()) return list;

    const q = deferredSearchQuery.toLowerCase().trim();
    return list.filter(
      (f) =>
        f.ktp.toLowerCase().includes(q) ||
        f.namaPetani.toLowerCase().includes(q) ||
        (f.namaIbuKandung && f.namaIbuKandung.toLowerCase().includes(q)) ||
        f.poktanList.some((p) => p.toLowerCase().includes(q)) ||
        f.kiosList.some((k) => k.nama.toLowerCase().includes(q) || k.kode.toLowerCase().includes(q)) ||
        f.desaList.some((d) => d.toLowerCase().includes(q))
    );
  }, [farmers, deferredSearchQuery, filterAnomalyOnly]);

  const totalPages = Math.max(1, Math.ceil(filteredList.length / pageSize));
  useEffect(() => { if (currentPage > totalPages) setCurrentPage(totalPages); }, [currentPage, totalPages]);
  const visibleFarmers = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredList.slice(start, start + pageSize);
  }, [filteredList, currentPage, pageSize]);

  // Current active farmer (fallback to first if none selected)
  const activeFarmer = useMemo(() => {
    if (selectedFarmer) return selectedFarmer;
    if (filteredList.length > 0) return filteredList[0];
    return null;
  }, [selectedFarmer, filteredList]);

  const handlePrint = () => {
    window.print();
  };

  const activeFilterText = useMemo(() => {
    return `NIK / Nama Petani: "${deferredSearchQuery || activeFarmer?.namaPetani || 'Semua'}" | Filter Anomali: ${filterAnomalyOnly ? 'Ya' : 'Tidak'} | Total Data: ${filteredList.length} Petani`;
  }, [deferredSearchQuery, activeFarmer, filterAnomalyOnly, filteredList.length]);

  const handleExportExcel = () => {
    exportRekap1TahunToExcel(filteredList, 'Rekapitulasi_By_Name_By_NIK.xlsx', activeFilterText);
  };

  const handleExportPDF = () => {
    if (!activeFarmer) return;
    const summaryHtml = `
      <div class="summary-cards">
        <div class="card">
          <div class="label">Nama Petani</div>
          <div class="value">${activeFarmer.namaPetani}</div>
        </div>
        <div class="card">
          <div class="label">NIK</div>
          <div class="value">${activeFarmer.ktp}</div>
        </div>
        <div class="card">
          <div class="label">Total Kuota Pupuk</div>
          <div class="value">${formatKg(activeFarmer.grandTotalPupuk1Tahun)} Kg</div>
        </div>
        <div class="card">
          <div class="label">Maks Luas Lahan</div>
          <div class="value">${formatHa(activeFarmer.maxLuasLahanMT)} Ha</div>
        </div>
      </div>
    `;

    const tableHtml = `
      <table>
        <thead>
          <tr>
            <th>Musim Tanam</th>
            <th>Komoditas</th>
            <th>Luas (Ha)</th>
            <th>Urea (Kg)</th>
            <th>NPK (Kg)</th>
            <th>NPK Formula (Kg)</th>
            <th>Organik (Kg)</th>
            <th>ZA (Kg)</th>
            <th>Total MT (Kg)</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>MT1 (Rendeng)</td>
            <td>${activeFarmer.records[0]?.komoditasMT1 || '-'}</td>
            <td>${formatHa(activeFarmer.totalLuasLahanMT1)}</td>
            <td>${formatKg(activeFarmer.ureaMT1)}</td>
            <td>${formatKg(activeFarmer.npkMT1)}</td>
            <td>${formatKg(activeFarmer.npkFormulaMT1)}</td>
            <td>${formatKg(activeFarmer.organikMT1)}</td>
            <td>${formatKg(activeFarmer.zaMT1)}</td>
            <td><strong>${formatKg(activeFarmer.totalMT1)}</strong></td>
          </tr>
          <tr>
            <td>MT2 (Gadu I)</td>
            <td>${activeFarmer.records[0]?.komoditasMT2 || '-'}</td>
            <td>${formatHa(activeFarmer.totalLuasLahanMT2)}</td>
            <td>${formatKg(activeFarmer.ureaMT2)}</td>
            <td>${formatKg(activeFarmer.npkMT2)}</td>
            <td>${formatKg(activeFarmer.npkFormulaMT2)}</td>
            <td>${formatKg(activeFarmer.organikMT2)}</td>
            <td>${formatKg(activeFarmer.zaMT2)}</td>
            <td><strong>${formatKg(activeFarmer.totalMT2)}</strong></td>
          </tr>
          <tr>
            <td>MT3 (Gadu II / Palawija)</td>
            <td>${activeFarmer.records[0]?.komoditasMT3 || '-'}</td>
            <td>${formatHa(activeFarmer.totalLuasLahanMT3)}</td>
            <td>${formatKg(activeFarmer.ureaMT3)}</td>
            <td>${formatKg(activeFarmer.npkMT3)}</td>
            <td>${formatKg(activeFarmer.npkFormulaMT3)}</td>
            <td>${formatKg(activeFarmer.organikMT3)}</td>
            <td>${formatKg(activeFarmer.zaMT3)}</td>
            <td><strong>${formatKg(activeFarmer.totalMT3)}</strong></td>
          </tr>
        </tbody>
        <tfoot>
          <tr style="background: #065f46; color: white; font-weight: bold;">
            <td colspan="2">JUMLAH TOTAL (SUM) 1 TAHUN</td>
            <td>${formatHa(activeFarmer.maxLuasLahanMT)}</td>
            <td>${formatKg(activeFarmer.totalUrea1Tahun)}</td>
            <td>${formatKg(activeFarmer.totalNpk1Tahun)}</td>
            <td>${formatKg(activeFarmer.totalNpkFormula1Tahun)}</td>
            <td>${formatKg(activeFarmer.totalOrganik1Tahun)}</td>
            <td>${formatKg(activeFarmer.totalZa1Tahun)}</td>
            <td>${formatKg(activeFarmer.grandTotalPupuk1Tahun)}</td>
          </tr>
        </tfoot>
      </table>
    `;

    exportHtmlReportToPDF(
      `Kartu Alokasi Petani: ${activeFarmer.namaPetani} (${activeFarmer.ktp})`,
      activeFilterText,
      tableHtml,
      summaryHtml,
      activeFilterText
    );
  };

  return (
    <div className="sipupuk-module space-y-4">
      {/* Top Search & Filter Bar (Compact with Accent Border) */}
      <div className="bg-white rounded-xl p-3 border-t-3 border-t-emerald-500 border-x border-b border-slate-200/90 shadow-2xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">
          <div>
            <h2 className="text-xs sm:text-sm font-black text-slate-900 flex items-center gap-2">
              <User className="w-4 h-4 text-emerald-600" />
              Identifikasi Petani: By Name By NIK
            </h2>
          </div>

          <div className="flex items-center gap-1.5 self-start sm:self-auto shrink-0">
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
            <button
              onClick={() => { setFilterAnomalyOnly(!filterAnomalyOnly); setCurrentPage(1); }}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition border cursor-pointer ${
                filterAnomalyOnly
                  ? 'bg-rose-100 border-rose-300 text-rose-800'
                  : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {filterAnomalyOnly ? 'Semua Petani' : 'Hanya NIK Anomali'}
            </button>
          </div>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
            placeholder="Cari berdasarkan NIK 16 digit, Nama Petani, Nama Ibu Kandung, Desa, atau Kios..."
            className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:bg-white transition"
          />
          {searchQuery && (
            <button
              onClick={() => { setSearchQuery(''); setCurrentPage(1); }}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Main Two-Column Layout (Compact) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left List: Farmers selector (4 cols) */}
        <div className="lg:col-span-4 space-y-2 max-h-[72vh] overflow-y-auto pr-1">
          {filteredList.length === 0 ? (
            <div className="bg-white rounded-xl p-6 text-center border border-slate-200 text-xs text-slate-500">
              Tidak ada petani yang cocok dengan pencarian Anda.
            </div>
          ) : (
            visibleFarmers.map((farmer) => {
              const farmerKey = getFarmerAllocationKey(farmer);
              const isSelected = !!activeFarmer && getFarmerAllocationKey(activeFarmer) === farmerKey;
              const hasAnomaly =
                farmer.isMultiPoktan ||
                farmer.isMultiKios ||
                farmer.isDuplicateEntry ||
                farmer.isExceedingMaxLand;

              return (
                <div
                  key={farmerKey}
                  onClick={() => onSelectFarmer(farmer)}
                  className={`p-3 rounded-xl border cursor-pointer transition flex items-start justify-between gap-2.5 ${
                    isSelected
                      ? 'bg-emerald-50 border-emerald-500 shadow-xs ring-1 ring-emerald-500'
                      : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/70'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-extrabold text-xs text-slate-900 truncate">
                        {farmer.namaPetani}
                      </span>
                      {hasAnomaly && (
                        <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" title="Ada catatan anomali"></span>
                      )}
                    </div>
                    <div className="font-mono text-[10px] text-slate-500 mt-0.5">{farmer.ktp}</div>
                    <div className="text-[10px] text-slate-600 mt-0.5 truncate">
                      {farmer.poktanList[0] || 'Tanpa Poktan'} &bull; {farmer.desaList[0] || 'Desa'}
                    </div>

                    <div className="mt-1.5 flex flex-wrap gap-1">
                      <span className="text-[9px] px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-800 font-semibold">
                        {farmer.poktanList.length} Poktan
                      </span>
                      <span className="text-[9px] px-1.5 py-0.2 rounded bg-teal-100 text-teal-800 font-semibold">
                        {farmer.kiosList.length} Kios
                      </span>
                      <span className="text-[9px] px-1.5 py-0.2 rounded bg-slate-100 text-slate-700 font-semibold">
                        {formatKg(farmer.grandTotalPupuk1Tahun)} Kg
                      </span>
                    </div>
                  </div>

                  <ChevronRight
                    className={`w-4 h-4 shrink-0 mt-1 ${
                      isSelected ? 'text-emerald-600' : 'text-slate-300'
                    }`}
                  />
                </div>
              );
            })
          )}
          {filteredList.length > 0 && (
            <div className="sticky bottom-0 flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white/95 p-2 shadow-sm backdrop-blur-sm">
              <span className="text-[10px] font-semibold text-slate-500">
                {((currentPage - 1) * pageSize + 1).toLocaleString('id-ID')}–{Math.min(currentPage * pageSize, filteredList.length).toLocaleString('id-ID')} dari {filteredList.length.toLocaleString('id-ID')} petani
              </span>
              <div className="flex items-center gap-1">
                <button type="button" disabled={currentPage <= 1} onClick={() => setCurrentPage((page) => Math.max(1, page - 1))} className="rounded-md bg-slate-100 px-2 py-1 text-[10px] font-bold text-slate-700 disabled:opacity-40">Sebelumnya</button>
                <span className="px-1 text-[10px] font-bold text-slate-600">{currentPage}/{totalPages}</span>
                <button type="button" disabled={currentPage >= totalPages} onClick={() => setCurrentPage((page) => Math.min(totalPages, page + 1))} className="rounded-md bg-slate-100 px-2 py-1 text-[10px] font-bold text-slate-700 disabled:opacity-40">Berikutnya</button>
              </div>
            </div>
          )}
        </div>

        {/* Right Detail: Full Farmer Dossier Card (8 cols) */}
        <div className="lg:col-span-8">
          {activeFarmer ? (
            <div
              ref={printRef}
              className="bg-white rounded-xl border border-slate-200/90 shadow-xs overflow-hidden"
            >
              {/* Dossier Header Banner (Compact) */}
              <div className="bg-gradient-to-r from-emerald-800 via-teal-800 to-emerald-900 text-white p-4 sm:p-5">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div>
                    <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-700/80 border border-emerald-500/40 text-emerald-100 mb-1.5">
                      <FileCheck className="w-3 h-3 text-emerald-300" />
                      KARTU ALOKASI PUPUK BERSUBSIDI (e-RDKK)
                    </div>
                    <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white">
                      {activeFarmer.namaPetani}
                    </h1>
                    <div className="flex items-center gap-2.5 mt-1 text-[11px] text-emerald-100 font-mono">
                      <span>NIK: {activeFarmer.ktp}</span>
                      <span>&bull;</span>
                      <span>Subsektor: {activeFarmer.subsektor}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 self-start sm:self-auto shrink-0 print:hidden">
                    <button
                      onClick={handlePrint}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold backdrop-blur-xs transition border border-white/20 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Cetak</span>
                    </button>
                  </div>
                </div>

                {/* Identity Summary Badges (Compact) */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3 pt-3 border-t border-emerald-700/60 text-xs">
                  <div>
                    <div className="text-emerald-300/80 text-[10px]">Nama Ibu Kandung</div>
                    <div className="font-semibold text-white mt-0.5 truncate text-[11px]">
                      {activeFarmer.namaIbuKandung || '-'}
                    </div>
                  </div>
                  <div>
                    <div className="text-emerald-300/80 text-[10px]">Tempat / Tgl Lahir</div>
                    <div className="font-semibold text-white mt-0.5 truncate text-[11px]">
                      {activeFarmer.tempatLahir ? `${activeFarmer.tempatLahir}, ${activeFarmer.tanggalLahir}` : '-'}
                    </div>
                  </div>
                  <div>
                    <div className="text-emerald-300/80 text-[10px]">Desa</div>
                    <div className="font-semibold text-white mt-0.5 truncate text-[11px]">
                      {activeFarmer.desaList[0] || '-'}
                    </div>
                  </div>
                  <div>
                    <div className="text-emerald-300/80 text-[10px]">Total Kuota 1 Tahun</div>
                    <div className="font-extrabold text-amber-300 mt-0.5 text-xs">
                      {formatKg(activeFarmer.grandTotalPupuk1Tahun)} Kg
                    </div>
                  </div>
                </div>
              </div>

              {/* Status Compliance Bar */}
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-700">Validasi:</span>
                  {activeFarmer.anomalyReasons.length > 0 ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-800">
                      <AlertCircle className="w-3.5 h-3.5" />
                      Perlu Tinjauan ({activeFarmer.anomalyReasons.length})
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Data Bersih & Tepat Sasaran
                    </span>
                  )}
                </div>

                <div className="text-[11px] text-slate-500">
                  {activeFarmer.records.length} Baris Entri Database
                </div>
              </div>

              {/* Warning box if anomalies exist */}
              {activeFarmer.anomalyReasons.length > 0 && (
                <div className="m-4 mb-0 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs">
                  <div className="font-bold text-rose-900 mb-0.5 flex items-center gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5 text-rose-600" />
                    Peringatan Deteksi Dini:
                  </div>
                  <ul className="text-rose-800 space-y-0.5 pl-4 list-disc">
                    {activeFarmer.anomalyReasons.map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Association Cards: Poktan & Kios Pengecer Identification */}
              <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                {/* Poktan Card */}
                <div className="p-3 rounded-xl border border-slate-200 bg-slate-50/50">
                  <div className="flex items-center justify-between mb-1.5">
                    <div className="flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-emerald-700" />
                      <h4 className="font-bold text-slate-800 uppercase text-[11px]">
                        Kelompok Tani (Poktan)
                      </h4>
                    </div>
                    <span className="text-[10px] font-bold px-1.5 py-0.2 rounded-full bg-emerald-100 text-emerald-800">
                      {activeFarmer.poktanList.length} Poktan
                    </span>
                  </div>

                  <div className="space-y-1 mt-1.5">
                    {activeFarmer.poktanList.map((pok, idx) => (
                      <div
                        key={idx}
                        className="p-2 rounded-lg bg-white border border-slate-200 font-medium text-slate-800 flex items-center justify-between"
                      >
                        <span className="truncate">{pok}</span>
                        <span className="text-[9px] text-slate-400 font-mono">#{idx + 1}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Kios Pengecer Card */}
                <div className="p-3 rounded-xl border border-slate-200 bg-slate-50/50">
                  <div className="flex items-center justify-between mb-1.5">
                    <div className="flex items-center gap-1.5">
                      <Store className="w-3.5 h-3.5 text-purple-700" />
                      <h4 className="font-bold text-slate-800 uppercase text-[11px]">
                        Kios Pengecer (PPTS)
                      </h4>
                    </div>
                    <span className="text-[10px] font-bold px-1.5 py-0.2 rounded-full bg-purple-100 text-purple-800">
                      {activeFarmer.kiosList.length} Kios
                    </span>
                  </div>

                  <div className="space-y-1 mt-1.5">
                    {activeFarmer.kiosList.map((kios, idx) => {
                      const displayName = resolveKiosName(kios.kode, kios.nama);
                      return (
                        <div
                          key={idx}
                          className="p-2 rounded-lg bg-white border border-slate-200 font-medium text-slate-800 flex items-center justify-between"
                        >
                          <span className="truncate font-bold text-slate-900">{displayName}</span>
                          <span className="text-[9px] px-1 py-0.2 rounded bg-purple-50 text-purple-700 font-mono font-bold">
                            {kios.kode}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Comprehensive Breakdown Table with Sticky Header */}
              <div className="p-4 pt-0">
                <div className="flex items-center justify-between mb-2">
                  <div>
                    <h3 className="text-xs font-bold text-slate-900">
                      Rincian Alokasi per Musim Tanam (MT) & Total 1 Tahun
                    </h3>
                  </div>
                  <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                    Maks Lahan: {formatHa(activeFarmer.maxLuasLahanMT)} Ha
                  </span>
                </div>

                <div className="max-h-[50vh] overflow-y-auto border border-slate-200 rounded-xl shadow-xs">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead className="bg-slate-100 text-slate-700 font-extrabold uppercase text-[10px] border-b border-slate-200 sticky top-0 z-20 shadow-xs">
                      <tr>
                        <th className="p-2.5 bg-slate-100">Musim Tanam</th>
                        <th className="p-2.5 bg-slate-100">Komoditas</th>
                        <th className="p-2.5 bg-slate-100 text-right">Luas (Ha)</th>
                        <th className="p-2.5 bg-slate-100 text-right text-blue-800">Urea (Kg)</th>
                        <th className="p-2.5 bg-slate-100 text-right text-emerald-800">NPK (Kg)</th>
                        <th className="p-2.5 bg-slate-100 text-right text-teal-800">Formula (Kg)</th>
                        <th className="p-2.5 bg-slate-100 text-right text-amber-800">Organik (Kg)</th>
                        <th className="p-2.5 bg-slate-100 text-right text-indigo-800">ZA (Kg)</th>
                        <th className="p-2.5 bg-slate-100 text-right bg-emerald-100 text-emerald-950 font-black">Total MT</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      <tr className="hover:bg-slate-50">
                        <td className="p-2.5 font-bold text-slate-900 flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                          MT1 (Rendeng)
                        </td>
                        <td className="p-2.5 font-semibold text-slate-700">{activeFarmer.records[0]?.komoditasMT1 || '-'}</td>
                        <td className="p-2.5 text-right font-medium">{formatHa(activeFarmer.totalLuasLahanMT1)}</td>
                        <td className="p-2.5 text-right font-medium text-blue-700">{formatKg(activeFarmer.ureaMT1)}</td>
                        <td className="p-2.5 text-right font-medium text-emerald-700">{formatKg(activeFarmer.npkMT1)}</td>
                        <td className="p-2.5 text-right font-medium text-teal-700">{formatKg(activeFarmer.npkFormulaMT1)}</td>
                        <td className="p-2.5 text-right font-medium text-amber-700">{formatKg(activeFarmer.organikMT1)}</td>
                        <td className="p-2.5 text-right font-medium text-indigo-700">{formatKg(activeFarmer.zaMT1)}</td>
                        <td className="p-2.5 text-right font-extrabold text-emerald-900 bg-emerald-50/60">{formatKg(activeFarmer.totalMT1)}</td>
                      </tr>
                      <tr className="hover:bg-slate-50">
                        <td className="p-2.5 font-bold text-slate-900 flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-teal-500"></span>
                          MT2 (Gadu I)
                        </td>
                        <td className="p-2.5 font-semibold text-slate-700">{activeFarmer.records[0]?.komoditasMT2 || '-'}</td>
                        <td className="p-2.5 text-right font-medium">{formatHa(activeFarmer.totalLuasLahanMT2)}</td>
                        <td className="p-2.5 text-right font-medium text-blue-700">{formatKg(activeFarmer.ureaMT2)}</td>
                        <td className="p-2.5 text-right font-medium text-emerald-700">{formatKg(activeFarmer.npkMT2)}</td>
                        <td className="p-2.5 text-right font-medium text-teal-700">{formatKg(activeFarmer.npkFormulaMT2)}</td>
                        <td className="p-2.5 text-right font-medium text-amber-700">{formatKg(activeFarmer.organikMT2)}</td>
                        <td className="p-2.5 text-right font-medium text-indigo-700">{formatKg(activeFarmer.zaMT2)}</td>
                        <td className="p-2.5 text-right font-extrabold text-emerald-900 bg-emerald-50/60">{formatKg(activeFarmer.totalMT2)}</td>
                      </tr>
                      <tr className="hover:bg-slate-50">
                        <td className="p-2.5 font-bold text-slate-900 flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-amber-500"></span>
                          MT3 (Palawija)
                        </td>
                        <td className="p-2.5 font-semibold text-slate-700">{activeFarmer.records[0]?.komoditasMT3 || '-'}</td>
                        <td className="p-2.5 text-right font-medium">{formatHa(activeFarmer.totalLuasLahanMT3)}</td>
                        <td className="p-2.5 text-right font-medium text-blue-700">{formatKg(activeFarmer.ureaMT3)}</td>
                        <td className="p-2.5 text-right font-medium text-emerald-700">{formatKg(activeFarmer.npkMT3)}</td>
                        <td className="p-2.5 text-right font-medium text-teal-700">{formatKg(activeFarmer.npkFormulaMT3)}</td>
                        <td className="p-2.5 text-right font-medium text-amber-700">{formatKg(activeFarmer.organikMT3)}</td>
                        <td className="p-2.5 text-right font-medium text-indigo-700">{formatKg(activeFarmer.zaMT3)}</td>
                        <td className="p-2.5 text-right font-extrabold text-emerald-900 bg-emerald-50/60">{formatKg(activeFarmer.totalMT3)}</td>
                      </tr>
                    </tbody>
                    <tfoot className="bg-emerald-100/90 font-black text-slate-900 border-t-2 border-emerald-300 sticky bottom-0 z-20">
                      <tr>
                        <td className="p-2.5 text-emerald-950 uppercase tracking-wide bg-emerald-100">TOTAL 1 TAHUN</td>
                        <td className="p-2.5 text-emerald-950 font-bold bg-emerald-100">{activeFarmer.komoditasList.join(', ') || '-'}</td>
                        <td className="p-2.5 text-right text-emerald-950 bg-emerald-100">{formatHa(activeFarmer.maxLuasLahanMT)} Ha</td>
                        <td className="p-2.5 text-right text-blue-900 bg-emerald-100">{formatKg(activeFarmer.totalUrea1Tahun)}</td>
                        <td className="p-2.5 text-right text-emerald-900 bg-emerald-100">{formatKg(activeFarmer.totalNpk1Tahun)}</td>
                        <td className="p-2.5 text-right text-teal-900 bg-emerald-100">{formatKg(activeFarmer.totalNpkFormula1Tahun)}</td>
                        <td className="p-2.5 text-right text-amber-900 bg-emerald-100">{formatKg(activeFarmer.totalOrganik1Tahun)}</td>
                        <td className="p-2.5 text-right text-indigo-900 bg-emerald-100">{formatKg(activeFarmer.totalZa1Tahun)}</td>
                        <td className="p-2.5 text-right text-emerald-950 bg-emerald-200 text-xs font-black">{formatKg(activeFarmer.grandTotalPupuk1Tahun)} Kg</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              {/* Riwayat Transaksi Penebusan Per Kios Pengecer (PPTS) */}
              {(() => {
                const monRows = computeKecamatanMonitoringData(
                  [activeFarmer],
                  activeFarmer.records,
                  kartuTaniRecords,
                  ipubersRecords,
                  activeFarmer.kabupatenList[0] || '',
                  activeFarmer.kecamatanList[0] || ''
                );
                const monRow = monRows[0];
                if (!monRow) return null;

                return (
                  <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
                    <div className="p-4 border-b border-slate-100 bg-purple-50/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <h4 className="font-bold text-slate-900 text-xs flex items-center gap-2">
                          <Store className="w-4 h-4 text-purple-600" />
                          <span>
                            Monitoring Realisasi &amp; Riwayat Transaksi Per Kios Pengecer (PPTS)
                          </span>
                        </h4>
                        
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowKiosDetailModal(monRow.rowKey || monRow.kiosKey)}
                        className="px-3 py-1.5 rounded-lg bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition shrink-0"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Buka Kartu Kendali Per Kios</span>
                      </button>
                    </div>

                    <div className="p-4 space-y-3">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {monRow.kiosBreakdowns.map((kb, idx) => (
                          <div
                            key={kb.rowKey || `${kb.kiosKey}-${idx}`}
                            className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <div className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                                  <Store className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                                  <span>
                                    Kios #{idx + 1}: {kb.namaKios}
                                  </span>
                                </div>
                                <div className="text-[10px] font-mono text-purple-700">
                                  Kode Kios: {kb.kodeKios} &bull; Poktan:{' '}
                                  {kb.poktanList.join(', ') || '-'}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => setShowKiosDetailModal(kb.rowKey || kb.kiosKey)}
                                className="px-2.5 py-1 rounded-lg bg-white hover:bg-purple-50 border border-purple-300 text-purple-800 text-[10px] font-bold cursor-pointer transition shrink-0"
                              >
                                Cek Riwayat ({kb.ktTransactions.length + kb.ipTransactions.length}x)
                              </button>
                            </div>

                            <div className="grid grid-cols-3 gap-2 pt-1 border-t border-slate-200/80 text-[11px]">
                              <div>
                                <span className="text-slate-500 block text-[10px]">
                                  Alokasi 1 Thn
                                </span>
                                <span className="font-bold text-emerald-800 font-mono">
                                  {formatKg(kb.alokasiTahunan.total)} Kg
                                </span>
                              </div>
                              <div>
                                <span className="text-slate-500 block text-[10px]">
                                  Tebus KT / i-Pubers
                                </span>
                                <span className="font-bold text-blue-700 font-mono">
                                  {formatKg(kb.ktTahunan.total)}
                                </span>{' '}
                                /{' '}
                                <span className="font-bold text-teal-700 font-mono">
                                  {formatKg(kb.ipTahunan.total)} Kg
                                </span>
                              </div>
                              <div>
                                <span className="text-slate-500 block text-[10px]">Sisa Kuota</span>
                                <span
                                  className={`font-bold font-mono ${
                                    kb.sisaTahunan.total < 0 ? 'text-rose-600' : 'text-slate-900'
                                  }`}
                                >
                                  {formatKg(kb.sisaTahunan.total)} Kg
                                </span>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {showKiosDetailModal !== null && (
                      <ModalDetailMonitoringKios
                        farmer={monRow}
                        initialKiosKey={showKiosDetailModal}
                        records={activeFarmer.records}
                        onClose={() => setShowKiosDetailModal(null)}
                      />
                    )}
                  </div>
                );
              })()}
            </div>
          ) : (
            <div className="bg-white rounded-xl p-10 text-center border border-slate-200 text-xs text-slate-500">
              Pilih petani dari daftar di sebelah kiri untuk melihat profil lengkap.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
