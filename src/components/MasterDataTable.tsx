import React, { useState, useMemo } from 'react';
import {
  TableProperties,
  Search,
  Filter,
  Plus,
  Download,
  Upload,
  Trash2,
  Edit2,
  ChevronLeft,
  ChevronRight,
  Eye,
  SlidersHorizontal,
} from 'lucide-react';
import { PetaniRecord, FarmerAggregated } from '../types/fertilizer';
import { formatKg, formatHa } from '../utils/analytics';
import { resolveKiosName } from '../utils/kiosUtils';
import { exportMasterDataToExcel } from '../utils/excelHandler';

interface MasterDataTableProps {
  records: PetaniRecord[];
  onAddNew?: () => void;
  onOpenImport?: () => void;
  onEdit: (record: PetaniRecord) => void;
  onDelete: (id: string) => void;
  onSelectByNik: (ktp: string) => void;
}

export const MasterDataTable: React.FC<MasterDataTableProps> = ({
  records,
  onAddNew,
  onOpenImport,
  onEdit,
  onDelete,
  onSelectByNik,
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
    return Array.from(new Set(records.map((r) => r.kodeDesa).filter(Boolean)));
  }, [records]);

  const kiosOptions = useMemo(() => {
    const set = new Set<string>();
    records.forEach((r) => {
      const kName = resolveKiosName(r.kodeKios, r.namaKios);
      if (kName) set.add(kName);
    });
    return Array.from(set);
  }, [records]);

  const poktanOptions = useMemo(() => {
    return Array.from(new Set(records.map((r) => r.namaPoktan).filter(Boolean)));
  }, [records]);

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

  // Pagination
  const totalPages = Math.ceil(filteredRecords.length / itemsPerPage);
  const paginatedRecords = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return filteredRecords.slice(start, start + itemsPerPage);
  }, [filteredRecords, currentPage]);

  const handleExport = () => {
    exportMasterDataToExcel(filteredRecords, 'Master_Data_e-RDKK_Pupuk_Subsidi.xlsx');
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
    <div className="space-y-4">
      {/* Top Action Header */}
      <div className="bg-white rounded-xl p-5 border border-slate-200/80 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
            <TableProperties className="w-5 h-5 text-emerald-600" />
            Master Data Petani & Alokasi Pupuk (34 Atribut)
          </h2>
          <p className="text-xs text-slate-500">
            Tabel lengkap format e-RDKK Kementerian Pertanian dengan pemisahan MT1, MT2, MT3 per komoditas dan jenis pupuk.
          </p>
        </div>

        <div className="flex items-center flex-wrap gap-2 self-start md:self-auto">
          {onOpenImport && (
            <button
              onClick={onOpenImport}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition shadow-xs cursor-pointer"
              title="Import Data Petani & Alokasi dari Excel e-RDKK"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Import Excel e-RDKK</span>
            </button>
          )}
          <button
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold transition shadow-xs cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Excel</span>
          </button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white rounded-xl p-4 border border-slate-200/80 shadow-xs space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          {/* Search bar */}
          <div className="sm:col-span-2 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
              placeholder="Cari Petani, NIK, Poktan, Kios, Wilayah..."
              className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-emerald-500"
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
              className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold focus:ring-1 focus:ring-emerald-500 truncate"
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
              className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold focus:ring-1 focus:ring-emerald-500 truncate"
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
              className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:ring-1 focus:ring-emerald-500 truncate"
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
              className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:ring-1 focus:ring-emerald-500 truncate"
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

        <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
          <div>
            Ditemukan <strong className="text-slate-800">{filteredRecords.length}</strong> record baris
            (Halaman {currentPage} dari {Math.max(1, totalPages)})
          </div>
          {(searchTerm || filterKabupaten || filterKecamatan || filterDesa || filterKios || filterPoktan || filterSubsektor) && (
            <button
              onClick={handleResetFilters}
              className="text-xs text-emerald-700 hover:text-emerald-800 font-semibold"
            >
              Reset Semua Filter
            </button>
          )}
        </div>
      </div>

      {/* Main 34-column Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto max-h-[650px] relative">
          <table className="w-full text-xs text-left border-collapse whitespace-nowrap">
            <thead className="bg-slate-800 text-slate-100 uppercase sticky top-0 z-20 shadow-xs">
              {/* Group Header Row */}
              <tr className="border-b border-slate-700 text-[10px] text-slate-300">
                <th colSpan={3} className="p-2 text-center bg-slate-900 border-r border-slate-700 sticky left-0 z-30">
                  Identitas Petani (Tetap)
                </th>
                <th colSpan={13} className="p-2 text-center bg-slate-800 border-r border-slate-700">
                  Data Wilayah, Kelembagaan & Kependudukan
                </th>
                <th colSpan={7} className="p-2 text-center bg-emerald-950 border-r border-emerald-800 text-emerald-200">
                  Musim Tanam 1 (MT1)
                </th>
                <th colSpan={7} className="p-2 text-center bg-teal-950 border-r border-teal-800 text-teal-200">
                  Musim Tanam 2 (MT2)
                </th>
                <th colSpan={7} className="p-2 text-center bg-amber-950 text-amber-200">
                  Musim Tanam 3 (MT3)
                </th>
                <th rowSpan={2} className="p-2 text-center bg-slate-900 border-l border-slate-700 sticky right-0 z-30">
                  Aksi
                </th>
              </tr>

              {/* Exact 34 Headers from user prompt */}
              <tr className="border-b border-slate-700 text-[11px] font-bold">
                {/* Sticky Left Columns */}
                <th className="p-2.5 bg-slate-900 sticky left-0 z-30 border-r border-slate-700 text-center w-10">
                  #
                </th>
                <th className="p-2.5 bg-slate-900 sticky left-10 z-30 border-r border-slate-700 min-w-[130px]">
                  KTP (NIK)
                </th>
                <th className="p-2.5 bg-slate-900 sticky left-[170px] z-30 border-r border-slate-700 min-w-[150px]">
                  Nama Petani
                </th>

                {/* Identity & Kelembagaan */}
                <th className="p-2.5 bg-emerald-950/40 text-emerald-200">Kabupaten</th>
                <th className="p-2.5 bg-teal-950/40 text-teal-200">Kecamatan</th>
                <th className="p-2.5">Nama Penyuluh</th>
                <th className="p-2.5">Kode Desa</th>
                <th className="p-2.5">Kode Kios Pengecer</th>
                <th className="p-2.5">Nama Kios Pengecer (PPTS)</th>
                <th className="p-2.5">Gapoktan</th>
                <th className="p-2.5">Nama Kelompok Tani (Poktan)</th>
                <th className="p-2.5">Tempat Lahir</th>
                <th className="p-2.5">Tanggal Lahir</th>
                <th className="p-2.5">Nama Ibu Kandung</th>
                <th className="p-2.5">Alamat</th>
                <th className="p-2.5">Subsektor</th>

                {/* MT1 */}
                <th className="p-2.5 bg-emerald-900/60">Komoditas MT1</th>
                <th className="p-2.5 bg-emerald-900/60 text-right">Luas (Ha) MT1</th>
                <th className="p-2.5 bg-emerald-900/60 text-right text-blue-200">Urea (Kg) MT1</th>
                <th className="p-2.5 bg-emerald-900/60 text-right text-emerald-200">NPK (Kg) MT1</th>
                <th className="p-2.5 bg-emerald-900/60 text-right text-teal-200">NPK Form MT1</th>
                <th className="p-2.5 bg-emerald-900/60 text-right text-amber-200">Organik MT1</th>
                <th className="p-2.5 bg-emerald-900/60 text-right text-indigo-200">ZA (Kg) MT1</th>

                {/* MT2 */}
                <th className="p-2.5 bg-teal-900/60">Komoditas MT2</th>
                <th className="p-2.5 bg-teal-900/60 text-right">Luas (Ha) MT2</th>
                <th className="p-2.5 bg-teal-900/60 text-right text-blue-200">Urea (Kg) MT2</th>
                <th className="p-2.5 bg-teal-900/60 text-right text-emerald-200">NPK (Kg) MT2</th>
                <th className="p-2.5 bg-teal-900/60 text-right text-teal-200">NPK Form MT2</th>
                <th className="p-2.5 bg-teal-900/60 text-right text-amber-200">Organik MT2</th>
                <th className="p-2.5 bg-teal-900/60 text-right text-indigo-200">ZA (Kg) MT2</th>

                {/* MT3 */}
                <th className="p-2.5 bg-amber-900/60">Komoditas MT3</th>
                <th className="p-2.5 bg-amber-900/60 text-right">Luas (Ha) MT3</th>
                <th className="p-2.5 bg-amber-900/60 text-right text-blue-200">Urea (Kg) MT3</th>
                <th className="p-2.5 bg-amber-900/60 text-right text-emerald-200">NPK (Kg) MT3</th>
                <th className="p-2.5 bg-amber-900/60 text-right text-teal-200">NPK Form MT3</th>
                <th className="p-2.5 bg-amber-900/60 text-right text-amber-200">Organik MT3</th>
                <th className="p-2.5 bg-amber-900/60 text-right text-indigo-200">ZA (Kg) MT3</th>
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
                      <td className="p-2.5 text-center font-bold text-slate-500 bg-white sticky left-0 z-10 border-r border-slate-200">
                        {globalIdx}
                      </td>
                      <td
                        onClick={() => onSelectByNik(r.ktp)}
                        className="p-2.5 font-mono font-bold text-emerald-800 bg-white sticky left-10 z-10 border-r border-slate-200 cursor-pointer hover:underline"
                        title="Klik untuk lihat identitas By Name By NIK"
                      >
                        {r.ktp}
                      </td>
                      <td
                        onClick={() => onSelectByNik(r.ktp)}
                        className="p-2.5 font-bold text-slate-900 bg-white sticky left-[170px] z-10 border-r border-slate-200 cursor-pointer hover:text-emerald-700"
                      >
                        {r.namaPetani}
                      </td>

                      {/* General attributes */}
                      <td className="p-2.5 font-semibold text-emerald-900 bg-emerald-50/20">{r.kabupaten || '-'}</td>
                      <td className="p-2.5 font-semibold text-teal-900 bg-teal-50/20">{r.kecamatan || '-'}</td>
                      <td className="p-2.5 text-slate-700">{r.namaPenyuluh}</td>
                      <td className="p-2.5 font-mono text-slate-600">{r.kodeDesa}</td>
                      <td className="p-2.5 font-mono text-purple-700 font-semibold">{r.kodeKios}</td>
                      <td className="p-2.5 text-slate-800 font-semibold">{resolveKiosName(r.kodeKios, r.namaKios)}</td>
                      <td className="p-2.5 text-slate-700">{r.gapoktan}</td>
                      <td className="p-2.5 font-semibold text-slate-800">{r.namaPoktan}</td>
                      <td className="p-2.5 text-slate-600">{r.tempatLahir}</td>
                      <td className="p-2.5 text-slate-600">{r.tanggalLahir}</td>
                      <td className="p-2.5 text-slate-600">{r.namaIbuKandung}</td>
                      <td className="p-2.5 text-slate-600 max-w-xs truncate" title={r.alamat}>
                        {r.alamat}
                      </td>
                      <td className="p-2.5 font-medium text-slate-700">{r.subsektor}</td>

                      {/* MT1 */}
                      <td className="p-2.5 font-medium bg-emerald-50/40">{r.komoditasMT1}</td>
                      <td className="p-2.5 text-right font-medium bg-emerald-50/40">{formatHa(r.luasLahanMT1)}</td>
                      <td className="p-2.5 text-right font-bold text-blue-700 bg-emerald-50/40">{formatKg(r.pupukUreaMT1)}</td>
                      <td className="p-2.5 text-right font-bold text-emerald-700 bg-emerald-50/40">{formatKg(r.pupukNpkMT1)}</td>
                      <td className="p-2.5 text-right font-bold text-teal-700 bg-emerald-50/40">{formatKg(r.pupukNpkFormulaMT1)}</td>
                      <td className="p-2.5 text-right font-bold text-amber-700 bg-emerald-50/40">{formatKg(r.pupukOrganikMT1)}</td>
                      <td className="p-2.5 text-right font-bold text-indigo-700 bg-emerald-50/40">{formatKg(r.pupukZaMT1)}</td>

                      {/* MT2 */}
                      <td className="p-2.5 font-medium bg-teal-50/40">{r.komoditasMT2}</td>
                      <td className="p-2.5 text-right font-medium bg-teal-50/40">{formatHa(r.luasLahanMT2)}</td>
                      <td className="p-2.5 text-right font-bold text-blue-700 bg-teal-50/40">{formatKg(r.pupukUreaMT2)}</td>
                      <td className="p-2.5 text-right font-bold text-emerald-700 bg-teal-50/40">{formatKg(r.pupukNpkMT2)}</td>
                      <td className="p-2.5 text-right font-bold text-teal-700 bg-teal-50/40">{formatKg(r.pupukNpkFormulaMT2)}</td>
                      <td className="p-2.5 text-right font-bold text-amber-700 bg-teal-50/40">{formatKg(r.pupukOrganikMT2)}</td>
                      <td className="p-2.5 text-right font-bold text-indigo-700 bg-teal-50/40">{formatKg(r.pupukZaMT2)}</td>

                      {/* MT3 */}
                      <td className="p-2.5 font-medium bg-amber-50/40">{r.komoditasMT3 || '-'}</td>
                      <td className="p-2.5 text-right font-medium bg-amber-50/40">{formatHa(r.luasLahanMT3)}</td>
                      <td className="p-2.5 text-right font-bold text-blue-700 bg-amber-50/40">{formatKg(r.pupukUreaMT3)}</td>
                      <td className="p-2.5 text-right font-bold text-emerald-700 bg-amber-50/40">{formatKg(r.pupukNpkMT3)}</td>
                      <td className="p-2.5 text-right font-bold text-teal-700 bg-amber-50/40">{formatKg(r.pupukNpkFormulaMT3)}</td>
                      <td className="p-2.5 text-right font-bold text-amber-700 bg-amber-50/40">{formatKg(r.pupukOrganikMT3)}</td>
                      <td className="p-2.5 text-right font-bold text-indigo-700 bg-amber-50/40">{formatKg(r.pupukZaMT3)}</td>

                      {/* Actions */}
                      <td className="p-2.5 text-center bg-white sticky right-0 z-10 border-l border-slate-200">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            onClick={() => onEdit(r)}
                            title="Edit Record"
                            className="p-1 rounded text-slate-500 hover:text-emerald-700 hover:bg-emerald-50"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => onDelete(r.id)}
                            title="Hapus Record"
                            className="p-1 rounded text-slate-500 hover:text-rose-700 hover:bg-rose-50"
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

        {/* Table Footer with Pagination */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <span className="text-slate-500">
            Menampilkan data ke {(currentPage - 1) * itemsPerPage + 1} -{' '}
            {Math.min(currentPage * itemsPerPage, filteredRecords.length)} dari {filteredRecords.length} record
          </span>

          <div className="flex items-center gap-1 self-end sm:self-auto">
            <button
              disabled={currentPage === 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-3 py-1 font-bold text-slate-700">
              {currentPage} / {Math.max(1, totalPages)}
            </span>
            <button
              disabled={currentPage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
