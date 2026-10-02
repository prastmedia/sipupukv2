import { PetaniRecord, UserAccount } from '../types/fertilizer';
import { TransaksiKartuTani, TransaksiIpubers } from '../types/transaksi';
import { RegisteredWilayah } from './wilayahUtils';
import { RegisteredDesa } from './desaUtils';
import { DEFAULT_USERS, deduplicateUsers } from './auth';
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
import compiledMasterDb from '../data/compiledDatabase.json';

// High-capacity Single Unified IndexedDB configuration
const IDB_NAME = 'si_pupuk_local_storage_db';
const IDB_VERSION = 1;
const STORE_DATASETS = 'datasets';
const SINGLE_DB_IDB_KEY = 'MAIN_SINGLE_DATABASE_V4';

// Compact LocalStorage Mirror keys (for instant synchronous boot)
export const LS_SINGLE_META_V4 = 'si_pupuk_single_meta_v4';
export const LS_COMPACT_PETANI = 'si_pupuk_compact_v3_petani';
export const LS_COMPACT_KT = 'si_pupuk_compact_v3_kt';
export const LS_COMPACT_IP = 'si_pupuk_compact_v3_ip';
export const LS_COMPACT_DESA = 'si_pupuk_compact_v3_desa';
export const LS_CORE_WILAYAH = 'si_pupuk_core_v3_wilayah';
export const LS_CORE_USERS = 'si_pupuk_core_v3_users';
export const LS_CORE_DEL_USERS = 'si_pupuk_core_v3_del_users';
export const LS_CORE_CLEARED = 'si_pupuk_core_v3_cleared';

const MAX_LS_COMPACT_CHARS = 200_000;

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
}

// In-memory working cache
let memoryMasterRecords: PetaniRecord[] = [];
let memoryKartuTaniRecords: TransaksiKartuTani[] = [];
let memoryIpubersRecords: TransaksiIpubers[] = [];
let memoryWilayahList: RegisteredWilayah[] = [];
let memoryDesaList: RegisteredDesa[] = [];
let memoryUsersList: UserAccount[] = [];
let memoryDeletedUsernames: string[] = [];
let memoryIsCleared = false;
let memoryDbChecksum = '';
let isMemoryInitialized = false;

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

