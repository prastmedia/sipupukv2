import { PetaniRecord, FarmerAggregated } from '../types/fertilizer';
import { resolveKiosName } from './kiosUtils';
import { unpackPetaniCompact } from './compactCodec';

export interface KecamatanSummary {
  namaKecamatan: string;
  namaKabupaten: string;
  totalRecords: number;
  totalPetani: number;
  totalLuasHa: number;
  totalUrea: number;
  totalNpk: number;
  totalNpkFormula: number;
  totalOrganik: number;
  totalZa: number;
  grandTotalPupuk: number;
  poktanList: string[];
  kiosList: { kode: string; nama: string }[];
  desaList: string[];
  hasAnomaly: boolean;
}

export interface KabupatenGroup {
  namaKabupaten: string;
  totalRecords: number;
  totalPetani: number;
  kecamatanList: KecamatanSummary[];
}

export interface RegisteredWilayah {
  namaKabupaten: string;
  namaKecamatan: string;
}

export const LOCAL_STORAGE_RECORDS_KEY = 'si_pupuk_master_records_v1';
export const LOCAL_STORAGE_WILAYAH_KEY = 'si_pupuk_core_v3_wilayah';
export const LOCAL_STORAGE_DB_CLEARED_KEY = 'si_pupuk_core_v3_cleared';

