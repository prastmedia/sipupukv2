import React, { useState, useMemo, useRef } from 'react';
import {
  CreditCard,
  Smartphone,
  Search,
  Filter,
  Download,
  Upload,
  Plus,
  Trash2,
  Edit2,
  FileSpreadsheet,
  CheckCircle2,
  Clock,
  AlertCircle,
  Building2,
  MapPin,
  RefreshCw,
  ShoppingBag,
  Layers,
  ChevronLeft,
  ChevronRight,
  CheckSquare,
  Square,
  Calendar,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';
import {
  TransaksiKartuTani,
  TransaksiIpubers,
  TransaksiSubTab,
} from '../types/transaksi';
import {
  exportTransaksiKartuTaniToExcel,
  exportTransaksiIpubersToExcel,
  downloadTemplateKartuTani,
  downloadTemplateIpubers,
  parseExcelTransaksiKartuTani,
  parseExcelTransaksiIpubers,
  BULAN_LIST,
  getBulanFromDate,
} from '../utils/transaksiStorage';
import { ModalTransaksiKartuTani } from './ModalTransaksiKartuTani';
import { ModalTransaksiIpubers } from './ModalTransaksiIpubers';
import { ModalImportTransaksi } from './ModalImportTransaksi';
import { ModalHapusMasal } from './ModalHapusMasal';
import { resolveKiosName } from '../utils/kiosUtils';
import { resolvePoktanName, getResolvedNamaDesa } from '../utils/poktanUtils';
import { PetaniRecord } from '../types/fertilizer';

interface TransaksiPetaniViewProps {
  activeSubTab: TransaksiSubTab;
  onSubTabChange: (tab: TransaksiSubTab) => void;
  kartuTaniRecords: TransaksiKartuTani[];
  ipubersRecords: TransaksiIpubers[];
  onSaveKartuTani: (record: TransaksiKartuTani) => void;
  onDeleteKartuTani: (id: string) => void;
  onDeleteBulkKartuTani?: (ids: string[]) => void;
  onImportKartuTani: (
    records: TransaksiKartuTani[],
    mode?: 'upsert' | 'replace_scope' | 'replace_all',
    onProgress?: (processed: number, total: number, phase: string) => void
  ) => void | Promise<void>;
  onSaveIpubers: (record: TransaksiIpubers) => void;
  onDeleteIpubers: (id: string) => void;
  onDeleteBulkIpubers?: (ids: string[]) => void;
  onImportIpubers: (
    records: TransaksiIpubers[],
    mode?: 'upsert' | 'replace_scope' | 'replace_all',
    onProgress?: (processed: number, total: number, phase: string) => void
  ) => void | Promise<void>;
  showToast: (msg: string) => void;
  kabupatenList: string[];
  kecamatanList: string[];
  masterRecords?: PetaniRecord[];
}

export const TransaksiPetaniView: React.FC<TransaksiPetaniViewProps> = ({
  activeSubTab,
  onSubTabChange,
  kartuTaniRecords,
  ipubersRecords,
  onSaveKartuTani,
  onDeleteKartuTani,
  onDeleteBulkKartuTani,
  onImportKartuTani,
  onSaveIpubers,
  onDeleteIpubers,
  onDeleteBulkIpubers,
  onImportIpubers,
  showToast,
  kabupatenList,
  kecamatanList,
  masterRecords = [],
}) => {
  // Search & Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [filterKabupaten, setFilterKabupaten] = useState('');
  const [filterKecamatan, setFilterKecamatan] = useState('');
  const [filterDesa, setFilterDesa] = useState('');
  const [filterPoktan, setFilterPoktan] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterBulan, setFilterBulan] = useState('');

  // Bulk Selection States
  const [selectedKartuTaniIds, setSelectedKartuTaniIds] = useState<Set<string>>(new Set());
  const [selectedIpubersIds, setSelectedIpubersIds] = useState<Set<string>>(new Set());

  const activeExportFilterText = [
    filterKabupaten && `Kabupaten: ${filterKabupaten}`,
    filterKecamatan && `Kecamatan: ${filterKecamatan}`,
    filterDesa && `Desa: ${filterDesa}`,
    filterPoktan && `Poktan: ${filterPoktan}`,
    filterStatus && `Status: ${filterStatus}`,
    filterBulan && `Bulan: ${filterBulan}`,
    searchTerm && `Pencarian: "${searchTerm}"`,
  ].filter(Boolean).join(' | ') || 'Semua Data';
 
  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(15);

  // Modal States for Add / Edit
  const [isModalKartuTaniOpen, setIsModalKartuTaniOpen] = useState(false);
  const [editingKartuTani, setEditingKartuTani] = useState<TransaksiKartuTani | null>(null);

  const [isModalIpubersOpen, setIsModalIpubersOpen] = useState(false);
  const [editingIpubers, setEditingIpubers] = useState<TransaksiIpubers | null>(null);

  // Modal State for Import & Overwrite
  const [importModalState, setImportModalState] = useState<{
    isOpen: boolean;
    type: TransaksiSubTab;
    fileName: string;
    parsedKartuTani: TransaksiKartuTani[];
    parsedIpubers: TransaksiIpubers[];
  }>({
    isOpen: false,
    type: 'kartu_tani',
    fileName: '',
    parsedKartuTani: [],
    parsedIpubers: [],
  });

  // Modal State for Bulk Delete Confirmation
  const [deleteModalState, setDeleteModalState] = useState<{
    isOpen: boolean;
    count: number;
    description: string;
    onConfirm: () => void;
  }>({
    isOpen: false,
    count: 0,
    description: '',
    onConfirm: () => {},
  });

  // File Input Refs for Import
  const fileInputKartuTaniRef = useRef<HTMLInputElement>(null);
  const fileInputIpubersRef = useRef<HTMLInputElement>(null);

  // Distinct Desa list for filter dropdown
  const desaOptions = useMemo(() => {
    const set = new Set<string>();
    const fKab = filterKabupaten.toLowerCase();
    const fKec = filterKecamatan.toLowerCase();

    const checkRecord = (rec: { kabupaten?: string; kecamatan?: string; desa?: string; kodeDesa?: string }) => {
      if (fKab && rec.kabupaten && rec.kabupaten.toLowerCase() !== fKab) return;
      if (fKec && rec.kecamatan && rec.kecamatan.toLowerCase() !== fKec) return;
      const dName = (rec.desa || '').trim();
      if (dName && dName !== '-') set.add(dName);
      const kDesa = (rec.kodeDesa || '').trim();
      if (kDesa && kDesa !== '-') {
        const resolved = getResolvedNamaDesa(kDesa, rec.kabupaten, rec.kecamatan);
        if (resolved && resolved !== '-') set.add(resolved);
        else set.add(kDesa);
      }
    };

    if (masterRecords) {
      for (let i = 0; i < masterRecords.length; i++) checkRecord(masterRecords[i]);
    }
    for (let i = 0; i < kartuTaniRecords.length; i++) checkRecord(kartuTaniRecords[i]);
    for (let i = 0; i < ipubersRecords.length; i++) checkRecord(ipubersRecords[i]);

    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [masterRecords, kartuTaniRecords, ipubersRecords, filterKabupaten, filterKecamatan]);

  // Distinct Poktan list from Master e-RDKK & Transaksi for filter dropdown (dynamically filtered by Desa)
  const poktanOptions = useMemo(() => {
    const set = new Set<string>();
    const fKab = filterKabupaten.toLowerCase();
    const fKec = filterKecamatan.toLowerCase();
    const fDes = filterDesa.toLowerCase();

    const matchDesa = (rec: { kabupaten?: string; kecamatan?: string; desa?: string; kodeDesa?: string }) => {
      if (fKab && rec.kabupaten && rec.kabupaten.toLowerCase() !== fKab) return false;
      if (fKec && rec.kecamatan && rec.kecamatan.toLowerCase() !== fKec) return false;
      if (!fDes) return true;
      const dName = (rec.desa || '').trim().toLowerCase();
      const kDesa = (rec.kodeDesa || '').trim().toLowerCase();
      const resolved = getResolvedNamaDesa(rec.kodeDesa, rec.kabupaten, rec.kecamatan).toLowerCase();
      return dName === fDes || kDesa === fDes || resolved === fDes || dName.includes(fDes) || resolved.includes(fDes);
    };

    if (masterRecords) {
      for (let i = 0; i < masterRecords.length; i++) {
        const r = masterRecords[i];
        if (matchDesa(r)) {
          const p = r.namaPoktan;
          if (p && p.trim()) set.add(p.trim());
        }
      }
    }
    for (let i = 0; i < kartuTaniRecords.length; i++) {
      const r = kartuTaniRecords[i];
      if (matchDesa(r)) {
        const p = r.poktan;
        if (p && p !== '-' && p.trim()) set.add(p.trim());
      }
    }
    for (let i = 0; i < ipubersRecords.length; i++) {
      const r = ipubersRecords[i];
      if (matchDesa(r)) {
        const p = r.poktan;
        if (p && p !== '-' && p.trim()) set.add(p.trim());
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [masterRecords, kartuTaniRecords, ipubersRecords, filterKabupaten, filterKecamatan, filterDesa]);

  // Filtered Transaksi Kartu Tani (short-circuits when no filters active; evaluates cheap filters first)
  const filteredKartuTani = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const fKab = filterKabupaten.toLowerCase();
    const fKec = filterKecamatan.toLowerCase();
    const fDes = filterDesa.toLowerCase();
    const fPok = filterPoktan.toLowerCase();
    const fSt = filterStatus.toLowerCase();
    const fBln = filterBulan.toLowerCase();

    if (!q && !fKab && !fKec && !fDes && !fPok && !fSt && !fBln) {
      return kartuTaniRecords;
    }

    return kartuTaniRecords.filter((r) => {
      if (fKab && r.kabupaten.toLowerCase() !== fKab) return false;
      if (fKec && r.kecamatan.toLowerCase() !== fKec) return false;
      if (fDes) {
        const dName = (r.desa || '').toLowerCase();
        const kDesa = (r.kodeDesa || '').toLowerCase();
        const resolved = getResolvedNamaDesa(r.kodeDesa, r.kabupaten, r.kecamatan).toLowerCase();
        const matchDes = dName === fDes || kDesa === fDes || resolved === fDes || dName.includes(fDes) || resolved.includes(fDes);
        if (!matchDes) return false;
      }
      if (fSt && r.status.toLowerCase() !== fSt) return false;
      if (fBln) {
        const rMonth = (r.bulan || getBulanFromDate(r.tglTebus)).toLowerCase();
        if (rMonth !== fBln) return false;
      }

      if (fPok) {
        const resolvedPoktan = resolvePoktanName(r.nik, r.namaPetani, r.poktan, masterRecords, {
          namaKios: r.namaKios,
          kodeKios: r.kodeKios,
          kecamatan: r.kecamatan,
          kabupaten: r.kabupaten,
          desa: r.desa,
          kodeDesa: r.kodeDesa,
          transactedFertilizers: {
            urea: Number(r.urea) || 0,
            npk: Number(r.npk) || 0,
            za: Number(r.za) || 0,
            sp36: Number(r.sp36) || 0,
            organik: Number(r.organik) || 0,
            organikCair: Number(r.organikCair) || 0,
            npkFormula: Number(r.npkFormula) || 0,
          },
        });
        if (resolvedPoktan.toLowerCase() !== fPok) return false;
      }

      if (q) {
        if (
          r.nik.includes(q) ||
          r.namaPetani.toLowerCase().includes(q) ||
          r.namaKios.toLowerCase().includes(q) ||
          r.kodeKios.toLowerCase().includes(q) ||
          r.kabupaten.toLowerCase().includes(q) ||
          r.kecamatan.toLowerCase().includes(q)
        ) {
          return true;
        }
        const resolvedPoktan = resolvePoktanName(r.nik, r.namaPetani, r.poktan, masterRecords, {
          namaKios: r.namaKios,
          kodeKios: r.kodeKios,
          kecamatan: r.kecamatan,
          kabupaten: r.kabupaten,
          desa: r.desa,
          kodeDesa: r.kodeDesa,
          transactedFertilizers: {
            urea: Number(r.urea) || 0,
            npk: Number(r.npk) || 0,
            za: Number(r.za) || 0,
            sp36: Number(r.sp36) || 0,
            organik: Number(r.organik) || 0,
            organikCair: Number(r.organikCair) || 0,
            npkFormula: Number(r.npkFormula) || 0,
          },
        });
        return resolvedPoktan.toLowerCase().includes(q);
      }

      return true;
    });
  }, [
    kartuTaniRecords,
    searchTerm,
    filterKabupaten,
    filterKecamatan,
    filterDesa,
    filterPoktan,
    filterStatus,
    filterBulan,
    masterRecords,
  ]);

  // Filtered Transaksi i-Pubers (short-circuits when no filters active; evaluates cheap filters first)
  const filteredIpubers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const fKab = filterKabupaten.toLowerCase();
    const fKec = filterKecamatan.toLowerCase();
    const fDes = filterDesa.toLowerCase();
    const fPok = filterPoktan.toLowerCase();
    const fSt = filterStatus.toLowerCase();
    const fBln = filterBulan.toLowerCase();

    if (!q && !fKab && !fKec && !fDes && !fPok && !fSt && !fBln) {
      return ipubersRecords;
    }

    return ipubersRecords.filter((r) => {
      if (fKab && r.kabupaten.toLowerCase() !== fKab) return false;
      if (fKec && r.kecamatan.toLowerCase() !== fKec) return false;
      if (fDes) {
        const dName = (r.desa || '').toLowerCase();
        const kDesa = (r.kodeDesa || '').toLowerCase();
        const resolved = getResolvedNamaDesa(r.kodeDesa, r.kabupaten, r.kecamatan).toLowerCase();
        const matchDes = dName === fDes || kDesa === fDes || resolved === fDes || dName.includes(fDes) || resolved.includes(fDes);
        if (!matchDes) return false;
      }
      if (fSt && r.status.toLowerCase() !== fSt) return false;
      if (fBln) {
        const rMonth = (r.bulan || getBulanFromDate(r.tglTebus)).toLowerCase();
        if (rMonth !== fBln) return false;
      }

      if (fPok) {
        const resolvedPoktan = resolvePoktanName(r.nik, r.namaPetani, r.poktan, masterRecords, {
          namaKios: r.namaKios,
          kodeKios: r.kodeKios,
          kecamatan: r.kecamatan,
          kabupaten: r.kabupaten,
          desa: r.desa,
          kodeDesa: r.kodeDesa,
          komoditas: r.komoditas,
          transactedFertilizers: {
            urea: Number(r.urea) || 0,
            npk: Number(r.npk) || 0,
            za: Number(r.za) || 0,
            sp36: Number(r.sp36) || 0,
            organik: Number(r.organik) || 0,
            organikCair: Number(r.organikCair) || 0,
            npkFormula: Number(r.npkFormula) || 0,
          },
        });
        if (resolvedPoktan.toLowerCase() !== fPok) return false;
      }

      if (q) {
        if (
          r.nik.includes(q) ||
          r.namaPetani.toLowerCase().includes(q) ||
          r.noTransaksi.toLowerCase().includes(q) ||
          r.namaKios.toLowerCase().includes(q) ||
          r.kodeKios.toLowerCase().includes(q) ||
          r.komoditas.toLowerCase().includes(q) ||
          r.kabupaten.toLowerCase().includes(q) ||
          r.kecamatan.toLowerCase().includes(q)
        ) {
          return true;
        }
        const resolvedPoktan = resolvePoktanName(r.nik, r.namaPetani, r.poktan, masterRecords, {
          namaKios: r.namaKios,
          kodeKios: r.kodeKios,
          kecamatan: r.kecamatan,
          kabupaten: r.kabupaten,
          desa: r.desa,
          kodeDesa: r.kodeDesa,
          komoditas: r.komoditas,
          transactedFertilizers: {
            urea: Number(r.urea) || 0,
            npk: Number(r.npk) || 0,
            za: Number(r.za) || 0,
            sp36: Number(r.sp36) || 0,
            organik: Number(r.organik) || 0,
            organikCair: Number(r.organikCair) || 0,
            npkFormula: Number(r.npkFormula) || 0,
          },
        });
        return resolvedPoktan.toLowerCase().includes(q);
      }

      return true;
    });
  }, [
    ipubersRecords,
    searchTerm,
    filterKabupaten,
    filterKecamatan,
    filterDesa,
    filterPoktan,
    filterStatus,
    filterBulan,
    masterRecords,
  ]);

  // Sorting State
  const [sortKey, setSortKey] = useState<string>('tglTebus');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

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
      <ArrowUp className="w-3 h-3 text-emerald-600 inline-block ml-1" />
    ) : (
      <ArrowDown className="w-3 h-3 text-emerald-600 inline-block ml-1" />
    );
  };

  // Sorted Transaksi Kartu Tani
  const sortedKartuTani = useMemo(() => {
    const list = [...filteredKartuTani];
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
  }, [filteredKartuTani, sortKey, sortDir]);

  // Sorted Transaksi i-Pubers
  const sortedIpubers = useMemo(() => {
    const list = [...filteredIpubers];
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
  }, [filteredIpubers, sortKey, sortDir]);

  // Active selections
  const currentSelectedSet = activeSubTab === 'kartu_tani' ? selectedKartuTaniIds : selectedIpubersIds;
  const setCurrentSelectedSet = activeSubTab === 'kartu_tani' ? setSelectedKartuTaniIds : setSelectedIpubersIds;
  const currentFilteredList = activeSubTab === 'kartu_tani' ? sortedKartuTani : sortedIpubers;
  const selectedCount = currentSelectedSet.size;

  // Pagination slicing
  const activeRecordsCount =
    activeSubTab === 'kartu_tani' ? sortedKartuTani.length : sortedIpubers.length;
  const totalPages = Math.max(1, Math.ceil(activeRecordsCount / itemsPerPage));

  const paginatedKartuTani = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return sortedKartuTani.slice(start, start + itemsPerPage);
  }, [sortedKartuTani, currentPage, itemsPerPage]);

  const paginatedIpubers = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return sortedIpubers.slice(start, start + itemsPerPage);
  }, [sortedIpubers, currentPage, itemsPerPage]);

  // Full filtered + sorted transaction rows for PDF export, independent of pagination.
  const kartuTaniPdfRows = useMemo(() => [
    ['No', 'Kabupaten', 'Kecamatan', 'Kode Kios', 'Nama Kios (PPTS)', 'Nama Poktan', 'NIK', 'Nama Petani', 'Bulan', 'Urea', 'NPK', 'SP36', 'ZA', 'NPK Formula', 'Organik', 'Organik Cair', 'Tgl Tebus', 'Tgl Input', 'Status'],
    ...sortedKartuTani.map((r, index) => [
      index + 1, r.kabupaten, r.kecamatan, r.kodeKios, resolveKiosName(r.kodeKios, r.namaKios),
      resolvePoktanName(r.nik, r.namaPetani, r.poktan, masterRecords, {
        namaKios: r.namaKios, kodeKios: r.kodeKios, kecamatan: r.kecamatan,
        kabupaten: r.kabupaten, desa: r.desa, kodeDesa: r.kodeDesa,
      }),
      r.nik, r.namaPetani, r.bulan || getBulanFromDate(r.tglTebus),
      r.urea || 0, r.npk || 0, r.sp36 || 0, r.za || 0, r.npkFormula || 0,
      r.organik || 0, r.organikCair || 0, r.tglTebus, r.tglInput, r.status,
    ]),
  ], [sortedKartuTani, masterRecords]);

  const ipubersPdfRows = useMemo(() => [
    ['No', 'Kabupaten', 'Kecamatan', 'No Transaksi', 'Kode Kios', 'Nama Kios (PPTS)', 'Nama Poktan', 'NIK', 'Nama Petani', 'Komoditas', 'Bulan', 'Urea', 'NPK', 'SP36', 'ZA', 'NPK Formula', 'Organik', 'Organik Cair', 'Tgl Tebus', 'Tgl Input', 'Status'],
    ...sortedIpubers.map((r, index) => [
      index + 1, r.kabupaten, r.kecamatan, r.noTransaksi, r.kodeKios, resolveKiosName(r.kodeKios, r.namaKios),
      resolvePoktanName(r.nik, r.namaPetani, r.poktan, masterRecords, {
        namaKios: r.namaKios, kodeKios: r.kodeKios, kecamatan: r.kecamatan,
        kabupaten: r.kabupaten, desa: r.desa, kodeDesa: r.kodeDesa,
      }),
      r.nik, r.namaPetani, r.komoditas, r.bulan || getBulanFromDate(r.tglTebus),
      r.urea || 0, r.npk || 0, r.sp36 || 0, r.za || 0, r.npkFormula || 0,
      r.organik || 0, r.organikCair || 0, r.tglTebus, r.tglInput, r.status,
    ]),
  ], [sortedIpubers, masterRecords]);

  // Selection toggle helpers
  const handleToggleSelectRow = (id: string) => {
    setCurrentSelectedSet((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const currentVisibleList = activeSubTab === 'kartu_tani' ? paginatedKartuTani : paginatedIpubers;
  const isAllVisibleSelected =
    currentVisibleList.length > 0 && currentVisibleList.every((r) => currentSelectedSet.has(r.id));

  const handleToggleSelectAllVisible = () => {
    setCurrentSelectedSet((prev) => {
      const next = new Set(prev);
      if (isAllVisibleSelected) {
        currentVisibleList.forEach((r) => next.delete(r.id));
      } else {
        currentVisibleList.forEach((r) => next.add(r.id));
      }
      return next;
    });
  };

  const handleSelectAllFiltered = () => {
    setCurrentSelectedSet(new Set(currentFilteredList.map((r) => r.id)));
  };

  const handleClearSelection = () => {
    setCurrentSelectedSet(new Set());
  };

  // Bulk Deletion Triggers
  const handleTriggerBulkDeleteSelected = () => {
    if (selectedCount === 0) return;
    const idsToDelete = Array.from(currentSelectedSet);
    setDeleteModalState({
      isOpen: true,
      count: idsToDelete.length,
      description: `Anda akan menghapus ${idsToDelete.length} data transaksi yang telah dipilih dari database.`,
      onConfirm: () => {
        if (activeSubTab === 'kartu_tani') {
          if (onDeleteBulkKartuTani) {
            onDeleteBulkKartuTani(idsToDelete);
          } else {
            idsToDelete.forEach((id) => onDeleteKartuTani(id));
          }
        } else {
          if (onDeleteBulkIpubers) {
            onDeleteBulkIpubers(idsToDelete);
          } else {
            idsToDelete.forEach((id) => onDeleteIpubers(id));
          }
        }
        handleClearSelection();
      },
    });
  };

  const handleTriggerBulkDeleteFiltered = () => {
    if (currentFilteredList.length === 0) return;
    const idsToDelete = currentFilteredList.map((r) => r.id);
    setDeleteModalState({
      isOpen: true,
      count: idsToDelete.length,
      description: `Anda akan menghapus SEMUA ${idsToDelete.length} data transaksi hasil filter saat ini dari database.`,
      onConfirm: () => {
        if (activeSubTab === 'kartu_tani') {
          if (onDeleteBulkKartuTani) {
            onDeleteBulkKartuTani(idsToDelete);
          } else {
            idsToDelete.forEach((id) => onDeleteKartuTani(id));
          }
        } else {
          if (onDeleteBulkIpubers) {
            onDeleteBulkIpubers(idsToDelete);
          } else {
            idsToDelete.forEach((id) => onDeleteIpubers(id));
          }
        }
        handleClearSelection();
      },
    });
  };

  // KPI Statistics (single-pass O(N) calculation for 100,000+ rows)
  const statsKartuTani = useMemo(() => {
    let totalUrea = 0;
    let totalNpk = 0;
    let totalOrganik = 0;
    let berhasilCount = 0;
    const nikSet = new Set<string>();

    for (let i = 0; i < kartuTaniRecords.length; i++) {
      const r = kartuTaniRecords[i];
      totalUrea += r.urea || 0;
      totalNpk += r.npk || 0;
      totalOrganik += r.organik || 0;
      if (r.nik) nikSet.add(r.nik);
      if (r.status && r.status.toLowerCase() === 'berhasil') berhasilCount++;
    }
    return { totalUrea, totalNpk, totalOrganik, uniquePetani: nikSet.size, berhasilCount };
  }, [kartuTaniRecords]);

  const statsIpubers = useMemo(() => {
    let totalUrea = 0;
    let totalNpk = 0;
    let totalOrganik = 0;
    let tersalurkanCount = 0;
    const nikSet = new Set<string>();

    for (let i = 0; i < ipubersRecords.length; i++) {
      const r = ipubersRecords[i];
      totalUrea += r.urea || 0;
      totalNpk += r.npk || 0;
      totalOrganik += r.organik || 0;
      if (r.nik) nikSet.add(r.nik);
      if (r.status && r.status.toLowerCase() === 'tersalurkan') tersalurkanCount++;
    }
    return { totalUrea, totalNpk, totalOrganik, uniquePetani: nikSet.size, tersalurkanCount };
  }, [ipubersRecords]);

  // Import Handlers (opens confirmation modal with stats & preview)
  const handleImportKartuTaniFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = await parseExcelTransaksiKartuTani(file);
      if (!parsed || parsed.length === 0) {
        alert('File Excel tidak memiliki data transaksi valid.');
        return;
      }
      setImportModalState({
        isOpen: true,
        type: 'kartu_tani',
        fileName: file.name,
        parsedKartuTani: parsed,
        parsedIpubers: [],
      });
    } catch (err: any) {
      alert(err.message || 'Gagal membaca file Excel Transaksi Kartu Tani.');
    } finally {
      if (fileInputKartuTaniRef.current) fileInputKartuTaniRef.current.value = '';
    }
  };

  const handleImportIpubersFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = await parseExcelTransaksiIpubers(file);
      if (!parsed || parsed.length === 0) {
        alert('File Excel tidak memiliki data transaksi valid.');
        return;
      }
      setImportModalState({
        isOpen: true,
        type: 'ipubers',
        fileName: file.name,
        parsedKartuTani: [],
        parsedIpubers: parsed,
      });
    } catch (err: any) {
      alert(err.message || 'Gagal membaca file Excel Transaksi i-Pubers.');
    } finally {
      if (fileInputIpubersRef.current) fileInputIpubersRef.current.value = '';
    }
  };

  const handleConfirmKartuTaniImport = async (
    records: TransaksiKartuTani[],
    mode: 'upsert' | 'replace_scope' | 'replace_all',
    onProgress?: (processed: number, total: number, phase: string) => void
  ) => {
    await onImportKartuTani(records, mode, onProgress);
    showToast(`Berhasil mengimpor ${records.length.toLocaleString('id-ID')} data Transaksi Kartu Tani!`);
  };

  const handleConfirmIpubersImport = async (
    records: TransaksiIpubers[],
    mode: 'upsert' | 'replace_scope' | 'replace_all',
    onProgress?: (processed: number, total: number, phase: string) => void
  ) => {
    await onImportIpubers(records, mode, onProgress);
    showToast(`Berhasil mengimpor ${records.length.toLocaleString('id-ID')} data Transaksi i-Pubers!`);
  };

  return (
    <div className="sipupuk-module sipupuk-transaksi-module space-y-6">
      {/* Hidden File Inputs for Import */}
      <input
        type="file"
        ref={fileInputKartuTaniRef}
        onChange={handleImportKartuTaniFile}
        accept=".xlsx,.xls,.csv"
        className="hidden"
      />
      <input
        type="file"
        ref={fileInputIpubersRef}
        onChange={handleImportIpubersFile}
        accept=".xlsx,.xls,.csv"
        className="hidden"
      />

      {/* Top Banner & Submenu Selector (Compact with Top Border Accent) */}
      <div className="bg-white rounded-xl p-3.5 text-slate-800 border border-slate-200 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-[10px] font-bold text-sky-700 uppercase tracking-wider">
              <ShoppingBag className="w-3.5 h-3.5 text-blue-300" />
              <span>Menu Transaksi Petani</span>
              <span>&bull;</span>
              <span className="text-slate-500">Penebusan Pupuk Bersubsidi</span>
            </div>
            <h2 className="text-sm sm:text-base font-black text-slate-900 tracking-tight">
              {activeSubTab === 'kartu_tani'
                ? 'Transaksi Kartu Tani'
                : 'Transaksi i-Pubers (Kementan & Admin PUD)'}
            </h2>
          </div>

          {/* Submenu Pills */}
          <div className="sipupuk-subtabs shrink-0">
            <button
              onClick={() => {
                onSubTabChange('kartu_tani');
                setCurrentPage(1);
              }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                activeSubTab === 'kartu_tani'
                  ? 'bg-sky-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white'
              }`}
            >
              <CreditCard className="w-3.5 h-3.5" />
              <span>Kartu Tani</span>
              <span className="ml-1 px-1.5 py-0.2 rounded bg-black/40 text-[10px] font-mono">
                {kartuTaniRecords.length}
              </span>
            </button>

            <button
              onClick={() => {
                onSubTabChange('ipubers');
                setCurrentPage(1);
              }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                activeSubTab === 'ipubers'
                  ? 'bg-sky-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white'
              }`}
            >
              <Smartphone className="w-4 h-4" />
              <span>i-Pubers</span>
              <span className="ml-1 px-1.5 py-0.5 rounded-md bg-black/30 text-[10px] font-mono">
                {ipubersRecords.length}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* KPI Stats Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-xs">
          <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
            Total Transaksi
          </div>
          <div className="text-2xl font-black text-slate-900 mt-1">
            {activeSubTab === 'kartu_tani' ? kartuTaniRecords.length : ipubersRecords.length}
          </div>
          <div className="text-[11px] text-emerald-600 font-semibold mt-1 flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>
              {activeSubTab === 'kartu_tani'
                ? `${statsKartuTani.berhasilCount} Berhasil`
                : `${statsIpubers.tersalurkanCount} Tersalurkan`}
            </span>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-xs">
          <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
            Petani Terlayani (NIK)
          </div>
          <div className="text-2xl font-black text-slate-900 mt-1">
            {activeSubTab === 'kartu_tani' ? statsKartuTani.uniquePetani : statsIpubers.uniquePetani}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Petani unik terverifikasi</div>
        </div>

        <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-xs">
          <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
            Total Urea Ditebus
          </div>
          <div className="text-2xl font-black text-emerald-700 mt-1 font-mono">
            {activeSubTab === 'kartu_tani'
              ? statsKartuTani.totalUrea.toLocaleString('id-ID')
              : statsIpubers.totalUrea.toLocaleString('id-ID')}{' '}
            <span className="text-xs font-sans text-slate-500">Kg</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Subsidi Urea terdistribusi</div>
        </div>

        <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-xs">
          <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
            Total NPK Ditebus
          </div>
          <div className="text-2xl font-black text-teal-700 mt-1 font-mono">
            {activeSubTab === 'kartu_tani'
              ? statsKartuTani.totalNpk.toLocaleString('id-ID')
              : statsIpubers.totalNpk.toLocaleString('id-ID')}{' '}
            <span className="text-xs font-sans text-slate-500">Kg</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">NPK Phonska terdistribusi</div>
        </div>
      </div>

      {/* Main Table Container */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        {/* Toolbar: Search, Filters & Actions */}
        <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50/70 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          {/* Search & Filters */}
          <div className="flex flex-wrap items-center gap-2.5 flex-1">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder={
                  activeSubTab === 'kartu_tani'
                    ? 'Cari Petani, NIK, Kios, Wilayah...'
                    : 'Cari No Transaksi, Petani, NIK, Poktan, Kios...'
                }
                className="w-full pl-9 pr-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            {/* Filter Kabupaten */}
            <select
              value={filterKabupaten}
              onChange={(e) => {
                setFilterKabupaten(e.target.value);
                setFilterKecamatan('');
                setFilterDesa('');
                setFilterPoktan('');
                setCurrentPage(1);
              }}
              className="bg-white border border-slate-300 text-slate-700 text-xs font-bold rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value="">Semua Kabupaten</option>
              {kabupatenList.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>

            {/* Filter Kecamatan */}
            {kecamatanList.length > 0 && (
              <select
                value={filterKecamatan}
                onChange={(e) => {
                  setFilterKecamatan(e.target.value);
                  setFilterDesa('');
                  setFilterPoktan('');
                  setCurrentPage(1);
                }}
                className="bg-white border border-slate-300 text-slate-700 text-xs font-bold rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                <option value="">Semua Kecamatan</option>
                {kecamatanList.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            )}

            {/* Filter Desa */}
            <select
              value={filterDesa}
              onChange={(e) => {
                const newDesa = e.target.value;
                setFilterDesa(newDesa);
                setFilterPoktan('');
                setCurrentPage(1);
              }}
              className="bg-white border border-slate-300 text-slate-700 text-xs font-bold rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              title="Filter Berdasarkan Desa"
            >
              <option value="">Semua Desa ({desaOptions.length})</option>
              {desaOptions.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>

            {/* Filter Poktan (Muncul List Sesuai Desa Terpilih) */}
            <select
              value={filterPoktan}
              onChange={(e) => {
                setFilterPoktan(e.target.value);
                setCurrentPage(1);
              }}
              className="bg-white border border-slate-300 text-slate-700 text-xs font-bold rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-emerald-500 max-w-[200px]"
              title={
                filterDesa
                  ? `Kelompok Tani di ${filterDesa}`
                  : 'Filter berdasarkan Nama Kelompok Tani (Poktan)'
              }
            >
              <option value="">
                {filterDesa
                  ? `Semua Poktan di ${filterDesa} (${poktanOptions.length})`
                  : `Semua Poktan (${poktanOptions.length})`}
              </option>
              {poktanOptions.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>

            {/* Filter Status */}
            <select
              value={filterStatus}
              onChange={(e) => {
                setFilterStatus(e.target.value);
                setCurrentPage(1);
              }}
              className="bg-white border border-slate-300 text-slate-700 text-xs font-bold rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value="">Semua Status</option>
              {activeSubTab === 'kartu_tani' ? (
                <>
                  <option value="Berhasil">Berhasil</option>
                  <option value="Menunggu">Menunggu</option>
                  <option value="Dibatalkan">Dibatalkan</option>
                </>
              ) : (
                <>
                  <option value="Tersalurkan">Tersalurkan</option>
                  <option value="Menunggu">Menunggu</option>
                  <option value="Diverifikasi">Diverifikasi</option>
                  <option value="Dibatalkan">Dibatalkan</option>
                </>
              )}
            </select>

            {/* Filter Bulan */}
            <select
              value={filterBulan}
              onChange={(e) => {
                setFilterBulan(e.target.value);
                setCurrentPage(1);
              }}
              className="bg-white border border-slate-300 text-slate-700 text-xs font-bold rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              title="Filter berdasarkan Bulan Penyaluran"
            >
              <option value="">Semua Bulan</option>
              {BULAN_LIST.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>

            {/* Reset Filter Button */}
            {(searchTerm ||
              filterKabupaten ||
              filterKecamatan ||
              filterDesa ||
              filterPoktan ||
              filterStatus ||
              filterBulan) && (
              <button
                onClick={() => {
                  setSearchTerm('');
                  setFilterKabupaten('');
                  setFilterKecamatan('');
                  setFilterDesa('');
                  setFilterPoktan('');
                  setFilterStatus('');
                  setFilterBulan('');
                  setCurrentPage(1);
                }}
                className="px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold transition cursor-pointer border border-rose-200"
              >
                Reset Filter
              </button>
            )}
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Download Template */}
            <button
              onClick={() => {
                if (activeSubTab === 'kartu_tani') downloadTemplateKartuTani();
                else downloadTemplateIpubers();
              }}
              className="px-3 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shadow-2xs"
              title="Unduh format template Excel"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
              <span>Template</span>
            </button>

            {/* Impor Excel */}
            <button
              onClick={() => {
                setImportModalState({
                  isOpen: true,
                  type: activeSubTab,
                  fileName: '',
                  parsedKartuTani: [],
                  parsedIpubers: [],
                });
              }}
              className="px-3 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shadow-2xs"
              title="Impor transaksi dari file Excel / CSV (Pilih Kabupaten & Bulan)"
            >
              <Upload className="w-3.5 h-3.5 text-teal-600" />
              <span>Impor Excel</span>
            </button>

            {/* Ekspor Excel */}
            <button
              onClick={() => {
                if (activeSubTab === 'kartu_tani') {
                  exportTransaksiKartuTaniToExcel(filteredKartuTani, 'Transaksi_Kartu_Tani.xlsx', activeExportFilterText);
                  showToast('File Transaksi Kartu Tani berhasil diekspor!');
                } else {
                  exportTransaksiIpubersToExcel(filteredIpubers, 'Transaksi_Ipubers.xlsx', activeExportFilterText);
                  showToast('File Transaksi i-Pubers berhasil diekspor!');
                }
              }}
              className="sipupuk-export-control px-3 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shadow-2xs"
              title="Ekspor ke Excel dengan header resmi"
            >
              <Download className="w-3.5 h-3.5 text-amber-600" />
              <span>Ekspor Excel</span>
            </button>

            {/* Hapus Masal */}
            <button
              onClick={() => {
                if (selectedCount > 0) {
                  handleTriggerBulkDeleteSelected();
                } else {
                  handleTriggerBulkDeleteFiltered();
                }
              }}
              disabled={currentFilteredList.length === 0}
              className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shadow-2xs ${
                selectedCount > 0
                  ? 'bg-rose-600 hover:bg-rose-700 text-white shadow-sm'
                  : 'bg-white hover:bg-rose-50 border border-rose-300 text-rose-700 disabled:opacity-50 disabled:pointer-events-none'
              }`}
              title="Hapus data transaksi secara masal"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>
                {selectedCount > 0 ? `Hapus Terpilih (${selectedCount})` : 'Hapus Masal'}
              </span>
            </button>

            {/* Catat Transaksi Baru */}
            <button
              onClick={() => {
                if (activeSubTab === 'kartu_tani') {
                  setEditingKartuTani(null);
                  setIsModalKartuTaniOpen(true);
                } else {
                  setEditingIpubers(null);
                  setIsModalIpubersOpen(true);
                }
              }}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 transition shadow-sm cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>
                {activeSubTab === 'kartu_tani' ? 'Tambah Transaksi' : 'Tambah Transaksi i-Pubers'}
              </span>
            </button>
          </div>
        </div>

        {/* Floating / Sticky Bulk Action Banner */}
        {selectedCount > 0 && (
          <div className="mx-4 my-3 p-3.5 bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 text-white rounded-xl flex flex-wrap items-center justify-between gap-3 shadow-md border border-slate-700 animate-in fade-in">
            <div className="flex items-center gap-3">
              <span className="flex items-center justify-center w-6 h-6 rounded-full bg-emerald-500 text-slate-950 text-xs font-black font-mono">
                {selectedCount}
              </span>
              <span className="text-xs font-bold text-slate-200">
                {selectedCount} data Transaksi {activeSubTab === 'kartu_tani' ? 'Kartu Tani' : 'i-Pubers'} dipilih
              </span>
              {selectedCount < currentFilteredList.length && (
                <button
                  onClick={handleSelectAllFiltered}
                  className="text-xs text-emerald-400 hover:text-emerald-300 underline font-semibold cursor-pointer ml-1"
                >
                  Pilih Semua Hasil Filter ({currentFilteredList.length} data)
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={handleClearSelection}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold transition cursor-pointer"
              >
                Batalkan Pilihan
              </button>
              <button
                onClick={handleTriggerBulkDeleteSelected}
                className="px-4 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shadow-xs"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Hapus {selectedCount} Terpilih</span>
              </button>
            </div>
          </div>
        )}

        {/* 1. TABLE TRANSAKSI KARTU TANI */}
        {activeSubTab === 'kartu_tani' && (
          <div className="overflow-x-auto">
            <table data-export-title="Transaksi Kartu Tani" data-export-filter={activeExportFilterText} data-export-rows={JSON.stringify(kartuTaniPdfRows)} className="w-full text-left text-xs whitespace-nowrap">
              <thead className="bg-slate-100 text-slate-700 uppercase font-black tracking-wider text-[10px] border-b border-slate-300">
                <tr>
                  <th className="px-3 py-2.5 text-center w-10">
                    <input
                      type="checkbox"
                      checked={isAllVisibleSelected}
                      onChange={handleToggleSelectAllVisible}
                      className="w-4 h-4 text-emerald-600 rounded border-slate-300 focus:ring-emerald-500 cursor-pointer"
                      title="Pilih semua baris di halaman ini"
                    />
                  </th>
                  <th className="px-3 py-2.5 text-center">NO</th>
                  <th onClick={() => handleSort('kabupaten')} className="px-3 py-2.5 cursor-pointer hover:bg-slate-200">
                    <span className="flex items-center gap-1">KABUPATEN {renderSortIcon('kabupaten')}</span>
                  </th>
                  <th onClick={() => handleSort('kecamatan')} className="px-3 py-2.5 cursor-pointer hover:bg-slate-200">
                    <span className="flex items-center gap-1">KECAMATAN {renderSortIcon('kecamatan')}</span>
                  </th>
                  <th onClick={() => handleSort('kodeKios')} className="px-3 py-2.5 font-mono cursor-pointer hover:bg-slate-200">
                    <span className="flex items-center gap-1">KODE KIOS {renderSortIcon('kodeKios')}</span>
                  </th>
                  <th onClick={() => handleSort('namaKios')} className="px-3 py-2.5 cursor-pointer hover:bg-slate-200">
                    <span className="flex items-center gap-1">NAMA KIOS (PPTS) {renderSortIcon('namaKios')}</span>
                  </th>
                  <th onClick={() => handleSort('poktan')} className="px-3 py-2.5 cursor-pointer hover:bg-slate-200">
                    <span className="flex items-center gap-1">NAMA POKTAN {renderSortIcon('poktan')}</span>
                  </th>
                  <th onClick={() => handleSort('nik')} className="px-3 py-2.5 font-mono cursor-pointer hover:bg-slate-200">
                    <span className="flex items-center gap-1">NIK {renderSortIcon('nik')}</span>
                  </th>
                  <th onClick={() => handleSort('namaPetani')} className="px-3 py-2.5 cursor-pointer hover:bg-slate-200">
                    <span className="flex items-center gap-1">NAMA PETANI {renderSortIcon('namaPetani')}</span>
                  </th>
                  <th onClick={() => handleSort('bulan')} className="px-3 py-2.5 text-center bg-blue-50/70 text-blue-900 font-bold cursor-pointer hover:bg-blue-100">
                    <span className="flex items-center justify-center gap-1">BULAN {renderSortIcon('bulan')}</span>
                  </th>
                  <th onClick={() => handleSort('urea')} className="px-3 py-2.5 text-right bg-emerald-50/70 text-emerald-900 font-mono cursor-pointer hover:bg-emerald-100">
                    <span className="flex items-center justify-end gap-1">UREA {renderSortIcon('urea')}</span>
                  </th>
                  <th onClick={() => handleSort('npk')} className="px-3 py-2.5 text-right bg-teal-50/70 text-teal-900 font-mono cursor-pointer hover:bg-teal-100">
                    <span className="flex items-center justify-end gap-1">NPK {renderSortIcon('npk')}</span>
                  </th>
                  <th onClick={() => handleSort('sp36')} className="px-3 py-2.5 text-right font-mono cursor-pointer hover:bg-slate-200">
                    <span className="flex items-center justify-end gap-1">SP36 {renderSortIcon('sp36')}</span>
                  </th>
                  <th onClick={() => handleSort('za')} className="px-3 py-2.5 text-right font-mono cursor-pointer hover:bg-slate-200">
                    <span className="flex items-center justify-end gap-1">ZA {renderSortIcon('za')}</span>
                  </th>
                  <th onClick={() => handleSort('npkFormula')} className="px-3 py-2.5 text-right font-mono cursor-pointer hover:bg-slate-200">
                    <span className="flex items-center justify-end gap-1">NPK FORM {renderSortIcon('npkFormula')}</span>
                  </th>
                  <th onClick={() => handleSort('organik')} className="px-3 py-2.5 text-right font-mono cursor-pointer hover:bg-slate-200">
                    <span className="flex items-center justify-end gap-1">ORGANIK {renderSortIcon('organik')}</span>
                  </th>
                  <th onClick={() => handleSort('organikCair')} className="px-3 py-2.5 text-right font-mono cursor-pointer hover:bg-slate-200">
                    <span className="flex items-center justify-end gap-1">ORG CAIR {renderSortIcon('organikCair')}</span>
                  </th>
                  <th onClick={() => handleSort('tglTebus')} className="px-3 py-2.5 cursor-pointer hover:bg-slate-200">
                    <span className="flex items-center gap-1">TGL TEBUS {renderSortIcon('tglTebus')}</span>
                  </th>
                  <th onClick={() => handleSort('tglInput')} className="px-3 py-2.5 cursor-pointer hover:bg-slate-200">
                    <span className="flex items-center gap-1">TGL INPUT {renderSortIcon('tglInput')}</span>
                  </th>
                  <th onClick={() => handleSort('status')} className="px-3 py-2.5 text-center cursor-pointer hover:bg-slate-200">
                    <span className="flex items-center justify-center gap-1">STATUS {renderSortIcon('status')}</span>
                  </th>
                  <th className="px-3 py-2.5 text-center">AKSI</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-800">
                {paginatedKartuTani.length === 0 ? (
                  <tr>
                    <td colSpan={21} className="px-4 py-12 text-center text-slate-400">
                      <CreditCard className="w-8 h-8 mx-auto mb-2 text-slate-300" />
                      <div>Belum ada data Transaksi Kartu Tani yang sesuai filter.</div>
                    </td>
                  </tr>
                ) : (
                  paginatedKartuTani.map((r, idx) => {
                    const rowNo = (currentPage - 1) * itemsPerPage + idx + 1;
                    const isSelected = selectedKartuTaniIds.has(r.id);
                    return (
                      <tr
                        key={r.id}
                        className={`transition ${
                          isSelected ? 'bg-emerald-50/60 font-semibold' : 'hover:bg-slate-50/80'
                        }`}
                      >
                        <td className="px-3 py-2.5 text-center">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => handleToggleSelectRow(r.id)}
                            className="w-4 h-4 text-emerald-600 rounded border-slate-300 focus:ring-emerald-500 cursor-pointer"
                          />
                        </td>
                        <td className="px-3 py-2.5 text-center font-bold text-slate-500">
                          {rowNo}
                        </td>
                        <td className="px-3 py-2.5 font-bold text-slate-800">{r.kabupaten}</td>
                        <td className="px-3 py-2.5 text-slate-700">{r.kecamatan}</td>
                        <td className="px-3 py-2.5 font-mono text-slate-600">{r.kodeKios}</td>
                        <td className="px-3 py-2.5 text-slate-900 font-bold">{resolveKiosName(r.kodeKios, r.namaKios)}</td>
                        <td className="px-3 py-2.5 font-bold text-slate-800">
                          {resolvePoktanName(r.nik, r.namaPetani, r.poktan, masterRecords, {
                            namaKios: r.namaKios,
                            kodeKios: r.kodeKios,
                            kecamatan: r.kecamatan,
                            kabupaten: r.kabupaten,
                            desa: r.desa,
                            kodeDesa: r.kodeDesa,
                          })}
                        </td>
                        <td className="px-3 py-2.5 font-mono font-bold text-slate-900">{r.nik}</td>
                        <td className="px-3 py-2.5 font-bold text-emerald-950">{r.namaPetani}</td>
                        <td className="px-3 py-2.5 text-center">
                          <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 border border-blue-200 font-bold text-[10px]">
                            {r.bulan || getBulanFromDate(r.tglTebus)}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-bold text-emerald-800 bg-emerald-50/30">
                          {r.urea?.toLocaleString('id-ID') || 0}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-bold text-teal-800 bg-teal-50/30">
                          {r.npk?.toLocaleString('id-ID') || 0}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-slate-700">
                          {r.sp36?.toLocaleString('id-ID') || 0}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-slate-700">
                          {r.za?.toLocaleString('id-ID') || 0}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-slate-700">
                          {r.npkFormula?.toLocaleString('id-ID') || 0}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-slate-700">
                          {r.organik?.toLocaleString('id-ID') || 0}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-slate-700">
                          {r.organikCair?.toLocaleString('id-ID') || 0}
                        </td>
                        <td className="px-3 py-2.5 text-slate-600 font-mono text-[11px]">
                          {r.tglTebus}
                        </td>
                        <td className="px-3 py-2.5 text-slate-500 font-mono text-[11px]">
                          {r.tglInput}
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              r.status.toLowerCase() === 'berhasil'
                                ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                : r.status.toLowerCase() === 'menunggu'
                                ? 'bg-amber-100 text-amber-800 border border-amber-300'
                                : 'bg-rose-100 text-rose-800 border border-rose-300'
                            }`}
                          >
                            {r.status}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              onClick={() => {
                                setEditingKartuTani(r);
                                setIsModalKartuTaniOpen(true);
                              }}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 transition cursor-pointer"
                              title="Edit Transaksi"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => {
                                if (
                                  window.confirm(
                                    `Hapus transaksi petani: ${r.namaPetani} (${r.nik})?`
                                  )
                                ) {
                                  onDeleteKartuTani(r.id);
                                  showToast('Transaksi Kartu Tani berhasil dihapus.');
                                }
                              }}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                              title="Hapus Transaksi"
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
        )}

        {/* 2. TABLE TRANSAKSI IPUBERS */}
        {activeSubTab === 'ipubers' && (
          <div className="overflow-x-auto">
            <table data-export-title="Transaksi i-Pubers" data-export-filter={activeExportFilterText} data-export-rows={JSON.stringify(ipubersPdfRows)} className="w-full text-left text-xs whitespace-nowrap">
              <thead className="bg-slate-100 text-slate-700 uppercase font-black tracking-wider text-[10px] border-b border-slate-300">
                <tr>
                  <th className="px-3 py-2.5 text-center w-10">
                    <input
                      type="checkbox"
                      checked={isAllVisibleSelected}
                      onChange={handleToggleSelectAllVisible}
                      className="w-4 h-4 text-teal-600 rounded border-slate-300 focus:ring-teal-500 cursor-pointer"
                      title="Pilih semua baris di halaman ini"
                    />
                  </th>
                  <th className="px-3 py-2.5 text-center">NO</th>
                  <th onClick={() => handleSort('kabupaten')} className="px-3 py-2.5 cursor-pointer hover:bg-slate-200">
                    <span className="flex items-center gap-1">KABUPATEN {renderSortIcon('kabupaten')}</span>
                  </th>
                  <th onClick={() => handleSort('kecamatan')} className="px-3 py-2.5 cursor-pointer hover:bg-slate-200">
                    <span className="flex items-center gap-1">KECAMATAN {renderSortIcon('kecamatan')}</span>
                  </th>
                  <th onClick={() => handleSort('noTransaksi')} className="px-3 py-2.5 font-mono cursor-pointer hover:bg-slate-200">
                    <span className="flex items-center gap-1">NO TRANSAKSI {renderSortIcon('noTransaksi')}</span>
                  </th>
                  <th onClick={() => handleSort('kodeKios')} className="px-3 py-2.5 font-mono cursor-pointer hover:bg-slate-200">
                    <span className="flex items-center gap-1">KODE KIOS {renderSortIcon('kodeKios')}</span>
                  </th>
                  <th onClick={() => handleSort('namaKios')} className="px-3 py-2.5 cursor-pointer hover:bg-slate-200">
                    <span className="flex items-center gap-1">NAMA KIOS (PPTS) {renderSortIcon('namaKios')}</span>
                  </th>
                  <th onClick={() => handleSort('poktan')} className="px-3 py-2.5 cursor-pointer hover:bg-slate-200">
                    <span className="flex items-center gap-1">NAMA POKTAN {renderSortIcon('poktan')}</span>
                  </th>
                  <th onClick={() => handleSort('nik')} className="px-3 py-2.5 font-mono cursor-pointer hover:bg-slate-200">
                    <span className="flex items-center gap-1">NIK {renderSortIcon('nik')}</span>
                  </th>
                  <th onClick={() => handleSort('namaPetani')} className="px-3 py-2.5 cursor-pointer hover:bg-slate-200">
                    <span className="flex items-center gap-1">NAMA PETANI {renderSortIcon('namaPetani')}</span>
                  </th>
                  <th onClick={() => handleSort('komoditas')} className="px-3 py-2.5 cursor-pointer hover:bg-slate-200">
                    <span className="flex items-center gap-1">KOMODITAS {renderSortIcon('komoditas')}</span>
                  </th>
                  <th onClick={() => handleSort('bulan')} className="px-3 py-2.5 text-center bg-blue-50/70 text-blue-900 font-bold cursor-pointer hover:bg-blue-100">
                    <span className="flex items-center justify-center gap-1">BULAN {renderSortIcon('bulan')}</span>
                  </th>
                  <th onClick={() => handleSort('urea')} className="px-3 py-2.5 text-right bg-emerald-50/70 text-emerald-900 font-mono cursor-pointer hover:bg-emerald-100">
                    <span className="flex items-center justify-end gap-1">UREA {renderSortIcon('urea')}</span>
                  </th>
                  <th onClick={() => handleSort('npk')} className="px-3 py-2.5 text-right bg-teal-50/70 text-teal-900 font-mono cursor-pointer hover:bg-teal-100">
                    <span className="flex items-center justify-end gap-1">NPK {renderSortIcon('npk')}</span>
                  </th>
                  <th onClick={() => handleSort('sp36')} className="px-3 py-2.5 text-right font-mono cursor-pointer hover:bg-slate-200">
                    <span className="flex items-center justify-end gap-1">SP36 {renderSortIcon('sp36')}</span>
                  </th>
                  <th onClick={() => handleSort('za')} className="px-3 py-2.5 text-right font-mono cursor-pointer hover:bg-slate-200">
                    <span className="flex items-center justify-end gap-1">ZA {renderSortIcon('za')}</span>
                  </th>
                  <th onClick={() => handleSort('npkFormula')} className="px-3 py-2.5 text-right font-mono cursor-pointer hover:bg-slate-200">
                    <span className="flex items-center justify-end gap-1">NPK FORM {renderSortIcon('npkFormula')}</span>
                  </th>
                  <th onClick={() => handleSort('organik')} className="px-3 py-2.5 text-right font-mono cursor-pointer hover:bg-slate-200">
                    <span className="flex items-center justify-end gap-1">ORGANIK {renderSortIcon('organik')}</span>
                  </th>
                  <th onClick={() => handleSort('organikCair')} className="px-3 py-2.5 text-right font-mono cursor-pointer hover:bg-slate-200">
                    <span className="flex items-center justify-end gap-1">ORG CAIR {renderSortIcon('organikCair')}</span>
                  </th>
                  <th onClick={() => handleSort('tglTebus')} className="px-3 py-2.5 cursor-pointer hover:bg-slate-200">
                    <span className="flex items-center gap-1">TGL TEBUS {renderSortIcon('tglTebus')}</span>
                  </th>
                  <th onClick={() => handleSort('tglInput')} className="px-3 py-2.5 cursor-pointer hover:bg-slate-200">
                    <span className="flex items-center gap-1">TGL INPUT {renderSortIcon('tglInput')}</span>
                  </th>
                  <th onClick={() => handleSort('status')} className="px-3 py-2.5 text-center cursor-pointer hover:bg-slate-200">
                    <span className="flex items-center justify-center gap-1">STATUS {renderSortIcon('status')}</span>
                  </th>
                  <th className="px-3 py-2.5 text-center">AKSI</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-800">
                {paginatedIpubers.length === 0 ? (
                  <tr>
                    <td colSpan={23} className="px-4 py-12 text-center text-slate-400">
                      <Smartphone className="w-8 h-8 mx-auto mb-2 text-slate-300" />
                      <div>Belum ada data Transaksi i-Pubers yang sesuai filter.</div>
                    </td>
                  </tr>
                ) : (
                  paginatedIpubers.map((r, idx) => {
                    const rowNo = (currentPage - 1) * itemsPerPage + idx + 1;
                    const isSelected = selectedIpubersIds.has(r.id);
                    return (
                      <tr
                        key={r.id}
                        className={`transition ${
                          isSelected ? 'bg-teal-50/60 font-semibold' : 'hover:bg-slate-50/80'
                        }`}
                      >
                        <td className="px-3 py-2.5 text-center">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => handleToggleSelectRow(r.id)}
                            className="w-4 h-4 text-teal-600 rounded border-slate-300 focus:ring-teal-500 cursor-pointer"
                          />
                        </td>
                        <td className="px-3 py-2.5 text-center font-bold text-slate-500">
                          {rowNo}
                        </td>
                        <td className="px-3 py-2.5 font-bold text-slate-800">{r.kabupaten}</td>
                        <td className="px-3 py-2.5 text-slate-700">{r.kecamatan}</td>
                        <td className="px-3 py-2.5 font-mono font-bold text-teal-800">
                          {r.noTransaksi}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-slate-600">{r.kodeKios}</td>
                        <td className="px-3 py-2.5 text-slate-900 font-bold">{resolveKiosName(r.kodeKios, r.namaKios)}</td>
                        <td className="px-3 py-2.5 font-bold text-slate-800">
                          {resolvePoktanName(r.nik, r.namaPetani, r.poktan, masterRecords, {
                            namaKios: r.namaKios,
                            kodeKios: r.kodeKios,
                            kecamatan: r.kecamatan,
                            kabupaten: r.kabupaten,
                            desa: r.desa,
                            kodeDesa: r.kodeDesa,
                          })}
                        </td>
                        <td className="px-3 py-2.5 font-mono font-bold text-slate-900">{r.nik}</td>
                        <td className="px-3 py-2.5 font-bold text-emerald-950">{r.namaPetani}</td>
                        <td className="px-3 py-2.5 text-slate-700 font-semibold">{r.komoditas}</td>
                        <td className="px-3 py-2.5 text-center">
                          <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 border border-blue-200 font-bold text-[10px]">
                            {r.bulan || getBulanFromDate(r.tglTebus)}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-bold text-emerald-800 bg-emerald-50/30">
                          {r.urea?.toLocaleString('id-ID') || 0}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-bold text-teal-800 bg-teal-50/30">
                          {r.npk?.toLocaleString('id-ID') || 0}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-slate-700">
                          {r.sp36?.toLocaleString('id-ID') || 0}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-slate-700">
                          {r.za?.toLocaleString('id-ID') || 0}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-slate-700">
                          {r.npkFormula?.toLocaleString('id-ID') || 0}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-slate-700">
                          {r.organik?.toLocaleString('id-ID') || 0}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-slate-700">
                          {r.organikCair?.toLocaleString('id-ID') || 0}
                        </td>
                        <td className="px-3 py-2.5 text-slate-600 font-mono text-[11px]">
                          {r.tglTebus}
                        </td>
                        <td className="px-3 py-2.5 text-slate-500 font-mono text-[11px]">
                          {r.tglInput}
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              r.status.toLowerCase() === 'tersalurkan'
                                ? 'bg-teal-100 text-teal-800 border border-teal-300'
                                : r.status.toLowerCase() === 'diverifikasi'
                                ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                : r.status.toLowerCase() === 'menunggu'
                                ? 'bg-amber-100 text-amber-800 border border-amber-300'
                                : 'bg-rose-100 text-rose-800 border border-rose-300'
                            }`}
                          >
                            {r.status}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              onClick={() => {
                                setEditingIpubers(r);
                                setIsModalIpubersOpen(true);
                              }}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-teal-700 hover:bg-teal-50 transition cursor-pointer"
                              title="Edit Transaksi i-Pubers"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => {
                                if (
                                  window.confirm(
                                    `Hapus transaksi i-Pubers: ${r.noTransaksi} (${r.namaPetani})?`
                                  )
                                ) {
                                  onDeleteIpubers(r.id);
                                  showToast('Transaksi i-Pubers berhasil dihapus.');
                                }
                              }}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                              title="Hapus Transaksi i-Pubers"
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
        )}

        {/* Pagination Footer */}
        <div className="p-4 border-t border-slate-200 bg-slate-50 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-600">
          <div className="flex items-center gap-2">
            <span>Menampilkan</span>
            <select
              value={itemsPerPage}
              onChange={(e) => {
                setItemsPerPage(Number(e.target.value));
                setCurrentPage(1);
              }}
              className="bg-white border border-slate-300 rounded-lg px-2 py-1 font-bold text-slate-800"
            >
              <option value={10}>10</option>
              <option value={15}>15</option>
              <option value={25}>25</option>
              <option value={50}>50</option>
            </select>
            <span>dari {activeRecordsCount} total baris transaksi</span>
          </div>

          <div className="flex items-center gap-1">
            <button
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={currentPage <= 1}
              className="p-1.5 rounded-lg bg-white border border-slate-300 disabled:opacity-40 hover:bg-slate-100 transition cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-3 font-bold text-slate-800">
              Hal {currentPage} dari {totalPages}
            </span>
            <button
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage >= totalPages}
              className="p-1.5 rounded-lg bg-white border border-slate-300 disabled:opacity-40 hover:bg-slate-100 transition cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Modals */}
      <ModalTransaksiKartuTani
        isOpen={isModalKartuTaniOpen}
        onClose={() => setIsModalKartuTaniOpen(false)}
        onSave={onSaveKartuTani}
        initialData={editingKartuTani}
        kabupatenList={kabupatenList}
        kecamatanList={kecamatanList}
        masterRecords={masterRecords}
      />

      <ModalTransaksiIpubers
        isOpen={isModalIpubersOpen}
        onClose={() => setIsModalIpubersOpen(false)}
        onSave={onSaveIpubers}
        initialData={editingIpubers}
        kabupatenList={kabupatenList}
        kecamatanList={kecamatanList}
        masterRecords={masterRecords}
      />

      {/* Modal Import & Overwrite Preview */}
      <ModalImportTransaksi
        isOpen={importModalState.isOpen}
        onClose={() => setImportModalState((prev) => ({ ...prev, isOpen: false }))}
        type={importModalState.type}
        fileName={importModalState.fileName}
        parsedKartuTani={importModalState.parsedKartuTani}
        parsedIpubers={importModalState.parsedIpubers}
        existingKartuTani={kartuTaniRecords}
        existingIpubers={ipubersRecords}
        kabupatenList={kabupatenList}
        defaultKabupaten={filterKabupaten || kabupatenList[0] || ''}
        defaultBulan={filterBulan || ''}
        onConfirmKartuTani={handleConfirmKartuTaniImport}
        onConfirmIpubers={handleConfirmIpubersImport}
      />

      {/* Modal Konfirmasi Hapus Masal */}
      <ModalHapusMasal
        isOpen={deleteModalState.isOpen}
        onClose={() => setDeleteModalState((prev) => ({ ...prev, isOpen: false }))}
        onConfirm={deleteModalState.onConfirm}
        type={activeSubTab}
        deleteCount={deleteModalState.count}
        description={deleteModalState.description}
      />
    </div>
  );
};
