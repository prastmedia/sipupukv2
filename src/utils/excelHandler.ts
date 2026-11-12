import * as XLSX from 'xlsx';
import { PetaniRecord, FarmerAggregated } from '../types/fertilizer';
import { WilayahSummary } from './analytics';
import { resolveKiosName } from './kiosUtils';
import { RegisteredDesa } from './desaUtils';

// Standard 34-column header format of e-RDKK as specified:
// Nama Penyuluh, Kode Desa, Kode Kios Pengecer, Nama Kios Pengecer, Gapoktan, Nama Poktan, Nama Petani, KTP, Tempat Lahir, Tanggal Lahir, Nama Ibu Kandung, Alamat, Subsektor, Komoditas MT1, Luas Lahan (Ha) MT1, Pupuk Urea (Kg) MT1, Pupuk NPK (Kg) MT1, Pupuk NPK Formula (Kg) MT1, Pupuk Organik (Kg) MT1, Pupuk ZA (Kg) MT1, Komoditas MT2, Luas Lahan (Ha) MT2, Pupuk Urea (Kg) MT2, Pupuk NPK (Kg) MT2, Pupuk NPK Formula (Kg) MT2, Pupuk Organik (Kg) MT2, Pupuk ZA (Kg) MT2, Komoditas MT3, Luas Lahan (Ha) MT3, Pupuk Urea (Kg) MT3, Pupuk NPK (Kg) MT3, Pupuk NPK Formula (Kg) MT3, Pupuk Organik (Kg) MT3, Pupuk ZA (Kg) MT3
export const ERDKK_STANDARD_HEADERS = [
  'Nama Penyuluh',
  'Kode Desa',
  'Kode Kios Pengecer',
  'Nama Kios Pengecer',
  'Gapoktan',
  'Nama Poktan',
  'Nama Petani',
  'KTP',
  'Tempat Lahir',
  'Tanggal Lahir',
  'Nama Ibu Kandung',
  'Alamat',
  'Subsektor',
  // MT1
  'Komoditas MT1',
  'Luas Lahan (Ha) MT1',
  'Pupuk Urea (Kg) MT1',
  'Pupuk NPK (Kg) MT1',
  'Pupuk NPK Formula (Kg) MT1',
  'Pupuk Organik (Kg) MT1',
  'Pupuk ZA (Kg) MT1',
  // MT2
  'Komoditas MT2',
  'Luas Lahan (Ha) MT2',
  'Pupuk Urea (Kg) MT2',
  'Pupuk NPK (Kg) MT2',
  'Pupuk NPK Formula (Kg) MT2',
  'Pupuk Organik (Kg) MT2',
  'Pupuk ZA (Kg) MT2',
  // MT3
  'Komoditas MT3',
  'Luas Lahan (Ha) MT3',
  'Pupuk Urea (Kg) MT3',
  'Pupuk NPK (Kg) MT3',
  'Pupuk NPK Formula (Kg) MT3',
  'Pupuk Organik (Kg) MT3',
  'Pupuk ZA (Kg) MT3',
];

export const EXCEL_HEADERS = [
  'Kabupaten',
  'Kecamatan',
  'Nama Penyuluh',
  'Kode Desa',
  'Kode Kios Pengecer',
  'Nama Kios Pengecer',
  'Gapoktan',
  'Nama Poktan',
  'Nama Petani',
  'KTP',
  'Tempat Lahir',
  'Tanggal Lahir',
  'Nama Ibu Kandung',
  'Alamat',
  'Subsektor',
  // MT1
  'Komoditas MT1',
  'Luas Lahan (Ha) MT1',
  'Pupuk Urea (Kg) MT1',
  'Pupuk NPK (Kg) MT1',
  'Pupuk NPK Formula (Kg) MT1',
  'Pupuk Organik (Kg) MT1',
  'Pupuk ZA (Kg) MT1',
  // MT2
  'Komoditas MT2',
  'Luas Lahan (Ha) MT2',
  'Pupuk Urea (Kg) MT2',
  'Pupuk NPK (Kg) MT2',
  'Pupuk NPK Formula (Kg) MT2',
  'Pupuk Organik (Kg) MT2',
  'Pupuk ZA (Kg) MT2',
  // MT3
  'Komoditas MT3',
  'Luas Lahan (Ha) MT3',
  'Pupuk Urea (Kg) MT3',
  'Pupuk NPK (Kg) MT3',
  'Pupuk NPK Formula (Kg) MT3',
  'Pupuk Organik (Kg) MT3',
  'Pupuk ZA (Kg) MT3',
];

export const BRAND_FOOTER_ROW = [
  "powered by si-pupuk https://sipupukv2.vercel.app inovasi PUD Klaten by Prast'15_AR",
];

export function buildReportTitleHeader(title: string, filterInfo?: string): string[][] {
  const fText = filterInfo ? `JUDUL FILTER / WILAYAH: ${filterInfo}` : 'FILTER / WILAYAH: SEMUA DATA (GLOBAL)';
  return [
    [`SI-PUPUK - ${title.toUpperCase()}`],
    [fText],
    [`WAKTU CETAK: ${new Date().toLocaleDateString('id-ID')} ${new Date().toLocaleTimeString('id-ID')} WIB`],
    [''],
  ];
}

