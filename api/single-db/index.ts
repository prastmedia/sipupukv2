import zlib from 'zlib';
import { MongoClient } from 'mongodb';

const MONGODB_URI =
  process.env.MONGODB_URI ||
  'mongodb+srv://prast15:prast1505@cluster0.pjvjiwl.mongodb.net/?appName=Cluster0';
const MONGO_DB_NAME = 'sipupuk_single_db';
const MONGO_COL_NAME = 'unified_state';
const MONGO_MAIN_DOC_ID = 'MAIN_STATE';

let cachedClient: MongoClient | null = null;

async function getMongoClient(): Promise<MongoClient> {
  if (cachedClient) {
    try {
      await cachedClient.db(MONGO_DB_NAME).command({ ping: 1 });
      return cachedClient;
    } catch {
      await cachedClient.close().catch(() => {});
      cachedClient = null;
    }
  }

  const client = new MongoClient(MONGODB_URI, {
    maxPoolSize: 5,
    serverSelectionTimeoutMS: 5000,
    connectTimeoutMS: 5000,
  });

  await client.connect();
  cachedClient = client;
  return client;
}

function extractBuffer(bin: any): Buffer | null {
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

export default async function handler(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', '*');
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    return res.end();
  }

  try {
    const client = await getMongoClient();
    const db = client.db(MONGO_DB_NAME);
    const col1 = db.collection<{ _id: string; [key: string]: any }>('unified_single_db');
    const col2 = db.collection<{ _id: string; [key: string]: any }>('unified_state');

    const [doc1, doc2] = await Promise.all([
      col1.findOne({ _id: MONGO_MAIN_DOC_ID }).catch(() => null),
      col2.findOne({ _id: MONGO_MAIN_DOC_ID }).catch(() => null),
    ]);

    const doc =
      doc1 && doc2
        ? Number(doc1.updatedAt || 0) >= Number(doc2.updatedAt || 0)
          ? doc1
          : doc2
        : doc1 || doc2;
    const col = doc === doc1 ? col1 : col2;
    if (!doc || doc.v !== 4) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'application/json');
      return res.end(
        JSON.stringify({ error: 'Database belum diinisialisasi di MongoDB Atlas.' })
      );
    }

    let parsedTables: any = null;
    if (doc.format === 'gzip_v4') {
      let gzBuf: Buffer | null = null;
      if (doc.gzChunkCount && Number(doc.gzChunkCount) > 0) {
        const chunkIds: string[] = [];
        for (let i = 0; i < Number(doc.gzChunkCount); i++) {
          chunkIds.push(`GZ_CHUNK_${i}`);
        }
        const chunkDocs = await col.find({ _id: { $in: chunkIds } }).toArray();
        chunkDocs.sort((a, b) => (Number(a.chunkIndex) || 0) - (Number(b.chunkIndex) || 0));
        const buffers: Buffer[] = [];
        for (const c of chunkDocs) {
          const b = extractBuffer(c.gzSlice);
          if (b) buffers.push(b);
        }
        gzBuf = Buffer.concat(buffers);
      } else {
        gzBuf = extractBuffer(doc.gzData);
      }

      if (gzBuf) {
        const decompressed = zlib.gunzipSync(gzBuf);
        parsedTables = JSON.parse(decompressed.toString('utf-8'));
      }
    }

    const emptyCompact = { v: 3, dict: [], rows: [] };
    const fullSnapshot = {
      v: 4,
      dbChecksum: String(doc.dbChecksum || ''),
      updatedAt: Number(doc.updatedAt) || Date.now(),
      deviceId: String(doc.deviceId || 'mongodb_atlas'),
      isCleared: Boolean(doc.isCleared),
      mongoConnected: true,
      compressionStats: doc.compressionStats || { rawBytes: 0, compressedBytes: 0, savedPercent: 88 },
      wilayahList: Array.isArray(doc.wilayahList) ? doc.wilayahList : [],
      usersList: Array.isArray(doc.usersList) ? doc.usersList : [],
      deletedUsernames: Array.isArray(doc.deletedUsernames) ? doc.deletedUsernames : [],
      desa: parsedTables?.desa || emptyCompact,
      petani: parsedTables?.petani || emptyCompact,
      kartuTani: parsedTables?.kartuTani || emptyCompact,
      ipubers: parsedTables?.ipubers || emptyCompact,
      ...(Array.isArray(parsedTables?.skDinas) ? { skDinas: parsedTables.skDinas } : {}),
    };

    const payloadStr = JSON.stringify(fullSnapshot);
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.end(payloadStr);
  } catch (err: any) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.end(
      JSON.stringify({
        error: `Gagal memuat snapshot database dari MongoDB Atlas: ${err?.message || String(err)}`,
      })
    );
  }
}
