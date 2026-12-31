import * as XLSX from 'xlsx';
import { TransaksiKartuTani, TransaksiIpubers } from '../types/transaksi';
import { resolveKiosName, getKiosIdentityKey, cleanKiosCode, isSameKios } from './kiosUtils';
import { resolvePoktanName, getResolvedNamaDesa } from './poktanUtils';
import {
  setDatabaseClearedFlag,
  isSameKabupaten,
  getStoredMasterRecords,
  cleanKecamatanKey,
} from './wilayahUtils';
import { saveKartuTaniToDB, saveIpubersToDB, LS_COMPACT_KT, LS_COMPACT_IP } from './dbStorage';
import { unpackKartuTaniCompact, unpackIpubersCompact } from './compactCodec';
import { readExcelRowsInWorker } from './xlsxWorker';
import { buildReportTitleHeader, BRAND_FOOTER_ROW } from './reportMetadata';

export const STORAGE_KEY_KARTU_TANI = 'si_pupuk_transaksi_kartu_tani_v1';
export const STORAGE_KEY_IPUBERS = 'si_pupuk_transaksi_ipubers_v1';

export const BULAN_LIST = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const MONTH_ALIASES: Record<string, number> = {
  januari: 1,
  jan: 1,
  februari: 2,
  feb: 2,
  pebruari: 2,
  maret: 3,
  mar: 3,
  april: 4,
  apr: 4,
  mei: 5,
  may: 5,
  juni: 6,
  jun: 6,
  juli: 7,
  jul: 7,
  agustus: 8,
  agt: 8,
  ags: 8,
  aug: 8,
  september: 9,
  sep: 9,
  sept: 9,
  oktober: 10,
  okt: 10,
  oct: 10,
  november: 11,
  nov: 11,
  nopember: 11,
  nop: 11,
  desember: 12,
  des: 12,
  dec: 12,
  mt1: 2,
  'mt 1': 2,
  'musim tanam 1': 2,
  mt2: 6,
  'mt 2': 6,
  'musim tanam 2': 6,
  mt3: 10,
  'mt 3': 10,
  'musim tanam 3': 10,
};

export function parseMonthFromText(text?: string): number {
  if (!text) return -1;
  const clean = text.trim().toLowerCase();
  if (!clean || clean === 'auto') return -1;

  if (MONTH_ALIASES[clean]) return MONTH_ALIASES[clean];

  const asNum = parseInt(clean, 10);
  if (!isNaN(asNum) && asNum >= 1 && asNum <= 12 && String(asNum) === clean.replace(/^0+/, '')) {
    return asNum;
  }

  for (const [alias, mNum] of Object.entries(MONTH_ALIASES)) {
    if (alias.length >= 3 && clean.includes(alias)) {
      return mNum;
    }
  }
  return -1;
}

/**
 * Extracts 1-indexed month (1..12) from a date string (YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY, or text date).
 * Returns -1 if unparseable.
 */
export function extractMonthFromDateString(dateStr?: string): number {
  if (!dateStr) return -1;
  const s = dateStr.trim();
  if (!s) return -1;

  // YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (isoMatch) {
    const m = parseInt(isoMatch[2], 10);
    if (m >= 1 && m <= 12) return m;
  }

  // DD-MM-YYYY or DD/MM/YYYY or MM/DD/YYYY
  const dmyMatch = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (dmyMatch) {
    const first = parseInt(dmyMatch[1], 10);
    const second = parseInt(dmyMatch[2], 10);
    if (second >= 1 && second <= 12) return second;
    if (first >= 1 && first <= 12 && second > 12) return first;
  }

  // Compact Indonesian date DDMMYYYY (e.g. 15032026).
  const compactDmy = s.match(/^(\d{2})(\d{2})(\d{4})$/);
  if (compactDmy) {
    const day = Number(compactDmy[1]);
    const month = Number(compactDmy[2]);
    const year = Number(compactDmy[3]);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (month >= 1 && month <= 12 && date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day) return month;
  }

  // Check month name inside string e.g. "12 Mei 2024" or "15-Agt-2024"
  const mFromText = parseMonthFromText(s);
  if (mFromText >= 1 && mFromText <= 12) return mFromText;

  const d = new Date(s);
  if (!isNaN(d.getTime())) {
    return d.getMonth() + 1;
  }

  return -1;
}

/**
 * Formats an Excel cell date value (either Excel serial number or string) into YYYY-MM-DD
 */
