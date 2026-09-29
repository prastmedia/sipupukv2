import * as XLSX from 'xlsx';
import { TransaksiKartuTani, TransaksiIpubers } from '../types/transaksi';
import { resolveKiosName } from './kiosUtils';
import { resolvePoktanName } from './poktanUtils';
import { isDatabaseCleared, setDatabaseClearedFlag } from './wilayahUtils';
import { saveKartuTaniToDB, saveIpubersToDB } from './dbStorage';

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

// LocalStorage helpers
export const getStoredTransaksiKartuTani = (): TransaksiKartuTani[] => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_KARTU_TANI);
    if (raw !== null) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed; // Returns [] if empty, keeping database empty
      }
    }
    if (isDatabaseCleared()) {
      return [];
    }
    return INITIAL_SAMPLE_KARTU_TANI;
  } catch {
    return [];
  }
};

export const saveStoredTransaksiKartuTani = (records: TransaksiKartuTani[]): void => {
  if (records.length > 0) {
    setDatabaseClearedFlag(false);
  }
  saveKartuTaniToDB(records).catch(() => {});
  try {
    localStorage.setItem(STORAGE_KEY_KARTU_TANI, JSON.stringify(records));
  } catch (e) {
    console.warn('localStorage quota reached for Kartu Tani (stored in IndexedDB & Firestore instead):', e);
    try {
      localStorage.removeItem(STORAGE_KEY_KARTU_TANI);
    } catch (_) {}
  }
};

export const getStoredTransaksiIpubers = (): TransaksiIpubers[] => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_IPUBERS);
    if (raw !== null) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed; // Returns [] if empty, keeping database empty
      }
    }
    if (isDatabaseCleared()) {
      return [];
    }
    return INITIAL_SAMPLE_IPUBERS;
  } catch {
    return [];
  }
};

export const saveStoredTransaksiIpubers = (records: TransaksiIpubers[]): void => {
  if (records.length > 0) {
    setDatabaseClearedFlag(false);
  }
  saveIpubersToDB(records).catch(() => {});
  try {
    localStorage.setItem(STORAGE_KEY_IPUBERS, JSON.stringify(records));
  } catch (e) {
    console.warn('localStorage quota reached for i-Pubers (stored in IndexedDB & Firestore instead):', e);
    try {
      localStorage.removeItem(STORAGE_KEY_IPUBERS);
    } catch (_) {}
  }
};

// EXCEL EXPORTERS WITH EXACT HEADERS REQUESTED

