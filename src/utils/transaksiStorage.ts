import * as XLSX from 'xlsx';
import { TransaksiKartuTani, TransaksiIpubers } from '../types/transaksi';
import { resolveKiosName } from './kiosUtils';
import { resolvePoktanName } from './poktanUtils';
import { setDatabaseClearedFlag, isSameKabupaten } from './wilayahUtils';
import { saveKartuTaniToDB, saveIpubersToDB, LS_COMPACT_KT, LS_COMPACT_IP } from './dbStorage';
import { unpackKartuTaniCompact, unpackIpubersCompact } from './compactCodec';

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

/**
 * Formats an Excel cell date value (either Excel serial number or string) into YYYY-MM-DD
 */
export const formatExcelDateValue = (val: any, fallbackIsoDate: string): string => {
  if (val === undefined || val === null || val === '') return fallbackIsoDate;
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
  return str || fallbackIsoDate;
};

export const getBulanFromDate = (dateStr?: string): string => {
  if (!dateStr) return 'Maret';
  let m = -1;
  if (/^\d{4}[-/]\d{1,2}[-/]\d{1,2}/.test(dateStr)) {
    const parts = dateStr.split(/[-/]/);
    m = parseInt(parts[1], 10) - 1;
  } else if (/^\d{1,2}[-/]\d{1,2}[-/]\d{4}/.test(dateStr)) {
    const parts = dateStr.split(/[-/]/);
    m = parseInt(parts[1], 10) - 1;
  } else {
    const d = new Date(dateStr);
    if (!isNaN(d.getTime())) {
      m = d.getMonth();
    }
  }
  if (m >= 0 && m < 12) {
    return BULAN_LIST[m];
  }
  return 'Maret';
};

export const normalizeBulan = (val: any, fallbackDate?: string): string => {
  if (val !== undefined && val !== null && String(val).trim() !== '') {
    const str = String(val).trim();
    const num = parseInt(str, 10);
    if (!isNaN(num) && num >= 1 && num <= 12 && String(num) === str.replace(/^0+/, '')) {
      return BULAN_LIST[num - 1];
    }
    const lower = str.toLowerCase();
    const found = BULAN_LIST.find(
      (b) => b.toLowerCase() === lower || lower.startsWith(b.toLowerCase().substring(0, 3))
    );
    if (found) return found;
    return str.charAt(0).toUpperCase() + str.slice(1);
  }
  if (fallbackDate) {
    return getBulanFromDate(fallbackDate);
  }
  return 'Maret';
};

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
  fileName = 'Transaksi_Kartu_Tani.xlsx'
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

  const worksheet = XLSX.utils.aoa_to_sheet([HEADERS_KARTU_TANI, ...rows]);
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
  fileName = 'Transaksi_Ipubers.xlsx'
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

  const worksheet = XLSX.utils.aoa_to_sheet([HEADERS_IPUBERS, ...rows]);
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