export const formatExcelDateValue = (
  val: any,
  fallbackIsoDate: string,
  hintBulan?: string
): string => {
  const resolveFallbackWithBulan = (): string => {
    const m = parseMonthFromText(hintBulan);
    if (m >= 1 && m <= 12) {
      const year = fallbackIsoDate.slice(0, 4) || String(new Date().getFullYear());
      return `${year}-${String(m).padStart(2, '0')}-15`;
    }
    return fallbackIsoDate;
  };

  if (val === undefined || val === null || val === '') {
    return resolveFallbackWithBulan();
  }

  if (typeof val === 'number' && val > 20000 && val < 80000) {
    // Excel serial date -> UTC date
    const utcDays = Math.floor(val - 25569);
    const ms = utcDays * 86400 * 1000;
    const d = new Date(ms);
    if (!isNaN(d.getTime())) {
      return d.toISOString().split('T')[0];
    }
  }

  const str = String(val).trim();
  if (!str) return resolveFallbackWithBulan();

  // Normalize YYYY-M-D -> YYYY-MM-DD
  const isoMatch = str.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (isoMatch) {
    const y = isoMatch[1];
    const m = parseInt(isoMatch[2], 10);
    const d = parseInt(isoMatch[3], 10);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  // Normalize compact DDMMYYYY -> YYYY-MM-DD.
  const compactDmy = str.match(/^(\d{2})(\d{2})(\d{4})$/);
  if (compactDmy) {
    const d = Number(compactDmy[1]);
    const m = Number(compactDmy[2]);
    const y = Number(compactDmy[3]);
    const date = new Date(Date.UTC(y, m - 1, d));
    if (m >= 1 && m <= 12 && date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  // Normalize DD-MM-YYYY or DD/MM/YYYY -> YYYY-MM-DD
  const dmyMatch = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (dmyMatch) {
    const p1 = parseInt(dmyMatch[1], 10);
    const p2 = parseInt(dmyMatch[2], 10);
    const y = dmyMatch[3];
    if (p2 >= 1 && p2 <= 12 && p1 >= 1 && p1 <= 31) {
      return `${y}-${String(p2).padStart(2, '0')}-${String(p1).padStart(2, '0')}`;
    }
    if (p1 >= 1 && p1 <= 12 && p2 > 12 && p2 <= 31) {
      return `${y}-${String(p1).padStart(2, '0')}-${String(p2).padStart(2, '0')}`;
    }
  }

  // Normalize text date e.g. "12 Mei 2024" or "15-Agt-2024"
  const textMonth = parseMonthFromText(str);
  if (textMonth >= 1 && textMonth <= 12) {
    const yearMatch = str.match(/\b(20\d{2})\b/);
    const dayMatch = str.match(/^(\d{1,2})\b/);
    const y = yearMatch ? yearMatch[1] : fallbackIsoDate.slice(0, 4) || String(new Date().getFullYear());
    const d = dayMatch ? Math.min(31, Math.max(1, parseInt(dayMatch[1], 10))) : 15;
    return `${y}-${String(textMonth).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }

  return str;
};

export const getBulanFromDate = (dateStr?: string): string => {
  const m = extractMonthFromDateString(dateStr);
  if (m >= 1 && m <= 12) {
    return BULAN_LIST[m - 1];
  }
  return 'Maret';
};

export const normalizeBulan = (val: any, fallbackDate?: string): string => {
  if (val !== undefined && val !== null && String(val).trim() !== '') {
    const str = String(val).trim();
    if (str.toUpperCase() !== 'AUTO') {
      const m = parseMonthFromText(str);
      if (m >= 1 && m <= 12) {
        return BULAN_LIST[m - 1];
      }
    }
  }
  if (fallbackDate) {
    return getBulanFromDate(fallbackDate);
  }
  return 'Maret';
};

/**
 * Determines the planting season (Musim Tanam: MT1, MT2, or MT3) from a transaction's
 * tglTebus and/or bulan period:
 * - MT1: Januari - April (Bulan 1 - 4)
 * - MT2: Mei - Agustus (Bulan 5 - 8)
 * - MT3: September - Desember (Bulan 9 - 12)
 */
export function getMusimTanamFromDate(tglTebus?: string, bulan?: string): 'MT1' | 'MT2' | 'MT3' {
  // 1. Check explicit MT1 / MT2 / MT3 string in bulan or tglTebus
  if (bulan) {
    const bLow = bulan.trim().toLowerCase();
    if (bLow === 'mt1' || bLow === 'mt 1' || bLow.includes('musim tanam 1')) return 'MT1';
    if (bLow === 'mt2' || bLow === 'mt 2' || bLow.includes('musim tanam 2')) return 'MT2';
    if (bLow === 'mt3' || bLow === 'mt 3' || bLow.includes('musim tanam 3')) return 'MT3';
  }

  const mDate = extractMonthFromDateString(tglTebus);
  const mBulan = parseMonthFromText(bulan);

  let month = 1;
  if (mDate >= 1 && mDate <= 12 && mBulan >= 1 && mBulan <= 12) {
    // If both exist, prefer mBulan if tglTebus was auto-generated today's date, otherwise mDate
    const todayIso = new Date().toISOString().split('T')[0];
    month = tglTebus === todayIso && mBulan !== mDate ? mBulan : mDate;
  } else if (mDate >= 1 && mDate <= 12) {
    month = mDate;
  } else if (mBulan >= 1 && mBulan <= 12) {
    month = mBulan;
  }

  if (month >= 1 && month <= 4) return 'MT1';
  if (month >= 5 && month <= 8) return 'MT2';
  return 'MT3';
}

export const INITIAL_SAMPLE_KARTU_TANI: TransaksiKartuTani[] = [];
export const INITIAL_SAMPLE_IPUBERS: TransaksiIpubers[] = [];

// High-capacity in-memory mirror + Compact v3 LocalStorage & IndexedDB persistence
let memoryKartuTani: TransaksiKartuTani[] = (() => {
  try {
    if (typeof window !== 'undefined') {
      const raw = localStorage.getItem(LS_COMPACT_KT);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.v === 3) return unpackKartuTaniCompact(parsed);
      }
      const rawV1 = localStorage.getItem(STORAGE_KEY_KARTU_TANI);
      if (rawV1) {
        const parsedV1 = JSON.parse(rawV1);
        if (Array.isArray(parsedV1) && parsedV1.length > 0) return parsedV1;
      }
    }
  } catch {}
  return [];
})();
let memoryIpubers: TransaksiIpubers[] = (() => {
  try {
    if (typeof window !== 'undefined') {
      const raw = localStorage.getItem(LS_COMPACT_IP);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.v === 3) return unpackIpubersCompact(parsed);
      }
      const rawV1 = localStorage.getItem(STORAGE_KEY_IPUBERS);
      if (rawV1) {
        const parsedV1 = JSON.parse(rawV1);
        if (Array.isArray(parsedV1) && parsedV1.length > 0) return parsedV1;
      }
    }
  } catch {}
  return [];
})();

export const getStoredTransaksiKartuTani = (): TransaksiKartuTani[] => {
  return memoryKartuTani;
};

export const saveStoredTransaksiKartuTani = (
  records: TransaksiKartuTani[],
  persistToIdb = true
): void => {
  if (records.length > 0) {
    setDatabaseClearedFlag(false);
  }
  memoryKartuTani = Array.isArray(records) ? records : [];
  if (persistToIdb) {
    saveKartuTaniToDB(memoryKartuTani).catch(() => {});
  }
};

export const getStoredTransaksiIpubers = (): TransaksiIpubers[] => {
  return memoryIpubers;
};

export const saveStoredTransaksiIpubers = (
  records: TransaksiIpubers[],
  persistToIdb = true
): void => {
  if (records.length > 0) {
    setDatabaseClearedFlag(false);
  }
  memoryIpubers = Array.isArray(records) ? records : [];
  if (persistToIdb) {
    saveIpubersToDB(memoryIpubers).catch(() => {});
  }
};

// EXCEL EXPORTERS WITH EXACT HEADERS REQUESTED

export const HEADERS_KARTU_TANI = [
  'NO',
  'KABUPATEN',
  'KECAMATAN',
  'KODE KIOS',
  'NAMA KIOS',
  'NIK',
  'NAMA PETANI',
  'UREA',
  'NPK',
  'SP36',
  'ZA',
  'NPK FORMULA',
  'ORGANIK',
  'ORGANIK CAIR',
  'TGL TEBUS',
  'TGL INPUT',
  'STATUS',
];

export const exportTransaksiKartuTaniToExcel = (
  records: TransaksiKartuTani[],
  fileName = 'Transaksi_Kartu_Tani.xlsx',
  filterInfo?: string
) => {
  const rows = records.map((r, idx) => [
    idx + 1,
    r.kabupaten || '',
    r.kecamatan || '',
    r.kodeKios || '',
    resolveKiosName(r.kodeKios, r.namaKios),
    r.nik || '',
    r.namaPetani || '',
    r.urea || 0,
    r.npk || 0,
    r.sp36 || 0,
    zaValue(r.za),
    r.npkFormula || 0,
    r.organik || 0,
    r.organikCair || 0,
    r.tglTebus || '',
    r.tglInput || '',
    r.status || 'Berhasil',
  ]);

  const titleHeader = buildReportTitleHeader('TRANSAKSI KARTU TANI', filterInfo);
  const worksheet = XLSX.utils.aoa_to_sheet([...titleHeader, HEADERS_KARTU_TANI, ...rows, [''], BRAND_FOOTER_ROW]);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Transaksi Kartu Tani');
  XLSX.writeFile(workbook, fileName);
};

export const HEADERS_IPUBERS = [
  'NO',
  'KABUPATEN',
  'KECAMATAN',
  'NO TRANSAKSI',
  'KODE KIOS',
  'NAMA KIOS',
  'POKTAN',
  'NIK',
  'NAMA PETANI',
  'KOMODITAS',
  'UREA',
  'NPK',
  'SP36',
  'ZA',
  'NPK FORMULA',
  'ORGANIK',
  'ORGANIK CAIR',
  'TGL TEBUS',
  'TGL INPUT',
  'STATUS',
];

export const exportTransaksiIpubersToExcel = (
  records: TransaksiIpubers[],
  fileName = 'Transaksi_Ipubers.xlsx',
  filterInfo?: string
) => {
  const rows = records.map((r, idx) => [
    idx + 1,
    r.kabupaten || '',
    r.kecamatan || '',
    r.noTransaksi || '',
    r.kodeKios || '',
    resolveKiosName(r.kodeKios, r.namaKios),
    resolvePoktanName(r.nik, r.namaPetani, r.poktan),
    r.nik || '',
    r.namaPetani || '',
    r.komoditas || '',
    r.urea || 0,
    r.npk || 0,
    r.sp36 || 0,
    zaValue(r.za),
    r.npkFormula || 0,
    r.organik || 0,
    r.organikCair || 0,
    r.tglTebus || '',
    r.tglInput || '',
    r.status || 'Tersalurkan',
  ]);

  const titleHeader = buildReportTitleHeader('TRANSAKSI I-PUBERS', filterInfo);
  const worksheet = XLSX.utils.aoa_to_sheet([...titleHeader, HEADERS_IPUBERS, ...rows, [''], BRAND_FOOTER_ROW]);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Transaksi Ipubers');
  XLSX.writeFile(workbook, fileName);
};

function zaValue(val: number | undefined): number {
  return typeof val === 'number' ? val : 0;
}

export const downloadTemplateKartuTani = () => {
  const sample = [
    1,
    'Kabupaten Karawang',
    'Rawamerta',
    'KS-RWM-01',
    'UD Tani Sejahtera Rawamerta',
    '3215011205780001',
    'Ahmad Suryadi',
    150,
    100,
    0,
    50,
    0,
    200,
    2,
    '2024-03-12',
    '2024-03-12',
    'Berhasil',
  ];
  const worksheet = XLSX.utils.aoa_to_sheet([HEADERS_KARTU_TANI, sample]);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Template Kartu Tani');
  XLSX.writeFile(workbook, 'Template_Transaksi_Kartu_Tani.xlsx');
};

export const downloadTemplateIpubers = () => {
  const sample = [
    1,
    'Kabupaten Karawang',
    'Rawamerta',
    'TRX-IPUB-2024-00101',
    'KS-RWM-01',
    'UD Tani Sejahtera Rawamerta',
    'Poktan Sri Rejeki 01',
    '3215011205780001',
    'Ahmad Suryadi',
    'Padi',
    150,
    100,
    0,
    50,
    0,
    200,
    2,
    '2024-03-12',
    '2024-03-12',
    'Tersalurkan',
  ];
  const worksheet = XLSX.utils.aoa_to_sheet([HEADERS_IPUBERS, sample]);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Template Ipubers');
  XLSX.writeFile(workbook, 'Template_Transaksi_Ipubers.xlsx');
};

export type ParseProgressCallback = (
  processedRows: number,
  totalRows: number,
  phase: string
) => void;

const CHUNK_PARSE_SIZE = 1000;

function parseNumericCell(val: any): number {
  if (val === undefined || val === null || val === '') return 0;
  if (typeof val === 'number') return isNaN(val) ? 0 : val;
  const cleaned = String(val).replace(',', '.').replace(/[^\d.-]/g, '');
  const n = Number(cleaned);
  return isNaN(n) ? 0 : n;
}

/**
 * High-speed, non-blocking chunked Excel/CSV importer for Transaksi Kartu Tani.
 * Easily processes 50,000 - 200,000+ rows without freezing the browser UI thread.
 */
export const parseExcelTransaksiKartuTani = async (
  file: File,
  defaultKabupaten?: string,
  defaultBulan?: string,
  onProgress?: ParseProgressCallback
): Promise<TransaksiKartuTani[]> => {
  onProgress?.(0, 100, 'Membaca file Excel ke memori...');
  await new Promise((r) => setTimeout(r, 0));

  onProgress?.(0, 100, 'Mengurai struktur lembar kerja Excel di background...');
  const rawData = await readExcelRowsInWorker(file);
  await new Promise((r) => setTimeout(r, 0));

  if (!rawData || rawData.length < 2) {
    throw new Error('File tidak memiliki data atau tidak memiliki baris header.');
  }

  const rawHeaders = rawData[0].map((h: any) =>
    String(h || '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, ' ')
  );
  const findIdx = (keywords: string[], excludeKeywords: string[] = []) => {
    const isExcluded = (h: string) => excludeKeywords.some((ex) => h.includes(ex));
    const exact = rawHeaders.findIndex((h) => !isExcluded(h) && keywords.some((k) => h === k));
    if (exact !== -1) return exact;
    return rawHeaders.findIndex((h) => !isExcluded(h) && keywords.some((k) => h.includes(k)));
  };

  const idxKab = findIdx(['kabupaten', 'nama kabupaten', 'kab']);
  const idxKec = findIdx(['kecamatan', 'nama kecamatan', 'kec']);
  const idxKodeKios = findIdx([
    'kode kios',
    'kode pengecer',
    'kode ppts',
    'kode_kios',
    'id kios',
    'id pengecer',
  ]);
  const idxNamaKios = findIdx(
    [
      'nama kios',
      'nama pengecer',
      'nama ppts',
      'nama kios pengecer resmi (ppts)',
      'nama kios pengecer',
      'kios pengecer',
      'pengecer / ppts',
      'pengecer',
      'ppts',
      'nama_kios',
      'kios',
    ],
    ['kode', 'id ']
  );
  const idxPoktan = findIdx(
    ['nama poktan', 'poktan', 'kelompok tani', 'nama kelompok tani'],
    ['gapoktan', 'kode', 'id ', 'nomor', 'no.']
  );
  const idxKodeDesa = findIdx(['kode desa', 'kode_desa', 'id desa']);
  const idxDesa = findIdx(['nama desa', 'desa', 'kelurahan', 'nama kelurahan'], ['kode', 'id']);
  const idxNik = findIdx(['nik petani', 'nik', 'ktp', 'no ktp', 'nomor ktp', 'no. ktp']);
  const idxNama = findIdx(['nama petani', 'nama lengkap', 'petani'], ['kelompok', 'poktan', 'kios']);
  const idxBulan = findIdx(['bulan', 'bln', 'month', 'periode', 'musim tanam', 'mt']);
  const idxUrea = findIdx(['urea', 'pupuk urea']);
  const idxNpk = findIdx(
    ['npk', 'pupuk npk', 'npk phonska', 'phonska'],
    ['formula', 'khusus', 'kakao']
  );
  const idxSp36 = findIdx(['sp36', 'sp-36', 'sp 36', 'pupuk sp36']);
  const idxZa = findIdx(['za', 'pupuk za']);
  const idxNpkFormula = findIdx([
    'npk formula khusus',
    'npk formula',
    'pupuk npk formula',
    'formula khusus',
    'npk khusus',
    'npk kakao',
    'formula',
  ]);
  const idxOrganik = findIdx(
    ['organik', 'pupuk organik', 'organik granul', 'petroganik'],
    ['cair', 'poc', 'liter']
  );
  const idxOrganikCair = findIdx(['organik cair', 'pupuk organik cair', 'poc', 'cair']);
  const idxTglTebus = findIdx(['tgl tebus', 'tanggal tebus', 'tgl transaksi', 'tanggal transaksi', 'tebus']);
  const idxTglInput = findIdx(['tgl input', 'tanggal input', 'input']);
  const idxStatus = findIdx(['status']);

  const totalRows = rawData.length - 1;
  const results: TransaksiKartuTani[] = [];
  const todayIso = new Date().toISOString().split('T')[0];
  const baseTs = Date.now();
  const cleanDefKab = (defaultKabupaten || '').trim();
  const rawDefBulan = (defaultBulan || '').trim();
  const cleanDefBulan = rawDefBulan.toUpperCase() === 'AUTO' ? '' : rawDefBulan;

  // Build O(1) Master e-RDKK lookup by NIK to enrich missing Kecamatan, Kode Kios, Nama Kios, and Poktan
  const masterRecords = getStoredMasterRecords() || [];
  const masterByNik = new Map<string, typeof masterRecords>();
  for (let m = 0; m < masterRecords.length; m++) {
    const mr = masterRecords[m];
    const mNik = (mr.ktp || '').replace(/[^\d]/g, '').trim();
    if (mNik) {
      const arr = masterByNik.get(mNik);
      if (arr) arr.push(mr);
      else masterByNik.set(mNik, [mr]);
    }
  }

  // Cache Kios name lookups by kode+nama pair for instant O(1) resolution across 100k rows
  const kiosCache = new Map<string, string>();

  for (let start = 1; start < rawData.length; start += CHUNK_PARSE_SIZE) {
    const end = Math.min(start + CHUNK_PARSE_SIZE, rawData.length);

    for (let i = start; i < end; i++) {
      const row = rawData[i];
      if (!row || row.length === 0) continue;

      const rawNik = idxNik !== -1 && row[idxNik] !== undefined ? String(row[idxNik]).trim() : '';
      const nik = rawNik.replace(/^'+/, '').trim();
      const cleanNikDigits = nik.replace(/[^\d]/g, '');
      const nama = idxNama !== -1 && row[idxNama] !== undefined ? String(row[idxNama]).trim() : '';
      if (!nik && !nama) continue;

      const rawCellBulan = idxBulan !== -1 && row[idxBulan] !== undefined ? String(row[idxBulan]).trim() : '';
      const hintBulan = rawCellBulan || cleanDefBulan;
      const tglTebus = formatExcelDateValue(
        idxTglTebus !== -1 ? row[idxTglTebus] : '',
        todayIso,
        hintBulan
      );
      const tglInput = formatExcelDateValue(
        idxTglInput !== -1 ? row[idxTglInput] : '',
        tglTebus,
        hintBulan
      );
      const monthFromTglTebus = extractMonthFromDateString(tglTebus);
      const bulan =
        cleanDefBulan ||
        (monthFromTglTebus >= 1 && monthFromTglTebus <= 12
          ? BULAN_LIST[monthFromTglTebus - 1]
          : normalizeBulan(rawCellBulan || undefined, tglTebus));
      const rowKab = idxKab !== -1 && row[idxKab] !== undefined ? String(row[idxKab]).trim() : '';
      const rowKec = idxKec !== -1 && row[idxKec] !== undefined ? String(row[idxKec]).trim() : '';

      const rawKodeKios =
        idxKodeKios !== -1 && row[idxKodeKios] !== undefined
          ? cleanKiosCode(String(row[idxKodeKios]))
          : '';
      const rawNamaKios =
        idxNamaKios !== -1 && row[idxNamaKios] !== undefined
          ? String(row[idxNamaKios]).trim()
          : '';

      const rawKodeDesa =
        idxKodeDesa !== -1 && row[idxKodeDesa] !== undefined ? String(row[idxKodeDesa]).trim() : '';
      const rawDesa =
        idxDesa !== -1 && row[idxDesa] !== undefined ? String(row[idxDesa]).trim() : '';
      const rawPoktanValue =
        idxPoktan !== -1 && row[idxPoktan] !== undefined ? String(row[idxPoktan]).trim() : '';
      // Numeric Poktan values in transaction files are codes, not names.
      // Ignore them and resolve the Poktan from the farmer's e-RDKK registration.
      const rawPoktan = rawPoktanValue && !/^\d+$/.test(rawPoktanValue) ? rawPoktanValue : '';

      // Transaction identity is NIK + district + kiosk. Transaction Poktan is
      // only a selector among e-RDKK rows and is never accepted as the source value.
      const farmerMasters = cleanNikDigits ? masterByNik.get(cleanNikDigits) : undefined;
      const normalizeMasterValue = (value?: string) =>
        (value || '').normalize('NFKC').trim().toLocaleUpperCase('id-ID').replace(/\s+/g, ' ');
      const sameMasterValue = (a?: string, b?: string) =>
        !!normalizeMasterValue(a) && normalizeMasterValue(a) === normalizeMasterValue(b);
      const districtKiosMatches = (farmerMasters || []).filter((mr) => {
        const matchKab = !normalizeMasterValue(rowKab || cleanDefKab) || sameMasterValue(rowKab || cleanDefKab, mr.kabupaten);
        const matchKec = !normalizeMasterValue(rowKec) || sameMasterValue(rowKec, mr.kecamatan);
        const hasTransactionKios = !!rawKodeKios || !!rawNamaKios;
        const matchKios = !hasTransactionKios || isSameKios(mr.kodeKios, mr.namaKios, rawKodeKios, rawNamaKios);
        return matchKab && matchKec && matchKios;
      });
      const exactContextMatches = districtKiosMatches.filter((mr) =>
        (!rawKodeDesa || sameMasterValue(rawKodeDesa, mr.kodeDesa)) &&
        (!rawDesa || sameMasterValue(rawDesa, mr.kodeDesa) || sameMasterValue(rawDesa, getResolvedNamaDesa(mr.kodeDesa, mr.kabupaten, mr.kecamatan)))
      );
      const contextCandidates = exactContextMatches.length ? exactContextMatches : districtKiosMatches;
      const poktanMatches = rawPoktan
        ? contextCandidates.filter((mr) => sameMasterValue(mr.namaPoktan, rawPoktan))
        : contextCandidates;
      // Never select the first e-RDKK row when the same farmer/kiosk belongs
      // to multiple Poktans. Only a unique exact match is safe for attribution.
      const matchedMaster = poktanMatches.length === 1
        ? poktanMatches[0]
        : (contextCandidates.length === 1 ? contextCandidates[0] : undefined);
      const wilayahMaster =
        matchedMaster ||
        (districtKiosMatches.length === 1 ? districtKiosMatches[0] : undefined) ||
        (contextCandidates.length === 1 ? contextCandidates[0] : undefined);


      // Kode kios kartu tani diabaikan: gunakan kode kios resmi dari e-RDKK jika terdaftar
      const kodeKios = cleanKiosCode(matchedMaster?.kodeKios) || cleanKiosCode(wilayahMaster?.kodeKios) || cleanKiosCode(rawKodeKios) || '-';
      const effectiveRawNamaKios = matchedMaster?.namaKios || rawNamaKios || wilayahMaster?.namaKios || '';
      const kiosKey = `${kodeKios}|${effectiveRawNamaKios}`;
      let namaKios = kiosCache.get(kiosKey);
      if (!namaKios) {
        namaKios = resolveKiosName(kodeKios, effectiveRawNamaKios);
        kiosCache.set(kiosKey, namaKios);
      }

      const effectiveDesa = matchedMaster
        ? getResolvedNamaDesa(matchedMaster.kodeDesa, matchedMaster.kabupaten, matchedMaster.kecamatan)
        : wilayahMaster
          ? getResolvedNamaDesa(wilayahMaster.kodeDesa, wilayahMaster.kabupaten, wilayahMaster.kecamatan)
          : rawDesa || '';
      const effectiveKodeDesa = matchedMaster?.kodeDesa || wilayahMaster?.kodeDesa || rawKodeDesa || '';
      const resolvedPoktan = matchedMaster?.namaPoktan || 'Tanpa Poktan';

      results.push({
        id: `tkt-${baseTs}-${i}`,
        kabupaten: cleanDefKab || rowKab || wilayahMaster?.kabupaten || 'Kabupaten Karawang',
        kecamatan: rowKec || wilayahMaster?.kecamatan || 'Rawamerta',
        kodeKios,
        namaKios,
        desa: effectiveDesa,
        kodeDesa: effectiveKodeDesa,
        poktan: resolvedPoktan,
        nik: cleanNikDigits || nik,
        namaPetani: nama || wilayahMaster?.namaPetani || 'Petani',
        bulan,
        urea: idxUrea !== -1 ? parseNumericCell(row[idxUrea]) : 0,
        npk: idxNpk !== -1 ? parseNumericCell(row[idxNpk]) : 0,
        sp36: idxSp36 !== -1 ? parseNumericCell(row[idxSp36]) : 0,
        za: idxZa !== -1 ? parseNumericCell(row[idxZa]) : 0,
        npkFormula: idxNpkFormula !== -1 ? parseNumericCell(row[idxNpkFormula]) : 0,
        organik: idxOrganik !== -1 ? parseNumericCell(row[idxOrganik]) : 0,
        organikCair: idxOrganikCair !== -1 ? parseNumericCell(row[idxOrganikCair]) : 0,
        tglTebus,
        tglInput,
        status:
          (idxStatus !== -1 && row[idxStatus] !== undefined
            ? String(row[idxStatus]).trim()
            : '') || 'Berhasil',
      });
    }

    onProgress?.(
      end - 1,
      totalRows,
      `Memproses ${(end - 1).toLocaleString('id-ID')} dari ${totalRows.toLocaleString('id-ID')} baris...`
    );
    if (end < rawData.length) {
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  return results;
};

/**
 * High-speed, non-blocking chunked Excel/CSV importer for Transaksi i-Pubers.
 * Easily processes 50,000 - 200,000+ rows without freezing the browser UI thread.
 */
export const parseExcelTransaksiIpubers = async (
  file: File,
  defaultKabupaten?: string,
  defaultBulan?: string,
  onProgress?: ParseProgressCallback
): Promise<TransaksiIpubers[]> => {
  onProgress?.(0, 100, 'Membaca file Excel ke memori...');
  await new Promise((r) => setTimeout(r, 0));

  onProgress?.(0, 100, 'Mengurai struktur lembar kerja Excel di background...');
  const rawData = await readExcelRowsInWorker(file);
  await new Promise((r) => setTimeout(r, 0));

  if (!rawData || rawData.length < 2) {
    throw new Error('File tidak memiliki data atau tidak memiliki baris header.');
  }

  const rawHeaders = rawData[0].map((h: any) =>
    String(h || '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, ' ')
  );
  const findIdx = (keywords: string[], excludeKeywords: string[] = []) => {
    const isExcluded = (h: string) => excludeKeywords.some((ex) => h.includes(ex));
    const exact = rawHeaders.findIndex((h) => !isExcluded(h) && keywords.some((k) => h === k));
    if (exact !== -1) return exact;
    return rawHeaders.findIndex((h) => !isExcluded(h) && keywords.some((k) => h.includes(k)));
  };

  const idxKab = findIdx(['kabupaten', 'nama kabupaten', 'kab']);
  const idxKec = findIdx(['kecamatan', 'nama kecamatan', 'kec']);
  const idxNoTrx = findIdx([
    'no transaksi',
    'no_transaksi',
    'notransaksi',
    'nomor transaksi',
    'kode transaksi',
    'id transaksi',
  ]);
  const idxKodeKios = findIdx([
    'kode kios',
    'kode pengecer',
    'kode ppts',
    'kode_kios',
    'id kios',
    'id pengecer',
  ]);
  const idxNamaKios = findIdx(
    [
      'nama kios',
      'nama pengecer',
      'nama ppts',
      'nama kios pengecer resmi (ppts)',
      'nama kios pengecer',
      'kios pengecer',
      'pengecer / ppts',
      'pengecer',
      'ppts',
      'nama_kios',
      'kios',
    ],
    ['kode', 'id ']
  );
  const idxPoktan = findIdx(
    [
      'poktan',
      'nama poktan',
      'kelompok tani',
      'nama kelompok tani (poktan)',
      'nama kelompok tani',
    ],
    ['gapoktan', 'kode', 'id ', 'nomor', 'no.']
  );
  const idxKodeDesa = findIdx(['kode desa', 'kode_desa', 'id desa']);
  const idxDesa = findIdx(['nama desa', 'desa', 'kelurahan', 'nama kelurahan'], ['kode', 'id']);
  const idxNik = findIdx(['nik petani', 'nik', 'ktp', 'no ktp', 'nomor ktp', 'no. ktp']);
  const idxNama = findIdx(['nama petani', 'nama lengkap', 'petani'], ['kelompok', 'poktan', 'kios']);
  const idxKomoditas = findIdx(['komoditas', 'komoditi', 'subsektor']);
  const idxBulan = findIdx(['bulan', 'bln', 'month', 'periode', 'musim tanam', 'mt']);
  const idxUrea = findIdx(['urea', 'pupuk urea']);
  const idxNpk = findIdx(
    ['npk', 'pupuk npk', 'npk phonska', 'phonska'],
    ['formula', 'khusus', 'kakao']
  );
  const idxSp36 = findIdx(['sp36', 'sp-36', 'sp 36', 'pupuk sp36']);
  const idxZa = findIdx(['za', 'pupuk za']);
  const idxNpkFormula = findIdx([
    'npk formula khusus',
    'npk formula',
    'pupuk npk formula',
    'formula khusus',
    'npk khusus',
    'npk kakao',
    'formula',
  ]);
  const idxOrganik = findIdx(
    ['organik', 'pupuk organik', 'organik granul', 'petroganik'],
    ['cair', 'poc', 'liter']
  );
  const idxOrganikCair = findIdx(['organik cair', 'pupuk organik cair', 'poc', 'cair']);
  const idxTglTebus = findIdx(['tgl tebus', 'tanggal tebus', 'tgl transaksi', 'tanggal transaksi', 'tebus']);
  const idxTglInput = findIdx(['tgl input', 'tanggal input', 'input']);
  const idxStatus = findIdx(['status']);

  const totalRows = rawData.length - 1;
  const results: TransaksiIpubers[] = [];
  const todayIso = new Date().toISOString().split('T')[0];
  const currentYear = new Date().getFullYear();
  const baseTs = Date.now();
  const cleanDefKab = (defaultKabupaten || '').trim();
  const rawDefBulan = (defaultBulan || '').trim();
  const cleanDefBulan = rawDefBulan.toUpperCase() === 'AUTO' ? '' : rawDefBulan;

  // Build O(1) Master e-RDKK lookup by NIK to enrich missing Kecamatan, Kode Kios, Nama Kios, and Poktan
  const masterRecords = getStoredMasterRecords() || [];
  const masterByNik = new Map<string, typeof masterRecords>();
  for (let m = 0; m < masterRecords.length; m++) {
    const mr = masterRecords[m];
    const mNik = (mr.ktp || '').replace(/[^\d]/g, '').trim();
    if (mNik) {
      const arr = masterByNik.get(mNik);
      if (arr) arr.push(mr);
      else masterByNik.set(mNik, [mr]);
    }
  }

  const kiosCache = new Map<string, string>();

  for (let start = 1; start < rawData.length; start += CHUNK_PARSE_SIZE) {
    const end = Math.min(start + CHUNK_PARSE_SIZE, rawData.length);

    for (let i = start; i < end; i++) {
      const row = rawData[i];
      if (!row || row.length === 0) continue;

      const rawNik = idxNik !== -1 && row[idxNik] !== undefined ? String(row[idxNik]).trim() : '';
      const nik = rawNik.replace(/^'+/, '').trim();
      const cleanNikDigits = nik.replace(/[^\d]/g, '');
      const nama = idxNama !== -1 && row[idxNama] !== undefined ? String(row[idxNama]).trim() : '';
      if (!nik && !nama) continue;

      const rawNoTrx =
        idxNoTrx !== -1 && row[idxNoTrx] !== undefined ? String(row[idxNoTrx]).trim() : '';
      const noTransaksi =
        rawNoTrx || `TRX-IPUB-${currentYear}-${String(i).padStart(6, '0')}`;

      const rawCellBulan = idxBulan !== -1 && row[idxBulan] !== undefined ? String(row[idxBulan]).trim() : '';
      const hintBulan = rawCellBulan || cleanDefBulan;
      const tglTebus = formatExcelDateValue(
        idxTglTebus !== -1 ? row[idxTglTebus] : '',
        todayIso,
        hintBulan
      );
      const tglInput = formatExcelDateValue(
        idxTglInput !== -1 ? row[idxTglInput] : '',
        tglTebus,
        hintBulan
      );
      const monthFromTglTebus = extractMonthFromDateString(tglTebus);
      const bulan =
        cleanDefBulan ||
        (monthFromTglTebus >= 1 && monthFromTglTebus <= 12
          ? BULAN_LIST[monthFromTglTebus - 1]
          : normalizeBulan(rawCellBulan || undefined, tglTebus));
      const rowKab = idxKab !== -1 && row[idxKab] !== undefined ? String(row[idxKab]).trim() : '';
      const rowKec = idxKec !== -1 && row[idxKec] !== undefined ? String(row[idxKec]).trim() : '';

      const rawKodeKios =
        idxKodeKios !== -1 && row[idxKodeKios] !== undefined
          ? cleanKiosCode(String(row[idxKodeKios]))
          : '';
      const rawNamaKios =
        idxNamaKios !== -1 && row[idxNamaKios] !== undefined
          ? String(row[idxNamaKios]).trim()
          : '';

      const rawKodeDesa =
        idxKodeDesa !== -1 && row[idxKodeDesa] !== undefined ? String(row[idxKodeDesa]).trim() : '';
      const rawDesa =
        idxDesa !== -1 && row[idxDesa] !== undefined ? String(row[idxDesa]).trim() : '';
      const rawPoktanValue =
        idxPoktan !== -1 && row[idxPoktan] !== undefined ? String(row[idxPoktan]).trim() : '';
      // Numeric Poktan values in transaction files are codes, not names.
      // Ignore them and resolve the Poktan from the farmer's e-RDKK registration.
      const rawPoktan = rawPoktanValue && !/^\d+$/.test(rawPoktanValue) ? rawPoktanValue : '';

      // Transaction identity is NIK + district + kiosk. Transaction Poktan is
      // only a selector among e-RDKK rows and is never accepted as the source value.
      const farmerMasters = cleanNikDigits ? masterByNik.get(cleanNikDigits) : undefined;
      const normalizeMasterValue = (value?: string) =>
        (value || '').normalize('NFKC').trim().toLocaleUpperCase('id-ID').replace(/\s+/g, ' ');
      const sameMasterValue = (a?: string, b?: string) =>
        !!normalizeMasterValue(a) && normalizeMasterValue(a) === normalizeMasterValue(b);
      const districtKiosMatches = (farmerMasters || []).filter((mr) => {
        const matchKab = !normalizeMasterValue(rowKab || cleanDefKab) || sameMasterValue(rowKab || cleanDefKab, mr.kabupaten);
        const matchKec = !normalizeMasterValue(rowKec) || sameMasterValue(rowKec, mr.kecamatan);
        const hasTransactionKios = !!rawKodeKios || !!rawNamaKios;
        const matchKios = !hasTransactionKios || isSameKios(mr.kodeKios, mr.namaKios, rawKodeKios, rawNamaKios);
        return matchKab && matchKec && matchKios;
      });
      const exactContextMatches = districtKiosMatches.filter((mr) =>
        (!rawKodeDesa || sameMasterValue(rawKodeDesa, mr.kodeDesa)) &&
        (!rawDesa || sameMasterValue(rawDesa, mr.kodeDesa) || sameMasterValue(rawDesa, getResolvedNamaDesa(mr.kodeDesa, mr.kabupaten, mr.kecamatan)))
      );
      const contextCandidates = exactContextMatches.length ? exactContextMatches : districtKiosMatches;
      const poktanMatches = rawPoktan
        ? contextCandidates.filter((mr) => sameMasterValue(mr.namaPoktan, rawPoktan))
        : contextCandidates;
      // Never select the first e-RDKK row when the same farmer/kiosk belongs
      // to multiple Poktans. Only a unique exact match is safe for attribution.
      const matchedMaster = poktanMatches.length === 1
        ? poktanMatches[0]
        : (contextCandidates.length === 1 ? contextCandidates[0] : undefined);
      const wilayahMaster =
        matchedMaster ||
        (districtKiosMatches.length === 1 ? districtKiosMatches[0] : undefined) ||
        (contextCandidates.length === 1 ? contextCandidates[0] : undefined);


      const kodeKios = cleanKiosCode(matchedMaster?.kodeKios) || cleanKiosCode(wilayahMaster?.kodeKios) || cleanKiosCode(rawKodeKios) || '-';
      const effectiveRawNamaKios = matchedMaster?.namaKios || rawNamaKios || wilayahMaster?.namaKios || '';
      const kiosKey = `${kodeKios}|${effectiveRawNamaKios}`;
      let namaKios = kiosCache.get(kiosKey);
      if (!namaKios) {
        namaKios = resolveKiosName(kodeKios, effectiveRawNamaKios);
        kiosCache.set(kiosKey, namaKios);
      }

      const effectiveDesa = matchedMaster
        ? getResolvedNamaDesa(matchedMaster.kodeDesa, matchedMaster.kabupaten, matchedMaster.kecamatan)
        : wilayahMaster
          ? getResolvedNamaDesa(wilayahMaster.kodeDesa, wilayahMaster.kabupaten, wilayahMaster.kecamatan)
          : rawDesa || '';
      const effectiveKodeDesa = matchedMaster?.kodeDesa || wilayahMaster?.kodeDesa || rawKodeDesa || '';
      const resolvedPoktan = matchedMaster?.namaPoktan || 'Tanpa Poktan';

      results.push({
        id: `tip-${baseTs}-${i}`,
        kabupaten: cleanDefKab || rowKab || wilayahMaster?.kabupaten || 'Kabupaten Karawang',
        kecamatan: rowKec || wilayahMaster?.kecamatan || 'Rawamerta',
        noTransaksi,
        kodeKios,
        namaKios,
        desa: effectiveDesa,
        kodeDesa: effectiveKodeDesa,
        poktan: resolvedPoktan,
        nik: cleanNikDigits || nik,
        namaPetani: nama || wilayahMaster?.namaPetani || 'Petani',
        komoditas:
          (idxKomoditas !== -1 && row[idxKomoditas] !== undefined
            ? String(row[idxKomoditas]).trim()
            : '') ||
          matchedMaster?.komoditasMT1 ||
          wilayahMaster?.komoditasMT1 ||
          'Padi',
        bulan,
        urea: idxUrea !== -1 ? parseNumericCell(row[idxUrea]) : 0,
        npk: idxNpk !== -1 ? parseNumericCell(row[idxNpk]) : 0,
        sp36: idxSp36 !== -1 ? parseNumericCell(row[idxSp36]) : 0,
        za: idxZa !== -1 ? parseNumericCell(row[idxZa]) : 0,
        npkFormula: idxNpkFormula !== -1 ? parseNumericCell(row[idxNpkFormula]) : 0,
        organik: idxOrganik !== -1 ? parseNumericCell(row[idxOrganik]) : 0,
        organikCair: idxOrganikCair !== -1 ? parseNumericCell(row[idxOrganikCair]) : 0,
        tglTebus,
        tglInput,
        status:
          (idxStatus !== -1 && row[idxStatus] !== undefined
            ? String(row[idxStatus]).trim()
            : '') || 'Tersalurkan',
      });
    }

    onProgress?.(
      end - 1,
      totalRows,
      `Memproses ${(end - 1).toLocaleString('id-ID')} dari ${totalRows.toLocaleString('id-ID')} baris...`
    );
    if (end < rawData.length) {
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  return results;
};

// ==================== O(1) HASH-MAP INDEXING FOR INSTANT MERGE & STATS ====================

interface KartuTaniLookupIndex {
  byId: Map<string, number[]>;
  byComposite: Map<string, number[]>;
}

function pushIdx(map: Map<string, number[]>, key: string, idx: number): void {
  const arr = map.get(key);
  if (arr) {
    arr.push(idx);
  } else {
    map.set(key, [idx]);
  }
}

function takeUnclaimedIdx(
  map: Map<string, number[]>,
  key: string,
  claimed: Set<number>
): number {
  const arr = map.get(key);
  if (!arr) return -1;
  for (let i = 0; i < arr.length; i++) {
    const idx = arr[i];
    if (!claimed.has(idx)) {
      return idx;
    }
  }
  return -1;
}

function makeKtCompositeKey(r: TransaksiKartuTani): string {
  const nik = (r.nik || '').replace(/[^\d]/g, '').trim();
  if (!nik) return '';
  const kec = cleanKecamatanKey(r.kecamatan);
  const kios = getKiosIdentityKey(r.kodeKios, r.namaKios);
  const tgl = (r.tglTebus || '').trim();
  const bln = (r.bulan || getBulanFromDate(r.tglTebus)).toLowerCase();
  const mt = getMusimTanamFromDate(r.tglTebus, r.bulan);
  const vols = `${r.urea || 0}_${r.npk || 0}_${r.sp36 || 0}_${r.za || 0}_${r.npkFormula || 0}_${r.organik || 0}_${r.organikCair || 0}`;
  return `${nik}|${kec}|${kios}|${mt}|${bln}|${tgl}|${vols}`;
}

function buildKartuTaniLookup(list: TransaksiKartuTani[]): KartuTaniLookupIndex {
  const byId = new Map<string, number[]>();
  const byComposite = new Map<string, number[]>();

  for (let i = 0; i < list.length; i++) {
    const ex = list[i];
    if (ex.id) pushIdx(byId, ex.id, i);
    const compKey = makeKtCompositeKey(ex);
    if (compKey) pushIdx(byComposite, compKey, i);
  }

  return { byId, byComposite };
}

function findMatchingKartuTaniIndex(
  newRec: TransaksiKartuTani,
  lookup: KartuTaniLookupIndex,
  claimed: Set<number>
): number {
  if (newRec.id) {
    const m = takeUnclaimedIdx(lookup.byId, newRec.id, claimed);
    if (m !== -1) return m;
  }
  const compKey = makeKtCompositeKey(newRec);
  if (compKey) {
    const m = takeUnclaimedIdx(lookup.byComposite, compKey, claimed);
    if (m !== -1) return m;
  }
  return -1;
}

interface IpubersLookupIndex {
  byId: Map<string, number[]>;
  byNoTrx: Map<string, number[]>;
  byComposite: Map<string, number[]>;
}

function makeIpCompositeKey(r: TransaksiIpubers): string {
  const nik = (r.nik || '').replace(/[^\d]/g, '').trim();
  if (!nik) return '';
  const kec = cleanKecamatanKey(r.kecamatan);
  const kios = getKiosIdentityKey(r.kodeKios, r.namaKios);
  const tgl = (r.tglTebus || '').trim();
  const bln = (r.bulan || getBulanFromDate(r.tglTebus)).toLowerCase();
  const mt = getMusimTanamFromDate(r.tglTebus, r.bulan);
  const vols = `${r.urea || 0}_${r.npk || 0}_${r.sp36 || 0}_${r.za || 0}_${r.npkFormula || 0}_${r.organik || 0}_${r.organikCair || 0}`;
  return `${nik}|${kec}|${kios}|${mt}|${bln}|${tgl}|${vols}`;
}

function buildIpubersLookup(list: TransaksiIpubers[]): IpubersLookupIndex {
  const byId = new Map<string, number[]>();
  const byNoTrx = new Map<string, number[]>();
  const byComposite = new Map<string, number[]>();

  for (let i = 0; i < list.length; i++) {
    const ex = list[i];
    if (ex.id) pushIdx(byId, ex.id, i);
    const trx = (ex.noTransaksi || '').trim().toLowerCase();
    // Only index by noTransaksi if it is not an auto-generated sequential placeholder
    if (trx && !trx.startsWith('trx-ipub-')) {
      pushIdx(byNoTrx, `${trx}|${getKiosIdentityKey(ex.kodeKios, ex.namaKios)}`, i);
    }
    const compKey = makeIpCompositeKey(ex);
    if (compKey) pushIdx(byComposite, compKey, i);
  }

  return { byId, byNoTrx, byComposite };
}

function findMatchingIpubersIndex(
  newRec: TransaksiIpubers,
  lookup: IpubersLookupIndex,
  claimed: Set<number>
): number {
  if (newRec.id) {
    const m = takeUnclaimedIdx(lookup.byId, newRec.id, claimed);
    if (m !== -1) return m;
  }
  const trx = (newRec.noTransaksi || '').trim().toLowerCase();
  if (trx && !trx.startsWith('trx-ipub-')) {
    const m = takeUnclaimedIdx(
      lookup.byNoTrx,
      `${trx}|${getKiosIdentityKey(newRec.kodeKios, newRec.namaKios)}`,
      claimed
    );
    if (m !== -1) return m;
  }
  const compKey = makeIpCompositeKey(newRec);
  if (compKey) {
    const m = takeUnclaimedIdx(lookup.byComposite, compKey, claimed);
    if (m !== -1) return m;
  }
  return -1;
}

/**
 * Merges newly uploaded Transaksi Kartu Tani records into existing records in O(N + M) time.
 * Supports 100,000+ rows in < 40ms without array.unshift() or O(N*M) findIndex bottlenecks.
 */
export const mergeTransaksiKartuTani = (
  existingList: TransaksiKartuTani[],
  newList: TransaksiKartuTani[],
  mode: 'upsert' | 'replace_scope' | 'replace_all' = 'upsert'
): TransaksiKartuTani[] => {
  if (mode === 'replace_all') {
    return [...newList];
  }

  if (mode === 'replace_scope' && newList.length > 0) {
    const targetKab = newList[0].kabupaten;
    const targetMonths = new Set(newList.map((record) =>
      (record.bulan || getBulanFromDate(record.tglTebus)).toLowerCase()
    ));
    const kept = existingList.filter((ex) => {
      const sameKab = isSameKabupaten(ex.kabupaten, targetKab);
      const exBulan = (ex.bulan || getBulanFromDate(ex.tglTebus)).toLowerCase();
      return !(sameKab && targetMonths.has(exBulan));
    });
    return [...newList, ...kept];
  }

  const result = [...existingList];
  const lookup = buildKartuTaniLookup(result);
  const updatedIndices = new Set<number>();
  const newAdditions: TransaksiKartuTani[] = [];

  for (let i = 0; i < newList.length; i++) {
    const newRec = newList[i];
    const matchIdx = findMatchingKartuTaniIndex(newRec, lookup, updatedIndices);

    if (matchIdx >= 0) {
      result[matchIdx] = {
        ...newRec,
        id: result[matchIdx].id,
      };
      updatedIndices.add(matchIdx);
    } else {
      newAdditions.push(newRec);
    }
  }

  return newAdditions.length > 0 ? [...newAdditions, ...result] : result;
};

/**
 * Merges newly uploaded Transaksi i-Pubers records into existing records in O(N + M) time.
 * Supports 100,000+ rows in < 40ms without array.unshift() or O(N*M) findIndex bottlenecks.
 */
export const mergeTransaksiIpubers = (
  existingList: TransaksiIpubers[],
  newList: TransaksiIpubers[],
  mode: 'upsert' | 'replace_scope' | 'replace_all' = 'upsert'
): TransaksiIpubers[] => {
  if (mode === 'replace_all') {
    return [...newList];
  }

  if (mode === 'replace_scope' && newList.length > 0) {
    const targetKab = newList[0].kabupaten;
    const targetMonths = new Set(newList.map((record) =>
      (record.bulan || getBulanFromDate(record.tglTebus)).toLowerCase()
    ));
    const kept = existingList.filter((ex) => {
      const sameKab = isSameKabupaten(ex.kabupaten, targetKab);
      const exBulan = (ex.bulan || getBulanFromDate(ex.tglTebus)).toLowerCase();
      return !(sameKab && targetMonths.has(exBulan));
    });
    return [...newList, ...kept];
  }

  const result = [...existingList];
  const lookup = buildIpubersLookup(result);
  const updatedIndices = new Set<number>();
  const newAdditions: TransaksiIpubers[] = [];

  for (let i = 0; i < newList.length; i++) {
    const newRec = newList[i];
    const matchIdx = findMatchingIpubersIndex(newRec, lookup, updatedIndices);

    if (matchIdx >= 0) {
      result[matchIdx] = {
        ...newRec,
        id: result[matchIdx].id,
      };
      updatedIndices.add(matchIdx);
    } else {
      newAdditions.push(newRec);
    }
  }

  return newAdditions.length > 0 ? [...newAdditions, ...result] : result;
};


const IMPORT_BATCH_SIZE = 1000;
const yieldToBrowser = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

async function buildKartuTaniLookupInBatches(list: TransaksiKartuTani[]): Promise<KartuTaniLookupIndex> {
  const lookup: KartuTaniLookupIndex = { byId: new Map(), byComposite: new Map() };
  for (let start = 0; start < list.length; start += IMPORT_BATCH_SIZE) {
    const end = Math.min(start + IMPORT_BATCH_SIZE, list.length);
    for (let i = start; i < end; i++) {
      const record = list[i];
      if (record.id) pushIdx(lookup.byId, record.id, i);
      const key = makeKtCompositeKey(record);
      if (key) pushIdx(lookup.byComposite, key, i);
    }
    if (end < list.length) await yieldToBrowser();
  }
  return lookup;
}

async function buildIpubersLookupInBatches(list: TransaksiIpubers[]): Promise<IpubersLookupIndex> {
  const lookup: IpubersLookupIndex = { byId: new Map(), byNoTrx: new Map(), byComposite: new Map() };
  for (let start = 0; start < list.length; start += IMPORT_BATCH_SIZE) {
    const end = Math.min(start + IMPORT_BATCH_SIZE, list.length);
    for (let i = start; i < end; i++) {
      const record = list[i];
      if (record.id) pushIdx(lookup.byId, record.id, i);
      const trx = (record.noTransaksi || '').trim().toLowerCase();
      if (trx && !trx.startsWith('trx-ipub-')) {
        pushIdx(lookup.byNoTrx, `${trx}|${getKiosIdentityKey(record.kodeKios, record.namaKios)}`, i);
      }
      const key = makeIpCompositeKey(record);
      if (key) pushIdx(lookup.byComposite, key, i);
    }
    if (end < list.length) await yieldToBrowser();
  }
  return lookup;
}

export async function calcImportStatsKartuTaniInBatches(
  existingList: TransaksiKartuTani[], newList: TransaksiKartuTani[],
  onProgress?: ParseProgressCallback
): Promise<ImportTransactionStats> {
  const lookup = await buildKartuTaniLookupInBatches(existingList);
  let willOverwrite = 0;
  const claimed = new Set<number>();
  const months = new Set<string>();
  for (let start = 0; start < newList.length; start += IMPORT_BATCH_SIZE) {
    const end = Math.min(start + IMPORT_BATCH_SIZE, newList.length);
    for (let i = start; i < end; i++) {
      const record = newList[i];
      const month = record.bulan || getBulanFromDate(record.tglTebus);
      if (month) months.add(month);
      const match = findMatchingKartuTaniIndex(record, lookup, claimed);
      if (match >= 0) { willOverwrite++; claimed.add(match); }
    }
    onProgress?.(end, newList.length, 'Menghitung kecocokan transaksi Kartu Tani...');
    if (end < newList.length) await yieldToBrowser();
  }
  return { total: newList.length, willOverwrite, willInsert: newList.length - willOverwrite, detectedMonths: Array.from(months) };
}

export async function calcImportStatsIpubersInBatches(
  existingList: TransaksiIpubers[], newList: TransaksiIpubers[],
  onProgress?: ParseProgressCallback
): Promise<ImportTransactionStats> {
  const lookup = await buildIpubersLookupInBatches(existingList);
  let willOverwrite = 0;
  const claimed = new Set<number>();
  const months = new Set<string>();
  for (let start = 0; start < newList.length; start += IMPORT_BATCH_SIZE) {
    const end = Math.min(start + IMPORT_BATCH_SIZE, newList.length);
    for (let i = start; i < end; i++) {
      const record = newList[i];
      const month = record.bulan || getBulanFromDate(record.tglTebus);
      if (month) months.add(month);
      const match = findMatchingIpubersIndex(record, lookup, claimed);
      if (match >= 0) { willOverwrite++; claimed.add(match); }
    }
    onProgress?.(end, newList.length, 'Menghitung kecocokan transaksi i-Pubers...');
    if (end < newList.length) await yieldToBrowser();
  }
  return { total: newList.length, willOverwrite, willInsert: newList.length - willOverwrite, detectedMonths: Array.from(months) };
}

export async function mergeTransaksiKartuTaniInBatches(
  existingList: TransaksiKartuTani[], newList: TransaksiKartuTani[],
  mode: 'upsert' | 'replace_scope' | 'replace_all' = 'upsert',
  onProgress?: ParseProgressCallback
): Promise<TransaksiKartuTani[]> {
  if (mode === 'replace_all') return [...newList];
  if (mode === 'replace_scope' && newList.length > 0) {
    const targetKab = newList[0].kabupaten;
    const targetMonths = new Set(newList.map((record) =>
      (record.bulan || getBulanFromDate(record.tglTebus)).toLowerCase()
    ));
    const kept: TransaksiKartuTani[] = [];
    for (let start = 0; start < existingList.length; start += IMPORT_BATCH_SIZE) {
      const end = Math.min(start + IMPORT_BATCH_SIZE, existingList.length);
      for (let i = start; i < end; i++) {
        const ex = existingList[i];
        const exBulan = (ex.bulan || getBulanFromDate(ex.tglTebus)).toLowerCase();
        if (!(isSameKabupaten(ex.kabupaten, targetKab) && targetMonths.has(exBulan))) kept.push(ex);
      }
      onProgress?.(end, existingList.length, 'Menyiapkan data transaksi Kartu Tani...');
      if (end < existingList.length) await yieldToBrowser();
    }
    return [...newList, ...kept];
  }
  const result = [...existingList];
  const lookup = await buildKartuTaniLookupInBatches(result);
  const claimed = new Set<number>();
  const additions: TransaksiKartuTani[] = [];
  for (let start = 0; start < newList.length; start += IMPORT_BATCH_SIZE) {
    const end = Math.min(start + IMPORT_BATCH_SIZE, newList.length);
    for (let i = start; i < end; i++) {
      const record = newList[i];
      const match = findMatchingKartuTaniIndex(record, lookup, claimed);
      if (match >= 0) { result[match] = { ...record, id: result[match].id }; claimed.add(match); }
      else additions.push(record);
    }
    onProgress?.(end, newList.length, 'Menggabungkan transaksi Kartu Tani...');
    if (end < newList.length) await yieldToBrowser();
  }
  return additions.length ? [...additions, ...result] : result;
}

export async function mergeTransaksiIpubersInBatches(
  existingList: TransaksiIpubers[], newList: TransaksiIpubers[],
  mode: 'upsert' | 'replace_scope' | 'replace_all' = 'upsert',
  onProgress?: ParseProgressCallback
): Promise<TransaksiIpubers[]> {
  if (mode === 'replace_all') return [...newList];
  if (mode === 'replace_scope' && newList.length > 0) {
    const targetKab = newList[0].kabupaten;
    const targetMonths = new Set(newList.map((record) =>
      (record.bulan || getBulanFromDate(record.tglTebus)).toLowerCase()
    ));
    const kept: TransaksiIpubers[] = [];
    for (let start = 0; start < existingList.length; start += IMPORT_BATCH_SIZE) {
      const end = Math.min(start + IMPORT_BATCH_SIZE, existingList.length);
      for (let i = start; i < end; i++) {
        const ex = existingList[i];
        const exBulan = (ex.bulan || getBulanFromDate(ex.tglTebus)).toLowerCase();
        if (!(isSameKabupaten(ex.kabupaten, targetKab) && targetMonths.has(exBulan))) kept.push(ex);
      }
      onProgress?.(end, existingList.length, 'Menyiapkan data transaksi i-Pubers...');
      if (end < existingList.length) await yieldToBrowser();
    }
    return [...newList, ...kept];
  }
  const result = [...existingList];
  const lookup = await buildIpubersLookupInBatches(result);
  const claimed = new Set<number>();
  const additions: TransaksiIpubers[] = [];
  for (let start = 0; start < newList.length; start += IMPORT_BATCH_SIZE) {
    const end = Math.min(start + IMPORT_BATCH_SIZE, newList.length);
    for (let i = start; i < end; i++) {
      const record = newList[i];
      const match = findMatchingIpubersIndex(record, lookup, claimed);
      if (match >= 0) { result[match] = { ...record, id: result[match].id }; claimed.add(match); }
      else additions.push(record);
    }
    onProgress?.(end, newList.length, 'Menggabungkan transaksi i-Pubers...');
    if (end < newList.length) await yieldToBrowser();
  }
  return additions.length ? [...additions, ...result] : result;
}

export interface ImportTransactionStats {
  total: number;
  willOverwrite: number;
  willInsert: number;
  detectedMonths: string[];
}

export const calcImportStatsKartuTani = (
  existingList: TransaksiKartuTani[],
  newList: TransaksiKartuTani[]
): ImportTransactionStats => {
  let willOverwrite = 0;
  const matchedSet = new Set<number>();
  const monthsSet = new Set<string>();
  const lookup = buildKartuTaniLookup(existingList);

  for (let i = 0; i < newList.length; i++) {
    const newRec = newList[i];
    const m = newRec.bulan || getBulanFromDate(newRec.tglTebus);
    if (m) monthsSet.add(m);

    const matchIdx = findMatchingKartuTaniIndex(newRec, lookup, matchedSet);
    if (matchIdx >= 0) {
      willOverwrite++;
      matchedSet.add(matchIdx);
    }
  }

  return {
    total: newList.length,
    willOverwrite,
    willInsert: newList.length - willOverwrite,
    detectedMonths: Array.from(monthsSet),
  };
};

export const calcImportStatsIpubers = (
  existingList: TransaksiIpubers[],
  newList: TransaksiIpubers[]
): ImportTransactionStats => {
  let willOverwrite = 0;
  const matchedSet = new Set<number>();
  const monthsSet = new Set<string>();
  const lookup = buildIpubersLookup(existingList);

  for (let i = 0; i < newList.length; i++) {
    const newRec = newList[i];
    const m = newRec.bulan || getBulanFromDate(newRec.tglTebus);
    if (m) monthsSet.add(m);

    const matchIdx = findMatchingIpubersIndex(newRec, lookup, matchedSet);
    if (matchIdx >= 0) {
      willOverwrite++;
      matchedSet.add(matchIdx);
    }
  }

  return {
    total: newList.length,
    willOverwrite,
    willInsert: newList.length - willOverwrite,
    detectedMonths: Array.from(monthsSet),
  };
};