export const HEADERS_KARTU_TANI = [
  'NO',
  'KABUPATEN',
  'KECAMATAN',
  'KODE KIOS',
  'NAMA KIOS PENGECER RESMI (PPTS)',
  'NAMA KELOMPOK TANI (POKTAN)',
  'NIK',
  'NAMA PETANI',
  'BULAN',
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
    resolvePoktanName(r.nik, r.namaPetani, r.poktan),
    r.nik || '',
    r.namaPetani || '',
    r.bulan || getBulanFromDate(r.tglTebus),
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
  'NAMA KIOS PENGECER RESMI (PPTS)',
  'NAMA KELOMPOK TANI (POKTAN)',
  'NIK',
  'NAMA PETANI',
  'KOMODITAS',
  'BULAN',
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
    r.bulan || getBulanFromDate(r.tglTebus),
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

// Download Blank Excel Templates
export const downloadTemplateKartuTani = () => {
  const sample = [
    1,
    'Kabupaten Karawang',
    'Rawamerta',
    'KS-RWM-01',
    'UD Tani Sejahtera Rawamerta',
    'Poktan Makmur Jaya I',
    '3215011205780001',
    'Ahmad Suryadi',
    'Maret',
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
    'Maret',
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

// Excel / CSV Importers with 'Bulan' Detection
export const parseExcelTransaksiKartuTani = async (file: File): Promise<TransaksiKartuTani[]> => {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[sheetName];
  const rawData: any[][] = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '' });

  if (!rawData || rawData.length < 2) {
    throw new Error('File tidak memiliki data atau tidak memiliki baris header.');
  }

  const rawHeaders = rawData[0].map((h: any) => String(h || '').trim().toLowerCase());
  const findIdx = (keywords: string[]) => rawHeaders.findIndex((h) => keywords.some((k) => h.includes(k)));

  const idxKab = findIdx(['kabupaten', 'kab']);
  const idxKec = findIdx(['kecamatan', 'kec']);
  const idxKodeKios = findIdx(['kode kios', 'kode_kios']);
  const idxNamaKios = findIdx(['nama kios', 'nama_kios', 'kios']);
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

  const results: TransaksiKartuTani[] = [];

  for (let i = 1; i < rawData.length; i++) {
    const row = rawData[i];
    if (!row || row.every((cell) => cell === '')) continue;

    const nik = String(idxNik !== -1 ? row[idxNik] : '').trim();
    const nama = String(idxNama !== -1 ? row[idxNama] : '').trim();
    if (!nik && !nama) continue;

    const rawTglTebus = String(idxTglTebus !== -1 ? row[idxTglTebus] : '').trim();
    const tglTebus = rawTglTebus || new Date().toISOString().split('T')[0];
    const rawBulan = idxBulan !== -1 ? row[idxBulan] : undefined;
    const bulan = normalizeBulan(rawBulan, tglTebus);

    results.push({
      id: `tkt-${Date.now()}-${i}-${Math.random().toString(36).substr(2, 4)}`,
      kabupaten: String(idxKab !== -1 ? row[idxKab] : '').trim() || 'Kabupaten Karawang',
      kecamatan: String(idxKec !== -1 ? row[idxKec] : '').trim() || 'Rawamerta',
      kodeKios: String(idxKodeKios !== -1 ? row[idxKodeKios] : '').trim() || 'KS-RWM-01',
      namaKios: resolveKiosName(
        String(idxKodeKios !== -1 ? row[idxKodeKios] : ''),
        String(idxNamaKios !== -1 ? row[idxNamaKios] : '')
      ),
      poktan: resolvePoktanName(
        nik,
        nama,
        String(idxPoktan !== -1 ? row[idxPoktan] : '')
      ),
      nik,
      namaPetani: nama || 'Petani',
      bulan,
      urea: Number(idxUrea !== -1 ? row[idxUrea] : 0) || 0,
      npk: Number(idxNpk !== -1 ? row[idxNpk] : 0) || 0,
      sp36: Number(idxSp36 !== -1 ? row[idxSp36] : 0) || 0,
      za: Number(idxZa !== -1 ? row[idxZa] : 0) || 0,
      npkFormula: Number(idxNpkFormula !== -1 ? row[idxNpkFormula] : 0) || 0,
      organik: Number(idxOrganik !== -1 ? row[idxOrganik] : 0) || 0,
      organikCair: Number(idxOrganikCair !== -1 ? row[idxOrganikCair] : 0) || 0,
      tglTebus,
      tglInput: String(idxTglInput !== -1 ? row[idxTglInput] : '').trim() || new Date().toISOString().split('T')[0],
      status: String(idxStatus !== -1 ? row[idxStatus] : 'Berhasil').trim() || 'Berhasil',
    });
  }

  return results;
};

export const parseExcelTransaksiIpubers = async (file: File): Promise<TransaksiIpubers[]> => {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[sheetName];
  const rawData: any[][] = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '' });

  if (!rawData || rawData.length < 2) {
    throw new Error('File tidak memiliki data atau tidak memiliki baris header.');
  }

  const rawHeaders = rawData[0].map((h: any) => String(h || '').trim().toLowerCase());
  const findIdx = (keywords: string[]) => rawHeaders.findIndex((h) => keywords.some((k) => h.includes(k)));

  const idxKab = findIdx(['kabupaten', 'kab']);
  const idxKec = findIdx(['kecamatan', 'kec']);
  const idxNoTrx = findIdx(['no transaksi', 'no_transaksi', 'notransaksi', 'nomor transaksi', 'kode transaksi']);
  const idxKodeKios = findIdx(['kode kios', 'kode_kios']);
  const idxNamaKios = findIdx(['nama kios', 'nama_kios', 'kios']);
  const idxPoktan = findIdx(['poktan', 'kelompok tani', 'nama poktan']);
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

  const results: TransaksiIpubers[] = [];

  for (let i = 1; i < rawData.length; i++) {
    const row = rawData[i];
    if (!row || row.every((cell) => cell === '')) continue;

    const nik = String(idxNik !== -1 ? row[idxNik] : '').trim();
    const nama = String(idxNama !== -1 ? row[idxNama] : '').trim();
    if (!nik && !nama) continue;

    const autoTrx = `TRX-IPUB-${new Date().getFullYear()}-${String(i).padStart(5, '0')}`;
    const rawTglTebus = String(idxTglTebus !== -1 ? row[idxTglTebus] : '').trim();
    const tglTebus = rawTglTebus || new Date().toISOString().split('T')[0];
    const rawBulan = idxBulan !== -1 ? row[idxBulan] : undefined;
    const bulan = normalizeBulan(rawBulan, tglTebus);

    results.push({
      id: `tip-${Date.now()}-${i}-${Math.random().toString(36).substr(2, 4)}`,
      kabupaten: String(idxKab !== -1 ? row[idxKab] : '').trim() || 'Kabupaten Karawang',
      kecamatan: String(idxKec !== -1 ? row[idxKec] : '').trim() || 'Rawamerta',
      noTransaksi: String(idxNoTrx !== -1 ? row[idxNoTrx] : '').trim() || autoTrx,
      kodeKios: String(idxKodeKios !== -1 ? row[idxKodeKios] : '').trim() || 'KS-RWM-01',
      namaKios: resolveKiosName(
        String(idxKodeKios !== -1 ? row[idxKodeKios] : ''),
        String(idxNamaKios !== -1 ? row[idxNamaKios] : '')
      ),
      poktan: resolvePoktanName(
        nik,
        nama,
        String(idxPoktan !== -1 ? row[idxPoktan] : '')
      ),
      nik,
      namaPetani: nama || 'Petani',
      komoditas: String(idxKomoditas !== -1 ? row[idxKomoditas] : '').trim() || 'Padi',
      bulan,
      urea: Number(idxUrea !== -1 ? row[idxUrea] : 0) || 0,
      npk: Number(idxNpk !== -1 ? row[idxNpk] : 0) || 0,
      sp36: Number(idxSp36 !== -1 ? row[idxSp36] : 0) || 0,
      za: Number(idxZa !== -1 ? row[idxZa] : 0) || 0,
      npkFormula: Number(idxNpkFormula !== -1 ? row[idxNpkFormula] : 0) || 0,
      organik: Number(idxOrganik !== -1 ? row[idxOrganik] : 0) || 0,
      organikCair: Number(idxOrganikCair !== -1 ? row[idxOrganikCair] : 0) || 0,
      tglTebus,
      tglInput: String(idxTglInput !== -1 ? row[idxTglInput] : '').trim() || new Date().toISOString().split('T')[0],
      status: String(idxStatus !== -1 ? row[idxStatus] : 'Tersalurkan').trim() || 'Tersalurkan',
    });
  }

  return results;
};

