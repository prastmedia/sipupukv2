import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  initializeFirestore,
  getFirestore,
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
  isSameKabupaten,
  isSameKecamatan,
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
} from './dbStorage';

// Initialize Firebase with fast auto-detected WebChannel/HTTP2 multiplexing
const app = initializeApp(firebaseConfig);
export const db = (() => {
  try {
    return initializeFirestore(
      app,
      {
        experimentalAutoDetectLongPolling: true,
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
})();
export const auth = getAuth(app);

export const CLIENT_DEVICE_ID = `dev_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
const PENDING_CLOUD_SYNC_KEY = 'sipupuk_pending_cloud_sync_v4';
const CLOUD_PACK_CACHE_IDB_KEY = 'single_db_cloud_packs_v4';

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
    markPendingCloudSync(true);
    notifySyncStatus(false, true, 'Database Lokal Aktif (Sinkron Cepat)');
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
// All Single Database documents (`state` and any overflow `pack_*`) live in `sipupuk_meta`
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
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
    return false;
  }
}

// ==================== SINGLE UNIFIED DATABASE PACK ENGINE (v4) ====================

interface PackCacheEntry {
  packId: string;
  checksum: string;
  compact: CompactTablePayload;
}

let memoryPackCache = new Map<string, PackCacheEntry>();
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

  // If table fits inline inside `sipupuk_meta/state`, 0 extra pack docs needed!
  if (items.length <= inlineMax) {
    return {
      inlineCompact: fullCompact,
      packChecksums: {},
      packsToWrite: [],
      tableChecksum,
    };
  }

  // Otherwise split into ultra-dense contiguous packs (`pack_<prefix>_000`, `pack_<prefix>_001`, ...)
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

  // Fetch any missing/changed packs in clean batches of 5 documents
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
 * Core Single Unified Database Cloud Writer:
 * Writes the entire application state to `sipupuk_meta/state` (plus any changed overflow `pack_*` in `sipupuk_meta`).
 * Never calls deleteDoc so it never triggers permission errors on legacy documents.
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
}): Promise<void> {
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

  // Also ensure local Single Unified Database (`MAIN_SINGLE_DATABASE_V4`) is saved first
  await saveSingleDatabaseToDB({
    records: payload.records,
    wilayahList: cleanWilayah,
    desaList: payload.desaList,
    kartuTaniRecords: payload.kartuTaniRecords,
    ipubersRecords: payload.ipubersRecords,
    usersList: cleanUsers,
    deletedUsernames: delUsers,
    isCleared: payload.isCleared,
  });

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

  const allPacksToWrite = [
    ...desaPlan.packsToWrite,
    ...petaniPlan.packsToWrite,
    ...ktPlan.packsToWrite,
    ...ipPlan.packsToWrite,
  ];

  const now = Date.now();

  // Commit any changed overflow packs in atomic batches of 20 docs inside `sipupuk_meta`
  if (allPacksToWrite.length > 0) {
    const batchLimit = 20;
    for (let i = 0; i < allPacksToWrite.length; i += batchLimit) {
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
      await batch.commit();
    }
    persistPackCache();
  }

  // Commit the Single Unified Database master document (`sipupuk_meta/state`)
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

  await setDoc(doc(db, COL_META, DOC_META_STATE), masterDocPayload);
  markPendingCloudSync(false);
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

export async function syncFullStateToCloud(payload: {
  records: PetaniRecord[];
  wilayahList: RegisteredWilayah[];
  desaList: RegisteredDesa[];
  kartuTaniRecords: TransaksiKartuTani[];
  ipubersRecords: TransaksiIpubers[];
  usersList: UserAccount[];
  deletedUsernames?: string[];
  isCleared?: boolean;
}): Promise<void> {
  return enqueueCloudWrite(async () => {
    try {
      await commitSingleDatabaseToCloud({
        records: payload.records,
        wilayahList: payload.wilayahList,
        desaList: payload.desaList,
        kartuTaniRecords: payload.kartuTaniRecords,
        ipubersRecords: payload.ipubersRecords,
        usersList: payload.usersList,
        deletedUsernames: payload.deletedUsernames || getDeletedUsernames(),
        isCleared: Boolean(payload.isCleared),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `${COL_META}/${DOC_META_STATE}`);
    }
  });
}

// ==================== 1-TIME FAST CONSOLIDATION FROM V2/V3 COLLECTIONS ====================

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

/**
 * Consolidates any existing data from v2/v3 collections (`sipupuk_petani`, `sipupuk_wilayah`, `sipupuk_desa`,
 * `sipupuk_kartu_tani`, `sipupuk_ipubers`, `sipupuk_users`) and local IndexedDB into the v4 Single Unified Database.
 * Stage 1 immediately delivers Wilayah, Users, Petani, and Desa so the app is populated right away.
 * Stage 2 delivers Kartu Tani & i-Pubers and saves the unified v4 Single Database to `sipupuk_meta/state`.
 */
async function consolidateToSingleDatabase(
  metaData: Record<string, any> | null,
  callbacks: CentralStoreCallbacks,
  isMountedRef: () => boolean
): Promise<void> {
  const isClearedState = Boolean(metaData?.isCleared);

  // STAGE 1: Fast Priority Fetch for Wilayah, Users, Master Petani, and Master Desa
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

  // Immediately deliver Stage 1 Core Database to UI so login & dashboard are 100% populated right now!
  callbacks.onWilayahUpdated(mergedWilayah);
  callbacks.onUsersUpdated(mergedUsers, delUsers);
  callbacks.onDesaUpdated(mergedDesa);
  callbacks.onPetaniUpdated(mergedPetani, isClearedState && mergedPetani.length === 0);
  notifySyncStatus(false, true);

  // STAGE 2: Fetch Kartu Tani & i-Pubers sequentially and finalize v4 Single Database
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
  callbacks.onKartuTaniUpdated(mergedKt);
  callbacks.onIpubersUpdated(mergedIp);

  // Save consolidated Single Database to local IndexedDB & Cloud `sipupuk_meta/state` (v4)
  await commitSingleDatabaseToCloud({
    records: mergedPetani,
    wilayahList: finalWilayah,
    desaList: mergedDesa,
    kartuTaniRecords: mergedKt,
    ipubersRecords: mergedIp,
    usersList: mergedUsers,
    deletedUsernames: delUsers,
    isCleared: isClearedState && mergedPetani.length === 0,
  }).catch(() => {});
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
 * Single Unified Database Subscription (`sipupuk_meta/state` v4):
 * - Non-blocking local-first readiness: never hangs the Login Page or leaves the app empty.
 * - Reads the entire database in 1 single Firestore operation when inline or cached.
 */
export function subscribeCentralStore(callbacks: CentralStoreCallbacks): () => void {
  syncStatusListener = callbacks.onSyncStatusChange || null;

  let isMounted = true;
  let consolidationStarted = false;

  // Non-blocking fast readiness timer (800ms max) so Login Page never spins endlessly
  const readyFallbackTimer = setTimeout(() => {
    if (isMounted && !isCloudWriteInProgress()) {
      notifySyncStatus(false, true);
    }
  }, 800);

  const unsubMeta = onSnapshot(
    doc(db, COL_META, DOC_META_STATE),
    async (snap) => {
      if (!isMounted) return;
      clearTimeout(readyFallbackTimer);

      // Ignore local echo writes while our own commit is in flight
      if (snap.metadata.hasPendingWrites && isCloudWriteInProgress()) {
        return;
      }

      if (!snap.exists()) {
        if (!consolidationStarted) {
          consolidationStarted = true;
          await consolidateToSingleDatabase(null, callbacks, () => isMounted);
        }
        notifySyncStatus(false, true);
        return;
      }

      const data = snap.data() || {};

      // If not yet upgraded to v4 Single Unified Database, run 1-time fast consolidation
      if (data.v !== 4 || !data.singleDb) {
        if (!consolidationStarted) {
          consolidationStarted = true;
          await consolidateToSingleDatabase(data, callbacks, () => isMounted);
        }
        notifySyncStatus(false, true);
        return;
      }

      try {
        // Flush any pending local changes that were queued while offline / quota-limited
        if (hasPendingCloudSync() && !isCloudWriteInProgress()) {
          markPendingCloudSync(false);
          const localRecords = getStoredMasterRecords() || [];
          const localWilayah = getStoredWilayahList();
          const localDesa = getStoredDesaList();
          const localKt = getStoredTransaksiKartuTani();
          const localIp = getStoredTransaksiIpubers();
          const localUsers = getStoredUsers();
          if (
            localRecords.length > 0 ||
            localKt.length > 0 ||
            localIp.length > 0 ||
            localDesa.length > 0
          ) {
            await commitSingleDatabaseToCloud({
              records: localRecords,
              wilayahList: localWilayah,
              desaList: localDesa,
              kartuTaniRecords: localKt,
              ipubersRecords: localIp,
              usersList: localUsers,
              deletedUsernames: getDeletedUsernames(),
              isCleared: isDatabaseCleared(),
            });
            notifySyncStatus(false, true);
            return;
          }
        }

        const isClearedState = Boolean(data.isCleared);
        const cloudChecksum = typeof data.dbChecksum === 'string' ? data.dbChecksum : '';
        const localChecksum = getLocalDatabaseChecksum();
        const localRecordsNow = getStoredMasterRecords() || [];

        // Fast O(1) Short-Circuit: If our local Single Database already matches `dbChecksum`, 0 extra reads!
        if (
          cloudChecksum &&
          cloudChecksum === localChecksum &&
          (localRecordsNow.length > 0 || isClearedState)
        ) {
          notifySyncStatus(false, true);
          return;
        }

        // 1. Immediately deliver inline Wilayah, Users, Desa, and Petani from the single document!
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

        // Resolve Desa & Petani first (0 extra reads if inline!)
        const [desaList, petaniRecords] = await Promise.all([
          resolveTableFromSingleDbDoc(data.desaInline, packChecksums.desa, unpackDesaCompact),
          resolveTableFromSingleDbDoc(data.petaniInline, packChecksums.petani, unpackPetaniCompact),
        ]);

        if (!isMounted) return;

        // Protect non-empty local data if cloud document was accidentally empty without explicit clear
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

        // Mark UI ready immediately after core database is delivered!
        notifySyncStatus(false, true);

        // 2. Resolve Kartu Tani & i-Pubers (0 extra reads if inline or cached!)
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

        // Save complete state to Local Single Unified Database (`MAIN_SINGLE_DATABASE_V4`)
        await saveSingleDatabaseToDB({
          records: finalPetani,
          wilayahList: finalWilayahWithTx,
          desaList,
          kartuTaniRecords: ktRecords,
          ipubersRecords: ipRecords,
          usersList: cleanUsers,
          deletedUsernames: delList,
          isCleared: isClearedState && finalPetani.length === 0,
        });

        if (isMounted) {
          notifySyncStatus(isCloudWriteInProgress(), true);
        }
      } catch (err) {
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
    syncStatusListener = null;
    unsubMeta();
  };
}
