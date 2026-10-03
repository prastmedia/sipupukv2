import { MongoClient } from 'mongodb';

const MONGODB_URI =
  process.env.MONGODB_URI ||
  'mongodb+srv://prast15:prast1505@cluster0.pjvjiwl.mongodb.net/?appName=Cluster0';
const MONGO_DB_NAME = 'sipupuk_single_db';
const MONGO_CHUNKS_COL = 'push_chunks';

let cachedClient: MongoClient | null = null;
async function getMongoClient(): Promise<MongoClient> {
  if (cachedClient) return cachedClient;
  cachedClient = new MongoClient(MONGODB_URI, {
    maxPoolSize: 10,
    serverSelectionTimeoutMS: 8000,
    connectTimeoutMS: 8000,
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

    const { pushId, chunkIndex, data, totalChunks, encoding } = body || {};
    if (!pushId) {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'application/json');
      return res.end(JSON.stringify({ ok: false, error: 'pushId wajib diisi.' }));
    }

    const idx = Number(chunkIndex);
    if (!Number.isFinite(idx) || idx < 0 || typeof data !== 'string') {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'application/json');
      return res.end(JSON.stringify({ ok: false, error: 'Chunk data tidak valid.' }));
    }

    const client = await getMongoClient();
    const db = client.db(MONGO_DB_NAME);
    const chunksCol = db.collection<{ _id: string; [key: string]: any }>(MONGO_CHUNKS_COL);

    const chunkDoc = {
      _id: `${pushId}_${idx}`,
      pushId: String(pushId),
      chunkIndex: idx,
      totalChunks: Number(totalChunks) || 1,
      encoding: encoding || 'gzip_base64',
      data: String(data),
      createdAt: Date.now(),
      expiresAt: new Date(Date.now() + 3600 * 1000),
    };

    await chunksCol.replaceOne({ _id: chunkDoc._id }, chunkDoc, { upsert: true });

    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.end(
      JSON.stringify({
        ok: true,
        receivedChunks: idx + 1,
        totalChunks: Number(totalChunks) || 1,
      })
    );
  } catch (err: any) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.end(
      JSON.stringify({
        ok: false,
        error: `Gagal mengunggah chunk database: ${err?.message || String(err)}`,
      })
    );
  }
}
