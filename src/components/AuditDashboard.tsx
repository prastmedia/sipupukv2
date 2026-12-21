import React, { useState, useMemo } from 'react';
import {
  ShieldAlert,
  AlertTriangle,
  Search,
  Download,
  ChevronRight,
  Eye,
  Store,
  Users,
  Copy,
  Info,
  CheckCircle,
  X,
  FileText,
} from 'lucide-react';
import { FarmerAggregated, PetaniRecord } from '../types/fertilizer';
import { formatKg, formatHa, getFarmerAllocationKey } from '../utils/analytics';
import { resolveKiosName } from '../utils/kiosUtils';
import { exportAuditReportToExcel } from '../utils/excelHandler';
import { exportHtmlReportToPDF } from '../utils/pdfHandler';

interface AuditDashboardProps {
  farmers: FarmerAggregated[];
  records: PetaniRecord[];
  onSelectFarmer: (farmer: FarmerAggregated) => void;
  onUpdateRecordStatus?: (recordId: string, status: 'valid' | 'perlu_tinjauan' | 'ditolak') => void;
}

type FilterCategory = 'all_anomalies' | 'multi_poktan' | 'multi_kios' | 'duplicate_record' | 'exceeding_land';

export const AuditDashboard: React.FC<AuditDashboardProps> = ({
  farmers,
  records,
  onSelectFarmer,
  onUpdateRecordStatus,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<FilterCategory>('all_anomalies');
  const [searchTerm, setSearchTerm] = useState('');
  const [inspectingFarmer, setInspectingFarmer] = useState<FarmerAggregated | null>(null);

  // Categorized counts
  const multiPoktanList = useMemo(() => farmers.filter((f) => f.isMultiPoktan), [farmers]);
  const multiKiosList = useMemo(() => farmers.filter((f) => f.isMultiKios), [farmers]);
  const duplicateList = useMemo(() => farmers.filter((f) => f.isDuplicateEntry), [farmers]);
  const exceedingLandList = useMemo(() => farmers.filter((f) => f.isExceedingMaxLand), [farmers]);
  const allAnomaliesList = useMemo(
    () =>
      farmers.filter(
        (f) => f.isMultiPoktan || f.isMultiKios || f.isDuplicateEntry || f.isExceedingMaxLand
      ),
    [farmers]
  );

  // Filtered farmers based on category & search
  const displayedFarmers = useMemo(() => {
    let baseList = allAnomaliesList;
    if (selectedCategory === 'multi_poktan') baseList = multiPoktanList;
    if (selectedCategory === 'multi_kios') baseList = multiKiosList;
    if (selectedCategory === 'duplicate_record') baseList = duplicateList;
    if (selectedCategory === 'exceeding_land') baseList = exceedingLandList;

    if (!searchTerm.trim()) return baseList;

    const term = searchTerm.toLowerCase().trim();
    return baseList.filter(
      (f) =>
        f.ktp.toLowerCase().includes(term) ||
        f.namaPetani.toLowerCase().includes(term) ||
        f.poktanList.some((p) => p.toLowerCase().includes(term)) ||
        f.kiosList.some((k) => k.nama.toLowerCase().includes(term) || k.kode.toLowerCase().includes(term)) ||
        f.desaList.some((d) => d.toLowerCase().includes(term))
    );
  }, [
    selectedCategory,
    searchTerm,
    allAnomaliesList,
    multiPoktanList,
    multiKiosList,
    duplicateList,
    exceedingLandList,
  ]);

  const activeFilterText = useMemo(() => {
    let catLabel = 'Semua Anomali NIK';
    if (selectedCategory === 'multi_poktan') catLabel = 'Multi-Poktan (Ganda Poktan)';
    if (selectedCategory === 'multi_kios') catLabel = 'Multi-Kios (Ganda Kios)';
    if (selectedCategory === 'duplicate_record') catLabel = 'Duplikasi Record NIK';
    if (selectedCategory === 'exceeding_land') catLabel = 'Luas Lahan > 2 Hektar';

    return `Kategori: ${catLabel} | Total Terfilter: ${displayedFarmers.length} NIK${searchTerm ? ` | Pencarian: "${searchTerm}"` : ''}`;
  }, [selectedCategory, displayedFarmers.length, searchTerm]);

  const handleExportAuditExcel = () => {
    exportAuditReportToExcel(
      displayedFarmers,
      'Laporan_Audit_Integritas_NIK_Pupuk_Subsidi.xlsx',
      activeFilterText
    );
  };

  const handleExportAuditPDF = () => {
    const summaryHtml = `
      <div class="summary-cards">
        <div class="card">
          <div class="label">Total NIK Anomali</div>
          <div class="value">${allAnomaliesList.length}</div>
        </div>
        <div class="card">
          <div class="label">Multi Poktan</div>
          <div class="value">${multiPoktanList.length}</div>
        </div>
        <div class="card">
          <div class="label">Multi Kios</div>
          <div class="value">${multiKiosList.length}</div>
        </div>
        <div class="card">
          <div class="label">Duplikat & Lahan &gt; 2 Ha</div>
          <div class="value">${duplicateList.length + exceedingLandList.length}</div>
        </div>
      </div>
    `;

    const totalPupukSum = displayedFarmers.reduce((acc, f) => acc + (f.grandTotalPupuk1Tahun || 0), 0);

    const tableRowsHtml = displayedFarmers
      .map(
        (f, idx) => `
        <tr>
          <td>${idx + 1}</td>
          <td><strong>${f.ktp}</strong></td>
          <td>${f.namaPetani}</td>
          <td>${f.poktanList.join('; ')}</td>
          <td>${f.kiosList.map((k) => `${k.nama} (${k.kode})`).join('; ')}</td>
          <td>${formatKg(f.grandTotalPupuk1Tahun)} Kg</td>
          <td>${f.anomalyReasons.join(' | ')}</td>
        </tr>
      `
      )
      .join('');

    const tableHtml = `
      <table>
        <thead>
          <tr>
            <th>No</th>
            <th>NIK</th>
            <th>Nama Petani</th>
            <th>Kelompok Tani (Poktan)</th>
            <th>Kios Pengecer (PPTS)</th>
            <th>Total Pupuk (Kg)</th>
            <th>Alasan Anomali</th>
          </tr>
        </thead>
        <tbody>
          ${tableRowsHtml}
        </tbody>
        <tfoot>
          <tr>
            <td colspan="5" style="text-align: right; font-weight: bold;">JUMLAH TOTAL (SUM):</td>
            <td style="font-weight: bold; background: #d1fae5;">${formatKg(totalPupukSum)} Kg</td>
            <td></td>
          </tr>
        </tfoot>
      </table>
    `;

    exportHtmlReportToPDF(
      'Laporan Audit Integritas NIK & Deteksi Anomali',
      activeFilterText,
      tableHtml,
      summaryHtml,
      activeFilterText
    );
  };

  return (
    <div className="space-y-4">
      {/* Header Banner (Compact with Top Border Accent) */}
      <div className="bg-slate-900 text-white rounded-xl p-3.5 shadow-sm border-t-4 border-t-rose-500 border-x border-b border-slate-800">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
          <div className="flex items-start gap-2.5">
            <div className="p-2 bg-rose-500/20 border border-rose-500/30 rounded-lg text-rose-400 shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-xs sm:text-sm font-black tracking-tight text-white">
                  Pusat Pengawasan & Audit Integritas NIK
                </h2>
                <span className="px-2 py-0.2 rounded-full text-[10px] font-bold bg-rose-600 text-white">
                  Anti-Fraud e-RDKK
                </span>
              </div>
              <p className="text-[11px] text-slate-300 mt-0.5 max-w-2xl leading-relaxed">
                Modul deteksi dini otomatis untuk menyaring NIK petani terdaftar ganda di &gt;1 Poktan, &gt;1 Kios Pengecer, duplikasi data, dan alokasi luas lahan &gt;2 Ha.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-start md:self-auto shrink-0">
            <button
              onClick={handleExportAuditExcel}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] shadow-2xs transition cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Excel</span>
            </button>
            <button
              onClick={handleExportAuditPDF}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-[11px] border border-slate-700 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Export PDF</span>
            </button>
          </div>
        </div>

        {/* Quick Audit Metrics inside Banner */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3 pt-2.5 border-t border-slate-800 text-xs">
          <div className="bg-slate-800/80 border border-slate-700/60 p-2 rounded-lg">
            <div className="text-[10px] text-slate-400 font-medium">Total NIK Terindikasi</div>
            <div className="text-base font-black text-rose-400 mt-0.5">{allAnomaliesList.length}</div>
          </div>
          <div className="bg-slate-800/80 border border-slate-700/60 p-2 rounded-lg">
            <div className="text-[10px] text-slate-400 font-medium">Multi Poktan (&gt;1)</div>
            <div className="text-base font-black text-amber-300 mt-0.5">{multiPoktanList.length}</div>
          </div>
          <div className="bg-slate-800/80 border border-slate-700/60 p-2 rounded-lg">
            <div className="text-[10px] text-slate-400 font-medium">Multi Kios (&gt;1 PPTS)</div>
            <div className="text-base font-black text-purple-300 mt-0.5">{multiKiosList.length}</div>
          </div>
          <div className="bg-slate-800/80 border border-slate-700/60 p-2 rounded-lg">
            <div className="text-[10px] text-slate-400 font-medium">Duplikat & Lahan &gt;2 Ha</div>
            <div className="text-base font-black text-rose-300 mt-0.5">
              {duplicateList.length + exceedingLandList.length}
            </div>
          </div>
        </div>
      </div>

      {/* Filter Tabs & Search Bar (Compact) */}
      <div className="bg-white rounded-xl p-3.5 border border-slate-200/80 shadow-xs space-y-3">
        {/* Category Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => setSelectedCategory('all_anomalies')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
              selectedCategory === 'all_anomalies'
                ? 'bg-rose-700 text-white shadow-xs'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
            }`}
          >
            <span>Semua Anomali</span>
            <span
              className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                selectedCategory === 'all_anomalies' ? 'bg-rose-900 text-white' : 'bg-slate-200 text-slate-800'
              }`}
            >
              {allAnomaliesList.length}
            </span>
          </button>

          <button
            onClick={() => setSelectedCategory('multi_poktan')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
              selectedCategory === 'multi_poktan'
                ? 'bg-amber-600 text-white shadow-xs'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>&gt; 1 Poktan</span>
            <span
              className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                selectedCategory === 'multi_poktan' ? 'bg-amber-800 text-white' : 'bg-slate-200 text-slate-800'
              }`}
            >
              {multiPoktanList.length}
            </span>
          </button>

          <button
            onClick={() => setSelectedCategory('multi_kios')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
              selectedCategory === 'multi_kios'
                ? 'bg-purple-600 text-white shadow-xs'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
            }`}
          >
            <Store className="w-3.5 h-3.5" />
            <span>&gt; 1 Kios PPTS</span>
            <span
              className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                selectedCategory === 'multi_kios' ? 'bg-purple-800 text-white' : 'bg-slate-200 text-slate-800'
              }`}
            >
              {multiKiosList.length}
            </span>
          </button>

          <button
            onClick={() => setSelectedCategory('duplicate_record')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
              selectedCategory === 'duplicate_record'
                ? 'bg-rose-600 text-white shadow-xs'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
            }`}
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Duplikat Baris</span>
            <span
              className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                selectedCategory === 'duplicate_record' ? 'bg-rose-800 text-white' : 'bg-slate-200 text-slate-800'
              }`}
            >
              {duplicateList.length}
            </span>
          </button>

          <button
            onClick={() => setSelectedCategory('exceeding_land')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
              selectedCategory === 'exceeding_land'
                ? 'bg-orange-600 text-white shadow-xs'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>Lahan &gt; 2 Ha</span>
            <span
              className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                selectedCategory === 'exceeding_land' ? 'bg-orange-800 text-white' : 'bg-slate-200 text-slate-800'
              }`}
            >
              {exceedingLandList.length}
            </span>
          </button>
        </div>

        {/* Search input */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Cari berdasarkan NIK 16 digit, Nama Petani, Nama Poktan, atau Kios Pengecer..."
            className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-rose-500 focus:bg-white transition"
          />
          {searchTerm && (
            <button
              onClick={() => setSearchTerm('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Main Audit List */}
      {displayedFarmers.length === 0 ? (
        <div className="bg-white rounded-xl p-10 text-center border border-slate-200/80">
          <div className="w-10 h-10 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto mb-2">
            <CheckCircle className="w-5 h-5" />
          </div>
          <h3 className="text-sm font-bold text-slate-800">Tidak Ditemukan Kasus Anomali</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {searchTerm
              ? 'Tidak ada data anomali yang sesuai dengan kata kunci pencarian Anda.'
              : 'Semua NIK petani pada kategori ini telah sesuai dengan regulasi dan bersih dari pelanggaran.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {displayedFarmers.map((farmer) => (
            <div
              key={getFarmerAllocationKey(farmer)}
              className="bg-white rounded-xl border border-rose-100 shadow-xs hover:shadow-sm transition overflow-hidden"
            >
              <div className="p-4 sm:p-5">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-extrabold text-slate-900">{farmer.namaPetani}</h3>
                      <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                        NIK: {farmer.ktp}
                      </span>
                      {farmer.isMultiPoktan && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200 flex items-center gap-1">
                          <Users className="w-3 h-3" />
                          Multi-Poktan ({farmer.poktanList.length})
                        </span>
                      )}
                      {farmer.isMultiKios && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-purple-100 text-purple-800 border border-purple-200 flex items-center gap-1">
                          <Store className="w-3 h-3" />
                          Multi-Kios ({farmer.kiosList.length})
                        </span>
                      )}
                      {farmer.isDuplicateEntry && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200 flex items-center gap-1">
                          <Copy className="w-3 h-3" />
                          {farmer.records.length} Duplikat
                        </span>
                      )}
                      {farmer.isExceedingMaxLand && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-orange-100 text-orange-800 border border-orange-200 flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3" />
                          Lahan &gt; 2 Ha ({farmer.maxLuasLahanMT.toFixed(2)} Ha)
                        </span>
                      )}
                    </div>

                    <div className="text-[11px] text-slate-500 mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5">
                      <span>Ibu: <strong className="text-slate-700">{farmer.namaIbuKandung || '-'}</strong></span>
                      <span>Alamat: <strong className="text-slate-700">{farmer.alamat || '-'}</strong></span>
                      <span>Desa: <strong className="text-slate-700">{farmer.desaList.join(', ')}</strong></span>
                    </div>
                  </div>

                  {/* Actions for this farmer */}
                  <div className="flex items-center gap-2 self-start lg:self-auto shrink-0">
                    <button
                      onClick={() => setInspectingFarmer(farmer)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold transition border border-rose-200 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Bandingkan ({farmer.records.length})</span>
                    </button>
                    <button
                      onClick={() => onSelectFarmer(farmer)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition shadow-xs cursor-pointer"
                    >
                      <span>Profil</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Audit Analysis Details (Compact) */}
                <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-3">
                  {/* Poktan Breakdown */}
                  <div className="p-2.5 rounded-lg bg-amber-50/50 border border-amber-200/60">
                    <div className="flex items-center justify-between text-[11px] font-bold text-amber-900 mb-1">
                      <span className="flex items-center gap-1">
                        <Users className="w-3 h-3 text-amber-700" />
                        Kelompok Tani (Poktan)
                      </span>
                      <span className="px-1.5 py-0.2 rounded bg-amber-200 text-amber-900 text-[9px]">
                        {farmer.poktanList.length}
                      </span>
                    </div>
                    <ul className="text-[11px] text-amber-950 space-y-0.5">
                      {farmer.poktanList.map((pok, i) => (
                        <li key={i} className="flex items-start gap-1 font-medium truncate">
                          <span className="text-amber-500 font-bold">&bull;</span>
                          <span className="truncate">{pok}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Kios Pengecer Breakdown */}
                  <div className="p-2.5 rounded-lg bg-purple-50/50 border border-purple-200/60">
                    <div className="flex items-center justify-between text-[11px] font-bold text-purple-900 mb-1">
                      <span className="flex items-center gap-1">
                        <Store className="w-3 h-3 text-purple-700" />
                        Kios Pengecer Resmi (PPTS)
                      </span>
                      <span className="px-1.5 py-0.2 rounded bg-purple-200 text-purple-900 text-[9px]">
                        {farmer.kiosList.length}
                      </span>
                    </div>
                    <ul className="text-[11px] text-purple-950 space-y-0.5">
                      {farmer.kiosList.map((k, i) => (
                        <li key={i} className="flex items-start gap-1 font-medium truncate">
                          <span className="text-purple-500 font-bold">&bull;</span>
                          <span className="truncate">
                            {k.nama} <span className="text-[9px] text-purple-600">({k.kode})</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Total Alokasi Summary */}
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px]">
                    <div className="flex items-center justify-between font-bold text-slate-800 mb-1">
                      <span>Total Alokasi 1 Tahun</span>
                      <span className="font-extrabold text-emerald-700">
                        {formatKg(farmer.grandTotalPupuk1Tahun)} Kg
                      </span>
                    </div>
                    <div className="text-slate-600 space-y-0.5">
                      <div className="flex justify-between">
                        <span>Urea:</span>
                        <span className="font-semibold text-slate-800">{formatKg(farmer.totalUrea1Tahun)} Kg</span>
                      </div>
                      <div className="flex justify-between">
                        <span>NPK + Formula:</span>
                        <span className="font-semibold text-slate-800">
                          {formatKg(farmer.totalNpk1Tahun + farmer.totalNpkFormula1Tahun)} Kg
                        </span>
                      </div>
                      <div className="flex justify-between pt-1 border-t border-slate-200 text-rose-700 font-medium">
                        <span>Maks Lahan:</span>
                        <span>{formatHa(farmer.maxLuasLahanMT)} Ha</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Specific Warning Reasons */}
                <div className="mt-2.5 p-2 rounded-lg bg-rose-50 border border-rose-200 flex items-start gap-1.5">
                  <Info className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
                  <div className="text-[11px] text-rose-900">
                    <strong>Catatan: </strong>
                    {farmer.anomalyReasons.join(' &bull; ')}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Comparison Inspection Modal with Sticky Table Header */}
      {inspectingFarmer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-900/70 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-5xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
            {/* Modal Header */}
            <div className="p-4 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-600 text-white">
                    Inspeksi Discrepancy
                  </span>
                  <h3 className="text-base font-bold text-white">
                    Perbandingan Baris Data: {inspectingFarmer.namaPetani}
                  </h3>
                </div>
                <p className="text-[11px] text-slate-300 mt-0.5">
                  NIK: <strong className="text-white font-mono">{inspectingFarmer.ktp}</strong> &bull; {inspectingFarmer.records.length} baris data terkait
                </p>
              </div>
              <button
                onClick={() => setInspectingFarmer(null)}
                className="w-7 h-7 rounded-lg bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body with Sticky Table Header */}
            <div className="p-4 overflow-y-auto space-y-3">
              <div className="p-2.5 bg-amber-50 rounded-xl border border-amber-200 text-xs text-amber-900">
                <strong>Panduan Audit:</strong> Periksa perbedaan Poktan dan Kios Pengecer di bawah ini. Batalkan baris duplikat agar subsidi tepat sasaran.
              </div>

              <div className="max-h-[60vh] overflow-y-auto border border-slate-200 rounded-xl shadow-xs">
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="bg-slate-100 text-slate-700 font-bold uppercase border-b border-slate-200 sticky top-0 z-20 shadow-xs">
                    <tr>
                      <th className="p-2.5 bg-slate-100"># Baris</th>
                      <th className="p-2.5 bg-slate-100">Poktan</th>
                      <th className="p-2.5 bg-slate-100">Kios Pengecer (PPTS)</th>
                      <th className="p-2.5 bg-slate-100">Desa</th>
                      <th className="p-2.5 bg-slate-100 text-center">MT1</th>
                      <th className="p-2.5 bg-slate-100 text-center">MT2</th>
                      <th className="p-2.5 bg-slate-100 text-center">MT3</th>
                      <th className="p-2.5 bg-slate-100 text-right">Urea (Kg)</th>
                      <th className="p-2.5 bg-slate-100 text-right">NPK (Kg)</th>
                      <th className="p-2.5 bg-slate-100 text-right font-black">Total (Kg)</th>
                      <th className="p-2.5 bg-slate-100 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {inspectingFarmer.records.map((r, idx) => {
                      const totalUreaRow =
                        Number(r.pupukUreaMT1 || 0) +
                        Number(r.pupukUreaMT2 || 0) +
                        Number(r.pupukUreaMT3 || 0);
                      const totalNpkRow =
                        Number(r.pupukNpkMT1 || 0) +
                        Number(r.pupukNpkMT2 || 0) +
                        Number(r.pupukNpkMT3 || 0);
                      const grandTotalRow =
                        totalUreaRow +
                        totalNpkRow +
                        (Number(r.pupukNpkFormulaMT1 || 0) +
                          Number(r.pupukNpkFormulaMT2 || 0) +
                          Number(r.pupukNpkFormulaMT3 || 0)) +
                        (Number(r.pupukOrganikMT1 || 0) +
                          Number(r.pupukOrganikMT2 || 0) +
                          Number(r.pupukOrganikMT3 || 0)) +
                        (Number(r.pupukZaMT1 || 0) +
                          Number(r.pupukZaMT2 || 0) +
                          Number(r.pupukZaMT3 || 0));

                      return (
                        <tr key={r.id || idx} className="hover:bg-slate-50">
                          <td className="p-2.5 font-bold text-slate-600">#{idx + 1}</td>
                          <td className="p-2.5 font-semibold text-amber-900 bg-amber-50/40">
                            {r.namaPoktan}
                          </td>
                          <td className="p-2.5 bg-purple-50/40">
                            <div className="font-bold text-slate-900">{resolveKiosName(r.kodeKios, r.namaKios)}</div>
                            {r.kodeKios && (
                              <div className="text-[10px] font-mono text-purple-700">Kode: {r.kodeKios}</div>
                            )}
                          </td>
                          <td className="p-2.5 text-slate-600">{r.kodeDesa}</td>
                          <td className="p-2.5 text-center">
                            <span className="font-semibold">{r.komoditasMT1 || '-'}</span> ({r.luasLahanMT1 || 0} Ha)
                          </td>
                          <td className="p-2.5 text-center">
                            <span className="font-semibold">{r.komoditasMT2 || '-'}</span> ({r.luasLahanMT2 || 0} Ha)
                          </td>
                          <td className="p-2.5 text-center">
                            <span className="font-semibold">{r.komoditasMT3 || '-'}</span> ({r.luasLahanMT3 || 0} Ha)
                          </td>
                          <td className="p-2.5 text-right font-bold text-blue-700">
                            {formatKg(totalUreaRow)}
                          </td>
                          <td className="p-2.5 text-right font-bold text-emerald-700">
                            {formatKg(totalNpkRow)}
                          </td>
                          <td className="p-2.5 text-right font-black text-slate-900 bg-slate-50/60">
                            {formatKg(grandTotalRow)}
                          </td>
                          <td className="p-2.5 text-center">
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-800">
                              {r.statusVerifikasi || 'Perlu Tinjauan'}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
              <span className="text-[11px] text-slate-500">
                Pemeriksaan berpedoman pada Permentan tentang Alokasi Pupuk Bersubsidi.
              </span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setInspectingFarmer(null)}
                  className="px-3 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-semibold cursor-pointer"
                >
                  Tutup
                </button>
                <button
                  onClick={() => {
                    const target = inspectingFarmer;
                    setInspectingFarmer(null);
                    onSelectFarmer(target);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-xs cursor-pointer"
                >
                  Buka Kartu Alokasi Petani
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
