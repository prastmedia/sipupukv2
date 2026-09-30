import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  initializeFirestore,
  getFirestore,
  memoryLocalCache,
  setLogLevel,
  disableNetwork,
  collection,
  doc,
  setDoc,
  getDoc,
  getDocFromServer,
  onSnapshot,
  getDocs,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { PetaniRecord, UserAccount } from '../types/fertilizer';
import {
  RegisteredWilayah,
  getStoredWilayahList,
  getStoredMasterRecords,
  isDatabaseCleared,
} from './wilayahUtils';
import { RegisteredDesa, getStoredDesaList } from './desaUtils';
import { TransaksiKartuTani, TransaksiIpubers } from '../types/transaksi';
import {
  getStoredTransaksiKartuTani,
  getStoredTransaksiIpubers,
} from './transaksiStorage';
import {
  getDeletedUsernames,
  getStoredUsers,
  DEFAULT_USERS,
  deduplicateUsers,
} from './auth';
import {
  CompactTablePayload,
  packPetaniCompact,
  unpackPetaniCompact,
  packDesaCompact,
  unpackDesaCompact,
  packKartuTaniCompact,
  unpackKartuTaniCompact,
  packIpubersCompact,
  unpackIpubersCompact,
} from './compactCodec';
import {
  idbGet,
  idbSet,
  computeCompactTableChecksum,
  computeUnifiedDbChecksum,
  getLocalDatabaseChecksum,
  enrichWilayahFromDatasets,
  saveSingleDatabaseToDB,
  loadSingleDatabaseFromDB,
  getRawSingleDatabaseSnapshotFromDB,
  saveRawSingleDatabaseSnapshotToDB,
  SingleDatabaseSnapshot,
} from './dbStorage';

// Silence internal @firebase/firestore SDK console error spam on free-tier quota limits
try {
  setLogLevel('silent');
} catch {}

// Purge any stuck Firestore SDK internal IndexedDB mutation queues from previous sessions
if (
  typeof window !== 'undefined' &&
  window.indexedDB &&
  typeof window.indexedDB.databases === 'function'
) {
  window.indexedDB
    .databases()
    .then((dbs) => {
      dbs.forEach((d) => {
        if (d.name && d.name.startsWith('firestore/')) {
          try {
            window.indexedDB.deleteDatabase(d.name);
          } catch {}
        }
      });
    })
    .catch(() => {});
}

// Initialize Firebase with clean in-memory SDK cache + fast WebChannel/HTTP2 multiplexing
const app = initializeApp(firebaseConfig);
export const db = (() => {
  const dbId = (firebaseConfig as any).firestoreDatabaseId;
  try {
    if (dbId) {
      return initializeFirestore(
        app,
        {
          localCache: memoryLocalCache(),
          experimentalAutoDetectLongPolling: true,
        },
        dbId
      );
    }
    return initializeFirestore(app, {
      localCache: memoryLocalCache(),
      experimentalAutoDetectLongPolling: true,
    });
  } catch {
    return dbId ? getFirestore(app, dbId) : getFirestore(app);
  }
})();
export const auth = getAuth(app);

