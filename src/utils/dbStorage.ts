import { PetaniRecord, UserAccount } from '../types/fertilizer';
import { TransaksiKartuTani, TransaksiIpubers } from '../types/transaksi';
import { RegisteredWilayah } from './wilayahUtils';
import { RegisteredDesa } from './desaUtils';
import type { KiosCoverageState } from './kiosCoverage';
import { AlokasiSKDinas, getStoredAlokasiSKDinasList, saveStoredAlokasiSKDinasList } from './skDinasStorage';
import type { AlokasiSKDinasBulanan } from './skDinasMonthly';
import {
  CompactTablePayload,
  fnv1aHash,
  packPetaniCompact,
  unpackPetaniCompact,
  packKartuTaniCompact,
  unpackKartuTaniCompact,
  packIpubersCompact,
  unpackIpubersCompact,
  packDesaCompact,
  unpackDesaCompact,
} from './compactCodec';

// High-capacity Single Unified IndexedDB configuration
const IDB_NAME = 'si_pupuk_highcap_idb_v2';
const IDB_VERSION = 1;
const STORE_DATASETS = 'datasets';
const SINGLE_DB_IDB_KEY = 'MAIN_SINGLE_DATABASE_V4';
const ALT_SINGLE_DB_KEY = 'single_unified_db_v4';

// Lightweight Compact LocalStorage Mirror keys (for 0ms synchronous boot)
export const LS_SINGLE_META_V4 = 'si_pupuk_single_meta_v4';
export const LS_COMPACT_PETANI = 'si_pupuk_compact_v3_petani';
export const LS_COMPACT_KT = 'si_pupuk_compact_v3_kt';
export const LS_COMPACT_IP = 'si_pupuk_compact_v3_ip';
export const LS_COMPACT_DESA = 'si_pupuk_compact_v3_desa';
export const LS_CORE_WILAYAH = 'si_pupuk_core_v3_wilayah';
export const LS_CORE_USERS = 'si_pupuk_core_v3_users';
export const LS_CORE_DEL_USERS = 'si_pupuk_core_v3_del_users';
export const LS_CORE_CLEARED = 'si_pupuk_core_v3_cleared';

const MAX_LS_COMPACT_CHARS = 180_000;

export interface SingleDatabaseSnapshot {
  v: 4;
  dbChecksum: string;
  updatedAt: number;
  isCleared: boolean;
  wilayahList: RegisteredWilayah[];
  usersList: UserAccount[];
  deletedUsernames: string[];
  desa: CompactTablePayload;
  petani: CompactTablePayload;
  kartuTani: CompactTablePayload;
  ipubers: CompactTablePayload;
  kiosCoverage?: KiosCoverageState;
  skDinas?: AlokasiSKDinas[];
  skDinasMonthly?: AlokasiSKDinasBulanan[];
}

export interface UnpackedSingleDatabase {
  dbChecksum: string;
  updatedAt: number;
  isCleared: boolean;
  records: PetaniRecord[];
  wilayahList: RegisteredWilayah[];
  desaList: RegisteredDesa[];
  kartuTaniRecords: TransaksiKartuTani[];
  ipubersRecords: TransaksiIpubers[];
  usersList: UserAccount[];
  deletedUsernames: string[];
  kiosCoverage?: KiosCoverageState;
  skDinas?: AlokasiSKDinas[];
  skDinasMonthly?: AlokasiSKDinasBulanan[];
}

export interface LocalPartitionCacheDoc {
  docId: string;
  partitionKey: string;
  shardIndex: number;
  checksum: string;
  compact: CompactTablePayload;
}

// Unified in-memory mirrors
let memoryMasterRecords: PetaniRecord[] = [];
let memoryKartuTaniRecords: TransaksiKartuTani[] = [];
let memoryIpubersRecords: TransaksiIpubers[] = [];
let memoryWilayahList: RegisteredWilayah[] = [];
let memoryDesaList: RegisteredDesa[] = [];
let memoryUsersList: UserAccount[] = [];
let memoryDeletedUsernames: string[] = [];
let memoryIsCleared = false;
let memoryDbChecksum = '';
let memoryKiosCoverage: KiosCoverageState | undefined;
let memorySkDinas: AlokasiSKDinas[] = getStoredAlokasiSKDinasList();
let memorySkDinasMonthly: AlokasiSKDinasBulanan[] = (() => { try { return typeof window !== 'undefined' ? JSON.parse(localStorage.getItem('sipupuk_sk_dinas_monthly_v1') || '[]') : []; } catch { return []; } })();

let idbPromise: Promise<IDBDatabase | null> | null = null;

function openHighCapDB(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !window.indexedDB) {
    return Promise.resolve(null);
  }
  if (idbPromise) return idbPromise;

  idbPromise = new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_DATASETS)) {
          db.createObjectStore(STORE_DATASETS);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return idbPromise;
}

