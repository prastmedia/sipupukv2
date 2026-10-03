import zlib from 'zlib';
import { MongoClient, Binary } from 'mongodb';

const MONGODB_URI =
  process.env.MONGODB_URI ||
  'mongodb+srv://prast15:prast1505@cluster0.pjvjiwl.mongodb.net/?appName=Cluster0';
const MONGO_DB_NAME = 'sipupuk_single_db';
const MONGO_COL_NAME = 'unified_single_db';
const MONGO_MAIN_DOC_ID = 'MAIN_STATE';
const MONGO_SESSIONS_COL = 'push_sessions';
const MONGO_CHUNKS_COL = 'push_chunks';
const GZ_SLICE_BYTES = 10 * 1024 * 1024; // 10MB chunk boundary

let cachedClient: MongoClient | null = null;
async function getMongoClient(): Promise<MongoClient> {
  if (cachedClient) return cachedClient;
  cachedClient = new MongoClient(MONGODB_URI, {
    maxPoolSize: 10,
    serverSelectionTimeoutMS: 10000,
    connectTimeoutMS: 10000,
  });
  await cachedClient.connect();
  return cachedClient;
}

function setCors(res: any, origin?: string) {
  res.setHeader('Access-Control-Allow-Origin', origin || '*');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, X-Requested-With, Accept'
  );
}

