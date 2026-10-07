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
  MapPin,
  FileText,
} from 'lucide-react';
import { FarmerAggregated, PetaniRecord } from '../types/fertilizer';
import { formatKg, formatHa, aggregateCommodities, aggregateByWilayah } from '../utils/analytics';
import { resolveKiosName } from '../utils/kiosUtils';
import { getResolvedNamaDesa } from '../utils/poktanUtils';
import {
  exportRekap1TahunToExcel,
  exportRekapWilayahToExcel,
  exportRekapPoktanToExcel,
  exportRekapKiosToExcel,
} from '../utils/excelHandler';
import { exportHtmlReportToPDF } from '../utils/pdfHandler';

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

  // Aggregate by Musim Tanam (All 7 Fertilizers)
  const mtSummary = useMemo(() => {
    let u1 = 0, n1 = 0, nf1 = 0, o1 = 0, z1 = 0, sp1 = 0, oc1 = 0, l1 = 0;
    let u2 = 0, n2 = 0, nf2 = 0, o2 = 0, z2 = 0, sp2 = 0, oc2 = 0, l2 = 0;
    let u3 = 0, n3 = 0, nf3 = 0, o3 = 0, z3 = 0, sp3 = 0, oc3 = 0, l3 = 0;

    activeRecords.forEach((r) => {
      u1 += Number(r.pupukUreaMT1) || 0;
      n1 += Number(r.pupukNpkMT1) || 0;
      nf1 += Number(r.pupukNpkFormulaMT1) || 0;
      o1 += Number(r.pupukOrganikMT1) || 0;
      z1 += Number(r.pupukZaMT1) || 0;
      sp1 += Number(r.pupukSp36MT1) || 0;
      oc1 += Number(r.pupukOrganikCairMT1) || 0;
      l1 += Number(r.luasLahanMT1) || 0;

      u2 += Number(r.pupukUreaMT2) || 0;
      n2 += Number(r.pupukNpkMT2) || 0;
      nf2 += Number(r.pupukNpkFormulaMT2) || 0;
      o2 += Number(r.pupukOrganikMT2) || 0;
      z2 += Number(r.pupukZaMT2) || 0;
      sp2 += Number(r.pupukSp36MT2) || 0;
      oc2 += Number(r.pupukOrganikCairMT2) || 0;
      l2 += Number(r.luasLahanMT2) || 0;

      u3 += Number(r.pupukUreaMT3) || 0;
      n3 += Number(r.pupukNpkMT3) || 0;
      nf3 += Number(r.pupukNpkFormulaMT3) || 0;
      o3 += Number(r.pupukOrganikMT3) || 0;
      z3 += Number(r.pupukZaMT3) || 0;
      sp3 += Number(r.pupukSp36MT3) || 0;
      oc3 += Number(r.pupukOrganikCairMT3) || 0;
      l3 += Number(r.luasLahanMT3) || 0;
    });

    const tot1 = u1 + n1 + nf1 + o1 + z1 + sp1 + oc1;
    const tot2 = u2 + n2 + nf2 + o2 + z2 + sp2 + oc2;
    const tot3 = u3 + n3 + nf3 + o3 + z3 + sp3 + oc3;

    return {
      mt1: { urea: u1, npk: n1, npkFormula: nf1, organik: o1, za: z1, sp36: sp1, organikCair: oc1, total: tot1, luas: l1 },
      mt2: { urea: u2, npk: n2, npkFormula: nf2, organik: o2, za: z2, sp36: sp2, organikCair: oc2, total: tot2, luas: l2 },
      mt3: { urea: u3, npk: n3, npkFormula: nf3, organik: o3, za: z3, sp36: sp3, organikCair: oc3, total: tot3, luas: l3 },
      grand: {
        urea: u1 + u2 + u3,
        npk: n1 + n2 + n3,
        npkFormula: nf1 + nf2 + nf3,
        organik: o1 + o2 + o3,
        za: z1 + z2 + z3,
        sp36: sp1 + sp2 + sp3,
        organikCair: oc1 + oc2 + oc3,
        total: tot1 + tot2 + tot3,
        luas: l1 + l2 + l3,
      },
    };
  }, [activeRecords]);

  // Aggregate by Commodity
  const commodityList = useMemo(() => aggregateCommodities(activeRecords), [activeRecords]);

  // Aggregate by Kios Pengecer Resmi (PPTS) - All 7 Fertilizers
  const kiosSummary = useMemo(() => {
    const map = new Map<string, {
      kode: string;
      nama: string;
      desa: Set<string>;
      petani: Set<string>;
      urea: number;
      npk: number;
      sp36: number;
      za: number;
      organik: number;
      organikCair: number;
      npkFormula: number;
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
          sp36: 0,
          za: 0,
          organik: 0,
          organikCair: 0,
          npkFormula: 0,
          total: 0,
        });
      }

      const item = map.get(key)!;
      if (r.kodeDesa) item.desa.add(r.kodeDesa);
      if (r.ktp) item.petani.add(r.ktp);

      const u = (Number(r.pupukUreaMT1) || 0) + (Number(r.pupukUreaMT2) || 0) + (Number(r.pupukUreaMT3) || 0);
      const n = (Number(r.pupukNpkMT1) || 0) + (Number(r.pupukNpkMT2) || 0) + (Number(r.pupukNpkMT3) || 0);
      const sp = (Number(r.pupukSp36MT1) || 0) + (Number(r.pupukSp36MT2) || 0) + (Number(r.pupukSp36MT3) || 0);
      const z = (Number(r.pupukZaMT1) || 0) + (Number(r.pupukZaMT2) || 0) + (Number(r.pupukZaMT3) || 0);
      const o = (Number(r.pupukOrganikMT1) || 0) + (Number(r.pupukOrganikMT2) || 0) + (Number(r.pupukOrganikMT3) || 0);
      const oc = (Number(r.pupukOrganikCairMT1) || 0) + (Number(r.pupukOrganikCairMT2) || 0) + (Number(r.pupukOrganikCairMT3) || 0);
      const nf = (Number(r.pupukNpkFormulaMT1) || 0) + (Number(r.pupukNpkFormulaMT2) || 0) + (Number(r.pupukNpkFormulaMT3) || 0);

      item.urea += u;
      item.npk += n;
      item.sp36 += sp;
      item.za += z;
      item.organik += o;
      item.organikCair += oc;
      item.npkFormula += nf;
      item.total += u + n + sp + z + o + oc + nf;
    });

    const result = Array.from(map.values());
    result.sort((a, b) => b.total - a.total);
    return result;
  }, [activeRecords]);

  // Aggregate by Kelompok Tani (Poktan) - Grouped strictly per Desa + Poktan + Kecamatan
  const poktanSummary = useMemo(() => {
    const map = new Map<string, {
      key: string;
      namaPoktan: string;
      namaDesa: string;
      namaKecamatan: string;
      namaKabupaten: string;
      gapoktan: string;
      petani: Set<string>;
      luasLahan: number;
      urea: number;
      npk: number;
      sp36: number;
      za: number;
      organik: number;
      organikCair: number;
      npkFormula: number;
      total: number;
    }>();

    activeRecords.forEach((r) => {
      const namaPoktan = (r.namaPoktan || '').trim() || 'Tanpa Poktan';
      const rawKodeDesa = (r.kodeDesa || '').trim();
      const namaDesa =
        getResolvedNamaDesa(rawKodeDesa, r.kabupaten, r.kecamatan) || rawKodeDesa || 'Desa Umum';
      const namaKecamatan = (r.kecamatan || '').trim() || 'Kecamatan Umum';
      const namaKabupaten = (r.kabupaten || '').trim() || 'Kabupaten Umum';

      const key = `${namaKabupaten}_${namaKecamatan}_${namaDesa}_${namaPoktan}`.toLowerCase();

      if (!map.has(key)) {
        map.set(key, {
          key,
          namaPoktan,
          namaDesa,
          namaKecamatan,
          namaKabupaten,
          gapoktan: r.gapoktan || '-',
          petani: new Set(),
          luasLahan: 0,
          urea: 0,
          npk: 0,
          sp36: 0,
          za: 0,
          organik: 0,
          organikCair: 0,
          npkFormula: 0,
          total: 0,
        });
      }

      const item = map.get(key)!;
      if (r.gapoktan && item.gapoktan === '-') item.gapoktan = r.gapoktan;
      if (r.ktp) item.petani.add(r.ktp);

      const luas = Math.max(
        Number(r.luasLahanMT1) || 0,
        Number(r.luasLahanMT2) || 0,
        Number(r.luasLahanMT3) || 0
      );
      item.luasLahan += luas;

      const u = (Number(r.pupukUreaMT1) || 0) + (Number(r.pupukUreaMT2) || 0) + (Number(r.pupukUreaMT3) || 0);
      const n = (Number(r.pupukNpkMT1) || 0) + (Number(r.pupukNpkMT2) || 0) + (Number(r.pupukNpkMT3) || 0);
      const sp = (Number(r.pupukSp36MT1) || 0) + (Number(r.pupukSp36MT2) || 0) + (Number(r.pupukSp36MT3) || 0);
      const z = (Number(r.pupukZaMT1) || 0) + (Number(r.pupukZaMT2) || 0) + (Number(r.pupukZaMT3) || 0);
      const o = (Number(r.pupukOrganikMT1) || 0) + (Number(r.pupukOrganikMT2) || 0) + (Number(r.pupukOrganikMT3) || 0);
      const oc = (Number(r.pupukOrganikCairMT1) || 0) + (Number(r.pupukOrganikCairMT2) || 0) + (Number(r.pupukOrganikCairMT3) || 0);
      const nf = (Number(r.pupukNpkFormulaMT1) || 0) + (Number(r.pupukNpkFormulaMT2) || 0) + (Number(r.pupukNpkFormulaMT3) || 0);

      item.urea += u;
      item.npk += n;
      item.sp36 += sp;
      item.za += z;
      item.organik += o;
      item.organikCair += oc;
      item.npkFormula += nf;
      item.total += u + n + sp + z + o + oc + nf;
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
        p.namaDesa.toLowerCase().includes(q) ||
        p.namaKecamatan.toLowerCase().includes(q) ||
        p.namaKabupaten.toLowerCase().includes(q)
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

  const activeFilterText = useMemo(() => {
    return [
      filterKabupaten && `Kabupaten: ${filterKabupaten}`,
      filterKecamatan && `Kecamatan: ${filterKecamatan}`,
      searchPoktan && `Poktan: "${searchPoktan}"`,
      searchKios && `Kios: "${searchKios}"`,
      searchTerm && `Pencarian: "${searchTerm}"`,
    ].filter(Boolean).join(' | ') || 'Semua Data / Global';
  }, [filterKabupaten, filterKecamatan, searchPoktan, searchKios, searchTerm]);

  const handleExportExcel = () => {
    if (activeSubTab === 'per_wilayah') {
      exportRekapWilayahToExcel(wilayahSummary, 'Rekapitulasi_Alokasi_Per_Wilayah.xlsx', activeFilterText);
    } else if (activeSubTab === 'per_poktan') {
      const rows = filteredPoktanList.map((p) => ({
        namaPoktan: p.namaPoktan,
        gapoktan: p.gapoktan,
        desa: p.namaDesa,
        kecamatan: p.namaKecamatan,
        kabupaten: p.namaKabupaten,
        totalPetani: p.petani.size,
        totalLuasHa: p.luasLahan,
        urea: p.urea,
        npk: p.npk,
        npkFormula: p.npkFormula,
        organik: p.organik,
        za: p.za,
        total: p.total,
      }));
      exportRekapPoktanToExcel(rows, 'Rekapitulasi_Alokasi_Per_Nama_Poktan.xlsx', activeFilterText);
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
      exportRekapKiosToExcel(rows, 'Rekapitulasi_Kios_Pengecer_Resmi_PPTS.xlsx', activeFilterText);
    } else {
      exportRekap1TahunToExcel(activeFarmers, 'Rekapitulasi_Alokasi_Pupuk_1Tahun.xlsx', activeFilterText);
    }
  };

  const handleExportPDF = () => {
    let title = 'Rekapitulasi Alokasi Pupuk Bersubsidi';
    let tableHtml = '';

    if (activeSubTab === 'per_wilayah') {
      title = 'Rekapitulasi Alokasi per Wilayah (Kabupaten & Kecamatan)';
      let sumPetani = 0, sumLuas = 0, sumUrea = 0, sumNpk = 0, sumTotal = 0;
      const rows = wilayahSummary
        .map(
          (w, i) => {
            sumPetani += w.totalPetani || 0;
            sumLuas += w.totalLuasHa || 0;
            sumUrea += w.ureaKg || 0;
            sumNpk += w.npkKg || 0;
            sumTotal += w.totalPupukKg || 0;
            return `
        <tr>
          <td>${i + 1}</td>
          <td>${w.kabupaten}</td>
          <td>${w.kecamatan}</td>
          <td>${w.totalPetani} NIK</td>
          <td>${formatHa(w.totalLuasHa)} Ha</td>
          <td>${formatKg(w.ureaKg)} Kg</td>
          <td>${formatKg(w.npkKg)} Kg</td>
          <td>${formatKg(w.totalPupukKg)} Kg</td>
        </tr>
      `;
          }
        )
        .join('');
      tableHtml = `<table><thead><tr><th>No</th><th>Kabupaten</th><th>Kecamatan</th><th>Petani</th><th>Luas (Ha)</th><th>Urea</th><th>NPK</th><th>Total</th></tr></thead><tbody>${rows}</tbody><tfoot><tr style="background:#d1fae5;font-weight:bold;"><td colspan="3" style="text-align:right;">JUMLAH TOTAL (SUM):</td><td>${sumPetani} NIK</td><td>${formatHa(sumLuas)} Ha</td><td>${formatKg(sumUrea)} Kg</td><td>${formatKg(sumNpk)} Kg</td><td>${formatKg(sumTotal)} Kg</td></tr></tfoot></table>`;
    } else if (activeSubTab === 'per_petani') {
      title = 'Rekapitulasi Alokasi per Petani (1 Tahun)';
      let sumLuas = 0, sumTotal = 0;
      const rows = paginatedFarmers
        .map(
          (f) => {
            sumLuas += f.maxLuasLahanMT || 0;
            sumTotal += f.grandTotalPupuk1Tahun || 0;
            return `
        <tr>
          <td>${f.ktp}</td>
          <td>${f.namaPetani}</td>
          <td>${f.poktanList.join(', ')}</td>
          <td>${formatHa(f.maxLuasLahanMT)} Ha</td>
          <td>${formatKg(f.grandTotalPupuk1Tahun)} Kg</td>
        </tr>
      `;
          }
        )
        .join('');
      tableHtml = `<table><thead><tr><th>NIK</th><th>Nama</th><th>Poktan</th><th>Luas (Ha)</th><th>Total Pupuk</th></tr></thead><tbody>${rows}</tbody><tfoot><tr style="background:#d1fae5;font-weight:bold;"><td colspan="3" style="text-align:right;">JUMLAH TOTAL (SUM):</td><td>${formatHa(sumLuas)} Ha</td><td>${formatKg(sumTotal)} Kg</td></tr></tfoot></table>`;
    } else if (activeSubTab === 'per_musim_tanam') {
      title = 'Rekapitulasi Alokasi per Musim Tanam (MT1, MT2, MT3)';
      const totalLuas = mtSummary.mt1.luas + mtSummary.mt2.luas + mtSummary.mt3.luas;
      const totalUrea = mtSummary.mt1.urea + mtSummary.mt2.urea + mtSummary.mt3.urea;
      const totalNpk = mtSummary.mt1.npk + mtSummary.mt2.npk + mtSummary.mt3.npk;
      const totalAll = mtSummary.mt1.total + mtSummary.mt2.total + mtSummary.mt3.total;
      tableHtml = `
        <table>
          <thead><tr><th>Musim Tanam</th><th>Luas (Ha)</th><th>Urea</th><th>NPK</th><th>Total</th></tr></thead>
          <tbody>
            <tr><td>MT1</td><td>${formatHa(mtSummary.mt1.luas)}</td><td>${formatKg(mtSummary.mt1.urea)}</td><td>${formatKg(mtSummary.mt1.npk)}</td><td>${formatKg(mtSummary.mt1.total)}</td></tr>
            <tr><td>MT2</td><td>${formatHa(mtSummary.mt2.luas)}</td><td>${formatKg(mtSummary.mt2.urea)}</td><td>${formatKg(mtSummary.mt2.npk)}</td><td>${formatKg(mtSummary.mt2.total)}</td></tr>
            <tr><td>MT3</td><td>${formatHa(mtSummary.mt3.luas)}</td><td>${formatKg(mtSummary.mt3.urea)}</td><td>${formatKg(mtSummary.mt3.npk)}</td><td>${formatKg(mtSummary.mt3.total)}</td></tr>
          </tbody>
          <tfoot>
            <tr style="background:#d1fae5;font-weight:bold;"><td>JUMLAH TOTAL (SUM):</td><td>${formatHa(totalLuas)} Ha</td><td>${formatKg(totalUrea)} Kg</td><td>${formatKg(totalNpk)} Kg</td><td>${formatKg(totalAll)} Kg</td></tr>
          </tfoot>
        </table>
      `;
    } else if (activeSubTab === 'per_komoditas') {
      title = 'Rekapitulasi Alokasi per Komoditas';
      let sumPetani = 0, sumLuas = 0, sumTotal = 0;
      const rows = commodityList
        .map(
          (c) => {
            sumPetani += c.totalPetani || 0;
            sumLuas += c.totalLuasHa || 0;
            sumTotal += c.totalPupukKg || 0;
            return `
        <tr>
          <td>${c.komoditas}</td>
          <td>${c.subsektor}</td>
          <td>${c.totalPetani} Petani</td>
          <td>${formatHa(c.totalLuasHa)} Ha</td>
          <td>${formatKg(c.totalPupukKg)} Kg</td>
        </tr>
      `;
          }
        )
        .join('');
      tableHtml = `<table><thead><tr><th>Komoditas</th><th>Subsektor</th><th>Petani</th><th>Luas (Ha)</th><th>Total Pupuk</th></tr></thead><tbody>${rows}</tbody><tfoot><tr style="background:#d1fae5;font-weight:bold;"><td colspan="2" style="text-align:right;">JUMLAH TOTAL (SUM):</td><td>${sumPetani} Petani</td><td>${formatHa(sumLuas)} Ha</td><td>${formatKg(sumTotal)} Kg</td></tr></tfoot></table>`;
    } else if (activeSubTab === 'per_poktan') {
      title = 'Rekapitulasi Alokasi per Kelompok Tani (Poktan)';
      let sumPetani = 0, sumLuas = 0, sumTotal = 0;
      const rows = filteredPoktanList
        .map(
          (p, i) => {
            sumPetani += p.petani.size || 0;
            sumLuas += p.luasLahan || 0;
            sumTotal += p.total || 0;
            return `
        <tr>
          <td>${i + 1}</td>
          <td>${p.namaPoktan}</td>
          <td>${p.gapoktan}</td>
          <td>${p.petani.size} Petani</td>
          <td>${formatHa(p.luasLahan)} Ha</td>
          <td>${formatKg(p.total)} Kg</td>
        </tr>
      `;
          }
        )
        .join('');
      tableHtml = `<table><thead><tr><th>No</th><th>Poktan</th><th>Gapoktan</th><th>Petani</th><th>Luas (Ha)</th><th>Total Pupuk</th></tr></thead><tbody>${rows}</tbody><tfoot><tr style="background:#d1fae5;font-weight:bold;"><td colspan="3" style="text-align:right;">JUMLAH TOTAL (SUM):</td><td>${sumPetani} Petani</td><td>${formatHa(sumLuas)} Ha</td><td>${formatKg(sumTotal)} Kg</td></tr></tfoot></table>`;
    } else {
      title = 'Rekapitulasi Kios Pengecer Resmi (PPTS)';
      let sumPetani = 0, sumTotal = 0;
      const rows = filteredKiosList
        .map(
          (k, i) => {
            sumPetani += k.petani.size || 0;
            sumTotal += k.total || 0;
            return `
        <tr>
          <td>${i + 1}</td>
          <td>${k.kode}</td>
          <td>${k.nama}</td>
          <td>${k.petani.size} Petani</td>
          <td>${formatKg(k.total)} Kg</td>
        </tr>
      `;
          }
        )
        .join('');
      tableHtml = `<table><thead><tr><th>No</th><th>Kode</th><th>Kios Pengecer</th><th>Petani Dilayani</th><th>Total Kuota</th></tr></thead><tbody>${rows}</tbody><tfoot><tr style="background:#d1fae5;font-weight:bold;"><td colspan="3" style="text-align:right;">JUMLAH TOTAL (SUM):</td><td>${sumPetani} Petani</td><td>${formatKg(sumTotal)} Kg</td></tr></tfoot></table>`;
    }

    exportHtmlReportToPDF(title, activeFilterText, tableHtml, '', activeFilterText);
  };

  return (
    <div className="space-y-3.5">
      {/* Top Banner and Tabs (Compact with Accent Border) */}
      <div className="bg-white rounded-xl p-3 border-t-3 border-t-teal-500 border-x border-b border-slate-200/90 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-2.5">
        <div>
          <h2 className="text-xs sm:text-sm font-black text-slate-900 flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-teal-600" />
            Rekapitulasi Alokasi Pupuk Bersubsidi
          </h2>
          <p className="text-[11px] text-slate-500">
            Rekapitulasi terpilah per wilayah, per petani, musim tanam, komoditas, poktan, dan kios pengecer.
          </p>
        </div>

        <div className="flex items-center gap-1.5 self-start md:self-auto flex-wrap shrink-0">
          <button
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold transition shadow-2xs cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Excel</span>
          </button>
          <button
            onClick={handleExportPDF}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-[11px] font-bold transition shadow-2xs cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Export PDF</span>
          </button>
        </div>
      </div>

      {/* Wilayah Filter Bar (Compact) */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-xs">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
          <MapPin className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>Pilah Wilayah:</span>
        </div>

        <div className="flex items-center gap-2 flex-wrap flex-1 sm:max-w-xl">
          <div className="flex-1 min-w-[140px]">
            <select
              value={filterKabupaten}
              onChange={(e) => {
                setFilterKabupaten(e.target.value);
                setFilterKecamatan('');
                setCurrentPage(1);
              }}
              className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 focus:ring-2 focus:ring-emerald-500"
            >
              <option value="">Semua Kabupaten ({kabupatenOptions.length})</option>
              {kabupatenOptions.map((k, i) => (
                <option key={i} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </div>

          <div className="flex-1 min-w-[140px]">
            <select
              value={filterKecamatan}
              onChange={(e) => {
                setFilterKecamatan(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 focus:ring-2 focus:ring-emerald-500"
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
              className="px-2.5 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-bold transition cursor-pointer"
            >
              Reset
            </button>
          )}
        </div>

        <div className="text-[11px] font-medium text-slate-500 shrink-0">
          {activeFarmers.length} Petani Terpilih
        </div>
      </div>

      {/* Sub-tab Switcher (Compact) */}
      <div className="flex border-b border-slate-200 overflow-x-auto text-xs">
        <button
          onClick={() => setActiveSubTab('per_wilayah')}
          className={`px-3.5 py-2 font-bold border-b-2 transition whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
            activeSubTab === 'per_wilayah'
              ? 'border-emerald-600 text-emerald-800 bg-emerald-50/50'
              : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <MapPin className="w-3.5 h-3.5 text-emerald-600" />
          <span>Per Wilayah</span>
          <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-emerald-100 text-emerald-800 font-bold">
            {wilayahSummary.length}
          </span>
        </button>

        <button
          onClick={() => setActiveSubTab('per_petani')}
          className={`px-3.5 py-2 font-bold border-b-2 transition whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
            activeSubTab === 'per_petani'
              ? 'border-emerald-600 text-emerald-800 bg-emerald-50/50'
              : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          <span>Per Petani (1 Thn)</span>
          <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-slate-200 text-slate-800 font-bold">
            {activeFarmers.length}
          </span>
        </button>

        <button
          onClick={() => setActiveSubTab('per_musim_tanam')}
          className={`px-3.5 py-2 font-bold border-b-2 transition whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
            activeSubTab === 'per_musim_tanam'
              ? 'border-emerald-600 text-emerald-800 bg-emerald-50/50'
              : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <Calendar className="w-3.5 h-3.5" />
          <span>Per Musim Tanam</span>
        </button>

        <button
          onClick={() => setActiveSubTab('per_komoditas')}
          className={`px-3.5 py-2 font-bold border-b-2 transition whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
            activeSubTab === 'per_komoditas'
              ? 'border-emerald-600 text-emerald-800 bg-emerald-50/50'
              : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <Sprout className="w-3.5 h-3.5" />
          <span>Per Komoditas</span>
        </button>

        <button
          onClick={() => setActiveSubTab('per_poktan')}
          className={`px-3.5 py-2 font-bold border-b-2 transition whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
            activeSubTab === 'per_poktan'
              ? 'border-emerald-600 text-emerald-800 bg-emerald-50/50'
              : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <Users className="w-3.5 h-3.5 text-emerald-600" />
          <span>Per Poktan</span>
          <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-emerald-100 text-emerald-800 font-bold">
            {poktanSummary.length}
          </span>
        </button>

        <button
          onClick={() => setActiveSubTab('per_kios')}
          className={`px-3.5 py-2 font-bold border-b-2 transition whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
            activeSubTab === 'per_kios'
              ? 'border-emerald-600 text-emerald-800 bg-emerald-50/50'
              : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <Store className="w-3.5 h-3.5 text-purple-600" />
          <span>Kios PPTS</span>
          <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-purple-100 text-purple-800 font-bold">
            {kiosSummary.length}
          </span>
        </button>
      </div>

      {/* Sub-tab 0: Rekap per Wilayah with Sticky Table Header */}
      {activeSubTab === 'per_wilayah' && (
        <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs overflow-hidden space-y-3 p-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-xs sm:text-sm font-bold text-slate-900">
                Rekapitulasi Alokasi Pupuk per Kabupaten & Kecamatan
              </h3>
            </div>
          </div>

          <div className="max-h-[65vh] overflow-y-auto border border-slate-200 rounded-xl shadow-xs">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-slate-800 text-white font-bold uppercase border-b border-slate-700 sticky top-0 z-20 shadow-xs text-[10px]">
                <tr>
                  <th className="p-2.5 bg-slate-800">No</th>
                  <th className="p-2.5 bg-slate-800">Kabupaten</th>
                  <th className="p-2.5 bg-slate-800">Kecamatan</th>
                  <th className="p-2.5 bg-slate-800 text-center">Desa</th>
                  <th className="p-2.5 bg-slate-800 text-center">Poktan</th>
                  <th className="p-2.5 bg-slate-800 text-center">Kios</th>
                  <th className="p-2.5 bg-slate-800 text-center">Petani</th>
                  <th className="p-2.5 bg-slate-800 text-right">Luas (Ha)</th>
                  <th className="p-2.5 bg-slate-800 text-right text-blue-300">Urea</th>
                  <th className="p-2.5 bg-slate-800 text-right text-emerald-300">NPK</th>
                  <th className="p-2.5 bg-slate-800 text-right text-purple-300">SP-36</th>
                  <th className="p-2.5 bg-slate-800 text-right text-indigo-300">ZA</th>
                  <th className="p-2.5 bg-slate-800 text-right text-amber-300">Organik</th>
                  <th className="p-2.5 bg-slate-800 text-right text-lime-300">Org Cair</th>
                  <th className="p-2.5 bg-slate-800 text-right text-teal-300">NPK Khusus</th>
                  <th className="p-2.5 bg-slate-800 text-right bg-emerald-950 text-emerald-200 font-black">
                    Grand Total
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {wilayahSummary.length === 0 ? (
                  <tr>
                    <td colSpan={16} className="p-6 text-center text-slate-400">
                      Tidak ada data wilayah yang sesuai filter.
                    </td>
                  </tr>
                ) : (
                  wilayahSummary.map((w, idx) => (
                    <tr key={idx} className="hover:bg-slate-50 transition">
                      <td className="p-2.5 font-mono text-slate-400">{idx + 1}</td>
                      <td className="p-2.5 font-extrabold text-emerald-900">{w.kabupaten}</td>
                      <td className="p-2.5 font-bold text-teal-900">{w.kecamatan}</td>
                      <td className="p-2.5 text-center font-semibold text-slate-700">{w.totalDesa}</td>
                      <td className="p-2.5 text-center font-semibold text-slate-700">{w.totalPoktan}</td>
                      <td className="p-2.5 text-center font-semibold text-purple-700">{w.totalKios}</td>
                      <td className="p-2.5 text-center font-bold text-slate-900 bg-slate-50/50">
                        {w.totalPetani} NIK
                      </td>
                      <td className="p-2.5 text-right font-semibold text-slate-800">{formatHa(w.totalLuasHa)}</td>
                      <td className="p-2.5 text-right font-medium text-blue-700">{formatKg(w.ureaKg)}</td>
                      <td className="p-2.5 text-right font-medium text-emerald-700">{formatKg(w.npkKg)}</td>
                      <td className="p-2.5 text-right font-medium text-purple-700">{formatKg(w.sp36Kg)}</td>
                      <td className="p-2.5 text-right font-medium text-indigo-700">{formatKg(w.zaKg)}</td>
                      <td className="p-2.5 text-right font-medium text-amber-700">{formatKg(w.organikKg)}</td>
                      <td className="p-2.5 text-right font-medium text-lime-700">{formatKg(w.organikCairKg)}</td>
                      <td className="p-2.5 text-right font-medium text-teal-700">{formatKg(w.npkFormulaKg)}</td>
                      <td className="p-2.5 text-right font-black text-emerald-900 bg-emerald-50">
                        {formatKg(w.totalPupukKg)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {wilayahSummary.length > 0 && (
                <tfoot className="bg-slate-900 text-white font-bold border-t-2 border-slate-700 sticky bottom-0 z-20 text-[10px]">
                  <tr>
                    <td colSpan={3} className="p-2.5 text-right uppercase font-black bg-slate-900">
                      Total Seluruh Wilayah
                    </td>
                    <td className="p-2.5 text-center bg-slate-900">
                      {new Set(activeRecords.map((r) => r.kodeDesa).filter(Boolean)).size}
                    </td>
                    <td className="p-2.5 text-center bg-slate-900">
                      {new Set(activeRecords.map((r) => (r.namaPoktan || '').trim()).filter(Boolean)).size}
                    </td>
                    <td className="p-2.5 text-center text-purple-300 bg-slate-900">
                      {new Set(activeRecords.map((r) => (r.kodeKios || r.namaKios || '').trim()).filter(Boolean)).size}
                    </td>
                    <td className="p-2.5 text-center text-emerald-300 font-black bg-slate-900">
                      {activeFarmers.length} NIK
                    </td>
                    <td className="p-2.5 text-right bg-slate-900">
                      {formatHa(wilayahSummary.reduce((acc, w) => acc + w.totalLuasHa, 0))}
                    </td>
                    <td className="p-2.5 text-right text-blue-300 bg-slate-900">
                      {formatKg(wilayahSummary.reduce((acc, w) => acc + w.ureaKg, 0))}
                    </td>
                    <td className="p-2.5 text-right text-emerald-300 bg-slate-900">
                      {formatKg(wilayahSummary.reduce((acc, w) => acc + w.npkKg, 0))}
                    </td>
                    <td className="p-2.5 text-right text-purple-300 bg-slate-900">
                      {formatKg(wilayahSummary.reduce((acc, w) => acc + w.sp36Kg, 0))}
                    </td>
                    <td className="p-2.5 text-right text-indigo-300 bg-slate-900">
                      {formatKg(wilayahSummary.reduce((acc, w) => acc + w.zaKg, 0))}
                    </td>
                    <td className="p-2.5 text-right text-amber-300 bg-slate-900">
                      {formatKg(wilayahSummary.reduce((acc, w) => acc + w.organikKg, 0))}
                    </td>
                    <td className="p-2.5 text-right text-lime-300 bg-slate-900">
                      {formatKg(wilayahSummary.reduce((acc, w) => acc + w.organikCairKg, 0))}
                    </td>
                    <td className="p-2.5 text-right text-teal-300 bg-slate-900">
                      {formatKg(wilayahSummary.reduce((acc, w) => acc + w.npkFormulaKg, 0))}
                    </td>
                    <td className="p-2.5 text-right bg-emerald-800 text-white font-black">
                      {formatKg(wilayahSummary.reduce((acc, w) => acc + w.totalPupukKg, 0))}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}

      {/* Sub-tab 1: Rekap per Petani with Sticky Table Header */}
      {activeSubTab === 'per_petani' && (
        <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs overflow-hidden space-y-3 p-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder="Cari Petani, NIK, Poktan..."
                className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div className="text-[11px] text-slate-500">
              Menampilkan {paginatedFarmers.length} dari {filteredFarmers.length} Petani
            </div>
          </div>

          <div className="max-h-[65vh] overflow-y-auto border border-slate-200 rounded-xl shadow-xs">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-slate-100 text-slate-700 font-bold uppercase border-b border-slate-200 sticky top-0 z-20 shadow-xs text-[10px]">
                <tr>
                  <th className="p-2.5 bg-slate-100">No KTP (NIK)</th>
                  <th className="p-2.5 bg-slate-100">Nama Petani</th>
                  <th className="p-2.5 bg-slate-100">Kelompok Tani (Poktan)</th>
                  <th className="p-2.5 bg-slate-100">Kios Pengecer (PPTS)</th>
                  <th className="p-2.5 bg-slate-100">Komoditas</th>
                  <th className="p-2.5 bg-slate-100 text-right">Luas (Ha)</th>
                  <th className="p-2.5 bg-slate-100 text-right text-blue-800">Urea</th>
                  <th className="p-2.5 bg-slate-100 text-right text-emerald-800">NPK</th>
                  <th className="p-2.5 bg-slate-100 text-right text-purple-800">SP-36</th>
                  <th className="p-2.5 bg-slate-100 text-right text-indigo-800">ZA</th>
                  <th className="p-2.5 bg-slate-100 text-right text-amber-800">Organik</th>
                  <th className="p-2.5 bg-slate-100 text-right text-lime-800">Org Cair</th>
                  <th className="p-2.5 bg-slate-100 text-right text-teal-800">NPK Khusus</th>
                  <th className="p-2.5 bg-slate-100 text-right bg-emerald-100 text-emerald-950 font-black">Grand Total</th>
                  <th className="p-2.5 bg-slate-100 text-center">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {paginatedFarmers.map((f) => (
                  <tr key={f.ktp} className="hover:bg-slate-50">
                    <td className="p-2.5 font-mono font-medium text-slate-700">{f.ktp}</td>
                    <td className="p-2.5 font-bold text-slate-900">{f.namaPetani}</td>
                    <td className="p-2.5 font-medium text-slate-700">{f.poktanList.join(', ')}</td>
                    <td className="p-2.5">
                      {f.kiosList.map((k, kIdx) => (
                        <div key={kIdx} className="text-[11px]">
                          <span className="font-bold text-slate-900">{resolveKiosName(k.kode, k.nama)}</span>
                        </div>
                      ))}
                    </td>
                    <td className="p-2.5 text-slate-600">{f.komoditasList.join(', ') || '-'}</td>
                    <td className="p-2.5 text-right font-medium">{formatHa(f.maxLuasLahanMT)}</td>
                    <td className="p-2.5 text-right font-semibold text-blue-700">{formatKg(f.totalUrea1Tahun)}</td>
                    <td className="p-2.5 text-right font-semibold text-emerald-700">{formatKg(f.totalNpk1Tahun)}</td>
                    <td className="p-2.5 text-right font-semibold text-purple-700">{formatKg(f.totalSp361Tahun || 0)}</td>
                    <td className="p-2.5 text-right font-semibold text-indigo-700">{formatKg(f.totalZa1Tahun)}</td>
                    <td className="p-2.5 text-right font-semibold text-amber-700">{formatKg(f.totalOrganik1Tahun)}</td>
                    <td className="p-2.5 text-right font-semibold text-lime-700">{formatKg(f.totalOrganikCair1Tahun || 0)}</td>
                    <td className="p-2.5 text-right font-semibold text-teal-700">{formatKg(f.totalNpkFormula1Tahun)}</td>
                    <td className="p-2.5 text-right font-black text-emerald-900 bg-emerald-50">{formatKg(f.grandTotalPupuk1Tahun)}</td>
                    <td className="p-2.5 text-center">
                      <button
                        onClick={() => onSelectFarmer(f)}
                        className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold cursor-pointer"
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
            <div className="flex items-center justify-between pt-2 text-xs">
              <span className="text-slate-500">
                Halaman {currentPage} dari {totalPages}
              </span>
              <div className="flex gap-1">
                <button
                  disabled={currentPage === 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="px-2.5 py-1 rounded bg-slate-100 disabled:opacity-50 font-semibold cursor-pointer"
                >
                  Sebelumnya
                </button>
                <button
                  disabled={currentPage === totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="px-2.5 py-1 rounded bg-slate-100 disabled:opacity-50 font-semibold cursor-pointer"
                >
                  Selanjutnya
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Sub-tab 2: Rekap per Musim Tanam */}
      {activeSubTab === 'per_musim_tanam' && (
        <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs p-4 space-y-4">
          <div>
            <h3 className="text-xs sm:text-sm font-bold text-slate-900">Perbandingan Alokasi Antar Musim Tanam (MT)</h3>
            <p className="text-[11px] text-slate-500">Distribusi kuota alokasi pupuk bersubsidi sepanjang 1 tahun kalender tanam (Semua 7 Jenis Pupuk)</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {/* MT1 */}
            <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/40 text-xs">
              <div className="flex items-center justify-between pb-2.5 border-b border-emerald-200 font-bold">
                <span className="flex items-center gap-1.5 text-emerald-950">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-600"></span>
                  MT1 (Rendeng)
                </span>
                <span className="text-emerald-700">{formatHa(mtSummary.mt1.luas)} Ha</span>
              </div>
              <div className="mt-3 space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-600">Urea:</span>
                  <span className="font-bold text-blue-700">{formatKg(mtSummary.mt1.urea)} Kg</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">NPK Phonska:</span>
                  <span className="font-bold text-emerald-700">{formatKg(mtSummary.mt1.npk)} Kg</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">SP-36:</span>
                  <span className="font-bold text-purple-700">{formatKg(mtSummary.mt1.sp36)} Kg</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">ZA:</span>
                  <span className="font-bold text-indigo-700">{formatKg(mtSummary.mt1.za)} Kg</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Organik:</span>
                  <span className="font-bold text-amber-700">{formatKg(mtSummary.mt1.organik)} Kg</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Organik Cair:</span>
                  <span className="font-bold text-lime-700">{formatKg(mtSummary.mt1.organikCair)} L</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">NPK Formula Khusus:</span>
                  <span className="font-bold text-teal-700">{formatKg(mtSummary.mt1.npkFormula)} Kg</span>
                </div>
                <div className="flex justify-between pt-2 text-xs font-black text-emerald-950 border-t border-emerald-200">
                  <span>Total MT1:</span>
                  <span>{formatKg(mtSummary.mt1.total)} Kg</span>
                </div>
              </div>
            </div>

            {/* MT2 */}
            <div className="p-4 rounded-xl border border-teal-200 bg-teal-50/40 text-xs">
              <div className="flex items-center justify-between pb-2.5 border-b border-teal-200 font-bold">
                <span className="flex items-center gap-1.5 text-teal-950">
                  <span className="w-2.5 h-2.5 rounded-full bg-teal-600"></span>
                  MT2 (Gadu I)
                </span>
                <span className="text-teal-700">{formatHa(mtSummary.mt2.luas)} Ha</span>
              </div>
              <div className="mt-3 space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-600">Urea:</span>
                  <span className="font-bold text-blue-700">{formatKg(mtSummary.mt2.urea)} Kg</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">NPK Phonska:</span>
                  <span className="font-bold text-emerald-700">{formatKg(mtSummary.mt2.npk)} Kg</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">SP-36:</span>
                  <span className="font-bold text-purple-700">{formatKg(mtSummary.mt2.sp36)} Kg</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">ZA:</span>
                  <span className="font-bold text-indigo-700">{formatKg(mtSummary.mt2.za)} Kg</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Organik:</span>
                  <span className="font-bold text-amber-700">{formatKg(mtSummary.mt2.organik)} Kg</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Organik Cair:</span>
                  <span className="font-bold text-lime-700">{formatKg(mtSummary.mt2.organikCair)} L</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">NPK Formula Khusus:</span>
                  <span className="font-bold text-teal-700">{formatKg(mtSummary.mt2.npkFormula)} Kg</span>
                </div>
                <div className="flex justify-between pt-2 text-xs font-black text-teal-950 border-t border-teal-200">
                  <span>Total MT2:</span>
                  <span>{formatKg(mtSummary.mt2.total)} Kg</span>
                </div>
              </div>
            </div>

            {/* MT3 */}
            <div className="p-4 rounded-xl border border-amber-200 bg-amber-50/40 text-xs">
              <div className="flex items-center justify-between pb-2.5 border-b border-amber-200 font-bold">
                <span className="flex items-center gap-1.5 text-amber-950">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-600"></span>
                  MT3 (Palawija)
                </span>
                <span className="text-amber-700">{formatHa(mtSummary.mt3.luas)} Ha</span>
              </div>
              <div className="mt-3 space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-600">Urea:</span>
                  <span className="font-bold text-blue-700">{formatKg(mtSummary.mt3.urea)} Kg</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">NPK Phonska:</span>
                  <span className="font-bold text-emerald-700">{formatKg(mtSummary.mt3.npk)} Kg</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">SP-36:</span>
                  <span className="font-bold text-purple-700">{formatKg(mtSummary.mt3.sp36)} Kg</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">ZA:</span>
                  <span className="font-bold text-indigo-700">{formatKg(mtSummary.mt3.za)} Kg</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Organik:</span>
                  <span className="font-bold text-amber-700">{formatKg(mtSummary.mt3.organik)} Kg</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Organik Cair:</span>
                  <span className="font-bold text-lime-700">{formatKg(mtSummary.mt3.organikCair)} L</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">NPK Formula Khusus:</span>
                  <span className="font-bold text-teal-700">{formatKg(mtSummary.mt3.npkFormula)} Kg</span>
                </div>
                <div className="flex justify-between pt-2 text-xs font-black text-amber-950 border-t border-amber-200">
                  <span>Total MT3:</span>
                  <span>{formatKg(mtSummary.mt3.total)} Kg</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Sub-tab 3: Rekap per Komoditas with Sticky Table Header */}
      {activeSubTab === 'per_komoditas' && (
        <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs p-4 space-y-3">
          <div>
            <h3 className="text-xs sm:text-sm font-bold text-slate-900">Rekapitulasi Alokasi Berdasarkan Komoditas</h3>
            <p className="text-[11px] text-slate-500">Subsidi difokuskan pada komoditas pokok pangan dan perkebunan rakyat (7 Jenis Pupuk).</p>
          </div>

          <div className="max-h-[65vh] overflow-y-auto border border-slate-200 rounded-xl shadow-xs">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-slate-100 text-slate-700 font-bold uppercase border-b border-slate-200 sticky top-0 z-20 shadow-xs text-[10px]">
                <tr>
                  <th className="p-2.5 bg-slate-100">Komoditas</th>
                  <th className="p-2.5 bg-slate-100">Subsektor</th>
                  <th className="p-2.5 bg-slate-100 text-center">Petani</th>
                  <th className="p-2.5 bg-slate-100 text-right">Luas (Ha)</th>
                  <th className="p-2.5 bg-slate-100 text-right text-blue-800">Urea</th>
                  <th className="p-2.5 bg-slate-100 text-right text-emerald-800">NPK</th>
                  <th className="p-2.5 bg-slate-100 text-right text-purple-800">SP-36</th>
                  <th className="p-2.5 bg-slate-100 text-right text-indigo-800">ZA</th>
                  <th className="p-2.5 bg-slate-100 text-right text-amber-800">Organik</th>
                  <th className="p-2.5 bg-slate-100 text-right text-lime-800">Org Cair</th>
                  <th className="p-2.5 bg-slate-100 text-right text-teal-800">NPK Khusus</th>
                  <th className="p-2.5 bg-slate-100 text-right bg-emerald-100 text-emerald-950 font-black">Total Pupuk</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {commodityList.map((c, i) => (
                  <tr key={i} className="hover:bg-slate-50">
                    <td className="p-2.5 font-bold text-slate-900">{c.komoditas}</td>
                    <td className="p-2.5 text-slate-600">{c.subsektor}</td>
                    <td className="p-2.5 text-center font-semibold text-slate-800">{c.totalPetani} NIK</td>
                    <td className="p-2.5 text-right font-medium">{formatHa(c.totalLuasHa)}</td>
                    <td className="p-2.5 text-right font-semibold text-blue-700">{formatKg(c.ureaKg)}</td>
                    <td className="p-2.5 text-right font-semibold text-emerald-700">{formatKg(c.npkKg)}</td>
                    <td className="p-2.5 text-right font-semibold text-purple-700">{formatKg(c.sp36Kg)}</td>
                    <td className="p-2.5 text-right font-semibold text-indigo-700">{formatKg(c.zaKg)}</td>
                    <td className="p-2.5 text-right font-semibold text-amber-700">{formatKg(c.organikKg)}</td>
                    <td className="p-2.5 text-right font-semibold text-lime-700">{formatKg(c.organikCairKg)}</td>
                    <td className="p-2.5 text-right font-semibold text-teal-700">{formatKg(c.npkFormulaKg)}</td>
                    <td className="p-2.5 text-right font-black text-emerald-900 bg-emerald-50">{formatKg(c.totalPupukKg)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Sub-tab 4: Rekap per Poktan with Sticky Table Header */}
      {activeSubTab === 'per_poktan' && (
        <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchPoktan}
                onChange={(e) => setSearchPoktan(e.target.value)}
                placeholder="Cari Kelompok Tani atau Gapoktan..."
                className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div className="text-[11px] text-slate-500">
              Total {filteredPoktanList.length} Kelompok Tani Terpilah Per Desa
            </div>
          </div>

          <div className="max-h-[65vh] overflow-y-auto border border-slate-200 rounded-xl shadow-xs">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-slate-100 text-slate-700 font-bold uppercase border-b border-slate-200 sticky top-0 z-20 shadow-xs text-[10px]">
                <tr>
                  <th className="p-2.5 bg-slate-100">No</th>
                  <th className="p-2.5 bg-slate-100">Nama Kelompok Tani (Poktan)</th>
                  <th className="p-2.5 bg-slate-100">Desa / Wilayah</th>
                  <th className="p-2.5 bg-slate-100">Gapoktan</th>
                  <th className="p-2.5 bg-slate-100 text-center">Petani</th>
                  <th className="p-2.5 bg-slate-100 text-right">Luas (Ha)</th>
                  <th className="p-2.5 bg-slate-100 text-right text-blue-800">Urea</th>
                  <th className="p-2.5 bg-slate-100 text-right text-emerald-800">NPK</th>
                  <th className="p-2.5 bg-slate-100 text-right text-purple-800">SP-36</th>
                  <th className="p-2.5 bg-slate-100 text-right text-indigo-800">ZA</th>
                  <th className="p-2.5 bg-slate-100 text-right text-amber-800">Organik</th>
                  <th className="p-2.5 bg-slate-100 text-right text-lime-800">Org Cair</th>
                  <th className="p-2.5 bg-slate-100 text-right text-teal-800">NPK Khusus</th>
                  <th className="p-2.5 bg-slate-100 text-right bg-emerald-100 text-emerald-950 font-black">Grand Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredPoktanList.map((p, idx) => (
                  <tr key={idx} className="hover:bg-slate-50">
                    <td className="p-2.5 font-mono text-slate-400">{idx + 1}</td>
                    <td className="p-2.5 font-bold text-slate-900">{p.namaPoktan}</td>
                    <td className="p-2.5">
                      <div className="font-extrabold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md inline-block text-[11px]">
                        {p.namaDesa}
                      </div>
                      <div className="text-[10px] text-slate-500 font-semibold mt-0.5">
                        Kec. {p.namaKecamatan} &bull; {p.namaKabupaten}
                      </div>
                    </td>
                    <td className="p-2.5 text-slate-600">{p.gapoktan}</td>
                    <td className="p-2.5 text-center font-bold text-slate-800">{p.petani.size} NIK</td>
                    <td className="p-2.5 text-right font-medium">{formatHa(p.luasLahan)}</td>
                    <td className="p-2.5 text-right font-semibold text-blue-700">{formatKg(p.urea)}</td>
                    <td className="p-2.5 text-right font-semibold text-emerald-700">{formatKg(p.npk)}</td>
                    <td className="p-2.5 text-right font-semibold text-purple-700">{formatKg(p.sp36)}</td>
                    <td className="p-2.5 text-right font-semibold text-indigo-700">{formatKg(p.za)}</td>
                    <td className="p-2.5 text-right font-semibold text-amber-700">{formatKg(p.organik)}</td>
                    <td className="p-2.5 text-right font-semibold text-lime-700">{formatKg(p.organikCair)}</td>
                    <td className="p-2.5 text-right font-semibold text-teal-700">{formatKg(p.npkFormula)}</td>
                    <td className="p-2.5 text-right font-black text-emerald-900 bg-emerald-50">{formatKg(p.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Sub-tab 5: Kios Pengecer Resmi (PPTS) with Sticky Table Header */}
      {activeSubTab === 'per_kios' && (
        <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchKios}
                onChange={(e) => setSearchKios(e.target.value)}
                placeholder="Cari Kode atau Nama Kios Pengecer..."
                className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div className="text-[11px] text-slate-500">
              Total {filteredKiosList.length} Kios Pengecer (PPTS)
            </div>
          </div>

          <div className="max-h-[65vh] overflow-y-auto border border-slate-200 rounded-xl shadow-xs">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-slate-100 text-slate-700 font-bold uppercase border-b border-slate-200 sticky top-0 z-20 shadow-xs text-[10px]">
                <tr>
                  <th className="p-2.5 bg-slate-100">No</th>
                  <th className="p-2.5 bg-slate-100">Kode Pengecer (PPTS)</th>
                  <th className="p-2.5 bg-slate-100">Nama Kios Pengecer Resmi</th>
                  <th className="p-2.5 bg-slate-100 text-center">Petani Dilayani</th>
                  <th className="p-2.5 bg-slate-100 text-right text-blue-800">Urea</th>
                  <th className="p-2.5 bg-slate-100 text-right text-emerald-800">NPK</th>
                  <th className="p-2.5 bg-slate-100 text-right text-purple-800">SP-36</th>
                  <th className="p-2.5 bg-slate-100 text-right text-indigo-800">ZA</th>
                  <th className="p-2.5 bg-slate-100 text-right text-amber-800">Organik</th>
                  <th className="p-2.5 bg-slate-100 text-right text-lime-800">Org Cair</th>
                  <th className="p-2.5 bg-slate-100 text-right text-teal-800">NPK Khusus</th>
                  <th className="p-2.5 bg-slate-100 text-right bg-emerald-100 text-emerald-950 font-black">Total Kuota Kios</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredKiosList.map((k, idx) => {
                  const displayName = resolveKiosName(k.kode, k.nama);
                  return (
                    <tr key={idx} className="hover:bg-slate-50">
                      <td className="p-2.5 font-mono text-slate-400">{idx + 1}</td>
                      <td className="p-2.5 font-mono font-bold text-purple-700">{k.kode}</td>
                      <td className="p-2.5 font-extrabold text-slate-900">{displayName}</td>
                      <td className="p-2.5 text-center font-bold text-slate-800">{k.petani.size} NIK</td>
                      <td className="p-2.5 text-right font-semibold text-blue-700">{formatKg(k.urea)}</td>
                      <td className="p-2.5 text-right font-semibold text-emerald-700">{formatKg(k.npk)}</td>
                      <td className="p-2.5 text-right font-semibold text-purple-700">{formatKg(k.sp36)}</td>
                      <td className="p-2.5 text-right font-semibold text-indigo-700">{formatKg(k.za)}</td>
                      <td className="p-2.5 text-right font-semibold text-amber-700">{formatKg(k.organik)}</td>
                      <td className="p-2.5 text-right font-semibold text-lime-700">{formatKg(k.organikCair)}</td>
                      <td className="p-2.5 text-right font-semibold text-teal-700">{formatKg(k.npkFormula)}</td>
                      <td className="p-2.5 text-right font-black text-emerald-900 bg-emerald-50">{formatKg(k.total)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
