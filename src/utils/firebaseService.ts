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
import { RegisteredWilayah, isSameKabupaten, isSameKecamatan } from './wilayahUtils';
import { RegisteredDesa } from './desaUtils';
import { TransaksiKartuTani, TransaksiIpubers } from '../types/transaksi';
import { getDeletedUsernames, DEFAULT_USERS, deduplicateUsers } from './auth';

// Initialize Firebase with forced long-polling for instant, zero-delay real-time streaming across all browsers/iframes/ISPs
const app = initializeApp(firebaseConfig);
export const db = (() => {
  try {
    return initializeFirestore(
      app,
      {
        experimentalForceLongPolling: true,
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
})();
export const auth = getAuth(app);

export const CLIENT_DEVICE_ID = `dev_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;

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

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): void {
  if (isQuotaExceededError(error)) {
    notifySyncStatus(false, false);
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

function sanitizeForFirestore<T>(data: T): T {
  return JSON.parse(JSON.stringify(data));
}

// ==================== REAL-TIME MODULAR FIRESTORE COLLECTIONS ====================
export const COL_META = 'sipupuk_meta';
export const DOC_META_STATE = 'state';

export const COL_WILAYAH = 'sipupuk_wilayah';
export const DOC_WILAYAH_REGISTRY = 'registry';

export const COL_USERS = 'sipupuk_users';
export const DOC_USERS_ACCOUNTS = 'accounts';

export const COL_PETANI = 'sipupuk_petani';
export const COL_DESA = 'sipupuk_desa';
export const COL_KARTU_TANI = 'sipupuk_kartu_tani';
export const COL_IPUBERS = 'sipupuk_ipubers';

// Legacy collections for automatic one-time migration
const LEGACY_CENTRAL_STORE = 'app_central_store';
const LEGACY_MANIFEST_DOC = 'manifest';
const LEGACY_PETANI_COL = 'petani_records';
const LEGACY_WILAYAH_COL = 'registered_wilayah';
const LEGACY_DESA_COL = 'registered_desa';
const LEGACY_KARTU_TANI_COL = 'transaksi_kartu_tani';
const LEGACY_IPUBERS_COL = 'transaksi_ipubers';
const LEGACY_USERS_COL = 'users';

let writeQueue: Promise<void> = Promise.resolve();
let activeWriteCount = 0;
let syncStatusListener:
  | ((status: { isSyncing: boolean; isConnected: boolean; lastSyncedAt?: number }) => void)
  | null = null;

function notifySyncStatus(isSyncing: boolean, isConnected = true): void {
  syncStatusListener?.({
    isSyncing,
    isConnected,
    lastSyncedAt: Date.now(),
  });
}

function enqueueCloudWrite(task: () => Promise<void>): Promise<void> {
  activeWriteCount++;
  notifySyncStatus(true, true);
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

// ==================== STABLE DIFFERENTIAL SHARD ENGINE ====================

const MAX_SHARD_ITEMS = 200;

interface ShardSnapshotEntry<T> {
  shardId: string;
  shardIndex: number;
  items: T[];
  json: string;
}

class RealtimeShardedCollection<T> {
  private collectionName: string;
  private getKey: (item: T, idx: number) => string;
  private serverShards = new Map<string, ShardSnapshotEntry<T>>();

  constructor(collectionName: string, getKey: (item: T, idx: number) => string) {
    this.collectionName = collectionName;
    this.getKey = getKey;
  }

  /**
   * Subscribes directly to the Firestore collection via onSnapshot.
   * Any document change in this collection immediately streams to all connected devices without extra round-trips.
   */
  public subscribe(
    onUpdate: (items: T[]) => void,
    onReady?: () => void,
    onError?: (err: unknown) => void
  ): () => void {
    const colRef = collection(db, this.collectionName);
    let firstSnapshot = true;

    return onSnapshot(
      colRef,
      (querySnap) => {
        const sortedDocs = [...querySnap.docs].sort((a, b) => a.id.localeCompare(b.id));
        const nextShards = new Map<string, ShardSnapshotEntry<T>>();
        const allItems: T[] = [];

        sortedDocs.forEach((docSnap, idx) => {
          const data = docSnap.data();
          const items = Array.isArray(data?.items) ? (data.items as T[]) : [];
          const shardIndex = typeof data?.shardIndex === 'number' ? data.shardIndex : idx;
          nextShards.set(docSnap.id, {
            shardId: docSnap.id,
            shardIndex,
            items,
            json: JSON.stringify(items),
          });
          allItems.push(...items);
        });

        this.serverShards = nextShards;

        // Always deliver initial snapshot and every confirmed server snapshot
        if (firstSnapshot || !querySnap.metadata.hasPendingWrites) {
          firstSnapshot = false;
          onUpdate(allItems);
          onReady?.();
        }
      },
      (err) => {
        onError?.(err);
      }
    );
  }

  /**
   * Differential Shard Writer:
   * - Keeps existing items in their current shard so editing/deleting/adding 1 item only writes 1 shard document!
   * - Only commits shard documents whose content actually changed.
   * - Deletes any emptied or obsolete shard documents in the same atomic batch.
   */
  public async syncItems(rawItems: T[]): Promise<void> {
    const cleanItems = sanitizeForFirestore(Array.isArray(rawItems) ? rawItems : []);

    // Build lookup map of new items by unique key
    const remainingByKey = new Map<string, T>();
    const orderedKeys: string[] = [];
    cleanItems.forEach((item, idx) => {
      const k = this.getKey(item, idx);
      remainingByKey.set(k, item);
      orderedKeys.push(k);
    });

    const nextShardBuckets: T[][] = [];

    // 1. Preserve placement of items that already exist in serverShards
    const existingSorted = Array.from(this.serverShards.values()).sort((a, b) =>
      a.shardId.localeCompare(b.shardId)
    );

    for (const shard of existingSorted) {
      const keptInThisShard: T[] = [];
      shard.items.forEach((oldItem, idx) => {
        const k = this.getKey(oldItem, idx);
        const updatedItem = remainingByKey.get(k);
        if (updatedItem !== undefined) {
          keptInThisShard.push(updatedItem);
          remainingByKey.delete(k);
        }
      });
      if (keptInThisShard.length > 0) {
        nextShardBuckets.push(keptInThisShard);
      }
    }

    // 2. Place any newly added items into the last non-full bucket, or create new buckets
    const newlyAddedItems: T[] = [];
    for (const k of orderedKeys) {
      const item = remainingByKey.get(k);
      if (item !== undefined) {
        newlyAddedItems.push(item);
        remainingByKey.delete(k);
      }
    }

    for (const newItem of newlyAddedItems) {
      if (
        nextShardBuckets.length > 0 &&
        nextShardBuckets[nextShardBuckets.length - 1].length < MAX_SHARD_ITEMS
      ) {
        nextShardBuckets[nextShardBuckets.length - 1].push(newItem);
      } else {
        nextShardBuckets.push([newItem]);
      }
    }

    // 3. Compute differential writes & deletes against serverShards
    const ops: {
      type: 'set' | 'delete';
      shardId: string;
      shardIndex: number;
      items?: T[];
      json?: string;
    }[] = [];

    const targetShardIds = new Set<string>();
    nextShardBuckets.forEach((bucketItems, idx) => {
      const shardId = `shard_${String(idx).padStart(4, '0')}`;
      targetShardIds.add(shardId);
      const json = JSON.stringify(bucketItems);
      const existing = this.serverShards.get(shardId);

      if (!existing || existing.json !== json) {
        ops.push({
          type: 'set',
          shardId,
          shardIndex: idx,
          items: bucketItems,
          json,
        });
      }
    });

    for (const existingShardId of this.serverShards.keys()) {
      if (!targetShardIds.has(existingShardId)) {
        ops.push({
          type: 'delete',
          shardId: existingShardId,
          shardIndex: -1,
        });
      }
    }

    if (ops.length === 0) return;

    // 4. Execute in atomic Firestore writeBatches (max 400 ops per batch)
    const now = Date.now();
    const batchSize = 400;
    for (let i = 0; i < ops.length; i += batchSize) {
      const slice = ops.slice(i, i + batchSize);
      const batch = writeBatch(db);

      for (const op of slice) {
        const ref = doc(db, this.collectionName, op.shardId);
        if (op.type === 'set' && op.items && op.json) {
          batch.set(ref, {
            shardIndex: op.shardIndex,
            count: op.items.length,
            items: op.items,
            updatedAt: now,
            deviceId: CLIENT_DEVICE_ID,
          });
          this.serverShards.set(op.shardId, {
            shardId: op.shardId,
            shardIndex: op.shardIndex,
            items: op.items,
            json: op.json,
          });
        } else if (op.type === 'delete') {
          batch.delete(ref);
          this.serverShards.delete(op.shardId);
        }
      }

      await batch.commit();
    }
  }
}

const petaniShardEngine = new RealtimeShardedCollection<PetaniRecord>(
  COL_PETANI,
  (r, i) => r.id || `${r.ktp}_${r.kabupaten}_${r.kecamatan}_${r.namaPoktan}_${i}`
);

const desaShardEngine = new RealtimeShardedCollection<RegisteredDesa>(
  COL_DESA,
  (d, i) => d.id || `${d.namaKabupaten}_${d.namaKecamatan}_${d.kodeDesa}_${i}`
);

const kartuTaniShardEngine = new RealtimeShardedCollection<TransaksiKartuTani>(
  COL_KARTU_TANI,
  (r, i) => r.id || `${r.nik}_${r.bulan}_${r.tglTebus}_${i}`
);

const ipubersShardEngine = new RealtimeShardedCollection<TransaksiIpubers>(
  COL_IPUBERS,
  (r, i) => r.id || `${r.noTransaksi}_${r.nik}_${r.bulan}_${i}`
);

// ==================== ATOMIC CLOUD WRITE FUNCTIONS ====================

export async function syncWilayahToCloud(wilayahList: RegisteredWilayah[]): Promise<void> {
  return enqueueCloudWrite(async () => {
    const path = `${COL_WILAYAH}/${DOC_WILAYAH_REGISTRY}`;
    try {
      await setDoc(doc(db, COL_WILAYAH, DOC_WILAYAH_REGISTRY), {
        wilayahList: sanitizeForFirestore(wilayahList),
        updatedAt: Date.now(),
        deviceId: CLIENT_DEVICE_ID,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  });
}

export async function syncUsersToCloud(
  usersList: UserAccount[],
  deletedUsernames: string[] = getDeletedUsernames()
): Promise<void> {
  return enqueueCloudWrite(async () => {
    const path = `${COL_USERS}/${DOC_USERS_ACCOUNTS}`;
    try {
      const cleanUsers = deduplicateUsers(usersList).filter(
        (u) => !deletedUsernames.includes(u.username.trim().toLowerCase())
      );
      await setDoc(doc(db, COL_USERS, DOC_USERS_ACCOUNTS), {
        usersList: sanitizeForFirestore(cleanUsers),
        deletedUsernames: sanitizeForFirestore(deletedUsernames),
        updatedAt: Date.now(),
        deviceId: CLIENT_DEVICE_ID,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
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
      const tasks: Promise<any>[] = [petaniShardEngine.syncItems(records)];

      if (updatedWilayah) {
        tasks.push(
          setDoc(doc(db, COL_WILAYAH, DOC_WILAYAH_REGISTRY), {
            wilayahList: sanitizeForFirestore(updatedWilayah),
            updatedAt: Date.now(),
            deviceId: CLIENT_DEVICE_ID,
          })
        );
      }

      tasks.push(
        setDoc(
          doc(db, COL_META, DOC_META_STATE),
          {
            initialized: true,
            isCleared: isCleared && records.length === 0,
            updatedAt: Date.now(),
            deviceId: CLIENT_DEVICE_ID,
          },
          { merge: true }
        )
      );

      await Promise.all(tasks);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, COL_PETANI);
    }
  });
}

export async function syncDesaToCloud(
  desaList: RegisteredDesa[],
  updatedWilayah?: RegisteredWilayah[]
): Promise<void> {
  return enqueueCloudWrite(async () => {
    try {
      const tasks: Promise<any>[] = [desaShardEngine.syncItems(desaList)];
      if (updatedWilayah) {
        tasks.push(
          setDoc(doc(db, COL_WILAYAH, DOC_WILAYAH_REGISTRY), {
            wilayahList: sanitizeForFirestore(updatedWilayah),
            updatedAt: Date.now(),
            deviceId: CLIENT_DEVICE_ID,
          })
        );
      }
      await Promise.all(tasks);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, COL_DESA);
    }
  });
}

export async function syncKartuTaniToCloud(
  records: TransaksiKartuTani[],
  updatedWilayah?: RegisteredWilayah[]
): Promise<void> {
  return enqueueCloudWrite(async () => {
    try {
      const tasks: Promise<any>[] = [kartuTaniShardEngine.syncItems(records)];
      if (updatedWilayah) {
        tasks.push(
          setDoc(doc(db, COL_WILAYAH, DOC_WILAYAH_REGISTRY), {
            wilayahList: sanitizeForFirestore(updatedWilayah),
            updatedAt: Date.now(),
            deviceId: CLIENT_DEVICE_ID,
          })
        );
      }
      await Promise.all(tasks);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, COL_KARTU_TANI);
    }
  });
}

export async function syncIpubersToCloud(
  records: TransaksiIpubers[],
  updatedWilayah?: RegisteredWilayah[]
): Promise<void> {
  return enqueueCloudWrite(async () => {
    try {
      const tasks: Promise<any>[] = [ipubersShardEngine.syncItems(records)];
      if (updatedWilayah) {
        tasks.push(
          setDoc(doc(db, COL_WILAYAH, DOC_WILAYAH_REGISTRY), {
            wilayahList: sanitizeForFirestore(updatedWilayah),
            updatedAt: Date.now(),
            deviceId: CLIENT_DEVICE_ID,
          })
        );
      }
      await Promise.all(tasks);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, COL_IPUBERS);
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
      const delUsers = payload.deletedUsernames || getDeletedUsernames();
      const cleanUsers = deduplicateUsers(payload.usersList).filter(
        (u) => !delUsers.includes(u.username.trim().toLowerCase())
      );

      await Promise.all([
        petaniShardEngine.syncItems(payload.records),
        desaShardEngine.syncItems(payload.desaList),
        kartuTaniShardEngine.syncItems(payload.kartuTaniRecords),
        ipubersShardEngine.syncItems(payload.ipubersRecords),
        setDoc(doc(db, COL_WILAYAH, DOC_WILAYAH_REGISTRY), {
          wilayahList: sanitizeForFirestore(payload.wilayahList),
          updatedAt: Date.now(),
          deviceId: CLIENT_DEVICE_ID,
        }),
        setDoc(doc(db, COL_USERS, DOC_USERS_ACCOUNTS), {
          usersList: sanitizeForFirestore(cleanUsers),
          deletedUsernames: sanitizeForFirestore(delUsers),
          updatedAt: Date.now(),
          deviceId: CLIENT_DEVICE_ID,
        }),
        setDoc(doc(db, COL_META, DOC_META_STATE), {
          initialized: true,
          isCleared: Boolean(payload.isCleared),
          updatedAt: Date.now(),
          deviceId: CLIENT_DEVICE_ID,
        }),
      ]);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, COL_META);
    }
  });
}

// ==================== AUTOMATIC MIGRATION FROM LEGACY / CENTRAL STORE ====================

const MIGRATION_DONE_KEY = 'sipupuk_legacy_migrated_v2';

function extractLegacyChunksFromDocs<T>(
  docs: { id: string; data: () => Record<string, any> }[],
  prefix: string
): T[] {
  const matching = docs
    .filter((d) => d.id.startsWith(`${prefix}_chunk_`))
    .sort((a, b) => {
      const idxA = parseInt(a.id.replace(`${prefix}_chunk_`, ''), 10) || 0;
      const idxB = parseInt(b.id.replace(`${prefix}_chunk_`, ''), 10) || 0;
      return idxA - idxB;
    });
  return matching.flatMap((d) => {
    const data = d.data();
    return Array.isArray(data?.items) ? (data.items as T[]) : [];
  });
}

async function migrateFromLegacyIfNeeded(): Promise<void> {
  try {
    if (typeof window !== 'undefined' && localStorage.getItem(MIGRATION_DONE_KEY) === 'true') {
      return;
    }

    const metaRef = doc(db, COL_META, DOC_META_STATE);
    const metaSnap = await getDoc(metaRef);
    if (metaSnap.exists() && metaSnap.data()?.initialized) {
      if (typeof window !== 'undefined') {
        localStorage.setItem(MIGRATION_DONE_KEY, 'true');
      }
      return;
    }

    // Read from app_central_store once & legacy collections
    const centralSnap = await getDocs(collection(db, LEGACY_CENTRAL_STORE)).catch(() => null);
    const centralDocs = centralSnap ? centralSnap.docs : [];
    const manifestDoc = centralDocs.find((d) => d.id === LEGACY_MANIFEST_DOC);
    const manifestData = manifestDoc ? manifestDoc.data() : null;

    const chunkPetani = extractLegacyChunksFromDocs<PetaniRecord>(centralDocs, 'petani');
    const chunkDesa = extractLegacyChunksFromDocs<RegisteredDesa>(centralDocs, 'desa');
    const chunkKt = extractLegacyChunksFromDocs<TransaksiKartuTani>(centralDocs, 'kartu_tani');
    const chunkIp = extractLegacyChunksFromDocs<TransaksiIpubers>(centralDocs, 'ipubers');

    const [
      colPetaniSnap,
      colWilayahSnap,
      colDesaSnap,
      colKtSnap,
      colIpSnap,
      colUsersSnap,
    ] = await Promise.all([
      chunkPetani.length === 0 ? getDocs(collection(db, LEGACY_PETANI_COL)).catch(() => null) : Promise.resolve(null),
      getDocs(collection(db, LEGACY_WILAYAH_COL)).catch(() => null),
      chunkDesa.length === 0 ? getDocs(collection(db, LEGACY_DESA_COL)).catch(() => null) : Promise.resolve(null),
      chunkKt.length === 0 ? getDocs(collection(db, LEGACY_KARTU_TANI_COL)).catch(() => null) : Promise.resolve(null),
      chunkIp.length === 0 ? getDocs(collection(db, LEGACY_IPUBERS_COL)).catch(() => null) : Promise.resolve(null),
      getDocs(collection(db, LEGACY_USERS_COL)).catch(() => null),
    ]);

    const petaniList: PetaniRecord[] =
      chunkPetani.length > 0
        ? chunkPetani
        : colPetaniSnap
        ? colPetaniSnap.docs.map((d) => d.data() as PetaniRecord).filter((r) => r && r.id)
        : [];

    const desaList: RegisteredDesa[] =
      chunkDesa.length > 0
        ? chunkDesa
        : colDesaSnap
        ? colDesaSnap.docs
            .map((d) => d.data() as RegisteredDesa)
            .filter((d) => d && d.kodeDesa && d.namaDesa)
        : [];

    const ktList: TransaksiKartuTani[] =
      chunkKt.length > 0
        ? chunkKt
        : colKtSnap
        ? colKtSnap.docs.map((d) => d.data() as TransaksiKartuTani).filter((r) => r && r.id)
        : [];

    const ipList: TransaksiIpubers[] =
      chunkIp.length > 0
        ? chunkIp
        : colIpSnap
        ? colIpSnap.docs.map((d) => d.data() as TransaksiIpubers).filter((r) => r && r.id)
        : [];

    const mergedWilayah: RegisteredWilayah[] = [];
    const addUniqueWilayah = (w?: RegisteredWilayah) => {
      if (!w || !w.namaKabupaten || !w.namaKecamatan) return;
      const kab = w.namaKabupaten.trim();
      const kec = w.namaKecamatan.trim();
      if (!kab || !kec) return;
      if (
        !mergedWilayah.some(
          (rw) => isSameKabupaten(rw.namaKabupaten, kab) && isSameKecamatan(rw.namaKecamatan, kec)
        )
      ) {
        mergedWilayah.push({ namaKabupaten: kab, namaKecamatan: kec });
      }
    };

    if (Array.isArray(manifestData?.wilayahList)) {
      manifestData.wilayahList.forEach(addUniqueWilayah);
    }
    colWilayahSnap?.docs.forEach((d) => addUniqueWilayah(d.data() as RegisteredWilayah));
    petaniList.forEach((r) => {
      if (r.kabupaten && r.kecamatan) {
        addUniqueWilayah({ namaKabupaten: r.kabupaten, namaKecamatan: r.kecamatan });
      }
    });
    desaList.forEach((d) => {
      if (d.namaKabupaten && d.namaKecamatan) {
        addUniqueWilayah({ namaKabupaten: d.namaKabupaten, namaKecamatan: d.namaKecamatan });
      }
    });

    const delUsers: string[] = Array.isArray(manifestData?.deletedUsernames)
      ? manifestData.deletedUsernames
      : getDeletedUsernames();

    const rawUsers: UserAccount[] = Array.isArray(manifestData?.usersList)
      ? manifestData.usersList
      : colUsersSnap
      ? colUsersSnap.docs.map((d) => d.data() as UserAccount).filter((u) => u && u.username)
      : [];

    const finalUsers = deduplicateUsers([...rawUsers, ...DEFAULT_USERS]).filter(
      (u) => !delUsers.includes(u.username.trim().toLowerCase())
    );

    await syncFullStateToCloud({
      records: petaniList,
      wilayahList: mergedWilayah,
      desaList,
      kartuTaniRecords: ktList,
      ipubersRecords: ipList,
      usersList: finalUsers,
      deletedUsernames: delUsers,
      isCleared: Boolean(manifestData?.isCleared),
    });

    if (typeof window !== 'undefined') {
      localStorage.setItem(MIGRATION_DONE_KEY, 'true');
    }
  } catch (err) {
    if (!isQuotaExceededError(err)) {
      console.warn('Migration check skipped:', err);
    }
    notifySyncStatus(false, false);
  }
}

// ==================== REAL-TIME MULTI-COLLECTION SUBSCRIPTION ====================

export interface CentralStoreCallbacks {
  onPetaniUpdated: (records: PetaniRecord[], isCleared: boolean) => void;
  onWilayahUpdated: (wilayahList: RegisteredWilayah[]) => void;
  onDesaUpdated: (desaList: RegisteredDesa[]) => void;
  onKartuTaniUpdated: (records: TransaksiKartuTani[]) => void;
  onIpubersUpdated: (records: TransaksiIpubers[]) => void;
  onUsersUpdated: (usersList: UserAccount[], deletedUsernames: string[]) => void;
  onSyncStatusChange?: (status: {
    isSyncing: boolean;
    isConnected: boolean;
    lastSyncedAt?: number;
  }) => void;
}

/**
 * Subscribes simultaneously to all 6 dedicated real-time Firestore collections.
 * Every change made on Device A is immediately streamed to Device B via onSnapshot without delay.
 */
export function subscribeCentralStore(callbacks: CentralStoreCallbacks): () => void {
  syncStatusListener = callbacks.onSyncStatusChange || null;
  notifySyncStatus(true, false);

  let isClearedState = false;
  let readyCount = 0;
  const markStreamReady = () => {
    readyCount++;
    if (readyCount >= 2) {
      notifySyncStatus(isCloudWriteInProgress(), true);
    }
  };

  // Run migration check in background if needed
  migrateFromLegacyIfNeeded().catch(() => {});

  // 1. Meta State Listener
  const unsubMeta = onSnapshot(
    doc(db, COL_META, DOC_META_STATE),
    (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        isClearedState = Boolean(data?.isCleared);
      }
      markStreamReady();
    },
    () => {
      notifySyncStatus(false, false);
    }
  );

  // 2. Wilayah Real-Time Listener
  const unsubWilayah = onSnapshot(
    doc(db, COL_WILAYAH, DOC_WILAYAH_REGISTRY),
    (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        if (Array.isArray(data?.wilayahList)) {
          callbacks.onWilayahUpdated(data.wilayahList as RegisteredWilayah[]);
        }
      }
      markStreamReady();
    },
    () => {}
  );

  // 3. Users Real-Time Listener
  const unsubUsers = onSnapshot(
    doc(db, COL_USERS, DOC_USERS_ACCOUNTS),
    (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        const delList = Array.isArray(data?.deletedUsernames)
          ? (data.deletedUsernames as string[])
          : getDeletedUsernames();
        if (Array.isArray(data?.usersList) && data.usersList.length > 0) {
          const cleanUsers = deduplicateUsers(data.usersList as UserAccount[]).filter(
            (u) => !delList.includes(u.username.trim().toLowerCase())
          );
          callbacks.onUsersUpdated(cleanUsers, delList);
        }
      }
      markStreamReady();
    },
    () => {}
  );

  // 4. Master Petani Sharded Collection Real-Time Listener
  const unsubPetani = petaniShardEngine.subscribe(
    (items) => {
      callbacks.onPetaniUpdated(items, isClearedState && items.length === 0);
      notifySyncStatus(isCloudWriteInProgress(), true);
    },
    markStreamReady
  );

  // 5. Master Desa Sharded Collection Real-Time Listener
  const unsubDesa = desaShardEngine.subscribe(
    (items) => {
      callbacks.onDesaUpdated(items);
      notifySyncStatus(isCloudWriteInProgress(), true);
    },
    markStreamReady
  );

  // 6. Transaksi Kartu Tani Sharded Collection Real-Time Listener
  const unsubKartuTani = kartuTaniShardEngine.subscribe(
    (items) => {
      callbacks.onKartuTaniUpdated(items);
      notifySyncStatus(isCloudWriteInProgress(), true);
    },
    markStreamReady
  );

  // 7. Transaksi i-Pubers Sharded Collection Real-Time Listener
  const unsubIpubers = ipubersShardEngine.subscribe(
    (items) => {
      callbacks.onIpubersUpdated(items);
      notifySyncStatus(isCloudWriteInProgress(), true);
    },
    markStreamReady
  );

  return () => {
    syncStatusListener = null;
    unsubMeta();
    unsubWilayah();
    unsubUsers();
    unsubPetani();
    unsubDesa();
    unsubKartuTani();
    unsubIpubers();
  };
}