export async function idbSet<T>(key: string, value: T): Promise<boolean> {
  const db = await openHighCapDB();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_DATASETS, 'readwrite');
      const store = tx.objectStore(STORE_DATASETS);
      store.put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function idbGet<T>(key: string): Promise<T | null> {
  const db = await openHighCapDB();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_DATASETS, 'readonly');
      const store = tx.objectStore(STORE_DATASETS);
      const req = store.get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function idbDelete(key: string): Promise<boolean> {
  const db = await openHighCapDB();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_DATASETS, 'readwrite');
      tx.objectStore(STORE_DATASETS).delete(key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

/**
 * Fast O(N) checksum for a CompactTablePayload without JSON.stringify
 */
export function computeCompactTableChecksum(compact: CompactTablePayload): string {
  let h = fnv1aHash(`v3:${compact.dict.length}:${compact.rows.length}`);
  const dLen = compact.dict.length;
  const rLen = compact.rows.length;
  for (let i = 0; i < dLen; i++) {
    h = fnv1aHash(compact.dict[i], h);
  }
  // Hash all rows (or sampled + boundary stride if > 10,000 rows for sub-millisecond speed)
  const step = rLen > 10000 ? Math.max(1, Math.floor(rLen / 5000)) : 1;
  for (let i = 0; i < rLen; i += step) {
    h = fnv1aHash(compact.rows[i], h);
  }
  if (rLen > 0) {
    h = fnv1aHash(compact.rows[rLen - 1], h);
  }
  return `${rLen}_${h.toString(16)}`;
}

/**
 * Computes a single unified checksum representing the entire application database state
 */
export function computeUnifiedDbChecksum(params: {
  isCleared: boolean;
  wilayahList: RegisteredWilayah[];
  usersList: UserAccount[];
  deletedUsernames: string[];
  desaChecksum: string;
  petaniChecksum: string;
  kartuTaniChecksum: string;
  ipubersChecksum: string;
  coverageChecksum?: string;
  skDinasChecksum?: string;
  skDinasMonthlyChecksum?: string;
}): string {
  let h = fnv1aHash(params.isCleared ? 'CLR1' : 'CLR0');
  for (let i = 0; i < params.wilayahList.length; i++) {
    const w = params.wilayahList[i];
    h = fnv1aHash(`${w.namaKabupaten}|${w.namaKecamatan}`, h);
  }
  for (let i = 0; i < params.usersList.length; i++) {
    const u = params.usersList[i];
    h = fnv1aHash(`${u.username}|${u.password}|${u.role}|${(u.assignedKabupaten || []).join(',')}`, h);
  }
  for (let i = 0; i < params.deletedUsernames.length; i++) {
    h = fnv1aHash(params.deletedUsernames[i], h);
  }
  h = fnv1aHash(params.desaChecksum, h);
  h = fnv1aHash(params.petaniChecksum, h);
  h = fnv1aHash(params.kartuTaniChecksum, h);
  h = fnv1aHash(params.ipubersChecksum, h);
  if (params.coverageChecksum) h = fnv1aHash(params.coverageChecksum, h);
  if (params.skDinasChecksum) h = fnv1aHash(params.skDinasChecksum, h);
  return `v4_${h.toString(16)}_${params.petaniChecksum}_${params.kartuTaniChecksum}_${params.ipubersChecksum}`;
}

export function getLocalDatabaseChecksum(): string {
  if (memoryDbChecksum) return memoryDbChecksum;
  try {
    if (typeof window !== 'undefined') {
      const metaRaw = localStorage.getItem(LS_SINGLE_META_V4);
      if (metaRaw) {
        const parsed = JSON.parse(metaRaw);
        if (parsed && typeof parsed.dbChecksum === 'string') {
          return parsed.dbChecksum;
        }
      }
    }
  } catch {}
  return '';
}

function trySaveCompactToLocalStorage(lsKey: string, payload: CompactTablePayload): void {
  if (typeof window === 'undefined') return;
  try {
    if (payload.rows.length === 0 || payload.rows.length > 1500) {
      localStorage.removeItem(lsKey);
      return;
    }
    const serialized = JSON.stringify(payload);
    if (serialized.length <= MAX_LS_COMPACT_CHARS) {
      localStorage.setItem(lsKey, serialized);
    } else {
      localStorage.removeItem(lsKey);
    }
  } catch {
    try {
      localStorage.removeItem(lsKey);
    } catch {}
  }
}

export function loadCompactFromLocalStorage<T>(
  lsKey: string,
  unpacker: (data: Record<string, any>) => T[]
): T[] | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(lsKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.v === 3) {
      return unpacker(parsed);
    }
  } catch {}
  return null;
}

const LS_PENDING_MARIADB_PUSH_COUNT = 'si_pupuk_pending_mariadb_push_count_v4';

export function getPendingMariaDbPushCount(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const current = localStorage.getItem(LS_PENDING_MARIADB_PUSH_COUNT);
    if (current !== null) return Math.max(0, Number(current) || 0);
    return 0;
  } catch {
    return 0;
  }
}

export function incrementPendingMariaDbPush(delta = 1): number {
  if (typeof window === 'undefined') return 0;
  try {
    const next = getPendingMariaDbPushCount() + Math.max(1, delta);
    localStorage.setItem(LS_PENDING_MARIADB_PUSH_COUNT, String(next));
    return next;
  } catch {
    return 1;
  }
}

export function clearPendingMariaDbPush(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(LS_PENDING_MARIADB_PUSH_COUNT);
  } catch {}
}

export function purgeLegacyLocalCaches(): void {
  // Legacy local caches cleaned
}

/**
 * Automatically derives any missing RegisteredWilayah (Kabupaten + Kecamatan) from records, desa, and transactions
 * so the Wilayah list is NEVER empty when records exist.
 */
