import { MongoClient } from 'mongodb';

const MONGODB_URI =
  process.env.MONGODB_URI ||
  'mongodb+srv://prast15:prast1505@cluster0.pjvjiwl.mongodb.net/?appName=Cluster0';
const MONGO_DB_NAME = 'sipupuk_single_db';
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
    serverSelectionTimeoutMS: 6000,
    connectTimeoutMS: 6000,
  });
  await client.connect();
  cachedClient = client;
  return client;
}

function setCors(res: any, origin?: string) {
  res.setHeader('Access-Control-Allow-Origin', origin || '*');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', '*');
  res.setHeader('Cache-Control', 'no-store, max-age=0');
}

export default async function handler(req: any, res: any) {
  setCors(res, req.headers?.origin);
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    return res.end();
  }

  try {
    const client = await getMongoClient();
    const db = client.db(MONGO_DB_NAME);
    const col1 = db.collection<{ _id: string; [key: string]: any }>('unified_single_db');
    const col2 = db.collection<{ _id: string; [key: string]: any }>('unified_state');

    if (req.method === 'GET') {
      const [doc1, doc2] = await Promise.all([
        col1.findOne({ _id: MONGO_MAIN_DOC_ID }, { projection: { trxCutOff: 1 } }).catch(() => null),
        col2.findOne({ _id: MONGO_MAIN_DOC_ID }, { projection: { trxCutOff: 1 } }).catch(() => null),
      ]);
      const setting = doc1?.trxCutOff || doc2?.trxCutOff || { date: '02-10-2026', time: '18:00' };
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      return res.end(JSON.stringify({ ok: true, trxCutOff: setting }));
    }

    if (req.method === 'POST') {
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

      const date = String(body?.date || '').trim() || '02-10-2026';
      const time = String(body?.time || '').trim() || '18:00';

      const trxCutOff = { date, time };

      await Promise.all([
        col1.updateOne({ _id: MONGO_MAIN_DOC_ID }, { $set: { trxCutOff } }, { upsert: false }).catch(() => {}),
        col2.updateOne({ _id: MONGO_MAIN_DOC_ID }, { $set: { trxCutOff } }, { upsert: false }).catch(() => {}),
      ]);

      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      return res.end(JSON.stringify({ ok: true, trxCutOff }));
    }

    res.statusCode = 405;
    return res.end();
  } catch (err: any) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.end(JSON.stringify({ ok: false, error: err?.message || String(err) }));
  }
}
