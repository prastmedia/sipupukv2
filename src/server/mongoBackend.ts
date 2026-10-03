import express, { Request, Response, Router, Express } from 'express';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { MongoClient, Collection, Binary, Db } from 'mongodb';

// ============================================================================
// SELF-CONTAINED TYPES & CHECKSUM / AUTH HELPERS
// ============================================================================

export interface CompactTablePayload {
  v: 3;
  dict: string[];
  rows: string[];
}

export interface RegisteredWilayah {
  namaKabupaten: string;
  namaKecamatan: string;
}

export interface UserPermissions {
  canViewDashboard: boolean;
  canViewAudit: boolean;
  canViewByNameNik: boolean;
  canViewRekapitulasi: boolean;
  canViewMasterData: boolean;
  canAddFarmer: boolean;
  canEditFarmer: boolean;
  canDeleteFarmer: boolean;
  canImportExcel: boolean;
  canExportExcel: boolean;
  canManageWilayah: boolean;
  canManageUsers: boolean;
  canManageDatabase: boolean;
}

export interface UserAccount {
  id: string;
  username: string;
  password?: string;
  namaLengkap: string;
  email: string;
  role: 'super_admin' | 'verifikator' | 'penyuluh' | 'auditor';
  jabatan: string;
  wilayahTugas: string;
  assignedKabupaten?: string[];
  activeKabupaten?: string;
  isActive: boolean;
  createdAt: string;
  lastLogin?: string;
  permissions?: UserPermissions;
}

export const ALL_PERMISSIONS_GRANTED: UserPermissions = {
  canViewDashboard: true,
  canViewAudit: true,
  canViewByNameNik: true,
  canViewRekapitulasi: true,
  canViewMasterData: true,
  canAddFarmer: true,
  canEditFarmer: true,
  canDeleteFarmer: true,
  canImportExcel: true,
  canExportExcel: true,
  canManageWilayah: true,
  canManageUsers: true,
  canManageDatabase: true,
};

export const DEFAULT_USERS: UserAccount[] = [
  {
    id: 'user-pihc-klt',
    username: 'pihc_klt',
    password: 'klt3310',
    namaLengkap: 'Administrator Admin PUD Kalimantan Timur',
    email: 'admin.pihc.klt@pupuk-indonesia.co.id',
    role: 'super_admin',
    jabatan: 'Koordinator Distribusi Wilayah Admin PUD',
    wilayahTugas: 'Provinsi Kalimantan Timur & Seluruh Wilayah',
    assignedKabupaten: ['ALL'],
    isActive: true,
    createdAt: '2026-01-01 08:00:00',
    permissions: ALL_PERMISSIONS_GRANTED,
  },
];

export function deduplicateUsers(users: UserAccount[]): UserAccount[] {
  if (!Array.isArray(users)) return [...DEFAULT_USERS];
  const seenIds = new Set<string>();
  const seenUsernames = new Set<string>();
  const result: UserAccount[] = [];

  for (const rawUser of users) {
    if (!rawUser || typeof rawUser !== 'object') continue;
    const username = String(rawUser.username || '').trim();
    if (!username) continue;
    const lowerUsername = username.toLowerCase();
    const id = String(rawUser.id || '').trim() || `user-${lowerUsername}`;

    if (seenIds.has(id) || seenUsernames.has(lowerUsername)) {
      continue;
    }
    seenIds.add(id);
    seenUsernames.add(lowerUsername);

    const isSuper = rawUser.role === 'super_admin' || lowerUsername === 'pihc_klt';
    result.push({
      ...rawUser,
      id,
      username,
      role: isSuper ? 'super_admin' : rawUser.role || 'verifikator',
      isActive: isSuper ? true : rawUser.isActive !== false,
      permissions: isSuper ? ALL_PERMISSIONS_GRANTED : rawUser.permissions,
    });
  }

  return result;
}

