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


/**
 * The analytics engine keeps allocations separate by kiosk. The audit view
 * combines those allocations only for presentation, scoped to one NIK and
 * one Kabupaten/Kecamatan, so each affected farmer appears once in Multi-Kios.
 */
function getMultiKiosAuditFarmers(farmers: FarmerAggregated[]): FarmerAggregated[] {
  const normalize = (value?: string) =>
    (value || '').normalize('NFKC').trim().toLocaleUpperCase('id-ID').replace(/\s+/g, ' ');
  const groups = new Map<string, FarmerAggregated[]>();

  farmers.forEach((farmer) => {
    const firstRecord = farmer.records[0];
    const nik = (farmer.ktp || '').replace(/\s+/g, '').trim();
    const kabupaten = normalize(firstRecord?.kabupaten || farmer.kabupatenList[0]);
    const kecamatan = normalize(firstRecord?.kecamatan || farmer.kecamatanList[0]);
    const key = [nik, kabupaten, kecamatan].join('::');
    const group = groups.get(key);
    if (group) group.push(farmer);
    else groups.set(key, [farmer]);
  });

  const numericFields: Array<keyof FarmerAggregated> = [
    'totalLuasLahanMT1', 'totalLuasLahanMT2', 'totalLuasLahanMT3',
    'ureaMT1', 'npkMT1', 'npkFormulaMT1', 'organikMT1', 'zaMT1', 'sp36MT1', 'organikCairMT1', 'totalMT1',
    'ureaMT2', 'npkMT2', 'npkFormulaMT2', 'organikMT2', 'zaMT2', 'sp36MT2', 'organikCairMT2', 'totalMT2',
    'ureaMT3', 'npkMT3', 'npkFormulaMT3', 'organikMT3', 'zaMT3', 'sp36MT3', 'organikCairMT3', 'totalMT3',
    'totalUrea1Tahun', 'totalNpk1Tahun', 'totalNpkFormula1Tahun', 'totalOrganik1Tahun',
    'totalZa1Tahun', 'totalSp361Tahun', 'totalOrganikCair1Tahun', 'grandTotalPupuk1Tahun',
  ];

  return Array.from(groups.values()).map((group) => {
    const first = group[0];
    const unique = (values: string[]) =>
      Array.from(new Set(values.map((value) => String(value || '').trim()).filter(Boolean)));
    const kiosMap = new Map<string, { kode: string; nama: string }>();
    group.flatMap((farmer) => farmer.kiosList).forEach((kios) => {
      const key = kios.kode && kios.kode !== '-'
        ? 'CODE:' + normalize(kios.kode)
        : 'NAME:' + normalize(kios.nama);
      if (!kiosMap.has(key)) kiosMap.set(key, kios);
    });
    const totals = Object.fromEntries(
      numericFields.map((field) => [
        field,
        group.reduce((total, farmer) => {
          const value = farmer[field];
          return total + (typeof value === 'number' ? value : 0);
        }, 0),
      ])
    ) as Partial<FarmerAggregated>;

    return {
      ...first,
      ...totals,
      maxLuasLahanMT: Math.max(...group.map((farmer) => farmer.maxLuasLahanMT || 0)),
      kabupatenList: unique(group.flatMap((farmer) => farmer.kabupatenList)),
      kecamatanList: unique(group.flatMap((farmer) => farmer.kecamatanList)),
      poktanList: unique(group.flatMap((farmer) => farmer.poktanList)),
      kiosList: Array.from(kiosMap.values()),
      penyuluhList: unique(group.flatMap((farmer) => farmer.penyuluhList)),
      desaList: unique(group.flatMap((farmer) => farmer.desaList)),
      records: group.flatMap((farmer) => farmer.records),
      komoditasList: unique(group.flatMap((farmer) => farmer.komoditasList)),
      isMultiPoktan: group.some((farmer) => farmer.isMultiPoktan),
      isMultiKios: true,
      isDuplicateEntry: group.some((farmer) => farmer.isDuplicateEntry),
      isExceedingMaxLand: group.some((farmer) => farmer.isExceedingMaxLand),
      isInvalidNik: group.some((farmer) => farmer.isInvalidNik),
      anomalyReasons: unique(group.flatMap((farmer) => farmer.anomalyReasons)),
    };
  });
}