// UPSERT & OVERWRITE HELPERS

/**
 * Merges newly uploaded Transaksi Kartu Tani records into existing records.
 * In 'upsert' mode: matches existing records by ID or by (NIK + (tglTebus OR bulan)).
 * Existing matching records are OVERWRITTEN (updated) with the newly uploaded row data.
 * Non-matching records are prepended as new entries.
 */
export const mergeTransaksiKartuTani = (
  existingList: TransaksiKartuTani[],
  newList: TransaksiKartuTani[],
  mode: 'upsert' | 'replace_all' = 'upsert'
): TransaksiKartuTani[] => {
  if (mode === 'replace_all') {
    return [...newList];
  }

  const result = [...existingList];
  const updatedIndices = new Set<number>();

  for (const newRec of newList) {
    const newMonth = (newRec.bulan || getBulanFromDate(newRec.tglTebus)).toLowerCase();

    const matchIdx = result.findIndex((ex, idx) => {
      if (updatedIndices.has(idx)) return false;
      if (newRec.id && ex.id === newRec.id) return true;
      if (ex.nik && newRec.nik && ex.nik.trim() === newRec.nik.trim()) {
        const exMonth = (ex.bulan || getBulanFromDate(ex.tglTebus)).toLowerCase();
        if (ex.tglTebus && newRec.tglTebus && ex.tglTebus.trim() === newRec.tglTebus.trim()) {
          return true;
        }
        if (exMonth && newMonth && exMonth === newMonth) {
          return true;
        }
      }
      return false;
    });

    if (matchIdx >= 0) {
      result[matchIdx] = {
        ...newRec,
        id: result[matchIdx].id, // preserve identifier
      };
      updatedIndices.add(matchIdx);
    } else {
      result.unshift(newRec);
    }
  }

  return result;
};