// In-memory state mirrors backed by Compact v3 LocalStorage & IndexedDB + Firebase Firestore
let memoryRecords: PetaniRecord[] = (() => {
  try {
    if (typeof window !== 'undefined') {
      const rawV3 = localStorage.getItem('si_pupuk_compact_v3_petani');
      if (rawV3) {
        const parsed = JSON.parse(rawV3);
        if (parsed && parsed.v === 3) {
          return unpackPetaniCompact(parsed);
        }
      }
      const rawV1 = localStorage.getItem('si_pupuk_master_records_v1');
      if (rawV1) {
        const parsedV1 = JSON.parse(rawV1);
        if (Array.isArray(parsedV1) && parsedV1.length > 0) return parsedV1;
      }
    }
  } catch {}
  return [];
})();
let memoryWilayahList: RegisteredWilayah[] = (() => {
  try {
    if (typeof window !== 'undefined') {
      const raw =
        localStorage.getItem(LOCAL_STORAGE_WILAYAH_KEY) ||
        localStorage.getItem('si_pupuk_registered_wilayah_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    }
  } catch {}
  return [];
})();
let memoryDbCleared: boolean = (() => {
  try {
    if (typeof window !== 'undefined') {
      return localStorage.getItem(LOCAL_STORAGE_DB_CLEARED_KEY) === 'true';
    }
  } catch {}
  return false;
})();

/**
 * Checks whether the user has explicitly cleared / reset the database.
 */
export function isDatabaseCleared(): boolean {
  return memoryDbCleared;
}

/**
 * Sets or clears the database cleared marker.
 */
export function setDatabaseClearedFlag(cleared: boolean): void {
  memoryDbCleared = Boolean(cleared);
  try {
    if (typeof window !== 'undefined') {
      localStorage.setItem(LOCAL_STORAGE_DB_CLEARED_KEY, memoryDbCleared ? 'true' : 'false');
    }
  } catch {}
}

export const DEFAULT_WILAYAH_LIST: RegisteredWilayah[] = [];

const kabKeyCache = new Map<string, string>();
const kecKeyCache = new Map<string, string>();
const recordsKabSetCache = new WeakMap<PetaniRecord[], string[]>();
const hierarchyMemoCache = new WeakMap<
  PetaniRecord[],
  { wilayahLen: number; firstWilayah: string; result: KabupatenGroup[] }
>();

/**
 * Strips optional 'Kabupaten' / 'Kab.' prefix and normalizes case/whitespace for reliable comparison
 */
export function cleanKabupatenKey(val?: string): string {
  if (!val) return '';
  const hit = kabKeyCache.get(val);
  if (hit !== undefined) return hit;
  const cleaned = val
    .trim()
    .toLowerCase()
    .replace(/^(kabupaten|kab\.?)\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (kabKeyCache.size < 2000) {
    kabKeyCache.set(val, cleaned);
  }
  return cleaned;
}

export function isSameKabupaten(a?: string, b?: string): boolean {
  if (a === b && a) return true;
  const ka = cleanKabupatenKey(a);
  const kb = cleanKabupatenKey(b);
  if (!ka || !kb) return false;
  return ka === kb;
}

export function cleanKecamatanKey(val?: string): string {
  if (!val) return '';
  const hit = kecKeyCache.get(val);
  if (hit !== undefined) return hit;
  const cleaned = val
    .trim()
    .toLowerCase()
    .replace(/^(kecamatan|kec\.?)\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (kecKeyCache.size < 5000) {
    kecKeyCache.set(val, cleaned);
  }
  return cleaned;
}

export function isSameKecamatan(a?: string, b?: string): boolean {
  if (a === b && a) return true;
  const ka = cleanKecamatanKey(a);
  const kb = cleanKecamatanKey(b);
  if (!ka || !kb) return false;
  return ka === kb;
}

/**
 * Returns a list of all distinct Kabupaten names known to the system.
 */
export function getAllKnownKabupatenList(
  customWilayah?: RegisteredWilayah[],
  customRecords?: PetaniRecord[]
): string[] {
  const currentList = customWilayah || memoryWilayahList;
  const byCleanKey = new Map<string, string>();

  const addKab = (raw?: string) => {
    if (!raw) return;
    const trimmed = raw.trim();
    if (!trimmed) return;
    const key = cleanKabupatenKey(trimmed);
    if (!key) return;
    if (!byCleanKey.has(key)) {
      byCleanKey.set(key, trimmed);
    }
  };

  for (let i = 0; i < currentList.length; i++) {
    addKab(currentList[i].namaKabupaten);
  }

  const storedRecords = customRecords || memoryRecords;
  if (storedRecords && Array.isArray(storedRecords) && storedRecords.length > 0) {
    let recordKabs = recordsKabSetCache.get(storedRecords);
    if (!recordKabs) {
      const set = new Set<string>();
      for (let i = 0; i < storedRecords.length; i++) {
        const k = storedRecords[i].kabupaten;
        if (k) set.add(k);
      }
      recordKabs = Array.from(set);
      recordsKabSetCache.set(storedRecords, recordKabs);
    }
    for (let i = 0; i < recordKabs.length; i++) {
      addKab(recordKabs[i]);
    }
  }

  const result = Array.from(byCleanKey.values()).filter(Boolean);
  return result.sort((a, b) => a.localeCompare(b));
}

/**
 * Loads registered kabupaten & kecamatan list from in-memory Firebase mirror.
 */
export function getStoredWilayahList(): RegisteredWilayah[] {
  return [...memoryWilayahList];
}

/**
 * Updates in-memory registered wilayah mirror.
 */
export function saveStoredWilayahList(list: RegisteredWilayah[]): void {
  memoryWilayahList = Array.isArray(list) ? [...list] : [];
  try {
    if (typeof window !== 'undefined') {
      localStorage.setItem(LOCAL_STORAGE_WILAYAH_KEY, JSON.stringify(memoryWilayahList));
    }
  } catch {}
}

/**
 * Adds a new kecamatan under a kabupaten without losing existing data.
 */
export function addRegisteredKecamatan(
  namaKabupaten: string,
  namaKecamatan: string,
  baseList?: RegisteredWilayah[]
): RegisteredWilayah[] {
  return addRegisteredKecamatanBulk([{ namaKabupaten, namaKecamatan }], baseList);
}

/**
 * Bulk registers multiple (kabupaten, kecamatan) pairs in a single O(N) pass.
 * Prevents cloning arrays 100,000 times during large Excel imports.
 */
export function addRegisteredKecamatanBulk(
  pairs: { namaKabupaten: string; namaKecamatan: string }[],
  baseList?: RegisteredWilayah[]
): RegisteredWilayah[] {
  const currentList = baseList ? [...baseList] : [...memoryWilayahList];
  if (!pairs || pairs.length === 0) {
    memoryWilayahList = currentList;
    return currentList;
  }

  // Build fast lookup maps of canonical Kabupaten names and existing (kabKey|kecKey) pairs
  const kabCanonicalMap = new Map<string, string>();
  const existingPairSet = new Set<string>();

  for (let i = 0; i < currentList.length; i++) {
    const w = currentList[i];
    const kKey = cleanKabupatenKey(w.namaKabupaten);
    const cKey = cleanKecamatanKey(w.namaKecamatan);
    if (kKey && !kabCanonicalMap.has(kKey)) {
      kabCanonicalMap.set(kKey, w.namaKabupaten.trim());
    }
    if (kKey && cKey) {
      existingPairSet.add(`${kKey}__${cKey}`);
    }
  }

  for (let i = 0; i < pairs.length; i++) {
    const rawKab = (pairs[i].namaKabupaten || '').trim();
    const rawKec = (pairs[i].namaKecamatan || '').trim();
    if (!rawKab || !rawKec) continue;

    const kKey = cleanKabupatenKey(rawKab);
    const cKey = cleanKecamatanKey(rawKec);
    if (!kKey || !cKey) continue;

    let canonicalKab = kabCanonicalMap.get(kKey);
    if (!canonicalKab) {
      canonicalKab = rawKab;
      kabCanonicalMap.set(kKey, canonicalKab);
    }

    const pairKey = `${kKey}__${cKey}`;
    if (!existingPairSet.has(pairKey)) {
      existingPairSet.add(pairKey);
      currentList.push({ namaKabupaten: canonicalKab, namaKecamatan: rawKec });
    }
  }

  memoryWilayahList = currentList;
  saveStoredWilayahList(currentList);
  return currentList;
}

/**
 * Removes a specific kecamatan from registered list.
 */
export function removeRegisteredKecamatan(
  namaKabupaten: string,
  namaKecamatan: string,
  baseList?: RegisteredWilayah[]
): RegisteredWilayah[] {
  const currentList = baseList ? [...baseList] : [...memoryWilayahList];

  const updated = currentList.filter(
    (w) =>
      !(
        isSameKabupaten(w.namaKabupaten, namaKabupaten) &&
        isSameKecamatan(w.namaKecamatan, namaKecamatan)
      )
  );

  memoryWilayahList = updated;
  saveStoredWilayahList(updated);
  return updated;
}

/**
 * Removes an entire kabupaten and all its kecamatan from registered list.
 */
export function removeRegisteredKabupaten(
  namaKabupaten: string,
  baseList?: RegisteredWilayah[]
): RegisteredWilayah[] {
  const currentList = baseList ? [...baseList] : [...memoryWilayahList];

  const updated = currentList.filter(
    (w) => !isSameKabupaten(w.namaKabupaten, namaKabupaten)
  );

  memoryWilayahList = updated;
  saveStoredWilayahList(updated);
  return updated;
}

/**
 * Reads all master records from in-memory mirror without O(N) array cloning.
 */
export function getStoredMasterRecords(): PetaniRecord[] | null {
  return memoryRecords;
}

/**
 * Updates in-memory master records mirror without O(N) array cloning.
 */
export function saveStoredMasterRecords(records: PetaniRecord[]): void {
  if (records && records.length > 0) {
    setDatabaseClearedFlag(false);
  }
  memoryRecords = Array.isArray(records) ? records : [];
}

/**
 * Normalizes kabupaten name or provides clean default.
 */
export function normalizeKabupaten(val?: string): string {
  const trimmed = (val || '').trim();
  return trimmed || 'Kabupaten Karawang';
}

/**
 * Normalizes kecamatan name or provides clean default.
 */
export function normalizeKecamatan(val?: string): string {
  const trimmed = (val || '').trim();
  return trimmed || 'Lainnya / Umum';
}

/**
 * Builds hierarchical Kabupaten -> Kecamatan groups with analytics summaries.
 * Ensures all registered kecamatan are included even if they have 0 records yet.
 */
export function getWilayahHierarchy(
  records: PetaniRecord[],
  farmers: FarmerAggregated[] = [],
  registeredWilayah: RegisteredWilayah[] = getStoredWilayahList()
): KabupatenGroup[] {
  const firstWilKey =
    registeredWilayah.length > 0
      ? `${registeredWilayah[0].namaKabupaten}|${registeredWilayah[0].namaKecamatan}|${registeredWilayah[registeredWilayah.length - 1].namaKecamatan}`
      : '';

  if (records && typeof records === 'object') {
    const cached = hierarchyMemoCache.get(records);
    if (
      cached &&
      cached.wilayahLen === registeredWilayah.length &&
      cached.firstWilayah === firstWilKey
    ) {
      return cached.result;
    }
  }

  // Map of canonical Kabupaten name -> Map of canonical Kecamatan name -> records[]
  const kabMap = new Map<string, Map<string, PetaniRecord[]>>();
  const kabKeyToCanonical = new Map<string, string>();
  const kecKeyToCanonical = new Map<string, string>();

  const resolveKabName = (raw?: string): string => {
    const clean = normalizeKabupaten(raw);
    const key = cleanKabupatenKey(clean);
    if (!kabKeyToCanonical.has(key)) {
      kabKeyToCanonical.set(key, clean);
    }
    return kabKeyToCanonical.get(key)!;
  };

  const resolveKecName = (kabCanonical: string, rawKec?: string): string => {
    const clean = normalizeKecamatan(rawKec);
    const key = `${cleanKabupatenKey(kabCanonical)}|${cleanKecamatanKey(clean)}`;
    if (!kecKeyToCanonical.has(key)) {
      kecKeyToCanonical.set(key, clean);
    }
    return kecKeyToCanonical.get(key)!;
  };

  // 1. Pre-populate registered wilayah so newly added kecamatan are never lost
  registeredWilayah.forEach((w) => {
    const kab = resolveKabName(w.namaKabupaten);
    const kec = resolveKecName(kab, w.namaKecamatan);

    if (!kabMap.has(kab)) {
      kabMap.set(kab, new Map());
    }
    const kecMap = kabMap.get(kab)!;
    if (!kecMap.has(kec)) {
      kecMap.set(kec, []);
    }
  });

  // 2. Populate records
  records.forEach((r) => {
    const kab = resolveKabName(r.kabupaten);
    const kec = resolveKecName(kab, r.kecamatan);

    if (!kabMap.has(kab)) {
      kabMap.set(kab, new Map());
    }
    const kecMap = kabMap.get(kab)!;
    if (!kecMap.has(kec)) {
      kecMap.set(kec, []);
    }
    kecMap.get(kec)!.push(r);
  });

  const farmerByNik = new Map<string, FarmerAggregated>();
  farmers.forEach((f) => farmerByNik.set(f.ktp, f));

  const result: KabupatenGroup[] = [];

  kabMap.forEach((kecMap, namaKabupaten) => {
    let kabTotalRecords = 0;
    const kabPetaniNiks = new Set<string>();
    const kecamatanList: KecamatanSummary[] = [];

    kecMap.forEach((recs, namaKecamatan) => {
      kabTotalRecords += recs.length;
      const kecPetaniNiks = new Set<string>();
      const poktanSet = new Set<string>();
      const kiosMap = new Map<string, string>();
      const desaSet = new Set<string>();

      let totalLuasHa = 0;
      let totalUrea = 0;
      let totalNpk = 0;
      let totalNpkFormula = 0;
      let totalOrganik = 0;
      let totalZa = 0;
      let hasAnomaly = false;

      recs.forEach((r) => {
        const cleanNik = (r.ktp || '').replace(/\s+/g, '');
        if (cleanNik) {
          kecPetaniNiks.add(cleanNik);
          kabPetaniNiks.add(cleanNik);

          const agg = farmerByNik.get(cleanNik);
          if (
            agg &&
            (agg.isMultiPoktan ||
              agg.isMultiKios ||
              agg.isDuplicateEntry ||
              agg.isExceedingMaxLand)
          ) {
            hasAnomaly = true;
          }
        }

        if (r.namaPoktan) poktanSet.add(r.namaPoktan.trim());
        if (r.kodeKios || r.namaKios) {
          const kCode = (r.kodeKios || '').trim();
          const kName = resolveKiosName(kCode, r.namaKios);
          kiosMap.set(kCode || kName, kName);
        }
        if (r.kodeDesa) desaSet.add(r.kodeDesa.trim());

        const luas =
          (Number(r.luasLahanMT1) || 0) +
          (Number(r.luasLahanMT2) || 0) +
          (Number(r.luasLahanMT3) || 0);
        totalLuasHa += luas;

        totalUrea +=
          (Number(r.pupukUreaMT1) || 0) +
          (Number(r.pupukUreaMT2) || 0) +
          (Number(r.pupukUreaMT3) || 0);
        totalNpk +=
          (Number(r.pupukNpkMT1) || 0) +
          (Number(r.pupukNpkMT2) || 0) +
          (Number(r.pupukNpkMT3) || 0);
        totalNpkFormula +=
          (Number(r.pupukNpkFormulaMT1) || 0) +
          (Number(r.pupukNpkFormulaMT2) || 0) +
          (Number(r.pupukNpkFormulaMT3) || 0);
        totalOrganik +=
          (Number(r.pupukOrganikMT1) || 0) +
          (Number(r.pupukOrganikMT2) || 0) +
          (Number(r.pupukOrganikMT3) || 0);
        totalZa +=
          (Number(r.pupukZaMT1) || 0) +
          (Number(r.pupukZaMT2) || 0) +
          (Number(r.pupukZaMT3) || 0);
      });

      const grandTotalPupuk =
        totalUrea + totalNpk + totalNpkFormula + totalOrganik + totalZa;

      kecamatanList.push({
        namaKecamatan,
        namaKabupaten,
        totalRecords: recs.length,
        totalPetani: kecPetaniNiks.size,
        totalLuasHa,
        totalUrea,
        totalNpk,
        totalNpkFormula,
        totalOrganik,
        totalZa,
        grandTotalPupuk,
        poktanList: Array.from(poktanSet),
        kiosList: Array.from(kiosMap.entries()).map(([kode, nama]) => ({ kode, nama })),
        desaList: Array.from(desaSet),
        hasAnomaly,
      });
    });

    // Sort kecamatan alphabetically
    kecamatanList.sort((a, b) => a.namaKecamatan.localeCompare(b.namaKecamatan));

    result.push({
      namaKabupaten,
      totalRecords: kabTotalRecords,
      totalPetani: kabPetaniNiks.size,
      kecamatanList,
    });
  });

  // Sort kabupaten alphabetically
  result.sort((a, b) => a.namaKabupaten.localeCompare(b.namaKabupaten));

  if (records && typeof records === 'object') {
    hierarchyMemoCache.set(records, {
      wilayahLen: registeredWilayah.length,
      firstWilayah: firstWilKey,
      result,
    });
  }

  return result;
}
