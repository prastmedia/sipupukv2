import React, { useState, useMemo } from 'react';
import {
  TableProperties,
  Search,
  Download,
  Upload,
  Trash2,
  Edit2,
  ChevronLeft,
  ChevronRight,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  RefreshCw,
} from 'lucide-react';
import { PetaniRecord } from '../types/fertilizer';
import { formatKg, formatHa } from '../utils/analytics';
import { resolveKiosName } from '../utils/kiosUtils';
import { getResolvedNamaDesa } from '../utils/poktanUtils';
import { exportMasterDataToExcel } from '../utils/excelHandler';

interface MasterDataTableProps {
  records: PetaniRecord[];
  onAddNew?: () => void;
  onOpenImport?: () => void;
  onEdit: (record: PetaniRecord) => void;
  onDelete: (id: string) => void;
  onSelectByNik: (ktp: string) => void;
  canAdd?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
  canImport?: boolean;
  canExport?: boolean;
}

export const MasterDataTable: React.FC<MasterDataTableProps> = ({
  records,
  onOpenImport,
  onEdit,
  onDelete,
  onSelectByNik,
  onAddNew,
  canAdd = true,
  canEdit = true,
  canDelete = true,
  canImport = true,
  canExport = true,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [filterKabupaten, setFilterKabupaten] = useState('');
  const [filterKecamatan, setFilterKecamatan] = useState('');
  const [filterDesa, setFilterDesa] = useState('');
  const [filterKios, setFilterKios] = useState('');
  const [filterPoktan, setFilterPoktan] = useState('');
  const [filterSubsektor, setFilterSubsektor] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 15;

  // Sorting state
  const [sortKey, setSortKey] = useState<string>('namaPetani');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [isExporting, setIsExporting] = useState(false);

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

  // Unique options for filters
  const kabupatenOptions = useMemo(() => {
    return Array.from(new Set(records.map((r) => r.kabupaten).filter(Boolean))) as string[];
  }, [records]);

  const kecamatanOptions = useMemo(() => {
    let source = records;
    if (filterKabupaten) {
      source = source.filter((r) => r.kabupaten === filterKabupaten);
    }
    return Array.from(new Set(source.map((r) => r.kecamatan).filter(Boolean))) as string[];
  }, [records, filterKabupaten]);

  const desaOptions = useMemo(() => {
    let source = records;
    if (filterKabupaten) source = source.filter((r) => r.kabupaten === filterKabupaten);
    if (filterKecamatan) source = source.filter((r) => r.kecamatan === filterKecamatan);
    const map = new Map<string, string>();
    source.forEach((r) => {
      const code = (r.kodeDesa || '').trim();
      if (code) {
        const resolved = getResolvedNamaDesa(code, r.kabupaten, r.kecamatan);
        const label = resolved && resolved !== '-' ? `Desa ${resolved} (${code})` : `Desa ${code}`;
        map.set(code, label);
      }
    });
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [records, filterKabupaten, filterKecamatan]);

  const kiosOptions = useMemo(() => {
    const set = new Set<string>();
    records.forEach((r) => {
      const kName = resolveKiosName(r.kodeKios, r.namaKios);
      if (kName) set.add(kName);
    });
    return Array.from(set);
  }, [records]);

  const poktanOptions = useMemo(() => {
    let source = records;
    if (filterKabupaten) source = source.filter((r) => r.kabupaten === filterKabupaten);
    if (filterKecamatan) source = source.filter((r) => r.kecamatan === filterKecamatan);
    if (filterDesa) source = source.filter((r) => r.kodeDesa === filterDesa);
    return Array.from(new Set(source.map((r) => r.namaPoktan).filter(Boolean))).sort((a, b) =>
      a.localeCompare(b)
    );
  }, [records, filterKabupaten, filterKecamatan, filterDesa]);

  const subsektorOptions = useMemo(() => {
    return Array.from(new Set(records.map((r) => r.subsektor).filter(Boolean)));
  }, [records]);

  // Filtering
  const filteredRecords = useMemo(() => {
    return records.filter((r) => {
      const q = searchTerm.toLowerCase().trim();
      const matchSearch =
        !q ||
        r.namaPetani.toLowerCase().includes(q) ||
        r.ktp.toLowerCase().includes(q) ||
        r.namaPoktan.toLowerCase().includes(q) ||
        r.namaKios.toLowerCase().includes(q) ||
        r.namaPenyuluh.toLowerCase().includes(q) ||
        r.namaIbuKandung.toLowerCase().includes(q) ||
        (r.kabupaten && r.kabupaten.toLowerCase().includes(q)) ||
        (r.kecamatan && r.kecamatan.toLowerCase().includes(q));

      const matchKab = !filterKabupaten || r.kabupaten === filterKabupaten;
      const matchKec = !filterKecamatan || r.kecamatan === filterKecamatan;
      const matchDesa = !filterDesa || r.kodeDesa === filterDesa;
      const matchKios = !filterKios || r.namaKios === filterKios;
      const matchPoktan = !filterPoktan || r.namaPoktan === filterPoktan;
      const matchSubsektor = !filterSubsektor || r.subsektor === filterSubsektor;

      return matchSearch && matchKab && matchKec && matchDesa && matchKios && matchPoktan && matchSubsektor;
    });
  }, [records, searchTerm, filterKabupaten, filterKecamatan, filterDesa, filterKios, filterPoktan, filterSubsektor]);

  // Sorting logic
  const sortedRecords = useMemo(() => {
    const list = [...filteredRecords];
    if (!sortKey) return list;

    list.sort((a, b) => {
      let valA: any = (a as any)[sortKey];
      let valB: any = (b as any)[sortKey];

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
  }, [filteredRecords, sortKey, sortDir]);

  // Pagination
  const totalPages = Math.ceil(sortedRecords.length / itemsPerPage);
  const paginatedRecords = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return sortedRecords.slice(start, start + itemsPerPage);
  }, [sortedRecords, currentPage]);

  const activeFilterText = useMemo(() => {
    return [
      filterKabupaten && `Kabupaten: ${filterKabupaten}`,
      filterKecamatan && `Kecamatan: ${filterKecamatan}`,
      filterDesa && `Desa: ${filterDesa}`,
      filterPoktan && `Poktan: ${filterPoktan}`,
      filterKios && `Kios: ${filterKios}`,
      filterSubsektor && `Subsektor: ${filterSubsektor}`,
      searchTerm && `Pencarian: "${searchTerm}"`,
    ].filter(Boolean).join(' | ') || 'Semua Data / Tanpa Filter';
  }, [filterKabupaten, filterKecamatan, filterDesa, filterPoktan, filterKios, filterSubsektor, searchTerm]);

  // Full filtered + sorted dataset for PDF export (not limited to the visible pagination page).
  const pdfExportRows = useMemo(() => {
    const headers = [
      'No', 'KTP (NIK)', 'Nama Petani', 'Kabupaten', 'Kecamatan', 'Nama Penyuluh',
      'Kode Desa', 'Kode Kios', 'Nama Kios (PPTS)', 'Gapoktan', 'Nama Poktan',
      'Tempat Lahir', 'Tgl Lahir', 'Nama Ibu', 'Alamat', 'Subsektor',
      'Komoditas MT1', 'Luas MT1', 'Urea MT1', 'NPK MT1', 'NPK Form MT1', 'Organik MT1', 'ZA MT1',
      'Komoditas MT2', 'Luas MT2', 'Urea MT2', 'NPK MT2', 'NPK Form MT2', 'Organik MT2', 'ZA MT2',
      'Komoditas MT3', 'Luas MT3', 'Urea MT3', 'NPK MT3', 'NPK Form MT3', 'Organik MT3', 'ZA MT3',
    ];
    return [
      headers,
      ...sortedRecords.map((r, index) => [
        index + 1, r.ktp, r.namaPetani, r.kabupaten, r.kecamatan, r.namaPenyuluh,
        r.kodeDesa, r.kodeKios, resolveKiosName(r.kodeKios, r.namaKios), r.gapoktan, r.namaPoktan,
        r.tempatLahir, r.tanggalLahir, r.namaIbuKandung, r.alamat, r.subsektor,
        r.komoditasMT1, r.luasLahanMT1, r.pupukUreaMT1, r.pupukNpkMT1, r.pupukNpkFormulaMT1, r.pupukOrganikMT1, r.pupukZaMT1,
        r.komoditasMT2, r.luasLahanMT2, r.pupukUreaMT2, r.pupukNpkMT2, r.pupukNpkFormulaMT2, r.pupukOrganikMT2, r.pupukZaMT2,
        r.komoditasMT3, r.luasLahanMT3, r.pupukUreaMT3, r.pupukNpkMT3, r.pupukNpkFormulaMT3, r.pupukOrganikMT3, r.pupukZaMT3,
      ]),
    ];
  }, [sortedRecords]);

  const handleExport = async () => {
    if (isExporting) return;
    setIsExporting(true);
    await new Promise((r) => setTimeout(r, 260));
    exportMasterDataToExcel(sortedRecords, 'Master_Data_e-RDKK_Pupuk_Subsidi.xlsx', activeFilterText);
    setIsExporting(false);
  };

  const handleResetFilters = () => {
    setSearchTerm('');
    setFilterKabupaten('');
    setFilterKecamatan('');
    setFilterDesa('');
    setFilterKios('');
    setFilterPoktan('');
    setFilterSubsektor('');
    setCurrentPage(1);
  };

  return (
    <div className="sipupuk-module sipupuk-master-data-module space-y-3.5">
      {/* Top Action Header (Slim & Crisp with Accent Border) */}
      <div className="bg-white rounded-xl p-3 border-t-3 border-t-sky-500 border-x border-b border-slate-200/90 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-2.5">
        <div>
          <h2 className="text-xs sm:text-sm font-black text-slate-900 flex items-center gap-2">
            <TableProperties className="w-4 h-4 text-indigo-600" />
            <span>Master Data Petani & Alokasi Pupuk (34 Atribut Baku)</span>
          </h2>
        </div>

        <div className="flex items-center flex-wrap gap-1.5 self-start md:self-auto shrink-0">
          {canAdd && onAddNew && <button onClick={onAddNew} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-bold transition shadow-2xs cursor-pointer"><span>+ Tambah Petani</span></button>}
          {canImport && onOpenImport && (
            <button
              onClick={onOpenImport}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold transition shadow-2xs cursor-pointer"
              title="Import Data Petani & Alokasi dari Excel e-RDKK"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Import Excel e-RDKK</span>
            </button>
          )}
          {canExport && <button
            onClick={handleExport}
            disabled={isExporting}
            className="sipupuk-export-control inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-[11px] font-bold transition shadow-2xs cursor-pointer"
          >
            {isExporting ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                <span>Mengekspor Excel...</span>
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" />
                <span>Export Excel</span>
              </>
            )}
          </button>}
        </div>
      </div>

      {/* Filter and Search Bar (Compact & Crisp) */}
      <div className="bg-white rounded-xl p-3 border border-slate-300 shadow-2xs space-y-2.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2">
          {/* Search bar */}
          <div className="sm:col-span-2 relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
              placeholder="Cari Petani, NIK, Poktan, Kios, Wilayah..."
              className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-emerald-500 font-medium"
            />
          </div>

          {/* Filter Kabupaten */}
          <div>
            <select
              value={filterKabupaten}
              onChange={(e) => {
                setFilterKabupaten(e.target.value);
                setFilterKecamatan('');
                setCurrentPage(1);
              }}
              className="w-full p-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs font-semibold focus:ring-1 focus:ring-emerald-500 truncate"
            >
              <option value="">Semua Kabupaten</option>
              {kabupatenOptions.map((k, i) => (
                <option key={i} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </div>

          {/* Filter Kecamatan */}
          <div>
            <select
              value={filterKecamatan}
              onChange={(e) => {
                setFilterKecamatan(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full p-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs font-semibold focus:ring-1 focus:ring-emerald-500 truncate"
            >
              <option value="">Semua Kecamatan</option>
              {kecamatanOptions.map((kc, i) => (
                <option key={i} value={kc}>
                  {kc}
                </option>
              ))}
            </select>
          </div>

          {/* Filter Kios */}
          <div>
            <select
              value={filterKios}
              onChange={(e) => {
                setFilterKios(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full p-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs focus:ring-1 focus:ring-emerald-500 truncate font-semibold"
            >
              <option value="">Semua Kios</option>
              {kiosOptions.map((k, i) => (
                <option key={i} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </div>

          {/* Filter Subsektor */}
          <div>
            <select
              value={filterSubsektor}
              onChange={(e) => {
                setFilterSubsektor(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full p-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs focus:ring-1 focus:ring-emerald-500 truncate font-semibold"
            >
              <option value="">Semua Subsektor</option>
              {subsektorOptions.map((s, i) => (
                <option key={i} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center justify-between text-xs text-slate-500 pt-0.5 border-t border-slate-100">
          <div>
            Ditemukan <strong className="text-slate-800">{sortedRecords.length}</strong> record baris
            (Halaman {currentPage} dari {Math.max(1, totalPages)})
          </div>
          {(searchTerm || filterKabupaten || filterKecamatan || filterDesa || filterKios || filterPoktan || filterSubsektor) && (
            <button
              onClick={handleResetFilters}
              className="text-xs text-emerald-700 hover:text-emerald-800 font-bold underline cursor-pointer"
            >
              Reset Semua Filter
            </button>
          )}
        </div>
      </div>

      {/* Main 34-column Table with Sorting */}
      <div className="bg-white rounded-xl border border-slate-300 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto max-h-[600px] relative">
          <table data-export-title="Master Data Petani e-RDKK" data-export-rows={JSON.stringify(pdfExportRows)} className="w-full text-xs text-left border-collapse whitespace-nowrap">
            <thead className="bg-slate-800 text-slate-100 uppercase sticky top-0 z-20 shadow-xs">
              {/* Group Header Row */}
              <tr className="border-b border-slate-700 text-[10px] text-slate-300">
                <th colSpan={3} className="p-2 text-center bg-slate-900 border-r border-slate-700 sticky left-0 z-30 font-bold">
                  Identitas Petani (Tetap)
                </th>
                <th colSpan={13} className="p-2 text-center bg-slate-800 border-r border-slate-700 font-bold">
                  Data Wilayah, Kelembagaan & Kependudukan
                </th>
                <th colSpan={7} className="p-2 text-center bg-emerald-950 border-r border-emerald-800 text-emerald-200 font-bold">
                  Musim Tanam 1 (MT1)
                </th>
                <th colSpan={7} className="p-2 text-center bg-teal-950 border-r border-teal-800 text-teal-200 font-bold">
                  Musim Tanam 2 (MT2)
                </th>
                <th colSpan={7} className="p-2 text-center bg-amber-950 text-amber-200 font-bold">
                  Musim Tanam 3 (MT3)
                </th>
                <th rowSpan={2} className="p-2 text-center bg-slate-900 border-l border-slate-700 sticky right-0 z-30 font-bold">
                  Aksi
                </th>
              </tr>

              {/* Exact 34 Column Headers with Sorting Click Handlers */}
              <tr className="border-b border-slate-700 text-[11px] font-bold">
                {/* Sticky Left Columns */}
                <th className="p-2 bg-slate-900 sticky left-0 z-30 border-r border-slate-700 text-center w-10">
                  #
                </th>
                <th
                  onClick={() => handleSort('ktp')}
                  className="p-2 bg-slate-900 sticky left-10 z-30 border-r border-slate-700 min-w-[130px] cursor-pointer hover:bg-slate-800 transition"
                >
                  <span className="flex items-center justify-between">KTP (NIK) {renderSortIcon('ktp')}</span>
                </th>
                <th
                  onClick={() => handleSort('namaPetani')}
                  className="p-2 bg-slate-900 sticky left-[170px] z-30 border-r border-slate-700 min-w-[150px] cursor-pointer hover:bg-slate-800 transition"
                >
                  <span className="flex items-center justify-between">Nama Petani {renderSortIcon('namaPetani')}</span>
                </th>

                {/* Identity & Kelembagaan */}
                <th onClick={() => handleSort('kabupaten')} className="p-2 bg-emerald-950/40 text-emerald-200 cursor-pointer hover:bg-emerald-900/60">
                  <span className="flex items-center justify-between">Kabupaten {renderSortIcon('kabupaten')}</span>
                </th>
                <th onClick={() => handleSort('kecamatan')} className="p-2 bg-teal-950/40 text-teal-200 cursor-pointer hover:bg-teal-900/60">
                  <span className="flex items-center justify-between">Kecamatan {renderSortIcon('kecamatan')}</span>
                </th>
                <th onClick={() => handleSort('namaPenyuluh')} className="p-2 cursor-pointer hover:bg-slate-700">
                  <span className="flex items-center justify-between">Nama Penyuluh {renderSortIcon('namaPenyuluh')}</span>
                </th>
                <th onClick={() => handleSort('kodeDesa')} className="p-2 cursor-pointer hover:bg-slate-700">
                  <span className="flex items-center justify-between">Kode Desa {renderSortIcon('kodeDesa')}</span>
                </th>
                <th onClick={() => handleSort('kodeKios')} className="p-2 cursor-pointer hover:bg-slate-700">
                  <span className="flex items-center justify-between">Kode Kios {renderSortIcon('kodeKios')}</span>
                </th>
                <th onClick={() => handleSort('namaKios')} className="p-2 cursor-pointer hover:bg-slate-700">
                  <span className="flex items-center justify-between">Nama Kios (PPTS) {renderSortIcon('namaKios')}</span>
                </th>
                <th onClick={() => handleSort('gapoktan')} className="p-2 cursor-pointer hover:bg-slate-700">
                  <span className="flex items-center justify-between">Gapoktan {renderSortIcon('gapoktan')}</span>
                </th>
                <th onClick={() => handleSort('namaPoktan')} className="p-2 cursor-pointer hover:bg-slate-700">
                  <span className="flex items-center justify-between">Nama Poktan {renderSortIcon('namaPoktan')}</span>
                </th>
                <th onClick={() => handleSort('tempatLahir')} className="p-2 cursor-pointer hover:bg-slate-700">
                  <span className="flex items-center justify-between">Tempat Lahir {renderSortIcon('tempatLahir')}</span>
                </th>
                <th onClick={() => handleSort('tanggalLahir')} className="p-2 cursor-pointer hover:bg-slate-700">
                  <span className="flex items-center justify-between">Tgl Lahir {renderSortIcon('tanggalLahir')}</span>
                </th>
                <th onClick={() => handleSort('namaIbuKandung')} className="p-2 cursor-pointer hover:bg-slate-700">
                  <span className="flex items-center justify-between">Nama Ibu {renderSortIcon('namaIbuKandung')}</span>
                </th>
                <th onClick={() => handleSort('alamat')} className="p-2 cursor-pointer hover:bg-slate-700">
                  <span className="flex items-center justify-between">Alamat {renderSortIcon('alamat')}</span>
                </th>
                <th onClick={() => handleSort('subsektor')} className="p-2 cursor-pointer hover:bg-slate-700">
                  <span className="flex items-center justify-between">Subsektor {renderSortIcon('subsektor')}</span>
                </th>

                {/* MT1 */}
                <th onClick={() => handleSort('komoditasMT1')} className="p-2 bg-emerald-900/60 cursor-pointer hover:bg-emerald-800">
                  <span className="flex items-center justify-between">Komoditas MT1 {renderSortIcon('komoditasMT1')}</span>
                </th>
                <th onClick={() => handleSort('luasLahanMT1')} className="p-2 bg-emerald-900/60 text-right cursor-pointer hover:bg-emerald-800">
                  <span className="flex items-center justify-end gap-1">Luas MT1 {renderSortIcon('luasLahanMT1')}</span>
                </th>
                <th onClick={() => handleSort('pupukUreaMT1')} className="p-2 bg-emerald-900/60 text-right text-blue-200 cursor-pointer hover:bg-emerald-800">
                  <span className="flex items-center justify-end gap-1">Urea MT1 {renderSortIcon('pupukUreaMT1')}</span>
                </th>
                <th onClick={() => handleSort('pupukNpkMT1')} className="p-2 bg-emerald-900/60 text-right text-emerald-200 cursor-pointer hover:bg-emerald-800">
                  <span className="flex items-center justify-end gap-1">NPK MT1 {renderSortIcon('pupukNpkMT1')}</span>
                </th>
                <th onClick={() => handleSort('pupukNpkFormulaMT1')} className="p-2 bg-emerald-900/60 text-right text-teal-200 cursor-pointer hover:bg-emerald-800">
                  <span className="flex items-center justify-end gap-1">NPK Form MT1 {renderSortIcon('pupukNpkFormulaMT1')}</span>
                </th>
                <th onClick={() => handleSort('pupukOrganikMT1')} className="p-2 bg-emerald-900/60 text-right text-amber-200 cursor-pointer hover:bg-emerald-800">
                  <span className="flex items-center justify-end gap-1">Organik MT1 {renderSortIcon('pupukOrganikMT1')}</span>
                </th>
                <th onClick={() => handleSort('pupukZaMT1')} className="p-2 bg-emerald-900/60 text-right text-indigo-200 cursor-pointer hover:bg-emerald-800">
                  <span className="flex items-center justify-end gap-1">ZA MT1 {renderSortIcon('pupukZaMT1')}</span>
                </th>

                {/* MT2 */}
                <th onClick={() => handleSort('komoditasMT2')} className="p-2 bg-teal-900/60 cursor-pointer hover:bg-teal-800">
                  <span className="flex items-center justify-between">Komoditas MT2 {renderSortIcon('komoditasMT2')}</span>
                </th>
                <th onClick={() => handleSort('luasLahanMT2')} className="p-2 bg-teal-900/60 text-right cursor-pointer hover:bg-teal-800">
                  <span className="flex items-center justify-end gap-1">Luas MT2 {renderSortIcon('luasLahanMT2')}</span>
                </th>
                <th onClick={() => handleSort('pupukUreaMT2')} className="p-2 bg-teal-900/60 text-right text-blue-200 cursor-pointer hover:bg-teal-800">
                  <span className="flex items-center justify-end gap-1">Urea MT2 {renderSortIcon('pupukUreaMT2')}</span>
                </th>
                <th onClick={() => handleSort('pupukNpkMT2')} className="p-2 bg-teal-900/60 text-right text-emerald-200 cursor-pointer hover:bg-teal-800">
                  <span className="flex items-center justify-end gap-1">NPK MT2 {renderSortIcon('pupukNpkMT2')}</span>
                </th>
                <th onClick={() => handleSort('pupukNpkFormulaMT2')} className="p-2 bg-teal-900/60 text-right text-teal-200 cursor-pointer hover:bg-teal-800">
                  <span className="flex items-center justify-end gap-1">NPK Form MT2 {renderSortIcon('pupukNpkFormulaMT2')}</span>
                </th>
                <th onClick={() => handleSort('pupukOrganikMT2')} className="p-2 bg-teal-900/60 text-right text-amber-200 cursor-pointer hover:bg-teal-800">
                  <span className="flex items-center justify-end gap-1">Organik MT2 {renderSortIcon('pupukOrganikMT2')}</span>
                </th>
                <th onClick={() => handleSort('pupukZaMT2')} className="p-2 bg-teal-900/60 text-right text-indigo-200 cursor-pointer hover:bg-teal-800">
                  <span className="flex items-center justify-end gap-1">ZA MT2 {renderSortIcon('pupukZaMT2')}</span>
                </th>

                {/* MT3 */}
                <th onClick={() => handleSort('komoditasMT3')} className="p-2 bg-amber-900/60 cursor-pointer hover:bg-amber-800">
                  <span className="flex items-center justify-between">Komoditas MT3 {renderSortIcon('komoditasMT3')}</span>
                </th>
                <th onClick={() => handleSort('luasLahanMT3')} className="p-2 bg-amber-900/60 text-right cursor-pointer hover:bg-amber-800">
                  <span className="flex items-center justify-end gap-1">Luas MT3 {renderSortIcon('luasLahanMT3')}</span>
                </th>
                <th onClick={() => handleSort('pupukUreaMT3')} className="p-2 bg-amber-900/60 text-right text-blue-200 cursor-pointer hover:bg-amber-800">
                  <span className="flex items-center justify-end gap-1">Urea MT3 {renderSortIcon('pupukUreaMT3')}</span>
                </th>
                <th onClick={() => handleSort('pupukNpkMT3')} className="p-2 bg-amber-900/60 text-right text-emerald-200 cursor-pointer hover:bg-amber-800">
                  <span className="flex items-center justify-end gap-1">NPK MT3 {renderSortIcon('pupukNpkMT3')}</span>
                </th>
                <th onClick={() => handleSort('pupukNpkFormulaMT3')} className="p-2 bg-amber-900/60 text-right text-teal-200 cursor-pointer hover:bg-amber-800">
                  <span className="flex items-center justify-end gap-1">NPK Form MT3 {renderSortIcon('pupukNpkFormulaMT3')}</span>
                </th>
                <th onClick={() => handleSort('pupukOrganikMT3')} className="p-2 bg-amber-900/60 text-right text-amber-200 cursor-pointer hover:bg-amber-800">
                  <span className="flex items-center justify-end gap-1">Organik MT3 {renderSortIcon('pupukOrganikMT3')}</span>
                </th>
                <th onClick={() => handleSort('pupukZaMT3')} className="p-2 bg-amber-900/60 text-right text-indigo-200 cursor-pointer hover:bg-amber-800">
                  <span className="flex items-center justify-end gap-1">ZA MT3 {renderSortIcon('pupukZaMT3')}</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {paginatedRecords.length === 0 ? (
                <tr>
                  <td colSpan={36} className="p-8 text-center text-slate-400">
                    Tidak ada data yang sesuai filter pencarian.
                  </td>
                </tr>
              ) : (
                paginatedRecords.map((r, idx) => {
                  const globalIdx = (currentPage - 1) * itemsPerPage + idx + 1;
                  return (
                    <tr key={r.id || idx} className="hover:bg-slate-50 transition">
                      {/* Sticky Columns */}
                      <td className="p-2 text-center font-bold text-slate-500 bg-white sticky left-0 z-10 border-r border-slate-200">
                        {globalIdx}
                      </td>
                      <td
                        onClick={() => onSelectByNik(r.ktp)}
                        className="p-2 font-mono font-bold text-emerald-800 bg-white sticky left-10 z-10 border-r border-slate-200 cursor-pointer hover:underline"
                        title="Klik untuk lihat identitas By Name By NIK"
                      >
                        {r.ktp}
                      </td>
                      <td
                        onClick={() => onSelectByNik(r.ktp)}
                        className="p-2 font-bold text-slate-900 bg-white sticky left-[170px] z-10 border-r border-slate-200 cursor-pointer hover:text-emerald-700"
                      >
                        {r.namaPetani}
                      </td>

                      {/* General attributes */}
                      <td className="p-2 font-semibold text-emerald-900 bg-emerald-50/20">{r.kabupaten || '-'}</td>
                      <td className="p-2 font-semibold text-teal-900 bg-teal-50/20">{r.kecamatan || '-'}</td>
                      <td className="p-2 text-slate-700">{r.namaPenyuluh}</td>
                      <td className="p-2 font-mono text-slate-600">{r.kodeDesa}</td>
                      <td className="p-2 font-mono text-purple-700 font-semibold">{r.kodeKios}</td>
                      <td className="p-2 text-slate-800 font-semibold">{resolveKiosName(r.kodeKios, r.namaKios)}</td>
                      <td className="p-2 text-slate-700">{r.gapoktan}</td>
                      <td className="p-2 font-semibold text-slate-800">{r.namaPoktan}</td>
                      <td className="p-2 text-slate-600">{r.tempatLahir}</td>
                      <td className="p-2 text-slate-600">{r.tanggalLahir}</td>
                      <td className="p-2 text-slate-600">{r.namaIbuKandung}</td>
                      <td className="p-2 text-slate-600 max-w-xs truncate" title={r.alamat}>
                        {r.alamat}
                      </td>
                      <td className="p-2 font-medium text-slate-700">{r.subsektor}</td>

                      {/* MT1 */}
                      <td className="p-2 font-medium bg-emerald-50/40">{r.komoditasMT1}</td>
                      <td className="p-2 text-right font-medium bg-emerald-50/40">{formatHa(r.luasLahanMT1)}</td>
                      <td className="p-2 text-right font-bold text-blue-700 bg-emerald-50/40">{formatKg(r.pupukUreaMT1)}</td>
                      <td className="p-2 text-right font-bold text-emerald-700 bg-emerald-50/40">{formatKg(r.pupukNpkMT1)}</td>
                      <td className="p-2 text-right font-bold text-teal-700 bg-emerald-50/40">{formatKg(r.pupukNpkFormulaMT1)}</td>
                      <td className="p-2 text-right font-bold text-amber-700 bg-emerald-50/40">{formatKg(r.pupukOrganikMT1)}</td>
                      <td className="p-2 text-right font-bold text-indigo-700 bg-emerald-50/40">{formatKg(r.pupukZaMT1)}</td>

                      {/* MT2 */}
                      <td className="p-2 font-medium bg-teal-50/40">{r.komoditasMT2}</td>
                      <td className="p-2 text-right font-medium bg-teal-50/40">{formatHa(r.luasLahanMT2)}</td>
                      <td className="p-2 text-right font-bold text-blue-700 bg-teal-50/40">{formatKg(r.pupukUreaMT2)}</td>
                      <td className="p-2 text-right font-bold text-emerald-700 bg-teal-50/40">{formatKg(r.pupukNpkMT2)}</td>
                      <td className="p-2 text-right font-bold text-teal-700 bg-teal-50/40">{formatKg(r.pupukNpkFormulaMT2)}</td>
                      <td className="p-2 text-right font-bold text-amber-700 bg-teal-50/40">{formatKg(r.pupukOrganikMT2)}</td>
                      <td className="p-2 text-right font-bold text-indigo-700 bg-teal-50/40">{formatKg(r.pupukZaMT2)}</td>

                      {/* MT3 */}
                      <td className="p-2 font-medium bg-amber-50/40">{r.komoditasMT3 || '-'}</td>
                      <td className="p-2 text-right font-medium bg-amber-50/40">{formatHa(r.luasLahanMT3)}</td>
                      <td className="p-2 text-right font-bold text-blue-700 bg-amber-50/40">{formatKg(r.pupukUreaMT3)}</td>
                      <td className="p-2 text-right font-bold text-emerald-700 bg-amber-50/40">{formatKg(r.pupukNpkMT3)}</td>
                      <td className="p-2 text-right font-bold text-teal-700 bg-amber-50/40">{formatKg(r.pupukNpkFormulaMT3)}</td>
                      <td className="p-2 text-right font-bold text-amber-700 bg-amber-50/40">{formatKg(r.pupukOrganikMT3)}</td>
                      <td className="p-2 text-right font-bold text-indigo-700 bg-amber-50/40">{formatKg(r.pupukZaMT3)}</td>

                      {/* Actions */}
                      <td className="p-2 text-center bg-white sticky right-0 z-10 border-l border-slate-200">
                        <div className="flex items-center justify-center gap-1">
                          {canEdit && <button
                            onClick={() => onEdit(r)}
                            title="Edit Record"
                            className="p-1 rounded text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>}
                          {canDelete && <button
                            onClick={() => onDelete(r.id)}
                            title="Hapus Record"
                            className="p-1 rounded text-slate-500 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Table Footer with Pagination */}
        <div className="p-3 bg-slate-50 border-t border-slate-300 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <span className="text-slate-500">
            Menampilkan data ke {(currentPage - 1) * itemsPerPage + 1} -{' '}
            {Math.min(currentPage * itemsPerPage, sortedRecords.length)} dari {sortedRecords.length} record
          </span>

          <div className="flex items-center gap-1 self-end sm:self-auto">
            <button
              disabled={currentPage === 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className="p-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="px-2.5 py-0.5 font-bold text-slate-700 text-xs">
              {currentPage} / {Math.max(1, totalPages)}
            </span>
            <button
              disabled={currentPage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              className="p-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
