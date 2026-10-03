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
      // Fast ping to verify socket alive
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

export default async function handler(req: any, res: any) {
  // Permissive CORS
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', '*');
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    return res.end();
  }

  const defaultCounts = {
    petani: 0,
    desa: 0,
    kt: 0,
    ip: 0,
    wilayah: 0,
    users: 0,
  };

  const defaultStats = {
    rawBytes: 0,
    compressedBytes: 0,
    savedPercent: 88,
  };

  try {
    const client = await getMongoClient();
    const db = client.db(MONGO_DB_NAME);
    const col1 = db.collection<{ _id: string; [key: string]: any }>('unified_single_db');
    const col2 = db.collection<{ _id: string; [key: string]: any }>('unified_state');

    // Read metadata doc from both collections and select the latest state
    const [doc1, doc2] = await Promise.all([
      col1.findOne({ _id: MONGO_MAIN_DOC_ID }, { projection: { gzData: 0 } }).catch(() => null),
      col2.findOne({ _id: MONGO_MAIN_DOC_ID }, { projection: { gzData: 0 } }).catch(() => null),
    ]);

    const doc =
      doc1 && doc2
        ? Number(doc1.updatedAt || 0) >= Number(doc2.updatedAt || 0)
          ? doc1
          : doc2
        : doc1 || doc2;

    if (doc) {
      const counts = doc.counts || defaultCounts;
      const stats = doc.compressionStats || defaultStats;
      const wilayahList = doc.wilayahList || [];
      const usersList = doc.usersList || [];
      const deletedUsernames = doc.deletedUsernames || [];

      res.statusCode = 200;
      return res.end(
        JSON.stringify({
          v: 4,
          dbChecksum: doc.dbChecksum || 'v4_init_empty',
          updatedAt: doc.updatedAt || Date.now(),
          deviceId: doc.deviceId || 'server_init',
          isCleared: Boolean(doc.isCleared),
          mongoConnected: true,
          mongoCluster: 'cluster0.pjvjiwl.mongodb.net',
          mongoDatabase: MONGO_DB_NAME,
          mongoError: null,
          compressionStats: stats,
          wilayahList,
          usersList,
          deletedUsernames,
          counts: {
            petani: counts.petani || 0,
            desa: counts.desa || 0,
            kt: counts.kt || 0,
            ip: counts.ip || 0,
            wilayah: wilayahList.length || counts.wilayah || 0,
            users: usersList.length || counts.users || 0,
          },
        })
      );
    }

    // Main doc not yet created, but MongoDB connection is healthy
    res.statusCode = 200;
    return res.end(
      JSON.stringify({
        v: 4,
        dbChecksum: 'v4_init_empty',
        updatedAt: Date.now(),
        deviceId: 'server_init',
        isCleared: false,
        mongoConnected: true,
        mongoCluster: 'cluster0.pjvjiwl.mongodb.net',
        mongoDatabase: MONGO_DB_NAME,
        mongoError: null,
        compressionStats: defaultStats,
        wilayahList: [],
        usersList: [],
        deletedUsernames: [],
        counts: defaultCounts,
      })
    );
  } catch (err: any) {
    const errMsg = err?.message || String(err);
    res.statusCode = 200; // Return 200 with mongoConnected: false so client receives diagnostic payload
    return res.end(
      JSON.stringify({
        v: 4,
        dbChecksum: 'v4_error',
        updatedAt: Date.now(),
        deviceId: 'error',
        isCleared: false,
        mongoConnected: false,
        mongoCluster: 'cluster0.pjvjiwl.mongodb.net',
        mongoDatabase: MONGO_DB_NAME,
        mongoError: errMsg,
        compressionStats: defaultStats,
        wilayahList: [],
        usersList: [],
        deletedUsernames: [],
        counts: defaultCounts,
        error: errMsg,
      })
    );
  }
}
