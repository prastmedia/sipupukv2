/**
 * Utility for Master Nama Desa per Kabupaten in SI-PUPUK.
 * Manages official village codes (kodeDesa) and names (namaDesa) for e-RDKK lookup.
 */

export interface RegisteredDesa {
  id?: string;
  namaKabupaten: string;
  namaKecamatan: string;
  kodeDesa: string;
  namaDesa: string;
}

export const LOCAL_STORAGE_DESA_KEY = 'si_pupuk_registered_desa_v1';

/**
 * Loads stored master desa list from localStorage.
 */
export function getStoredDesaList(): RegisteredDesa[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_DESA_KEY);
    if (raw !== null) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed;
      }
    }
  } catch (err) {
    console.warn('Error reading registered desa list from localStorage:', err);
  }
  return [];
}

/**
 * Saves master desa list to localStorage.
 */
export function saveStoredDesaList(list: RegisteredDesa[]): void {
  try {
    localStorage.setItem(LOCAL_STORAGE_DESA_KEY, JSON.stringify(list));
  } catch (err) {
    console.warn('Error saving registered desa list to localStorage:', err);
  }
}

/**
 * Adds a new desa to master desa list in localStorage.
 */
export function addRegisteredDesa(entry: RegisteredDesa): RegisteredDesa[] {
  const currentList = getStoredDesaList();
  const cleanKode = (entry.kodeDesa || '').trim();
  const cleanNama = (entry.namaDesa || '').trim();
  const cleanKab = (entry.namaKabupaten || '').trim();
  const cleanKec = (entry.namaKecamatan || '').trim();

  if (!cleanKode || !cleanNama) return currentList;

  // Deduplicate by kodeDesa or (kabupaten + kecamatan + namaDesa)
  const existingIndex = currentList.findIndex(
    (d) =>
      d.kodeDesa.trim().toLowerCase() === cleanKode.toLowerCase() &&
      d.namaKabupaten.trim().toLowerCase() === cleanKab.toLowerCase()
  );

  const updatedEntry: RegisteredDesa = {
    id: entry.id || `desa_${cleanKab}_${cleanKec}_${cleanKode}`.replace(/[^a-zA-Z0-9_]/g, '_'),
    namaKabupaten: cleanKab,
    namaKecamatan: cleanKec,
    kodeDesa: cleanKode,
    namaDesa: cleanNama,
  };

  let updatedList: RegisteredDesa[];
  if (existingIndex >= 0) {
    updatedList = [...currentList];
    updatedList[existingIndex] = updatedEntry;
  } else {
    updatedList = [...currentList, updatedEntry];
  }

  saveStoredDesaList(updatedList);
  return updatedList;
}

/**
 * Removes a desa by kodeDesa & namaKabupaten from localStorage.
 */
export function removeRegisteredDesa(
  kodeDesa: string,
  namaKabupaten?: string
): RegisteredDesa[] {
  const currentList = getStoredDesaList();
  const cleanKode = (kodeDesa || '').trim().toLowerCase();
  const cleanKab = (namaKabupaten || '').trim().toLowerCase();

  const updated = currentList.filter((d) => {
    const matchKode = d.kodeDesa.trim().toLowerCase() === cleanKode;
    const matchKab = !cleanKab || d.namaKabupaten.trim().toLowerCase() === cleanKab;
    return !(matchKode && matchKab);
  });

  saveStoredDesaList(updated);
  return updated;
}

/**
 * Looks up a registered Desa entry based on kodeDesa (and optional kabupaten/kecamatan).
 */
export function lookupDesaByKode(
  kodeDesa: string,
  namaKabupaten?: string,
  namaKecamatan?: string,
  customList?: RegisteredDesa[]
): RegisteredDesa | null {
  if (!kodeDesa) return null;
  const list = customList || getStoredDesaList();
  const cleanKode = String(kodeDesa).trim().toLowerCase();
  const cleanKab = namaKabupaten ? namaKabupaten.trim().toLowerCase() : '';
  const cleanKec = namaKecamatan ? namaKecamatan.trim().toLowerCase() : '';

  // 1. Exact match on kodeDesa + kabupaten + kecamatan
  if (cleanKab && cleanKec) {
    const matchFull = list.find(
      (d) =>
        d.kodeDesa.trim().toLowerCase() === cleanKode &&
        d.namaKabupaten.trim().toLowerCase() === cleanKab &&
        d.namaKecamatan.trim().toLowerCase() === cleanKec
    );
    if (matchFull) return matchFull;
  }

  // 2. Match on kodeDesa + kabupaten
  if (cleanKab) {
    const matchKab = list.find(
      (d) =>
        d.kodeDesa.trim().toLowerCase() === cleanKode &&
        d.namaKabupaten.trim().toLowerCase() === cleanKab
    );
    if (matchKab) return matchKab;
  }

  // 3. Match on kodeDesa alone
  const matchKode = list.find((d) => d.kodeDesa.trim().toLowerCase() === cleanKode);
  if (matchKode) return matchKode;

  // 4. Match on namaDesa if user passed village name in kodeDesa column
  const matchNama = list.find(
    (d) =>
      d.namaDesa.trim().toLowerCase() === cleanKode &&
      (!cleanKab || d.namaKabupaten.trim().toLowerCase() === cleanKab)
  );
  if (matchNama) return matchNama;

  return null;
}

/**
 * Returns list of RegisteredDesa for a specific Kabupaten & Kecamatan.
 */
export function getDesaListByKecamatan(
  namaKabupaten: string,
  namaKecamatan: string,
  customList?: RegisteredDesa[]
): RegisteredDesa[] {
  const list = customList || getStoredDesaList();
  const cleanKab = (namaKabupaten || '').trim().toLowerCase();
  const cleanKec = (namaKecamatan || '').trim().toLowerCase();

  return list.filter(
    (d) =>
      (!cleanKab || d.namaKabupaten.trim().toLowerCase() === cleanKab) &&
      (!cleanKec || d.namaKecamatan.trim().toLowerCase() === cleanKec)
  );
}