export function exportMasterDataToExcel(
  records: PetaniRecord[],
  fileName = 'Master_Data_Pupuk_Subsidi.xlsx',
  filterInfo?: string
) {
  let sumLuas1 = 0, sumU1 = 0, sumN1 = 0, sumF1 = 0, sumO1 = 0, sumZ1 = 0;
  let sumLuas2 = 0, sumU2 = 0, sumN2 = 0, sumF2 = 0, sumO2 = 0, sumZ2 = 0;
  let sumLuas3 = 0, sumU3 = 0, sumN3 = 0, sumF3 = 0, sumO3 = 0, sumZ3 = 0;

  const dataRows = records.map((r) => {
    sumLuas1 += Number(r.luasLahanMT1) || 0;
    sumU1 += Number(r.pupukUreaMT1) || 0;
    sumN1 += Number(r.pupukNpkMT1) || 0;
    sumF1 += Number(r.pupukNpkFormulaMT1) || 0;
    sumO1 += Number(r.pupukOrganikMT1) || 0;
    sumZ1 += Number(r.pupukZaMT1) || 0;

    sumLuas2 += Number(r.luasLahanMT2) || 0;
    sumU2 += Number(r.pupukUreaMT2) || 0;
    sumN2 += Number(r.pupukNpkMT2) || 0;
    sumF2 += Number(r.pupukNpkFormulaMT2) || 0;
    sumO2 += Number(r.pupukOrganikMT2) || 0;
    sumZ2 += Number(r.pupukZaMT2) || 0;

    sumLuas3 += Number(r.luasLahanMT3) || 0;
    sumU3 += Number(r.pupukUreaMT3) || 0;
    sumN3 += Number(r.pupukNpkMT3) || 0;
    sumF3 += Number(r.pupukNpkFormulaMT3) || 0;
    sumO3 += Number(r.pupukOrganikMT3) || 0;
    sumZ3 += Number(r.pupukZaMT3) || 0;

    return [
      r.kabupaten || '',
      r.kecamatan || '',
      r.namaPenyuluh,
      r.kodeDesa,
      r.kodeKios,
      r.namaKios,
      r.gapoktan,
      r.namaPoktan,
      r.namaPetani,
      r.ktp,
      r.tempatLahir,
      r.tanggalLahir,
      r.namaIbuKandung,
      r.alamat,
      r.subsektor,
      // MT1
      r.komoditasMT1,
      r.luasLahanMT1,
      r.pupukUreaMT1,
      r.pupukNpkMT1,
      r.pupukNpkFormulaMT1,
      r.pupukOrganikMT1,
      r.pupukZaMT1,
      // MT2
      r.komoditasMT2,
      r.luasLahanMT2,
      r.pupukUreaMT2,
      r.pupukNpkMT2,
      r.pupukNpkFormulaMT2,
      r.pupukOrganikMT2,
      r.pupukZaMT2,
      // MT3
      r.komoditasMT3,
      r.luasLahanMT3,
      r.pupukUreaMT3,
      r.pupukNpkMT3,
      r.pupukNpkFormulaMT3,
      r.pupukOrganikMT3,
      r.pupukZaMT3,
    ];
  });

  const totalRow = [
    'JUMLAH TOTAL (SUM)', '', '', '', '', '', '', '', '', '', '', '', '', '', '',
    '', sumLuas1, sumU1, sumN1, sumF1, sumO1, sumZ1,
    '', sumLuas2, sumU2, sumN2, sumF2, sumO2, sumZ2,
    '', sumLuas3, sumU3, sumN3, sumF3, sumO3, sumZ3
  ];

  const titleHeader = buildReportTitleHeader('MASTER DATA PETANI E-RDKK', filterInfo);
  const allSheetRows = [
    ...titleHeader,
    EXCEL_HEADERS,
    ...dataRows,
    totalRow,
    [''],
    BRAND_FOOTER_ROW,
  ];

  const worksheet = XLSX.utils.aoa_to_sheet(allSheetRows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Master Data Petani');
  XLSX.writeFile(workbook, fileName);
}

export function exportAuditReportToExcel(
  farmers: FarmerAggregated[],
  fileName = 'Laporan_Audit_Anomali_NIK.xlsx',
  filterInfo?: string
) {
  const headers = [
    'NIK / No KTP',
    'Nama Petani',
    'Status Anomali',
    'Jumlah Poktan',
    'Daftar Poktan',
    'Jumlah Kios',
    'Daftar Kios Pengecer',
    'Jumlah Record Duplikat',
    'Maks Luas Lahan (Ha)',
    'Total Urea 1 Thn (Kg)',
    'Total NPK 1 Thn (Kg)',
    'Total NPK Formula 1 Thn (Kg)',
    'Total Organik 1 Thn (Kg)',
    'Total ZA 1 Thn (Kg)',
    'Grand Total Pupuk (Kg)',
    'Rincian Catatan Indikasi Anomali',
  ];

  let sumMaxLuas = 0, sumUrea = 0, sumNpk = 0, sumNpkFormula = 0, sumOrganik = 0, sumZa = 0, sumGrandTotal = 0;

  const rows = farmers.map((f) => {
    let statusText = 'Normal';
    if (f.isMultiPoktan && f.isMultiKios) statusText = 'Multi-Poktan & Multi-Kios';
    else if (f.isMultiPoktan) statusText = 'Multi-Poktan';
    else if (f.isMultiKios) statusText = 'Multi-Kios';
    else if (f.isDuplicateEntry) statusText = 'Duplikasi Data';
    else if (f.isExceedingMaxLand) statusText = 'Lahan > 2 Ha';

    sumMaxLuas += Number(f.maxLuasLahanMT) || 0;
    sumUrea += Number(f.totalUrea1Tahun) || 0;
    sumNpk += Number(f.totalNpk1Tahun) || 0;
    sumNpkFormula += Number(f.totalNpkFormula1Tahun) || 0;
    sumOrganik += Number(f.totalOrganik1Tahun) || 0;
    sumZa += Number(f.totalZa1Tahun) || 0;
    sumGrandTotal += Number(f.grandTotalPupuk1Tahun) || 0;

    return [
      f.ktp,
      f.namaPetani,
      statusText,
      f.poktanList.length,
      f.poktanList.join('; '),
      f.kiosList.length,
      f.kiosList.map((k) => `${k.nama} (${k.kode})`).join('; '),
      f.records.length,
      f.maxLuasLahanMT,
      f.totalUrea1Tahun,
      f.totalNpk1Tahun,
      f.totalNpkFormula1Tahun,
      f.totalOrganik1Tahun,
      f.totalZa1Tahun,
      f.grandTotalPupuk1Tahun,
      f.anomalyReasons.join(' | ') || 'Data terverifikasi valid',
    ];
  });

  const totalRow = [
    'JUMLAH TOTAL (SUM)', '', '', '', '', '', '', '',
    sumMaxLuas, sumUrea, sumNpk, sumNpkFormula, sumOrganik, sumZa, sumGrandTotal, ''
  ];

  const titleHeader = buildReportTitleHeader('AUDIT INTEGRITAS & ANOMALI NIK PETANI', filterInfo);
  const allSheetRows = [
    ...titleHeader,
    headers,
    ...rows,
    totalRow,
    [''],
    BRAND_FOOTER_ROW,
  ];

  const worksheet = XLSX.utils.aoa_to_sheet(allSheetRows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Hasil Audit Integritas Data');
  XLSX.writeFile(workbook, fileName);
}

export function exportRekap1TahunToExcel(
  farmers: FarmerAggregated[],
  fileName = 'Rekapitulasi_Alokasi_1Tahun_By_NIK.xlsx',
  filterInfo?: string
) {
  const headers = [
    'No KTP (NIK)',
    'Nama Petani',
    'Kabupaten',
    'Kecamatan',
    'Nama Ibu Kandung',
    'Desa',
    'Poktan',
    'Kios Pengecer',
    'Komoditas Terdaftar',
    // MT1
    'Luas MT1 (Ha)',
    'Urea MT1 (Kg)',
    'NPK MT1 (Kg)',
    'NPK Form MT1 (Kg)',
    'Organik MT1 (Kg)',
    'ZA MT1 (Kg)',
    'SP-36 MT1 (Kg)',
    'Org Cair MT1 (L)',
    'Total MT1 (Kg)',
    // MT2
    'Luas MT2 (Ha)',
    'Urea MT2 (Kg)',
    'NPK MT2 (Kg)',
    'NPK Form MT2 (Kg)',
    'Organik MT2 (Kg)',
    'ZA MT2 (Kg)',
    'SP-36 MT2 (Kg)',
    'Org Cair MT2 (L)',
    'Total MT2 (Kg)',
    // MT3
    'Luas MT3 (Ha)',
    'Urea MT3 (Kg)',
    'NPK MT3 (Kg)',
    'NPK Form MT3 (Kg)',
    'Organik MT3 (Kg)',
    'ZA MT3 (Kg)',
    'SP-36 MT3 (Kg)',
    'Org Cair MT3 (L)',
    'Total MT3 (Kg)',
    // 1 Tahun Total
    'Total Urea 1 Thn (Kg)',
    'Total NPK 1 Thn (Kg)',
    'Total NPK Form 1 Thn (Kg)',
    'Total Organik 1 Thn (Kg)',
    'Total ZA 1 Thn (Kg)',
    'Total SP-36 1 Thn (Kg)',
    'Total Org Cair 1 Thn (L)',
    'GRAND TOTAL 1 THN (Kg)',
  ];

  let sumLuas1 = 0, sumU1 = 0, sumN1 = 0, sumF1 = 0, sumO1 = 0, sumZ1 = 0, sumSp1 = 0, sumCair1 = 0, sumT1 = 0;
  let sumLuas2 = 0, sumU2 = 0, sumN2 = 0, sumF2 = 0, sumO2 = 0, sumZ2 = 0, sumSp2 = 0, sumCair2 = 0, sumT2 = 0;
  let sumLuas3 = 0, sumU3 = 0, sumN3 = 0, sumF3 = 0, sumO3 = 0, sumZ3 = 0, sumSp3 = 0, sumCair3 = 0, sumT3 = 0;
  let sumTotalUrea = 0, sumTotalNpk = 0, sumTotalNpkForm = 0, sumTotalOrganik = 0, sumTotalZa = 0, sumTotalSp36 = 0, sumTotalOrgCair = 0, sumGrandTotal = 0;

  const rows = farmers.map((f) => {
    sumLuas1 += Number(f.totalLuasLahanMT1) || 0;
    sumU1 += Number(f.ureaMT1) || 0;
    sumN1 += Number(f.npkMT1) || 0;
    sumF1 += Number(f.npkFormulaMT1) || 0;
    sumO1 += Number(f.organikMT1) || 0;
    sumZ1 += Number(f.zaMT1) || 0;
    sumSp1 += Number(f.sp36MT1) || 0;
    sumCair1 += Number(f.organikCairMT1) || 0;
    sumT1 += Number(f.totalMT1) || 0;

    sumLuas2 += Number(f.totalLuasLahanMT2) || 0;
    sumU2 += Number(f.ureaMT2) || 0;
    sumN2 += Number(f.npkMT2) || 0;
    sumF2 += Number(f.npkFormulaMT2) || 0;
    sumO2 += Number(f.organikMT2) || 0;
    sumZ2 += Number(f.zaMT2) || 0;
    sumSp2 += Number(f.sp36MT2) || 0;
    sumCair2 += Number(f.organikCairMT2) || 0;
    sumT2 += Number(f.totalMT2) || 0;

    sumLuas3 += Number(f.totalLuasLahanMT3) || 0;
    sumU3 += Number(f.ureaMT3) || 0;
    sumN3 += Number(f.npkMT3) || 0;
    sumF3 += Number(f.npkFormulaMT3) || 0;
    sumO3 += Number(f.organikMT3) || 0;
    sumZ3 += Number(f.zaMT3) || 0;
    sumSp3 += Number(f.sp36MT3) || 0;
    sumCair3 += Number(f.organikCairMT3) || 0;
    sumT3 += Number(f.totalMT3) || 0;

    sumTotalUrea += Number(f.totalUrea1Tahun) || 0;
    sumTotalNpk += Number(f.totalNpk1Tahun) || 0;
    sumTotalNpkForm += Number(f.totalNpkFormula1Tahun) || 0;
    sumTotalOrganik += Number(f.totalOrganik1Tahun) || 0;
    sumTotalZa += Number(f.totalZa1Tahun) || 0;
    sumTotalSp36 += Number(f.totalSp361Tahun) || 0;
    sumTotalOrgCair += Number(f.totalOrganikCair1Tahun) || 0;
    sumGrandTotal += Number(f.grandTotalPupuk1Tahun) || 0;

    return [
      f.ktp,
      f.namaPetani,
      f.kabupatenList.join(', '),
      f.kecamatanList.join(', '),
      f.namaIbuKandung,
      f.desaList.join(', '),
      f.poktanList.join(', '),
      f.kiosList.map((k) => k.nama).join(', '),
      f.komoditasList.join(', '),
      // MT1
      f.totalLuasLahanMT1,
      f.ureaMT1,
      f.npkMT1,
      f.npkFormulaMT1,
      f.organikMT1,
      f.zaMT1,
      f.sp36MT1 || 0,
      f.organikCairMT1 || 0,
      f.totalMT1,
      // MT2
      f.totalLuasLahanMT2,
      f.ureaMT2,
      f.npkMT2,
      f.npkFormulaMT2,
      f.organikMT2,
      f.zaMT2,
      f.sp36MT2 || 0,
      f.organikCairMT2 || 0,
      f.totalMT2,
      // MT3
      f.totalLuasLahanMT3,
      f.ureaMT3,
      f.npkMT3,
      f.npkFormulaMT3,
      f.organikMT3,
      f.zaMT3,
      f.sp36MT3 || 0,
      f.organikCairMT3 || 0,
      f.totalMT3,
      // 1 Tahun
      f.totalUrea1Tahun,
      f.totalNpk1Tahun,
      f.totalNpkFormula1Tahun,
      f.totalOrganik1Tahun,
      f.totalZa1Tahun,
      f.totalSp361Tahun || 0,
      f.totalOrganikCair1Tahun || 0,
      f.grandTotalPupuk1Tahun,
    ];
  });

  const totalRow = [
    'JUMLAH TOTAL (SUM)', '', '', '', '', '', '', '', '',
    sumLuas1, sumU1, sumN1, sumF1, sumO1, sumZ1, sumSp1, sumCair1, sumT1,
    sumLuas2, sumU2, sumN2, sumF2, sumO2, sumZ2, sumSp2, sumCair2, sumT2,
    sumLuas3, sumU3, sumN3, sumF3, sumO3, sumZ3, sumSp3, sumCair3, sumT3,
    sumTotalUrea, sumTotalNpk, sumTotalNpkForm, sumTotalOrganik, sumTotalZa, sumTotalSp36, sumTotalOrgCair, sumGrandTotal
  ];

  const titleHeader = buildReportTitleHeader('REKAPITULASI ALOKASI PUPUK SUBSIDI 1 TAHUN PER NIK', filterInfo);
  const allSheetRows = [
    ...titleHeader,
    headers,
    ...rows,
    totalRow,
    [''],
    BRAND_FOOTER_ROW,
  ];

  const worksheet = XLSX.utils.aoa_to_sheet(allSheetRows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Rekap 1 Tahun Per Petani');
  XLSX.writeFile(workbook, fileName);
}

export function exportRekapWilayahToExcel(
  wilayahList: WilayahSummary[],
  fileName = 'Rekapitulasi_Alokasi_Per_Wilayah.xlsx',
  filterInfo?: string
) {
  const headers = [
    'Kabupaten',
    'Kecamatan',
    'Total Petani (NIK)',
    'Total Desa',
    'Total Poktan',
    'Total Kios Pengecer',
    'Maks Luas Lahan (Ha)',
    'Total Urea (Kg)',
    'Total NPK (Kg)',
    'Total NPK Formula (Kg)',
    'Total Organik (Kg)',
    'Total ZA (Kg)',
    'Total SP-36 (Kg)',
    'Total Organik Cair (L)',
    'Grand Total Pupuk (Kg)',
  ];

  let sumPetani = 0, sumDesa = 0, sumPoktan = 0, sumKios = 0, sumLuas = 0;
  let sumUrea = 0, sumNpk = 0, sumNpkFormula = 0, sumOrganik = 0, sumZa = 0, sumSp36 = 0, sumOrganikCair = 0, sumGrandTotal = 0;

  const rows = wilayahList.map((w) => {
    sumPetani += Number(w.totalPetani) || 0;
    sumDesa += Number(w.totalDesa) || 0;
    sumPoktan += Number(w.totalPoktan) || 0;
    sumKios += Number(w.totalKios) || 0;
    sumLuas += Number(w.totalLuasHa) || 0;
    sumUrea += Number(w.ureaKg) || 0;
    sumNpk += Number(w.npkKg) || 0;
    sumNpkFormula += Number(w.npkFormulaKg) || 0;
    sumOrganik += Number(w.organikKg) || 0;
    sumZa += Number(w.zaKg) || 0;
    sumSp36 += Number(w.sp36Kg) || 0;
    sumOrganikCair += Number(w.organikCairKg) || 0;
    sumGrandTotal += Number(w.totalPupukKg) || 0;

    return [
      w.kabupaten,
      w.kecamatan,
      w.totalPetani,
      w.totalDesa,
      w.totalPoktan,
      w.totalKios,
      w.totalLuasHa,
      w.ureaKg,
      w.npkKg,
      w.npkFormulaKg,
      w.organikKg,
      w.zaKg,
      w.sp36Kg || 0,
      w.organikCairKg || 0,
      w.totalPupukKg,
    ];
  });

  const totalRow = [
    'JUMLAH TOTAL (SUM)', '', sumPetani, sumDesa, sumPoktan, sumKios, sumLuas,
    sumUrea, sumNpk, sumNpkFormula, sumOrganik, sumZa, sumSp36, sumOrganikCair, sumGrandTotal
  ];

  const titleHeader = buildReportTitleHeader('REKAPITULASI ALOKASI PER WILAYAH KECAMATAN & KABUPATEN', filterInfo);
  const allSheetRows = [
    ...titleHeader,
    headers,
    ...rows,
    totalRow,
    [''],
    BRAND_FOOTER_ROW,
  ];

  const worksheet = XLSX.utils.aoa_to_sheet(allSheetRows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Rekap Per Wilayah');
  XLSX.writeFile(workbook, fileName);
}

export function downloadEmptyTemplate(fileName = 'Template_eRDKK_Pupuk_Subsidi_34_Kolom.xlsx') {
  // Official standard 34 columns of e-RDKK
  const sampleRow = [
    'Budi Santoso, S.P.',
    '32.15.08.2001',
    'KS-001',
    'UD Tani Mandiri Sejahtera',
    'Gapoktan Harapan Mulya',
    'Poktan Makmur I',
    'Sutisna',
    '3215080101800001',
    'Karawang',
    '1980-01-01',
    'Siti Rohmah',
    'Ds. Sukamaju RT 01/RW 02',
    'Tanaman Pangan',
    // MT1
    'Padi', 1.00, 200, 150, 0, 300, 0,
    // MT2
    'Padi', 1.00, 200, 150, 0, 300, 0,
    // MT3
    'Jagung', 0.80, 160, 120, 0, 200, 0,
  ];

  const worksheet = XLSX.utils.aoa_to_sheet([ERDKK_STANDARD_HEADERS, sampleRow]);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Master e-RDKK (34 Kolom)');
  XLSX.writeFile(workbook, fileName);
}

// Smart parser for Excel/CSV file upload (supports both standard 34 columns e-RDKK & 36 columns with Kab/Kec)
export async function parseExcelOrCsvFile(
  file: File,
  defaultKabupaten = '',
  defaultKecamatan = '',
  onProgress?: (processed: number, total: number, phase: string) => void
): Promise<PetaniRecord[]> {
  onProgress?.(0, 100, 'Membaca file Excel ke memori...');
  await new Promise((r) => setTimeout(r, 0));

  const buffer = await file.arrayBuffer();
  onProgress?.(0, 100, 'Mengurai struktur lembar kerja e-RDKK...');
  await new Promise((r) => setTimeout(r, 0));

  const workbook = XLSX.read(buffer, {
    type: 'array',
    dense: true,
    cellFormula: false,
    cellHTML: false,
    cellStyles: false,
  });
  const sheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[sheetName];
  const rawData: any[][] = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '' });

  if (!rawData || rawData.length < 2) {
    throw new Error('File tidak memiliki data atau tidak memiliki baris header.');
  }

  const rawHeaders = rawData[0].map((h: any) => String(h || '').trim().toLowerCase());

  // Check if standard 34-column e-RDKK format (as specified in standard order)
  const isStandard34Columns =
    rawHeaders.length >= 34 &&
    (rawHeaders[0].includes('penyuluh') || rawHeaders[0] === 'nama penyuluh') &&
    (rawHeaders[1].includes('desa') || rawHeaders[1] === 'kode desa');

  let idxKabupaten = -1;
  let idxKecamatan = -1;
  let idxNamaPenyuluh = -1;
  let idxKodeDesa = -1;
  let idxKodeKios = -1;
  let idxNamaKios = -1;
  let idxGapoktan = -1;
  let idxNamaPoktan = -1;
  let idxNamaPetani = -1;
  let idxKtp = -1;
  let idxTempatLahir = -1;
  let idxTanggalLahir = -1;
  let idxNamaIbuKandung = -1;
  let idxAlamat = -1;
  let idxSubsektor = -1;

  let idxKomoditasMT1 = -1;
  let idxLuasLahanMT1 = -1;
  let idxUreaMT1 = -1;
  let idxNpkMT1 = -1;
  let idxNpkFormulaMT1 = -1;
  let idxOrganikMT1 = -1;
  let idxZaMT1 = -1;

  let idxKomoditasMT2 = -1;
  let idxLuasLahanMT2 = -1;
  let idxUreaMT2 = -1;
  let idxNpkMT2 = -1;
  let idxNpkFormulaMT2 = -1;
  let idxOrganikMT2 = -1;
  let idxZaMT2 = -1;

  let idxKomoditasMT3 = -1;
  let idxLuasLahanMT3 = -1;
  let idxUreaMT3 = -1;
  let idxNpkMT3 = -1;
  let idxNpkFormulaMT3 = -1;
  let idxOrganikMT3 = -1;
  let idxZaMT3 = -1;

  if (isStandard34Columns) {
    idxNamaPenyuluh = 0;
    idxKodeDesa = 1;
    idxKodeKios = 2;
    idxNamaKios = 3;
    idxGapoktan = 4;
    idxNamaPoktan = 5;
    idxNamaPetani = 6;
    idxKtp = 7;
    idxTempatLahir = 8;
    idxTanggalLahir = 9;
    idxNamaIbuKandung = 10;
    idxAlamat = 11;
    idxSubsektor = 12;

    idxKomoditasMT1 = 13;
    idxLuasLahanMT1 = 14;
    idxUreaMT1 = 15;
    idxNpkMT1 = 16;
    idxNpkFormulaMT1 = 17;
    idxOrganikMT1 = 18;
    idxZaMT1 = 19;

    idxKomoditasMT2 = 20;
    idxLuasLahanMT2 = 21;
    idxUreaMT2 = 22;
    idxNpkMT2 = 23;
    idxNpkFormulaMT2 = 24;
    idxOrganikMT2 = 25;
    idxZaMT2 = 26;

    idxKomoditasMT3 = 27;
    idxLuasLahanMT3 = 28;
    idxUreaMT3 = 29;
    idxNpkMT3 = 30;
    idxNpkFormulaMT3 = 31;
    idxOrganikMT3 = 32;
    idxZaMT3 = 33;
  } else {
    const findExact = (keywords: string[]): number =>
      rawHeaders.findIndex((h) => keywords.some((k) => h === k));

    const findSmart = (exactKeys: string[], partialKeys: string[] = []): number => {
      const e = findExact(exactKeys);
      if (e !== -1) return e;
      return rawHeaders.findIndex((h) => partialKeys.some((k) => h.includes(k)));
    };

    idxKabupaten = findSmart(['kabupaten', 'nama kabupaten', 'kab'], ['kabupaten', 'kab']);
    idxKecamatan = findSmart(['kecamatan', 'nama kecamatan', 'kec'], ['kecamatan', 'kec']);
    idxNamaPenyuluh = findSmart(['nama penyuluh', 'penyuluh'], ['penyuluh']);
    idxKodeDesa = findSmart(['kode desa', 'kodedesa'], ['kode desa', 'kodedesa']);
    if (idxKodeDesa === -1) {
      idxKodeDesa = rawHeaders.findIndex((h) => h === 'desa');
    }

    idxKodeKios = findSmart(
      ['kode kios pengecer', 'kode kios', 'kode_kios', 'kode pengecer', 'kode ppts'],
      ['kode kios', 'kode pengecer', 'kode ppts']
    );
    idxNamaKios = rawHeaders.findIndex(
      (h) =>
        (h === 'nama kios pengecer' ||
          h === 'nama pengecer' ||
          h === 'nama kios' ||
          h === 'nama ppts' ||
          h === 'pengecer / ppts' ||
          h === 'nama pengecer / ppts' ||
          h === 'kios pengecer' ||
          h === 'nama kios pengecer (ppts)' ||
          h === 'pengecer' ||
          h === 'ppts' ||
          h === 'kios') &&
        !h.includes('kode')
    );
    if (idxNamaKios === -1) {
      idxNamaKios = rawHeaders.findIndex(
        (h) =>
          (h.includes('kios') || h.includes('ppts') || h.includes('pengecer')) &&
          !h.includes('kode')
      );
    }

    idxGapoktan = findSmart(['gapoktan', 'gabungan kelompok tani'], ['gapoktan']);
    idxNamaPoktan = rawHeaders.findIndex(
      (h) =>
        (h === 'nama poktan' ||
          h === 'nama poktan atau kelompok tani' ||
          h === 'nama kelompok tani' ||
          h === 'kelompok tani' ||
          h === 'poktan') &&
        !h.includes('gapoktan')
    );
    if (idxNamaPoktan === -1) {
      idxNamaPoktan = rawHeaders.findIndex(
        (h) => (h.includes('poktan') || h.includes('kelompok tani')) && !h.includes('gapoktan')
      );
    }

    idxNamaPetani = findSmart(['nama petani', 'nama lengkap', 'petani'], ['nama petani']);
    idxKtp = findSmart(['ktp', 'nik', 'no ktp', 'noktp', 'no. ktp', 'nomor ktp'], ['ktp', 'nik']);
    idxTempatLahir = findSmart(['tempat lahir', 'tmp lahir', 'tmpt lahir'], ['tempat lahir']);
    idxTanggalLahir = findSmart(['tanggal lahir', 'tgl lahir', 'tgllahir'], ['tanggal lahir', 'tgl lahir']);
    idxNamaIbuKandung = findSmart(['nama ibu kandung', 'ibu kandung', 'nama ibu'], ['ibu kandung', 'nama ibu']);
    idxAlamat = findSmart(['alamat'], ['alamat']);
    idxSubsektor = findSmart(['subsektor', 'sub sektor'], ['subsektor', 'sub sektor']);

    const findMTIdx = (prefix: string, mtNum: string): number => {
      return rawHeaders.findIndex((h) => {
        const isMt = h.includes(`mt${mtNum}`) || h.includes(`mt ${mtNum}`) || h.includes(`musim ${mtNum}`);
        if (!isMt) return false;
        if (prefix === 'npk') {
          return h.includes('npk') && !h.includes('formula') && !h.includes('khusus');
        }
        if (prefix === 'formula') {
          return h.includes('formula') || h.includes('khusus');
        }
        return h.includes(prefix.toLowerCase());
      });
    };

    idxKomoditasMT1 = findMTIdx('komoditas', '1');
    idxLuasLahanMT1 = findMTIdx('luas', '1');
    idxUreaMT1 = findMTIdx('urea', '1');
    idxNpkMT1 = findMTIdx('npk', '1');
    idxNpkFormulaMT1 = findMTIdx('formula', '1');
    idxOrganikMT1 = findMTIdx('organik', '1');
    idxZaMT1 = findMTIdx('za', '1');

    idxKomoditasMT2 = findMTIdx('komoditas', '2');
    idxLuasLahanMT2 = findMTIdx('luas', '2');
    idxUreaMT2 = findMTIdx('urea', '2');
    idxNpkMT2 = findMTIdx('npk', '2');
    idxNpkFormulaMT2 = findMTIdx('formula', '2');
    idxOrganikMT2 = findMTIdx('organik', '2');
    idxZaMT2 = findMTIdx('za', '2');

    idxKomoditasMT3 = findMTIdx('komoditas', '3');
    idxLuasLahanMT3 = findMTIdx('luas', '3');
    idxUreaMT3 = findMTIdx('urea', '3');
    idxNpkMT3 = findMTIdx('npk', '3');
    idxNpkFormulaMT3 = findMTIdx('formula', '3');
    idxOrganikMT3 = findMTIdx('organik', '3');
    idxZaMT3 = findMTIdx('za', '3');
  }

  const parsedRecords: PetaniRecord[] = [];
  const totalRows = rawData.length - 1;
  const CHUNK_SIZE = 10000;
  const baseTs = Date.now();
  const kiosCache = new Map<string, string>();

  for (let start = 1; start < rawData.length; start += CHUNK_SIZE) {
    const end = Math.min(start + CHUNK_SIZE, rawData.length);

    for (let i = start; i < end; i++) {
      const row = rawData[i];
      if (!row || row.length === 0) continue;

      const val = (idx: number, fallback = '') =>
        idx >= 0 && row[idx] !== undefined && row[idx] !== '' ? String(row[idx]).trim() : fallback;
      const num = (idx: number, fallback = 0) => {
        if (idx < 0 || row[idx] === undefined || row[idx] === '') return fallback;
        if (typeof row[idx] === 'number') return isNaN(row[idx]) ? fallback : row[idx];
        const parsed = parseFloat(String(row[idx]).replace(',', '.').replace(/[^\d.-]/g, ''));
        return isNaN(parsed) ? fallback : parsed;
      };

      const ktpVal = val(idxKtp).replace(/[^\d]/g, '');
      const namaVal = val(idxNamaPetani);

      if (!ktpVal && !namaVal) continue;

      const kodeKios = val(idxKodeKios);
      const rawNamaKios = val(idxNamaKios);
      const kiosKey = `${kodeKios}|${rawNamaKios}`;
      let namaKios = kiosCache.get(kiosKey);
      if (!namaKios) {
        namaKios = resolveKiosName(kodeKios, rawNamaKios);
        kiosCache.set(kiosKey, namaKios);
      }

      parsedRecords.push({
        id: `imp-${baseTs}-${i}`,
        kabupaten: val(idxKabupaten, defaultKabupaten).trim() || defaultKabupaten,
        kecamatan: val(idxKecamatan, defaultKecamatan).trim() || defaultKecamatan,
        namaPenyuluh: val(idxNamaPenyuluh, 'Penyuluh Wilayah'),
        kodeDesa: val(idxKodeDesa),
        kodeKios,
        namaKios,
        gapoktan: val(idxGapoktan),
        namaPoktan: val(idxNamaPoktan, 'Poktan Umum'),
        namaPetani: namaVal,
        ktp: ktpVal,
        tempatLahir: val(idxTempatLahir),
        tanggalLahir: val(idxTanggalLahir),
        namaIbuKandung: val(idxNamaIbuKandung),
        alamat: val(idxAlamat),
        subsektor: val(idxSubsektor, 'Tanaman Pangan'),

        komoditasMT1: val(idxKomoditasMT1, 'Padi'),
        luasLahanMT1: num(idxLuasLahanMT1),
        pupukUreaMT1: num(idxUreaMT1),
        pupukNpkMT1: num(idxNpkMT1),
        pupukNpkFormulaMT1: num(idxNpkFormulaMT1),
        pupukOrganikMT1: num(idxOrganikMT1),
        pupukZaMT1: num(idxZaMT1),

        komoditasMT2: val(idxKomoditasMT2, 'Padi'),
        luasLahanMT2: num(idxLuasLahanMT2),
        pupukUreaMT2: num(idxUreaMT2),
        pupukNpkMT2: num(idxNpkMT2),
        pupukNpkFormulaMT2: num(idxNpkFormulaMT2),
        pupukOrganikMT2: num(idxOrganikMT2),
        pupukZaMT2: num(idxZaMT2),

        komoditasMT3: val(idxKomoditasMT3),
        luasLahanMT3: num(idxLuasLahanMT3),
        pupukUreaMT3: num(idxUreaMT3),
        pupukNpkMT3: num(idxNpkMT3),
        pupukNpkFormulaMT3: num(idxNpkFormulaMT3),
        pupukOrganikMT3: num(idxOrganikMT3),
        pupukZaMT3: num(idxZaMT3),

        statusVerifikasi: 'valid',
      });
    }

    onProgress?.(
      end - 1,
      totalRows,
      `Memproses ${(end - 1).toLocaleString('id-ID')} dari ${totalRows.toLocaleString('id-ID')} baris e-RDKK...`
    );
    if (end < rawData.length) {
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  return parsedRecords;
}

export interface RekapPoktanRow {
  namaPoktan: string;
  gapoktan: string;
  desa: string;
  kecamatan: string;
  kabupaten: string;
  totalPetani: number;
  totalLuasHa: number;
  urea: number;
  npk: number;
  npkFormula: number;
  organik: number;
  za: number;
  total: number;
}

export function exportRekapPoktanToExcel(
  poktanList: RekapPoktanRow[],
  fileName = 'Rekapitulasi_Alokasi_Per_Nama_Poktan.xlsx',
  filterInfo?: string
) {
  const headers = [
    'No',
    'Nama Kelompok Tani (Poktan)',
    'Gapoktan',
    'Desa',
    'Kecamatan',
    'Kabupaten',
    'Jumlah Petani (NIK)',
    'Total Luas Lahan (Ha)',
    'Alokasi Urea (Kg)',
    'Alokasi NPK (Kg)',
    'Alokasi NPK Formula (Kg)',
    'Alokasi Organik (Kg)',
    'Alokasi ZA (Kg)',
    'Grand Total Pupuk (Kg)',
  ];

  let sumPetani = 0, sumLuas = 0, sumUrea = 0, sumNpk = 0, sumNpkFormula = 0, sumOrganik = 0, sumZa = 0, sumTotal = 0;

  const rows = poktanList.map((p, idx) => {
    sumPetani += Number(p.totalPetani) || 0;
    sumLuas += Number(p.totalLuasHa) || 0;
    sumUrea += Number(p.urea) || 0;
    sumNpk += Number(p.npk) || 0;
    sumNpkFormula += Number(p.npkFormula) || 0;
    sumOrganik += Number(p.organik) || 0;
    sumZa += Number(p.za) || 0;
    sumTotal += Number(p.total) || 0;

    return [
      idx + 1,
      p.namaPoktan,
      p.gapoktan || '-',
      p.desa || '-',
      p.kecamatan || '-',
      p.kabupaten || '-',
      p.totalPetani,
      p.totalLuasHa,
      p.urea,
      p.npk,
      p.npkFormula,
      p.organik,
      p.za,
      p.total,
    ];
  });

  const totalRow = [
    'JUMLAH TOTAL (SUM)', '', '', '', '', '',
    sumPetani, sumLuas, sumUrea, sumNpk, sumNpkFormula, sumOrganik, sumZa, sumTotal
  ];

  const titleHeader = buildReportTitleHeader('REKAPITULASI ALOKASI PER KELOMPOK TANI (POKTAN)', filterInfo);
  const allSheetRows = [
    ...titleHeader,
    headers,
    ...rows,
    totalRow,
    [''],
    BRAND_FOOTER_ROW,
  ];

  const worksheet = XLSX.utils.aoa_to_sheet(allSheetRows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Rekap Per Poktan');
  XLSX.writeFile(workbook, fileName);
}

export interface RekapKiosRow {
  kode: string;
  nama: string;
  desa: string;
  totalPetani: number;
  urea: number;
  npk: number;
  npkFormula: number;
  organik: number;
  za: number;
  total: number;
}

export function exportRekapKiosToExcel(
  kiosList: RekapKiosRow[],
  fileName = 'Rekapitulasi_Kios_Pengecer_Resmi_PPTS.xlsx',
  filterInfo?: string
) {
  const headers = [
    'No',
    'Kode Pengecer Resmi (PPTS)',
    'Nama Kios Pengecer (PPTS)',
    'Desa Cakupan',
    'Petani Dilayani (NIK)',
    'Alokasi Urea (Kg)',
    'Alokasi NPK (Kg)',
    'Alokasi NPK Formula (Kg)',
    'Alokasi Organik (Kg)',
    'Alokasi ZA (Kg)',
    'Total Kuota Kios (Kg)',
  ];

  let sumPetani = 0, sumUrea = 0, sumNpk = 0, sumNpkFormula = 0, sumOrganik = 0, sumZa = 0, sumTotal = 0;

  const rows = kiosList.map((k, idx) => {
    sumPetani += Number(k.totalPetani) || 0;
    sumUrea += Number(k.urea) || 0;
    sumNpk += Number(k.npk) || 0;
    sumNpkFormula += Number(k.npkFormula) || 0;
    sumOrganik += Number(k.organik) || 0;
    sumZa += Number(k.za) || 0;
    sumTotal += Number(k.total) || 0;

    return [
      idx + 1,
      k.kode,
      k.nama,
      k.desa || '-',
      k.totalPetani,
      k.urea,
      k.npk,
      k.npkFormula,
      k.organik,
      k.za,
      k.total,
    ];
  });

  const totalRow = [
    'JUMLAH TOTAL (SUM)', '', '', '',
    sumPetani, sumUrea, sumNpk, sumNpkFormula, sumOrganik, sumZa, sumTotal
  ];

  const titleHeader = buildReportTitleHeader('REKAPITULASI KIOS PENGECER RESMI (PPTS)', filterInfo);
  const allSheetRows = [
    ...titleHeader,
    headers,
    ...rows,
    totalRow,
    [''],
    BRAND_FOOTER_ROW,
  ];

  const worksheet = XLSX.utils.aoa_to_sheet(allSheetRows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Rekap Kios PPTS');
  XLSX.writeFile(workbook, fileName);
}

export interface MonitoringExportRow {
  nik: string;
  namaPetani: string;
  namaKios: string;
  kodeKios: string;
  jumlahRegistrasiErdkk?: number;
  jumlahKios?: number;
  namaPoktan: string;
  desa: string;
  kecamatan?: string;
  musimTanam: string;
  // Alokasi e-RDKK
  alokasiUrea: number;
  alokasiNpk: number;
  alokasiZa: number;
  alokasiSp36: number;
  alokasiOrganik: number;
  alokasiOrganikCair: number;
  alokasiNpkFormula: number;
  totalAlokasi: number;
  // Tebus Kartu Tani
  ktUrea: number;
  ktNpk: number;
  ktZa?: number;
  ktSp36?: number;
  ktOrganik?: number;
  ktOrganikCair?: number;
  ktNpkFormula?: number;
  ktTotal: number;
  // Tebus i-Pubers
  ipUrea: number;
  ipNpk: number;
  ipZa?: number;
  ipSp36?: number;
  ipOrganik?: number;
  ipOrganikCair?: number;
  ipNpkFormula?: number;
  ipTotal: number;
  // Total Tebus
  totalTebusUrea: number;
  totalTebusNpk: number;
  totalTebusZa: number;
  totalTebusSp36: number;
  totalTebusOrganik: number;
  totalTebusOrganikCair: number;
  totalTebusNpkFormula: number;
  grandTotalTebus: number;
  // Sisa Kuota
  sisaUrea: number;
  sisaNpk: number;
  sisaZa?: number;
  sisaSp36?: number;
  sisaOrganik?: number;
  sisaOrganikCair?: number;
  sisaNpkFormula?: number;
  sisaTotal: number;
  // Status
  status: string;
  keterangan: string;
}

export interface MonitoringKiosExportRow {
  nik: string;
  namaPetani: string;
  kecamatan: string;
  kodeKios: string;
  namaKios: string;
  statusKios: string;
  namaPoktan: string;
  desa: string;
  musimTanam: string;
  alokasiUrea: number;
  alokasiNpk: number;
  alokasiZa: number;
  alokasiSp36: number;
  alokasiOrganik: number;
  alokasiOrganikCair: number;
  alokasiNpkFormula: number;
  totalAlokasi: number;
  ktTotal: number;
  ipTotal: number;
  tebusUrea: number;
  tebusNpk: number;
  tebusZa: number;
  tebusSp36: number;
  tebusOrganik: number;
  tebusOrganikCair: number;
  tebusNpkFormula: number;
  totalTebus: number;
  sisaTotal: number;
  jumlahTrxKt: number;
  jumlahTrxIp: number;
  status: string;
  keterangan: string;
}

export interface MonitoringPoktanExportRow {
  namaPoktan: string;
  kodeDesa: string;
  namaDesa: string;
  namaPpts: string;
  kodePpts: string;
  kecamatan: string;
  kabupaten: string;
  periode: string;
  jumlahPetani: number;
  alokasiUrea: number;
  alokasiNpk: number;
  alokasiZa: number;
  alokasiSp36: number;
  alokasiOrganik: number;
  alokasiOrganikCair: number;
  alokasiNpkFormula: number;
  totalAlokasi: number;
  ktTotal: number;
  ipTotal: number;
  totalTebus: number;
  tebusUrea: number;
  tebusNpk: number;
  tebusZa: number;
  tebusSp36: number;
  tebusOrganik: number;
  tebusOrganikCair: number;
  tebusNpkFormula: number;
  sisaUrea: number;
  sisaNpk: number;
  sisaZa: number;
  sisaSp36: number;
  sisaOrganik: number;
  sisaOrganikCair: number;
  sisaNpkFormula: number;
  sisaTotal: number;
  persentasePenyerapan: number;
  status: string;
}

export function exportMonitoringTransaksiToExcel(
  items: MonitoringExportRow[],
  fileName = 'Monitoring_Transaksi_Petani_vs_eRDKK.xlsx',
  kiosDetailItems: MonitoringKiosExportRow[] = [],
  filterInfo?: string
) {
  const headers = [
    'No',
    'NIK Petani',
    'Nama Petani',
    'Kecamatan',
    'Jml Reg e-RDKK',
    'Jml Kios PPTS',
    'Kode Kios PPTS',
    'Nama Pengecer / PPTS',
    'Kelompok Tani (Poktan)',
    'Desa',
    'Periode / Musim Tanam',
    'Alokasi Urea (Kg)',
    'Alokasi NPK (Kg)',
    'Alokasi ZA (Kg)',
    'Alokasi SP36 (Kg)',
    'Alokasi Organik (Kg)',
    'Alokasi Organik Cair (L)',
    'Alokasi NPK Formula Khusus (Kg)',
    'TOTAL ALOKASI e-RDKK (Kg)',
    'Tebus Kartu Tani (Kg)',
    'Tebus i-Pubers (Kg)',
    'Realisasi Tebus Urea (Kg)',
    'Realisasi Tebus NPK (Kg)',
    'Realisasi Tebus ZA (Kg)',
    'Realisasi Tebus SP36 (Kg)',
    'Realisasi Tebus Organik (Kg)',
    'Realisasi Tebus Organik Cair (L)',
    'Realisasi Tebus NPK Formula Khusus (Kg)',
    'GRAND TOTAL REALISASI TEBUS (Kg)',
    'Sisa Kuota Urea (Kg)',
    'Sisa Kuota NPK (Kg)',
    'Sisa Kuota ZA (Kg)',
    'Sisa Kuota SP36 (Kg)',
    'Sisa Kuota Organik (Kg)',
    'Sisa Kuota Organik Cair (L)',
    'Sisa Kuota NPK Formula Khusus (Kg)',
    'SISA TOTAL ALOKASI (Kg)',
    'Status Penebusan',
    'Keterangan Detail & Multi-Kios',
  ];

  let sumReg = 0, sumKiosCount = 0;
  let sumAlokUrea = 0, sumAlokNpk = 0, sumAlokZa = 0, sumAlokSp36 = 0, sumAlokOrganik = 0, sumAlokOrganikCair = 0, sumAlokNpkFormula = 0, sumTotalAlok = 0;
  let sumKtTotal = 0, sumIpTotal = 0;
  let sumTebusUrea = 0, sumTebusNpk = 0, sumTebusZa = 0, sumTebusSp36 = 0, sumTebusOrganik = 0, sumTebusOrganikCair = 0, sumTebusNpkFormula = 0, sumGrandTebus = 0;
  let sumSisaUrea = 0, sumSisaNpk = 0, sumSisaZa = 0, sumSisaSp36 = 0, sumSisaOrganik = 0, sumSisaOrganikCair = 0, sumSisaNpkFormula = 0, sumSisaTotal = 0;

  const rows = items.map((r, idx) => {
    sumReg += r.jumlahRegistrasiErdkk ?? 1;
    sumKiosCount += r.jumlahKios ?? 1;
    sumAlokUrea += r.alokasiUrea || 0;
    sumAlokNpk += r.alokasiNpk || 0;
    sumAlokZa += r.alokasiZa || 0;
    sumAlokSp36 += r.alokasiSp36 || 0;
    sumAlokOrganik += r.alokasiOrganik || 0;
    sumAlokOrganikCair += r.alokasiOrganikCair || 0;
    sumAlokNpkFormula += r.alokasiNpkFormula || 0;
    sumTotalAlok += r.totalAlokasi || 0;

    sumKtTotal += r.ktTotal || 0;
    sumIpTotal += r.ipTotal || 0;
    sumTebusUrea += r.totalTebusUrea || 0;
    sumTebusNpk += r.totalTebusNpk || 0;
    sumTebusZa += r.totalTebusZa || 0;
    sumTebusSp36 += r.totalTebusSp36 || 0;
    sumTebusOrganik += r.totalTebusOrganik || 0;
    sumTebusOrganikCair += r.totalTebusOrganikCair || 0;
    sumTebusNpkFormula += r.totalTebusNpkFormula || 0;
    sumGrandTebus += r.grandTotalTebus || 0;

    sumSisaUrea += r.sisaUrea || 0;
    sumSisaNpk += r.sisaNpk || 0;
    sumSisaZa += r.sisaZa ?? (r.alokasiZa - r.totalTebusZa);
    sumSisaSp36 += r.sisaSp36 ?? (r.alokasiSp36 - r.totalTebusSp36);
    sumSisaOrganik += r.sisaOrganik ?? (r.alokasiOrganik - r.totalTebusOrganik);
    sumSisaOrganikCair += r.sisaOrganikCair ?? (r.alokasiOrganikCair - r.totalTebusOrganikCair);
    sumSisaNpkFormula += r.sisaNpkFormula ?? (r.alokasiNpkFormula - r.totalTebusNpkFormula);
    sumSisaTotal += r.sisaTotal || 0;

    return [
      idx + 1,
      r.nik,
      r.namaPetani,
      r.kecamatan || '-',
      r.jumlahRegistrasiErdkk ?? 1,
      r.jumlahKios ?? 1,
      r.kodeKios || '-',
      r.namaKios || '-',
      r.namaPoktan || '-',
      r.desa || '-',
      r.musimTanam,
      r.alokasiUrea,
      r.alokasiNpk,
      r.alokasiZa,
      r.alokasiSp36,
      r.alokasiOrganik,
      r.alokasiOrganikCair,
      r.alokasiNpkFormula,
      r.totalAlokasi,
      r.ktTotal,
      r.ipTotal,
      r.totalTebusUrea,
      r.totalTebusNpk,
      r.totalTebusZa,
      r.totalTebusSp36,
      r.totalTebusOrganik,
      r.totalTebusOrganikCair,
      r.totalTebusNpkFormula,
      r.grandTotalTebus,
      r.sisaUrea,
      r.sisaNpk,
      r.sisaZa ?? r.alokasiZa - r.totalTebusZa,
      r.sisaSp36 ?? r.alokasiSp36 - r.totalTebusSp36,
      r.sisaOrganik ?? r.alokasiOrganik - r.totalTebusOrganik,
      r.sisaOrganikCair ?? r.alokasiOrganikCair - r.totalTebusOrganikCair,
      r.sisaNpkFormula ?? r.alokasiNpkFormula - r.totalTebusNpkFormula,
      r.sisaTotal,
      r.status,
      r.keterangan || '-',
    ];
  });

  const totalRow = [
    'JUMLAH TOTAL (SUM)', '', '', '', sumReg, sumKiosCount, '', '', '', '', '',
    sumAlokUrea, sumAlokNpk, sumAlokZa, sumAlokSp36, sumAlokOrganik, sumAlokOrganikCair, sumAlokNpkFormula, sumTotalAlok,
    sumKtTotal, sumIpTotal,
    sumTebusUrea, sumTebusNpk, sumTebusZa, sumTebusSp36, sumTebusOrganik, sumTebusOrganikCair, sumTebusNpkFormula, sumGrandTebus,
    sumSisaUrea, sumSisaNpk, sumSisaZa, sumSisaSp36, sumSisaOrganik, sumSisaOrganikCair, sumSisaNpkFormula, sumSisaTotal,
    '', ''
  ];

  const titleHeader = buildReportTitleHeader('MONITORING TRANSAKSI PENYALURAN VS E-RDKK', filterInfo);
  const allSheetRows = [
    ...titleHeader,
    headers,
    ...rows,
    totalRow,
    [''],
    BRAND_FOOTER_ROW,
  ];

  const worksheet = XLSX.utils.aoa_to_sheet(allSheetRows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Monitoring Transaksi eRDKK');

  if (kiosDetailItems.length > 0) {
    const kiosHeaders = [
      'No', 'NIK Petani', 'Nama Petani', 'Kecamatan', 'Kode Kios', 'Nama Pengecer / PPTS (Kios)',
      'Status Registrasi Kios', 'Kelompok Tani (Poktan)', 'Desa', 'Musim Tanam',
      'Alokasi Urea (Kg)', 'Alokasi NPK (Kg)', 'Alokasi ZA (Kg)', 'Alokasi SP36 (Kg)', 'Alokasi Organik (Kg)', 'Alokasi Organik Cair (L)', 'Alokasi NPK Formula Khusus (Kg)', 'Total Alokasi Kios (Kg)',
      'Tebus Kartu Tani Kios (Kg)', 'Tebus i-Pubers Kios (Kg)',
      'Tebus Urea (Kg)', 'Tebus NPK (Kg)', 'Tebus ZA (Kg)', 'Tebus SP36 (Kg)', 'Tebus Organik (Kg)', 'Tebus Organik Cair (L)', 'Tebus NPK Formula Khusus (Kg)', 'Total Tebus di Kios Ini (Kg)',
      'Sisa Kuota di Kios Ini (Kg)', 'Jml Transaksi KT', 'Jml Transaksi i-Pubers', 'Status di Kios Ini', 'Keterangan'
    ];

    let kAlokU = 0, kAlokN = 0, kAlokZ = 0, kAlokSp = 0, kAlokO = 0, kAlokCair = 0, kAlokForm = 0, kAlokTot = 0;
    let kKtTot = 0, kIpTot = 0;
    let kTebU = 0, kTebN = 0, kTebZ = 0, kTebSp = 0, kTebO = 0, kTebCair = 0, kTebForm = 0, kTebTot = 0;
    let kSisaTot = 0, kTrxKt = 0, kTrxIp = 0;

    const kiosRows = kiosDetailItems.map((k, idx) => {
      kAlokU += k.alokasiUrea || 0;
      kAlokN += k.alokasiNpk || 0;
      kAlokZ += k.alokasiZa || 0;
      kAlokSp += k.alokasiSp36 || 0;
      kAlokO += k.alokasiOrganik || 0;
      kAlokCair += k.alokasiOrganikCair || 0;
      kAlokForm += k.alokasiNpkFormula || 0;
      kAlokTot += k.totalAlokasi || 0;

      kKtTot += k.ktTotal || 0;
      kIpTot += k.ipTotal || 0;

      kTebU += k.tebusUrea || 0;
      kTebN += k.tebusNpk || 0;
      kTebZ += k.tebusZa || 0;
      kTebSp += k.tebusSp36 || 0;
      kTebO += k.tebusOrganik || 0;
      kTebCair += k.tebusOrganikCair || 0;
      kTebForm += k.tebusNpkFormula || 0;
      kTebTot += k.totalTebus || 0;

      kSisaTot += k.sisaTotal || 0;
      kTrxKt += k.jumlahTrxKt || 0;
      kTrxIp += k.jumlahTrxIp || 0;

      return [
        idx + 1, k.nik, k.namaPetani, k.kecamatan, k.kodeKios || '-', k.namaKios || '-',
        k.statusKios, k.namaPoktan || '-', k.desa || '-', k.musimTanam,
        k.alokasiUrea, k.alokasiNpk, k.alokasiZa, k.alokasiSp36, k.alokasiOrganik, k.alokasiOrganikCair, k.alokasiNpkFormula, k.totalAlokasi,
        k.ktTotal, k.ipTotal,
        k.tebusUrea, k.tebusNpk, k.tebusZa, k.tebusSp36, k.tebusOrganik, k.tebusOrganikCair, k.tebusNpkFormula, k.totalTebus,
        k.sisaTotal, k.jumlahTrxKt, k.jumlahTrxIp, k.status, k.keterangan || '-'
      ];
    });

    const totalKiosRow = [
      'JUMLAH TOTAL (SUM)', '', '', '', '', '', '', '', '', '',
      kAlokU, kAlokN, kAlokZ, kAlokSp, kAlokO, kAlokCair, kAlokForm, kAlokTot,
      kKtTot, kIpTot,
      kTebU, kTebN, kTebZ, kTebSp, kTebO, kTebCair, kTebForm, kTebTot,
      kSisaTot, kTrxKt, kTrxIp, '', ''
    ];

    const allKiosRows = [
      ...titleHeader,
      kiosHeaders,
      ...kiosRows,
      totalKiosRow,
      [''],
      BRAND_FOOTER_ROW,
    ];

    const wsKios = XLSX.utils.aoa_to_sheet(allKiosRows);
    XLSX.utils.book_append_sheet(workbook, wsKios, 'Detail Per Kios PPTS');
  }

  XLSX.writeFile(workbook, fileName);
}

export function exportMonitoringPoktanToExcel(
  items: MonitoringPoktanExportRow[],
  fileName = 'Rekapitulasi_Transaksi_Per_Kelompok_Tani.xlsx',
  filterInfo?: string
) {
  const headers = [
    'No',
    'Nama Kelompok Tani (Poktan)',
    'Kode Desa',
    'Nama Desa',
    'Nama Pengecer / PPTS',
    'Kode Kios PPTS',
    'Kecamatan',
    'Kabupaten',
    'Periode Musim Tanam',
    'Jumlah Petani (NIK)',
    'Alokasi Urea (Kg)',
    'Alokasi NPK (Kg)',
    'Alokasi ZA (Kg)',
    'Alokasi SP36 (Kg)',
    'Alokasi Organik (Kg)',
    'Alokasi Organik Cair (L)',
    'Alokasi NPK Formula Khusus (Kg)',
    'TOTAL ALOKASI (Kg)',
    'Tebus Kartu Tani (Kg)',
    'Tebus i-Pubers (Kg)',
    'TOTAL REALISASI TEBUS (Kg)',
    'Tebus Urea (Kg)',
    'Tebus NPK (Kg)',
    'Tebus ZA (Kg)',
    'Tebus SP36 (Kg)',
    'Tebus Organik (Kg)',
    'Tebus Organik Cair (L)',
    'Tebus NPK Formula Khusus (Kg)',
    'Sisa Kuota Urea (Kg)',
    'Sisa Kuota NPK (Kg)',
    'Sisa Kuota ZA (Kg)',
    'Sisa Kuota SP36 (Kg)',
    'Sisa Kuota Organik (Kg)',
    'Sisa Kuota Organik Cair (L)',
    'Sisa Kuota NPK Formula Khusus (Kg)',
    'TOTAL SISA ALOKASI (Kg)',
    'Penyerapan (%)',
    'Status Kuota',
  ];

  let sumPetani = 0;
  let sumAlokUrea = 0, sumAlokNpk = 0, sumAlokZa = 0, sumAlokSp36 = 0, sumAlokOrganik = 0, sumAlokOrganikCair = 0, sumAlokNpkFormula = 0, sumTotalAlok = 0;
  let sumKtTotal = 0, sumIpTotal = 0, sumTotalTebus = 0;
  let sumTebusUrea = 0, sumTebusNpk = 0, sumTebusZa = 0, sumTebusSp36 = 0, sumTebusOrganik = 0, sumTebusOrganikCair = 0, sumTebusNpkFormula = 0;
  let sumSisaUrea = 0, sumSisaNpk = 0, sumSisaZa = 0, sumSisaSp36 = 0, sumSisaOrganik = 0, sumSisaOrganikCair = 0, sumSisaNpkFormula = 0, sumSisaTotal = 0;

  const rows = items.map((p, idx) => {
    sumPetani += p.jumlahPetani || 0;
    sumAlokUrea += p.alokasiUrea || 0;
    sumAlokNpk += p.alokasiNpk || 0;
    sumAlokZa += p.alokasiZa || 0;
    sumAlokSp36 += p.alokasiSp36 || 0;
    sumAlokOrganik += p.alokasiOrganik || 0;
    sumAlokOrganikCair += p.alokasiOrganikCair || 0;
    sumAlokNpkFormula += p.alokasiNpkFormula || 0;
    sumTotalAlok += p.totalAlokasi || 0;

    sumKtTotal += p.ktTotal || 0;
    sumIpTotal += p.ipTotal || 0;
    sumTotalTebus += p.totalTebus || 0;

    sumTebusUrea += p.tebusUrea || 0;
    sumTebusNpk += p.tebusNpk || 0;
    sumTebusZa += p.tebusZa || 0;
    sumTebusSp36 += p.tebusSp36 || 0;
    sumTebusOrganik += p.tebusOrganik || 0;
    sumTebusOrganikCair += p.tebusOrganikCair || 0;
    sumTebusNpkFormula += p.tebusNpkFormula || 0;

    sumSisaUrea += p.sisaUrea || 0;
    sumSisaNpk += p.sisaNpk || 0;
    sumSisaZa += p.sisaZa || 0;
    sumSisaSp36 += p.sisaSp36 || 0;
    sumSisaOrganik += p.sisaOrganik || 0;
    sumSisaOrganikCair += p.sisaOrganikCair || 0;
    sumSisaNpkFormula += p.sisaNpkFormula || 0;
    sumSisaTotal += p.sisaTotal || 0;

    return [
      idx + 1,
      p.namaPoktan,
      p.kodeDesa || '-',
      p.namaDesa || '-',
      p.namaPpts || '-',
      p.kodePpts || '-',
      p.kecamatan || '-',
      p.kabupaten || '-',
      p.periode,
      p.jumlahPetani,
      p.alokasiUrea,
      p.alokasiNpk,
      p.alokasiZa,
      p.alokasiSp36,
      p.alokasiOrganik,
      p.alokasiOrganikCair,
      p.alokasiNpkFormula,
      p.totalAlokasi,
      p.ktTotal,
      p.ipTotal,
      p.totalTebus,
      p.tebusUrea,
      p.tebusNpk,
      p.tebusZa,
      p.tebusSp36,
      p.tebusOrganik,
      p.tebusOrganikCair,
      p.tebusNpkFormula,
      p.sisaUrea,
      p.sisaNpk,
      p.sisaZa,
      p.sisaSp36,
      p.sisaOrganik,
      p.sisaOrganikCair,
      p.sisaNpkFormula,
      p.sisaTotal,
      `${p.persentasePenyerapan.toFixed(1)}%`,
      p.status,
    ];
  });

  const totalRow = [
    'JUMLAH TOTAL (SUM)', '', '', '', '', '', '', '', '',
    sumPetani,
    sumAlokUrea, sumAlokNpk, sumAlokZa, sumAlokSp36, sumAlokOrganik, sumAlokOrganikCair, sumAlokNpkFormula, sumTotalAlok,
    sumKtTotal, sumIpTotal, sumTotalTebus,
    sumTebusUrea, sumTebusNpk, sumTebusZa, sumTebusSp36, sumTebusOrganik, sumTebusOrganikCair, sumTebusNpkFormula,
    sumSisaUrea, sumSisaNpk, sumSisaZa, sumSisaSp36, sumSisaOrganik, sumSisaOrganikCair, sumSisaNpkFormula, sumSisaTotal,
    '', ''
  ];

  const titleHeader = buildReportTitleHeader('REKAPITULASI TRANSAKSI PENYALURAN PER KELOMPOK TANI', filterInfo);
  const allSheetRows = [
    ...titleHeader,
    headers,
    ...rows,
    totalRow,
    [''],
    BRAND_FOOTER_ROW,
  ];

  const worksheet = XLSX.utils.aoa_to_sheet(allSheetRows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Rekap Per Poktan');
  XLSX.writeFile(workbook, fileName);
}

export interface MonitoringPPTSExportRow {
  kiosKey: string;
  namaKios: string;
  kodeKios: string;
  kecamatan: string;
  statusKiosErdkk: string;
  jumlahNikErdkk: number;
  jumlahNikBaru: number;
  totalNik: number;
  alokasiUrea: number;
  alokasiNpk: number;
  alokasiZa: number;
  alokasiSp36: number;
  alokasiOrganik: number;
  alokasiOrganikCair: number;
  alokasiNpkFormula: number;
  totalAlokasi: number;
  ktTotal: number;
  ipTotal: number;
  totalTebus: number;
  tebusUrea: number;
  tebusNpk: number;
  tebusZa: number;
  tebusSp36: number;
  tebusOrganik: number;
  tebusOrganikCair: number;
  tebusNpkFormula: number;
  sisaUrea: number;
  sisaNpk: number;
  sisaZa: number;
  sisaSp36: number;
  sisaOrganik: number;
  sisaOrganikCair: number;
  sisaNpkFormula: number;
  sisaTotal: number;
  persentasePenyerapan: number;
  status: string;
}

export function exportMonitoringPPTSToExcel(
  items: MonitoringPPTSExportRow[],
  fileName = 'Rekapitulasi_Transaksi_Per_PPTS_Pengecer.xlsx',
  filterInfo?: string
) {
  const headers = [
    'No',
    'Kode Pengecer / PPTS',
    'Nama Kios Pengecer (PPTS)',
    'Kecamatan',
    'Status Registrasi e-RDKK',
    'Petani Reg e-RDKK (NIK)',
    'Petani Transaksi Baru (NIK)',
    'Total Petani Terlayani (NIK)',
    'Alokasi Urea (Kg)',
    'Alokasi NPK (Kg)',
    'Alokasi ZA (Kg)',
    'Alokasi SP36 (Kg)',
    'Alokasi Organik (Kg)',
    'Alokasi Organik Cair (L)',
    'Alokasi NPK Formula Khusus (Kg)',
    'TOTAL ALOKASI KIOS (Kg)',
    'Tebus Kartu Tani (Kg)',
    'Tebus i-Pubers (Kg)',
    'TOTAL REALISASI TEBUS (Kg)',
    'Tebus Urea (Kg)',
    'Tebus NPK (Kg)',
    'Tebus ZA (Kg)',
    'Tebus SP36 (Kg)',
    'Tebus Organik (Kg)',
    'Tebus Organik Cair (L)',
    'Tebus NPK Formula Khusus (Kg)',
    'Sisa Kuota Urea (Kg)',
    'Sisa Kuota NPK (Kg)',
    'Sisa Kuota ZA (Kg)',
    'Sisa Kuota SP36 (Kg)',
    'Sisa Kuota Organik (Kg)',
    'Sisa Kuota Organik Cair (L)',
    'Sisa Kuota NPK Formula Khusus (Kg)',
    'TOTAL SISA ALOKASI KIOS (Kg)',
    'Penyerapan (%)',
    'Status Kuota Kios',
  ];

  let sumNikErdkk = 0, sumNikBaru = 0, sumTotalNik = 0;
  let sumAlokUrea = 0, sumAlokNpk = 0, sumAlokZa = 0, sumAlokSp36 = 0, sumAlokOrganik = 0, sumAlokOrganikCair = 0, sumAlokNpkFormula = 0, sumTotalAlok = 0;
  let sumKtTotal = 0, sumIpTotal = 0, sumTotalTebus = 0;
  let sumTebusUrea = 0, sumTebusNpk = 0, sumTebusZa = 0, sumTebusSp36 = 0, sumTebusOrganik = 0, sumTebusOrganikCair = 0, sumTebusNpkFormula = 0;
  let sumSisaUrea = 0, sumSisaNpk = 0, sumSisaZa = 0, sumSisaSp36 = 0, sumSisaOrganik = 0, sumSisaOrganikCair = 0, sumSisaNpkFormula = 0, sumSisaTotal = 0;

  const rows = items.map((p, idx) => {
    sumNikErdkk += p.jumlahNikErdkk || 0;
    sumNikBaru += p.jumlahNikBaru || 0;
    sumTotalNik += p.totalNik || 0;

    sumAlokUrea += p.alokasiUrea || 0;
    sumAlokNpk += p.alokasiNpk || 0;
    sumAlokZa += p.alokasiZa || 0;
    sumAlokSp36 += p.alokasiSp36 || 0;
    sumAlokOrganik += p.alokasiOrganik || 0;
    sumAlokOrganikCair += p.alokasiOrganikCair || 0;
    sumAlokNpkFormula += p.alokasiNpkFormula || 0;
    sumTotalAlok += p.totalAlokasi || 0;

    sumKtTotal += p.ktTotal || 0;
    sumIpTotal += p.ipTotal || 0;
    sumTotalTebus += p.totalTebus || 0;

    sumTebusUrea += p.tebusUrea || 0;
    sumTebusNpk += p.tebusNpk || 0;
    sumTebusZa += p.tebusZa || 0;
    sumTebusSp36 += p.tebusSp36 || 0;
    sumTebusOrganik += p.tebusOrganik || 0;
    sumTebusOrganikCair += p.tebusOrganikCair || 0;
    sumTebusNpkFormula += p.tebusNpkFormula || 0;

    sumSisaUrea += p.sisaUrea || 0;
    sumSisaNpk += p.sisaNpk || 0;
    sumSisaZa += p.sisaZa || 0;
    sumSisaSp36 += p.sisaSp36 || 0;
    sumSisaOrganik += p.sisaOrganik || 0;
    sumSisaOrganikCair += p.sisaOrganikCair || 0;
    sumSisaNpkFormula += p.sisaNpkFormula || 0;
    sumSisaTotal += p.sisaTotal || 0;

    return [
      idx + 1,
      p.kodeKios || '-',
      p.namaKios || '-',
      p.kecamatan || '-',
      p.statusKiosErdkk || '-',
      p.jumlahNikErdkk,
      p.jumlahNikBaru,
      p.totalNik,
      p.alokasiUrea,
      p.alokasiNpk,
      p.alokasiZa,
      p.alokasiSp36,
      p.alokasiOrganik,
      p.alokasiOrganikCair,
      p.alokasiNpkFormula,
      p.totalAlokasi,
      p.ktTotal,
      p.ipTotal,
      p.totalTebus,
      p.tebusUrea,
      p.tebusNpk,
      p.tebusZa,
      p.tebusSp36,
      p.tebusOrganik,
      p.tebusOrganikCair,
      p.tebusNpkFormula,
      p.sisaUrea,
      p.sisaNpk,
      p.sisaZa,
      p.sisaSp36,
      p.sisaOrganik,
      p.sisaOrganikCair,
      p.sisaNpkFormula,
      p.sisaTotal,
      `${p.persentasePenyerapan.toFixed(1)}%`,
      p.status,
    ];
  });

  const totalRow = [
    'JUMLAH TOTAL (SUM)', '', '', '', '',
    sumNikErdkk, sumNikBaru, sumTotalNik,
    sumAlokUrea, sumAlokNpk, sumAlokZa, sumAlokSp36, sumAlokOrganik, sumAlokOrganikCair, sumAlokNpkFormula, sumTotalAlok,
    sumKtTotal, sumIpTotal, sumTotalTebus,
    sumTebusUrea, sumTebusNpk, sumTebusZa, sumTebusSp36, sumTebusOrganik, sumTebusOrganikCair, sumTebusNpkFormula,
    sumSisaUrea, sumSisaNpk, sumSisaZa, sumSisaSp36, sumSisaOrganik, sumSisaOrganikCair, sumSisaNpkFormula, sumSisaTotal,
    '', ''
  ];

  const titleHeader = buildReportTitleHeader('REKAPITULASI TRANSAKSI PENYALURAN PER PPTS / KIOS PENGECER', filterInfo);
  const allSheetRows = [
    ...titleHeader,
    headers,
    ...rows,
    totalRow,
    [''],
    BRAND_FOOTER_ROW,
  ];

  const worksheet = XLSX.utils.aoa_to_sheet(allSheetRows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Rekap Per PPTS Pengecer');
  XLSX.writeFile(workbook, fileName);
}

export function downloadDesaTemplate(fileName = 'Template_Master_Nama_Desa_Acuan.xlsx') {
  const headers = ['Kode Desa', 'Nama Desa', 'Kecamatan', 'Kabupaten'];
  const sampleData = [
    ['3215082001', 'Desa Sukamaju', 'Rawamerta', 'Kabupaten Karawang'],
    ['3215082002', 'Desa Sukajaya', 'Rawamerta', 'Kabupaten Karawang'],
    ['3215082003', 'Desa Pasirawi', 'Rawamerta', 'Kabupaten Karawang'],
  ];

  const worksheet = XLSX.utils.aoa_to_sheet([headers, ...sampleData]);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Master Desa');
  XLSX.writeFile(workbook, fileName);
}

export async function parseMasterDesaExcel(
  file: File,
  defaultKabupaten = '',
  defaultKecamatan = ''
): Promise<RegisteredDesa[]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[sheetName];
  const rawData: any[][] = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '' });

  if (!rawData || rawData.length < 2) {
    throw new Error('File Excel tidak memiliki data atau tidak memiliki baris header.');
  }

  const headers = rawData[0].map((h: any) => String(h || '').trim().toLowerCase());

  // Find column indices
  let idxKode = headers.findIndex((h) => h.includes('kode') || h === 'kode desa' || h === 'id desa');
  let idxNama = headers.findIndex((h) => (h.includes('nama') || h.includes('desa')) && !h.includes('kode') && !h.includes('kecamatan') && !h.includes('kabupaten'));
  let idxKec = headers.findIndex((h) => h.includes('kecamatan') || h === 'kec');
  let idxKab = headers.findIndex((h) => h.includes('kabupaten') || h === 'kab');

  // Fallbacks if not detected by keywords
  if (idxKode === -1) idxKode = 0;
  if (idxNama === -1) idxNama = 1;
  if (idxKec === -1 && headers.length > 2) idxKec = 2;
  if (idxKab === -1 && headers.length > 3) idxKab = 3;

  const result: RegisteredDesa[] = [];

  for (let i = 1; i < rawData.length; i++) {
    const row = rawData[i];
    if (!row || row.length === 0 || row.every((c) => c === '' || c === undefined || c === null)) {
      continue;
    }

    const kodeVal = idxKode >= 0 && row[idxKode] !== undefined ? String(row[idxKode]).trim() : '';
    const namaVal = idxNama >= 0 && row[idxNama] !== undefined ? String(row[idxNama]).trim() : '';
    const kecVal = idxKec >= 0 && row[idxKec] !== undefined && String(row[idxKec]).trim() ? String(row[idxKec]).trim() : defaultKecamatan;
    const kabVal = idxKab >= 0 && row[idxKab] !== undefined && String(row[idxKab]).trim() ? String(row[idxKab]).trim() : defaultKabupaten;

    if (!kodeVal && !namaVal) continue;

    const cleanKab = kabVal || defaultKabupaten || 'Kabupaten Karawang';
    const cleanKec = kecVal || defaultKecamatan || 'Rawamerta';
    const cleanKode = kodeVal || `KODE-${i}`;
    const cleanNama = namaVal || `Desa ${cleanKode}`;

    result.push({
      id: `desa_${cleanKab}_${cleanKec}_${cleanKode}`.replace(/[^a-zA-Z0-9_]/g, '_'),
      namaKabupaten: cleanKab,
      namaKecamatan: cleanKec,
      kodeDesa: cleanKode,
      namaDesa: cleanNama,
    });
  }

  return result;
}