function getMultiKiosAuditCount(farmers: FarmerAggregated[]): number {
  const normalize = (value?: string) =>
    (value || '').normalize('NFKC').trim().toLocaleUpperCase('id-ID').replace(/\s+/g, ' ');
  const groupKeys = new Set<string>();
  farmers.forEach((farmer) => {
    if (!farmer.isMultiKios) return;
    const firstRecord = farmer.records[0];
    const nik = (farmer.ktp || '').replace(/\s+/g, '').trim();
    const kabupaten = normalize(firstRecord?.kabupaten || farmer.kabupatenList[0]);
    const kecamatan = normalize(firstRecord?.kecamatan || farmer.kecamatanList[0]);
    groupKeys.add([nik, kabupaten, kecamatan].join('::'));
  });
  return groupKeys.size;
}

export const AuditDashboard: React.FC<AuditDashboardProps> = ({
  farmers,
  records,
  onSelectFarmer,
  onUpdateRecordStatus,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<FilterCategory>('all_anomalies');
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [inspectingFarmer, setInspectingFarmer] = useState<FarmerAggregated | null>(null);
  const [expandedAuditKeys, setExpandedAuditKeys] = useState<Set<string>>(() => new Set());
  const pageSize = 10;

  // Categorized counts
  const multiPoktanList = useMemo(() => farmers.filter((f) => f.isMultiPoktan), [farmers]);
  const multiKiosCount = useMemo(() => getMultiKiosAuditCount(farmers), [farmers]);
  const multiKiosList = useMemo(
    () => selectedCategory === 'multi_kios'
      ? getMultiKiosAuditFarmers(farmers.filter((farmer) => farmer.isMultiKios))
      : [],
    [farmers, selectedCategory]
  );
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
    return baseList.filter((f) => {
      // Audit search covers all exported columns and the detailed anomaly context.
      const searchable = [
        f.ktp, f.namaPetani, ...f.poktanList, ...f.kiosList.flatMap((k) => [k.nama, k.kode]),
        ...f.desaList, ...f.penyuluhList, ...f.komoditasList,
        f.totalUrea1Tahun, f.totalNpk1Tahun, f.totalNpkFormula1Tahun, f.totalOrganik1Tahun,
        f.totalZa1Tahun, f.totalSp361Tahun, f.totalOrganikCair1Tahun, f.maxLuasLahanMT,
        ...f.anomalyReasons,
      ];
      return searchable.some((value) => String(value ?? '').toLocaleLowerCase('id-ID').includes(term));
    });
  }, [
    selectedCategory,
    searchTerm,
    allAnomaliesList,
    multiPoktanList,
    multiKiosList,
    duplicateList,
    exceedingLandList,
  ]);

  // Render only a small page of audit cards at a time to avoid mounting hundreds
  // of detailed comparison tables in the DOM on the initial module open.
  const totalPages = Math.max(1, Math.ceil(displayedFarmers.length / pageSize));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const paginatedFarmers = useMemo(
    () => displayedFarmers.slice((safeCurrentPage - 1) * pageSize, safeCurrentPage * pageSize),
    [displayedFarmers, safeCurrentPage]
  );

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
          <div class="value">${multiKiosCount}</div>
        </div>
        <div class="card">
          <div class="label">Duplikat & Lahan &gt; 2 Ha</div>
          <div class="value">${duplicateList.length + exceedingLandList.length}</div>
        </div>
      </div>
    `;

    const escapeHtml = (value: unknown) => String(value ?? '-').replace(/[&<>"']/g, (char) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[char] || char));
    const tableRowsHtml = displayedFarmers
      .map((f, idx) => {
        const duplicateRows = f.records.length;
        const status = `Terdaftar di ${f.poktanList.length} Poktan, ${f.kiosList.length} Kios; ${f.records.length} baris NIK`;
        return `
          <tr>
            <td>${idx + 1}</td>
            <td>${escapeHtml(f.namaPetani)}</td>
            <td>${escapeHtml(f.ktp)}</td>
            <td>${escapeHtml(f.poktanList.join(', '))}</td>
            <td>${escapeHtml(f.kiosList.map((k) => k.nama).join(', '))}</td>
            <td class="num">${formatKg(f.totalUrea1Tahun)}</td>
            <td class="num">${formatKg(f.totalNpk1Tahun)}</td>
            <td class="num">${formatKg(f.totalNpkFormula1Tahun)}</td>
            <td class="num">${formatKg(f.totalOrganik1Tahun)}</td>
            <td class="num">${formatKg(f.totalZa1Tahun)}</td>
            <td class="num">${formatKg(f.totalSp361Tahun || 0)}</td>
            <td class="num">${formatKg(f.totalOrganikCair1Tahun || 0)}</td>
            <td class="num">${formatHa(f.maxLuasLahanMT)}</td>
            <td class="num">${duplicateRows}</td>
            <td>${escapeHtml(status)}</td>
          </tr>`;
      })
      .join('');

    const tableHtml = `
      <style>
        @page { size: landscape; margin: 8mm; }
        .audit-table { width: 100%; border-collapse: collapse; font-size: 8px; table-layout: auto; }
        .audit-table th { white-space: nowrap; }
        .audit-table td { vertical-align: top; }
        .audit-table .num { text-align: right; white-space: nowrap; }
      </style>
      <table class="audit-table">
        <thead>
          <tr>
            <th>No</th><th>Nama Petani</th><th>NIK</th><th>Poktan</th><th>Nama Kios</th>
            <th>Urea (Kg)</th><th>NPK (Kg)</th><th>NPK Formula (Kg)</th><th>Organik (Kg)</th>
            <th>ZA (Kg)</th><th>SP-36 (Kg)</th><th>Organik Cair (L)</th><th>Luas (Ha)</th>
            <th>Dobel Reg</th><th>Status Catatan Duplikat</th>
          </tr>
        </thead>
        <tbody>${tableRowsHtml}</tbody>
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
    <div className="sipupuk-module sipupuk-audit-module space-y-4">
      {/* Header Banner (Compact with Top Border Accent) */}
      <div className="bg-white text-slate-900 rounded-xl p-3.5 shadow-xs border border-slate-200">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
          <div className="flex items-start gap-2.5">
            <div className="p-2 bg-sky-50 border border-sky-100 rounded-lg text-sky-700 shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-xs sm:text-sm font-black tracking-tight text-slate-900">
                  Audit Integritas NIK
                </h2>
                <span className="px-2 py-0.2 rounded-full text-[10px] font-bold bg-rose-600 text-white">
                  Anti-Fraud e-RDKK
                </span>
              </div>
              
            </div>
          </div>

          <div className="flex items-center gap-2 self-start md:self-auto shrink-0">
            <button
              onClick={handleExportAuditExcel}
              className="sipupuk-export-control inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] shadow-2xs transition cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Excel</span>
            </button>
            <button
              onClick={handleExportAuditPDF}
              className="sipupuk-export-control inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-700 font-bold text-[11px] border border-slate-200 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Export PDF</span>
            </button>
          </div>
        </div>

        {/* Quick Audit Metrics inside Banner */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3 pt-2.5 border-t border-slate-200 text-xs">
          <div className="bg-slate-50 border border-slate-200 p-2 rounded-lg">
            <div className="text-[10px] text-slate-500 font-medium">Total NIK Terindikasi</div>
            <div className="text-base font-black text-rose-400 mt-0.5">{allAnomaliesList.length}</div>
          </div>
          <div className="bg-slate-50 border border-slate-200 p-2 rounded-lg">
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
            onClick={() => { setSelectedCategory('all_anomalies'); setCurrentPage(1); }}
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
            onClick={() => { setSelectedCategory('multi_poktan'); setCurrentPage(1); }}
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
            onClick={() => { setSelectedCategory('multi_kios'); setCurrentPage(1); }}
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
            onClick={() => { setSelectedCategory('duplicate_record'); setCurrentPage(1); }}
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
            onClick={() => { setSelectedCategory('exceeding_land'); setCurrentPage(1); }}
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
            onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }}
            placeholder="Cari berdasarkan NIK 16 digit, Nama Petani, Nama Poktan, atau Kios Pengecer..."
            className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-rose-500 focus:bg-white transition"
          />
          {searchTerm && (
            <button
              onClick={() => { setSearchTerm(''); setCurrentPage(1); }}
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
          {paginatedFarmers.map((farmer) => {
            return (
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

                {/* Rincian Multi-Kios dimuat hanya saat diminta agar daftar awal tetap ringan */}
                {farmer.isMultiKios ? (
                  <div className="mt-3">
                    <button
                      type="button"
                      onClick={() => setExpandedAuditKeys((current) => {
                        const next = new Set(current);
                        const key = getFarmerAllocationKey(farmer);
                        if (next.has(key)) next.delete(key);
                        else next.add(key);
                        return next;
                      })}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      {expandedAuditKeys.has(getFarmerAllocationKey(farmer)) ? 'Sembunyikan rincian' : `Lihat rincian ${farmer.records.length} baris data`}
                    </button>
                    {expandedAuditKeys.has(getFarmerAllocationKey(farmer)) && (
                    <div className="mt-2 rounded-xl border border-slate-200 overflow-hidden">
                    <div className="px-3 py-2 bg-sky-50 border-b border-sky-100 flex items-center justify-between gap-2">
                      <h4 className="text-xs font-bold text-slate-800">Rincian Data Multi-Kios</h4>
                      <span className="text-[10px] font-semibold text-sky-700">{farmer.kiosList.length} kios · {farmer.records.length} baris data</span>
                    </div>
                    <div className="max-h-[340px] overflow-auto">
                      <table className="w-full min-w-[900px] text-[10px] text-left border-collapse">
                        <thead className="bg-slate-100 text-slate-700 font-bold uppercase border-b border-slate-200 sticky top-0 z-10">
                          <tr>
                            <th className="px-2 py-2 bg-slate-100 whitespace-nowrap">#</th>
                            <th className="px-2 py-2 bg-slate-100">Poktan</th>
                            <th className="px-2 py-2 bg-slate-100">Kios Pengecer</th>
                            <th className="px-2 py-2 bg-slate-100">Desa</th>
                            <th className="px-2 py-2 bg-slate-100 text-center">MT1</th>
                            <th className="px-2 py-2 bg-slate-100 text-center">MT2</th>
                            <th className="px-2 py-2 bg-slate-100 text-center">MT3</th>
                            <th className="px-2 py-2 bg-slate-100 text-right">Urea</th>
                            <th className="px-2 py-2 bg-slate-100 text-right">NPK</th>
                            <th className="px-2 py-2 bg-slate-100 text-right font-black">Total</th>
                            <th className="px-2 py-2 bg-slate-100 text-center">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {farmer.records.map((r, idx) => {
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
                                <td className="px-2 py-1.5 font-bold text-slate-500 whitespace-nowrap">#{idx + 1}</td>
                                <td className="px-2 py-1.5 font-semibold text-amber-900 bg-amber-50/40">{r.namaPoktan || '-'}</td>
                                <td className="px-2 py-1.5 bg-purple-50/40">
                                  <div className="font-bold text-slate-800">{resolveKiosName(r.kodeKios, r.namaKios)}</div>
                                  {r.kodeKios && <div className="text-[9px] font-mono text-purple-700">{r.kodeKios}</div>}
                                </td>
                                <td className="px-2 py-1.5 text-slate-600">{r.kodeDesa || '-'}</td>
                                <td className="px-2 py-1.5 text-center whitespace-nowrap"><span className="font-semibold">{r.komoditasMT1 || '-'}</span><div className="text-[9px] text-slate-500">{r.luasLahanMT1 || 0} Ha</div></td>
                                <td className="px-2 py-1.5 text-center whitespace-nowrap"><span className="font-semibold">{r.komoditasMT2 || '-'}</span><div className="text-[9px] text-slate-500">{r.luasLahanMT2 || 0} Ha</div></td>
                                <td className="px-2 py-1.5 text-center whitespace-nowrap"><span className="font-semibold">{r.komoditasMT3 || '-'}</span><div className="text-[9px] text-slate-500">{r.luasLahanMT3 || 0} Ha</div></td>
                                <td className="px-2 py-1.5 text-right font-bold text-blue-700 whitespace-nowrap">{formatKg(totalUreaRow)}</td>
                                <td className="px-2 py-1.5 text-right font-bold text-emerald-700 whitespace-nowrap">{formatKg(totalNpkRow)}</td>
                                <td className="px-2 py-1.5 text-right font-black text-slate-900 bg-slate-50/60 whitespace-nowrap">{formatKg(grandTotalRow)}</td>
                                <td className="px-2 py-1.5 text-center whitespace-nowrap">
                                  <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-rose-100 text-rose-800">{r.statusVerifikasi || 'Perlu Tinjauan'}</span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                    </div>
                    )}
                  </div>
                ) : (
                  <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div className="p-2.5 rounded-lg bg-amber-50/60 border border-amber-100">
                      <div className="text-[11px] font-bold text-slate-700 mb-1">Kelompok Tani</div>
                      <div className="text-[11px] text-slate-700">{farmer.poktanList.join(', ') || '-'}</div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-sky-50/60 border border-sky-100">
                      <div className="text-[11px] font-bold text-slate-700 mb-1">Kios Pengecer</div>
                      <div className="text-[11px] text-slate-700">{farmer.kiosList.map((k) => k.nama).join(', ') || '-'}</div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px]">
                      <div className="font-bold text-slate-800 mb-1">Total Alokasi 1 Tahun</div>
                      <div className="font-extrabold text-emerald-700">{formatKg(farmer.grandTotalPupuk1Tahun)} Kg</div>
                      <div className="text-slate-600 mt-1">Urea {formatKg(farmer.totalUrea1Tahun)} Kg · NPK {formatKg(farmer.totalNpk1Tahun)} Kg</div>
                      <div className="text-slate-600">Luas lahan {formatHa(farmer.maxLuasLahanMT)} Ha</div>
                    </div>
                  </div>
                )}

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
          ); })}
        {totalPages > 1 && (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
            <p className="text-xs text-slate-600">
              Menampilkan {((safeCurrentPage - 1) * pageSize) + 1}–{Math.min(safeCurrentPage * pageSize, displayedFarmers.length)} dari {displayedFarmers.length.toLocaleString('id-ID')} NIK
            </p>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setCurrentPage((page) => Math.max(1, page - 1))} disabled={safeCurrentPage === 1} className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 disabled:opacity-40 disabled:cursor-not-allowed">Sebelumnya</button>
              <span className="text-xs font-semibold text-slate-600">Halaman {safeCurrentPage} / {totalPages}</span>
              <button type="button" onClick={() => setCurrentPage((page) => Math.min(totalPages, page + 1))} disabled={safeCurrentPage === totalPages} className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 disabled:opacity-40 disabled:cursor-not-allowed">Berikutnya</button>
            </div>
          </div>
        )}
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
