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
  deleteDoc,
  onSnapshot,
  getDocs,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { PetaniRecord, UserAccount } from '../types/fertilizer';
import { RegisteredWilayah } from './wilayahUtils';
import { RegisteredDesa } from './desaUtils';
import { TransaksiKartuTani, TransaksiIpubers } from '../types/transaksi';
import { getDeletedUsernames, DEFAULT_USERS, deduplicateUsers } from './auth';

// Initialize Firebase with automatic long-polling fallback for maximum cross-device/network compatibility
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

// Unique identifier for this browser tab/device session to prevent self-echo race conditions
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

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): void {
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

/**
 * Strips undefined properties and NaN values so Firestore setDoc/writeBatch never fails
 */
function sanitizeForFirestore<T>(data: T): T {
  return JSON.parse(JSON.stringify(data));
}

/**
 * Packs an array of records into chunks guaranteed to stay well under Firestore's 1 MiB document limit.
 */
function packIntoChunks<T>(
  items: T[],
  maxItemsPerChunk = 220,
  maxBytesPerChunk = 320000
): T[][] {
  if (!Array.isArray(items) || items.length === 0) return [];
  const cleanItems = sanitizeForFirestore(items);
  const chunks: T[][] = [];
  let currentChunk: T[] = [];
  let currentBytes = 2; // '[]'

  for (const item of cleanItems) {
    const itemStr = JSON.stringify(item);
    const itemBytes = itemStr ? itemStr.length * 2 : 100; // UTF-8 safety margin

    if (
      currentChunk.length > 0 &&
      (currentChunk.length >= maxItemsPerChunk || currentBytes + itemBytes > maxBytesPerChunk)
    ) {
      chunks.push(currentChunk);
      currentChunk = [];
      currentBytes = 2;
    }

    currentChunk.push(item);
    currentBytes += itemBytes + 1;
  }

  if (currentChunk.length > 0) {
    chunks.push(currentChunk);
  }

  return chunks;
}

// ==================== CENTRAL STORE COLLECTIONS & TYPES ====================
const CENTRAL_STORE_COLLECTION = 'app_central_store';
const MANIFEST_DOC_ID = 'manifest';
const CENTRAL_SYNC_VERSION_KEY = 'si_pupuk_central_sync_version_v1';

function markCentralSyncVersion(ver: number): void {
  try {
    localStorage.setItem(CENTRAL_SYNC_VERSION_KEY, String(ver));
  } catch (_) {}
}

function hasCentralSyncVersion(): boolean {
  try {
    return Boolean(localStorage.getItem(CENTRAL_SYNC_VERSION_KEY));
  } catch {
    return false;
  }
}

// Legacy collection names (used for automatic migration if central store is not initialized yet)
const PETANI_COLLECTION = 'petani_records';
const WILAYAH_COLLECTION = 'registered_wilayah';
const DESA_COLLECTION = 'registered_desa';
const KARTU_TANI_COLLECTION = 'transaksi_kartu_tani';
const IPUBERS_COLLECTION = 'transaksi_ipubers';
const USERS_COLLECTION = 'users';

export interface CentralSyncManifest {
  version: number;
  updatedAt: number;
  deviceId: string;
  isCleared: boolean;
  petaniVersion: number;
  petaniChunks: number;
  petaniTotal: number;
  kartuTaniVersion: number;
  kartuTaniChunks: number;
  kartuTaniTotal: number;
  ipubersVersion: number;
  ipubersChunks: number;
  ipubersTotal: number;
  desaVersion: number;
  desaChunks: number;
  desaTotal: number;
  wilayahVersion: number;
  usersVersion: number;
  wilayahList: RegisteredWilayah[];
  usersList: UserAccount[];
  deletedUsernames: string[];
}

// Serialized write queue to guarantee atomic ordering of local-to-cloud pushes
let writeQueue: Promise<void> = Promise.resolve();
let activeWriteCount = 0;

// Track versions already present on this client so we only fetch chunks that actually changed
const clientDomainVersions = {
  petaniVersion: 0,
  kartuTaniVersion: 0,
  ipubersVersion: 0,
  desaVersion: 0,
  wilayahVersion: 0,
  usersVersion: 0,
};

function enqueueCloudWrite(task: () => Promise<void>): Promise<void> {
  activeWriteCount++;
  const next = writeQueue
    .catch(() => {})
    .then(async () => {
      try {
        await task();
      } finally {
        activeWriteCount = Math.max(0, activeWriteCount - 1);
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

/**
 * Writes chunk documents for a given domain prefix ('petani', 'kartu_tani', 'ipubers', 'desa')
 * in batches of 400 chunk docs (1 batch = up to ~88,000 rows!).
 */
async function writeDomainChunks<T>(prefix: string, items: T[], version: number): Promise<number> {
  const chunks = packIntoChunks(items);
  const batchSize = 400;

  for (let i = 0; i < chunks.length; i += batchSize) {
    const slice = chunks.slice(i, i + batchSize);
    const batch = writeBatch(db);
    slice.forEach((chunkItems, idx) => {
      const chunkIndex = i + idx;
      const chunkRef = doc(db, CENTRAL_STORE_COLLECTION, `${prefix}_chunk_${chunkIndex}`);
      batch.set(chunkRef, {
        index: chunkIndex,
        version,
        count: chunkItems.length,
        items: chunkItems,
      });
    });
    await batch.commit();
  }

  return chunks.length;
}

/**
 * Reads all chunk documents for a domain prefix in parallel directly from server (with cache fallback).
 */
async function readDomainChunks<T>(prefix: string, chunkCount: number): Promise<T[]> {
  if (!chunkCount || chunkCount <= 0) return [];
  const promises: Promise<T[]>[] = [];

  for (let i = 0; i < chunkCount; i++) {
    const chunkRef = doc(db, CENTRAL_STORE_COLLECTION, `${prefix}_chunk_${i}`);
    promises.push(
      getDocFromServer(chunkRef)
        .catch(() => getDoc(chunkRef))
        .then((snap) => {
          if (snap.exists()) {
            const data = snap.data();
            if (data && Array.isArray(data.items)) {
              return data.items as T[];
            }
          }
          return [];
        })
    );
  }

  const chunkArrays = await Promise.all(promises);
  return chunkArrays.flat();
}

// ==================== ATOMIC CLOUD PUSH FUNCTIONS ====================

export async function syncPetaniToCloud(
  records: PetaniRecord[],
  updatedWilayah?: RegisteredWilayah[],
  isCleared = false
): Promise<void> {
  return enqueueCloudWrite(async () => {
    const path = `${CENTRAL_STORE_COLLECTION}/${MANIFEST_DOC_ID}`;
    try {
      const now = Date.now();
      clientDomainVersions.petaniVersion = now;

      const chunkCount = await writeDomainChunks('petani', records, now);
      const manifestUpdate: Record<string, any> = {
        version: now,
        updatedAt: now,
        deviceId: CLIENT_DEVICE_ID,
        isCleared: isCleared && records.length === 0,
        petaniVersion: now,
        petaniChunks: chunkCount,
        petaniTotal: records.length,
      };

      if (updatedWilayah) {
        clientDomainVersions.wilayahVersion = now;
        manifestUpdate.wilayahVersion = now;
        manifestUpdate.wilayahList = sanitizeForFirestore(updatedWilayah);
      }

      await setDoc(doc(db, CENTRAL_STORE_COLLECTION, MANIFEST_DOC_ID), manifestUpdate, {
        merge: true,
      });
      markCentralSyncVersion(now);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  });
}

export async function syncWilayahToCloud(wilayahList: RegisteredWilayah[]): Promise<void> {
  return enqueueCloudWrite(async () => {
    const path = `${CENTRAL_STORE_COLLECTION}/${MANIFEST_DOC_ID}`;
    try {
      const now = Date.now();
      clientDomainVersions.wilayahVersion = now;

      await setDoc(
        doc(db, CENTRAL_STORE_COLLECTION, MANIFEST_DOC_ID),
        {
          version: now,
          updatedAt: now,
          deviceId: CLIENT_DEVICE_ID,
          wilayahVersion: now,
          wilayahList: sanitizeForFirestore(wilayahList),
        },
        { merge: true }
      );
      markCentralSyncVersion(now);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  });
}

export async function syncDesaToCloud(desaList: RegisteredDesa[]): Promise<void> {
  return enqueueCloudWrite(async () => {
    const path = `${CENTRAL_STORE_COLLECTION}/${MANIFEST_DOC_ID}`;
    try {
      const now = Date.now();
      clientDomainVersions.desaVersion = now;

      const chunkCount = await writeDomainChunks('desa', desaList, now);
      await setDoc(
        doc(db, CENTRAL_STORE_COLLECTION, MANIFEST_DOC_ID),
        {
          version: now,
          updatedAt: now,
          deviceId: CLIENT_DEVICE_ID,
          desaVersion: now,
          desaChunks: chunkCount,
          desaTotal: desaList.length,
        },
        { merge: true }
      );
      markCentralSyncVersion(now);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  });
}

export async function syncKartuTaniToCloud(records: TransaksiKartuTani[]): Promise<void> {
  return enqueueCloudWrite(async () => {
    const path = `${CENTRAL_STORE_COLLECTION}/${MANIFEST_DOC_ID}`;
    try {
      const now = Date.now();
      clientDomainVersions.kartuTaniVersion = now;

      const chunkCount = await writeDomainChunks('kartu_tani', records, now);
      await setDoc(
        doc(db, CENTRAL_STORE_COLLECTION, MANIFEST_DOC_ID),
        {
          version: now,
          updatedAt: now,
          deviceId: CLIENT_DEVICE_ID,
          kartuTaniVersion: now,
          kartuTaniChunks: chunkCount,
          kartuTaniTotal: records.length,
        },
        { merge: true }
      );
      markCentralSyncVersion(now);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  });
}

export async function syncIpubersToCloud(records: TransaksiIpubers[]): Promise<void> {
  return enqueueCloudWrite(async () => {
    const path = `${CENTRAL_STORE_COLLECTION}/${MANIFEST_DOC_ID}`;
    try {
      const now = Date.now();
      clientDomainVersions.ipubersVersion = now;

      const chunkCount = await writeDomainChunks('ipubers', records, now);
      await setDoc(
        doc(db, CENTRAL_STORE_COLLECTION, MANIFEST_DOC_ID),
        {
          version: now,
          updatedAt: now,
          deviceId: CLIENT_DEVICE_ID,
          ipubersVersion: now,
          ipubersChunks: chunkCount,
          ipubersTotal: records.length,
        },
        { merge: true }
      );
      markCentralSyncVersion(now);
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
    const path = `${CENTRAL_STORE_COLLECTION}/${MANIFEST_DOC_ID}`;
    try {
      const now = Date.now();
      clientDomainVersions.usersVersion = now;

      const cleanUsers = deduplicateUsers(usersList).filter(
        (u) => !deletedUsernames.includes(u.username.trim().toLowerCase())
      );

      await setDoc(
        doc(db, CENTRAL_STORE_COLLECTION, MANIFEST_DOC_ID),
        {
          version: now,
          updatedAt: now,
          deviceId: CLIENT_DEVICE_ID,
          usersVersion: now,
          usersList: sanitizeForFirestore(cleanUsers),
          deletedUsernames: sanitizeForFirestore(deletedUsernames),
        },
        { merge: true }
      );
      markCentralSyncVersion(now);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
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
    const path = `${CENTRAL_STORE_COLLECTION}/${MANIFEST_DOC_ID}`;
    try {
      const now = Date.now();

      clientDomainVersions.petaniVersion = now;
      clientDomainVersions.wilayahVersion = now;
      clientDomainVersions.desaVersion = now;
      clientDomainVersions.kartuTaniVersion = now;
      clientDomainVersions.ipubersVersion = now;
      clientDomainVersions.usersVersion = now;

      const [petaniChunks, desaChunks, ktChunks, ipChunks] = await Promise.all([
        writeDomainChunks('petani', payload.records, now),
        writeDomainChunks('desa', payload.desaList, now),
        writeDomainChunks('kartu_tani', payload.kartuTaniRecords, now),
        writeDomainChunks('ipubers', payload.ipubersRecords, now),
      ]);

      const delUsers = payload.deletedUsernames || getDeletedUsernames();
      const cleanUsers = deduplicateUsers(payload.usersList).filter(
        (u) => !delUsers.includes(u.username.trim().toLowerCase())
      );

      const fullManifest: CentralSyncManifest = {
        version: now,
        updatedAt: now,
        deviceId: CLIENT_DEVICE_ID,
        isCleared: Boolean(payload.isCleared),
        petaniVersion: now,
        petaniChunks,
        petaniTotal: payload.records.length,
        kartuTaniVersion: now,
        kartuTaniChunks: ktChunks,
        kartuTaniTotal: payload.kartuTaniRecords.length,
        ipubersVersion: now,
        ipubersChunks: ipChunks,
        ipubersTotal: payload.ipubersRecords.length,
        desaVersion: now,
        desaChunks,
        desaTotal: payload.desaList.length,
        wilayahVersion: now,
        usersVersion: now,
        wilayahList: sanitizeForFirestore(payload.wilayahList),
        usersList: sanitizeForFirestore(cleanUsers),
        deletedUsernames: sanitizeForFirestore(delUsers),
      };

      await setDoc(doc(db, CENTRAL_STORE_COLLECTION, MANIFEST_DOC_ID), fullManifest, {
        merge: true,
      });
      markCentralSyncVersion(now);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  });
}

// ==================== REAL-TIME CENTRALIZED SUBSCRIPTION ====================

export interface CentralStoreCallbacks {
  getLocalFallbackState: () => Promise<{
    records: PetaniRecord[];
    wilayahList: RegisteredWilayah[];
    desaList: RegisteredDesa[];
    kartuTaniRecords: TransaksiKartuTani[];
    ipubersRecords: TransaksiIpubers[];
    usersList: UserAccount[];
    deletedUsernames: string[];
    isCleared: boolean;
  }>;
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
 * Helper to merge local + legacy + remote states when bootstrapping or rescuing pre-migration data
 */
async function bootstrapOrRescueCentralState(
  callbacks: CentralStoreCallbacks,
  existingManifest?: CentralSyncManifest
): Promise<void> {
  const localState = await callbacks.getLocalFallbackState();
  const [
    legacyPetani,
    legacyWilayah,
    legacyDesa,
    legacyKartuTani,
    legacyIpubers,
    legacyUsers,
    existingPetani,
    existingDesa,
    existingKt,
    existingIp,
  ] = await Promise.all([
    fetchLegacyPetaniRecords(),
    fetchLegacyWilayahList(),
    fetchLegacyDesaList(),
    fetchLegacyKartuTani(),
    fetchLegacyIpubers(),
    fetchLegacyUsers(),
    existingManifest ? readDomainChunks<PetaniRecord>('petani', existingManifest.petaniChunks || 0) : Promise.resolve([]),
    existingManifest ? readDomainChunks<RegisteredDesa>('desa', existingManifest.desaChunks || 0) : Promise.resolve([]),
    existingManifest
      ? readDomainChunks<TransaksiKartuTani>('kartu_tani', existingManifest.kartuTaniChunks || 0)
      : Promise.resolve([]),
    existingManifest
      ? readDomainChunks<TransaksiIpubers>('ipubers', existingManifest.ipubersChunks || 0)
      : Promise.resolve([]),
  ]);

  const mergedPetaniMap = new Map<string, PetaniRecord>();
  localState.records.forEach((r) => r?.id && mergedPetaniMap.set(r.id, r));
  legacyPetani.forEach((r) => r?.id && mergedPetaniMap.set(r.id, r));
  existingPetani.forEach((r) => r?.id && mergedPetaniMap.set(r.id, r));
  const finalPetani = Array.from(mergedPetaniMap.values());

  const mergedWilayah: RegisteredWilayah[] = [];
  const addUniqueWilayah = (w?: RegisteredWilayah) => {
    if (!w || !w.namaKabupaten || !w.namaKecamatan) return;
    const kab = w.namaKabupaten.trim();
    const kec = w.namaKecamatan.trim();
    if (!kab || !kec) return;
    if (
      !mergedWilayah.some(
        (rw) =>
          rw.namaKabupaten.trim().toLowerCase() === kab.toLowerCase() &&
          rw.namaKecamatan.trim().toLowerCase() === kec.toLowerCase()
      )
    ) {
      mergedWilayah.push({ namaKabupaten: kab, namaKecamatan: kec });
    }
  };

  (existingManifest?.wilayahList || []).forEach(addUniqueWilayah);
  legacyWilayah.forEach(addUniqueWilayah);
  localState.wilayahList.forEach(addUniqueWilayah);
  finalPetani.forEach((r) => {
    if (r.kabupaten && r.kecamatan) {
      addUniqueWilayah({ namaKabupaten: r.kabupaten, namaKecamatan: r.kecamatan });
    }
  });

  const mergedDesa: RegisteredDesa[] = [];
  const addUniqueDesa = (d?: RegisteredDesa) => {
    if (!d || !d.kodeDesa || !d.namaDesa) return;
    if (
      !mergedDesa.some(
        (rd) =>
          rd.kodeDesa.trim().toLowerCase() === d.kodeDesa.trim().toLowerCase() &&
          rd.namaKabupaten.trim().toLowerCase() === (d.namaKabupaten || '').trim().toLowerCase()
      )
    ) {
      mergedDesa.push(d);
    }
  };
  existingDesa.forEach(addUniqueDesa);
  legacyDesa.forEach(addUniqueDesa);
  localState.desaList.forEach(addUniqueDesa);

  const mergedKtMap = new Map<string, TransaksiKartuTani>();
  localState.kartuTaniRecords.forEach((r) => r?.id && mergedKtMap.set(r.id, r));
  legacyKartuTani.forEach((r) => r?.id && mergedKtMap.set(r.id, r));
  existingKt.forEach((r) => r?.id && mergedKtMap.set(r.id, r));
  const finalKartuTani = Array.from(mergedKtMap.values());

  const mergedIpMap = new Map<string, TransaksiIpubers>();
  localState.ipubersRecords.forEach((r) => r?.id && mergedIpMap.set(r.id, r));
  legacyIpubers.forEach((r) => r?.id && mergedIpMap.set(r.id, r));
  existingIp.forEach((r) => r?.id && mergedIpMap.set(r.id, r));
  const finalIpubers = Array.from(mergedIpMap.values());

  const delUsers = Array.from(
    new Set([...(existingManifest?.deletedUsernames || []), ...localState.deletedUsernames])
  );
  const finalUsers = deduplicateUsers([
    ...(existingManifest?.usersList || []),
    ...legacyUsers,
    ...localState.usersList,
    ...DEFAULT_USERS,
  ]).filter((u) => !delUsers.includes(u.username.trim().toLowerCase()));

  callbacks.onWilayahUpdated(mergedWilayah);
  callbacks.onDesaUpdated(mergedDesa);
  callbacks.onUsersUpdated(finalUsers, delUsers);
  callbacks.onPetaniUpdated(finalPetani, false);
  callbacks.onKartuTaniUpdated(finalKartuTani);
  callbacks.onIpubersUpdated(finalIpubers);

  await syncFullStateToCloud({
    records: finalPetani,
    wilayahList: mergedWilayah,
    desaList: mergedDesa,
    kartuTaniRecords: finalKartuTani,
    ipubersRecords: finalIpubers,
    usersList: finalUsers,
    deletedUsernames: delUsers,
    isCleared: false,
  });
}

/**
 * Subscribes to the single central manifest document in Firestore.
 * Automatically keeps all devices in real-time sync without manual push/pull or refreshing.
 */
export function subscribeCentralStore(callbacks: CentralStoreCallbacks): () => void {
  const manifestRef = doc(db, CENTRAL_STORE_COLLECTION, MANIFEST_DOC_ID);
  let isInitialSnapshot = true;
  let isDestroyed = false;

  callbacks.onSyncStatusChange?.({ isSyncing: true, isConnected: false });

  const unsubscribe = onSnapshot(
    manifestRef,
    async (docSnap) => {
      if (isDestroyed) return;

      try {
        // Case 1: Central manifest does not exist yet on Firestore -> Bootstrap from legacy collections & local storage
        if (!docSnap.exists()) {
          if (docSnap.metadata.fromCache) {
            return;
          }
          callbacks.onSyncStatusChange?.({ isSyncing: true, isConnected: true });
          await bootstrapOrRescueCentralState(callbacks);
          if (isDestroyed) return;
          isInitialSnapshot = false;
          callbacks.onSyncStatusChange?.({
            isSyncing: false,
            isConnected: true,
            lastSyncedAt: Date.now(),
          });
          return;
        }

        // Case 2: Central manifest exists
        const manifest = docSnap.data() as CentralSyncManifest;

        // If a local write is actively in progress or this snapshot is an echo of our own tab's write, ignore
        if (
          isCloudWriteInProgress() ||
          (!isInitialSnapshot && manifest.deviceId === CLIENT_DEVICE_ID)
        ) {
          isInitialSnapshot = false;
          callbacks.onSyncStatusChange?.({
            isSyncing: isCloudWriteInProgress(),
            isConnected: true,
            lastSyncedAt: Date.now(),
          });
          return;
        }

        callbacks.onSyncStatusChange?.({ isSyncing: true, isConnected: true });

        // On initial boot: if remote central store has 0 petani records (and was not explicitly cleared),
        // OR if this browser has never synced with central store yet and has more local records than remote,
        // rescue and merge local/legacy data into the central store so zero data is ever lost.
        if (isInitialSnapshot && !manifest.isCleared) {
          const remotePetaniTotal = manifest.petaniTotal || 0;
          if (remotePetaniTotal === 0 || !hasCentralSyncVersion()) {
            const localState = await callbacks.getLocalFallbackState();
            let shouldRescue =
              localState.records.length > remotePetaniTotal ||
              (!hasCentralSyncVersion() &&
                (localState.wilayahList.length > (manifest.wilayahList || []).length ||
                  localState.desaList.length > (manifest.desaTotal || 0) ||
                  localState.kartuTaniRecords.length > (manifest.kartuTaniTotal || 0) ||
                  localState.ipubersRecords.length > (manifest.ipubersTotal || 0))) ||
              (remotePetaniTotal === 0 &&
                (localState.wilayahList.length > (manifest.wilayahList || []).length ||
                  localState.desaList.length > (manifest.desaTotal || 0) ||
                  localState.kartuTaniRecords.length > (manifest.kartuTaniTotal || 0) ||
                  localState.ipubersRecords.length > (manifest.ipubersTotal || 0)));

            if (!shouldRescue && remotePetaniTotal === 0) {
              const legacyPetani = await fetchLegacyPetaniRecords();
              if (legacyPetani.length > 0) {
                shouldRescue = true;
              }
            }

            if (shouldRescue) {
              await bootstrapOrRescueCentralState(callbacks, manifest);
              if (isDestroyed) return;
              isInitialSnapshot = false;
              callbacks.onSyncStatusChange?.({
                isSyncing: false,
                isConnected: true,
                lastSyncedAt: Date.now(),
              });
              return;
            }
          }
        }

        // 1. Wilayah Sync (embedded directly in manifest for 0-latency update)
        if (
          isInitialSnapshot ||
          (manifest.wilayahVersion && manifest.wilayahVersion !== clientDomainVersions.wilayahVersion)
        ) {
          clientDomainVersions.wilayahVersion = manifest.wilayahVersion || manifest.version || 1;
          if (Array.isArray(manifest.wilayahList)) {
            callbacks.onWilayahUpdated(manifest.wilayahList);
          }
        }

        // 2. Users Sync (embedded directly in manifest for 0-latency update)
        if (
          isInitialSnapshot ||
          (manifest.usersVersion && manifest.usersVersion !== clientDomainVersions.usersVersion)
        ) {
          clientDomainVersions.usersVersion = manifest.usersVersion || manifest.version || 1;
          if (Array.isArray(manifest.usersList) && manifest.usersList.length > 0) {
            const delList = Array.isArray(manifest.deletedUsernames)
              ? manifest.deletedUsernames
              : getDeletedUsernames();
            const cleanUsers = deduplicateUsers(manifest.usersList).filter(
              (u) => !delList.includes(u.username.trim().toLowerCase())
            );
            callbacks.onUsersUpdated(cleanUsers, delList);
          }
        }

        // 3. Fetch any chunked domains whose version changed in parallel
        const chunkPromises: Promise<void>[] = [];

        if (
          isInitialSnapshot ||
          (manifest.petaniVersion && manifest.petaniVersion !== clientDomainVersions.petaniVersion)
        ) {
          const targetVer = manifest.petaniVersion || manifest.version || 1;
          chunkPromises.push(
            readDomainChunks<PetaniRecord>('petani', manifest.petaniChunks || 0).then((items) => {
              if (isDestroyed) return;
              clientDomainVersions.petaniVersion = targetVer;
              callbacks.onPetaniUpdated(items, Boolean(manifest.isCleared));

              // Also auto-ensure any kabupaten/kecamatan in remote petani records are in wilayahList
              if (items.length > 0) {
                const currentWilayah = Array.isArray(manifest.wilayahList)
                  ? [...manifest.wilayahList]
                  : [];
                let wilayahAdded = false;
                items.forEach((r) => {
                  if (r.kabupaten && r.kecamatan) {
                    const kab = r.kabupaten.trim();
                    const kec = r.kecamatan.trim();
                    if (
                      kab &&
                      kec &&
                      !currentWilayah.some(
                        (w) =>
                          w.namaKabupaten.trim().toLowerCase() === kab.toLowerCase() &&
                          w.namaKecamatan.trim().toLowerCase() === kec.toLowerCase()
                      )
                    ) {
                      currentWilayah.push({ namaKabupaten: kab, namaKecamatan: kec });
                      wilayahAdded = true;
                    }
                  }
                });
                if (wilayahAdded) {
                  callbacks.onWilayahUpdated(currentWilayah);
                }
              }
            })
          );
        }

        if (
          isInitialSnapshot ||
          (manifest.desaVersion && manifest.desaVersion !== clientDomainVersions.desaVersion)
        ) {
          const targetVer = manifest.desaVersion || manifest.version || 1;
          chunkPromises.push(
            readDomainChunks<RegisteredDesa>('desa', manifest.desaChunks || 0).then((items) => {
              if (isDestroyed) return;
              clientDomainVersions.desaVersion = targetVer;
              callbacks.onDesaUpdated(items);
            })
          );
        }

        if (
          isInitialSnapshot ||
          (manifest.kartuTaniVersion &&
            manifest.kartuTaniVersion !== clientDomainVersions.kartuTaniVersion)
        ) {
          const targetVer = manifest.kartuTaniVersion || manifest.version || 1;
          chunkPromises.push(
            readDomainChunks<TransaksiKartuTani>('kartu_tani', manifest.kartuTaniChunks || 0).then(
              (items) => {
                if (isDestroyed) return;
                clientDomainVersions.kartuTaniVersion = targetVer;
                callbacks.onKartuTaniUpdated(items);
              }
            )
          );
        }

        if (
          isInitialSnapshot ||
          (manifest.ipubersVersion &&
            manifest.ipubersVersion !== clientDomainVersions.ipubersVersion)
        ) {
          const targetVer = manifest.ipubersVersion || manifest.version || 1;
          chunkPromises.push(
            readDomainChunks<TransaksiIpubers>('ipubers', manifest.ipubersChunks || 0).then(
              (items) => {
                if (isDestroyed) return;
                clientDomainVersions.ipubersVersion = targetVer;
                callbacks.onIpubersUpdated(items);
              }
            )
          );
        }

        if (chunkPromises.length > 0) {
          await Promise.all(chunkPromises);
        }

        markCentralSyncVersion(manifest.version || Date.now());
        isInitialSnapshot = false;
        callbacks.onSyncStatusChange?.({
          isSyncing: false,
          isConnected: true,
          lastSyncedAt: manifest.updatedAt || Date.now(),
        });
      } catch (error) {
        isInitialSnapshot = false;
        callbacks.onSyncStatusChange?.({ isSyncing: false, isConnected: false });
        handleFirestoreError(
          error,
          OperationType.GET,
          `${CENTRAL_STORE_COLLECTION}/${MANIFEST_DOC_ID}`
        );
      }
    },
    (error) => {
      isInitialSnapshot = false;
      callbacks.onSyncStatusChange?.({ isSyncing: false, isConnected: false });
      handleFirestoreError(
        error,
        OperationType.GET,
        `${CENTRAL_STORE_COLLECTION}/${MANIFEST_DOC_ID}`
      );
    }
  );

  return () => {
    isDestroyed = true;
    unsubscribe();
  };
}

// ==================== LEGACY MIGRATION & FALLBACK HELPERS ====================

async function fetchLegacyPetaniRecords(): Promise<PetaniRecord[]> {
  try {
    const snapshot = await getDocs(collection(db, PETANI_COLLECTION));
    const items: PetaniRecord[] = [];
    snapshot.forEach((docSnap) => {
      const data = docSnap.data() as PetaniRecord;
      if (data && data.id) items.push(data);
    });
    return items;
  } catch {
    return [];
  }
}

async function fetchLegacyWilayahList(): Promise<RegisteredWilayah[]> {
  try {
    const snapshot = await getDocs(collection(db, WILAYAH_COLLECTION));
    const items: RegisteredWilayah[] = [];
    snapshot.forEach((docSnap) => {
      const data = docSnap.data() as RegisteredWilayah;
      if (data && data.namaKabupaten && data.namaKecamatan) items.push(data);
    });
    return items;
  } catch {
    return [];
  }
}

async function fetchLegacyDesaList(): Promise<RegisteredDesa[]> {
  try {
    const snapshot = await getDocs(collection(db, DESA_COLLECTION));
    const items: RegisteredDesa[] = [];
    snapshot.forEach((docSnap) => {
      const data = docSnap.data() as RegisteredDesa;
      if (data && data.kodeDesa && data.namaDesa) items.push(data);
    });
    return items;
  } catch {
    return [];
  }
}

async function fetchLegacyKartuTani(): Promise<TransaksiKartuTani[]> {
  try {
    const snapshot = await getDocs(collection(db, KARTU_TANI_COLLECTION));
    const items: TransaksiKartuTani[] = [];
    snapshot.forEach((docSnap) => {
      const data = docSnap.data() as TransaksiKartuTani;
      if (data && data.id) items.push(data);
    });
    return items;
  } catch {
    return [];
  }
}

async function fetchLegacyIpubers(): Promise<TransaksiIpubers[]> {
  try {
    const snapshot = await getDocs(collection(db, IPUBERS_COLLECTION));
    const items: TransaksiIpubers[] = [];
    snapshot.forEach((docSnap) => {
      const data = docSnap.data() as TransaksiIpubers;
      if (data && data.id) items.push(data);
    });
    return items;
  } catch {
    return [];
  }
}

async function fetchLegacyUsers(): Promise<UserAccount[]> {
  try {
    const snapshot = await getDocs(collection(db, USERS_COLLECTION));
    const items: UserAccount[] = [];
    snapshot.forEach((docSnap) => {
      const data = docSnap.data() as UserAccount;
      if (data && data.id) items.push(data);
    });
    return items;
  } catch {
    return [];
  }
}

// ==================== ON-DEMAND FETCH & COMPATIBILITY EXPORTS ====================

export async function fetchCentralSnapshot(): Promise<{
  records: PetaniRecord[];
  wilayahList: RegisteredWilayah[];
  desaList: RegisteredDesa[];
  kartuTaniRecords: TransaksiKartuTani[];
  ipubersRecords: TransaksiIpubers[];
  usersList: UserAccount[];
  deletedUsernames: string[];
  isCleared: boolean;
} | null> {
  const path = `${CENTRAL_STORE_COLLECTION}/${MANIFEST_DOC_ID}`;
  try {
    const manifestRef = doc(db, CENTRAL_STORE_COLLECTION, MANIFEST_DOC_ID);
    const snap = await getDocFromServer(manifestRef).catch(() => getDoc(manifestRef));
    if (!snap.exists()) return null;
    const manifest = snap.data() as CentralSyncManifest;

    const [records, desaList, kartuTaniRecords, ipubersRecords] = await Promise.all([
      readDomainChunks<PetaniRecord>('petani', manifest.petaniChunks || 0),
      readDomainChunks<RegisteredDesa>('desa', manifest.desaChunks || 0),
      readDomainChunks<TransaksiKartuTani>('kartu_tani', manifest.kartuTaniChunks || 0),
      readDomainChunks<TransaksiIpubers>('ipubers', manifest.ipubersChunks || 0),
    ]);

    clientDomainVersions.petaniVersion = manifest.petaniVersion || manifest.version || 1;
    clientDomainVersions.wilayahVersion = manifest.wilayahVersion || manifest.version || 1;
    clientDomainVersions.desaVersion = manifest.desaVersion || manifest.version || 1;
    clientDomainVersions.kartuTaniVersion = manifest.kartuTaniVersion || manifest.version || 1;
    clientDomainVersions.ipubersVersion = manifest.ipubersVersion || manifest.version || 1;
    clientDomainVersions.usersVersion = manifest.usersVersion || manifest.version || 1;
    markCentralSyncVersion(manifest.version || Date.now());

    return {
      records,
      wilayahList: Array.isArray(manifest.wilayahList) ? manifest.wilayahList : [],
      desaList,
      kartuTaniRecords,
      ipubersRecords,
      usersList: Array.isArray(manifest.usersList) ? manifest.usersList : [],
      deletedUsernames: Array.isArray(manifest.deletedUsernames) ? manifest.deletedUsernames : [],
      isCleared: Boolean(manifest.isCleared),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
    return null;
  }
}

export async function savePetaniRecordsBatch(records: PetaniRecord[]): Promise<void> {
  return syncPetaniToCloud(records);
}

export async function saveWilayahListFirestore(list: RegisteredWilayah[]): Promise<void> {
  return syncWilayahToCloud(list);
}

export async function saveDesaListFirestore(list: RegisteredDesa[]): Promise<void> {
  return syncDesaToCloud(list);
}

export async function saveKartuTaniBatch(items: TransaksiKartuTani[]): Promise<void> {
  return syncKartuTaniToCloud(items);
}

export async function saveIpubersBatch(items: TransaksiIpubers[]): Promise<void> {
  return syncIpubersToCloud(items);
}

export async function saveUsersBatch(users: UserAccount[]): Promise<void> {
  return syncUsersToCloud(users, getDeletedUsernames());
}
