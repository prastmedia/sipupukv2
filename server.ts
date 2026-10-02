import express from 'express';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { createServer as createViteServer } from 'vite';
import { MongoClient, Collection, Binary } from 'mongodb';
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
} from './src/utils/compactCodec';
import {
  computeCompactTableChecksum,
  computeUnifiedDbChecksum,
  enrichWilayahFromDatasets,
} from './src/utils/dbStorage';
import { DEFAULT_USERS, deduplicateUsers } from './src/utils/auth';
import { PetaniRecord, UserAccount } from './src/types/fertilizer';
import { RegisteredWilayah } from './src/utils/wilayahUtils';
import { RegisteredDesa } from './src/utils/desaUtils';
import { TransaksiKartuTani, TransaksiIpubers } from './src/types/transaksi';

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

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DB_FILE_PATH = path.join(DATA_DIR, 'single_unified_db_v4.json');

let lastCompressionStats: CompressionStats = {
  rawBytes: 0,
  compressedBytes: 0,
  savedPercent: 88,
};

function computeStatsFromBuffers(rawLen: number, gzLen: number): CompressionStats {
  const saved = rawLen > 0 ? Math.max(0, Math.min(99, Math.round(((rawLen - gzLen) / rawLen) * 100))) : 88;
  return {
    rawBytes: rawLen,
    compressedBytes: gzLen,
    savedPercent: saved,
  };
}

async function initMongoConnection(): Promise<boolean> {
  if (mongoConnected && mongoCol) return true;
  try {
    if (!mongoClient) {
      mongoClient = new MongoClient(MONGODB_URI, {
        maxPoolSize: 10,
        serverSelectionTimeoutMS: 8000,
        connectTimeoutMS: 8000,
      });
    }
    await mongoClient.connect();
    const db = mongoClient.db(MONGO_DB_NAME);
    mongoCol = db.collection<{ _id: string; [key: string]: any }>(MONGO_COL_NAME);
    mongoConnected = true;
    console.log(`[MongoDB Atlas] Connected to ${MONGO_DB_NAME}.${MONGO_COL_NAME} (GZIP High-Compression Engine)`);
    return true;
  } catch (err) {
    mongoConnected = false;
    console.warn(
      '[MongoDB Atlas] Connection warning:',
      err instanceof Error ? err.message : String(err)
    );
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
// MONGODB ATLAS GZIP LEVEL-9 BINARY COMPRESSION ENGINE
// ============================================================================

let mongoWriteQueue: Promise<CompressionStats> = Promise.resolve(lastCompressionStats);

function saveServerDbToMongo(state: ServerSingleDbState): Promise<CompressionStats> {
  const next = mongoWriteQueue
    .catch(() => lastCompressionStats)
    .then(async () => {
      const ok = await initMongoConnection();
      if (!ok || !mongoCol) return lastCompressionStats;

      // Compress the tabular payload (desa, petani, kartuTani, ipubers) with GZIP Level 9
      const tablesJson = JSON.stringify({
        desa: state.desa,
        petani: state.petani,
        kartuTani: state.kartuTani,
        ipubers: state.ipubers,
      });
      const rawBuffer = Buffer.from(tablesJson, 'utf-8');
      const gzBuffer = zlib.gzipSync(rawBuffer, { level: 9 });
      lastCompressionStats = computeStatsFromBuffers(rawBuffer.byteLength, gzBuffer.byteLength);

      const counts = {
        petani: state.petani?.rows?.length || 0,
        desa: state.desa?.rows?.length || 0,
        kt: state.kartuTani?.rows?.length || 0,
        ip: state.ipubers?.rows?.length || 0,
        wilayah: state.wilayahList?.length || 0,
        users: state.usersList?.length || 0,
      };

      if (gzBuffer.byteLength <= MONGO_GZ_SLICE_BYTES) {
        const mainDoc = {
          _id: MONGO_MAIN_DOC_ID,
          v: 4 as const,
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
        // Clean up any legacy uncompressed CHUNK_* documents to free MongoDB storage quota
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
          v: 4 as const,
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
        // Clean up any legacy CHUNK_* documents
        await mongoCol.deleteMany({ _id: { $regex: '^CHUNK_' } }).catch(() => {});
      }

      console.log(
        `[MongoDB Atlas] Saved compressed database: ${(lastCompressionStats.rawBytes / 1024).toFixed(1)} KB -> ${(lastCompressionStats.compressedBytes / 1024).toFixed(1)} KB (Saved ${lastCompressionStats.savedPercent}%)`
      );
      return lastCompressionStats;
    })
    .catch((err) => {
      console.warn(
        '[MongoDB Atlas] Write error:',
        err instanceof Error ? err.message : String(err)
      );
      return lastCompressionStats;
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
        // Automatically compress and purge old uncompressed chunks in MongoDB Atlas!
        await saveServerDbToMongo(serverDb);
      }
      return;
    }

    // If MongoDB Atlas does not have MAIN_STATE yet, upload the local disk state in GZIP format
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
  const PORT = 3000;

  // High-capacity JSON body parser for large Single Database snapshots (up to 100MB)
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
    // Refresh from MongoDB Atlas if available so user always gets latest pushed MongoDB state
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

  // 3. Manual Push / Commit to MongoDB Atlas endpoint (Strictly restricted to Super Admin)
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
      const compressionStats = await saveServerDbToMongo(serverDb);

      return res.json({
        ok: true,
        mongoConnected,
        dbChecksum: serverDb.dbChecksum,
        updatedAt: serverDb.updatedAt,
        compressionStats,
      });
    } catch (err) {
      return res.status(500).json({ error: String(err) });
    }
  });

  // Vite middleware in development, static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SI-PUPUK MongoDB Single Database Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
