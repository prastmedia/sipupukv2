import { PetaniRecord } from '../types/fertilizer';
import { INITIAL_SAMPLE_PETANI } from '../data/sampleData';
import { isDatabaseCleared } from './wilayahUtils';

interface PoktanIndex {
  byNik: Map<string, string>;
  byName: Map<string, string>;
}

// WeakMap cache per PetaniRecord[] array reference -> O(1) lookup even across 100,000+ rows
const arrayIndexCache = new WeakMap<PetaniRecord[], PoktanIndex>();

// Global active index updated whenever master records change
let globalPoktanIndex: PoktanIndex | null = null;
let globalSourceLength = -1;

/**
 * Normalizes NIK / KTP string by removing non-digits and trimming.
 */
export const normalizeNik = (nik?: string): string => {
  if (!nik) return '';
  return String(nik).replace(/[^\d]/g, '').trim();
};

/**
 * Builds fast O(1) lookup maps of NIK -> Nama Poktan and Nama Petani -> Nama Poktan.
 */
export const buildPoktanIndex = (records: PetaniRecord[]): PoktanIndex => {
  const byNik = new Map<string, string>();
  const byName = new Map<string, string>();

  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    const poktan = (r.namaPoktan || '').trim();
    if (!poktan) continue;

    const cleanNik = normalizeNik(r.ktp);
    if (cleanNik) {
      const existing = byNik.get(cleanNik);
      if (!existing) {
        byNik.set(cleanNik, poktan);
      } else if (existing !== poktan && !existing.includes(poktan)) {
        byNik.set(cleanNik, `${existing}, ${poktan}`);
      }
    }

    const cleanNama = (r.namaPetani || '').trim().toLowerCase();
    if (cleanNama && !byName.has(cleanNama)) {
      byName.set(cleanNama, poktan);
    }
  }

  return { byNik, byName };
};

export const buildNikToPoktanMap = (records: PetaniRecord[]): Map<string, string> => {
  return buildPoktanIndex(records).byNik;
};

/**
 * Updates the global in-memory Poktan index whenever master records are updated.
 */
export const updateGlobalPoktanIndex = (records: PetaniRecord[]): void => {
  if (!Array.isArray(records)) return;
  const idx = buildPoktanIndex(records);
  arrayIndexCache.set(records, idx);
  globalPoktanIndex = idx;
  globalSourceLength = records.length;
};

const getOrCreateIndex = (masterRecords?: PetaniRecord[]): PoktanIndex => {
  if (masterRecords && masterRecords.length > 0) {
    let cached = arrayIndexCache.get(masterRecords);
    if (!cached) {
      cached = buildPoktanIndex(masterRecords);
      arrayIndexCache.set(masterRecords, cached);
      globalPoktanIndex = cached;
      globalSourceLength = masterRecords.length;
    }
    return cached;
  }

  if (globalPoktanIndex) {
    return globalPoktanIndex;
  }

  const fallbackList = isDatabaseCleared() ? [] : INITIAL_SAMPLE_PETANI;
  if (globalSourceLength !== fallbackList.length || !globalPoktanIndex) {
    globalPoktanIndex = buildPoktanIndex(fallbackList);
    globalSourceLength = fallbackList.length;
  }
  return globalPoktanIndex;
};

/**
 * Resolves the Kelompok Tani (Poktan) name in O(1) constant time using pre-indexed Hash Maps.
 * Safe to call 100,000+ times during bulk Excel imports and table filtering.
 */
export const resolvePoktanName = (
  nik?: string,
  namaPetani?: string,
  fallbackPoktan?: string,
  masterRecords?: PetaniRecord[]
): string => {
  // Fast path: if a valid non-empty Poktan is already present on the record and no explicit masterRecords override is needed
  const trimmedFallback = fallbackPoktan ? fallbackPoktan.trim() : '';
  const index = getOrCreateIndex(masterRecords);

  const cleanNik = normalizeNik(nik);
  if (cleanNik) {
    const byNikMatch = index.byNik.get(cleanNik);
    if (byNikMatch) return byNikMatch;
  }

  if (trimmedFallback && trimmedFallback !== '-' && trimmedFallback !== 'Poktan Umum') {
    return trimmedFallback;
  }

  const cleanNama = (namaPetani || '').trim().toLowerCase();
  if (cleanNama) {
    const byNameMatch = index.byName.get(cleanNama);
    if (byNameMatch) return byNameMatch;
  }

  if (trimmedFallback && trimmedFallback !== '-') {
    return trimmedFallback;
  }

  return '-';
};
