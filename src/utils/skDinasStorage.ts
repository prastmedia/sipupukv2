/**
 * Storage and calculations for Alokasi SK Dinas Per Kecamatan.
 *
 * The monthly distributor breakdown is the canonical source when it exists.
 * Legacy annual rows are retained only as a compatibility fallback for districts
 * that have not yet received a monthly SK import.
 */

export interface AlokasiSKDinas {
  id?: string;
  kabupaten: string;
  kecamatan: string;
  nomorSK?: string;
  tanggalSK?: string;
  tahun?: number;
  urea: number;
  npk: number;
  npkFormula: number;
  organik: number;
  za: number;
  sp36?: number;
  organikCair?: number;
  keterangan?: string;
  statusSK?: string;
  updatedAt?: number;
}

const SK_DINAS_STORAGE_KEY = 'si_pupuk_alokasi_sk_dinas_list';
const MONTHLY_SK_STORAGE_KEY = 'sipupuk_sk_dinas_monthly_v1';
const MONTHS = ['JAN','FEB','MAR','APR','MEI','JUN','JUL','AUG','SEP','OKT','NOP','DES'] as const;

type MonthlySkRow = {
  kabupaten?: string;
  kecamatan?: string;
  jenisPupuk?: string;
  tahun?: number;
  bulan?: Partial<Record<(typeof MONTHS)[number], number>>;
};

export function cleanWilayahKey(str?: string): string {
  return (str || '')
    .trim()
    .toLowerCase()
    .replace(/^kabupaten\s+/i, '')
    .replace(/^kab\.\s+/i, '')
    .replace(/^kecamatan\s+/i, '')
    .replace(/^kec\.\s+/i, '')
    .replace(/[^a-z0-9]/g, '');
}

