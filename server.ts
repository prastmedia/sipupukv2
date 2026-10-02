import express from 'express';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { MongoClient, Collection, Binary } from 'mongodb';

// ============================================================================
// SELF-CONTAINED TYPES & CHECKSUM / AUTH HELPERS (FOR NATIVE `node server.ts`)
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

const ALL_PERMISSIONS_GRANTED: UserPermissions = {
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

const DEFAULT_USERS: UserAccount[] = [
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

function deduplicateUsers(users: UserAccount[]): UserAccount[] {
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

function fnv1aHash(str: string, seed = 2166136261): number {
  let h = seed >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function computeCompactTableChecksum(compact: CompactTablePayload): string {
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

function computeUnifiedDbChecksum(params: {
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
// MONGODB ATLAS SINGLE UNIFIED DATABASE CONFIGURATION (GZIP LEVEL-9 COMPRESSED)
// ============================================================================
const MONGODB_URI =
  process.env.MONGODB_URI ||
  'mongodb+srv://prast15:prast1505@cluster0.pjvjiwl.mongodb.net/?appName=Cluster0';
const MONGO_DB_NAME = 'sipupuk_single_db';
const MONGO_COL_NAME = 'unified_state';
const MONGO_MAIN_DOC_ID = 'MAIN_STATE';
// 10 MB binary slice threshold per chunk (well below MongoDB 16MB BSON limit; 10MB GZIP holds ~1,500,000+ rows!)
const MONGO_GZ_SLICE_BYTES = 10 * 1024 * 1024;

let mongoClient: MongoClient | null = null;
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

interface PendingChunkedPushSession {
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

const activePushSessions = new Map<string, PendingChunkedPushSession>();

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DB_FILE_PATH = path.join(DATA_DIR, 'single_unified_db_v4.json');

let lastCompressionStats: CompressionStats = {
  rawBytes: 0,
  compressedBytes: 0,
  savedPercent: 88,
};

function computeStatsFromBuffers(rawLen: number, gzLen: number): CompressionStats {
  const saved =
    rawLen > 0 ? Math.max(0, Math.min(99, Math.round(((rawLen - gzLen) / rawLen) * 100))) : 88;
  return {
    rawBytes: rawLen,
    compressedBytes: gzLen,
    savedPercent: saved,
  };
}

async function initMongoConnection(forceReconnect = false): Promise<boolean> {
  if (!forceReconnect && mongoConnected && mongoCol) return true;
  try {
    if (forceReconnect && mongoClient) {
      await mongoClient.close().catch(() => {});
      mongoClient = null;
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
    const db = mongoClient.db(MONGO_DB_NAME);
    mongoCol = db.collection<{ _id: string; [key: string]: any }>(MONGO_COL_NAME);
    mongoConnected = true;
    lastMongoError = null;
    console.log(
      `[MongoDB Atlas] Connected to ${MONGO_DB_NAME}.${MONGO_COL_NAME} (GZIP High-Compression Engine)`
    );
    return true;
  } catch (err) {
    mongoConnected = false;
    lastMongoError = err instanceof Error ? err.message : String(err);
    console.warn('[MongoDB Atlas] Connection warning:', lastMongoError);
    return false;
  }
}

function createEmptyServerDb(): ServerSingleDbState {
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

function loadServerDbFromDisk(): boolean {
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

function saveServerDbToDisk(state: ServerSingleDbState): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(DB_FILE_PATH, JSON.stringify(state));
  } catch {}
}

// ============================================================================
// MONGODB ATLAS GZIP LEVEL-9 BINARY COMPRESSION ENGINE (WITH AUTO-RETRY)
// ============================================================================

let mongoWriteQueue: Promise<{ ok: boolean; stats: CompressionStats; error?: string }> =
  Promise.resolve({ ok: true, stats: lastCompressionStats });

async function performMongoWrite(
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

function saveServerDbToMongo(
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

async function resolveLegacyMongoTable(
  tableName: string,
  meta: any
): Promise<CompactTablePayload> {
  if (!meta || meta.v !== 3 || !Array.isArray(meta.dict)) {
    return { v: 3, dict: [], rows: [] };
  }
  if (!meta.chunkCount || meta.chunkCount <= 0) {
    return {
      v: 3,
      dict: meta.dict,
      rows: Array.isArray(meta.rows) ? meta.rows : [],
    };
  }
  if (!mongoCol) {
    return { v: 3, dict: meta.dict, rows: [] };
  }

  const chunkIds: string[] = [];
  for (let i = 0; i < meta.chunkCount; i++) {
    chunkIds.push(`CHUNK_${tableName}_${i}`);
  }

  const chunkDocs = await mongoCol.find({ _id: { $in: chunkIds } }).toArray();
  chunkDocs.sort((a, b) => (Number(a.chunkIndex) || 0) - (Number(b.chunkIndex) || 0));

  const rows: string[] = [];
  for (const c of chunkDocs) {
    if (Array.isArray(c.rows)) {
      for (let i = 0; i < c.rows.length; i++) {
        rows.push(c.rows[i]);
      }
    }
  }

  return {
    v: 3,
    dict: meta.dict,
    rows,
  };
}

function extractBufferFromBinary(bin: any): Buffer | null {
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

async function loadServerDbFromMongo(): Promise<{
  state: ServerSingleDbState;
  wasLegacyUncompressed: boolean;
} | null> {
  const ok = await initMongoConnection();
  if (!ok || !mongoCol) return null;

  try {
    const doc = await mongoCol.findOne({ _id: MONGO_MAIN_DOC_ID });
    if (!doc || doc.v !== 4) return null;

    // Case 1: New GZIP-compressed Binary format ('gzip_v4')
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

    // Case 2: Legacy uncompressed format -> load & immediately upgrade to GZIP Level-9
    const [desa, petani, kartuTani, ipubers] = await Promise.all([
      resolveLegacyMongoTable('desa', doc.desa),
      resolveLegacyMongoTable('petani', doc.petani),
      resolveLegacyMongoTable('kartuTani', doc.kartuTani),
      resolveLegacyMongoTable('ipubers', doc.ipubers),
    ]);

    return {
      wasLegacyUncompressed: true,
      state: {
        v: 4,
        dbChecksum: String(doc.dbChecksum || ''),
        updatedAt: Number(doc.updatedAt) || Date.now(),
        deviceId: String(doc.deviceId || 'mongodb_atlas'),
        isCleared: Boolean(doc.isCleared),
        wilayahList: Array.isArray(doc.wilayahList) ? doc.wilayahList : [],
        usersList: Array.isArray(doc.usersList) ? doc.usersList : [...DEFAULT_USERS],
        deletedUsernames: Array.isArray(doc.deletedUsernames) ? doc.deletedUsernames : [],
        desa,
        petani,
        kartuTani,
        ipubers,
      },
    };
  } catch (err) {
    console.warn('[MongoDB Atlas] Read error:', err instanceof Error ? err.message : String(err));
    return null;
  }
}

/**
 * Bootstraps the Server Single Database on startup from MongoDB Atlas,
 * and upgrades any uncompressed data to GZIP Level-9 binary compression immediately.
 */
async function bootstrapServerDatabase(): Promise<void> {
  try {
    const loaded = await loadServerDbFromMongo();
    if (loaded) {
      serverDb = loaded.state;
      saveServerDbToDisk(serverDb);
      if (loaded.wasLegacyUncompressed) {
        await saveServerDbToMongo(serverDb);
      }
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

async function startServer() {
  loadServerDbFromDisk();
  bootstrapServerDatabase().catch(() => {});

  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  // Enable CORS for all /api/* routes so deployed/preview frontends can always reach the server
  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin || '*';
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
    if (req.method === 'OPTIONS') {
      return res.status(204).end();
    }
    next();
  });

  // High-capacity JSON body parser
  app.use(express.json({ limit: '100mb' }));

  // 1. Lightweight checksum, compression stats, & user/wilayah metadata endpoint
  app.get('/api/single-db/checksum', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      v: 4,
      dbChecksum: serverDb.dbChecksum,
      updatedAt: serverDb.updatedAt,
      deviceId: serverDb.deviceId,
      isCleared: serverDb.isCleared,
      mongoConnected,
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
  });

  // 2. Full Single Unified Database snapshot endpoint (Pulled on user confirmation after login)
  app.get('/api/single-db', async (req, res) => {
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

    const acceptEncoding = String(req.headers['accept-encoding'] || '');
    if (acceptEncoding.includes('gzip')) {
      const gz = zlib.gzipSync(Buffer.from(payloadStr, 'utf-8'));
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      return res.send(gz);
    }

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.send(payloadStr);
  });

  // ==========================================================================
  // 3. CHUNKED & COMPRESSED PUSH ENDPOINTS (BYPASSES PROXY BODY LIMITS 100%)
  // ==========================================================================

  // Step 3A: Initialize chunked push session (< 15 KB request body)
  app.get('/api/single-db/push-init', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    return res.json({ ok: false, retryPost: true });
  });

  app.post('/api/single-db/push-init', (req, res) => {
    try {
      const body = req.body;
      if (!body || !body.pushId) {
        return res.status(400).json({ error: 'Invalid push-init payload' });
      }
      if (body.userRole && body.userRole !== 'super_admin') {
        return res.status(403).json({
          error: 'Akses Ditolak: Hanya Super Admin yang diizinkan melakukan Push Database ke MongoDB Atlas.',
        });
      }

      const now = Date.now();
      for (const [k, v] of activePushSessions.entries()) {
        if (now - v.createdAt > 15 * 60 * 1000) {
          activePushSessions.delete(k);
        }
      }

      const delUsers = Array.isArray(body.deletedUsernames) ? body.deletedUsernames : [];
      const usersList = deduplicateUsers([
        ...(Array.isArray(body.usersList) ? body.usersList : []),
        ...DEFAULT_USERS,
      ]).filter((u) => !delUsers.includes(u.username.trim().toLowerCase()));

      const existing = activePushSessions.get(String(body.pushId));
      activePushSessions.set(String(body.pushId), {
        pushId: String(body.pushId),
        createdAt: now,
        userRole: String(body.userRole || 'super_admin'),
        dbChecksum: String(body.dbChecksum || ''),
        updatedAt: Number(body.updatedAt) || now,
        deviceId: String(body.deviceId || 'super_admin_push'),
        isCleared: Boolean(body.isCleared),
        wilayahList: Array.isArray(body.wilayahList) ? body.wilayahList : [],
        usersList,
        deletedUsernames: delUsers,
        encoding: body.encoding === 'gzip_base64' ? 'gzip_base64' : 'utf8_json',
        totalChunks: Math.max(1, Number(body.totalChunks) || 1),
        chunks: existing ? existing.chunks : new Map<number, string>(),
      });

      return res.json({ ok: true, pushId: body.pushId });
    } catch (err) {
      return res.status(500).json({ error: String(err) });
    }
  });

  // Step 3B: Upload individual ~180KB chunk (Auto-creates session if push-init was redirected)
  app.get('/api/single-db/push-chunk', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    return res.json({ ok: false, retryPost: true });
  });

  app.post('/api/single-db/push-chunk', (req, res) => {
    try {
      const body = req.body || {};
      const { pushId, chunkIndex, data, totalChunks, encoding } = body;
      if (!pushId) {
        return res.status(400).json({ error: 'pushId wajib diisi.' });
      }
      let session = activePushSessions.get(String(pushId));
      if (!session) {
        session = {
          pushId: String(pushId),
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
        activePushSessions.set(String(pushId), session);
      }
      const idx = Number(chunkIndex);
      if (!Number.isFinite(idx) || idx < 0 || typeof data !== 'string') {
        return res.status(400).json({ error: 'Chunk data tidak valid.' });
      }
      session.chunks.set(idx, data);
      return res.json({
        ok: true,
        receivedChunks: session.chunks.size,
        totalChunks: session.totalChunks,
      });
    } catch (err) {
      return res.status(500).json({ error: String(err) });
    }
  });

  // Step 3C: Assemble chunks, compress/verify GZIP Level-9, and write to MongoDB Atlas
  app.get('/api/single-db/push-finalize', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    return res.json({ ok: false, retryPost: true });
  });

  app.post('/api/single-db/push-finalize', async (req, res) => {
    try {
      const body = req.body || {};
      const { pushId } = body;
      const session = activePushSessions.get(String(pushId || ''));
      if (!session) {
        return res.status(400).json({
          error: 'Sesi Push tidak ditemukan atau sudah selesai. Silakan klik Push sekali lagi.',
        });
      }

      const effectiveTotalChunks = Math.max(
        1,
        Number(body.totalChunks) || session.totalChunks || 1
      );
      if (session.chunks.size < effectiveTotalChunks) {
        return res.status(400).json({
          error: `Paket data belum lengkap (${session.chunks.size}/${effectiveTotalChunks} bagian diterima).`,
        });
      }

      const effectiveEncoding =
        body.encoding === 'gzip_base64' || session.encoding === 'gzip_base64'
          ? 'gzip_base64'
          : 'utf8_json';
      const effectiveWilayah = Array.isArray(body.wilayahList)
        ? body.wilayahList
        : session.wilayahList;
      const effectiveDelUsers = Array.isArray(body.deletedUsernames)
        ? body.deletedUsernames
        : session.deletedUsernames;
      const effectiveUsers = Array.isArray(body.usersList)
        ? deduplicateUsers([...body.usersList, ...DEFAULT_USERS]).filter(
            (u) => !effectiveDelUsers.includes(u.username.trim().toLowerCase())
          )
        : session.usersList;
      const effectiveIsCleared =
        body.isCleared !== undefined ? Boolean(body.isCleared) : session.isCleared;
      const effectiveDeviceId = String(body.deviceId || session.deviceId || 'super_admin_push');

      const orderedParts: string[] = [];
      for (let i = 0; i < effectiveTotalChunks; i++) {
        orderedParts.push(session.chunks.get(i) || '');
      }
      activePushSessions.delete(session.pushId);

      const combinedStr = orderedParts.join('');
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
  });

  // 4. Direct Single-Request Push fallback (for small payloads)
  app.post('/api/single-db/commit', async (req, res) => {
    try {
      const body = req.body as (Partial<ServerSingleDbState> & { userRole?: string }) | undefined;
      if (!body || body.v !== 4) {
        return res.status(400).json({ error: 'Invalid Single Database payload' });
      }

      if (body.userRole && body.userRole !== 'super_admin') {
        return res.status(403).json({
          error: 'Akses Ditolak: Hanya Super Admin yang diizinkan melakukan Push Database ke MongoDB Atlas.',
        });
      }

      const petani: CompactTablePayload =
        body.petani && body.petani.v === 3 ? body.petani : { v: 3, dict: [], rows: [] };
      const desa: CompactTablePayload =
        body.desa && body.desa.v === 3 ? body.desa : { v: 3, dict: [], rows: [] };
      const kartuTani: CompactTablePayload =
        body.kartuTani && body.kartuTani.v === 3
          ? body.kartuTani
          : { v: 3, dict: [], rows: [] };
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
  });

  // Determine whether to run in production (static dist/) or development (Vite middleware)
  const distPath = path.join(process.cwd(), 'dist');
  const isProdMode =
    process.env.NODE_ENV === 'production' ||
    process.env.npm_lifecycle_event === 'start' ||
    process.env.npm_lifecycle_event === 'preview';

  if (!isProdMode) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distPath));
    app.use((_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `[SI-PUPUK MongoDB Atlas GZIP Server] Running on http://0.0.0.0:${PORT} (Mode: ${isProdMode ? 'PRODUCTION' : 'DEV'} | Cluster0: ${MONGO_DB_NAME}.${MONGO_COL_NAME})`
    );
  });
}

startServer();