export default async function handler(req: any, res: any) {
  setCors(res, req.headers?.origin);
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    return res.end();
  }

  if (req.method === 'GET') {
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json');
    return res.end(JSON.stringify({ ok: false, retryPost: true }));
  }

  try {
    let body = req.body;
    if (typeof body === 'string' && body.trim()) {
      try {
        body = JSON.parse(body);
      } catch {}
    } else if (!body && typeof req.on === 'function') {
      body = await new Promise((resolve) => {
        const chunks: Buffer[] = [];
        req.on('data', (c: Buffer) => chunks.push(c));
        req.on('end', () => {
          try {
            const raw = Buffer.concat(chunks).toString('utf-8');
            resolve(raw ? JSON.parse(raw) : {});
          } catch {
            resolve({});
          }
        });
        req.on('error', () => resolve({}));
      });
    }

    const pushId = String(body?.pushId || '');
    if (!pushId) {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'application/json');
      return res.end(JSON.stringify({ ok: false, error: 'pushId wajib diisi.' }));
    }

    const client = await getMongoClient();
    const db = client.db(MONGO_DB_NAME);
    const sessionsCol = db.collection<{ _id: string; [key: string]: any }>(MONGO_SESSIONS_COL);
    const chunksCol = db.collection<{ _id: string; [key: string]: any }>(MONGO_CHUNKS_COL);
    const mainCol1 = db.collection<{ _id: string; [key: string]: any }>('unified_single_db');
    const mainCol2 = db.collection<{ _id: string; [key: string]: any }>('unified_state');

    // Retrieve session and chunks from MongoDB
    const session = await sessionsCol.findOne({ _id: pushId });
    const chunkDocs = await chunksCol.find({ pushId }).toArray();

    if (!session && chunkDocs.length === 0) {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'application/json');
      return res.end(
        JSON.stringify({
          ok: false,
          error: 'Sesi Push tidak ditemukan atau paket data kosong. Silakan ulangi Push.',
        })
      );
    }

    chunkDocs.sort((a, b) => (Number(a.chunkIndex) || 0) - (Number(b.chunkIndex) || 0));
    const combinedStr = chunkDocs.map((c) => String(c.data || '')).join('');

    const effectiveEncoding =
      body.encoding === 'gzip_base64' || session?.encoding === 'gzip_base64'
        ? 'gzip_base64'
        : 'utf8_json';

    let gzBuf: Buffer;
    let rawByteLen = 0;
    let parsedTables: any = null;

    if (effectiveEncoding === 'gzip_base64') {
      gzBuf = Buffer.from(combinedStr, 'base64');
      const decompressedBuf = zlib.gunzipSync(gzBuf);
      rawByteLen = decompressedBuf.byteLength;
      parsedTables = JSON.parse(decompressedBuf.toString('utf-8'));
    } else {
      const decompressedBuf = Buffer.from(combinedStr, 'utf-8');
      rawByteLen = decompressedBuf.byteLength;
      gzBuf = zlib.gzipSync(decompressedBuf, { level: 9 });
      parsedTables = JSON.parse(combinedStr);
    }

    const compressedByteLen = gzBuf.byteLength;
    const savedPercent =
      rawByteLen > 0
        ? Math.max(0, Math.min(99, Math.round(((rawByteLen - compressedByteLen) / rawByteLen) * 100)))
        : 88;

    const compressionStats = {
      rawBytes: rawByteLen,
      compressedBytes: compressedByteLen,
      savedPercent,
    };

    const effectiveWilayah = Array.isArray(body.wilayahList)
      ? body.wilayahList
      : session?.wilayahList || [];
    const effectiveDelUsers = Array.isArray(body.deletedUsernames)
      ? body.deletedUsernames
      : session?.deletedUsernames || [];
    const effectiveUsers = Array.isArray(body.usersList)
      ? body.usersList
      : session?.usersList || [];
    const effectiveIsCleared =
      body.isCleared !== undefined ? Boolean(body.isCleared) : Boolean(session?.isCleared);
    const effectiveDeviceId = String(body.deviceId || session?.deviceId || 'super_admin_push');
    const effectiveUpdatedAt = Number(body.updatedAt) || Number(session?.updatedAt) || Date.now();
    const effectiveDbChecksum = String(body.dbChecksum || session?.dbChecksum || `v4_${Date.now()}`);

    const counts = {
      petani: parsedTables?.petani?.rows?.length || 0,
      desa: parsedTables?.desa?.rows?.length || 0,
      kt: parsedTables?.kartuTani?.rows?.length || 0,
      ip: parsedTables?.ipubers?.rows?.length || 0,
      wilayah: effectiveWilayah.length,
      users: effectiveUsers.length,
    };

    // Store in MongoDB collection
    if (compressedByteLen < GZ_SLICE_BYTES) {
      const mainDoc = {
        _id: MONGO_MAIN_DOC_ID,
        v: 4,
        format: 'gzip_v4',
        dbChecksum: effectiveDbChecksum,
        updatedAt: effectiveUpdatedAt,
        deviceId: effectiveDeviceId,
        isCleared: effectiveIsCleared,
        wilayahList: effectiveWilayah,
        usersList: effectiveUsers,
        deletedUsernames: effectiveDelUsers,
        counts,
        compressionStats,
        gzChunkCount: 0,
        gzData: new Binary(gzBuf),
      };

      await Promise.all([
        mainCol1.replaceOne({ _id: MONGO_MAIN_DOC_ID }, mainDoc, { upsert: true }),
        mainCol2.replaceOne({ _id: MONGO_MAIN_DOC_ID }, mainDoc, { upsert: true }),
      ]);
      await Promise.all([
        mainCol1.deleteMany({ _id: { $regex: '^GZ_CHUNK_' } }).catch(() => {}),
        mainCol2.deleteMany({ _id: { $regex: '^GZ_CHUNK_' } }).catch(() => {}),
      ]);
    } else {
      const gzChunkCount = Math.ceil(compressedByteLen / GZ_SLICE_BYTES);
      const ops: any[] = [];
      for (let i = 0; i < gzChunkCount; i++) {
        const start = i * GZ_SLICE_BYTES;
        const end = Math.min(start + GZ_SLICE_BYTES, compressedByteLen);
        const slice = gzBuf.subarray(start, end);
        ops.push({
          replaceOne: {
            filter: { _id: `GZ_CHUNK_${i}` },
            replacement: {
              _id: `GZ_CHUNK_${i}`,
              chunkIndex: i,
              totalChunks: gzChunkCount,
              gzSlice: new Binary(slice),
              updatedAt: effectiveUpdatedAt,
            },
            upsert: true,
          },
        });
      }
      await Promise.all([
        mainCol1.bulkWrite(ops, { ordered: false }),
        mainCol2.bulkWrite(ops, { ordered: false }),
      ]);

      const mainDoc = {
        _id: MONGO_MAIN_DOC_ID,
        v: 4,
        format: 'gzip_v4',
        dbChecksum: effectiveDbChecksum,
        updatedAt: effectiveUpdatedAt,
        deviceId: effectiveDeviceId,
        isCleared: effectiveIsCleared,
        wilayahList: effectiveWilayah,
        usersList: effectiveUsers,
        deletedUsernames: effectiveDelUsers,
        counts,
        compressionStats,
        gzChunkCount,
        gzData: null,
      };

      await Promise.all([
        mainCol1.replaceOne({ _id: MONGO_MAIN_DOC_ID }, mainDoc, { upsert: true }),
        mainCol2.replaceOne({ _id: MONGO_MAIN_DOC_ID }, mainDoc, { upsert: true }),
      ]);
    }

    // Clean up temporary session & chunk documents asynchronously
    sessionsCol.deleteOne({ _id: pushId }).catch(() => {});
    chunksCol.deleteMany({ pushId }).catch(() => {});

    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.end(
      JSON.stringify({
        ok: true,
        mongoConnected: true,
        dbChecksum: effectiveDbChecksum,
        updatedAt: effectiveUpdatedAt,
        compressionStats,
        counts,
      })
    );
  } catch (err: any) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.end(
      JSON.stringify({
        ok: false,
        error: `Gagal menyelesaikan Push Database ke MongoDB Atlas: ${err?.message || String(err)}`,
      })
    );
  }
}
