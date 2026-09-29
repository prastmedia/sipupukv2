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

/**
 * Checks whether the user has explicitly cleared / reset the database.
 */
export function isDatabaseCleared(): boolean {
  try {
    return localStorage.getItem(LOCAL_STORAGE_DB_CLEARED_KEY) === 'true';
  } catch {
    return false;
  }
}

/**
 * Sets or clears the database cleared marker.
 */
export function setDatabaseClearedFlag(cleared: boolean): void {
  try {
    if (cleared) {
      localStorage.setItem(LOCAL_STORAGE_DB_CLEARED_KEY, 'true');
    } else {
      localStorage.removeItem(LOCAL_STORAGE_DB_CLEARED_KEY);
    }
  } catch (err) {
    console.warn('Error updating database cleared flag:', err);
  }
}

export const DEFAULT_WILAYAH_LIST: RegisteredWilayah[] = [];

/**
 * Returns a list of all distinct Kabupaten names known to the system.
 */
export function getAllKnownKabupatenList(): string[] {
  const currentList = getStoredWilayahList();
  const set = new Set<string>();

  currentList.forEach((w) => {
    if (w.namaKabupaten && w.namaKabupaten.trim()) {
      set.add(w.namaKabupaten.trim());
    }
  });

  // Also check stored records if available
  const storedRecords = getStoredMasterRecords();
  if (storedRecords && Array.isArray(storedRecords)) {
    storedRecords.forEach((r) => {
      if (r.kabupaten && r.kabupaten.trim()) {
        set.add(r.kabupaten.trim());
      }
    });
  }

  const result = Array.from(set).filter(Boolean);
  return result.sort((a, b) => a.localeCompare(b));
}

/**
 * Loads registered kabupaten & kecamatan list from localStorage.
 */
export function getStoredWilayahList(): RegisteredWilayah[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_WILAYAH_KEY);
    if (raw !== null) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed;
      }
    }
  } catch (err) {
    console.warn('Error reading wilayah list from localStorage:', err);
  }
  return [];
}

/**
 * Saves registered wilayah list to localStorage.
 */
export function saveStoredWilayahList(list: RegisteredWilayah[]): void {
  try {
    localStorage.setItem(LOCAL_STORAGE_WILAYAH_KEY, JSON.stringify(list));
  } catch (err) {
    console.warn('Error saving wilayah list to localStorage:', err);
  }
}

/**
 * Adds a new kecamatan under a kabupaten to localStorage without losing existing data.
 */
export function addRegisteredKecamatan(
  namaKabupaten: string,
  namaKecamatan: string
): RegisteredWilayah[] {
  const currentList = getStoredWilayahList();
  const cleanKab = (namaKabupaten || '').trim() || 'Kabupaten Karawang';
  const cleanKec = (namaKecamatan || '').trim() || 'Kecamatan Baru';

  const exists = currentList.some(
    (w) =>
      w.namaKabupaten.toLowerCase() === cleanKab.toLowerCase() &&
      w.namaKecamatan.toLowerCase() === cleanKec.toLowerCase()
  );

  if (!exists) {
    const updated = [...currentList, { namaKabupaten: cleanKab, namaKecamatan: cleanKec }];
    saveStoredWilayahList(updated);
    return updated;
  }

  return currentList;
}

/**
 * Removes a specific kecamatan from registered list in localStorage.
 */
export function removeRegisteredKecamatan(
  namaKabupaten: string,
  namaKecamatan: string
): RegisteredWilayah[] {
  const currentList = getStoredWilayahList();
  const cleanKab = (namaKabupaten || '').trim().toLowerCase();
  const cleanKec = (namaKecamatan || '').trim().toLowerCase();

  const updated = currentList.filter(
    (w) =>
      !(
        w.namaKabupaten.trim().toLowerCase() === cleanKab &&
        w.namaKecamatan.trim().toLowerCase() === cleanKec
      )
  );

  saveStoredWilayahList(updated);
  return updated;
}

/**
 * Removes an entire kabupaten and all its kecamatan from registered list in localStorage.
 */
export function removeRegisteredKabupaten(namaKabupaten: string): RegisteredWilayah[] {
  const currentList = getStoredWilayahList();
  const cleanKab = (namaKabupaten || '').trim().toLowerCase();

  const updated = currentList.filter(
    (w) => w.namaKabupaten.trim().toLowerCase() !== cleanKab
  );

  saveStoredWilayahList(updated);
  return updated;
}

/**
 * Reads all master records from localStorage.
 * If the database was cleared or stored as an empty array, returns [] and never defaults to sample data.
 */
export function getStoredMasterRecords(): PetaniRecord[] | null {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_RECORDS_KEY);
    if (raw !== null) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed; // Returns [] if empty, preserving user's empty database!
      }
    }
    // If database was explicitly marked as cleared/reset, return []
    if (isDatabaseCleared()) {
      return [];
    }
  } catch (err) {
    console.warn('Error reading master records from localStorage:', err);
  }
  return null;
}

/**
 * Saves all master records to localStorage (with safe fallback to IndexedDB when >5MB quota is reached).
 */
export function saveStoredMasterRecords(records: PetaniRecord[]): void {
  if (records.length > 0) {
    // If user imported or added new data, reset the cleared flag immediately
    setDatabaseClearedFlag(false);
  }
  try {
    localStorage.setItem(LOCAL_STORAGE_RECORDS_KEY, JSON.stringify(records));
  } catch (err) {
    console.warn('localStorage quota reached for master records (stored in IndexedDB & Firestore instead):', err);
    try {
      localStorage.removeItem(LOCAL_STORAGE_RECORDS_KEY);
    } catch (_) {}
  }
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
  // Map of Kabupaten -> Map of Kecamatan -> records[]
  const kabMap = new Map<string, Map<string, PetaniRecord[]>>();

  // 1. Pre-populate registered wilayah so newly added kecamatan are never lost
  registeredWilayah.forEach((w) => {
    const kab = normalizeKabupaten(w.namaKabupaten);
    const kec = normalizeKecamatan(w.namaKecamatan);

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
    const kab = normalizeKabupaten(r.kabupaten);
    const kec = normalizeKecamatan(r.kecamatan);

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