export function enrichWilayahFromDatasets(
  baseWilayah: RegisteredWilayah[],
  records: PetaniRecord[],
  desaList: RegisteredDesa[],
  kartuTani?: TransaksiKartuTani[],
  ipubers?: TransaksiIpubers[]
): RegisteredWilayah[] {
  const result: RegisteredWilayah[] = [];
  const seen = new Set<string>();

  const normKey = (kab?: string, kec?: string) => {
    const k = (kab || '')
      .toLowerCase()
      .replace(/^(kabupaten|kab\.?|kota)\s+/i, '')
      .replace(/\s+/g, ' ')
      .trim();
    const c = (kec || '')
      .toLowerCase()
      .replace(/^(kecamatan|kec\.?)\s+/i, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!k || !c) return '';
    return `${k}__${c}`;
  };

  const addEntry = (kab?: string, kec?: string) => {
    const cleanKab = (kab || '').trim();
    const cleanKec = (kec || '').trim();
    if (!cleanKab || !cleanKec) return;
    const key = normKey(cleanKab, cleanKec);
    if (!key || seen.has(key)) return;
    seen.add(key);
    result.push({ namaKabupaten: cleanKab, namaKecamatan: cleanKec });
  };

  for (let i = 0; i < baseWilayah.length; i++) {
    addEntry(baseWilayah[i]?.namaKabupaten, baseWilayah[i]?.namaKecamatan);
  }
  for (let i = 0; i < records.length; i++) {
    addEntry(records[i]?.kabupaten, records[i]?.kecamatan);
  }
  for (let i = 0; i < desaList.length; i++) {
    addEntry(desaList[i]?.namaKabupaten, desaList[i]?.namaKecamatan);
  }
  if (Array.isArray(kartuTani)) {
    for (let i = 0; i < kartuTani.length; i++) {
      addEntry(kartuTani[i]?.kabupaten, kartuTani[i]?.kecamatan);
    }
  }
  if (Array.isArray(ipubers)) {
    for (let i = 0; i < ipubers.length; i++) {
      addEntry(ipubers[i]?.kabupaten, ipubers[i]?.kecamatan);
    }
  }

  return result;
}

// ============================================================================
// UNIFIED SINGLE DATABASE ENGINE (1-Operation Atomic Read/Write)
// ============================================================================

export async function saveSingleDatabaseToDB(payload: {
  records?: PetaniRecord[];
  wilayahList?: RegisteredWilayah[];
  desaList?: RegisteredDesa[];
  kartuTaniRecords?: TransaksiKartuTani[];
  ipubersRecords?: TransaksiIpubers[];
  usersList?: UserAccount[];
  deletedUsernames?: string[];
  isCleared?: boolean;
  kiosCoverage?: KiosCoverageState;
  skDinas?: AlokasiSKDinas[];
  skDinasMonthly?: AlokasiSKDinasBulanan[];
}): Promise<string> {
  if (payload.records !== undefined) {
    memoryMasterRecords = Array.isArray(payload.records) ? payload.records : [];
  }
  if (payload.kartuTaniRecords !== undefined) {
    memoryKartuTaniRecords = Array.isArray(payload.kartuTaniRecords)
      ? payload.kartuTaniRecords
      : [];
  }
  if (payload.ipubersRecords !== undefined) {
    memoryIpubersRecords = Array.isArray(payload.ipubersRecords) ? payload.ipubersRecords : [];
  }
  if (payload.desaList !== undefined) {
    memoryDesaList = Array.isArray(payload.desaList) ? payload.desaList : [];
  }
  if (payload.wilayahList !== undefined) {
    memoryWilayahList = Array.isArray(payload.wilayahList) ? payload.wilayahList : [];
  }
  if (payload.usersList !== undefined) {
    memoryUsersList = Array.isArray(payload.usersList) ? payload.usersList : [];
  }
  if (payload.deletedUsernames !== undefined) {
    memoryDeletedUsernames = Array.isArray(payload.deletedUsernames)
      ? payload.deletedUsernames
      : [];
  }
  if (payload.isCleared !== undefined) {
    memoryIsCleared = Boolean(payload.isCleared);
  }
  if (payload.kiosCoverage !== undefined) memoryKiosCoverage = payload.kiosCoverage;
  if (payload.skDinas !== undefined) memorySkDinas = Array.isArray(payload.skDinas) ? payload.skDinas : [];
  if (payload.skDinasMonthly !== undefined) memorySkDinasMonthly = Array.isArray(payload.skDinasMonthly) ? payload.skDinasMonthly : [];

  // Enrich wilayahList so any Kabupaten/Kecamatan in records/desa is always registered
  if (!memoryIsCleared) {
    memoryWilayahList = enrichWilayahFromDatasets(
      memoryWilayahList,
      memoryMasterRecords,
      memoryDesaList,
      memoryKartuTaniRecords,
      memoryIpubersRecords
    );
  }

  const compactPetani = packPetaniCompact(memoryMasterRecords);
  const compactKt = packKartuTaniCompact(memoryKartuTaniRecords);
  const compactIp = packIpubersCompact(memoryIpubersRecords);
  const compactDesa = packDesaCompact(memoryDesaList);

  const dbChecksum = computeUnifiedDbChecksum({
    isCleared: memoryIsCleared,
    wilayahList: memoryWilayahList,
    usersList: memoryUsersList,
    deletedUsernames: memoryDeletedUsernames,
    desaChecksum: computeCompactTableChecksum(compactDesa),
    petaniChecksum: computeCompactTableChecksum(compactPetani),
    kartuTaniChecksum: computeCompactTableChecksum(compactKt),
    ipubersChecksum: computeCompactTableChecksum(compactIp),
    coverageChecksum: memoryKiosCoverage ? fnv1aHash(JSON.stringify(memoryKiosCoverage)).toString(16) : undefined,
    skDinasChecksum: fnv1aHash(JSON.stringify(memorySkDinas)).toString(16),
    skDinasMonthlyChecksum: fnv1aHash(JSON.stringify(memorySkDinasMonthly)).toString(16),
  });
  memoryDbChecksum = dbChecksum;

  const now = Date.now();

  // Mirror compact tables & core metadata to LocalStorage for 0ms synchronous boot
  trySaveCompactToLocalStorage(LS_COMPACT_PETANI, compactPetani);
  trySaveCompactToLocalStorage(LS_COMPACT_KT, compactKt);
  trySaveCompactToLocalStorage(LS_COMPACT_IP, compactIp);
  trySaveCompactToLocalStorage(LS_COMPACT_DESA, compactDesa);

  try {
    if (typeof window !== 'undefined') {
      localStorage.setItem(LS_CORE_WILAYAH, JSON.stringify(memoryWilayahList));
      saveStoredAlokasiSKDinasList(memorySkDinas);
      if (memoryUsersList.length > 0) {
        localStorage.setItem(LS_CORE_USERS, JSON.stringify(memoryUsersList));
      }
      localStorage.setItem(LS_CORE_DEL_USERS, JSON.stringify(memoryDeletedUsernames));
      localStorage.setItem(LS_CORE_CLEARED, memoryIsCleared ? 'true' : 'false');
      localStorage.setItem(
        LS_SINGLE_META_V4,
        JSON.stringify({
          v: 4,
          dbChecksum,
          updatedAt: now,
          isCleared: memoryIsCleared,
          counts: {
            petani: memoryMasterRecords.length,
            wilayah: memoryWilayahList.length,
            desa: memoryDesaList.length,
            kt: memoryKartuTaniRecords.length,
            ip: memoryIpubersRecords.length,
          },
        })
      );
    }
  } catch {}

  const snapshot: SingleDatabaseSnapshot = {
    v: 4,
    dbChecksum,
    updatedAt: now,
    isCleared: memoryIsCleared,
    wilayahList: memoryWilayahList,
    usersList: memoryUsersList,
    deletedUsernames: memoryDeletedUsernames,
    desa: compactDesa,
    petani: compactPetani,
    kartuTani: compactKt,
    ipubers: compactIp,
    ...(memoryKiosCoverage ? { kiosCoverage: memoryKiosCoverage } : {}),
    skDinas: memorySkDinas,
    skDinasMonthly: memorySkDinasMonthly,
  };

  const persisted = await idbSet(SINGLE_DB_IDB_KEY, snapshot);
  if (!persisted) {
    throw new Error('Penyimpanan database lokal gagal. Ruang penyimpanan browser mungkin tidak cukup; data belum dinyatakan tersimpan.');
  }
  return dbChecksum;
}

