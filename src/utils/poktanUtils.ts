import { PetaniRecord } from '../types/fertilizer';
import { INITIAL_SAMPLE_PETANI } from '../data/sampleData';
import { isDatabaseCleared } from './wilayahUtils';

const LOCAL_STORAGE_RECORDS_KEY = 'si_pupuk_master_records_v1';

// Cache map of NIK -> Nama Poktan
let cachedNikToPoktan: Map<string, string> | null = null;
let cachedRecordsHash = 0;

/**
 * Normalizes NIK / KTP string by removing non-digits and trimming.
 */
export const normalizeNik = (nik?: string): string => {
  return (nik || '').replace(/[^\d]/g, '').trim();
};

/**
 * Builds a fast lookup map of NIK -> Nama Poktan from given records.
 */
export const buildNikToPoktanMap = (records: PetaniRecord[]): Map<string, string> => {
  const map = new Map<string, string>();
  records.forEach((r) => {
    const cleanNik = normalizeNik(r.ktp);
    const poktan = (r.namaPoktan || '').trim();
    if (cleanNik && poktan) {
      if (!map.has(cleanNik)) {
        map.set(cleanNik, poktan);
      } else {
        const existing = map.get(cleanNik)!;
        const parts = existing.split(', ').map((p) => p.trim());
        if (!parts.includes(poktan)) {
          map.set(cleanNik, `${existing}, ${poktan}`);
        }
      }
    }
  });
  return map;
};

/**
 * Fallback to read master records from localStorage or initial sample data
 */
const getFallbackMasterRecords = (): PetaniRecord[] => {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = localStorage.getItem(LOCAL_STORAGE_RECORDS_KEY);
      if (raw !== null) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed;
        }
      }
    }
  } catch (err) {
    // Ignore storage read error
  }
  if (isDatabaseCleared()) {
    return [];
  }
  return INITIAL_SAMPLE_PETANI;
};

/**
 * Resolves the Kelompok Tani (Poktan) name directly from Master e-RDKK
 * by matching the farmer's NIK (KTP) or Name.
 *
 * If matched in Master e-RDKK, returns the official Nama Poktan from e-RDKK.
 * If not matched, returns the fallbackPoktan or '-'.
 */
export const resolvePoktanName = (
  nik?: string,
  namaPetani?: string,
  fallbackPoktan?: string,
  masterRecords?: PetaniRecord[]
): string => {
  const cleanNik = normalizeNik(nik);
  const cleanNama = (namaPetani || '').trim().toLowerCase();

  // 1. If masterRecords array provided explicitly, check there first
  if (masterRecords && masterRecords.length > 0) {
    if (cleanNik) {
      const matches = masterRecords.filter((r) => normalizeNik(r.ktp) === cleanNik);
      if (matches.length > 0) {
        const poktans = Array.from(
          new Set(matches.map((m) => (m.namaPoktan || '').trim()).filter(Boolean))
        );
        if (poktans.length > 0) {
          return poktans.join(', ');
        }
      }
    }

    if (cleanNama) {
      const matchByName = masterRecords.find(
        (r) => (r.namaPetani || '').trim().toLowerCase() === cleanNama && (r.namaPoktan || '').trim()
      );
      if (matchByName && matchByName.namaPoktan) {
        return matchByName.namaPoktan.trim();
      }
    }
  }

  // 2. Use cached or fallback master records from storage / initial sample
  if (!cachedNikToPoktan || (masterRecords && masterRecords.length !== cachedRecordsHash)) {
    const fallbackList = masterRecords && masterRecords.length > 0
      ? masterRecords
      : getFallbackMasterRecords();
    cachedNikToPoktan = buildNikToPoktanMap(fallbackList);
    cachedRecordsHash = fallbackList.length;
  }

  if (cleanNik && cachedNikToPoktan.has(cleanNik)) {
    return cachedNikToPoktan.get(cleanNik)!;
  }

  // 3. Fallback to provided poktan or default
  if (fallbackPoktan && fallbackPoktan.trim() && fallbackPoktan.trim() !== '-') {
    return fallbackPoktan.trim();
  }

  return '-';
};