export function fnv1aHash(str: string, seed = 2166136261): number {
  let h = seed >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function computeCompactTableChecksum(compact: CompactTablePayload): string {
  const dict = Array.isArray(compact?.dict) ? compact.dict : [];
  const rows = Array.isArray(compact?.rows) ? compact.rows : [];
  let h = fnv1aHash(`v3:${dict.length}:${rows.length}`);
  const dLen = dict.length;
  const rLen = rows.length;
  for (let i = 0; i < dLen; i++) {
    h = fnv1aHash(String(dict[i] || ''), h);
  }
  const step = rLen > 10000 ? Math.max(1, Math.floor(rLen / 5000)) : 1;
  for (let i = 0; i < rLen; i += step) {
    h = fnv1aHash(String(rows[i] || ''), h);
  }
  if (rLen > 0) {
    h = fnv1aHash(String(rows[rLen - 1] || ''), h);
  }
  return `${rLen}_${h.toString(16)}`;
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
  let h = fnv1aHash(params.isCleared ? 'CLR1' : 'CLR0');
  for (let i = 0; i < params.wilayahList.length; i++) {
    const w = params.wilayahList[i];
    h = fnv1aHash(`${w.namaKabupaten}|${w.namaKecamatan}`, h);
  }
  for (let i = 0; i < params.usersList.length; i++) {
    const u = params.usersList[i];
    h = fnv1aHash(
      `${u.username}|${u.password}|${u.role}|${(u.assignedKabupaten || []).join(',')}`,
      h
    );
  }
  for (let i = 0; i < params.deletedUsernames.length; i++) {
    h = fnv1aHash(params.deletedUsernames[i], h);
  }
  h = fnv1aHash(params.desaChecksum, h);
  h = fnv1aHash(params.petaniChecksum, h);
  h = fnv1aHash(params.kartuTaniChecksum, h);
  h = fnv1aHash(params.ipubersChecksum, h);
  return `v4_${h.toString(16)}_${params.petaniChecksum}_${params.kartuTaniChecksum}_${params.ipubersChecksum}`;
}

// ============================================================================
// MONGODB ATLAS SINGLE UNIFIED DATABASE CONFIGURATION
// ============================================================================

export const MONGODB_URI =
  process.env.MONGODB_URI ||
  'mongodb+srv://prast15:prast1505@cluster0.pjvjiwl.mongodb.net/?appName=Cluster0';
export const MONGO_DB_NAME = 'sipupuk_single_db';
export const MONGO_COL_NAME = 'unified_state';
export const MONGO_SESSIONS_COL = 'push_sessions';
export const MONGO_CHUNKS_COL = 'push_chunks';
export const MONGO_MAIN_DOC_ID = 'MAIN_STATE';
export const MONGO_GZ_SLICE_BYTES = 10 * 1024 * 1024;

let mongoClient: MongoClient | null = null;
let mongoDb: Db | null = null;
let mongoCol: Collection<{ _id: string; [key: string]: any }> | null = null;
let mongoConnected = false;
let lastMongoError: string | null = null;

export interface CompressionStats {
  rawBytes: number;
  compressedBytes: number;
  savedPercent: number;
}

export interface ServerSingleDbState {
  v: 4;
  dbChecksum: string;
  updatedAt: number;
  deviceId: string;
  isCleared: boolean;
  wilayahList: RegisteredWilayah[];
  usersList: UserAccount[];
  deletedUsernames: string[];
  desa: CompactTablePayload;
  petani: CompactTablePayload;
  kartuTani: CompactTablePayload;
  ipubers: CompactTablePayload;
}

export interface PendingChunkedPushSession {
  pushId: string;
  createdAt: number;
  userRole: string;
  dbChecksum: string;
  updatedAt: number;
  deviceId: string;
  isCleared: boolean;
  wilayahList: RegisteredWilayah[];
  usersList: UserAccount[];
  deletedUsernames: string[];
  encoding: 'gzip_base64' | 'utf8_json';
  totalChunks: number;
  chunks: Map<number, string>;
}

// L1 in-memory push session cache for fast single-container processing
const activePushSessions = new Map<string, PendingChunkedPushSession>();

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DB_FILE_PATH = path.join(DATA_DIR, 'single_unified_db_v4.json');

let lastCompressionStats: CompressionStats = {
  rawBytes: 0,
  compressedBytes: 0,
  savedPercent: 88,
};

export function computeStatsFromBuffers(rawLen: number, gzLen: number): CompressionStats {
  const saved =
    rawLen > 0 ? Math.max(0, Math.min(99, Math.round(((rawLen - gzLen) / rawLen) * 100))) : 88;
  return {
    rawBytes: rawLen,
    compressedBytes: gzLen,
    savedPercent: saved,
  };
}

export async function initMongoConnection(forceReconnect = false): Promise<boolean> {
  if (!forceReconnect && mongoConnected && mongoCol && mongoDb) return true;
  try {
    if (forceReconnect && mongoClient) {
      await mongoClient.close().catch(() => {});
      mongoClient = null;
      mongoDb = null;
      mongoCol = null;
      mongoConnected = false;
    }
    if (!mongoClient) {
      mongoClient = new MongoClient(MONGODB_URI, {
        maxPoolSize: 10,
        serverSelectionTimeoutMS: 10000,
        connectTimeoutMS: 10000,
      });
    }
    await mongoClient.connect();
    mongoDb = mongoClient.db(MONGO_DB_NAME);
    mongoCol = mongoDb.collection<{ _id: string; [key: string]: any }>(MONGO_COL_NAME);
    mongoConnected = true;
    lastMongoError = null;

    // Background TTL index setup on temporary push collections (fire & forget)
    mongoDb
      .collection(MONGO_CHUNKS_COL)
      .createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
      .catch(() => {});
    mongoDb
      .collection(MONGO_SESSIONS_COL)
      .createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
      .catch(() => {});

    return true;
  } catch (err) {
    mongoConnected = false;
    lastMongoError = err instanceof Error ? err.message : String(err);
    console.warn('[MongoDB Atlas] Connection warning:', lastMongoError);
    return false;
  }
}

export function createEmptyServerDb(): ServerSingleDbState {
  const emptyCompact: CompactTablePayload = { v: 3, dict: [], rows: [] };
  const emptyCsum = computeCompactTableChecksum(emptyCompact);
  const usersList = deduplicateUsers([...DEFAULT_USERS]);
  const dbChecksum = computeUnifiedDbChecksum({
    isCleared: false,
    wilayahList: [],
    usersList,
    deletedUsernames: [],
    desaChecksum: emptyCsum,
    petaniChecksum: emptyCsum,
    kartuTaniChecksum: emptyCsum,
    ipubersChecksum: emptyCsum,
  });
  return {
    v: 4,
    dbChecksum,
    updatedAt: 0,
    deviceId: 'server_init',
    isCleared: false,
    wilayahList: [],
    usersList,
    deletedUsernames: [],
    desa: emptyCompact,
    petani: emptyCompact,
    kartuTani: emptyCompact,
    ipubers: emptyCompact,
  };
}

let serverDb: ServerSingleDbState = createEmptyServerDb();

export function loadServerDbFromDisk(): boolean {
  try {
    if (fs.existsSync(DB_FILE_PATH)) {
      const raw = fs.readFileSync(DB_FILE_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as ServerSingleDbState;
      if (parsed && parsed.v === 4 && parsed.petani && parsed.desa) {
        serverDb = parsed;
        const rawBytes = Buffer.byteLength(raw, 'utf-8');
        const gz = zlib.gzipSync(Buffer.from(raw, 'utf-8'), { level: 9 });
        lastCompressionStats = computeStatsFromBuffers(rawBytes, gz.byteLength);
        return true;
      }
    }
  } catch {}
  return false;
}

export function saveServerDbToDisk(state: ServerSingleDbState): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(DB_FILE_PATH, JSON.stringify(state));
  } catch {}
}