/**
 * Reads the already-packed SingleDatabaseSnapshot directly from IndexedDB in 1 operation (0 unpacking overhead).
 */
export async function getRawSingleDatabaseSnapshotFromDB(): Promise<SingleDatabaseSnapshot | null> {
  const snap = await idbGet<SingleDatabaseSnapshot>(SINGLE_DB_IDB_KEY);
  if (snap && snap.v === 4 && snap.petani && snap.desa) {
    return snap;
  }
  return null;
}

/**
 * Saves an already-packed SingleDatabaseSnapshot directly to IndexedDB in 1 operation (0 re-packing overhead).
 */
export async function saveRawSingleDatabaseSnapshotToDB(
  snapshot: SingleDatabaseSnapshot,
  unpacked?: {
    records: PetaniRecord[];
    wilayahList: RegisteredWilayah[];
    desaList: RegisteredDesa[];
    kartuTaniRecords: TransaksiKartuTani[];
    ipubersRecords: TransaksiIpubers[];
    usersList: UserAccount[];
    deletedUsernames: string[];
    kiosCoverage?: KiosCoverageState;
    skDinas?: AlokasiSKDinas[];
    skDinasMonthly?: AlokasiSKDinasBulanan[];
  }
): Promise<string> {
  // Persist the complete snapshot to IndexedDB first. Do not report a successful
  // local save or update the lightweight localStorage mirrors if durable storage fails.
  const persisted = await idbSet(SINGLE_DB_IDB_KEY, snapshot);
  if (!persisted) {
    throw new Error('Penyimpanan IndexedDB gagal. Ruang penyimpanan browser mungkin tidak cukup; data lokal belum dinyatakan tersimpan.');
  }

  memoryIsCleared = Boolean(snapshot.isCleared);
  memoryDbChecksum = snapshot.dbChecksum || '';
  memoryKiosCoverage = snapshot.kiosCoverage;
  memorySkDinas = Array.isArray(unpacked?.skDinas) ? unpacked.skDinas : (Array.isArray(snapshot.skDinas) ? snapshot.skDinas : memorySkDinas);
  memorySkDinasMonthly = Array.isArray(unpacked?.skDinasMonthly) ? unpacked.skDinasMonthly : (Array.isArray(snapshot.skDinasMonthly) ? snapshot.skDinasMonthly : memorySkDinasMonthly);
  try { if (typeof window !== 'undefined') localStorage.setItem('sipupuk_sk_dinas_monthly_v1', JSON.stringify(memorySkDinasMonthly)); } catch {}
  if (unpacked) {
    memoryMasterRecords = unpacked.records;
    memoryKiosCoverage = unpacked.kiosCoverage || snapshot.kiosCoverage;
    memoryWilayahList = unpacked.wilayahList;
    memoryDesaList = unpacked.desaList;
    memoryKartuTaniRecords = unpacked.kartuTaniRecords;
    memoryIpubersRecords = unpacked.ipubersRecords;
    memoryUsersList = unpacked.usersList;
    memoryDeletedUsernames = unpacked.deletedUsernames;
  }

  trySaveCompactToLocalStorage(LS_COMPACT_PETANI, snapshot.petani);
  trySaveCompactToLocalStorage(LS_COMPACT_KT, snapshot.kartuTani);
  trySaveCompactToLocalStorage(LS_COMPACT_IP, snapshot.ipubers);
  trySaveCompactToLocalStorage(LS_COMPACT_DESA, snapshot.desa);

  try {
    if (typeof window !== 'undefined') {
      localStorage.setItem(LS_CORE_WILAYAH, JSON.stringify(snapshot.wilayahList || []));
      saveStoredAlokasiSKDinasList(memorySkDinas);
      if (Array.isArray(snapshot.usersList) && snapshot.usersList.length > 0) {
        localStorage.setItem(LS_CORE_USERS, JSON.stringify(snapshot.usersList));
      }
      localStorage.setItem(LS_CORE_DEL_USERS, JSON.stringify(snapshot.deletedUsernames || []));
      localStorage.setItem(LS_CORE_CLEARED, snapshot.isCleared ? 'true' : 'false');
      localStorage.setItem(
        LS_SINGLE_META_V4,
        JSON.stringify({
          v: 4,
          dbChecksum: snapshot.dbChecksum,
          updatedAt: snapshot.updatedAt || Date.now(),
          isCleared: Boolean(snapshot.isCleared),
          counts: {
            petani: snapshot.petani?.rows?.length || 0,
            wilayah: snapshot.wilayahList?.length || 0,
            desa: snapshot.desa?.rows?.length || 0,
            kt: snapshot.kartuTani?.rows?.length || 0,
            ip: snapshot.ipubers?.rows?.length || 0,
          },
        })
      );
    }
  } catch {}

  return snapshot.dbChecksum;
}