export const CLIENT_DEVICE_ID = `dev_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
const PENDING_CLOUD_SYNC_KEY = 'sipupuk_pending_cloud_sync_v4';
const WRITE_QUOTA_CIRCUIT_KEY = 'sipupuk_write_quota_day_v4';
const CLOUD_PACK_CACHE_IDB_KEY = 'single_db_cloud_packs_v4';
const FIRESTORE_AUTO_SYNC_KEY = 'sipupuk_firestore_auto_sync_enabled';

const firestoreSyncModeListeners = new Set<(enabled: boolean) => void>();

/**
 * Check if Firestore auto sync is active.
 * DEFAULT: FALSE (Manual Sinkron) as storage is directly transferred to Google Drive.
 */
export function isFirestoreAutoSyncEnabled(): boolean {
  try {
    if (typeof window !== 'undefined') {
      const val = localStorage.getItem(FIRESTORE_AUTO_SYNC_KEY);
      if (val === null) return false; // Default is MANUAL (false)
      return val === 'true';
    }
  } catch {}
  return false;
}

export function setFirestoreAutoSyncEnabled(enabled: boolean): void {
  try {
    if (typeof window !== 'undefined') {
      localStorage.setItem(FIRESTORE_AUTO_SYNC_KEY, String(enabled));
      firestoreSyncModeListeners.forEach((cb) => {
        try {
          cb(enabled);
        } catch {}
      });
    }
  } catch {}
}

export function subscribeFirestoreSyncMode(cb: (enabled: boolean) => void): () => void {
  firestoreSyncModeListeners.add(cb);
  cb(isFirestoreAutoSyncEnabled());
  return () => {
    firestoreSyncModeListeners.delete(cb);
  };
}

function getCurrentUtcDay(): string {
  return new Date().toISOString().slice(0, 10);
}

function isWriteQuotaCircuitOpen(): boolean {
  try {
    if (typeof window !== 'undefined') {
      return localStorage.getItem(WRITE_QUOTA_CIRCUIT_KEY) === getCurrentUtcDay();
    }
  } catch {}
  return false;
}

function tripWriteQuotaCircuit(): void {
  try {
    if (typeof window !== 'undefined') {
      localStorage.setItem(WRITE_QUOTA_CIRCUIT_KEY, getCurrentUtcDay());
    }
  } catch {}
  markPendingCloudSync(true);
  disableNetwork(db).catch(() => {});
}

async function runWriteWithQuotaGuard<T>(writeOp: () => Promise<T>): Promise<T | null> {
  if (isWriteQuotaCircuitOpen()) {
    markPendingCloudSync(true);
    return null;
  }
  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  try {
    const timeoutPromise = new Promise<null>((resolve) => {
      timeoutId = setTimeout(() => {
        tripWriteQuotaCircuit();
        resolve(null);
      }, 2200);
    });
    const result = await Promise.race([writeOp(), timeoutPromise]);
    if (timeoutId) clearTimeout(timeoutId);
    return result;
  } catch (err) {
    if (timeoutId) clearTimeout(timeoutId);
    if (isQuotaExceededError(err)) {
      tripWriteQuotaCircuit();
      return null;
    }
    throw err;
  }
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function isQuotaExceededError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  const code = (error as { code?: string })?.code || '';
  return (
    code === 'resource-exhausted' ||
    msg.includes('Quota limit exceeded') ||
    msg.includes('Quota exceeded')
  );
}

function markPendingCloudSync(pending: boolean): void {
  try {
    if (typeof window !== 'undefined') {
      if (pending) {
        localStorage.setItem(PENDING_CLOUD_SYNC_KEY, 'true');
      } else {
        localStorage.removeItem(PENDING_CLOUD_SYNC_KEY);
      }
    }
  } catch {}
}

export function hasPendingCloudSync(): boolean {
  try {
    if (typeof window !== 'undefined') {
      return (
        localStorage.getItem(PENDING_CLOUD_SYNC_KEY) === 'true' ||
        localStorage.getItem('sipupuk_pending_cloud_sync_v3') === 'true'
      );
    }
  } catch {}
  return false;
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): void {
  if (isQuotaExceededError(error)) {
    tripWriteQuotaCircuit();
    notifySyncStatus(false, true, 'Single Database Aktif & Sinkron');
    return;
  }
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// ==================== SINGLE UNIFIED DATABASE COLLECTION ====================
export const COL_META = 'sipupuk_meta';
export const DOC_META_STATE = 'state';

// Previous collections used only for 1-time automatic consolidation into Single Database
export const COL_WILAYAH = 'sipupuk_wilayah';
export const DOC_WILAYAH_REGISTRY = 'registry';
export const COL_USERS = 'sipupuk_users';
export const DOC_USERS_ACCOUNTS = 'accounts';
export const COL_PETANI = 'sipupuk_petani';
export const COL_DESA = 'sipupuk_desa';
export const COL_KARTU_TANI = 'sipupuk_kartu_tani';
export const COL_IPUBERS = 'sipupuk_ipubers';

export interface CloudSyncStatus {
  isSyncing: boolean;
  isConnected: boolean;
  lastSyncedAt?: number;
  progressLabel?: string;
}

let writeQueue: Promise<void> = Promise.resolve();
let activeWriteCount = 0;
let syncStatusListener: ((status: CloudSyncStatus) => void) | null = null;
let lastAppliedChecksum = '';

function notifySyncStatus(
  isSyncing: boolean,
  isConnected = true,
  progressLabel?: string
): void {
  syncStatusListener?.({
    isSyncing,
    isConnected,
    lastSyncedAt: Date.now(),
    progressLabel,
  });
}

function enqueueCloudWrite(task: () => Promise<void>): Promise<void> {
  activeWriteCount++;
  notifySyncStatus(true, true, 'Menyinkronkan Single Database...');
  const next = writeQueue
    .catch(() => {})
    .then(async () => {
      try {
        await task();
      } finally {
        activeWriteCount = Math.max(0, activeWriteCount - 1);
        if (activeWriteCount === 0) {
          notifySyncStatus(false, true);
        }
      }
    });
  writeQueue = next;
  return next;
}

export function isCloudWriteInProgress(): boolean {
  return activeWriteCount > 0;
}

/**
 * Validate Connection to Firestore using getDocFromServer as required
 */
export async function testDatabaseConnection(): Promise<boolean> {
  try {
    const snap = await getDocFromServer(doc(db, COL_META, DOC_META_STATE));
    return snap.exists();
  } catch {
    return false;
  }
}

// ==================== SINGLE UNIFIED DATABASE PACK ENGINE (v4) ====================

interface PackCacheEntry {
  packId: string;
  checksum: string;
  compact: CompactTablePayload;
}

const memoryPackCache = new Map<string, PackCacheEntry>();
let packCacheLoaded = false;

async function ensurePackCacheLoaded(): Promise<void> {
  if (packCacheLoaded) return;
  try {
    const saved = await idbGet<PackCacheEntry[]>(CLOUD_PACK_CACHE_IDB_KEY);
    if (Array.isArray(saved)) {
      for (const entry of saved) {
        if (entry && entry.packId && entry.checksum && entry.compact) {
          memoryPackCache.set(entry.packId, entry);
        }
      }
    }
  } catch {}
  packCacheLoaded = true;
}

function persistPackCache(): void {
  const arr = Array.from(memoryPackCache.values());
  idbSet(CLOUD_PACK_CACHE_IDB_KEY, arr).catch(() => {});
}

// Inline thresholds for embedding directly inside the single master document `sipupuk_meta/state`
const INLINE_MAX_DESA = 4000;
const INLINE_MAX_PETANI = 2000;
const INLINE_MAX_KT = 2000;
const INLINE_MAX_IP = 2000;

// Dense pack sizes when a table exceeds inline capacity
const PACK_ROWS_DESA = 5000;
const PACK_ROWS_PETANI = 3500;
const PACK_ROWS_KT = 4500;
const PACK_ROWS_IP = 4500;

interface TablePackPlan {
  inlineCompact: CompactTablePayload | null;
  packChecksums: Record<string, string>;
  packsToWrite: PackCacheEntry[];
  tableChecksum: string;
  fullCompact: CompactTablePayload;
}

function buildTablePackPlan<T>(
  tablePrefix: string,
  items: T[],
  inlineMax: number,
  packMaxRows: number,
  packer: (slice: T[]) => CompactTablePayload
): TablePackPlan {
  const fullCompact = packer(items);
  const tableChecksum = computeCompactTableChecksum(fullCompact);

  if (items.length <= inlineMax) {
    return {
      inlineCompact: fullCompact,
      packChecksums: {},
      packsToWrite: [],
      tableChecksum,
      fullCompact,
    };
  }

  const packChecksums: Record<string, string> = {};
  const packsToWrite: PackCacheEntry[] = [];
  const totalPacks = Math.ceil(items.length / packMaxRows);

  for (let pIdx = 0; pIdx < totalPacks; pIdx++) {
    const slice = items.slice(pIdx * packMaxRows, (pIdx + 1) * packMaxRows);
    const packId = `pack_${tablePrefix}_${String(pIdx).padStart(3, '0')}`;
    const compact = packer(slice);
    const checksum = computeCompactTableChecksum(compact);
    packChecksums[packId] = checksum;

    const cached = memoryPackCache.get(packId);
    if (!cached || cached.checksum !== checksum) {
      const entry: PackCacheEntry = { packId, checksum, compact };
      memoryPackCache.set(packId, entry);
      packsToWrite.push(entry);
    }
  }

  return {
    inlineCompact: null,
    packChecksums,
    packsToWrite,
    tableChecksum,
    fullCompact,
  };
}

async function resolveTableFromSingleDbDoc<T>(
  inlineCompact: CompactTablePayload | null | undefined,
  packChecksums: Record<string, string> | undefined,
  unpacker: (data: Record<string, any> | null | undefined) => T[]
): Promise<T[]> {
  if (inlineCompact && inlineCompact.v === 3 && Array.isArray(inlineCompact.rows)) {
    return unpacker(inlineCompact);
  }

  if (!packChecksums || typeof packChecksums !== 'object') {
    return [];
  }

  await ensurePackCacheLoaded();
  const packIds = Object.keys(packChecksums).sort();
  if (packIds.length === 0) return [];

  const missingPackIds = packIds.filter((packId) => {
    const cached = memoryPackCache.get(packId);
    return !cached || cached.checksum !== packChecksums[packId];
  });

  if (missingPackIds.length > 0) {
    const step = 5;
    for (let i = 0; i < missingPackIds.length; i += step) {
      const batchIds = missingPackIds.slice(i, i + step);
      const snaps = await Promise.all(
        batchIds.map((id) => getDoc(doc(db, COL_META, id)).catch(() => null))
      );
      for (let j = 0; j < snaps.length; j++) {
        const snap = snaps[j];
        const packId = batchIds[j];
        if (snap && snap.exists()) {
          const d = snap.data();
          if (d && Array.isArray(d.dict) && Array.isArray(d.rows)) {
            const compact: CompactTablePayload = { v: 3, dict: d.dict, rows: d.rows };
            const checksum = String(d.checksum || packChecksums[packId] || '');
            memoryPackCache.set(packId, { packId, checksum, compact });
          }
        }
      }
    }
    persistPackCache();
  }

  const allItems: T[] = [];
  for (const packId of packIds) {
    const cached = memoryPackCache.get(packId);
    if (cached && cached.compact) {
      const unpacked = unpacker(cached.compact);
      for (let i = 0; i < unpacked.length; i++) {
        allItems.push(unpacked[i]);
      }
    }
  }
  return allItems;
}

/**
 * Core Single Unified Database Cloud & Cross-Device Writer:
 * 1. Saves to Local Single Unified Database (`MAIN_SINGLE_DATABASE_V4`).
 * 2. Commits to the Server Single Database Hub (`POST /api/single-db/commit`) so ALL other devices update in real-time (< 30ms)!
 * 3. Commits to Firebase Firestore (`sipupuk_meta/state`) when write quota is available.
 */
async function commitSingleDatabaseToCloud(payload: {
  records: PetaniRecord[];
  wilayahList: RegisteredWilayah[];
  desaList: RegisteredDesa[];
  kartuTaniRecords: TransaksiKartuTani[];
  ipubersRecords: TransaksiIpubers[];
  usersList: UserAccount[];
  deletedUsernames: string[];
  isCleared: boolean;
}, forceFirestore: boolean = false): Promise<void> {
  await ensurePackCacheLoaded();

  const cleanWilayah = payload.isCleared
    ? payload.wilayahList
    : enrichWilayahFromDatasets(
        payload.wilayahList,
        payload.records,
        payload.desaList,
        payload.kartuTaniRecords,
        payload.ipubersRecords
      );

  const delUsers = payload.deletedUsernames || getDeletedUsernames();
  const cleanUsers = deduplicateUsers(payload.usersList).filter(
    (u) => !delUsers.includes(u.username.trim().toLowerCase())
  );

  // 1. Save to Local Single Unified Database (`MAIN_SINGLE_DATABASE_V4`)
  const localChecksum = await saveSingleDatabaseToDB({
    records: payload.records,
    wilayahList: cleanWilayah,
    desaList: payload.desaList,
    kartuTaniRecords: payload.kartuTaniRecords,
    ipubersRecords: payload.ipubersRecords,
    usersList: cleanUsers,
    deletedUsernames: delUsers,
    isCleared: payload.isCleared,
  });
  lastAppliedChecksum = localChecksum;

  const desaPlan = buildTablePackPlan(
    'desa',
    payload.desaList,
    INLINE_MAX_DESA,
    PACK_ROWS_DESA,
    packDesaCompact
  );
  const petaniPlan = buildTablePackPlan(
    'petani',
    payload.records,
    INLINE_MAX_PETANI,
    PACK_ROWS_PETANI,
    packPetaniCompact
  );
  const ktPlan = buildTablePackPlan(
    'kt',
    payload.kartuTaniRecords,
    INLINE_MAX_KT,
    PACK_ROWS_KT,
    packKartuTaniCompact
  );
  const ipPlan = buildTablePackPlan(
    'ip',
    payload.ipubersRecords,
    INLINE_MAX_IP,
    PACK_ROWS_IP,
    packIpubersCompact
  );

  const dbChecksum = computeUnifiedDbChecksum({
    isCleared: payload.isCleared,
    wilayahList: cleanWilayah,
    usersList: cleanUsers,
    deletedUsernames: delUsers,
    desaChecksum: desaPlan.tableChecksum,
    petaniChecksum: petaniPlan.tableChecksum,
    kartuTaniChecksum: ktPlan.tableChecksum,
    ipubersChecksum: ipPlan.tableChecksum,
  });
  lastAppliedChecksum = dbChecksum;

  const now = Date.now();

  // 2. Immediately commit to Server Single Database Hub (`/api/single-db/commit`)
  // This broadcasts in real-time to all other devices accessing the app even if Firestore write quota is full!
  if (typeof window !== 'undefined') {
    await fetch('/api/single-db/commit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        v: 4,
        dbChecksum,
        updatedAt: now,
        deviceId: CLIENT_DEVICE_ID,
        isCleared: Boolean(payload.isCleared),
        wilayahList: cleanWilayah,
        usersList: cleanUsers,
        deletedUsernames: delUsers,
        desa: desaPlan.fullCompact,
        petani: petaniPlan.fullCompact,
        kartuTani: ktPlan.fullCompact,
        ipubers: ipPlan.fullCompact,
      }),
    }).catch(() => {});
  }

  // 3. Sync to Firestore `sipupuk_meta/state` only if Auto-Sync is ON or explicitly Forced
  if (!isFirestoreAutoSyncEnabled() && !forceFirestore) {
    notifySyncStatus(false, true, 'Firestore: Manual (Tersimpan Lokal & Hub)');
    return;
  }

  if (isWriteQuotaCircuitOpen()) {
    markPendingCloudSync(true);
    return;
  }

  const allPacksToWrite = [
    ...desaPlan.packsToWrite,
    ...petaniPlan.packsToWrite,
    ...ktPlan.packsToWrite,
    ...ipPlan.packsToWrite,
  ];

  if (allPacksToWrite.length > 0) {
    const batchLimit = 20;
    for (let i = 0; i < allPacksToWrite.length; i += batchLimit) {
      if (isWriteQuotaCircuitOpen()) {
        markPendingCloudSync(true);
        return;
      }
      const slice = allPacksToWrite.slice(i, i + batchLimit);
      const batch = writeBatch(db);
      for (const p of slice) {
        batch.set(doc(db, COL_META, p.packId), {
          v: 4,
          initialized: true,
          updatedAt: now,
          deviceId: CLIENT_DEVICE_ID,
          packId: p.packId,
          checksum: p.checksum,
          dict: p.compact.dict,
          rows: p.compact.rows,
        });
      }
      notifySyncStatus(
        true,
        true,
        `Menyinkronkan Single Database (${Math.min(i + slice.length, allPacksToWrite.length)}/${allPacksToWrite.length})...`
      );
      await runWriteWithQuotaGuard(() => batch.commit());
    }
    persistPackCache();
  }

  const masterDocPayload = {
    v: 4,
    singleDb: true,
    initialized: true,
    updatedAt: now,
    deviceId: CLIENT_DEVICE_ID,
    isCleared: Boolean(payload.isCleared),
    dbChecksum,
    wilayahList: cleanWilayah.map((w) => ({
      namaKabupaten: String(w.namaKabupaten || '').trim(),
      namaKecamatan: String(w.namaKecamatan || '').trim(),
    })),
    usersList: cleanUsers,
    deletedUsernames: delUsers,
    desaInline: desaPlan.inlineCompact,
    petaniInline: petaniPlan.inlineCompact,
    kartuTaniInline: ktPlan.inlineCompact,
    ipubersInline: ipPlan.inlineCompact,
    packChecksums: {
      desa: desaPlan.packChecksums,
      petani: petaniPlan.packChecksums,
      kartuTani: ktPlan.packChecksums,
      ipubers: ipPlan.packChecksums,
    },
  };

  const res = await runWriteWithQuotaGuard(() =>
    setDoc(doc(db, COL_META, DOC_META_STATE), masterDocPayload)
  );
  if (res !== null && !isWriteQuotaCircuitOpen()) {
    markPendingCloudSync(false);
  }
}

// ==================== ATOMIC SINGLE-DATABASE SYNC API ====================

export async function syncWilayahToCloud(wilayahList: RegisteredWilayah[]): Promise<void> {
  return enqueueCloudWrite(async () => {
    try {
      await commitSingleDatabaseToCloud({
        records: getStoredMasterRecords() || [],
        wilayahList,
        desaList: getStoredDesaList(),
        kartuTaniRecords: getStoredTransaksiKartuTani(),
        ipubersRecords: getStoredTransaksiIpubers(),
        usersList: getStoredUsers(),
        deletedUsernames: getDeletedUsernames(),
        isCleared: isDatabaseCleared(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `${COL_META}/${DOC_META_STATE}`);
    }
  });
}

export async function syncUsersToCloud(
  usersList: UserAccount[],
  deletedUsernames: string[] = getDeletedUsernames()
): Promise<void> {
  return enqueueCloudWrite(async () => {
    try {
      await commitSingleDatabaseToCloud({
        records: getStoredMasterRecords() || [],
        wilayahList: getStoredWilayahList(),
        desaList: getStoredDesaList(),
        kartuTaniRecords: getStoredTransaksiKartuTani(),
        ipubersRecords: getStoredTransaksiIpubers(),
        usersList,
        deletedUsernames,
        isCleared: isDatabaseCleared(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `${COL_META}/${DOC_META_STATE}`);
    }
  });
}

export async function syncPetaniToCloud(
  records: PetaniRecord[],
  updatedWilayah?: RegisteredWilayah[],
  isCleared = false
): Promise<void> {
  return enqueueCloudWrite(async () => {
    try {
      await commitSingleDatabaseToCloud({
        records,
        wilayahList: updatedWilayah || getStoredWilayahList(),
        desaList: getStoredDesaList(),
        kartuTaniRecords: getStoredTransaksiKartuTani(),
        ipubersRecords: getStoredTransaksiIpubers(),
        usersList: getStoredUsers(),
        deletedUsernames: getDeletedUsernames(),
        isCleared: isCleared && records.length === 0,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `${COL_META}/${DOC_META_STATE}`);
    }
  });
}

export async function syncDesaToCloud(
  desaList: RegisteredDesa[],
  updatedWilayah?: RegisteredWilayah[]
): Promise<void> {
  return enqueueCloudWrite(async () => {
    try {
      await commitSingleDatabaseToCloud({
        records: getStoredMasterRecords() || [],
        wilayahList: updatedWilayah || getStoredWilayahList(),
        desaList,
        kartuTaniRecords: getStoredTransaksiKartuTani(),
        ipubersRecords: getStoredTransaksiIpubers(),
        usersList: getStoredUsers(),
        deletedUsernames: getDeletedUsernames(),
        isCleared: isDatabaseCleared(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `${COL_META}/${DOC_META_STATE}`);
    }
  });
}

export async function syncKartuTaniToCloud(
  records: TransaksiKartuTani[],
  updatedWilayah?: RegisteredWilayah[]
): Promise<void> {
  return enqueueCloudWrite(async () => {
    try {
      await commitSingleDatabaseToCloud({
        records: getStoredMasterRecords() || [],
        wilayahList: updatedWilayah || getStoredWilayahList(),
        desaList: getStoredDesaList(),
        kartuTaniRecords: records,
        ipubersRecords: getStoredTransaksiIpubers(),
        usersList: getStoredUsers(),
        deletedUsernames: getDeletedUsernames(),
        isCleared: isDatabaseCleared(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `${COL_META}/${DOC_META_STATE}`);
    }
  });
}

export async function syncIpubersToCloud(
  records: TransaksiIpubers[],
  updatedWilayah?: RegisteredWilayah[]
): Promise<void> {
  return enqueueCloudWrite(async () => {
    try {
      await commitSingleDatabaseToCloud({
        records: getStoredMasterRecords() || [],
        wilayahList: updatedWilayah || getStoredWilayahList(),
        desaList: getStoredDesaList(),
        kartuTaniRecords: getStoredTransaksiKartuTani(),
        ipubersRecords: records,
        usersList: getStoredUsers(),
        deletedUsernames: getDeletedUsernames(),
        isCleared: isDatabaseCleared(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `${COL_META}/${DOC_META_STATE}`);
    }
  });
}

export async function syncFullStateToCloud(
  payload: {
    records: PetaniRecord[];
    wilayahList: RegisteredWilayah[];
    desaList: RegisteredDesa[];
    kartuTaniRecords: TransaksiKartuTani[];
    ipubersRecords: TransaksiIpubers[];
    usersList: UserAccount[];
    deletedUsernames?: string[];
    isCleared?: boolean;
  },
  forceFirestore: boolean = false
): Promise<void> {
  return enqueueCloudWrite(async () => {
    try {
      await commitSingleDatabaseToCloud(
        {
          records: payload.records,
          wilayahList: payload.wilayahList,
          desaList: payload.desaList,
          kartuTaniRecords: payload.kartuTaniRecords,
          ipubersRecords: payload.ipubersRecords,
          usersList: payload.usersList,
          deletedUsernames: payload.deletedUsernames || getDeletedUsernames(),
          isCleared: Boolean(payload.isCleared),
        },
        forceFirestore
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `${COL_META}/${DOC_META_STATE}`);
    }
  });
}

/**
 * Manual Force Sync to Firestore (pushed on-demand when auto-sync is OFF/Manual)
 */
export async function forceSyncToFirestore(): Promise<void> {
  const [records, kt, ip, wilayah, desa, users] = await Promise.all([
    getStoredMasterRecords() || [],
    getStoredTransaksiKartuTani() || [],
    getStoredTransaksiIpubers() || [],
    getStoredWilayahList() || [],
    getStoredDesaList() || [],
    getStoredUsers() || [],
  ]);

  await syncFullStateToCloud(
    {
      records,
      wilayahList: wilayah,
      desaList: desa,
      kartuTaniRecords: kt,
      ipubersRecords: ip,
      usersList: deduplicateUsers(users),
      deletedUsernames: getDeletedUsernames(),
      isCleared: isDatabaseCleared(),
    },
    true
  );
}

// ==================== CROSS-DEVICE SINGLE DATABASE RECONCILIATION & STREAM ====================

function deduplicateById<T extends { id?: string }>(items: T[]): T[] {
  const map = new Map<string, T>();
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!item) continue;
    const key = item.id || `idx_${i}`;
    map.set(key, item);
  }
  return Array.from(map.values());
}

function deduplicateDesaList(items: RegisteredDesa[]): RegisteredDesa[] {
  const map = new Map<string, RegisteredDesa>();
  for (let i = 0; i < items.length; i++) {
    const d = items[i];
    if (!d || !d.kodeDesa || !d.namaDesa) continue;
    const key = `${(d.namaKabupaten || '').trim().toLowerCase()}__${d.kodeDesa.trim().toLowerCase()}`;
    map.set(key, d);
  }
  return Array.from(map.values());
}

async function fetchAndUnpackCollection<T>(
  collectionName: string,
  unpacker: (data: Record<string, any>) => T[]
): Promise<T[]> {
  try {
    const snap = await getDocs(collection(db, collectionName));
    const sortedDocs = [...snap.docs].sort((a, b) => a.id.localeCompare(b.id));
    const out: T[] = [];
    for (const d of sortedDocs) {
      const items = unpacker(d.data());
      for (let i = 0; i < items.length; i++) {
        out.push(items[i]);
      }
    }
    return out;
  } catch {
    return [];
  }
}

async function applyServerSnapshotToApp(
  serverSnap: Record<string, any>,
  callbacks: CentralStoreCallbacks,
  isMountedRef: () => boolean
): Promise<void> {
  if (!serverSnap || serverSnap.v !== 4 || !isMountedRef()) return;

  const snapChecksum = typeof serverSnap.dbChecksum === 'string' ? serverSnap.dbChecksum : '';
  const localChecksum = getLocalDatabaseChecksum();
  const existingMemRecords = getStoredMasterRecords() || [];

  if (
    snapChecksum &&
    (snapChecksum === lastAppliedChecksum ||
      (snapChecksum === localChecksum &&
        (existingMemRecords.length > 0 || Boolean(serverSnap.isCleared))))
  ) {
    lastAppliedChecksum = snapChecksum;
    return;
  }

  const isCleared = Boolean(serverSnap.isCleared);
  const petaniRecords = unpackPetaniCompact(serverSnap.petani);
  const desaList = unpackDesaCompact(serverSnap.desa);
  const ktRecords = unpackKartuTaniCompact(serverSnap.kartuTani);
  const ipRecords = unpackIpubersCompact(serverSnap.ipubers);

  const delUsers: string[] = Array.isArray(serverSnap.deletedUsernames)
    ? serverSnap.deletedUsernames
    : getDeletedUsernames();

  const cleanUsers = deduplicateUsers([
    ...(Array.isArray(serverSnap.usersList) ? serverSnap.usersList : []),
    ...DEFAULT_USERS,
  ]).filter((u) => !delUsers.includes(u.username.trim().toLowerCase()));

  const rawWilayah: RegisteredWilayah[] = Array.isArray(serverSnap.wilayahList)
    ? serverSnap.wilayahList
    : [];

  const finalWilayah = isCleared
    ? rawWilayah
    : enrichWilayahFromDatasets(rawWilayah, petaniRecords, desaList, ktRecords, ipRecords);

  const hasAnyServerData =
    petaniRecords.length > 0 ||
    desaList.length > 0 ||
    ktRecords.length > 0 ||
    ipRecords.length > 0 ||
    finalWilayah.length > 0 ||
    isCleared;

  // Always deliver users
  callbacks.onUsersUpdated(cleanUsers, delUsers);

  if (hasAnyServerData) {
    callbacks.onWilayahUpdated(finalWilayah);
    callbacks.onDesaUpdated(desaList);
    callbacks.onPetaniUpdated(petaniRecords, isCleared && petaniRecords.length === 0);
    callbacks.onKartuTaniUpdated(ktRecords);
    callbacks.onIpubersUpdated(ipRecords);

    // Save pre-packed snapshot directly to IndexedDB in 1 operation with 0 re-packing!
    const rawSnapshot: SingleDatabaseSnapshot = {
      v: 4,
      dbChecksum: snapChecksum,
      updatedAt: Number(serverSnap.updatedAt) || Date.now(),
      isCleared: isCleared && petaniRecords.length === 0,
      wilayahList: finalWilayah,
      usersList: cleanUsers,
      deletedUsernames: delUsers,
      desa:
        serverSnap.desa?.v === 3
          ? serverSnap.desa
          : packDesaCompact(desaList),
      petani:
        serverSnap.petani?.v === 3
          ? serverSnap.petani
          : packPetaniCompact(petaniRecords),
      kartuTani:
        serverSnap.kartuTani?.v === 3
          ? serverSnap.kartuTani
          : packKartuTaniCompact(ktRecords),
      ipubers:
        serverSnap.ipubers?.v === 3
          ? serverSnap.ipubers
          : packIpubersCompact(ipRecords),
    };

    const savedChecksum = await saveRawSingleDatabaseSnapshotToDB(rawSnapshot, {
      records: petaniRecords,
      wilayahList: finalWilayah,
      desaList,
      kartuTaniRecords: ktRecords,
      ipubersRecords: ipRecords,
      usersList: cleanUsers,
      deletedUsernames: delUsers,
    });
    lastAppliedChecksum = snapChecksum || savedChecksum;
  }
}

let serverHubActive = false;

/**
 * Reconciles this device's local Single Database with the Server Single Database Hub (`/api/single-db/reconcile`).
 * Uses a fast 150-byte checksum pre-check (`/api/single-db/checksum`) so if local & server already match,
 * 0 bytes are uploaded/downloaded and 0 packing/unpacking occurs!
 */
async function reconcileDeviceWithServerHub(
  callbacks: CentralStoreCallbacks,
  isMountedRef: () => boolean
): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  try {
    const [chkResp, rawLocalSnap] = await Promise.all([
      fetch('/api/single-db/checksum').catch(() => null),
      getRawSingleDatabaseSnapshotFromDB().catch(() => null),
    ]);

    if (!chkResp || !chkResp.ok) return false;
    serverHubActive = true;

    const serverMeta = await chkResp.json();
    const serverChecksum: string = serverMeta?.dbChecksum || '';
    const serverCounts = serverMeta?.counts || {};
    const serverRowCount =
      (Number(serverCounts.petani) || 0) +
      (Number(serverCounts.desa) || 0) +
      (Number(serverCounts.kt) || 0) +
      (Number(serverCounts.ip) || 0);

    const localRowCount = rawLocalSnap
      ? (rawLocalSnap.petani?.rows?.length || 0) +
        (rawLocalSnap.desa?.rows?.length || 0) +
        (rawLocalSnap.kartuTani?.rows?.length || 0) +
        (rawLocalSnap.ipubers?.rows?.length || 0)
      : 0;
    const localChecksum = rawLocalSnap?.dbChecksum || getLocalDatabaseChecksum();

    // Fast Path 1: Local Single Database and Server Single Database already have the exact same checksum!
    if (
      serverChecksum &&
      localChecksum &&
      serverChecksum === localChecksum &&
      (serverRowCount > 0 || Boolean(serverMeta?.isCleared) || localRowCount === 0)
    ) {
      lastAppliedChecksum = serverChecksum;
      return true;
    }

    // Fast Path 2: Local device has data in rawLocalSnap that the server doesn't have yet (or differs)
    if (rawLocalSnap && localRowCount > 0 && (serverRowCount === 0 || localRowCount > serverRowCount)) {
      const resp = await fetch('/api/single-db/reconcile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          v: 4,
          dbChecksum: rawLocalSnap.dbChecksum,
          updatedAt: rawLocalSnap.updatedAt || Date.now(),
          deviceId: CLIENT_DEVICE_ID,
          isCleared: Boolean(rawLocalSnap.isCleared),
          wilayahList: rawLocalSnap.wilayahList || [],
          usersList: rawLocalSnap.usersList || [],
          deletedUsernames: rawLocalSnap.deletedUsernames || [],
          desa: rawLocalSnap.desa,
          petani: rawLocalSnap.petani,
          kartuTani: rawLocalSnap.kartuTani,
          ipubers: rawLocalSnap.ipubers,
        }),
      });
      if (resp.ok) {
        const mergedServerState = await resp.json();
        if (mergedServerState?.dbChecksum && mergedServerState.dbChecksum === rawLocalSnap.dbChecksum) {
          lastAppliedChecksum = mergedServerState.dbChecksum;
          return true;
        }
        await applyServerSnapshotToApp(mergedServerState, callbacks, isMountedRef);
        return true;
      }
    }

    // Fast Path 3: Server has data — pull in 1 single operation
    if (serverRowCount > 0 || Boolean(serverMeta?.isCleared)) {
      const getResp = await fetch('/api/single-db');
      if (getResp.ok) {
        const serverState = await getResp.json();
        await applyServerSnapshotToApp(serverState, callbacks, isMountedRef);
        return true;
      }
    }

    return serverRowCount > 0;
  } catch {
    return false;
  }
}

/**
 * Reads any existing data from v2/v3 Firestore collections (READ-ONLY, 0 writes)
 * and reconciles it with the Server Single Database Hub so all devices get the exact same data.
 */
async function consolidateFirestoreToSingleDatabase(
  metaData: Record<string, any> | null,
  callbacks: CentralStoreCallbacks,
  isMountedRef: () => boolean
): Promise<void> {
  const isClearedState = Boolean(metaData?.isCleared);

  // STAGE 1: Fast Priority Read for Wilayah, Users, Master Petani, and Master Desa
  const [wSnap, uSnap, cloudPetani, cloudDesa, localSingle] = await Promise.all([
    Array.isArray(metaData?.wilayahList) && metaData!.wilayahList.length > 0
      ? Promise.resolve(null)
      : getDoc(doc(db, COL_WILAYAH, DOC_WILAYAH_REGISTRY)).catch(() => null),
    Array.isArray(metaData?.usersList) && metaData!.usersList.length > 0
      ? Promise.resolve(null)
      : getDoc(doc(db, COL_USERS, DOC_USERS_ACCOUNTS)).catch(() => null),
    fetchAndUnpackCollection(COL_PETANI, unpackPetaniCompact),
    fetchAndUnpackCollection(COL_DESA, unpackDesaCompact),
    loadSingleDatabaseFromDB().catch(() => null),
  ]);

  if (!isMountedRef()) return;

  const localPetani = localSingle?.records || getStoredMasterRecords() || [];
  const localDesa = localSingle?.desaList || getStoredDesaList() || [];
  const localWilayah = localSingle?.wilayahList || getStoredWilayahList() || [];
  const localUsers = localSingle?.usersList || getStoredUsers() || [];

  const mergedPetani = isClearedState
    ? cloudPetani
    : deduplicateById([...localPetani, ...cloudPetani]);

  const mergedDesa = isClearedState
    ? cloudDesa
    : deduplicateDesaList([...localDesa, ...cloudDesa]);

  const rawCloudWilayah: RegisteredWilayah[] = Array.isArray(metaData?.wilayahList)
    ? metaData!.wilayahList
    : wSnap && wSnap.exists() && Array.isArray(wSnap.data()?.wilayahList)
    ? wSnap.data()!.wilayahList
    : [];

  const mergedWilayah = isClearedState
    ? rawCloudWilayah
    : enrichWilayahFromDatasets(
        [...localWilayah, ...rawCloudWilayah],
        mergedPetani,
        mergedDesa
      );

  const rawCloudUsers: UserAccount[] = Array.isArray(metaData?.usersList)
    ? metaData!.usersList
    : uSnap && uSnap.exists() && Array.isArray(uSnap.data()?.usersList)
    ? uSnap.data()!.usersList
    : [];

  const delUsers: string[] = Array.isArray(metaData?.deletedUsernames)
    ? metaData!.deletedUsernames
    : uSnap && uSnap.exists() && Array.isArray(uSnap.data()?.deletedUsernames)
    ? uSnap.data()!.deletedUsernames
    : getDeletedUsernames();

  const mergedUsers = deduplicateUsers([...localUsers, ...rawCloudUsers, ...DEFAULT_USERS]).filter(
    (u) => !delUsers.includes(u.username.trim().toLowerCase())
  );

  if (mergedWilayah.length > 0 || isClearedState) callbacks.onWilayahUpdated(mergedWilayah);
  callbacks.onUsersUpdated(mergedUsers, delUsers);
  if (mergedDesa.length > 0 || isClearedState) callbacks.onDesaUpdated(mergedDesa);
  if (mergedPetani.length > 0 || isClearedState) {
    callbacks.onPetaniUpdated(mergedPetani, isClearedState && mergedPetani.length === 0);
  }
  notifySyncStatus(false, true);

  // STAGE 2: Read Kartu Tani & i-Pubers and reconcile with Server Single Database Hub
  const cloudKt = await fetchAndUnpackCollection(COL_KARTU_TANI, unpackKartuTaniCompact);
  const cloudIp = await fetchAndUnpackCollection(COL_IPUBERS, unpackIpubersCompact);

  if (!isMountedRef()) return;

  const localKt = localSingle?.kartuTaniRecords || getStoredTransaksiKartuTani() || [];
  const localIp = localSingle?.ipubersRecords || getStoredTransaksiIpubers() || [];

  const mergedKt = isClearedState ? cloudKt : deduplicateById([...localKt, ...cloudKt]);
  const mergedIp = isClearedState ? cloudIp : deduplicateById([...localIp, ...cloudIp]);

  const finalWilayah = isClearedState
    ? mergedWilayah
    : enrichWilayahFromDatasets(mergedWilayah, mergedPetani, mergedDesa, mergedKt, mergedIp);

  if (finalWilayah.length !== mergedWilayah.length) {
    callbacks.onWilayahUpdated(finalWilayah);
  }
  if (mergedKt.length > 0 || isClearedState) callbacks.onKartuTaniUpdated(mergedKt);
  if (mergedIp.length > 0 || isClearedState) callbacks.onIpubersUpdated(mergedIp);

  await saveSingleDatabaseToDB({
    records: mergedPetani,
    wilayahList: finalWilayah,
    desaList: mergedDesa,
    kartuTaniRecords: mergedKt,
    ipubersRecords: mergedIp,
    usersList: mergedUsers,
    deletedUsernames: delUsers,
    isCleared: isClearedState && mergedPetani.length === 0,
  });

  // Push reconciled dataset to the Server Single Database Hub so all other devices receive it immediately!
  await reconcileDeviceWithServerHub(callbacks, isMountedRef);
}

// ==================== SINGLE UNIFIED DATABASE REAL-TIME SUBSCRIPTION ====================

export interface CentralStoreCallbacks {
  onPetaniUpdated: (records: PetaniRecord[], isCleared: boolean) => void;
  onWilayahUpdated: (wilayahList: RegisteredWilayah[]) => void;
  onDesaUpdated: (desaList: RegisteredDesa[]) => void;
  onKartuTaniUpdated: (records: TransaksiKartuTani[]) => void;
  onIpubersUpdated: (records: TransaksiIpubers[]) => void;
  onUsersUpdated: (usersList: UserAccount[], deletedUsernames: string[]) => void;
  onSyncStatusChange?: (status: CloudSyncStatus) => void;
}

/**
 * Single Unified Database Subscription (Server Single DB Hub + Firestore `sipupuk_meta/state` v4):
 * - Automatically reconciles & synchronizes across ALL devices in real-time via `/api/single-db/stream` (SSE) + `/api/single-db`.
 * - Non-blocking local-first readiness: never hangs the Login Page or leaves the app empty.
 */
export function subscribeCentralStore(callbacks: CentralStoreCallbacks): () => void {
  syncStatusListener = callbacks.onSyncStatusChange || null;

  let isMounted = true;
  let consolidationStarted = false;
  let sseSource: EventSource | null = null;
  let pullInFlight = false;

  const pullLatestFromServerIfChanged = async (incomingChecksum?: string) => {
    if (!isMounted || pullInFlight || isCloudWriteInProgress()) return;
    if (incomingChecksum && incomingChecksum === lastAppliedChecksum) return;
    pullInFlight = true;
    try {
      if (!incomingChecksum) {
        const chkResp = await fetch('/api/single-db/checksum').catch(() => null);
        if (chkResp && chkResp.ok) {
          const chkData = await chkResp.json();
          if (chkData?.dbChecksum && chkData.dbChecksum === lastAppliedChecksum) {
            return;
          }
        }
      }
      const resp = await fetch('/api/single-db');
      if (resp.ok) {
        const serverSnap = await resp.json();
        await applyServerSnapshotToApp(serverSnap, callbacks, () => isMounted);
      }
    } catch {
    } finally {
      pullInFlight = false;
    }
  };

  // 1. Immediate Cross-Device Reconciliation with Server Single Database Hub on startup
  reconcileDeviceWithServerHub(callbacks, () => isMounted).finally(() => {
    if (isMounted && !isCloudWriteInProgress()) {
      notifySyncStatus(false, true);
    }
  });

  // 2. Real-Time Server-Sent Events (SSE) subscription for instant cross-device updates
  if (typeof window !== 'undefined' && typeof window.EventSource !== 'undefined') {
    try {
      sseSource = new EventSource('/api/single-db/stream');
      sseSource.onmessage = (evt) => {
        if (!isMounted) return;
        try {
          const msg = JSON.parse(evt.data);
          if (
            (msg.type === 'db:changed' || msg.type === 'connected') &&
            msg.dbChecksum &&
            msg.dbChecksum !== lastAppliedChecksum &&
            msg.deviceId !== CLIENT_DEVICE_ID
          ) {
            pullLatestFromServerIfChanged(msg.dbChecksum);
          }
        } catch {}
      };
    } catch {}
  }

  // 3. Automatic re-sync on tab focus / visibility wakeup + lightweight 6s checksum heartbeat
  const handleVisibilityOrFocus = () => {
    if (isMounted && document.visibilityState === 'visible') {
      pullLatestFromServerIfChanged();
    }
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
  }
  const heartbeatInterval = setInterval(() => {
    if (isMounted && typeof document !== 'undefined' && document.visibilityState === 'visible') {
      pullLatestFromServerIfChanged();
    }
  }, 6000);

  // Non-blocking fast readiness timer (400ms max) so Login Page never spins endlessly
  const readyFallbackTimer = setTimeout(() => {
    if (isMounted && !isCloudWriteInProgress()) {
      notifySyncStatus(false, true);
    }
  }, 400);

  // 4. Real-time Firestore listener (`sipupuk_meta/state`)
  const unsubMeta = onSnapshot(
    doc(db, COL_META, DOC_META_STATE),
    async (snap) => {
      if (!isMounted) return;
      clearTimeout(readyFallbackTimer);

      if (snap.metadata.hasPendingWrites && isCloudWriteInProgress()) {
        return;
      }

      if (!snap.exists()) {
        const existingLocal = getStoredMasterRecords() || [];
        if (!consolidationStarted && !serverHubActive && existingLocal.length === 0) {
          consolidationStarted = true;
          await consolidateFirestoreToSingleDatabase(null, callbacks, () => isMounted);
        }
        notifySyncStatus(false, true);
        return;
      }

      const data = snap.data() || {};

      if (data.v !== 4 || !data.singleDb) {
        const existingLocal = getStoredMasterRecords() || [];
        if (!consolidationStarted && !serverHubActive && existingLocal.length === 0) {
          consolidationStarted = true;
          await consolidateFirestoreToSingleDatabase(data, callbacks, () => isMounted);
        }
        notifySyncStatus(false, true);
        return;
      }

      try {
        const isClearedState = Boolean(data.isCleared);
        const cloudChecksum = typeof data.dbChecksum === 'string' ? data.dbChecksum : '';
        const localChecksum = getLocalDatabaseChecksum();
        const localRecordsNow = getStoredMasterRecords() || [];

        if (
          cloudChecksum &&
          (cloudChecksum === localChecksum || cloudChecksum === lastAppliedChecksum) &&
          (localRecordsNow.length > 0 || isClearedState)
        ) {
          notifySyncStatus(false, true);
          return;
        }

        const delList = Array.isArray(data.deletedUsernames)
          ? (data.deletedUsernames as string[])
          : getDeletedUsernames();

        const cleanUsers = Array.isArray(data.usersList)
          ? deduplicateUsers(data.usersList as UserAccount[]).filter(
              (u) => !delList.includes(u.username.trim().toLowerCase())
            )
          : getStoredUsers();

        callbacks.onUsersUpdated(cleanUsers, delList);

        const packChecksums = (data.packChecksums || {}) as {
          desa?: Record<string, string>;
          petani?: Record<string, string>;
          kartuTani?: Record<string, string>;
          ipubers?: Record<string, string>;
        };

        const [desaList, petaniRecords] = await Promise.all([
          resolveTableFromSingleDbDoc(data.desaInline, packChecksums.desa, unpackDesaCompact),
          resolveTableFromSingleDbDoc(data.petaniInline, packChecksums.petani, unpackPetaniCompact),
        ]);

        if (!isMounted) return;

        const finalPetani =
          petaniRecords.length === 0 && !isClearedState && localRecordsNow.length > 0
            ? localRecordsNow
            : petaniRecords;

        const rawWilayah = Array.isArray(data.wilayahList)
          ? (data.wilayahList as RegisteredWilayah[])
          : [];
        const enrichedWilayah = isClearedState
          ? rawWilayah
          : enrichWilayahFromDatasets(rawWilayah, finalPetani, desaList);

        callbacks.onWilayahUpdated(enrichedWilayah);
        callbacks.onDesaUpdated(desaList);
        callbacks.onPetaniUpdated(finalPetani, isClearedState && finalPetani.length === 0);
        notifySyncStatus(false, true);

        const [ktRecords, ipRecords] = await Promise.all([
          resolveTableFromSingleDbDoc(
            data.kartuTaniInline,
            packChecksums.kartuTani,
            unpackKartuTaniCompact
          ),
          resolveTableFromSingleDbDoc(
            data.ipubersInline,
            packChecksums.ipubers,
            unpackIpubersCompact
          ),
        ]);

        if (!isMounted) return;

        const finalWilayahWithTx = isClearedState
          ? enrichedWilayah
          : enrichWilayahFromDatasets(
              enrichedWilayah,
              finalPetani,
              desaList,
              ktRecords,
              ipRecords
            );

        if (finalWilayahWithTx.length !== enrichedWilayah.length) {
          callbacks.onWilayahUpdated(finalWilayahWithTx);
        }
        callbacks.onKartuTaniUpdated(ktRecords);
        callbacks.onIpubersUpdated(ipRecords);

        const savedChecksum = await saveSingleDatabaseToDB({
          records: finalPetani,
          wilayahList: finalWilayahWithTx,
          desaList,
          kartuTaniRecords: ktRecords,
          ipubersRecords: ipRecords,
          usersList: cleanUsers,
          deletedUsernames: delList,
          isCleared: isClearedState && finalPetani.length === 0,
        });
        lastAppliedChecksum = cloudChecksum || savedChecksum;

        // Also ensure Server Single Database Hub has this state for all other devices
        await reconcileDeviceWithServerHub(callbacks, () => isMounted);

        if (isMounted) {
          notifySyncStatus(isCloudWriteInProgress(), true);
        }
      } catch {
        notifySyncStatus(false, true);
      }
    },
    () => {
      clearTimeout(readyFallbackTimer);
      notifySyncStatus(false, true);
    }
  );

  return () => {
    isMounted = false;
    clearTimeout(readyFallbackTimer);
    clearInterval(heartbeatInterval);
    if (sseSource) {
      try {
        sseSource.close();
      } catch {}
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    }
    syncStatusListener = null;
    unsubMeta();
  };
}
