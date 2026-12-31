import { PetaniRecord } from '../types/fertilizer';
import { INITIAL_SAMPLE_PETANI } from '../data/sampleData';
import { isDatabaseCleared } from './wilayahUtils';
import { lookupDesaByKode } from './desaUtils';
import { isValidNamaPoktan } from './erdkkHeaderUtils';

export interface PoktanMasterEntry {
  poktan: string;
  kodeDesa: string;
  namaDesa: string;
  namaKios: string; // PPTS
  kecamatan: string;
  kabupaten: string;
  komoditasList: string[];
  alokasiUrea: number;
  alokasiNpk: number;
  alokasiZa: number;
  alokasiSp36: number;
  alokasiOrganik: number;
  alokasiOrganikCair: number;
  alokasiNpkFormula: number;
  totalAlokasi: number;
}


export interface KecamatanReferenceMaster {
  kabupaten: string;
  kecamatan: string;
  kios: Array<{ namaKios: string; kodeKios: string }>;
  poktan: Array<{ namaPoktan: string; kodePoktan: string; namaDesa: string; kodeDesa: string; namaKios: string; kodeKios: string }>;
}

const normalizeReferenceValue = (value?: string): string =>
  String(value || '').normalize('NFKC').trim().toLocaleUpperCase('id-ID').replace(/\\s+/g, ' ');

const kecamatanMasterCache = new WeakMap<PetaniRecord[], KecamatanReferenceMaster[]>();

/**
 * Builds a district-scoped reference master from the e-RDKK pivot rows.
 * It deliberately keeps identical codes in different districts separate.
 */
export const buildKecamatanReferenceMaster = (records: PetaniRecord[]): KecamatanReferenceMaster[] => {
  const cached = kecamatanMasterCache.get(records);
  if (cached) return cached;

  const grouped = new Map<string, KecamatanReferenceMaster>();
  for (const record of records) {
    const kabupaten = String(record.kabupaten || '').trim();
    const kecamatan = String(record.kecamatan || '').trim();
    if (!kecamatan) continue;
    const key = `${normalizeReferenceValue(kabupaten)}::${normalizeReferenceValue(kecamatan)}`;
    let master = grouped.get(key);
    if (!master) {
      master = { kabupaten, kecamatan, kios: [], poktan: [] };
      grouped.set(key, master);
    }

    const namaKios = String(record.namaKios || '').trim();
    const kodeKios = String(record.kodeKios || '').trim();
    if (namaKios || kodeKios) {
      if (!master.kios.some(x =>
        normalizeReferenceValue(x.namaKios) === normalizeReferenceValue(namaKios) &&
        normalizeReferenceValue(x.kodeKios) === normalizeReferenceValue(kodeKios)
      )) master.kios.push({ namaKios, kodeKios });
    }

    const namaPoktan = String(record.namaPoktan || '').trim();
    const kodePoktan = String(record.kodePoktan || '').trim();
    if (isValidNamaPoktan(namaPoktan) || kodePoktan) {
      const entry = {
        namaPoktan: isValidNamaPoktan(namaPoktan) ? namaPoktan : '',
        kodePoktan, namaDesa: getResolvedNamaDesa(record.kodeDesa, kabupaten, kecamatan),
        kodeDesa: String(record.kodeDesa || '').trim(), namaKios, kodeKios,
      };
      if (!master.poktan.some(x =>
        normalizeReferenceValue(x.kodePoktan) === normalizeReferenceValue(entry.kodePoktan) &&
        normalizeReferenceValue(x.namaPoktan) === normalizeReferenceValue(entry.namaPoktan) &&
        normalizeReferenceValue(x.kodeDesa) === normalizeReferenceValue(entry.kodeDesa) &&
        normalizeReferenceValue(x.kodeKios) === normalizeReferenceValue(entry.kodeKios)
      )) master.poktan.push(entry);
    }
  }

  const result = Array.from(grouped.values()).map(master => ({
    ...master,
    kios: master.kios.sort((a,b) => a.namaKios.localeCompare(b.namaKios, 'id')),
    poktan: master.poktan.sort((a,b) => a.namaPoktan.localeCompare(b.namaPoktan, 'id')),
  }));
  kecamatanMasterCache.set(records, result);
  return result;
};