export function extractBufferFromBinary(bin: any): Buffer | null {
  if (!bin) return null;
  if (Buffer.isBuffer(bin)) return bin;
  if (bin.buffer && Buffer.isBuffer(bin.buffer)) return bin.buffer;
  if (bin.buffer instanceof Uint8Array) return Buffer.from(bin.buffer);
  if (typeof bin.value === 'function') {
    const val = bin.value(true);
    if (Buffer.isBuffer(val)) return val;
    if (val instanceof Uint8Array) return Buffer.from(val);
  }
  return null;
}

export async function loadServerDbFromMongo(): Promise<{
  state: ServerSingleDbState;
  wasLegacyUncompressed: boolean;
} | null> {
  const ok = await initMongoConnection();
  if (!ok || !mongoCol) return null;

  try {
    const doc = await mongoCol.findOne({ _id: MONGO_MAIN_DOC_ID });
    if (!doc || doc.v !== 4) return null;

    if (doc.format === 'gzip_v4') {
      let gzBuf: Buffer | null = null;
      if (doc.gzChunkCount && Number(doc.gzChunkCount) > 0) {
        const chunkIds: string[] = [];
        for (let i = 0; i < Number(doc.gzChunkCount); i++) {
          chunkIds.push(`GZ_CHUNK_${i}`);
        }
        const chunkDocs = await mongoCol.find({ _id: { $in: chunkIds } }).toArray();
        chunkDocs.sort((a, b) => (Number(a.chunkIndex) || 0) - (Number(b.chunkIndex) || 0));
        const buffers: Buffer[] = [];
        for (const c of chunkDocs) {
          const b = extractBufferFromBinary(c.gzSlice);
          if (b) buffers.push(b);
        }
        gzBuf = Buffer.concat(buffers);
      } else {
        gzBuf = extractBufferFromBinary(doc.gzData);
      }

      if (!gzBuf) return null;

      const decompressed = zlib.gunzipSync(gzBuf);
      lastCompressionStats = computeStatsFromBuffers(decompressed.byteLength, gzBuf.byteLength);
      const parsedTables = JSON.parse(decompressed.toString('utf-8'));

      const emptyCompact: CompactTablePayload = { v: 3, dict: [], rows: [] };
      return {
        wasLegacyUncompressed: false,
        state: {
          v: 4,
          dbChecksum: String(doc.dbChecksum || ''),
          updatedAt: Number(doc.updatedAt) || Date.now(),
          deviceId: String(doc.deviceId || 'mongodb_atlas'),
          isCleared: Boolean(doc.isCleared),
          wilayahList: Array.isArray(doc.wilayahList) ? doc.wilayahList : [],
          usersList: Array.isArray(doc.usersList) ? doc.usersList : [...DEFAULT_USERS],
          deletedUsernames: Array.isArray(doc.deletedUsernames) ? doc.deletedUsernames : [],
          desa: parsedTables.desa || emptyCompact,
          petani: parsedTables.petani || emptyCompact,
          kartuTani: parsedTables.kartuTani || emptyCompact,
          ipubers: parsedTables.ipubers || emptyCompact,
        },
      };
    }

    return null;
  } catch (err) {
    console.warn('[MongoDB Atlas] Read error:', err instanceof Error ? err.message : String(err));
    return null;
  }
}

let mongoWriteQueue: Promise<{ ok: boolean; stats: CompressionStats; error?: string }> =
  Promise.resolve({ ok: true, stats: lastCompressionStats });