/**
 * Loads the entire application database in 1 single IndexedDB operation.
 * If MAIN_SINGLE_DATABASE_V4 does not exist yet, automatically consolidates from any v3/v2/partition caches.
 */
export async function loadSingleDatabaseFromDB(): Promise<UnpackedSingleDatabase | null> {
  // 1. Fast 1-read lookup from Unified Single Database key in IndexedDB
  const singleSnap = await idbGet<SingleDatabaseSnapshot>(SINGLE_DB_IDB_KEY);
  if (singleSnap && singleSnap.v === 4 && singleSnap.petani && singleSnap.desa) {
    const records = unpackPetaniCompact(singleSnap.petani);
    const kartuTaniRecords = unpackKartuTaniCompact(singleSnap.kartuTani);
    const ipubersRecords = unpackIpubersCompact(singleSnap.ipubers);
    const desaList = unpackDesaCompact(singleSnap.desa);
    const rawWilayah = Array.isArray(singleSnap.wilayahList) ? singleSnap.wilayahList : [];
    const wilayahList = singleSnap.isCleared
      ? rawWilayah
      : enrichWilayahFromDatasets(
          rawWilayah,
          records,
          desaList,
          kartuTaniRecords,
          ipubersRecords
        );
    const usersList = Array.isArray(singleSnap.usersList) ? singleSnap.usersList : [];
    const deletedUsernames = Array.isArray(singleSnap.deletedUsernames)
      ? singleSnap.deletedUsernames
      : [];

    memoryMasterRecords = records;
    memoryKartuTaniRecords = kartuTaniRecords;
    memoryIpubersRecords = ipubersRecords;
    memoryDesaList = desaList;
    memoryWilayahList = wilayahList;
    memoryUsersList = usersList;
    memoryDeletedUsernames = deletedUsernames;
    memoryKiosCoverage = singleSnap.kiosCoverage;
    memorySkDinas = Array.isArray(singleSnap.skDinas) ? singleSnap.skDinas : getStoredAlokasiSKDinasList();
    memorySkDinasMonthly = Array.isArray(singleSnap.skDinasMonthly) ? singleSnap.skDinasMonthly : []; 
    try { if (typeof window !== 'undefined') localStorage.setItem('sipupuk_sk_dinas_monthly_v1', JSON.stringify(memorySkDinasMonthly)); } catch {}
    memoryIsCleared = Boolean(singleSnap.isCleared);
    memoryDbChecksum =
      singleSnap.dbChecksum ||
      computeUnifiedDbChecksum({
        isCleared: memoryIsCleared,
        wilayahList,
        usersList,
        deletedUsernames,
        desaChecksum: computeCompactTableChecksum(singleSnap.desa),
        petaniChecksum: computeCompactTableChecksum(singleSnap.petani),
        kartuTaniChecksum: computeCompactTableChecksum(singleSnap.kartuTani),
        ipubersChecksum: computeCompactTableChecksum(singleSnap.ipubers),
        coverageChecksum: singleSnap.kiosCoverage ? fnv1aHash(JSON.stringify(singleSnap.kiosCoverage)).toString(16) : undefined,
        skDinasChecksum: fnv1aHash(JSON.stringify(memorySkDinas)).toString(16),
        skDinasMonthlyChecksum: fnv1aHash(JSON.stringify(memorySkDinasMonthly)).toString(16),
      });

    // Ensure LocalStorage mirrors stay populated for synchronous 0ms boot
    try {
      if (typeof window !== 'undefined') {
        if (wilayahList.length > 0) localStorage.setItem(LS_CORE_WILAYAH, JSON.stringify(wilayahList));
        saveStoredAlokasiSKDinasList(memorySkDinas);
      }
    } catch {}

    // Only return immediately if it has actual data or was explicitly cleared;
    // otherwise check if v3/partition caches have data that wasn't consolidated yet
    if (
      records.length > 0 ||
      wilayahList.length > 0 ||
      desaList.length > 0 ||
      kartuTaniRecords.length > 0 ||
      ipubersRecords.length > 0 ||
      singleSnap.isCleared
    ) {
      return {
        dbChecksum: memoryDbChecksum,
        updatedAt: singleSnap.updatedAt || Date.now(),
        isCleared: memoryIsCleared,
        records,
        wilayahList,
        desaList,
        kartuTaniRecords,
        ipubersRecords,
        usersList,
        deletedUsernames,
        kiosCoverage: singleSnap.kiosCoverage,
        skDinas: memorySkDinas,
      skDinasMonthly: memorySkDinasMonthly,
      };
    }
  }

  // 2. Check alternate v4 key or consolidate from v3/v2/partition caches
  const altSnap = await idbGet<any>(ALT_SINGLE_DB_KEY);
  if (altSnap && altSnap.v === 4 && altSnap.petaniCompact) {
    const records = unpackPetaniCompact(altSnap.petaniCompact);
    const desaList = unpackDesaCompact(altSnap.desaCompact);
    const kartuTaniRecords = unpackKartuTaniCompact(altSnap.kartuTaniCompact);
    const ipubersRecords = unpackIpubersCompact(altSnap.ipubersCompact);
    const wilayahList = enrichWilayahFromDatasets(
      Array.isArray(altSnap.wilayahList) ? altSnap.wilayahList : [],
      records,
      desaList,
      kartuTaniRecords,
      ipubersRecords
    );
    const usersList = Array.isArray(altSnap.usersList) ? altSnap.usersList : [];
    const deletedUsernames = Array.isArray(altSnap.deletedUsernames)
      ? altSnap.deletedUsernames
      : [];
    const isCleared = Boolean(altSnap.isCleared);
    const dbChecksum = await saveSingleDatabaseToDB({
      records,
      wilayahList,
      desaList,
      kartuTaniRecords,
      ipubersRecords,
      usersList,
      deletedUsernames,
      isCleared,
    });
    return {
      dbChecksum,
      updatedAt: Date.now(),
      isCleared,
      records,
      wilayahList,
      desaList,
      kartuTaniRecords,
      ipubersRecords,
      usersList,
      deletedUsernames,
      skDinas: memorySkDinas,
      skDinasMonthly: memorySkDinasMonthly,
    };
  }

  // 3. Consolidate from individual IndexedDB keys + legacy local partition caches
  const [
    rawRecords,
    rawKt,
    rawIp,
    rawWilayah,
    rawDesa,
    rawUsers,
    partPetani,
    partDesa,
    partKt,
    partIp,
  ] = await Promise.all([
    loadMasterRecordsFromDB(),
    loadKartuTaniFromDB(),
    loadIpubersFromDB(),
    loadWilayahFromDB(),
    loadDesaFromDB(),
    loadUsersFromDB(),
    loadLocalPartitionCacheFromDB('sipupuk_petani'),
    loadLocalPartitionCacheFromDB('sipupuk_desa'),
    loadLocalPartitionCacheFromDB('sipupuk_kartu_tani'),
    loadLocalPartitionCacheFromDB('sipupuk_ipubers'),
  ]);

  const records =
    rawRecords && rawRecords.length > 0
      ? rawRecords
      : Array.isArray(partPetani)
      ? partPetani.flatMap((p) => unpackPetaniCompact(p.compact))
      : [];

  const desaList =
    rawDesa && rawDesa.length > 0
      ? rawDesa
      : Array.isArray(partDesa)
      ? partDesa.flatMap((p) => unpackDesaCompact(p.compact))
      : [];

  const kartuTaniRecords =
    rawKt && rawKt.length > 0
      ? rawKt
      : Array.isArray(partKt)
      ? partKt.flatMap((p) => unpackKartuTaniCompact(p.compact))
      : [];

  const ipubersRecords =
    rawIp && rawIp.length > 0
      ? rawIp
      : Array.isArray(partIp)
      ? partIp.flatMap((p) => unpackIpubersCompact(p.compact))
      : [];

  const wilayahList = enrichWilayahFromDatasets(
    rawWilayah || [],
    records,
    desaList,
    kartuTaniRecords,
    ipubersRecords
  );
  const usersList = rawUsers || [];

  const hasAnyData =
    records.length > 0 ||
    kartuTaniRecords.length > 0 ||
    ipubersRecords.length > 0 ||
    wilayahList.length > 0 ||
    desaList.length > 0 ||
    usersList.length > 0;

  if (!hasAnyData) return null;

  let delUsers: string[] = [];
  let isCleared = false;
  try {
    if (typeof window !== 'undefined') {
      const rawDel =
        localStorage.getItem(LS_CORE_DEL_USERS) ||
        localStorage.getItem('si_pupuk_deleted_usernames_v1');
      if (rawDel) delUsers = JSON.parse(rawDel);
      isCleared =
        localStorage.getItem(LS_CORE_CLEARED) === 'true' ||
        localStorage.getItem('si_pupuk_database_cleared_v1') === 'true';
    }
  } catch {}

  const dbChecksum = await saveSingleDatabaseToDB({
    records,
    wilayahList,
    desaList,
    kartuTaniRecords,
    ipubersRecords,
    usersList,
    deletedUsernames: delUsers,
    isCleared,
  });

  return {
    dbChecksum,
    updatedAt: Date.now(),
    isCleared,
    records,
    wilayahList,
    desaList,
    kartuTaniRecords,
    ipubersRecords,
    usersList,
    deletedUsernames: delUsers,
  };
}