export const lookupPoktanNameByCode = (
  kodePoktan: string | undefined,
  records: PetaniRecord[],
  context: { kabupaten?: string; kecamatan?: string; kodeDesa?: string; kodeKios?: string }
): string => {
  const code = normalizeReferenceValue(kodePoktan);
  if (!code) return '';
  const masters = buildKecamatanReferenceMaster(records).filter(master =>
    (!context.kabupaten || normalizeReferenceValue(master.kabupaten) === normalizeReferenceValue(context.kabupaten)) &&
    (!context.kecamatan || normalizeReferenceValue(master.kecamatan) === normalizeReferenceValue(context.kecamatan))
  );
  const matches = new Set(masters.flatMap(master => master.poktan
    .filter(entry =>
      normalizeReferenceValue(entry.kodePoktan) === code &&
      (!context.kodeDesa || normalizeReferenceValue(entry.kodeDesa) === normalizeReferenceValue(context.kodeDesa)) &&
      (!context.kodeKios || normalizeReferenceValue(entry.kodeKios) === normalizeReferenceValue(context.kodeKios))
    )
    .map(entry => entry.namaPoktan)
    .filter(isValidNamaPoktan)
  ));
  return matches.size === 1 ? Array.from(matches)[0] : '';
};

export const lookupKiosMaster = (
  records: PetaniRecord[],
  context: { kabupaten?: string; kecamatan?: string; kodeKios?: string; namaKios?: string }
): { namaKios: string; kodeKios: string } | undefined => {
  const matches = buildKecamatanReferenceMaster(records)
    .filter(master =>
      (!context.kabupaten || normalizeReferenceValue(master.kabupaten) === normalizeReferenceValue(context.kabupaten)) &&
      (!context.kecamatan || normalizeReferenceValue(master.kecamatan) === normalizeReferenceValue(context.kecamatan))
    )
    .flatMap(master => master.kios)
    .filter(entry =>
      (context.kodeKios && normalizeReferenceValue(entry.kodeKios) === normalizeReferenceValue(context.kodeKios)) ||
      (context.namaKios && normalizeReferenceValue(entry.namaKios) === normalizeReferenceValue(context.namaKios))
    );
  return matches.length === 1 ? matches[0] : undefined;
};

export interface PoktanContext {
  desa?: string;
  kodeDesa?: string;
  namaKios?: string; // PPTS
  kodeKios?: string;
  kecamatan?: string;
  kabupaten?: string;
  komoditas?: string;
  transactedFertilizers?: {
    urea?: number;
    npk?: number;
    za?: number;
    sp36?: number;
    organik?: number;
    organikCair?: number;
    npkFormula?: number;
  };
}

/**
 * Normalizes Poktan name for robust comparison by stripping prefixes (Poktan, Kelompok Tani, etc.)
 * and non-alphanumeric characters.
 */
export const normalizePoktanComparisonName = (name?: string): string => {
  if (!name) return '';
  return name
    .toLowerCase()
    .replace(/\b(kelompok\s*tani|poktan|gapoktan|kelompok|kt)\b/gi, '')
    .replace(/[^\w\d]/g, '')
    .trim();
};

/**
 * Robust fuzzy & normalized Poktan name matching.
 */
