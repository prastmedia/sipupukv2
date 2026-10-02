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
  computeCompactTableChecksum,
  computeUnifiedDbChecksum,
  enrichWilayahFromDatasets,
  saveSingleDatabaseToDB,
  saveRawSingleDatabaseSnapshotToDB,
  SingleDatabaseSnapshot,
  UnpackedSingleDatabase,
  incrementPendingMongoPush,
  clearPendingMongoPush,
} from './dbStorage';

export const CLIENT_DEVICE_ID = `dev_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;

export interface MongoCompressionStats {
  rawBytes: number;
  compressedBytes: number;
  savedPercent: number;
}

export interface MongoOnlineMetadata {
  v: 4;
  dbChecksum: string;
  updatedAt: number;
  isCleared: boolean;
  mongoConnected: boolean;
  mongoCluster: string;
  mongoDatabase: string;
  compressionStats: MongoCompressionStats;
  wilayahList: RegisteredWilayah[];
  usersList: UserAccount[];
  deletedUsernames: string[];
  counts: {
    petani: number;
    desa: number;
    kt: number;
    ip: number;
    wilayah: number;
    users: number;
  };
}

export interface CloudSyncStatus {
  isSyncing: boolean;
  isConnected: boolean;
  lastSyncedAt?: number;
  progressLabel?: string;
}

/**
 * Checks connection & fetches lightweight metadata from MongoDB Atlas (`GET /api/single-db/checksum`)
 */
export async function fetchMongoMetadata(): Promise<MongoOnlineMetadata | null> {
  if (typeof window === 'undefined') return null;
  try {
    const resp = await fetch('/api/single-db/checksum', { cache: 'no-store' });
    if (!resp.ok) return null;
    const data = await resp.json();
    return data as MongoOnlineMetadata;
  } catch {
    return null;
  }
}

export async function testDatabaseConnection(): Promise<boolean> {
  const meta = await fetchMongoMetadata();
  return Boolean(meta?.mongoConnected);
}

/**
 * Pulls and unpacks the compressed database from MongoDB Atlas on user confirmation after login,
 * reporting progress stages for the loading animation and saving to Local Storage & IndexedDB.
 */
export async function pullDatabaseFromMongo(
  onProgress?: (percent: number, stage: string) => void
): Promise<{
  unpacked: UnpackedSingleDatabase;
  compressionStats: MongoCompressionStats;
  mongoConnected: boolean;
} | null> {
  if (typeof window === 'undefined') return null;

  onProgress?.(15, 'Menghubungkan ke Cluster0 MongoDB Atlas (sipupuk_single_db)...');
  await new Promise((r) => setTimeout(r, 180));

  onProgress?.(40, 'Mengunduh & mendekompresi paket data biner GZIP Level-9...');
  const resp = await fetch('/api/single-db', { cache: 'no-store' });
  if (!resp.ok) {
    throw new Error('Gagal mengunduh database dari server MongoDB Atlas.');
  }

  const serverSnap = await resp.json();
  if (!serverSnap || serverSnap.v !== 4) {
    throw new Error('Format respons database tidak valid.');
  }

  onProgress?.(70, 'Mengekstrak tabel Master e-RDKK, Kartu Tani, i-Pubers & Wilayah...');
  await new Promise((r) => setTimeout(r, 180));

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

  onProgress?.(90, 'Menyimpan database ke Local Storage & IndexedDB perangkat...');
  await new Promise((r) => setTimeout(r, 150));

  const snapChecksum =
    typeof serverSnap.dbChecksum === 'string' && serverSnap.dbChecksum
      ? serverSnap.dbChecksum
      : '';

  const rawSnapshot: SingleDatabaseSnapshot = {
    v: 4,
    dbChecksum: snapChecksum,
    updatedAt: Number(serverSnap.updatedAt) || Date.now(),
    isCleared: isCleared && petaniRecords.length === 0,
    wilayahList: finalWilayah,
    usersList: cleanUsers,
    deletedUsernames: delUsers,
    desa:
      serverSnap.desa?.v === 3 ? serverSnap.desa : packDesaCompact(desaList),
    petani:
      serverSnap.petani?.v === 3 ? serverSnap.petani : packPetaniCompact(petaniRecords),
    kartuTani:
      serverSnap.kartuTani?.v === 3 ? serverSnap.kartuTani : packKartuTaniCompact(ktRecords),
    ipubers:
      serverSnap.ipubers?.v === 3 ? serverSnap.ipubers : packIpubersCompact(ipRecords),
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

  clearPendingMongoPush();
  onProgress?.(100, 'Database berhasil dimuat & siap digunakan!');

  const compressionStats: MongoCompressionStats = serverSnap.compressionStats || {
    rawBytes: 0,
    compressedBytes: 0,
    savedPercent: 88,
  };

  return {
    mongoConnected: Boolean(serverSnap.mongoConnected),
    compressionStats,
    unpacked: {
      dbChecksum: snapChecksum || savedChecksum,
      updatedAt: rawSnapshot.updatedAt,
      isCleared: rawSnapshot.isCleared,
      records: petaniRecords,
      wilayahList: finalWilayah,
      desaList,
      kartuTaniRecords: ktRecords,
      ipubersRecords: ipRecords,
      usersList: cleanUsers,
      deletedUsernames: delUsers,
    },
  };
}

/**
 * Manual Push to MongoDB Atlas (Strictly for Super Admin after finishing data input/edits).
 * Packs data with dictionary encoding + sends to server for GZIP Level-9 binary storage in MongoDB.
 */
export async function pushDatabaseToMongo(
  payload: {
    userRole: string;
    records: PetaniRecord[];
    wilayahList: RegisteredWilayah[];
    desaList: RegisteredDesa[];
    kartuTaniRecords: TransaksiKartuTani[];
    ipubersRecords: TransaksiIpubers[];
    usersList: UserAccount[];
    deletedUsernames?: string[];
    isCleared?: boolean;
  },
  onProgress?: (percent: number, stage: string) => void
): Promise<{
  ok: boolean;
  dbChecksum: string;
  updatedAt: number;
  compressionStats: MongoCompressionStats;
}> {
  if (payload.userRole !== 'super_admin') {
    throw new Error(
      'Akses Ditolak: Hanya akun Super Admin yang dapat melakukan Push Database ke MongoDB Atlas.'
    );
  }

  onProgress?.(20, 'Mengindeks kamus & mengompresi struktur tabel lokal...');
  await new Promise((r) => setTimeout(r, 120));

  const isCleared = Boolean(payload.isCleared) && payload.records.length === 0;
  const delUsers = payload.deletedUsernames || getDeletedUsernames();
  const cleanUsers = deduplicateUsers([...payload.usersList, ...DEFAULT_USERS]).filter(
    (u) => !delUsers.includes(u.username.trim().toLowerCase())
  );

  const cleanWilayah = isCleared
    ? payload.wilayahList
    : enrichWilayahFromDatasets(
        payload.wilayahList,
        payload.records,
        payload.desaList,
        payload.kartuTaniRecords,
        payload.ipubersRecords
      );

  const desaCompact = packDesaCompact(payload.desaList);
  const petaniCompact = packPetaniCompact(payload.records);
  const ktCompact = packKartuTaniCompact(payload.kartuTaniRecords);
  const ipCompact = packIpubersCompact(payload.ipubersRecords);

  const dbChecksum = computeUnifiedDbChecksum({
    isCleared,
    wilayahList: cleanWilayah,
    usersList: cleanUsers,
    deletedUsernames: delUsers,
    desaChecksum: computeCompactTableChecksum(desaCompact),
    petaniChecksum: computeCompactTableChecksum(petaniCompact),
    kartuTaniChecksum: computeCompactTableChecksum(ktCompact),
    ipubersChecksum: computeCompactTableChecksum(ipCompact),
  });

  onProgress?.(50, 'Menyimpan snapshot terbaru ke Local Storage & IndexedDB...');
  const now = Date.now();

  await saveRawSingleDatabaseSnapshotToDB(
    {
      v: 4,
      dbChecksum,
      updatedAt: now,
      isCleared,
      wilayahList: cleanWilayah,
      usersList: cleanUsers,
      deletedUsernames: delUsers,
      desa: desaCompact,
      petani: petaniCompact,
      kartuTani: ktCompact,
      ipubers: ipCompact,
    },
    {
      records: payload.records,
      wilayahList: cleanWilayah,
      desaList: payload.desaList,
      kartuTaniRecords: payload.kartuTaniRecords,
      ipubersRecords: payload.ipubersRecords,
      usersList: cleanUsers,
      deletedUsernames: delUsers,
    }
  );

  onProgress?.(75, 'Mengunggah & mengompresi biner GZIP Level-9 ke MongoDB Atlas (Cluster0)...');

  const resp = await fetch('/api/single-db/commit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      v: 4,
      userRole: payload.userRole,
      dbChecksum,
      updatedAt: now,
      deviceId: CLIENT_DEVICE_ID,
      isCleared,
      wilayahList: cleanWilayah,
      usersList: cleanUsers,
      deletedUsernames: delUsers,
      desa: desaCompact,
      petani: petaniCompact,
      kartuTani: ktCompact,
      ipubers: ipCompact,
    }),
  });

  if (!resp.ok) {
    const errData = await resp.json().catch(() => ({}));
    throw new Error(errData.error || 'Gagal melakukan Push Database ke MongoDB Atlas.');
  }

  const result = await resp.json();
  clearPendingMongoPush();
  onProgress?.(100, 'Push Database ke MongoDB Atlas selesai!');

  return {
    ok: true,
    dbChecksum: result.dbChecksum || dbChecksum,
    updatedAt: result.updatedAt || now,
    compressionStats: result.compressionStats || {
      rawBytes: 0,
      compressedBytes: 0,
      savedPercent: 88,
    },
  };
}

// ============================================================================
// LOCAL STORAGE & INDEXEDDB STAGE SAVERS (Saves locally + marks pending push)
// ============================================================================

async function saveLocalStagedChanges(payload: {
  records: PetaniRecord[];
  wilayahList: RegisteredWilayah[];
  desaList: RegisteredDesa[];
  kartuTaniRecords: TransaksiKartuTani[];
  ipubersRecords: TransaksiIpubers[];
  usersList: UserAccount[];
  deletedUsernames: string[];
  isCleared: boolean;
}): Promise<void> {
  incrementPendingMongoPush(1);
  await saveSingleDatabaseToDB(payload);
}

export async function syncWilayahToCloud(wilayahList: RegisteredWilayah[]): Promise<void> {
  await saveLocalStagedChanges({
    records: getStoredMasterRecords() || [],
    wilayahList,
    desaList: getStoredDesaList(),
    kartuTaniRecords: getStoredTransaksiKartuTani(),
    ipubersRecords: getStoredTransaksiIpubers(),
    usersList: getStoredUsers(),
    deletedUsernames: getDeletedUsernames(),
    isCleared: isDatabaseCleared(),
  });
}

export async function syncUsersToCloud(
  usersList: UserAccount[],
  deletedUsernames: string[] = getDeletedUsernames()
): Promise<void> {
  await saveLocalStagedChanges({
    records: getStoredMasterRecords() || [],
    wilayahList: getStoredWilayahList(),
    desaList: getStoredDesaList(),
    kartuTaniRecords: getStoredTransaksiKartuTani(),
    ipubersRecords: getStoredTransaksiIpubers(),
    usersList,
    deletedUsernames,
    isCleared: isDatabaseCleared(),
  });
}

export async function syncPetaniToCloud(
  records: PetaniRecord[],
  updatedWilayah?: RegisteredWilayah[],
  isCleared = false
): Promise<void> {
  await saveLocalStagedChanges({
    records,
    wilayahList: updatedWilayah || getStoredWilayahList(),
    desaList: getStoredDesaList(),
    kartuTaniRecords: getStoredTransaksiKartuTani(),
    ipubersRecords: getStoredTransaksiIpubers(),
    usersList: getStoredUsers(),
    deletedUsernames: getDeletedUsernames(),
    isCleared: isCleared && records.length === 0,
  });
}

export async function syncDesaToCloud(
  desaList: RegisteredDesa[],
  updatedWilayah?: RegisteredWilayah[]
): Promise<void> {
  await saveLocalStagedChanges({
    records: getStoredMasterRecords() || [],
    wilayahList: updatedWilayah || getStoredWilayahList(),
    desaList,
    kartuTaniRecords: getStoredTransaksiKartuTani(),
    ipubersRecords: getStoredTransaksiIpubers(),
    usersList: getStoredUsers(),
    deletedUsernames: getDeletedUsernames(),
    isCleared: isDatabaseCleared(),
  });
}

export async function syncKartuTaniToCloud(
  records: TransaksiKartuTani[],
  updatedWilayah?: RegisteredWilayah[]
): Promise<void> {
  await saveLocalStagedChanges({
    records: getStoredMasterRecords() || [],
    wilayahList: updatedWilayah || getStoredWilayahList(),
    desaList: getStoredDesaList(),
    kartuTaniRecords: records,
    ipubersRecords: getStoredTransaksiIpubers(),
    usersList: getStoredUsers(),
    deletedUsernames: getDeletedUsernames(),
    isCleared: isDatabaseCleared(),
  });
}

export async function syncIpubersToCloud(
  records: TransaksiIpubers[],
  updatedWilayah?: RegisteredWilayah[]
): Promise<void> {
  await saveLocalStagedChanges({
    records: getStoredMasterRecords() || [],
    wilayahList: updatedWilayah || getStoredWilayahList(),
    desaList: getStoredDesaList(),
    kartuTaniRecords: getStoredTransaksiKartuTani(),
    ipubersRecords: records,
    usersList: getStoredUsers(),
    deletedUsernames: getDeletedUsernames(),
    isCleared: isDatabaseCleared(),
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
  await saveLocalStagedChanges({
    records: payload.records,
    wilayahList: payload.wilayahList,
    desaList: payload.desaList,
    kartuTaniRecords: payload.kartuTaniRecords,
    ipubersRecords: payload.ipubersRecords,
    usersList: payload.usersList,
    deletedUsernames: payload.deletedUsernames || getDeletedUsernames(),
    isCleared: Boolean(payload.isCleared),
  });
}