// ============================================================================
// INDIVIDUAL TABLE HELPERS (Automatically kept in sync with Single Database)
// ============================================================================

export async function saveMasterRecordsToDB(records: PetaniRecord[]): Promise<boolean> {
  memoryMasterRecords = Array.isArray(records) ? records : [];
  const compact = packPetaniCompact(memoryMasterRecords);
  trySaveCompactToLocalStorage(LS_COMPACT_PETANI, compact);
  await saveSingleDatabaseToDB({ records: memoryMasterRecords });
  return idbSet('master_records_v3', compact);
}

export async function loadMasterRecordsFromDB(): Promise<PetaniRecord[] | null> {
  if (memoryMasterRecords.length > 0) return memoryMasterRecords;

  const fromIdbV3 = await idbGet<CompactTablePayload>('master_records_v3');
  if (fromIdbV3 && fromIdbV3.v === 3 && Array.isArray(fromIdbV3.rows)) {
    const unpacked = unpackPetaniCompact(fromIdbV3);
    if (unpacked.length > 0) {
      memoryMasterRecords = unpacked;
      return unpacked;
    }
  }

  const fromIdbLegacy = await idbGet<PetaniRecord[]>('master_records');
  if (Array.isArray(fromIdbLegacy) && fromIdbLegacy.length > 0) {
    memoryMasterRecords = fromIdbLegacy;
    return fromIdbLegacy;
  }

  const fromLs = loadCompactFromLocalStorage(LS_COMPACT_PETANI, unpackPetaniCompact);
  if (fromLs && fromLs.length > 0) {
    memoryMasterRecords = fromLs;
    return fromLs;
  }

  return null;
}