export async function performMongoWrite(
  state: ServerSingleDbState,
  precompressedGzBuffer?: Buffer,
  rawByteLength?: number
): Promise<CompressionStats> {
  let rawLen = rawByteLength || 0;
  let gzBuffer = precompressedGzBuffer;

  if (!gzBuffer || rawLen <= 0) {
    const tablesJson = JSON.stringify({
      desa: state.desa,
      petani: state.petani,
      kartuTani: state.kartuTani,
      ipubers: state.ipubers,
    });
    const rawBuffer = Buffer.from(tablesJson, 'utf-8');
    rawLen = rawBuffer.byteLength;
    gzBuffer = zlib.gzipSync(rawBuffer, { level: 9 });
  }

  lastCompressionStats = computeStatsFromBuffers(rawLen, gzBuffer.byteLength);

  const counts = {
    petani: state.petani?.rows?.length || 0,
    desa: state.desa?.rows?.length || 0,
    kt: state.kartuTani?.rows?.length || 0,
    ip: state.ipubers?.rows?.length || 0,
    wilayah: state.wilayahList?.length || 0,
    users: state.usersList?.length || 0,
  };

  for (let attempt = 0; attempt < 2; attempt++) {
    const ok = await initMongoConnection(attempt > 0);
    if (!ok || !mongoCol) {
      if (attempt === 1) {
        throw new Error(
          lastMongoError ||
            'Tidak dapat terhubung ke MongoDB Atlas. Pastikan Network Access (0.0.0.0/0) aktif di MongoDB Atlas.'
        );
      }
      continue;
    }

    try {
      if (gzBuffer.byteLength <= MONGO_GZ_SLICE_BYTES) {
        const mainDoc = {
          _id: MONGO_MAIN_DOC_ID,
          v: 4,
          format: 'gzip_v4',
          dbChecksum: state.dbChecksum,
          updatedAt: state.updatedAt || Date.now(),
          deviceId: state.deviceId,
          isCleared: Boolean(state.isCleared),
          wilayahList: state.wilayahList || [],
          usersList: state.usersList || [],
          deletedUsernames: state.deletedUsernames || [],
          counts,
          compressionStats: lastCompressionStats,
          gzChunkCount: 0,
          gzData: new Binary(gzBuffer),
        };

        await mongoCol.replaceOne({ _id: MONGO_MAIN_DOC_ID }, mainDoc, { upsert: true });
        await mongoCol.deleteMany({ _id: { $ne: MONGO_MAIN_DOC_ID } }).catch(() => {});
      } else {
        const gzChunkCount = Math.ceil(gzBuffer.byteLength / MONGO_GZ_SLICE_BYTES);
        const ops = [];
        for (let i = 0; i < gzChunkCount; i++) {
          const slice = gzBuffer.subarray(
            i * MONGO_GZ_SLICE_BYTES,
            (i + 1) * MONGO_GZ_SLICE_BYTES
          );
          ops.push({
            replaceOne: {
              filter: { _id: `GZ_CHUNK_${i}` },
              replacement: {
                _id: `GZ_CHUNK_${i}`,
                chunkIndex: i,
                gzSlice: new Binary(slice),
                updatedAt: Date.now(),
              },
              upsert: true,
            },
          });
        }
        await mongoCol.bulkWrite(ops, { ordered: false });

        const mainDoc = {
          _id: MONGO_MAIN_DOC_ID,
          v: 4,
          format: 'gzip_v4',
          dbChecksum: state.dbChecksum,
          updatedAt: state.updatedAt || Date.now(),
          deviceId: state.deviceId,
          isCleared: Boolean(state.isCleared),
          wilayahList: state.wilayahList || [],
          usersList: state.usersList || [],
          deletedUsernames: state.deletedUsernames || [],
          counts,
          compressionStats: lastCompressionStats,
          gzChunkCount,
          gzData: null,
        };
        await mongoCol.replaceOne({ _id: MONGO_MAIN_DOC_ID }, mainDoc, { upsert: true });
        await mongoCol.deleteMany({ _id: { $regex: '^CHUNK_' } }).catch(() => {});
      }

      console.log(
        `[MongoDB Atlas] PUSH SUCCESS: ${(lastCompressionStats.rawBytes / 1024).toFixed(1)} KB -> ${(lastCompressionStats.compressedBytes / 1024).toFixed(1)} KB (Saved ${lastCompressionStats.savedPercent}%) | Rows: Petani=${counts.petani}, KT=${counts.kt}, IP=${counts.ip}, Desa=${counts.desa}`
      );
      return lastCompressionStats;
    } catch (writeErr) {
      lastMongoError = writeErr instanceof Error ? writeErr.message : String(writeErr);
      console.warn(`[MongoDB Atlas] Write attempt ${attempt + 1} failed:`, lastMongoError);
      if (attempt === 1) {
        throw writeErr;
      }
    }
  }

  return lastCompressionStats;
}

export function saveServerDbToMongo(
  state: ServerSingleDbState,
  precompressedGzBuffer?: Buffer,
  rawByteLength?: number
): Promise<{ ok: boolean; stats: CompressionStats; error?: string }> {
  const next = mongoWriteQueue
    .catch(() => ({ ok: false, stats: lastCompressionStats }))
    .then(async () => {
      try {
        const stats = await performMongoWrite(state, precompressedGzBuffer, rawByteLength);
        return { ok: true, stats };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return { ok: false, stats: lastCompressionStats, error: msg };
      }
    });

  mongoWriteQueue = next;
  return next;
}

export async function bootstrapServerDatabase(): Promise<void> {
  try {
    const loaded = await loadServerDbFromMongo();
    if (loaded) {
      serverDb = loaded.state;
      saveServerDbToDisk(serverDb);
      return;
    }

    const diskRowCount =
      (serverDb.petani?.rows?.length || 0) +
      (serverDb.desa?.rows?.length || 0) +
      (serverDb.kartuTani?.rows?.length || 0) +
      (serverDb.ipubers?.rows?.length || 0);
    if (diskRowCount > 0 || serverDb.usersList.length > 0) {
      await saveServerDbToMongo(serverDb);
    }
  } catch (err) {
    console.warn('[Bootstrap] Error:', err instanceof Error ? err.message : String(err));
  }
}

// ============================================================================
// STATELESS CHUNKED PUSH PERSISTENCE (MONGODB-BACKED FOR VERCEL & SERVERLESS)
// ============================================================================

export async function savePushSessionDoc(session: Partial<PendingChunkedPushSession>): Promise<void> {
  const pushId = String(session.pushId || '');
  if (!pushId) return;

  // L1 In-memory
  const existing = activePushSessions.get(pushId);
  activePushSessions.set(pushId, {
    pushId,
    createdAt: session.createdAt || Date.now(),
    userRole: String(session.userRole || 'super_admin'),
    dbChecksum: String(session.dbChecksum || ''),
    updatedAt: Number(session.updatedAt) || Date.now(),
    deviceId: String(session.deviceId || 'super_admin_push'),
    isCleared: Boolean(session.isCleared),
    wilayahList: Array.isArray(session.wilayahList) ? session.wilayahList : [],
    usersList: Array.isArray(session.usersList) ? session.usersList : [...DEFAULT_USERS],
    deletedUsernames: Array.isArray(session.deletedUsernames) ? session.deletedUsernames : [],
    encoding: session.encoding === 'gzip_base64' ? 'gzip_base64' : 'utf8_json',
    totalChunks: Math.max(1, Number(session.totalChunks) || 1),
    chunks: existing ? existing.chunks : new Map<number, string>(),
  });

  // L2 MongoDB Atlas (Ensures multi-instance Lambdas share the exact same session)
  const ok = await initMongoConnection();
  if (ok && mongoDb) {
    try {
      const sCol = mongoDb.collection(MONGO_SESSIONS_COL);
      await sCol.replaceOne(
        { _id: pushId as any },
        {
          _id: pushId as any,
          userRole: session.userRole || 'super_admin',
          dbChecksum: session.dbChecksum || '',
          updatedAt: session.updatedAt || Date.now(),
          deviceId: session.deviceId || 'super_admin_push',
          isCleared: Boolean(session.isCleared),
          wilayahList: session.wilayahList || [],
          usersList: session.usersList || [],
          deletedUsernames: session.deletedUsernames || [],
          encoding: session.encoding || 'gzip_base64',
          totalChunks: session.totalChunks || 1,
          createdAt: new Date(),
          expiresAt: new Date(Date.now() + 3600 * 1000), // TTL 1 hour
        },
        { upsert: true }
      );
    } catch (e) {
      console.warn('[MongoDB Session Save Warning]:', e);
    }
  }
}

