/**
 * Storage and calculations for Alokasi SK Dinas Per Kecamatan
 */

import type { AlokasiSKDinasBulanan } from './skDinasMonthly';

export interface AlokasiSKDinas {
  id?: string;
  kabupaten: string;
  kecamatan: string;
  nomorSK?: string;
  tanggalSK?: string;
  tahun?: number;
  urea: number; // in Kg
  npk: number; // in Kg
  npkFormula: number; // in Kg
  organik: number; // in Kg
  za: number; // in Kg
  sp36?: number; // in Kg
  organikCair?: number; // in L / Kg
  keterangan?: string;
  statusSK?: string;
  updatedAt?: number;
  /** Optional distributor/monthly SK rows, stored in the same tenant snapshot. */
  monthlyRows?: AlokasiSKDinasBulanan[];
}

const SK_DINAS_STORAGE_KEY = 'si_pupuk_alokasi_sk_dinas_list';

export function getStoredAlokasiSKDinasList(): AlokasiSKDinas[] {
  try {
    if (typeof window === 'undefined') return [];
    const raw = localStorage.getItem(SK_DINAS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveStoredAlokasiSKDinasList(list: AlokasiSKDinas[]): void {
  try {
    if (typeof window === 'undefined') return;
    localStorage.setItem(SK_DINAS_STORAGE_KEY, JSON.stringify(list));
    window.dispatchEvent(new CustomEvent('sipupuk:sk-dinas-updated', { detail: list }));
  } catch {}
}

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

export function findAlokasiSKDinasForKecamatan(
  list: AlokasiSKDinas[],
  kabupaten: string,
  kecamatan: string
): AlokasiSKDinas | null {
  const kabKey = cleanWilayahKey(kabupaten);
  const kecKey = cleanWilayahKey(kecamatan);
  if (!kecKey) return null;

  const found = list.find((item) => {
    const itemKecKey = cleanWilayahKey(item.kecamatan);
    if (!kabKey) {
      return itemKecKey === kecKey;
    }
    const itemKabKey = cleanWilayahKey(item.kabupaten);
    return itemKecKey === kecKey && (itemKabKey === kabKey || !itemKabKey);
  });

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

  const existingIdx = list.findIndex((item) => {
    const itemKecKey = cleanWilayahKey(item.kecamatan);
    const itemKabKey = cleanWilayahKey(item.kabupaten);
    return itemKecKey === kecKey && (itemKabKey === kabKey || !kabKey || !itemKabKey);
  });

  let nextList: AlokasiSKDinas[];
  if (existingIdx >= 0) {
    nextList = list.map((item, idx) => (idx === existingIdx ? { ...item, ...cleanEntry } : item));
  } else {
    nextList = [cleanEntry, ...list];
  }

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

  const nextList = list.filter((item) => {
    const itemKecKey = cleanWilayahKey(item.kecamatan);
    const itemKabKey = cleanWilayahKey(item.kabupaten);
    return !(itemKecKey === kecKey && (itemKabKey === kabKey || !kabKey || !itemKabKey));
  });

  saveStoredAlokasiSKDinasList(nextList);
  return nextList;
}