async function idbGet<T>(key: string): Promise<T | null> {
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

async function idbSet<T>(key: string, value: T): Promise<boolean> {
  const db = await openHighCapDB();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_DATASETS, 'readwrite');
      const store = tx.objectStore(STORE_DATASETS);
      store.put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export function computeCompactTableChecksum(payload: CompactTablePayload | null | undefined): string {
  if (!payload || !payload.rows || payload.rows.length === 0) return 'empty_table';
  const rowCount = payload.rows.length;
  const dictLen = payload.dict?.length || 0;
  const sampleHead = JSON.stringify(payload.rows.slice(0, 5));
  const sampleTail = JSON.stringify(payload.rows.slice(-5));
  return `v3_${rowCount}_d${dictLen}_${fnv1aHash(sampleHead + sampleTail)}`;
}

export function computeUnifiedDbChecksum(params: {
  isCleared: boolean;
  wilayahList: RegisteredWilayah[];
  usersList: UserAccount[];
  deletedUsernames: string[];
  desaChecksum: string;
  petaniChecksum: string;
  kartuTaniChecksum: string;
  ipubersChecksum: string;
}): string {
  if (params.isCleared) return 'cleared_local_db';
  const seed = [
    `wil:${params.wilayahList?.length || 0}`,
    `usr:${params.usersList?.length || 0}`,
    `del:${params.deletedUsernames?.join(',') || ''}`,
    `d:${params.desaChecksum}`,
    `p:${params.petaniChecksum}`,
    `kt:${params.kartuTaniChecksum}`,
    `ip:${params.ipubersChecksum}`,
  ].join('|');
  return `udb_${fnv1aHash(seed)}`;
}

export function purgeLegacyLocalCaches(): void {
  try {
    const keysToRemove = [
      'si_pupuk_drive_auto_write_v1',
      'si_pupuk_drive_auto_read_v1',
      'si_pupuk_drive_activity_logs_v1',
      'si_pupuk_drive_folder_id',
      'si_pupuk_drive_file_id',
    ];
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch (_) {}
}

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

export function enrichDesaFromRecords(
  baseDesa: RegisteredDesa[],
  records: PetaniRecord[]
): RegisteredDesa[] {
  const seen = new Set<string>();
  const result: RegisteredDesa[] = [];

  for (let i = 0; i < baseDesa.length; i++) {
    const d = baseDesa[i];
    if (!d || !d.kodeDesa || !d.namaDesa) continue;
    const key = `${(d.namaKabupaten || '').trim().toLowerCase()}__${d.kodeDesa.trim().toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(d);
  }

  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    if (!r) continue;
    const rawKd = (r.kodeDesa || '').trim();
    if (!rawKd) continue;
    const kab = (r.kabupaten || '').trim();
    const kec = (r.kecamatan || '').trim();
    if (!kab) continue;

    let kodeDesa = rawKd;
    let namaDesa = ((r as any).desa || '').trim();

    if (rawKd.includes('-')) {
      const parts = rawKd.split('-');
      kodeDesa = parts[0].trim();
      if (!namaDesa && parts.length > 1) {
        namaDesa = parts.slice(1).join('-').trim();
      }
    }

    if (!namaDesa) {
      namaDesa = `Desa ${kodeDesa}`;
    }

    const key = `${kab.toLowerCase()}__${kodeDesa.toLowerCase()}`;
    if (!seen.has(key)) {
      seen.add(key);
      result.push({
        kodeDesa,
        namaDesa,
        namaKabupaten: kab,
        namaKecamatan: kec,
      });
    }
  }

  return result;
}

export function getAllKnownKabupatenList(
  wilayahList: RegisteredWilayah[],
  records?: PetaniRecord[]
): string[] {
  const set = new Set<string>();
  wilayahList.forEach((w) => {
    if (w.namaKabupaten && w.namaKabupaten.trim()) {
      set.add(w.namaKabupaten.trim());
    }
  });
  if (Array.isArray(records)) {
    records.forEach((r) => {
      if (r.kabupaten && r.kabupaten.trim()) {
        set.add(r.kabupaten.trim());
      }
    });
  }
  return Array.from(set);
}

/**
 * Gets initial compiled database as fallback when fresh
 */
function getCompiledMasterDatabaseSnapshot(): SingleDatabaseSnapshot {
  return compiledMasterDb as unknown as SingleDatabaseSnapshot;
}

/**
 * Unpacks a SingleDatabaseSnapshot into full object arrays
 */
export function unpackSingleDatabaseSnapshot(snap: SingleDatabaseSnapshot): UnpackedSingleDatabase {
  const records = unpackPetaniCompact(snap.petani);
  const rawDesa = unpackDesaCompact(snap.desa);
  const desaList = enrichDesaFromRecords(rawDesa, records);
  const kartuTaniRecords = unpackKartuTaniCompact(snap.kartuTani);
  const ipubersRecords = unpackIpubersCompact(snap.ipubers);
  const rawWilayah = Array.isArray(snap.wilayahList) ? snap.wilayahList : [];
  const wilayahList = enrichWilayahFromDatasets(rawWilayah, records, desaList, kartuTaniRecords, ipubersRecords);
  const rawUsers = Array.isArray(snap.usersList) ? snap.usersList : [];
  const usersList = deduplicateUsers([...rawUsers, ...DEFAULT_USERS]);
  const deletedUsernames = Array.isArray(snap.deletedUsernames) ? snap.deletedUsernames : [];

  return {
    dbChecksum: snap.dbChecksum,
    updatedAt: snap.updatedAt || Date.now(),
    isCleared: Boolean(snap.isCleared),
    records,
    wilayahList,
    desaList,
    kartuTaniRecords,
    ipubersRecords,
    usersList,
    deletedUsernames,
  };
}

/**
 * Loads the Single Unified Database from Local Storage / IndexedDB.
 * If empty on initial launch, automatically hydrates from compiled master dataset.
 */
export async function loadSingleDatabaseFromDB(): Promise<UnpackedSingleDatabase> {
  // If in-memory is already populated, return immediately
  if (isMemoryInitialized && (memoryMasterRecords.length > 0 || memoryIsCleared)) {
    return {
      dbChecksum: memoryDbChecksum,
      updatedAt: Date.now(),
      isCleared: memoryIsCleared,
      records: memoryMasterRecords,
      wilayahList: memoryWilayahList,
      desaList: memoryDesaList,
      kartuTaniRecords: memoryKartuTaniRecords,
      ipubersRecords: memoryIpubersRecords,
      usersList: memoryUsersList,
      deletedUsernames: memoryDeletedUsernames,
    };
  }

  // 1. Check IndexedDB
  try {
    const idbSnap = await idbGet<SingleDatabaseSnapshot>(SINGLE_DB_IDB_KEY);
    if (idbSnap && idbSnap.v === 4 && (idbSnap.isCleared || idbSnap.petani?.rows?.length > 0)) {
      const unpacked = unpackSingleDatabaseSnapshot(idbSnap);
      updateMemoryState(unpacked);
      return unpacked;
    }
  } catch (err) {
    console.warn('IDB read warning:', err);
  }

  // 2. Hydrate from compiled master database (5.138 Petani, 267k Kartu Tani, etc.)
  const compiledSnap = getCompiledMasterDatabaseSnapshot();
  const unpacked = unpackSingleDatabaseSnapshot(compiledSnap);
  updateMemoryState(unpacked);

  // Persist to IndexedDB in background
  idbSet(SINGLE_DB_IDB_KEY, compiledSnap).catch(() => {});

  return unpacked;
}

function updateMemoryState(unpacked: UnpackedSingleDatabase): void {
  memoryMasterRecords = unpacked.records;
  memoryKartuTaniRecords = unpacked.kartuTaniRecords;
  memoryIpubersRecords = unpacked.ipubersRecords;
  memoryWilayahList = unpacked.wilayahList;
  memoryDesaList = unpacked.desaList;
  memoryUsersList = unpacked.usersList;
  memoryDeletedUsernames = unpacked.deletedUsernames;
  memoryIsCleared = unpacked.isCleared;
  memoryDbChecksum = unpacked.dbChecksum;
  isMemoryInitialized = true;
}

/**
 * Saves the entire application state into the Single Unified Local Database.
 */
export async function saveSingleDatabaseToDB(
  fullState: Partial<UnpackedSingleDatabase>
): Promise<string> {
  const records = fullState.records ?? memoryMasterRecords;
  const kartuTaniRecords = fullState.kartuTaniRecords ?? memoryKartuTaniRecords;
  const ipubersRecords = fullState.ipubersRecords ?? memoryIpubersRecords;
  const rawDesa = fullState.desaList ?? memoryDesaList;
  const desaList = enrichDesaFromRecords(rawDesa, records);
  const rawWilayah = fullState.wilayahList ?? memoryWilayahList;
  const wilayahList = enrichWilayahFromDatasets(rawWilayah, records, desaList, kartuTaniRecords, ipubersRecords);
  const usersList = fullState.usersList ?? memoryUsersList;
  const deletedUsernames = fullState.deletedUsernames ?? memoryDeletedUsernames;
  const isCleared = fullState.isCleared ?? (records.length === 0 && kartuTaniRecords.length === 0);

  const desa = packDesaCompact(desaList);
  const petani = packPetaniCompact(records);
  const kartuTani = packKartuTaniCompact(kartuTaniRecords);
  const ipubers = packIpubersCompact(ipubersRecords);

  const dbChecksum = computeUnifiedDbChecksum({
    isCleared,
    wilayahList,
    usersList,
    deletedUsernames,
    desaChecksum: computeCompactTableChecksum(desa),
    petaniChecksum: computeCompactTableChecksum(petani),
    kartuTaniChecksum: computeCompactTableChecksum(kartuTani),
    ipubersChecksum: computeCompactTableChecksum(ipubers),
  });

  const snapshot: SingleDatabaseSnapshot = {
    v: 4,
    dbChecksum,
    updatedAt: Date.now(),
    isCleared,
    wilayahList,
    usersList,
    deletedUsernames,
    desa,
    petani,
    kartuTani,
    ipubers,
  };

  // Update in-memory state
  updateMemoryState({
    dbChecksum,
    updatedAt: snapshot.updatedAt,
    isCleared,
    records,
    wilayahList,
    desaList,
    kartuTaniRecords,
    ipubersRecords,
    usersList,
    deletedUsernames,
  });

  // Save to IndexedDB
  await idbSet(SINGLE_DB_IDB_KEY, snapshot);

  // Sync to local server if running
  try {
    fetch('/api/single-db/commit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(snapshot),
    }).catch(() => {});
  } catch {}

  return dbChecksum;
}

export async function saveRawSingleDatabaseSnapshotToDB(
  snapshot: SingleDatabaseSnapshot,
  unpacked?: UnpackedSingleDatabase
): Promise<string> {
  const effectiveUnpacked = unpacked || unpackSingleDatabaseSnapshot(snapshot);
  updateMemoryState(effectiveUnpacked);
  await idbSet(SINGLE_DB_IDB_KEY, snapshot);

  try {
    fetch('/api/single-db/commit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(snapshot),
    }).catch(() => {});
  } catch {}

  return snapshot.dbChecksum;
}

export async function getRawSingleDatabaseSnapshotFromDB(): Promise<SingleDatabaseSnapshot> {
  const idbSnap = await idbGet<SingleDatabaseSnapshot>(SINGLE_DB_IDB_KEY);
  if (idbSnap && idbSnap.v === 4) return idbSnap;

  // Build snapshot from memory
  const desa = packDesaCompact(memoryDesaList);
  const petani = packPetaniCompact(memoryMasterRecords);
  const kartuTani = packKartuTaniCompact(memoryKartuTaniRecords);
  const ipubers = packIpubersCompact(memoryIpubersRecords);

  return {
    v: 4,
    dbChecksum: memoryDbChecksum,
    updatedAt: Date.now(),
    isCleared: memoryIsCleared,
    wilayahList: memoryWilayahList,
    usersList: memoryUsersList,
    deletedUsernames: memoryDeletedUsernames,
    desa,
    petani,
    kartuTani,
    ipubers,
  };
}

/**
 * Exports the entire 1 Single JSON Database as a downloadable file.
 */
export async function exportSingleDatabaseToFile(
  filename = 'si_pupuk_db.json'
): Promise<void> {
  const snapshot = await getRawSingleDatabaseSnapshotFromDB();
  const serialized = JSON.stringify(snapshot, null, 2);
  const blob = new Blob([serialized], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.json') ? filename : `${filename}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Imports and restores the database from a JSON file / string.
 */
export async function importSingleDatabaseFromFile(
  fileOrJson: File | string
): Promise<{ ok: boolean; counts: { petani: number; kt: number; ip: number; wil: number; desa: number } }> {
  let rawJson = '';
  if (typeof fileOrJson === 'string') {
    rawJson = fileOrJson;
  } else {
    rawJson = await fileOrJson.text();
  }

  const parsed = JSON.parse(rawJson);
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Berkas JSON tidak valid.');
  }

  let unpacked: UnpackedSingleDatabase;
  if (parsed.v === 4 && parsed.petani) {
    unpacked = unpackSingleDatabaseSnapshot(parsed);
  } else {
    // Legacy full backup format
    const records = Array.isArray(parsed.records) ? parsed.records : Array.isArray(parsed) ? parsed : [];
    const desaList = Array.isArray(parsed.desaList) ? parsed.desaList : [];
    const kartuTaniRecords = Array.isArray(parsed.kartuTaniRecords) ? parsed.kartuTaniRecords : [];
    const ipubersRecords = Array.isArray(parsed.ipubersRecords) ? parsed.ipubersRecords : [];
    const wilayahList = Array.isArray(parsed.wilayahList) ? parsed.wilayahList : [];
    const usersList = Array.isArray(parsed.usersList) ? parsed.usersList : Array.isArray(parsed.users) ? parsed.users : [];
    const deletedUsernames = Array.isArray(parsed.deletedUsernames) ? parsed.deletedUsernames : [];

    unpacked = {
      dbChecksum: `custom_${Date.now()}`,
      updatedAt: Date.now(),
      isCleared: false,
      records,
      wilayahList: enrichWilayahFromDatasets(wilayahList, records, desaList, kartuTaniRecords, ipubersRecords),
      desaList: enrichDesaFromRecords(desaList, records),
      kartuTaniRecords,
      ipubersRecords,
      usersList,
      deletedUsernames,
    };
  }

  await saveSingleDatabaseToDB(unpacked);

  return {
    ok: true,
    counts: {
      petani: unpacked.records.length,
      kt: unpacked.kartuTaniRecords.length,
      ip: unpacked.ipubersRecords.length,
      wil: unpacked.wilayahList.length,
      desa: unpacked.desaList.length,
    },
  };
}

/**
 * Resets the local database to the compiled default master state (5,138 Petani, 267k Kartu Tani).
 */
export async function resetDatabaseToCompiledMaster(): Promise<UnpackedSingleDatabase> {
  const compiledSnap = getCompiledMasterDatabaseSnapshot();
  const unpacked = unpackSingleDatabaseSnapshot(compiledSnap);
  await saveSingleDatabaseToDB(unpacked);
  return unpacked;
}

/**
 * Clears the database in Local Storage / IndexedDB.
 */
export async function clearSingleDatabaseFromDB(): Promise<void> {
  await saveSingleDatabaseToDB({
    records: [],
    kartuTaniRecords: [],
    ipubersRecords: [],
    desaList: [],
    wilayahList: [],
    isCleared: true,
  });
}

// Module compatibility wrappers
export async function saveMasterRecordsToDB(records: PetaniRecord[]): Promise<void> {
  await saveSingleDatabaseToDB({ records, isCleared: records.length === 0 });
}

export async function loadMasterRecordsFromDB(): Promise<PetaniRecord[]> {
  const db = await loadSingleDatabaseFromDB();
  return db.records;
}

export async function clearMasterRecordsFromDB(): Promise<void> {
  await saveSingleDatabaseToDB({ records: [] });
}

export async function saveKartuTaniToDB(kartuTaniRecords: TransaksiKartuTani[]): Promise<void> {
  await saveSingleDatabaseToDB({ kartuTaniRecords });
}

export async function loadKartuTaniFromDB(): Promise<TransaksiKartuTani[]> {
  const db = await loadSingleDatabaseFromDB();
  return db.kartuTaniRecords;
}

export async function saveIpubersToDB(ipubersRecords: TransaksiIpubers[]): Promise<void> {
  await saveSingleDatabaseToDB({ ipubersRecords });
}

export async function loadIpubersFromDB(): Promise<TransaksiIpubers[]> {
  const db = await loadSingleDatabaseFromDB();
  return db.ipubersRecords;
}

export async function saveWilayahToDB(wilayahList: RegisteredWilayah[]): Promise<void> {
  await saveSingleDatabaseToDB({ wilayahList });
}

export async function loadWilayahFromDB(): Promise<RegisteredWilayah[]> {
  const db = await loadSingleDatabaseFromDB();
  return db.wilayahList;
}

export async function saveDesaToDB(desaList: RegisteredDesa[]): Promise<void> {
  await saveSingleDatabaseToDB({ desaList });
}

export async function loadDesaFromDB(): Promise<RegisteredDesa[]> {
  const db = await loadSingleDatabaseFromDB();
  return db.desaList;
}

export async function saveUsersToDB(usersList: UserAccount[]): Promise<void> {
  await saveSingleDatabaseToDB({ usersList });
}

export async function loadUsersFromDB(): Promise<UserAccount[]> {
  const db = await loadSingleDatabaseFromDB();
  return db.usersList;
}
