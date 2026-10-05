import { PetaniRecord } from '../types/fertilizer';
import { INITIAL_SAMPLE_PETANI } from '../data/sampleData';
import { isDatabaseCleared } from './wilayahUtils';
import { lookupDesaByKode } from './desaUtils';

export interface PoktanMasterEntry {
  poktan: string;
  kodeDesa: string;
  namaDesa: string;
  namaKios: string; // PPTS
  kecamatan: string;
  kabupaten: string;
}

export interface PoktanContext {
  desa?: string;
  kodeDesa?: string;
  namaKios?: string; // PPTS
  kodeKios?: string;
  kecamatan?: string;
  kabupaten?: string;
}

interface PoktanIndex {
  byNik: Map<string, string>;
  byName: Map<string, string>;
  byNikEntries: Map<string, PoktanMasterEntry[]>;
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
 * Resolves the official Nama Desa based on Kode Desa (from master desa registry or fallback string).
 */
export const getResolvedNamaDesa = (
  kodeDesa?: string,
  kabupaten?: string,
  kecamatan?: string
): string => {
  if (!kodeDesa) return '-';
  const cleanKode = String(kodeDesa).trim();
  if (!cleanKode || cleanKode === '-') return '-';

  // 1. Try lookup via official master registered desa list
  const match = lookupDesaByKode(cleanKode, kabupaten, kecamatan);
  if (match && match.namaDesa) {
    return match.namaDesa.trim();
  }

  // 2. If cleanKode already has alphabetical characters (e.g. "Sukamulya" or "3215011001 - Sukamulya")
  if (/[a-zA-Z]/.test(cleanKode)) {
    const parts = cleanKode.split(/[-–—]/);
    if (parts.length > 1) {
      const candidate = parts[parts.length - 1].trim();
      if (candidate && /[a-zA-Z]/.test(candidate)) return candidate;
    }
    return cleanKode;
  }

  // 3. Fallback to raw code
  return cleanKode;
};

/**
 * Generates a unique composite key for a Kelompok Tani to differentiate poktans with identical names.
 * Key components: (Nama Poktan + Nama Desa + Nama PPTS + Kecamatan)
 */
export const getPoktanCompositeKey = (
  namaPoktan?: string,
  namaDesaOrKode?: string,
  namaPpts?: string,
  kecamatan?: string
): string => {
  const p = (namaPoktan || '').trim().toLowerCase();
  const d = (namaDesaOrKode || '').trim().toLowerCase();
  const k = (namaPpts || '').trim().toLowerCase();
  const c = (kecamatan || '').trim().toLowerCase();
  return `${p}::${d}::${k}::${c}`;
};

/**
 * Builds fast O(1) lookup maps of NIK -> Nama Poktan and Nama Petani -> Nama Poktan,
 * plus detailed Poktan entries per NIK for multi-poktan contextual matching.
 */
export const buildPoktanIndex = (records: PetaniRecord[]): PoktanIndex => {
  const byNik = new Map<string, string>();
  const byName = new Map<string, string>();
  const byNikEntries = new Map<string, PoktanMasterEntry[]>();

  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    const poktan = (r.namaPoktan || '').trim();
    if (!poktan) continue;

    const cleanNik = normalizeNik(r.ktp);
    const resolvedDesa = getResolvedNamaDesa(r.kodeDesa, r.kabupaten, r.kecamatan);
    const resolvedKios = (r.namaKios || '').trim();
    const resolvedKec = (r.kecamatan || '').trim();
    const resolvedKab = (r.kabupaten || '').trim();

    if (cleanNik) {
      let list = byNikEntries.get(cleanNik);
      if (!list) {
        list = [];
        byNikEntries.set(cleanNik, list);
      }
      list.push({
        poktan,
        kodeDesa: (r.kodeDesa || '').trim(),
        namaDesa: resolvedDesa,
        namaKios: resolvedKios,
        kecamatan: resolvedKec,
        kabupaten: resolvedKab,
      });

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

  return { byNik, byName, byNikEntries };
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
 * Resolves the Kelompok Tani (Poktan) name in O(1) constant time.
 * If context (PPTS/Kios, Desa, Kecamatan) is supplied, resolves the exact Poktan for multi-poktan farmers.
 */
export const resolvePoktanName = (
  nik?: string,
  namaPetani?: string,
  fallbackPoktan?: string,
  masterRecords?: PetaniRecord[],
  context?: PoktanContext
): string => {
  const trimmedFallback = fallbackPoktan ? fallbackPoktan.trim() : '';
  const hasExplicitFallback =
    trimmedFallback &&
    trimmedFallback !== '-' &&
    trimmedFallback !== 'Poktan Umum' &&
    trimmedFallback !== 'Tanpa Poktan';

  const index = getOrCreateIndex(masterRecords);
  const cleanNik = normalizeNik(nik);

  if (cleanNik) {
    const entries = index.byNikEntries?.get(cleanNik);
    if (entries && entries.length > 0) {
      // 1. If explicit fallbackPoktan is provided (from transaction), match against registered Poktans first
      if (hasExplicitFallback) {
        const matchFallback = entries.find(
          (e) =>
            e.poktan.toLowerCase() === trimmedFallback.toLowerCase() ||
            e.poktan.toLowerCase().includes(trimmedFallback.toLowerCase()) ||
            trimmedFallback.toLowerCase().includes(e.poktan.toLowerCase())
        );
        if (matchFallback) return matchFallback.poktan;
        return trimmedFallback;
      }

      // 2. If context is provided (PPTS/Kios, Desa, Kecamatan), match the most specific Poktan
      if (context) {
        const ctxKios = (context.namaKios || '').trim().toLowerCase();
        const ctxDesa = (context.desa || '').trim().toLowerCase();
        const ctxKodeDesa = (context.kodeDesa || '').trim().toLowerCase();
        const ctxKec = (context.kecamatan || '').trim().toLowerCase();

        // Exact match on Kios (PPTS) + Desa
        if (ctxKios && (ctxDesa || ctxKodeDesa)) {
          const matchBoth = entries.find((e) => {
            const matchKios =
              e.namaKios.toLowerCase().includes(ctxKios) || ctxKios.includes(e.namaKios.toLowerCase());
            const matchDesa =
              (ctxDesa &&
                (e.namaDesa.toLowerCase().includes(ctxDesa) ||
                  ctxDesa.includes(e.namaDesa.toLowerCase()))) ||
              (ctxKodeDesa && e.kodeDesa.toLowerCase() === ctxKodeDesa);
            return matchKios && matchDesa;
          });
          if (matchBoth) return matchBoth.poktan;
        }

        // Match on Desa / KodeDesa (more specific than Kios because 1 Kios serves multiple Desas)
        if (ctxDesa || ctxKodeDesa) {
          const matchDesa = entries.find(
            (e) =>
              (ctxDesa &&
                (e.namaDesa.toLowerCase().includes(ctxDesa) ||
                  ctxDesa.includes(e.namaDesa.toLowerCase()))) ||
              (ctxKodeDesa && e.kodeDesa.toLowerCase() === ctxKodeDesa)
          );
          if (matchDesa) return matchDesa.poktan;
        }

        // Match on Kios (PPTS)
        if (ctxKios) {
          const matchKios = entries.find(
            (e) =>
              e.namaKios.toLowerCase().includes(ctxKios) ||
              ctxKios.includes(e.namaKios.toLowerCase())
          );
          if (matchKios) return matchKios.poktan;
        }

        // Match on Kecamatan
        if (ctxKec) {
          const matchKec = entries.find(
            (e) => e.kecamatan.toLowerCase() === ctxKec
          );
          if (matchKec) return matchKec.poktan;
        }
      }

      // 3. If exactly 1 poktan registered for this NIK
      if (entries.length === 1) {
        return entries[0].poktan;
      }

      // If multiple poktans and no context matched, return first registered poktan
      return entries[0].poktan;
    }

    const byNikMatch = index.byNik.get(cleanNik);
    if (byNikMatch) return byNikMatch;
  }

  if (hasExplicitFallback) {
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