export async function savePushChunkDoc(
  pushId: string,
  chunkIndex: number,
  data: string,
  totalChunks?: number,
  encoding?: string
): Promise<{ ok: boolean; receivedChunks: number; totalChunks: number }> {
  // L1 In-memory
  let session = activePushSessions.get(pushId);
  if (!session) {
    session = {
      pushId,
      createdAt: Date.now(),
      userRole: 'super_admin',
      dbChecksum: '',
      updatedAt: Date.now(),
      deviceId: 'super_admin_push',
      isCleared: false,
      wilayahList: [],
      usersList: [...DEFAULT_USERS],
      deletedUsernames: [],
      encoding: encoding === 'gzip_base64' ? 'gzip_base64' : 'utf8_json',
      totalChunks: Math.max(1, Number(totalChunks) || 1),
      chunks: new Map<number, string>(),
    };
    activePushSessions.set(pushId, session);
  }
  session.chunks.set(chunkIndex, data);

  // L2 MongoDB Atlas chunk storage
  let mongoChunkCount = session.chunks.size;
  const ok = await initMongoConnection();
  if (ok && mongoDb) {
    try {
      const cCol = mongoDb.collection(MONGO_CHUNKS_COL);
      await cCol.replaceOne(
        { _id: `${pushId}_${chunkIndex}` as any },
        {
          _id: `${pushId}_${chunkIndex}` as any,
          pushId,
          chunkIndex,
          data,
          createdAt: new Date(),
          expiresAt: new Date(Date.now() + 3600 * 1000),
        },
        { upsert: true }
      );
      mongoChunkCount = await cCol.countDocuments({ pushId });
    } catch (e) {
      console.warn('[MongoDB Chunk Save Warning]:', e);
    }
  }

  return {
    ok: true,
    receivedChunks: Math.max(session.chunks.size, mongoChunkCount),
    totalChunks: session.totalChunks,
  };
}

export async function retrieveAndAssemblePushData(
  pushId: string,
  totalChunksParam?: number
): Promise<{
  session: Partial<PendingChunkedPushSession>;
  combinedStr: string;
} | null> {
  const memSession = activePushSessions.get(pushId);
  let totalChunks = Math.max(1, Number(totalChunksParam) || memSession?.totalChunks || 1);

  // Try collecting from L1 in-memory first if complete
  if (memSession && memSession.chunks.size >= totalChunks) {
    const parts: string[] = [];
    for (let i = 0; i < totalChunks; i++) {
      parts.push(memSession.chunks.get(i) || '');
    }
    return {
      session: memSession,
      combinedStr: parts.join(''),
    };
  }

  // Fallback to L2 MongoDB Atlas (Stateless Vercel support)
  const ok = await initMongoConnection();
  if (ok && mongoDb) {
    try {
      const sCol = mongoDb.collection(MONGO_SESSIONS_COL);
      const cCol = mongoDb.collection(MONGO_CHUNKS_COL);

      const sessDoc = (await sCol.findOne({ _id: pushId as any })) as any;
      if (sessDoc && sessDoc.totalChunks) {
        totalChunks = Math.max(totalChunks, Number(sessDoc.totalChunks) || 1);
      }

      const chunkDocs = (await cCol.find({ pushId }).toArray()) as any[];
      if (chunkDocs.length >= totalChunks) {
        chunkDocs.sort((a, b) => Number(a.chunkIndex) - Number(b.chunkIndex));
        const parts = chunkDocs.map((c) => String(c.data || ''));

        // Cleanup temporary records
        cCol.deleteMany({ pushId }).catch(() => {});
        sCol.deleteOne({ _id: pushId as any }).catch(() => {});
        activePushSessions.delete(pushId);

        return {
          session: sessDoc || memSession || {},
          combinedStr: parts.join(''),
        };
      }
    } catch (e) {
      console.warn('[MongoDB Chunk Retrieve Warning]:', e);
    }
  }

  return null;
}

// ============================================================================
// CORE API ROUTE HANDLERS (SHARED BETWEEN EXPRESS & VERCEL FUNCTIONS)
// ============================================================================

export function setCorsHeaders(res: any, reqOrigin?: string): void {
  const origin = reqOrigin || '*';
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, X-Requested-With, Accept, Origin'
  );
}

export function parseJsonBody(req: any): any {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string' && req.body.trim()) {
    try {
      return JSON.parse(req.body);
    } catch {}
  }
  return {};
}

/**
 * 1. Checksum & Metadata Endpoint: GET /api/single-db/checksum
 */