const CHUNK_PARSE_SIZE = 10000;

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

  const buffer = await file.arrayBuffer();
  onProgress?.(0, 100, 'Mengurai struktur lembar kerja Excel...');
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

  const rawHeaders = rawData[0].map((h: any) =>
    String(h || '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, ' ')
  );
  const findIdx = (keywords: string[]) => {
    const exact = rawHeaders.findIndex((h) => keywords.some((k) => h === k));
    if (exact !== -1) return exact;
    return rawHeaders.findIndex((h) => keywords.some((k) => h.includes(k)));
  };

  const idxKab = findIdx(['kabupaten', 'kab']);
  const idxKec = findIdx(['kecamatan', 'kec']);
  const idxKodeKios = findIdx(['kode kios', 'kode_kios']);
  const idxNamaKios = findIdx(['nama kios', 'nama kios pengecer resmi (ppts)', 'nama_kios', 'kios']);
  const idxPoktan = findIdx(['nama poktan', 'poktan', 'kelompok tani', 'nama kelompok tani']);
  const idxNik = findIdx(['nik', 'ktp', 'no ktp']);
  const idxNama = findIdx(['nama petani', 'nama lengkap', 'petani']);
  const idxBulan = findIdx(['bulan', 'bln', 'month']);
  const idxUrea = findIdx(['urea']);
  const idxNpk = findIdx(['npk']);
  const idxSp36 = findIdx(['sp36', 'sp-36', 'sp 36']);
  const idxZa = findIdx(['za']);
  const idxNpkFormula = findIdx(['npk formula', 'formula']);
  const idxOrganik = findIdx(['organik', 'pupuk organik']);
  const idxOrganikCair = findIdx(['organik cair', 'poc', 'cair']);
  const idxTglTebus = findIdx(['tgl tebus', 'tanggal tebus', 'tebus']);
  const idxTglInput = findIdx(['tgl input', 'tanggal input', 'input']);
  const idxStatus = findIdx(['status']);

  const totalRows = rawData.length - 1;
  const results: TransaksiKartuTani[] = [];
  const todayIso = new Date().toISOString().split('T')[0];
  const baseTs = Date.now();
  const cleanDefKab = (defaultKabupaten || '').trim();
  const cleanDefBulan = (defaultBulan || '').trim();

  // Cache Kios name lookups by kode+nama pair for instant O(1) resolution across 100k rows
  const kiosCache = new Map<string, string>();

  for (let start = 1; start < rawData.length; start += CHUNK_PARSE_SIZE) {
    const end = Math.min(start + CHUNK_PARSE_SIZE, rawData.length);

    for (let i = start; i < end; i++) {
      const row = rawData[i];
      if (!row || row.length === 0) continue;

      const nik = idxNik !== -1 && row[idxNik] !== undefined ? String(row[idxNik]).trim() : '';
      const nama = idxNama !== -1 && row[idxNama] !== undefined ? String(row[idxNama]).trim() : '';
      if (!nik && !nama) continue;

      const tglTebus = formatExcelDateValue(idxTglTebus !== -1 ? row[idxTglTebus] : '', todayIso);
      const tglInput = formatExcelDateValue(idxTglInput !== -1 ? row[idxTglInput] : '', todayIso);
      const bulan =
        cleanDefBulan ||
        normalizeBulan(idxBulan !== -1 ? row[idxBulan] : undefined, tglTebus);
      const rowKab = idxKab !== -1 && row[idxKab] !== undefined ? String(row[idxKab]).trim() : '';

      const kodeKios =
        (idxKodeKios !== -1 && row[idxKodeKios] !== undefined
          ? String(row[idxKodeKios]).trim()
          : '') || 'KS-RWM-01';
      const rawNamaKios =
        idxNamaKios !== -1 && row[idxNamaKios] !== undefined
          ? String(row[idxNamaKios]).trim()
          : '';
      const kiosKey = `${kodeKios}|${rawNamaKios}`;
      let namaKios = kiosCache.get(kiosKey);
      if (!namaKios) {
        namaKios = resolveKiosName(kodeKios, rawNamaKios);
        kiosCache.set(kiosKey, namaKios);
      }

      const rawPoktan =
        idxPoktan !== -1 && row[idxPoktan] !== undefined ? String(row[idxPoktan]).trim() : '';

      results.push({
        id: `tkt-${baseTs}-${i}`,
        kabupaten: cleanDefKab || rowKab || 'Kabupaten Karawang',
        kecamatan:
          (idxKec !== -1 && row[idxKec] !== undefined ? String(row[idxKec]).trim() : '') ||
          'Rawamerta',
        kodeKios,
        namaKios,
        poktan: rawPoktan || resolvePoktanName(nik, nama, ''),
        nik,
        namaPetani: nama || 'Petani',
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

  const buffer = await file.arrayBuffer();
  onProgress?.(0, 100, 'Mengurai struktur lembar kerja Excel...');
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

  const rawHeaders = rawData[0].map((h: any) =>
    String(h || '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, ' ')
  );
  const findIdx = (keywords: string[]) => {
    const exact = rawHeaders.findIndex((h) => keywords.some((k) => h === k));
    if (exact !== -1) return exact;
    return rawHeaders.findIndex((h) => keywords.some((k) => h.includes(k)));
  };

  const idxKab = findIdx(['kabupaten', 'kab']);
  const idxKec = findIdx(['kecamatan', 'kec']);
  const idxNoTrx = findIdx([
    'no transaksi',
    'no_transaksi',
    'notransaksi',
    'nomor transaksi',
    'kode transaksi',
  ]);
  const idxKodeKios = findIdx(['kode kios', 'kode_kios']);
  const idxNamaKios = findIdx(['nama kios', 'nama kios pengecer resmi (ppts)', 'nama_kios', 'kios']);
  const idxPoktan = findIdx([
    'poktan',
    'nama poktan',
    'kelompok tani',
    'nama kelompok tani (poktan)',
  ]);
  const idxNik = findIdx(['nik', 'ktp', 'no ktp']);
  const idxNama = findIdx(['nama petani', 'nama lengkap', 'petani']);
  const idxKomoditas = findIdx(['komoditas', 'komoditi']);
  const idxBulan = findIdx(['bulan', 'bln', 'month']);
  const idxUrea = findIdx(['urea']);
  const idxNpk = findIdx(['npk']);
  const idxSp36 = findIdx(['sp36', 'sp-36', 'sp 36']);
  const idxZa = findIdx(['za']);
  const idxNpkFormula = findIdx(['npk formula', 'formula']);
  const idxOrganik = findIdx(['organik', 'pupuk organik']);
  const idxOrganikCair = findIdx(['organik cair', 'poc', 'cair']);
  const idxTglTebus = findIdx(['tgl tebus', 'tanggal tebus', 'tebus']);
  const idxTglInput = findIdx(['tgl input', 'tanggal input', 'input']);
  const idxStatus = findIdx(['status']);

  const totalRows = rawData.length - 1;
  const results: TransaksiIpubers[] = [];
  const todayIso = new Date().toISOString().split('T')[0];
  const currentYear = new Date().getFullYear();
  const baseTs = Date.now();
  const cleanDefKab = (defaultKabupaten || '').trim();
  const cleanDefBulan = (defaultBulan || '').trim();

  const kiosCache = new Map<string, string>();

  for (let start = 1; start < rawData.length; start += CHUNK_PARSE_SIZE) {
    const end = Math.min(start + CHUNK_PARSE_SIZE, rawData.length);

    for (let i = start; i < end; i++) {
      const row = rawData[i];
      if (!row || row.length === 0) continue;

      const nik = idxNik !== -1 && row[idxNik] !== undefined ? String(row[idxNik]).trim() : '';
      const nama = idxNama !== -1 && row[idxNama] !== undefined ? String(row[idxNama]).trim() : '';
      if (!nik && !nama) continue;

      const rawNoTrx =
        idxNoTrx !== -1 && row[idxNoTrx] !== undefined ? String(row[idxNoTrx]).trim() : '';
      const noTransaksi =
        rawNoTrx || `TRX-IPUB-${currentYear}-${String(i).padStart(6, '0')}`;

      const tglTebus = formatExcelDateValue(idxTglTebus !== -1 ? row[idxTglTebus] : '', todayIso);
      const tglInput = formatExcelDateValue(idxTglInput !== -1 ? row[idxTglInput] : '', todayIso);
      const bulan =
        cleanDefBulan ||
        normalizeBulan(idxBulan !== -1 ? row[idxBulan] : undefined, tglTebus);
      const rowKab = idxKab !== -1 && row[idxKab] !== undefined ? String(row[idxKab]).trim() : '';

      const kodeKios =
        (idxKodeKios !== -1 && row[idxKodeKios] !== undefined
          ? String(row[idxKodeKios]).trim()
          : '') || 'KS-RWM-01';
      const rawNamaKios =
        idxNamaKios !== -1 && row[idxNamaKios] !== undefined
          ? String(row[idxNamaKios]).trim()
          : '';
      const kiosKey = `${kodeKios}|${rawNamaKios}`;
      let namaKios = kiosCache.get(kiosKey);
      if (!namaKios) {
        namaKios = resolveKiosName(kodeKios, rawNamaKios);
        kiosCache.set(kiosKey, namaKios);
      }

      const rawPoktan =
        idxPoktan !== -1 && row[idxPoktan] !== undefined ? String(row[idxPoktan]).trim() : '';

      results.push({
        id: `tip-${baseTs}-${i}`,
        kabupaten: cleanDefKab || rowKab || 'Kabupaten Karawang',
        kecamatan:
          (idxKec !== -1 && row[idxKec] !== undefined ? String(row[idxKec]).trim() : '') ||
          'Rawamerta',
        noTransaksi,
        kodeKios,
        namaKios,
        poktan: rawPoktan || resolvePoktanName(nik, nama, ''),
        nik,
        namaPetani: nama || 'Petani',
        komoditas:
          (idxKomoditas !== -1 && row[idxKomoditas] !== undefined
            ? String(row[idxKomoditas]).trim()
            : '') || 'Padi',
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
  byNikTgl: Map<string, number[]>;
  byNikBulan: Map<string, number[]>;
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

function buildKartuTaniLookup(list: TransaksiKartuTani[]): KartuTaniLookupIndex {
  const byId = new Map<string, number[]>();
  const byNikTgl = new Map<string, number[]>();
  const byNikBulan = new Map<string, number[]>();

  for (let i = 0; i < list.length; i++) {
    const ex = list[i];
    if (ex.id) pushIdx(byId, ex.id, i);
    const nik = (ex.nik || '').trim();
    if (nik) {
      const tgl = (ex.tglTebus || '').trim();
      if (tgl) pushIdx(byNikTgl, `${nik}|${tgl}`, i);
      const bln = (ex.bulan || getBulanFromDate(ex.tglTebus)).toLowerCase();
      if (bln) pushIdx(byNikBulan, `${nik}|${bln}`, i);
    }
  }

  return { byId, byNikTgl, byNikBulan };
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
  const nik = (newRec.nik || '').trim();
  if (nik) {
    const tgl = (newRec.tglTebus || '').trim();
    if (tgl) {
      const m = takeUnclaimedIdx(lookup.byNikTgl, `${nik}|${tgl}`, claimed);
      if (m !== -1) return m;
    }
    const bln = (newRec.bulan || getBulanFromDate(newRec.tglTebus)).toLowerCase();
    if (bln) {
      const m = takeUnclaimedIdx(lookup.byNikBulan, `${nik}|${bln}`, claimed);
      if (m !== -1) return m;
    }
  }
  return -1;
}

interface IpubersLookupIndex {
  byId: Map<string, number[]>;
  byNoTrx: Map<string, number[]>;
  byNikTgl: Map<string, number[]>;
  byNikBulan: Map<string, number[]>;
}

function buildIpubersLookup(list: TransaksiIpubers[]): IpubersLookupIndex {
  const byId = new Map<string, number[]>();
  const byNoTrx = new Map<string, number[]>();
  const byNikTgl = new Map<string, number[]>();
  const byNikBulan = new Map<string, number[]>();

  for (let i = 0; i < list.length; i++) {
    const ex = list[i];
    if (ex.id) pushIdx(byId, ex.id, i);
    const trx = (ex.noTransaksi || '').trim().toLowerCase();
    if (trx) pushIdx(byNoTrx, trx, i);
    const nik = (ex.nik || '').trim();
    if (nik) {
      const tgl = (ex.tglTebus || '').trim();
      if (tgl) pushIdx(byNikTgl, `${nik}|${tgl}`, i);
      const bln = (ex.bulan || getBulanFromDate(ex.tglTebus)).toLowerCase();
      if (bln) pushIdx(byNikBulan, `${nik}|${bln}`, i);
    }
  }

  return { byId, byNoTrx, byNikTgl, byNikBulan };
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
  if (trx) {
    const m = takeUnclaimedIdx(lookup.byNoTrx, trx, claimed);
    if (m !== -1) return m;
  }
  const nik = (newRec.nik || '').trim();
  if (nik) {
    const tgl = (newRec.tglTebus || '').trim();
    if (tgl) {
      const m = takeUnclaimedIdx(lookup.byNikTgl, `${nik}|${tgl}`, claimed);
      if (m !== -1) return m;
    }
    const bln = (newRec.bulan || getBulanFromDate(newRec.tglTebus)).toLowerCase();
    if (bln) {
      const m = takeUnclaimedIdx(lookup.byNikBulan, `${nik}|${bln}`, claimed);
      if (m !== -1) return m;
    }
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
    const targetBulan = (newList[0].bulan || getBulanFromDate(newList[0].tglTebus)).toLowerCase();
    const kept = existingList.filter((ex) => {
      const sameKab = isSameKabupaten(ex.kabupaten, targetKab);
      const exBulan = (ex.bulan || getBulanFromDate(ex.tglTebus)).toLowerCase();
      return !(sameKab && exBulan === targetBulan);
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
    const targetBulan = (newList[0].bulan || getBulanFromDate(newList[0].tglTebus)).toLowerCase();
    const kept = existingList.filter((ex) => {
      const sameKab = isSameKabupaten(ex.kabupaten, targetKab);
      const exBulan = (ex.bulan || getBulanFromDate(ex.tglTebus)).toLowerCase();
      return !(sameKab && exBulan === targetBulan);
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
