import zlib from 'zlib';
import { MongoClient, Binary } from 'mongodb';

const MONGODB_URI =
  process.env.MONGODB_URI ||
  'mongodb+srv://prast15:prast1505@cluster0.pjvjiwl.mongodb.net/?appName=Cluster0';
const MONGO_DB_NAME = 'sipupuk_single_db';
const MONGO_COL_NAME = 'unified_single_db';
const MONGO_MAIN_DOC_ID = 'MAIN_STATE';
const GZ_SLICE_BYTES = 10 * 1024 * 1024;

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

    if (!body) {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'application/json');
      return res.end(JSON.stringify({ ok: false, error: 'Payload commit kosong.' }));
    }

    const tablesPayload = {
      desa: body.desa || { v: 3, dict: [], rows: [] },
      petani: body.petani || { v: 3, dict: [], rows: [] },
      kartuTani: body.kartuTani || { v: 3, dict: [], rows: [] },
      ipubers: body.ipubers || { v: 3, dict: [], rows: [] },
      ...(body.skDinas !== undefined ? { skDinas: body.skDinas } : {}),
    };

    const rawStr = JSON.stringify(tablesPayload);
    const rawBuf = Buffer.from(rawStr, 'utf-8');
    const rawByteLen = rawBuf.byteLength;
    const gzBuf = zlib.gzipSync(rawBuf, { level: 9 });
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

    const client = await getMongoClient();
    const db = client.db(MONGO_DB_NAME);
    const mainCol1 = db.collection<{ _id: string; [key: string]: any }>('unified_single_db');
    const mainCol2 = db.collection<{ _id: string; [key: string]: any }>('unified_state');

    const effectiveWilayah = Array.isArray(body.wilayahList) ? body.wilayahList : [];
    const effectiveDelUsers = Array.isArray(body.deletedUsernames) ? body.deletedUsernames : [];
    const effectiveUsers = Array.isArray(body.usersList) ? body.usersList : [];
    const effectiveIsCleared = Boolean(body.isCleared);
    const effectiveDeviceId = String(body.deviceId || 'super_admin_commit');
    const effectiveUpdatedAt = Number(body.updatedAt) || Date.now();
    const effectiveDbChecksum = String(body.dbChecksum || `v4_${Date.now()}`);

    const counts = {
      petani: tablesPayload.petani.rows?.length || 0,
      desa: tablesPayload.desa.rows?.length || 0,
      kt: tablesPayload.kartuTani.rows?.length || 0,
      ip: tablesPayload.ipubers.rows?.length || 0,
      wilayah: effectiveWilayah.length,
      users: effectiveUsers.length,
    };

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

    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.end(
      JSON.stringify({
        ok: true,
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
        error: `Gagal commit database ke MongoDB Atlas: ${err?.message || String(err)}`,
      })
    );
  }
}
