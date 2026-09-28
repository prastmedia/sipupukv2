import React, { useState, useMemo } from 'react';
import {
  BarChart3,
  Calendar,
  Layers,
  Sprout,
  Store,
  Users,
  Download,
  Search,
  ChevronDown,
  Filter,
  MapPin,
  Building2,
  FileSpreadsheet,
} from 'lucide-react';
import { FarmerAggregated, PetaniRecord } from '../types/fertilizer';
import { formatKg, formatHa, aggregateCommodities, aggregateByWilayah, WilayahSummary } from '../utils/analytics';
import { resolveKiosName } from '../utils/kiosUtils';
import {
  exportRekap1TahunToExcel,
  exportRekapWilayahToExcel,
  exportRekapPoktanToExcel,
  exportRekapKiosToExcel,
} from '../utils/excelHandler';

interface RekapitulasiViewProps {
  farmers: FarmerAggregated[];
  records: PetaniRecord[];
  onSelectFarmer: (farmer: FarmerAggregated) => void;
}

type SubTab =
  | 'per_wilayah'
  | 'per_petani'
  | 'per_musim_tanam'
  | 'per_komoditas'
  | 'per_poktan'
  | 'per_kios';

export const RekapitulasiView: React.FC<RekapitulasiViewProps> = ({
  farmers,
  records,
  onSelectFarmer,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<SubTab>('per_wilayah');
  const [filterKabupaten, setFilterKabupaten] = useState('');
  const [filterKecamatan, setFilterKecamatan] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [searchPoktan, setSearchPoktan] = useState('');
  const [searchKios, setSearchKios] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 12;

  // Unique options for Kabupaten & Kecamatan filters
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

  // Filter records & farmers by active Kabupaten and Kecamatan
  const activeRecords = useMemo(() => {
    return records.filter((r) => {
      const matchKab = !filterKabupaten || r.kabupaten === filterKabupaten;
      const matchKec = !filterKecamatan || r.kecamatan === filterKecamatan;
      return matchKab && matchKec;
    });
  }, [records, filterKabupaten, filterKecamatan]);

  const activeFarmers = useMemo(() => {
    return farmers.filter((f) => {
      const matchKab = !filterKabupaten || f.kabupatenList.includes(filterKabupaten);
      const matchKec = !filterKecamatan || f.kecamatanList.includes(filterKecamatan);
      return matchKab && matchKec;
    });
  }, [farmers, filterKabupaten, filterKecamatan]);

  // Wilayah summary data
  const wilayahSummary = useMemo(() => {
    return aggregateByWilayah(activeRecords);
  }, [activeRecords]);

  // Filtered farmers for 'per_petani'
  const filteredFarmers = useMemo(() => {
    if (!searchTerm.trim()) return activeFarmers;
    const q = searchTerm.toLowerCase().trim();
    return activeFarmers.filter(
      (f) =>
        f.namaPetani.toLowerCase().includes(q) ||
        f.ktp.toLowerCase().includes(q) ||
        f.poktanList.some((p) => p.toLowerCase().includes(q)) ||
        f.kiosList.some((k) => k.nama.toLowerCase().includes(q)) ||
        f.komoditasList.some((k) => k.toLowerCase().includes(q))
    );
  }, [activeFarmers, searchTerm]);

  // Pagination for 'per_petani'
  const totalPages = Math.ceil(filteredFarmers.length / itemsPerPage);
  const paginatedFarmers = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return filteredFarmers.slice(start, start + itemsPerPage);
  }, [filteredFarmers, currentPage]);

  // Aggregate by Musim Tanam
  const mtSummary = useMemo(() => {
    let u1 = 0, n1 = 0, nf1 = 0, o1 = 0, z1 = 0, l1 = 0;
    let u2 = 0, n2 = 0, nf2 = 0, o2 = 0, z2 = 0, l2 = 0;
    let u3 = 0, n3 = 0, nf3 = 0, o3 = 0, z3 = 0, l3 = 0;

    activeRecords.forEach((r) => {
      u1 += Number(r.pupukUreaMT1) || 0;
      n1 += Number(r.pupukNpkMT1) || 0;
      nf1 += Number(r.pupukNpkFormulaMT1) || 0;
      o1 += Number(r.pupukOrganikMT1) || 0;
      z1 += Number(r.pupukZaMT1) || 0;
      l1 += Number(r.luasLahanMT1) || 0;

      u2 += Number(r.pupukUreaMT2) || 0;
      n2 += Number(r.pupukNpkMT2) || 0;
      nf2 += Number(r.pupukNpkFormulaMT2) || 0;
      o2 += Number(r.pupukOrganikMT2) || 0;
      z2 += Number(r.pupukZaMT2) || 0;
      l2 += Number(r.luasLahanMT2) || 0;

      u3 += Number(r.pupukUreaMT3) || 0;
      n3 += Number(r.pupukNpkMT3) || 0;
      nf3 += Number(r.pupukNpkFormulaMT3) || 0;
      o3 += Number(r.pupukOrganikMT3) || 0;
      z3 += Number(r.pupukZaMT3) || 0;
      l3 += Number(r.luasLahanMT3) || 0;
    });

    const tot1 = u1 + n1 + nf1 + o1 + z1;
    const tot2 = u2 + n2 + nf2 + o2 + z2;
    const tot3 = u3 + n3 + nf3 + o3 + z3;

    return {
      mt1: { urea: u1, npk: n1, npkFormula: nf1, organik: o1, za: z1, total: tot1, luas: l1 },
      mt2: { urea: u2, npk: n2, npkFormula: nf2, organik: o2, za: z2, total: tot2, luas: l2 },
      mt3: { urea: u3, npk: n3, npkFormula: nf3, organik: o3, za: z3, total: tot3, luas: l3 },
      grand: {
        urea: u1 + u2 + u3,
        npk: n1 + n2 + n3,
        npkFormula: nf1 + nf2 + nf3,
        organik: o1 + o2 + o3,
        za: z1 + z2 + z3,
        total: tot1 + tot2 + tot3,
        luas: l1 + l2 + l3,
      },
    };
  }, [activeRecords]);

  // Aggregate by Commodity
  const commodityList = useMemo(() => aggregateCommodities(activeRecords), [activeRecords]);

  // Aggregate by Kios Pengecer Resmi (PPTS) - Menampilkan Kode dan Nama Kios Pengecer
  const kiosSummary = useMemo(() => {
    const map = new Map<string, {
      kode: string;
      nama: string;
      desa: Set<string>;
      petani: Set<string>;
      urea: number;
      npk: number;
      npkFormula: number;
      organik: number;
      za: number;
      total: number;
    }>();

    activeRecords.forEach((r) => {
      const kode = (r.kodeKios || '').trim() || (r.namaKios ? `KIOS-${r.namaKios.slice(0, 4).toUpperCase()}` : 'KIOS-PPTS');
      const nama = resolveKiosName(kode, r.namaKios);
      const key = `${kode}___${nama}`;

      if (!map.has(key)) {
        map.set(key, {
          kode,
          nama,
          desa: new Set(),
          petani: new Set(),
          urea: 0,
          npk: 0,
          npkFormula: 0,
          organik: 0,
          za: 0,
          total: 0,
        });
      }

      const item = map.get(key)!;
      if (r.kodeDesa) item.desa.add(r.kodeDesa);
      if (r.ktp) item.petani.add(r.ktp);

      const u = (Number(r.pupukUreaMT1) || 0) + (Number(r.pupukUreaMT2) || 0) + (Number(r.pupukUreaMT3) || 0);
      const n = (Number(r.pupukNpkMT1) || 0) + (Number(r.pupukNpkMT2) || 0) + (Number(r.pupukNpkMT3) || 0);
      const nf = (Number(r.pupukNpkFormulaMT1) || 0) + (Number(r.pupukNpkFormulaMT2) || 0) + (Number(r.pupukNpkFormulaMT3) || 0);
      const o = (Number(r.pupukOrganikMT1) || 0) + (Number(r.pupukOrganikMT2) || 0) + (Number(r.pupukOrganikMT3) || 0);
      const z = (Number(r.pupukZaMT1) || 0) + (Number(r.pupukZaMT2) || 0) + (Number(r.pupukZaMT3) || 0);

      item.urea += u;
      item.npk += n;
      item.npkFormula += nf;
      item.organik += o;
      item.za += z;
      item.total += u + n + nf + o + z;
    });

    const result = Array.from(map.values());
    result.sort((a, b) => b.total - a.total);
    return result;
  }, [activeRecords]);

  // Aggregate by Kelompok Tani (Poktan) - Sesuai kolom namaPoktan
  const poktanSummary = useMemo(() => {
    const map = new Map<string, {
      namaPoktan: string;
      gapoktan: string;
      desa: Set<string>;
      kecamatan: Set<string>;
      kabupaten: Set<string>;
      petani: Set<string>;
      luasLahan: number;
      urea: number;
      npk: number;
      npkFormula: number;
      organik: number;
      za: number;
      total: number;
    }>();

    activeRecords.forEach((r) => {
      const namaPoktan = (r.namaPoktan || '').trim() || 'Tanpa Poktan';
      if (!map.has(namaPoktan)) {
        map.set(namaPoktan, {
          namaPoktan,
          gapoktan: r.gapoktan || '-',
          desa: new Set(),
          kecamatan: new Set(),
          kabupaten: new Set(),
          petani: new Set(),
          luasLahan: 0,
          urea: 0,
          npk: 0,
          npkFormula: 0,
          organik: 0,
          za: 0,
          total: 0,
        });
      }

      const item = map.get(namaPoktan)!;
      if (r.gapoktan && item.gapoktan === '-') item.gapoktan = r.gapoktan;
      if (r.kodeDesa) item.desa.add(r.kodeDesa);
      if (r.kecamatan) item.kecamatan.add(r.kecamatan);
      if (r.kabupaten) item.kabupaten.add(r.kabupaten);
      if (r.ktp) item.petani.add(r.ktp);

      const luas = Math.max(
        Number(r.luasLahanMT1) || 0,
        Number(r.luasLahanMT2) || 0,
        Number(r.luasLahanMT3) || 0
      );
      item.luasLahan += luas;

      const u = (Number(r.pupukUreaMT1) || 0) + (Number(r.pupukUreaMT2) || 0) + (Number(r.pupukUreaMT3) || 0);
      const n = (Number(r.pupukNpkMT1) || 0) + (Number(r.pupukNpkMT2) || 0) + (Number(r.pupukNpkMT3) || 0);
      const nf = (Number(r.pupukNpkFormulaMT1) || 0) + (Number(r.pupukNpkFormulaMT2) || 0) + (Number(r.pupukNpkFormulaMT3) || 0);
      const o = (Number(r.pupukOrganikMT1) || 0) + (Number(r.pupukOrganikMT2) || 0) + (Number(r.pupukOrganikMT3) || 0);
      const z = (Number(r.pupukZaMT1) || 0) + (Number(r.pupukZaMT2) || 0) + (Number(r.pupukZaMT3) || 0);

      item.urea += u;
      item.npk += n;
      item.npkFormula += nf;
      item.organik += o;
      item.za += z;
      item.total += u + n + nf + o + z;
    });

    const result = Array.from(map.values());
    result.sort((a, b) => b.total - a.total);
    return result;
  }, [activeRecords]);

  // Filtered Poktan
  const filteredPoktanList = useMemo(() => {
    if (!searchPoktan.trim()) return poktanSummary;
    const q = searchPoktan.toLowerCase().trim();
    return poktanSummary.filter(
      (p) =>
        p.namaPoktan.toLowerCase().includes(q) ||
        p.gapoktan.toLowerCase().includes(q) ||
        Array.from(p.desa).some((d) => d.toLowerCase().includes(q))
    );
  }, [poktanSummary, searchPoktan]);

  // Filtered Kios
  const filteredKiosList = useMemo(() => {
    if (!searchKios.trim()) return kiosSummary;
    const q = searchKios.toLowerCase().trim();
    return kiosSummary.filter(
      (k) =>
        k.kode.toLowerCase().includes(q) ||
        k.nama.toLowerCase().includes(q) ||
        Array.from(k.desa).some((d) => d.toLowerCase().includes(q))
    );
  }, [kiosSummary, searchKios]);

  const handleExportCurrent = () => {
    if (activeSubTab === 'per_wilayah') {
      exportRekapWilayahToExcel(wilayahSummary, 'Rekapitulasi_Alokasi_Per_Wilayah.xlsx');
    } else if (activeSubTab === 'per_poktan') {
      const rows = filteredPoktanList.map((p) => ({
        namaPoktan: p.namaPoktan,
        gapoktan: p.gapoktan,
        desa: Array.from(p.desa).join(', '),
        kecamatan: Array.from(p.kecamatan).join(', '),
        kabupaten: Array.from(p.kabupaten).join(', '),
        totalPetani: p.petani.size,
        totalLuasHa: p.luasLahan,
        urea: p.urea,
        npk: p.npk,
        npkFormula: p.npkFormula,
        organik: p.organik,
        za: p.za,
        total: p.total,
      }));
      exportRekapPoktanToExcel(rows, 'Rekapitulasi_Alokasi_Per_Nama_Poktan.xlsx');
    } else if (activeSubTab === 'per_kios') {
      const rows = filteredKiosList.map((k) => ({
        kode: k.kode,
        nama: k.nama,
        desa: Array.from(k.desa).join(', '),
        totalPetani: k.petani.size,
        urea: k.urea,
        npk: k.npk,
        npkFormula: k.npkFormula,
        organik: k.organik,
        za: k.za,
        total: k.total,
      }));
      exportRekapKiosToExcel(rows, 'Rekapitulasi_Kios_Pengecer_Resmi_PPTS.xlsx');
    } else {
      exportRekap1TahunToExcel(activeFarmers, 'Rekapitulasi_Alokasi_Pupuk_1Tahun.xlsx');
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner and Tabs */}
      <div className="bg-white rounded-xl p-5 border border-slate-200/80 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-emerald-600" />
            Rekapitulasi Alokasi Pupuk Bersubsidi
          </h2>
          <p className="text-xs text-slate-500">
            Rekapitulasi terpilah per Kabupaten & Kecamatan, per Petani (1 Tahun / 3 MT), per Musim Tanam, per Komoditas, dan per Kios.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start md:self-auto flex-wrap">
          <button
            onClick={handleExportCurrent}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition shadow-xs"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export {activeSubTab === 'per_wilayah' ? 'Rekap Wilayah' : 'Rekap 1 Tahun'} (.xlsx)</span>
          </button>
        </div>
      </div>

      {/* Wilayah Filter Bar (Pilah per Kabupaten & Kecamatan) */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
          <MapPin className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>Pilah Data Rekapitulasi:</span>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap flex-1 sm:max-w-2xl">
          <div className="flex-1 min-w-[160px]">
            <select
              value={filterKabupaten}
              onChange={(e) => {
                setFilterKabupaten(e.target.value);
                setFilterKecamatan('');
                setCurrentPage(1);
              }}
              className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 focus:ring-2 focus:ring-emerald-500"
            >
              <option value="">Semua Kabupaten ({kabupatenOptions.length})</option>
              {kabupatenOptions.map((k, i) => (
                <option key={i} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </div>

          <div className="flex-1 min-w-[160px]">
            <select
              value={filterKecamatan}
              onChange={(e) => {
                setFilterKecamatan(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 focus:ring-2 focus:ring-emerald-500"
            >
              <option value="">Semua Kecamatan ({kecamatanOptions.length})</option>
              {kecamatanOptions.map((kc, i) => (
                <option key={i} value={kc}>
                  {kc}
                </option>
              ))}
            </select>
          </div>

          {(filterKabupaten || filterKecamatan) && (
            <button
              onClick={() => {
                setFilterKabupaten('');
                setFilterKecamatan('');
                setCurrentPage(1);
              }}
              className="px-2.5 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-bold transition"
            >
              Reset
            </button>
          )}
        </div>

        <div className="text-xs font-medium text-slate-500 shrink-0">
          {activeFarmers.length} Petani Terpilih
        </div>
      </div>

      {/* Sub-tab Switcher */}
      <div className="flex border-b border-slate-200 overflow-x-auto">
        <button
          onClick={() => setActiveSubTab('per_wilayah')}
          className={`px-4 py-2.5 font-bold text-xs sm:text-sm border-b-2 transition whitespace-nowrap flex items-center gap-2 ${
            activeSubTab === 'per_wilayah'
              ? 'border-emerald-600 text-emerald-800 bg-emerald-50/50'
              : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <MapPin className="w-4 h-4 text-emerald-600" />
          <span>Rekap per Wilayah (Kabupaten & Kecamatan)</span>
          <span className="text-[11px] px-1.5 py-0.2 rounded-full bg-emerald-100 text-emerald-800 font-bold">
            {wilayahSummary.length}
          </span>
        </button>

        <button
          onClick={() => setActiveSubTab('per_petani')}
          className={`px-4 py-2.5 font-bold text-xs sm:text-sm border-b-2 transition whitespace-nowrap flex items-center gap-2 ${
            activeSubTab === 'per_petani'
              ? 'border-emerald-600 text-emerald-800 bg-emerald-50/50'
              : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Rekap per Petani (1 Tahun MT1+MT2+MT3)</span>
          <span className="text-[11px] px-1.5 py-0.2 rounded-full bg-slate-200 text-slate-800">
            {activeFarmers.length}
          </span>
        </button>

        <button
          onClick={() => setActiveSubTab('per_musim_tanam')}
          className={`px-4 py-2.5 font-bold text-xs sm:text-sm border-b-2 transition whitespace-nowrap flex items-center gap-2 ${
            activeSubTab === 'per_musim_tanam'
              ? 'border-emerald-600 text-emerald-800 bg-emerald-50/50'
              : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <Calendar className="w-4 h-4" />
          <span>Rekap per Musim Tanam (MT1, MT2, MT3)</span>
        </button>

        <button
          onClick={() => setActiveSubTab('per_komoditas')}
          className={`px-4 py-2.5 font-bold text-xs sm:text-sm border-b-2 transition whitespace-nowrap flex items-center gap-2 ${
            activeSubTab === 'per_komoditas'
              ? 'border-emerald-600 text-emerald-800 bg-emerald-50/50'
              : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <Sprout className="w-4 h-4" />
          <span>Rekap per Komoditas</span>
          <span className="text-[11px] px-1.5 py-0.2 rounded-full bg-slate-200 text-slate-800">
            {commodityList.length}
          </span>
        </button>

        <button
          onClick={() => setActiveSubTab('per_poktan')}
          className={`px-4 py-2.5 font-bold text-xs sm:text-sm border-b-2 transition whitespace-nowrap flex items-center gap-2 ${
            activeSubTab === 'per_poktan'
              ? 'border-emerald-600 text-emerald-800 bg-emerald-50/50'
              : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <Users className="w-4 h-4 text-emerald-600" />
          <span>Rekap per Kelompok Tani (Poktan)</span>
          <span className="text-[11px] px-1.5 py-0.2 rounded-full bg-emerald-100 text-emerald-800 font-bold">
            {poktanSummary.length}
          </span>
        </button>

        <button
          onClick={() => setActiveSubTab('per_kios')}
          className={`px-4 py-2.5 font-bold text-xs sm:text-sm border-b-2 transition whitespace-nowrap flex items-center gap-2 ${
            activeSubTab === 'per_kios'
              ? 'border-emerald-600 text-emerald-800 bg-emerald-50/50'
              : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <Store className="w-4 h-4 text-purple-600" />
          <span>Kios Pengecer Resmi (PPTS)</span>
          <span className="text-[11px] px-1.5 py-0.2 rounded-full bg-purple-100 text-purple-800 font-bold">
            {kiosSummary.length}
          </span>
        </button>
      </div>

      {/* Sub-tab 0: Rekap per Wilayah (Kabupaten & Kecamatan) */}
      {activeSubTab === 'per_wilayah' && (
        <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs overflow-hidden space-y-4 p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Rekapitulasi Alokasi Pupuk per Kabupaten & Kecamatan
              </h3>
              <p className="text-xs text-slate-500">
                Pilah kuota dan luas lahan per wilayah administratif untuk akurasi penetapan target dan distribusi.
              </p>
            </div>
            <button
              onClick={() => exportRekapWilayahToExcel(wilayahSummary, 'Rekap_Alokasi_Wilayah_Kabupaten_Kecamatan.xlsx')}
              className="text-xs font-bold text-emerald-700 hover:text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-3 py-1.5 rounded-lg flex items-center gap-1.5 self-start sm:self-auto transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Tabel Wilayah</span>
            </button>
          </div>

          <div className="border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-800 text-white font-bold uppercase border-b border-slate-700">
                <tr>
                  <th className="p-3">No</th>
                  <th className="p-3">Kabupaten</th>
                  <th className="p-3">Kecamatan</th>
                  <th className="p-3 text-center">Desa</th>
                  <th className="p-3 text-center">Poktan</th>
                  <th className="p-3 text-center">Kios</th>
                  <th className="p-3 text-center">Petani (NIK)</th>
                  <th className="p-3 text-right">Luas (Ha)</th>
                  <th className="p-3 text-right text-blue-300">Urea (Kg)</th>
                  <th className="p-3 text-right text-emerald-300">NPK (Kg)</th>
                  <th className="p-3 text-right text-teal-300">NPK Formula</th>
                  <th className="p-3 text-right text-amber-300">Organik</th>
                  <th className="p-3 text-right text-indigo-300">ZA (Kg)</th>
                  <th className="p-3 text-right bg-emerald-950 text-emerald-200 font-black">
                    Grand Total (Kg)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {wilayahSummary.length === 0 ? (
                  <tr>
                    <td colSpan={14} className="p-6 text-center text-slate-400">
                      Tidak ada data wilayah yang sesuai filter.
                    </td>
                  </tr>
                ) : (
                  wilayahSummary.map((w, idx) => (
                    <tr key={idx} className="hover:bg-slate-50 transition">
                      <td className="p-3 font-mono text-slate-400">{idx + 1}</td>
                      <td className="p-3 font-extrabold text-emerald-900">{w.kabupaten}</td>
                      <td className="p-3 font-bold text-teal-900">{w.kecamatan}</td>
                      <td className="p-3 text-center font-semibold text-slate-700">{w.totalDesa}</td>
                      <td className="p-3 text-center font-semibold text-slate-700">{w.totalPoktan}</td>
                      <td className="p-3 text-center font-semibold text-purple-700">{w.totalKios}</td>
                      <td className="p-3 text-center font-bold text-slate-900 bg-slate-50/50">
                        {w.totalPetani} NIK
                      </td>
                      <td className="p-3 text-right font-semibold text-slate-800">{formatHa(w.totalLuasHa)}</td>
                      <td className="p-3 text-right font-medium text-blue-700">{formatKg(w.ureaKg)}</td>
                      <td className="p-3 text-right font-medium text-emerald-700">{formatKg(w.npkKg)}</td>
                      <td className="p-3 text-right font-medium text-teal-700">{formatKg(w.npkFormulaKg)}</td>
                      <td className="p-3 text-right font-medium text-amber-700">{formatKg(w.organikKg)}</td>
                      <td className="p-3 text-right font-medium text-indigo-700">{formatKg(w.zaKg)}</td>
                      <td className="p-3 text-right font-black text-emerald-900 bg-emerald-50">
                        {formatKg(w.totalPupukKg)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {wilayahSummary.length > 0 && (
                <tfoot className="bg-slate-100 font-bold border-t-2 border-slate-300 text-slate-900">
                  <tr>
                    <td colSpan={3} className="p-3 text-right uppercase font-black">
                      Total Seluruh Wilayah
                    </td>
                    <td className="p-3 text-center">
                      {new Set(activeRecords.map((r) => r.kodeDesa).filter(Boolean)).size}
                    </td>
                    <td className="p-3 text-center">
                      {new Set(activeRecords.map((r) => (r.namaPoktan || '').trim()).filter(Boolean)).size}
                    </td>
                    <td className="p-3 text-center text-purple-800">
                      {new Set(activeRecords.map((r) => (r.kodeKios || r.namaKios || '').trim()).filter(Boolean)).size}
                    </td>
                    <td className="p-3 text-center text-emerald-800 font-black">
                      {activeFarmers.length} NIK
                    </td>
                    <td className="p-3 text-right">
                      {formatHa(wilayahSummary.reduce((acc, w) => acc + w.totalLuasHa, 0))}
                    </td>
                    <td className="p-3 text-right text-blue-800">
                      {formatKg(wilayahSummary.reduce((acc, w) => acc + w.ureaKg, 0))}
                    </td>
                    <td className="p-3 text-right text-emerald-800">
                      {formatKg(wilayahSummary.reduce((acc, w) => acc + w.npkKg, 0))}
                    </td>
                    <td className="p-3 text-right text-teal-800">
                      {formatKg(wilayahSummary.reduce((acc, w) => acc + w.npkFormulaKg, 0))}
                    </td>
                    <td className="p-3 text-right text-amber-800">
                      {formatKg(wilayahSummary.reduce((acc, w) => acc + w.organikKg, 0))}
                    </td>
                    <td className="p-3 text-right text-indigo-800">
                      {formatKg(wilayahSummary.reduce((acc, w) => acc + w.zaKg, 0))}
                    </td>
                    <td className="p-3 text-right bg-emerald-200 text-emerald-950 font-black">
                      {formatKg(wilayahSummary.reduce((acc, w) => acc + w.totalPupukKg, 0))}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}

      {/* Sub-tab 1: Rekap per Petani (1 Tahun) */}
      {activeSubTab === 'per_petani' && (
        <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs overflow-hidden space-y-4 p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder="Cari Petani, NIK, Poktan, atau Komoditas..."
                className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div className="text-xs text-slate-500">
              Menampilkan {paginatedFarmers.length} dari {filteredFarmers.length} Petani
            </div>
          </div>

          <div className="border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-100 text-slate-700 font-bold uppercase border-b border-slate-200">
                <tr>
                  <th className="p-3">No KTP (NIK)</th>
                  <th className="p-3">Nama Petani</th>
                  <th className="p-3">Nama Kelompok Tani (Poktan)</th>
                  <th className="p-3">Nama Kios Pengecer (PPTS)</th>
                  <th className="p-3">Komoditas</th>
                  <th className="p-3 text-right">Luas (Ha)</th>
                  <th className="p-3 text-right text-blue-800">Total Urea (Kg)</th>
                  <th className="p-3 text-right text-emerald-800">Total NPK (Kg)</th>
                  <th className="p-3 text-right text-teal-800">NPK Formula (Kg)</th>
                  <th className="p-3 text-right text-amber-800">Organik (Kg)</th>
                  <th className="p-3 text-right text-indigo-800">ZA (Kg)</th>
                  <th className="p-3 text-right bg-emerald-100 text-emerald-950 font-black">
                    Grand Total (Kg)
                  </th>
                  <th className="p-3 text-center">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {paginatedFarmers.map((f) => (
                  <tr key={f.ktp} className="hover:bg-slate-50">
                    <td className="p-3 font-mono font-medium text-slate-700">{f.ktp}</td>
                    <td className="p-3 font-bold text-slate-900">{f.namaPetani}</td>
                    <td className="p-3">
                      <span className="font-medium text-slate-700">{f.poktanList.join(', ')}</span>
                      {f.isMultiPoktan && (
                        <span className="ml-1 text-[10px] px-1 py-0.2 rounded bg-amber-100 text-amber-800 font-bold">
                          {f.poktanList.length} Poktan
                        </span>
                      )}
                    </td>
                    <td className="p-3">
                      <div className="space-y-1">
                        {f.kiosList.map((k, kIdx) => {
                          const displayName = resolveKiosName(k.kode, k.nama);
                          return (
                            <div key={kIdx} className="text-xs">
                              <span className="font-bold text-slate-900">{displayName}</span>
                              {k.kode && k.kode !== displayName && (
                                <span className="ml-1.5 text-[10px] font-mono px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-200">
                                  Kode: {k.kode}
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </td>
                    <td className="p-3 font-medium text-slate-600">
                      {f.komoditasList.join(', ') || '-'}
                    </td>
                    <td className="p-3 text-right font-medium">{formatHa(f.maxLuasLahanMT)}</td>
                    <td className="p-3 text-right font-semibold text-blue-700">
                      {formatKg(f.totalUrea1Tahun)}
                    </td>
                    <td className="p-3 text-right font-semibold text-emerald-700">
                      {formatKg(f.totalNpk1Tahun)}
                    </td>
                    <td className="p-3 text-right font-semibold text-teal-700">
                      {formatKg(f.totalNpkFormula1Tahun)}
                    </td>
                    <td className="p-3 text-right font-semibold text-amber-700">
                      {formatKg(f.totalOrganik1Tahun)}
                    </td>
                    <td className="p-3 text-right font-semibold text-indigo-700">
                      {formatKg(f.totalZa1Tahun)}
                    </td>
                    <td className="p-3 text-right font-black text-emerald-900 bg-emerald-50">
                      {formatKg(f.grandTotalPupuk1Tahun)}
                    </td>
                    <td className="p-3 text-center">
                      <button
                        onClick={() => onSelectFarmer(f)}
                        className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold"
                      >
                        Detail
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-2">
              <span className="text-xs text-slate-500">
                Halaman {currentPage} dari {totalPages}
              </span>
              <div className="flex gap-1">
                <button
                  disabled={currentPage === 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1 rounded bg-slate-100 disabled:opacity-50 text-xs font-semibold"
                >
                  Sebelumnya
                </button>
                <button
                  disabled={currentPage === totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 py-1 rounded bg-slate-100 disabled:opacity-50 text-xs font-semibold"
                >
                  Selanjutnya
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Sub-tab 2: Rekap per Musim Tanam (MT1, MT2, MT3) */}
      {activeSubTab === 'per_musim_tanam' && (
        <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs p-6 space-y-6">
          <div>
            <h3 className="text-base font-bold text-slate-900">Perbandingan Alokasi Antar Musim Tanam (MT)</h3>
            <p className="text-xs text-slate-500">Distribusi kuota alokasi pupuk bersubsidi sepanjang 1 tahun kalender tanam</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* MT1 */}
            <div className="p-5 rounded-2xl border border-emerald-200 bg-emerald-50/40">
              <div className="flex items-center justify-between pb-3 border-b border-emerald-200">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-emerald-600"></span>
                  <h4 className="text-sm font-extrabold text-emerald-950">MT 1 (Rendeng)</h4>
                </div>
                <span className="text-xs font-bold text-emerald-700">{formatHa(mtSummary.mt1.luas)} Ha</span>
              </div>
              <div className="mt-4 space-y-2 text-xs">
                <div className="flex justify-between py-1 border-b border-emerald-100">
                  <span className="text-slate-600">Urea:</span>
                  <span className="font-bold text-blue-700">{formatKg(mtSummary.mt1.urea)} Kg</span>
                </div>
                <div className="flex justify-between py-1 border-b border-emerald-100">
                  <span className="text-slate-600">NPK:</span>
                  <span className="font-bold text-emerald-700">{formatKg(mtSummary.mt1.npk)} Kg</span>
                </div>
                <div className="flex justify-between py-1 border-b border-emerald-100">
                  <span className="text-slate-600">NPK Formula:</span>
                  <span className="font-bold text-teal-700">{formatKg(mtSummary.mt1.npkFormula)} Kg</span>
                </div>
                <div className="flex justify-between py-1 border-b border-emerald-100">
                  <span className="text-slate-600">Organik:</span>
                  <span className="font-bold text-amber-700">{formatKg(mtSummary.mt1.organik)} Kg</span>
                </div>
                <div className="flex justify-between py-1 border-b border-emerald-100">
                  <span className="text-slate-600">ZA:</span>
                  <span className="font-bold text-indigo-700">{formatKg(mtSummary.mt1.za)} Kg</span>
                </div>
                <div className="flex justify-between pt-2 text-sm font-black text-emerald-950">
                  <span>Total MT1:</span>
                  <span>{formatKg(mtSummary.mt1.total)} Kg</span>
                </div>
              </div>
            </div>

            {/* MT2 */}
            <div className="p-5 rounded-2xl border border-teal-200 bg-teal-50/40">
              <div className="flex items-center justify-between pb-3 border-b border-teal-200">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-teal-600"></span>
                  <h4 className="text-sm font-extrabold text-teal-950">MT 2 (Gadu I)</h4>
                </div>
                <span className="text-xs font-bold text-teal-700">{formatHa(mtSummary.mt2.luas)} Ha</span>
              </div>
              <div className="mt-4 space-y-2 text-xs">
                <div className="flex justify-between py-1 border-b border-teal-100">
                  <span className="text-slate-600">Urea:</span>
                  <span className="font-bold text-blue-700">{formatKg(mtSummary.mt2.urea)} Kg</span>
                </div>
                <div className="flex justify-between py-1 border-b border-teal-100">
                  <span className="text-slate-600">NPK:</span>
                  <span className="font-bold text-emerald-700">{formatKg(mtSummary.mt2.npk)} Kg</span>
                </div>
                <div className="flex justify-between py-1 border-b border-teal-100">
                  <span className="text-slate-600">NPK Formula:</span>
                  <span className="font-bold text-teal-700">{formatKg(mtSummary.mt2.npkFormula)} Kg</span>
                </div>
                <div className="flex justify-between py-1 border-b border-teal-100">
                  <span className="text-slate-600">Organik:</span>
                  <span className="font-bold text-amber-700">{formatKg(mtSummary.mt2.organik)} Kg</span>
                </div>
                <div className="flex justify-between py-1 border-b border-teal-100">
                  <span className="text-slate-600">ZA:</span>
                  <span className="font-bold text-indigo-700">{formatKg(mtSummary.mt2.za)} Kg</span>
                </div>
                <div className="flex justify-between pt-2 text-sm font-black text-teal-950">
                  <span>Total MT2:</span>
                  <span>{formatKg(mtSummary.mt2.total)} Kg</span>
                </div>
              </div>
            </div>

            {/* MT3 */}
            <div className="p-5 rounded-2xl border border-amber-200 bg-amber-50/40">
              <div className="flex items-center justify-between pb-3 border-b border-amber-200">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-amber-600"></span>
                  <h4 className="text-sm font-extrabold text-amber-950">MT 3 (Gadu II / Palawija)</h4>
                </div>
                <span className="text-xs font-bold text-amber-700">{formatHa(mtSummary.mt3.luas)} Ha</span>
              </div>
              <div className="mt-4 space-y-2 text-xs">
                <div className="flex justify-between py-1 border-b border-amber-100">
                  <span className="text-slate-600">Urea:</span>
                  <span className="font-bold text-blue-700">{formatKg(mtSummary.mt3.urea)} Kg</span>
                </div>
                <div className="flex justify-between py-1 border-b border-amber-100">
                  <span className="text-slate-600">NPK:</span>
                  <span className="font-bold text-emerald-700">{formatKg(mtSummary.mt3.npk)} Kg</span>
                </div>
                <div className="flex justify-between py-1 border-b border-amber-100">
                  <span className="text-slate-600">NPK Formula:</span>
                  <span className="font-bold text-teal-700">{formatKg(mtSummary.mt3.npkFormula)} Kg</span>
                </div>
                <div className="flex justify-between py-1 border-b border-amber-100">
                  <span className="text-slate-600">Organik:</span>
                  <span className="font-bold text-amber-700">{formatKg(mtSummary.mt3.organik)} Kg</span>
                </div>
                <div className="flex justify-between py-1 border-b border-amber-100">
                  <span className="text-slate-600">ZA:</span>
                  <span className="font-bold text-indigo-700">{formatKg(mtSummary.mt3.za)} Kg</span>
                </div>
                <div className="flex justify-between pt-2 text-sm font-black text-amber-950">
                  <span>Total MT3:</span>
                  <span>{formatKg(mtSummary.mt3.total)} Kg</span>
                </div>
              </div>
            </div>
          </div>

          {/* Grand Total Summary Bar */}
          <div className="p-4 rounded-xl bg-slate-900 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="text-xs text-slate-400">Total Kumulatif Alokasi 1 Tahun Seluruh Wilayah</div>
              <div className="text-xl sm:text-2xl font-black text-emerald-400">
                {formatKg(mtSummary.grand.total)} Kg ({(mtSummary.grand.total / 1000).toFixed(2)} Ton)
              </div>
            </div>
            <div className="flex flex-wrap gap-4 text-xs font-mono">
              <div>Urea: <strong className="text-blue-300">{formatKg(mtSummary.grand.urea)} Kg</strong></div>
              <div>NPK: <strong className="text-emerald-300">{formatKg(mtSummary.grand.npk)} Kg</strong></div>
              <div>Organik: <strong className="text-amber-300">{formatKg(mtSummary.grand.organik)} Kg</strong></div>
              <div>ZA: <strong className="text-indigo-300">{formatKg(mtSummary.grand.za)} Kg</strong></div>
            </div>
          </div>
        </div>
      )}

      {/* Sub-tab 3: Rekap per Komoditas */}
      {activeSubTab === 'per_komoditas' && (
        <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs p-5 space-y-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">Rekapitulasi Alokasi Berdasarkan Komoditas</h3>
            <p className="text-xs text-slate-500">
              Sesuai ketentuan Permentan 10/2022, subsidi difokuskan pada 9 komoditas pokok pangan dan perkebunan rakyat.
            </p>
          </div>

          <div className="border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-100 text-slate-700 font-bold uppercase border-b border-slate-200">
                <tr>
                  <th className="p-3">Komoditas</th>
                  <th className="p-3">Subsektor</th>
                  <th className="p-3 text-center">Petani Terdaftar</th>
                  <th className="p-3 text-right">Luas Kumulatif (Ha)</th>
                  <th className="p-3 text-right text-blue-700">Urea (Kg)</th>
                  <th className="p-3 text-right text-emerald-700">NPK (Kg)</th>
                  <th className="p-3 text-right text-teal-700">NPK Formula (Kg)</th>
                  <th className="p-3 text-right text-amber-700">Organik (Kg)</th>
                  <th className="p-3 text-right text-indigo-700">ZA (Kg)</th>
                  <th className="p-3 text-right bg-emerald-100 text-emerald-950 font-black">
                    Total Pupuk (Kg)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {commodityList.map((item, idx) => (
                  <tr key={idx} className="hover:bg-slate-50">
                    <td className="p-3 font-extrabold text-slate-900 flex items-center gap-2">
                      <Sprout className="w-3.5 h-3.5 text-emerald-600" />
                      {item.komoditas}
                    </td>
                    <td className="p-3 font-medium text-slate-600">{item.subsektor}</td>
                    <td className="p-3 text-center font-bold text-slate-800">{item.totalPetani} Petani</td>
                    <td className="p-3 text-right font-semibold">{formatHa(item.totalLuasHa)}</td>
                    <td className="p-3 text-right font-medium text-blue-700">{formatKg(item.ureaKg)}</td>
                    <td className="p-3 text-right font-medium text-emerald-700">{formatKg(item.npkKg)}</td>
                    <td className="p-3 text-right font-medium text-teal-700">{formatKg(item.npkFormulaKg)}</td>
                    <td className="p-3 text-right font-medium text-amber-700">{formatKg(item.organikKg)}</td>
                    <td className="p-3 text-right font-medium text-indigo-700">{formatKg(item.zaKg)}</td>
                    <td className="p-3 text-right font-black text-emerald-900 bg-emerald-50">
                      {formatKg(item.totalPupukKg)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Sub-tab 5: Rekap per Nama Poktan (Kelompok Tani) */}
      {activeSubTab === 'per_poktan' && (
        <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                <Users className="w-5 h-5 text-emerald-600" />
                <span>Rekapitulasi Alokasi Per Nama Kelompok Tani (Poktan)</span>
              </h3>
              <p className="text-xs text-slate-500">
                Data teragregasi langsung dari kolom Nama Poktan master data e-RDKK, mencakup jumlah petani, luas lahan, dan alokasi 5 jenis pupuk.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={handleExportCurrent}
                className="text-xs font-bold text-emerald-700 hover:text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Rekap Poktan (.xlsx)</span>
              </button>
            </div>
          </div>

          {/* Quick Stats & Search */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchPoktan}
                onChange={(e) => setSearchPoktan(e.target.value)}
                placeholder="Cari Nama Poktan, Gapoktan, Desa..."
                className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-medium focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div className="text-xs text-slate-500 font-medium">
              Menampilkan <span className="font-bold text-slate-800">{filteredPoktanList.length}</span> dari total <span className="font-bold text-slate-800">{poktanSummary.length}</span> Kelompok Tani
            </div>
          </div>

          <div className="border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-800 text-white font-bold uppercase border-b border-slate-700">
                <tr>
                  <th className="p-3">No</th>
                  <th className="p-3">Nama Kelompok Tani (Poktan)</th>
                  <th className="p-3">Gapoktan</th>
                  <th className="p-3">Desa</th>
                  <th className="p-3">Kecamatan</th>
                  <th className="p-3 text-center">Petani (NIK)</th>
                  <th className="p-3 text-right">Luas (Ha)</th>
                  <th className="p-3 text-right text-blue-300">Urea (Kg)</th>
                  <th className="p-3 text-right text-emerald-300">NPK (Kg)</th>
                  <th className="p-3 text-right text-teal-300">NPK Formula</th>
                  <th className="p-3 text-right text-amber-300">Organik</th>
                  <th className="p-3 text-right text-indigo-300">ZA (Kg)</th>
                  <th className="p-3 text-right bg-emerald-950 text-emerald-200 font-black">
                    Grand Total (Kg)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredPoktanList.length === 0 ? (
                  <tr>
                    <td colSpan={13} className="p-8 text-center text-slate-400">
                      Tidak ditemukan Kelompok Tani yang sesuai kata kunci pencarian.
                    </td>
                  </tr>
                ) : (
                  filteredPoktanList.map((p, idx) => (
                    <tr key={idx} className="hover:bg-slate-50 transition">
                      <td className="p-3 font-mono text-slate-400">{idx + 1}</td>
                      <td className="p-3 font-extrabold text-emerald-950 flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span>{p.namaPoktan}</span>
                      </td>
                      <td className="p-3 text-slate-600 font-medium">{p.gapoktan || '-'}</td>
                      <td className="p-3 text-slate-600 font-medium">{Array.from(p.desa).join(', ') || '-'}</td>
                      <td className="p-3 text-slate-600 font-medium">{Array.from(p.kecamatan).join(', ') || '-'}</td>
                      <td className="p-3 text-center font-bold text-slate-900 bg-slate-50/50">
                        {p.petani.size} NIK
                      </td>
                      <td className="p-3 text-right font-semibold text-slate-800">{formatHa(p.luasLahan)}</td>
                      <td className="p-3 text-right font-medium text-blue-700">{formatKg(p.urea)}</td>
                      <td className="p-3 text-right font-medium text-emerald-700">{formatKg(p.npk)}</td>
                      <td className="p-3 text-right font-medium text-teal-700">{formatKg(p.npkFormula)}</td>
                      <td className="p-3 text-right font-medium text-amber-700">{formatKg(p.organik)}</td>
                      <td className="p-3 text-right font-medium text-indigo-700">{formatKg(p.za)}</td>
                      <td className="p-3 text-right font-black text-emerald-900 bg-emerald-50">
                        {formatKg(p.total)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {filteredPoktanList.length > 0 && (
                <tfoot className="bg-slate-100 font-bold border-t-2 border-slate-300 text-slate-900">
                  <tr>
                    <td colSpan={5} className="p-3 text-right uppercase font-black">
                      Total ({filteredPoktanList.length} Poktan)
                    </td>
                    <td className="p-3 text-center text-emerald-800 font-black">
                      {new Set(filteredPoktanList.flatMap((p) => Array.from(p.petani))).size} NIK
                    </td>
                    <td className="p-3 text-right">
                      {formatHa(filteredPoktanList.reduce((acc, p) => acc + p.luasLahan, 0))}
                    </td>
                    <td className="p-3 text-right text-blue-800">
                      {formatKg(filteredPoktanList.reduce((acc, p) => acc + p.urea, 0))}
                    </td>
                    <td className="p-3 text-right text-emerald-800">
                      {formatKg(filteredPoktanList.reduce((acc, p) => acc + p.npk, 0))}
                    </td>
                    <td className="p-3 text-right text-teal-800">
                      {formatKg(filteredPoktanList.reduce((acc, p) => acc + p.npkFormula, 0))}
                    </td>
                    <td className="p-3 text-right text-amber-800">
                      {formatKg(filteredPoktanList.reduce((acc, p) => acc + p.organik, 0))}
                    </td>
                    <td className="p-3 text-right text-indigo-800">
                      {formatKg(filteredPoktanList.reduce((acc, p) => acc + p.za, 0))}
                    </td>
                    <td className="p-3 text-right bg-emerald-200 text-emerald-950 font-black">
                      {formatKg(filteredPoktanList.reduce((acc, p) => acc + p.total, 0))}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}

      {/* Sub-tab 6: Rekap per Kios Pengecer Resmi (PPTS) - Menampilkan Kode dan Nama Kios */}
      {activeSubTab === 'per_kios' && (
        <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                <Store className="w-5 h-5 text-purple-600" />
                <span>Rekapitulasi Kuota per Kios Pengecer Resmi (PPTS)</span>
              </h3>
              <p className="text-xs text-slate-500">
                Alokasi pupuk bersubsidi yang disalurkan melalui Kios Pengecer Resmi PPTS. Menampilkan <span className="font-semibold text-slate-700">Kode Pengecer</span> dan <span className="font-semibold text-slate-700">Nama Kios Pengecer</span> secara lengkap.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={handleExportCurrent}
                className="text-xs font-bold text-purple-700 hover:text-purple-800 bg-purple-50 hover:bg-purple-100 border border-purple-200 px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Rekap Kios PPTS (.xlsx)</span>
              </button>
            </div>
          </div>

          {/* Quick Search */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchKios}
                onChange={(e) => setSearchKios(e.target.value)}
                placeholder="Cari Kode Kios, Nama Kios, Desa..."
                className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-medium focus:ring-2 focus:ring-purple-500"
              />
            </div>
            <div className="text-xs text-slate-500 font-medium">
              Menampilkan <span className="font-bold text-slate-800">{filteredKiosList.length}</span> Kios Pengecer Resmi
            </div>
          </div>

          <div className="border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-800 text-white font-bold uppercase border-b border-slate-700">
                <tr>
                  <th className="p-3">No</th>
                  <th className="p-3">Kode Pengecer (PPTS)</th>
                  <th className="p-3">Nama Kios Pengecer (PPTS)</th>
                  <th className="p-3">Desa Cakupan</th>
                  <th className="p-3 text-center">Petani Dilayani</th>
                  <th className="p-3 text-right text-blue-300">Urea (Kg)</th>
                  <th className="p-3 text-right text-emerald-300">NPK (Kg)</th>
                  <th className="p-3 text-right text-teal-300">NPK Formula</th>
                  <th className="p-3 text-right text-amber-300">Organik</th>
                  <th className="p-3 text-right text-indigo-300">ZA (Kg)</th>
                  <th className="p-3 text-right bg-emerald-950 text-emerald-200 font-black">
                    Total Kuota Kios (Kg)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredKiosList.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="p-8 text-center text-slate-400">
                      Tidak ditemukan Kios Pengecer yang sesuai kata kunci pencarian.
                    </td>
                  </tr>
                ) : (
                  filteredKiosList.map((k, idx) => (
                    <tr key={idx} className="hover:bg-slate-50 transition">
                      <td className="p-3 font-mono text-slate-400">{idx + 1}</td>
                      <td className="p-3">
                        <span className="font-mono font-bold text-purple-700 bg-purple-50 border border-purple-200 px-2 py-0.5 rounded text-[11px]">
                          {k.kode}
                        </span>
                      </td>
                      <td className="p-3 font-extrabold text-slate-900">{k.nama}</td>
                      <td className="p-3 text-slate-600 font-medium">{Array.from(k.desa).join(', ') || '-'}</td>
                      <td className="p-3 text-center font-bold text-slate-800 bg-slate-50/50">
                        {k.petani.size} Petani
                      </td>
                      <td className="p-3 text-right font-medium text-blue-700">{formatKg(k.urea)}</td>
                      <td className="p-3 text-right font-medium text-emerald-700">{formatKg(k.npk)}</td>
                      <td className="p-3 text-right font-medium text-teal-700">{formatKg(k.npkFormula)}</td>
                      <td className="p-3 text-right font-medium text-amber-700">{formatKg(k.organik)}</td>
                      <td className="p-3 text-right font-medium text-indigo-700">{formatKg(k.za)}</td>
                      <td className="p-3 text-right font-black text-emerald-900 bg-emerald-50">
                        {formatKg(k.total)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {filteredKiosList.length > 0 && (
                <tfoot className="bg-slate-100 font-bold border-t-2 border-slate-300 text-slate-900">
                  <tr>
                    <td colSpan={4} className="p-3 text-right uppercase font-black">
                      Total ({filteredKiosList.length} Kios PPTS)
                    </td>
                    <td className="p-3 text-center text-purple-800 font-black">
                      {new Set(filteredKiosList.flatMap((k) => Array.from(k.petani))).size} Petani
                    </td>
                    <td className="p-3 text-right text-blue-800">
                      {formatKg(filteredKiosList.reduce((acc, k) => acc + k.urea, 0))}
                    </td>
                    <td className="p-3 text-right text-emerald-800">
                      {formatKg(filteredKiosList.reduce((acc, k) => acc + k.npk, 0))}
                    </td>
                    <td className="p-3 text-right text-teal-800">
                      {formatKg(filteredKiosList.reduce((acc, k) => acc + k.npkFormula, 0))}
                    </td>
                    <td className="p-3 text-right text-amber-800">
                      {formatKg(filteredKiosList.reduce((acc, k) => acc + k.organik, 0))}
                    </td>
                    <td className="p-3 text-right text-indigo-800">
                      {formatKg(filteredKiosList.reduce((acc, k) => acc + k.za, 0))}
                    </td>
                    <td className="p-3 text-right bg-emerald-200 text-emerald-950 font-black">
                      {formatKg(filteredKiosList.reduce((acc, k) => acc + k.total, 0))}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