export async function clearMasterRecordsFromDB(): Promise<void> {
  memoryMasterRecords = [];
  try {
    localStorage.removeItem(LS_COMPACT_PETANI);
  } catch {}
  await saveSingleDatabaseToDB({ records: [], isCleared: true });
  await idbSet('master_records_v3', { v: 3, dict: [], rows: [] });
  await idbSet('master_records', []);
}

export async function saveKartuTaniToDB(records: TransaksiKartuTani[]): Promise<boolean> {
  memoryKartuTaniRecords = Array.isArray(records) ? records : [];
  const compact = packKartuTaniCompact(memoryKartuTaniRecords);
  trySaveCompactToLocalStorage(LS_COMPACT_KT, compact);
  await saveSingleDatabaseToDB({ kartuTaniRecords: memoryKartuTaniRecords });
  return idbSet('kartu_tani_v3', compact);
}

export async function loadKartuTaniFromDB(): Promise<TransaksiKartuTani[] | null> {
  if (memoryKartuTaniRecords.length > 0) return memoryKartuTaniRecords;

  const fromIdbV3 = await idbGet<CompactTablePayload>('kartu_tani_v3');
  if (fromIdbV3 && fromIdbV3.v === 3 && Array.isArray(fromIdbV3.rows)) {
    const unpacked = unpackKartuTaniCompact(fromIdbV3);
    if (unpacked.length > 0) {
      memoryKartuTaniRecords = unpacked;
      return unpacked;
    }
  }

  const fromIdbLegacy = await idbGet<TransaksiKartuTani[]>('kartu_tani');
  if (Array.isArray(fromIdbLegacy) && fromIdbLegacy.length > 0) {
    memoryKartuTaniRecords = fromIdbLegacy;
    return fromIdbLegacy;
  }

  const fromLs = loadCompactFromLocalStorage(LS_COMPACT_KT, unpackKartuTaniCompact);
  if (fromLs && fromLs.length > 0) {
    memoryKartuTaniRecords = fromLs;
    return fromLs;
  }

  return null;
}

export async function saveIpubersToDB(records: TransaksiIpubers[]): Promise<boolean> {
  memoryIpubersRecords = Array.isArray(records) ? records : [];
  const compact = packIpubersCompact(memoryIpubersRecords);
  trySaveCompactToLocalStorage(LS_COMPACT_IP, compact);
  await saveSingleDatabaseToDB({ ipubersRecords: memoryIpubersRecords });
  return idbSet('ipubers_v3', compact);
}