/**
 * Merges newly uploaded Transaksi i-Pubers records into existing records.
 * In 'upsert' mode: matches existing records by ID, noTransaksi, or (NIK + (tglTebus OR bulan)).
 * Existing matching records are OVERWRITTEN (updated) with the newly uploaded row data.
 * Non-matching records are prepended as new entries.
 */
export const mergeTransaksiIpubers = (
  existingList: TransaksiIpubers[],
  newList: TransaksiIpubers[],
  mode: 'upsert' | 'replace_all' = 'upsert'
): TransaksiIpubers[] => {
  if (mode === 'replace_all') {
    return [...newList];
  }

  const result = [...existingList];
  const updatedIndices = new Set<number>();

  for (const newRec of newList) {
    const newMonth = (newRec.bulan || getBulanFromDate(newRec.tglTebus)).toLowerCase();

    const matchIdx = result.findIndex((ex, idx) => {
      if (updatedIndices.has(idx)) return false;
      if (newRec.id && ex.id === newRec.id) return true;
      if (
        newRec.noTransaksi &&
        ex.noTransaksi &&
        ex.noTransaksi.trim().toLowerCase() === newRec.noTransaksi.trim().toLowerCase()
      ) {
        return true;
      }
      if (ex.nik && newRec.nik && ex.nik.trim() === newRec.nik.trim()) {
        const exMonth = (ex.bulan || getBulanFromDate(ex.tglTebus)).toLowerCase();
        if (ex.tglTebus && newRec.tglTebus && ex.tglTebus.trim() === newRec.tglTebus.trim()) {
          return true;
        }
        if (exMonth && newMonth && exMonth === newMonth) {
          return true;
        }
      }
      return false;
    });

    if (matchIdx >= 0) {
      result[matchIdx] = {
        ...newRec,
        id: result[matchIdx].id, // preserve identifier
      };
      updatedIndices.add(matchIdx);
    } else {
      result.unshift(newRec);
    }
  }

  return result;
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

  for (const newRec of newList) {
    const m = newRec.bulan || getBulanFromDate(newRec.tglTebus);
    if (m) monthsSet.add(m);

    const newMonth = m.toLowerCase();
    const matchIdx = existingList.findIndex((ex, idx) => {
      if (matchedSet.has(idx)) return false;
      if (newRec.id && ex.id === newRec.id) return true;
      if (ex.nik && newRec.nik && ex.nik.trim() === newRec.nik.trim()) {
        const exMonth = (ex.bulan || getBulanFromDate(ex.tglTebus)).toLowerCase();
        if (ex.tglTebus && newRec.tglTebus && ex.tglTebus.trim() === newRec.tglTebus.trim()) return true;
        if (exMonth && newMonth && exMonth === newMonth) return true;
      }
      return false;
    });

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

  for (const newRec of newList) {
    const m = newRec.bulan || getBulanFromDate(newRec.tglTebus);
    if (m) monthsSet.add(m);

    const newMonth = m.toLowerCase();
    const matchIdx = existingList.findIndex((ex, idx) => {
      if (matchedSet.has(idx)) return false;
      if (newRec.id && ex.id === newRec.id) return true;
      if (
        newRec.noTransaksi &&
        ex.noTransaksi &&
        ex.noTransaksi.trim().toLowerCase() === newRec.noTransaksi.trim().toLowerCase()
      ) {
        return true;
      }
      if (ex.nik && newRec.nik && ex.nik.trim() === newRec.nik.trim()) {
        const exMonth = (ex.bulan || getBulanFromDate(ex.tglTebus)).toLowerCase();
        if (ex.tglTebus && newRec.tglTebus && ex.tglTebus.trim() === newRec.tglTebus.trim()) return true;
        if (exMonth && newMonth && exMonth === newMonth) return true;
      }
      return false;
    });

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
