import { MongoClient } from 'mongodb';

export default async function handler(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    return res.end();
  }

  const startTime = Date.now();
  const uri =
    process.env.MONGODB_URI ||
    'mongodb+srv://prast15:prast1505@cluster0.pjvjiwl.mongodb.net/?appName=Cluster0';

  const maskedUri = uri.replace(/:([^@]+)@/, ':****@');
  const diagnostics: Record<string, any> = {
    status: 'checking',
    timestamp: new Date().toISOString(),
    nodeVersion: process.version,
    envUriConfigured: Boolean(process.env.MONGODB_URI),
    targetUri: maskedUri,
    mongoCluster: 'cluster0.pjvjiwl.mongodb.net',
    mongoDatabase: 'sipupuk_single_db',
  };

  let client: MongoClient | null = null;
  try {
    client = new MongoClient(uri, {
      serverSelectionTimeoutMS: 5000,
      connectTimeoutMS: 5000,
    });

    await client.connect();
    const db = client.db('sipupuk_single_db');
    const pingResult = await db.command({ ping: 1 });
    const col = db.collection('unified_state');
    const docCount = await col.countDocuments();
    const latencyMs = Date.now() - startTime;

    diagnostics.status = 'SUCCESS';
    diagnostics.mongoConnected = true;
    diagnostics.ping = pingResult;
    diagnostics.documentCount = docCount;
    diagnostics.latencyMs = latencyMs;
    diagnostics.message = 'MongoDB Atlas terhubung 100% dari semua browser & device!';

    res.statusCode = 200;
    return res.end(JSON.stringify(diagnostics, null, 2));
  } catch (err: any) {
    const latencyMs = Date.now() - startTime;
    diagnostics.status = 'ERROR';
    diagnostics.mongoConnected = false;
    diagnostics.latencyMs = latencyMs;
    diagnostics.error = err?.message || String(err);
    diagnostics.errorCode = err?.code;

    // Detect common issues
    if (err?.message?.includes('timed out') || err?.name === 'MongoServerSelectionError') {
      diagnostics.diagnosis =
        'IP Whitelist Belum Diaktifkan di MongoDB Atlas: Server Vercel diblokir oleh firewall MongoDB Atlas. Solusi: Buka cloud.mongodb.com -> Network Access -> Add IP Address -> Allow Access from Anywhere (0.0.0.0/0).';
    } else if (err?.message?.includes('Authentication failed') || err?.code === 18) {
      diagnostics.diagnosis =
        'User/Password MongoDB Atlas Salah: Periksa username dan password di MongoDB Atlas -> Database Access.';
    } else {
      diagnostics.diagnosis = `Terjadi kendala koneksi: ${err?.message}`;
    }

    res.statusCode = 200; // Return 200 so browser/mobile can view diagnostics JSON clearly
    return res.end(JSON.stringify(diagnostics, null, 2));
  } finally {
    if (client) {
      await client.close().catch(() => {});
    }
  }
}