export async function loadIpubersFromDB(): Promise<TransaksiIpubers[] | null> {
  if (memoryIpubersRecords.length > 0) return memoryIpubersRecords;

  const fromIdbV3 = await idbGet<CompactTablePayload>('ipubers_v3');
  if (fromIdbV3 && fromIdbV3.v === 3 && Array.isArray(fromIdbV3.rows)) {
    const unpacked = unpackIpubersCompact(fromIdbV3);
    if (unpacked.length > 0) {
      memoryIpubersRecords = unpacked;
      return unpacked;
    }
  }

  const fromIdbLegacy = await idbGet<TransaksiIpubers[]>('ipubers');
  if (Array.isArray(fromIdbLegacy) && fromIdbLegacy.length > 0) {
    memoryIpubersRecords = fromIdbLegacy;
    return fromIdbLegacy;
  }

  const fromLs = loadCompactFromLocalStorage(LS_COMPACT_IP, unpackIpubersCompact);
  if (fromLs && fromLs.length > 0) {
    memoryIpubersRecords = fromLs;
    return fromLs;
  }

  return null;
}

export async function saveWilayahToDB(list: RegisteredWilayah[]): Promise<boolean> {
  memoryWilayahList = Array.isArray(list) ? list : [];
  try {
    localStorage.setItem(LS_CORE_WILAYAH, JSON.stringify(memoryWilayahList));
  } catch {}
  await saveSingleDatabaseToDB({ wilayahList: memoryWilayahList });
  return idbSet('wilayah_list', memoryWilayahList);
}

export async function loadWilayahFromDB(): Promise<RegisteredWilayah[] | null> {
  if (memoryWilayahList.length > 0) return memoryWilayahList;
  const fromIdb = await idbGet<RegisteredWilayah[]>('wilayah_list');
  if (Array.isArray(fromIdb) && fromIdb.length > 0) {
    memoryWilayahList = fromIdb;
    try {
      localStorage.setItem(LS_CORE_WILAYAH, JSON.stringify(fromIdb));
    } catch {}
    return fromIdb;
  }
  try {
    const raw =
      localStorage.getItem(LS_CORE_WILAYAH) ||
      localStorage.getItem('si_pupuk_registered_wilayah_v1');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        memoryWilayahList = parsed;
        return parsed;
      }
    }
  } catch {}
  return null;
}

export async function saveDesaToDB(list: RegisteredDesa[]): Promise<boolean> {
  memoryDesaList = Array.isArray(list) ? list : [];
  const compact = packDesaCompact(memoryDesaList);
  trySaveCompactToLocalStorage(LS_COMPACT_DESA, compact);
  await saveSingleDatabaseToDB({ desaList: memoryDesaList });
  return idbSet('desa_list_v3', compact);
}

export async function loadDesaFromDB(): Promise<RegisteredDesa[] | null> {
  if (memoryDesaList.length > 0) return memoryDesaList;
  const fromIdbV3 = await idbGet<CompactTablePayload>('desa_list_v3');
  if (fromIdbV3 && fromIdbV3.v === 3 && Array.isArray(fromIdbV3.rows)) {
    const unpacked = unpackDesaCompact(fromIdbV3);
    if (unpacked.length > 0) {
      memoryDesaList = unpacked;
      return unpacked;
    }
  }
  const fromIdbLegacy = await idbGet<RegisteredDesa[]>('desa_list');
  if (Array.isArray(fromIdbLegacy) && fromIdbLegacy.length > 0) {
    memoryDesaList = fromIdbLegacy;
    return fromIdbLegacy;
  }
  return loadCompactFromLocalStorage(LS_COMPACT_DESA, unpackDesaCompact);
}

export async function saveUsersToDB(list: UserAccount[]): Promise<boolean> {
  memoryUsersList = Array.isArray(list) ? list : [];
  try {
    localStorage.setItem(LS_CORE_USERS, JSON.stringify(memoryUsersList));
  } catch {}
  await saveSingleDatabaseToDB({ usersList: memoryUsersList });
  return idbSet('users_list', memoryUsersList);
}

export async function loadUsersFromDB(): Promise<UserAccount[] | null> {
  if (memoryUsersList.length > 0) return memoryUsersList;
  const fromIdb = await idbGet<UserAccount[]>('users_list');
  if (Array.isArray(fromIdb) && fromIdb.length > 0) {
    memoryUsersList = fromIdb;
    try {
      localStorage.setItem(LS_CORE_USERS, JSON.stringify(fromIdb));
    } catch {}
    return fromIdb;
  }
  try {
    const raw = localStorage.getItem(LS_CORE_USERS) || localStorage.getItem('si_pupuk_users_v1');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        memoryUsersList = parsed;
        return parsed;
      }
    }
  } catch {}
  return null;
}

export async function saveLocalPartitionCacheToDB(
  collectionName: string,
  entries: LocalPartitionCacheDoc[]
): Promise<boolean> {
  const saved = await idbSet(`local_part_cache_v4_${collectionName}`, entries);
  if (saved) await idbDelete(`cloud_part_cache_v3_${collectionName}`);
  return saved;
}

export async function loadLocalPartitionCacheFromDB(
  collectionName: string
): Promise<LocalPartitionCacheDoc[] | null> {
  const current = await idbGet<LocalPartitionCacheDoc[]>(`local_part_cache_v4_${collectionName}`);
  if (Array.isArray(current)) return current;
  const legacy = await idbGet<LocalPartitionCacheDoc[]>(`cloud_part_cache_v3_${collectionName}`);
  if (Array.isArray(legacy)) {
    await idbSet(`local_part_cache_v4_${collectionName}`, legacy);
    await idbDelete(`cloud_part_cache_v3_${collectionName}`);
    return legacy;
  }
  return null;
}
