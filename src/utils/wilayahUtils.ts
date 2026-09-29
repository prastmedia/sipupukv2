import { PetaniRecord, FarmerAggregated } from '../types/fertilizer';
import { resolveKiosName } from './kiosUtils';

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
export const LOCAL_STORAGE_WILAYAH_KEY = 'si_pupuk_registered_wilayah_v1';
export const LOCAL_STORAGE_DB_CLEARED_KEY = 'si_pupuk_database_cleared_v1';

// Pure in-memory state mirrors (Primary database is Firebase Firestore; localStorage is disabled)
let memoryRecords: PetaniRecord[] = [];
let memoryWilayahList: RegisteredWilayah[] = [];
let memoryDbCleared = false;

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
}

export const DEFAULT_WILAYAH_LIST: RegisteredWilayah[] = [];

/**
 * Strips optional 'Kabupaten' / 'Kab.' prefix and normalizes case/whitespace for reliable comparison
 */
export function cleanKabupatenKey(val?: string): string {
  return (val || '')
    .trim()
    .toLowerCase()
    .replace(/^(kabupaten|kab\.?)\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isSameKabupaten(a?: string, b?: string): boolean {
  const ka = cleanKabupatenKey(a);
  const kb = cleanKabupatenKey(b);
  if (!ka || !kb) return false;
  return ka === kb;
}

export function cleanKecamatanKey(val?: string): string {
  return (val || '')
    .trim()
    .toLowerCase()
    .replace(/^(kecamatan|kec\.?)\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isSameKecamatan(a?: string, b?: string): boolean {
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
    if (!raw || !raw.trim()) return;
    const trimmed = raw.trim();
    const key = cleanKabupatenKey(trimmed);
    if (!key) return;
    const existing = byCleanKey.get(key);
    if (!existing) {
      byCleanKey.set(key, trimmed);
    } else if (
      !/^kabupaten\s+/i.test(existing) &&
      /^kabupaten\s+/i.test(trimmed)
    ) {
      // Prefer explicit name only if existing wasn't set from wilayah
    }
  };

  currentList.forEach((w) => addKab(w.namaKabupaten));

  const storedRecords = customRecords || memoryRecords;
  if (storedRecords && Array.isArray(storedRecords)) {
    storedRecords.forEach((r) => addKab(r.kabupaten));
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
  return updated;
}

/**
 * Reads all master records from in-memory Firebase mirror.
 */
export function getStoredMasterRecords(): PetaniRecord[] | null {
  return [...memoryRecords];
}

/**
 * Updates in-memory master records mirror.
 */
export function saveStoredMasterRecords(records: PetaniRecord[]): void {
  if (records.length > 0) {
    setDatabaseClearedFlag(false);
  }
  memoryRecords = Array.isArray(records) ? [...records] : [];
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

  return result;
}