function readMonthlyRows(): MonthlySkRow[] {
  try {
    if (typeof window === 'undefined') return [];
    const parsed = JSON.parse(localStorage.getItem(MONTHLY_SK_STORAGE_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.filter((row) => row && typeof row === 'object') : [];
  } catch {
    return [];
  }
}

export function aggregateMonthlySkRows(
  sourceRows: MonthlySkRow[],
  kabupaten: string,
  kecamatan: string,
  year?: number
) {
  const kabKey = cleanWilayahKey(kabupaten);
  const kecKey = cleanWilayahKey(kecamatan);
  if (!kecKey) return null;
  const rows = sourceRows.filter((row) =>
    cleanWilayahKey(row.kabupaten) === kabKey &&
    cleanWilayahKey(row.kecamatan) === kecKey &&
    (!year || Number(row.tahun) === year)
  );
  if (!rows.length) return null;

  const selectedYear = year || Math.max(...rows.map((row) => Number(row.tahun) || 0));
  const selectedRows = rows.filter((row) => Number(row.tahun) === selectedYear);
  const totals = { urea: 0, npk: 0, npkFormula: 0, organik: 0, za: 0, sp36: 0, organikCair: 0 };
  const fields: Record<string, keyof typeof totals> = {
    UREA: 'urea', NPK: 'npk', 'NPK FORMULA': 'npkFormula',
    ORGANIK: 'organik', ZA: 'za', SP36: 'sp36', 'ORGANIK CAIR': 'organikCair',
  };
  for (const row of selectedRows) {
    const fertilizer = String(row.jenisPupuk || '').trim().toUpperCase().replace(/[._-]+/g, ' ').replace(/\s+/g, ' ');
    const field = fields[fertilizer];
    if (!field) continue;
    totals[field] += MONTHS.reduce((sum, month) => sum + Math.max(0, Number(row.bulan?.[month] || 0)), 0);
  }
  return { year: selectedYear, totals, rowCount: selectedRows.length };
}

function aggregateMonthlySk(kabupaten: string, kecamatan: string, year?: number) {
  return aggregateMonthlySkRows(readMonthlyRows(), kabupaten, kecamatan, year);
}

export function hasMonthlySkForKecamatan(kabupaten: string, kecamatan: string, year?: number): boolean {
  return aggregateMonthlySk(kabupaten, kecamatan, year) !== null;
}

function readLegacyRows(): AlokasiSKDinas[] {
  try {
    if (typeof window === 'undefined') return [];
    const parsed = JSON.parse(localStorage.getItem(SK_DINAS_STORAGE_KEY) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function getStoredAlokasiSKDinasList(): AlokasiSKDinas[] {
  const legacy = readLegacyRows();

  // Monthly SK rows override annual manual totals per district/product.
  const monthlyRows = readMonthlyRows();
  const districtKeys = new Map<string, { kabupaten: string; kecamatan: string }>();
  for (const row of monthlyRows) {
    const kabupaten = String(row.kabupaten || '').trim();
    const kecamatan = String(row.kecamatan || '').trim();
    if (!kabupaten || !kecamatan) continue;
    const key = cleanWilayahKey(kabupaten) + '::' + cleanWilayahKey(kecamatan);
    if (!districtKeys.has(key)) districtKeys.set(key, { kabupaten, kecamatan });
  }

  const derived = Array.from(districtKeys.values()).map(({ kabupaten, kecamatan }) => {
    const monthly = aggregateMonthlySkRows(monthlyRows, kabupaten, kecamatan);
    const old = legacy.find((item) =>
      cleanWilayahKey(item.kabupaten) === cleanWilayahKey(kabupaten) &&
      cleanWilayahKey(item.kecamatan) === cleanWilayahKey(kecamatan)
    );
    return {
      ...(old || {}),
      kabupaten,
      kecamatan,
      tahun: monthly?.year || old?.tahun || new Date().getFullYear(),
      ...(monthly?.totals || {}),
    } as AlokasiSKDinas;
  });

  const derivedKeys = new Set(derived.map((item) => cleanWilayahKey(item.kabupaten) + '::' + cleanWilayahKey(item.kecamatan)));
  return [...derived, ...legacy.filter((item) =>
    !derivedKeys.has(cleanWilayahKey(item.kabupaten) + '::' + cleanWilayahKey(item.kecamatan))
  )];
}

export function saveStoredAlokasiSKDinasList(list: AlokasiSKDinas[]): void {
  try {
    if (typeof window === 'undefined') return;
    localStorage.setItem(SK_DINAS_STORAGE_KEY, JSON.stringify(list));
    window.dispatchEvent(new CustomEvent('sipupuk:sk-dinas-updated', { detail: list }));
  } catch {}
}

export function findAlokasiSKDinasForKecamatan(
  list: AlokasiSKDinas[],
  kabupaten: string,
  kecamatan: string,
  year?: number
): AlokasiSKDinas | null {
  const kabKey = cleanWilayahKey(kabupaten);
  const kecKey = cleanWilayahKey(kecamatan);
  if (!kecKey) return null;

  const monthly = aggregateMonthlySk(kabupaten, kecamatan, year);
  const lookupList = year ? readLegacyRows() : list;
  const found = lookupList.find((item) => {
    const itemKecKey = cleanWilayahKey(item.kecamatan);
    if (!kabKey && itemKecKey !== kecKey) return false;
    const itemKabKey = cleanWilayahKey(item.kabupaten);
    if (kabKey && !(itemKecKey === kecKey && (itemKabKey === kabKey || !itemKabKey))) return false;
    return !year || !item.tahun || Number(item.tahun) === year;
  });

  if (monthly) {
    return {
      ...(found || {}),
      kabupaten,
      kecamatan,
      tahun: monthly.year,
      ...monthly.totals,
    } as AlokasiSKDinas;
  }
  return found || null;
}

export function upsertAlokasiSKDinasInList(
  list: AlokasiSKDinas[],
  entry: AlokasiSKDinas
): AlokasiSKDinas[] {
  const kabKey = cleanWilayahKey(entry.kabupaten);
  const kecKey = cleanWilayahKey(entry.kecamatan);
  const cleanEntry: AlokasiSKDinas = {
    ...entry,
    kabupaten: (entry.kabupaten || '').trim(),
    kecamatan: (entry.kecamatan || '').trim(),
    urea: Number(entry.urea) || 0,
    npk: Number(entry.npk) || 0,
    npkFormula: Number(entry.npkFormula) || 0,
    organik: Number(entry.organik) || 0,
    za: Number(entry.za) || 0,
    sp36: Number(entry.sp36) || 0,
    organikCair: Number(entry.organikCair) || 0,
    tahun: entry.tahun || new Date().getFullYear(),
    updatedAt: Date.now(),
  };
  const existingIdx = list.findIndex((item) =>
    cleanWilayahKey(item.kecamatan) === kecKey &&
    (cleanWilayahKey(item.kabupaten) === kabKey || !kabKey || !cleanWilayahKey(item.kabupaten))
  );
  const nextList = existingIdx >= 0
    ? list.map((item, idx) => idx === existingIdx ? { ...item, ...cleanEntry } : item)
    : [cleanEntry, ...list];
  saveStoredAlokasiSKDinasList(nextList);
  return nextList;
}

export function removeAlokasiSKDinasFromList(
  list: AlokasiSKDinas[],
  kabupaten: string,
  kecamatan: string
): AlokasiSKDinas[] {
  const kabKey = cleanWilayahKey(kabupaten);
  const kecKey = cleanWilayahKey(kecamatan);
  const nextList = list.filter((item) =>
    !(cleanWilayahKey(item.kecamatan) === kecKey &&
      (cleanWilayahKey(item.kabupaten) === kabKey || !kabKey || !cleanWilayahKey(item.kabupaten)))
  );
  saveStoredAlokasiSKDinasList(nextList);
  return nextList;
}