export const isPoktanNameMatch = (nameA?: string, nameB?: string): boolean => {
  if (!nameA || !nameB) return false;
  const rawA = nameA.trim().toLowerCase();
  const rawB = nameB.trim().toLowerCase();
  if (rawA === rawB) return true;

  const cleanA = normalizePoktanComparisonName(nameA);
  const cleanB = normalizePoktanComparisonName(nameB);
  if (!cleanA || !cleanB) return false;
  if (cleanA === cleanB) return true;

  // Substring inclusion (e.g., "ngudi rahayu" vs "ngud rahayu" or "poktan ngudi rahayu")
  if (cleanA.includes(cleanB) || cleanB.includes(cleanA)) return true;

  // Prefix matching & high character overlap (handles typo like "ngud rahayu" vs "ngudirahayu")
  if (cleanA.length >= 4 && cleanB.length >= 4) {
    if (cleanA.startsWith(cleanB) || cleanB.startsWith(cleanA)) return true;
    let matches = 0;
    const minLen = Math.min(cleanA.length, cleanB.length);
    for (let i = 0; i < minLen; i++) {
      if (cleanA[i] === cleanB[i]) matches++;
    }
    if (matches / Math.max(cleanA.length, cleanB.length) >= 0.75) return true;
  }
  return false;
};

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
    if (!isValidNamaPoktan(poktan)) continue;

    const cleanNik = normalizeNik(r.ktp);
    const resolvedDesa = getResolvedNamaDesa(r.kodeDesa, r.kabupaten, r.kecamatan);
    const resolvedKios = (r.namaKios || '').trim();
    const resolvedKec = (r.kecamatan || '').trim();
    const resolvedKab = (r.kabupaten || '').trim();

    const u = (Number(r.pupukUreaMT1) || 0) + (Number(r.pupukUreaMT2) || 0) + (Number(r.pupukUreaMT3) || 0);
    const n = (Number(r.pupukNpkMT1) || 0) + (Number(r.pupukNpkMT2) || 0) + (Number(r.pupukNpkMT3) || 0);
    const z = (Number(r.pupukZaMT1) || 0) + (Number(r.pupukZaMT2) || 0) + (Number(r.pupukZaMT3) || 0);
    const sp = (Number(r.pupukSp36MT1) || 0) + (Number(r.pupukSp36MT2) || 0) + (Number(r.pupukSp36MT3) || 0);
    const o = (Number(r.pupukOrganikMT1) || 0) + (Number(r.pupukOrganikMT2) || 0) + (Number(r.pupukOrganikMT3) || 0);
    const oc = (Number(r.pupukOrganikCairMT1) || 0) + (Number(r.pupukOrganikCairMT2) || 0) + (Number(r.pupukOrganikCairMT3) || 0);
    const nf = (Number(r.pupukNpkFormulaMT1) || 0) + (Number(r.pupukNpkFormulaMT2) || 0) + (Number(r.pupukNpkFormulaMT3) || 0);
    const tot = u + n + z + sp + o + oc + nf;

    const komList: string[] = [];
    if (r.komoditasMT1 && r.komoditasMT1 !== '-') komList.push(r.komoditasMT1.trim());
    if (r.komoditasMT2 && r.komoditasMT2 !== '-') komList.push(r.komoditasMT2.trim());
    if (r.komoditasMT3 && r.komoditasMT3 !== '-') komList.push(r.komoditasMT3.trim());

    if (cleanNik) {
      let list = byNikEntries.get(cleanNik);
      if (!list) {
        list = [];
        byNikEntries.set(cleanNik, list);
      }

      // Check if entry for exact poktan + desa + kios already exists in list (sum allocations)
      const existingEntry = list.find(
        (e) =>
          e.poktan.toLowerCase() === poktan.toLowerCase() &&
          e.namaDesa.toLowerCase() === resolvedDesa.toLowerCase() &&
          e.namaKios.toLowerCase() === resolvedKios.toLowerCase()
      );

      if (existingEntry) {
        existingEntry.alokasiUrea += u;
        existingEntry.alokasiNpk += n;
        existingEntry.alokasiZa += z;
        existingEntry.alokasiSp36 += sp;
        existingEntry.alokasiOrganik += o;
        existingEntry.alokasiOrganikCair += oc;
        existingEntry.alokasiNpkFormula += nf;
        existingEntry.totalAlokasi += tot;
        for (const k of komList) {
          if (!existingEntry.komoditasList.includes(k)) existingEntry.komoditasList.push(k);
        }
      } else {
        list.push({
          poktan,
          kodeDesa: (r.kodeDesa || '').trim(),
          namaDesa: resolvedDesa,
          namaKios: resolvedKios,
          kecamatan: resolvedKec,
          kabupaten: resolvedKab,
          komoditasList: komList,
          alokasiUrea: u,
          alokasiNpk: n,
          alokasiZa: z,
          alokasiSp36: sp,
          alokasiOrganik: o,
          alokasiOrganikCair: oc,
          alokasiNpkFormula: nf,
          totalAlokasi: tot,
        });
      }

      const existing = byNik.get(cleanNik);
      if (!existing) {
        byNik.set(cleanNik, poktan);
      } else if (!existing.toLowerCase().includes(poktan.toLowerCase())) {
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
 * If context (PPTS/Kios, Desa, Kecamatan, transacted fertilizer quota) is supplied,
 * resolves the exact Poktan for multi-poktan farmers.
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
        const matchFallback = entries.find((e) => isPoktanNameMatch(e.poktan, trimmedFallback));
        if (matchFallback) {
          // If transaction fertilizer context is supplied, verify fallback Poktan actually has allocation for that fertilizer
          if (context?.transactedFertilizers) {
            const txUrea = Number(context.transactedFertilizers.urea) || 0;
            const txNpk = Number(context.transactedFertilizers.npk) || 0;
            const txZa = Number(context.transactedFertilizers.za) || 0;
            const txSp36 = Number(context.transactedFertilizers.sp36) || 0;
            const txOrganik = Number(context.transactedFertilizers.organik) || 0;
            const txOrganikCair = Number(context.transactedFertilizers.organikCair) || 0;
            const txNpkFormula = Number(context.transactedFertilizers.npkFormula) || 0;

            let fallbackHasQuota = true;
            if (txUrea > 0 && matchFallback.alokasiUrea === 0) fallbackHasQuota = false;
            if (txNpk > 0 && matchFallback.alokasiNpk === 0) fallbackHasQuota = false;
            if (txZa > 0 && matchFallback.alokasiZa === 0) fallbackHasQuota = false;
            if (txSp36 > 0 && matchFallback.alokasiSp36 === 0) fallbackHasQuota = false;
            if (txOrganik > 0 && matchFallback.alokasiOrganik === 0) fallbackHasQuota = false;
            if (txOrganikCair > 0 && matchFallback.alokasiOrganikCair === 0) fallbackHasQuota = false;
            if (txNpkFormula > 0 && matchFallback.alokasiNpkFormula === 0) fallbackHasQuota = false;

            if (fallbackHasQuota) {
              return matchFallback.poktan;
            }

            // Fallback Poktan has 0 allocation for this transacted fertilizer; find another registered Poktan for this NIK with positive allocation
            const candidateWithQuota = entries.find((e) => {
              if (txUrea > 0 && e.alokasiUrea > 0) return true;
              if (txNpk > 0 && e.alokasiNpk > 0) return true;
              if (txZa > 0 && e.alokasiZa > 0) return true;
              if (txSp36 > 0 && e.alokasiSp36 > 0) return true;
              if (txOrganik > 0 && e.alokasiOrganik > 0) return true;
              if (txOrganikCair > 0 && e.alokasiOrganikCair > 0) return true;
              if (txNpkFormula > 0 && e.alokasiNpkFormula > 0) return true;
              return false;
            });

            if (candidateWithQuota) {
              return candidateWithQuota.poktan;
            }
          }
          return matchFallback.poktan;
        }
        return trimmedFallback;
      }

      // 2. If farmer is registered in exactly 1 poktan
      if (entries.length === 1) {
        return entries[0].poktan;
      }

      // 3. Multi-poktan farmer: Check transaction fertilizer quota/type intelligence
      if (context?.transactedFertilizers) {
        const txUrea = Number(context.transactedFertilizers.urea) || 0;
        const txNpk = Number(context.transactedFertilizers.npk) || 0;
        const txZa = Number(context.transactedFertilizers.za) || 0;
        const txSp36 = Number(context.transactedFertilizers.sp36) || 0;
        const txOrganik = Number(context.transactedFertilizers.organik) || 0;
        const txOrganikCair = Number(context.transactedFertilizers.organikCair) || 0;
        const txNpkFormula = Number(context.transactedFertilizers.npkFormula) || 0;

        // If transaction has Urea (>0), find poktans with Urea allocation
        if (txUrea > 0) {
          const poktanWithUrea = entries.filter((e) => e.alokasiUrea > 0);
          if (poktanWithUrea.length === 1) {
            return poktanWithUrea[0].poktan;
          }
          if (poktanWithUrea.length > 1) {
            // Pick the one with closest or highest quota
            poktanWithUrea.sort((a, b) => b.alokasiUrea - a.alokasiUrea);
            return poktanWithUrea[0].poktan;
          }
        }

        // If transaction has NPK (>0), find poktans with NPK allocation
        if (txNpk > 0) {
          const poktanWithNpk = entries.filter((e) => e.alokasiNpk > 0);
          if (poktanWithNpk.length === 1) {
            return poktanWithNpk[0].poktan;
          }
          if (poktanWithNpk.length > 1) {
            poktanWithNpk.sort((a, b) => b.alokasiNpk - a.alokasiNpk);
            return poktanWithNpk[0].poktan;
          }
        }

        // If other fertilizers
        if (txZa > 0 || txSp36 > 0 || txOrganik > 0 || txOrganikCair > 0 || txNpkFormula > 0) {
          const poktanWithFert = entries.filter((e) => {
            if (txZa > 0 && e.alokasiZa > 0) return true;
            if (txSp36 > 0 && e.alokasiSp36 > 0) return true;
            if (txOrganik > 0 && e.alokasiOrganik > 0) return true;
            if (txOrganikCair > 0 && e.alokasiOrganikCair > 0) return true;
            if (txNpkFormula > 0 && e.alokasiNpkFormula > 0) return true;
            return false;
          });
          if (poktanWithFert.length === 1) {
            return poktanWithFert[0].poktan;
          }
        }
      }

      // 4. Contextual match on (PPTS/Kios, Desa, Kecamatan, Komoditas)
      if (context) {
        const ctxKios = (context.namaKios || '').trim().toLowerCase();
        const ctxDesa = (context.desa || '').trim().toLowerCase();
        const ctxKodeDesa = (context.kodeDesa || '').trim().toLowerCase();
        const ctxKec = (context.kecamatan || '').trim().toLowerCase();
        const ctxKomoditas = (context.komoditas || '').trim().toLowerCase();

        // Match on Komoditas
        if (ctxKomoditas) {
          const matchKom = entries.find((e) =>
            e.komoditasList.some((k) => k.toLowerCase().includes(ctxKomoditas) || ctxKomoditas.includes(k.toLowerCase()))
          );
          if (matchKom) return matchKom.poktan;
        }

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

        // Match on Desa / KodeDesa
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
          const matchKec = entries.find((e) => e.kecamatan.toLowerCase() === ctxKec);
          if (matchKec) return matchKec.poktan;
        }
      }

      // If multiple poktans and no specific match, return poktan with largest allocation
      const sortedByAlokasi = [...entries].sort((a, b) => b.totalAlokasi - a.totalAlokasi);
      return sortedByAlokasi[0].poktan;
    }

    const byNikMatch = index.byNik.get(cleanNik);
    if (byNikMatch) return byNikMatch;
  }

  const cleanNama = (namaPetani || '').trim().toLowerCase();
  if (cleanNama) {
    const byNameMatch = index.byName.get(cleanNama);
    if (byNameMatch) return byNameMatch;
  }

  if (hasExplicitFallback) {
    return trimmedFallback;
  }

  return 'Tanpa Poktan';
};