export async function handleGetChecksum(req: Request | any, res: Response | any): Promise<void> {
  setCorsHeaders(res, req.headers?.origin);
  if (req.method === 'OPTIONS') return res.status(204).end();

  res.setHeader('Cache-Control', 'no-store');

  // Verify connection to MongoDB Atlas
  const isConnected = await initMongoConnection().catch(() => false);

  // If serverDb is still empty, load latest from MongoDB
  if (serverDb.petani.rows.length === 0 && isConnected) {
    const remote = await loadServerDbFromMongo().catch(() => null);
    if (remote && remote.state) {
      serverDb = remote.state;
      saveServerDbToDisk(serverDb);
    }
  }

  res.json({
    v: 4,
    dbChecksum: serverDb.dbChecksum,
    updatedAt: serverDb.updatedAt,
    deviceId: serverDb.deviceId,
    isCleared: serverDb.isCleared,
    mongoConnected: isConnected,
    mongoCluster: 'cluster0.pjvjiwl.mongodb.net',
    mongoDatabase: MONGO_DB_NAME,
    compressionStats: lastCompressionStats,
    wilayahList: serverDb.wilayahList || [],
    usersList: serverDb.usersList || [],
    deletedUsernames: serverDb.deletedUsernames || [],
    counts: {
      petani: serverDb.petani?.rows?.length || 0,
      desa: serverDb.desa?.rows?.length || 0,
      kt: serverDb.kartuTani?.rows?.length || 0,
      ip: serverDb.ipubers?.rows?.length || 0,
      wilayah: serverDb.wilayahList?.length || 0,
      users: serverDb.usersList?.length || 0,
    },
  });
}

/**
 * 2. Full Single Unified Database Snapshot: GET /api/single-db
 */
export async function handleGetSingleDb(req: Request | any, res: Response | any): Promise<void> {
  setCorsHeaders(res, req.headers?.origin);
  if (req.method === 'OPTIONS') return res.status(204).end();

  const remote = await loadServerDbFromMongo().catch(() => null);
  if (remote && remote.state) {
    serverDb = remote.state;
    saveServerDbToDisk(serverDb);
  }

  res.setHeader('Cache-Control', 'no-store');
  const payloadStr = JSON.stringify({
    ...serverDb,
    mongoConnected,
    compressionStats: lastCompressionStats,
  });

  const acceptEncoding = String(req.headers?.['accept-encoding'] || '');
  if (acceptEncoding.includes('gzip')) {
    const gz = zlib.gzipSync(Buffer.from(payloadStr, 'utf-8'));
    res.setHeader('Content-Encoding', 'gzip');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.send(gz);
  }

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  return res.send(payloadStr);
}

/**
 * 3A. Initialize Chunked Push Session: POST /api/single-db/push-init
 */
export async function handlePushInit(req: Request | any, res: Response | any): Promise<void> {
  setCorsHeaders(res, req.headers?.origin);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method === 'GET') {
    res.setHeader('Cache-Control', 'no-store');
    return res.json({ ok: false, retryPost: true });
  }

  try {
    const body = parseJsonBody(req);
    if (!body || !body.pushId) {
      return res.status(400).json({ error: 'Invalid push-init payload: pushId wajib diisi.' });
    }
    if (body.userRole && body.userRole !== 'super_admin') {
      return res.status(403).json({
        error:
          'Akses Ditolak: Hanya Super Admin yang diizinkan melakukan Push Database ke MongoDB Atlas.',
      });
    }

    const delUsers = Array.isArray(body.deletedUsernames) ? body.deletedUsernames : [];
    const usersList = deduplicateUsers([
      ...(Array.isArray(body.usersList) ? body.usersList : []),
      ...DEFAULT_USERS,
    ]).filter((u) => !delUsers.includes(u.username.trim().toLowerCase()));

    await savePushSessionDoc({
      pushId: String(body.pushId),
      createdAt: Date.now(),
      userRole: String(body.userRole || 'super_admin'),
      dbChecksum: String(body.dbChecksum || ''),
      updatedAt: Number(body.updatedAt) || Date.now(),
      deviceId: String(body.deviceId || 'super_admin_push'),
      isCleared: Boolean(body.isCleared),
      wilayahList: Array.isArray(body.wilayahList) ? body.wilayahList : [],
      usersList,
      deletedUsernames: delUsers,
      encoding: body.encoding === 'gzip_base64' ? 'gzip_base64' : 'utf8_json',
      totalChunks: Math.max(1, Number(body.totalChunks) || 1),
    });

    return res.json({ ok: true, pushId: body.pushId });
  } catch (err) {
    return res.status(500).json({ error: String(err) });
  }
}

/**
 * 3B. Upload Chunk: POST /api/single-db/push-chunk
 */
export async function handlePushChunk(req: Request | any, res: Response | any): Promise<void> {
  setCorsHeaders(res, req.headers?.origin);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method === 'GET') {
    res.setHeader('Cache-Control', 'no-store');
    return res.json({ ok: false, retryPost: true });
  }

  try {
    const body = parseJsonBody(req);
    const { pushId, chunkIndex, data, totalChunks, encoding } = body;
    if (!pushId) {
      return res.status(400).json({ error: 'pushId wajib diisi.' });
    }
    const idx = Number(chunkIndex);
    if (!Number.isFinite(idx) || idx < 0 || typeof data !== 'string') {
      return res.status(400).json({ error: 'Chunk data tidak valid.' });
    }

    const result = await savePushChunkDoc(
      String(pushId),
      idx,
      data,
      totalChunks,
      encoding
    );

    return res.json({
      ok: true,
      receivedChunks: result.receivedChunks,
      totalChunks: result.totalChunks,
    });
  } catch (err) {
    return res.status(500).json({ error: String(err) });
  }
}

/**
 * 3C. Finalize Push: POST /api/single-db/push-finalize
 */
