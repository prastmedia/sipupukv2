import { MongoClient } from 'mongodb';

const MONGODB_URI =
  process.env.MONGODB_URI ||
  'mongodb+srv://prast15:prast1505@cluster0.pjvjiwl.mongodb.net/?appName=Cluster0';
const MONGO_DB_NAME = 'sipupuk_single_db';
const MONGO_SESSIONS_COL = 'push_sessions';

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

    if (!body || !body.pushId) {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'application/json');
      return res.end(JSON.stringify({ ok: false, error: 'pushId wajib diisi.' }));
    }

    const client = await getMongoClient();
    const db = client.db(MONGO_DB_NAME);
    const sessionsCol = db.collection<{ _id: string; [key: string]: any }>(MONGO_SESSIONS_COL);

    const sessionDoc = {
      _id: String(body.pushId),
      pushId: String(body.pushId),
      userRole: String(body.userRole || 'super_admin'),
      dbChecksum: String(body.dbChecksum || ''),
      updatedAt: Number(body.updatedAt) || Date.now(),
      deviceId: String(body.deviceId || 'super_admin_push'),
      isCleared: Boolean(body.isCleared),
      wilayahList: Array.isArray(body.wilayahList) ? body.wilayahList : [],
      usersList: Array.isArray(body.usersList) ? body.usersList : [],
      deletedUsernames: Array.isArray(body.deletedUsernames) ? body.deletedUsernames : [],
      encoding: body.encoding === 'gzip_base64' ? 'gzip_base64' : 'utf8_json',
      totalChunks: Math.max(1, Number(body.totalChunks) || 1),
      createdAt: Date.now(),
      expiresAt: new Date(Date.now() + 3600 * 1000),
    };

    await sessionsCol.replaceOne({ _id: sessionDoc._id }, sessionDoc, { upsert: true });

    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.end(JSON.stringify({ ok: true, pushId: body.pushId }));
  } catch (err: any) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.end(
      JSON.stringify({
        ok: false,
        error: `Gagal inisialisasi sesi Push: ${err?.message || String(err)}`,
      })
    );
  }
}