export async function handlePushFinalize(req: Request | any, res: Response | any): Promise<void> {
  setCorsHeaders(res, req.headers?.origin);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method === 'GET') {
    res.setHeader('Cache-Control', 'no-store');
    return res.json({ ok: false, retryPost: true });
  }

  try {
    const body = parseJsonBody(req);
    const pushId = String(body?.pushId || '');
    if (!pushId) {
      return res.status(400).json({ error: 'pushId wajib diisi.' });
    }

    const assembled = await retrieveAndAssemblePushData(pushId, body.totalChunks);
    if (!assembled) {
      return res.status(400).json({
        error:
          'Sesi Push tidak ditemukan atau paket data belum lengkap. Silakan klik Push sekali lagi.',
      });
    }

    const { session, combinedStr } = assembled;
    const effectiveEncoding =
      body.encoding === 'gzip_base64' || session.encoding === 'gzip_base64'
        ? 'gzip_base64'
        : 'utf8_json';
    const effectiveWilayah = Array.isArray(body.wilayahList)
      ? body.wilayahList
      : session.wilayahList || [];
    const effectiveDelUsers = Array.isArray(body.deletedUsernames)
      ? body.deletedUsernames
      : session.deletedUsernames || [];
    const effectiveUsers = Array.isArray(body.usersList)
      ? deduplicateUsers([...body.usersList, ...DEFAULT_USERS]).filter(
          (u) => !effectiveDelUsers.includes(u.username.trim().toLowerCase())
        )
      : session.usersList || [...DEFAULT_USERS];
    const effectiveIsCleared =
      body.isCleared !== undefined ? Boolean(body.isCleared) : Boolean(session.isCleared);
    const effectiveDeviceId = String(body.deviceId || session.deviceId || 'super_admin_push');

    let parsedTables: any = null;
    let rawByteLen = 0;

    if (effectiveEncoding === 'gzip_base64') {
      const clientGzBuf = Buffer.from(combinedStr, 'base64');
      const decompressedBuf = zlib.gunzipSync(clientGzBuf);
      rawByteLen = decompressedBuf.byteLength;
      parsedTables = JSON.parse(decompressedBuf.toString('utf-8'));
    } else {
      rawByteLen = Buffer.byteLength(combinedStr, 'utf-8');
      parsedTables = JSON.parse(combinedStr);
    }

    const emptyCompact: CompactTablePayload = { v: 3, dict: [], rows: [] };
    const desa: CompactTablePayload =
      parsedTables?.desa && parsedTables.desa.v === 3 ? parsedTables.desa : emptyCompact;
    const petani: CompactTablePayload =
      parsedTables?.petani && parsedTables.petani.v === 3 ? parsedTables.petani : emptyCompact;
    const kartuTani: CompactTablePayload =
      parsedTables?.kartuTani && parsedTables.kartuTani.v === 3
        ? parsedTables.kartuTani
        : emptyCompact;
    const ipubers: CompactTablePayload =
      parsedTables?.ipubers && parsedTables.ipubers.v === 3 ? parsedTables.ipubers : emptyCompact;

    const dbChecksum =
      String(body.dbChecksum || session.dbChecksum || '') ||
      computeUnifiedDbChecksum({
        isCleared: effectiveIsCleared,
        wilayahList: effectiveWilayah,
        usersList: effectiveUsers,
        deletedUsernames: effectiveDelUsers,
        desaChecksum: computeCompactTableChecksum(desa),
        petaniChecksum: computeCompactTableChecksum(petani),
        kartuTaniChecksum: computeCompactTableChecksum(kartuTani),
        ipubersChecksum: computeCompactTableChecksum(ipubers),
      });

    const nextState: ServerSingleDbState = {
      v: 4,
      dbChecksum,
      updatedAt: Date.now(),
      deviceId: effectiveDeviceId,
      isCleared: effectiveIsCleared,
      wilayahList: effectiveWilayah,
      usersList: effectiveUsers,
      deletedUsernames: effectiveDelUsers,
      desa,
      petani,
      kartuTani,
      ipubers,
    };

    serverDb = nextState;
    saveServerDbToDisk(serverDb);

    const writeResult = await saveServerDbToMongo(serverDb, undefined, rawByteLen);
    if (!writeResult.ok) {
      return res.status(500).json({
        error:
          writeResult.error ||
          'Gagal menyimpan data ke MongoDB Atlas. Periksa koneksi atau kuota cluster.',
      });
    }

    return res.json({
      ok: true,
      mongoConnected,
      dbChecksum: serverDb.dbChecksum,
      updatedAt: serverDb.updatedAt,
      compressionStats: writeResult.stats,
      counts: {
        petani: petani.rows.length,
        desa: desa.rows.length,
        kt: kartuTani.rows.length,
        ip: ipubers.rows.length,
        wilayah: effectiveWilayah.length,
        users: effectiveUsers.length,
      },
    });
  } catch (err) {
    console.error('[Push Finalize Error]:', err);
    return res.status(500).json({
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

/**
 * 4. Direct Single-Request Push Fallback: POST /api/single-db/commit
 */
export async function handleCommit(req: Request | any, res: Response | any): Promise<void> {
  setCorsHeaders(res, req.headers?.origin);
  if (req.method === 'OPTIONS') return res.status(204).end();

  try {
    const body = parseJsonBody(req) as
      | (Partial<ServerSingleDbState> & { userRole?: string })
      | undefined;
    if (!body || body.v !== 4) {
      return res.status(400).json({ error: 'Invalid Single Database payload' });
    }

    if (body.userRole && body.userRole !== 'super_admin') {
      return res.status(403).json({
        error:
          'Akses Ditolak: Hanya Super Admin yang diizinkan melakukan Push Database ke MongoDB Atlas.',
      });
    }

    const petani: CompactTablePayload =
      body.petani && body.petani.v === 3 ? body.petani : { v: 3, dict: [], rows: [] };
    const desa: CompactTablePayload =
      body.desa && body.desa.v === 3 ? body.desa : { v: 3, dict: [], rows: [] };
    const kartuTani: CompactTablePayload =
      body.kartuTani && body.kartuTani.v === 3 ? body.kartuTani : { v: 3, dict: [], rows: [] };
    const ipubers: CompactTablePayload =
      body.ipubers && body.ipubers.v === 3 ? body.ipubers : { v: 3, dict: [], rows: [] };

    const delUsers = Array.isArray(body.deletedUsernames) ? body.deletedUsernames : [];
    const usersList = deduplicateUsers([
      ...(Array.isArray(body.usersList) ? body.usersList : []),
      ...DEFAULT_USERS,
    ]).filter((u) => !delUsers.includes(u.username.trim().toLowerCase()));

    const wilayahList = Array.isArray(body.wilayahList) ? body.wilayahList : [];
    const isCleared = Boolean(body.isCleared);

    const dbChecksum =
      body.dbChecksum ||
      computeUnifiedDbChecksum({
        isCleared,
        wilayahList,
        usersList,
        deletedUsernames: delUsers,
        desaChecksum: computeCompactTableChecksum(desa),
        petaniChecksum: computeCompactTableChecksum(petani),
        kartuTaniChecksum: computeCompactTableChecksum(kartuTani),
        ipubersChecksum: computeCompactTableChecksum(ipubers),
      });

    const nextState: ServerSingleDbState = {
      v: 4,
      dbChecksum,
      updatedAt: Date.now(),
      deviceId: body.deviceId || 'super_admin_push',
      isCleared,
      wilayahList,
      usersList,
      deletedUsernames: delUsers,
      desa,
      petani,
      kartuTani,
      ipubers,
    };

    serverDb = nextState;
    saveServerDbToDisk(serverDb);
    const writeResult = await saveServerDbToMongo(serverDb);
    if (!writeResult.ok) {
      return res.status(500).json({
        error: writeResult.error || 'Gagal menyimpan database ke MongoDB Atlas.',
      });
    }

    return res.json({
      ok: true,
      mongoConnected,
      dbChecksum: serverDb.dbChecksum,
      updatedAt: serverDb.updatedAt,
      compressionStats: writeResult.stats,
    });
  } catch (err) {
    return res.status(500).json({ error: String(err) });
  }
}

// ============================================================================
// EXPRESS ROUTER & APP GENERATOR
// ============================================================================

export function registerMongoRoutes(target: Express | Router | any): void {
  const router = target as any;
  // Mount routes on multiple path patterns to guarantee matching in both Express and Vercel rewrites
  const checksumPaths = ['/api/single-db/checksum', '/single-db/checksum', '/checksum'];
  const singleDbPaths = ['/api/single-db', '/single-db'];
  const pushInitPaths = ['/api/single-db/push-init', '/single-db/push-init', '/push-init'];
  const pushChunkPaths = ['/api/single-db/push-chunk', '/single-db/push-chunk', '/push-chunk'];
  const pushFinalizePaths = [
    '/api/single-db/push-finalize',
    '/single-db/push-finalize',
    '/push-finalize',
  ];
  const commitPaths = ['/api/single-db/commit', '/single-db/commit', '/commit'];

  // Global preflight CORS for all routes
  router.options('*', (req: Request, res: Response) => {
    setCorsHeaders(res, req.headers?.origin);
    res.status(204).end();
  });

  // Checksum
  checksumPaths.forEach((p) => {
    router.get(p, (req: any, res: any) => handleGetChecksum(req, res));
    router.options(p, (req: any, res: any) => {
      setCorsHeaders(res, req.headers?.origin);
      res.status(204).end();
    });
  });

  // Full DB
  singleDbPaths.forEach((p) => {
    router.get(p, (req: any, res: any) => handleGetSingleDb(req, res));
    router.options(p, (req: any, res: any) => {
      setCorsHeaders(res, req.headers?.origin);
      res.status(204).end();
    });
  });

  // Push Init
  pushInitPaths.forEach((p) => {
    router.get(p, (req: any, res: any) => handlePushInit(req, res));
    router.post(p, (req: any, res: any) => handlePushInit(req, res));
    router.options(p, (req: any, res: any) => {
      setCorsHeaders(res, req.headers?.origin);
      res.status(204).end();
    });
  });

  // Push Chunk
  pushChunkPaths.forEach((p) => {
    router.get(p, (req: any, res: any) => handlePushChunk(req, res));
    router.post(p, (req: any, res: any) => handlePushChunk(req, res));
    router.options(p, (req: any, res: any) => {
      setCorsHeaders(res, req.headers?.origin);
      res.status(204).end();
    });
  });

  // Push Finalize
  pushFinalizePaths.forEach((p) => {
    router.get(p, (req: any, res: any) => handlePushFinalize(req, res));
    router.post(p, (req: any, res: any) => handlePushFinalize(req, res));
    router.options(p, (req: any, res: any) => {
      setCorsHeaders(res, req.headers?.origin);
      res.status(204).end();
    });
  });

  // Commit
  commitPaths.forEach((p) => {
    router.post(p, (req: any, res: any) => handleCommit(req, res));
    router.options(p, (req: any, res: any) => {
      setCorsHeaders(res, req.headers?.origin);
      res.status(204).end();
    });
  });
}

export function createMongoExpressApp(): Express {
  const app = express();

  // Permissive CORS middleware
  app.use((req, res, next) => {
    setCorsHeaders(res, req.headers?.origin);
    if (req.method === 'OPTIONS') {
      return res.status(204).end();
    }
    next();
  });

  // High capacity JSON body parser
  app.use(express.json({ limit: '100mb' }));
  app.use(express.urlencoded({ extended: true, limit: '100mb' }));

  // Register all endpoints
  registerMongoRoutes(app);

  return app;
}
