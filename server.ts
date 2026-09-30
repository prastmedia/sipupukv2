import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { initializeApp } from 'firebase/app';
import {
  initializeFirestore,
  getFirestore,
  memoryLocalCache,
  setLogLevel,
  collection,
  doc,
  getDoc,
  getDocs,
} from 'firebase/firestore';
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

// Silence any internal Firebase SDK logs on the server
try {
  setLogLevel('silent');
} catch {}

const firebaseConfigPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf-8'));

const fbApp = initializeApp(firebaseConfig, 'server-single-db');
const firestoreDb = (() => {
  const dbId = (firebaseConfig as any).firestoreDatabaseId;
  try {
    if (dbId) {
      return initializeFirestore(
        fbApp,
        {
          localCache: memoryLocalCache(),
        },
        dbId
      );
    }
    return initializeFirestore(fbApp, {
      localCache: memoryLocalCache(),
    });
  } catch {
    return dbId ? getFirestore(fbApp, dbId) : getFirestore(fbApp);
  }
})();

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

function deduplicateById<T extends { id?: string }>(items: T[]): T[] {
  const map = new Map<string, T>();
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!item) continue;
    const key = item.id || `idx_${i}`;
    map.set(key, item);
  }
  return Array.from(map.values());
}

function deduplicateDesaList(items: RegisteredDesa[]): RegisteredDesa[] {
  const map = new Map<string, RegisteredDesa>();
  for (let i = 0; i < items.length; i++) {
    const d = items[i];
    if (!d || !d.kodeDesa || !d.namaDesa) continue;
    const key = `${(d.namaKabupaten || '').trim().toLowerCase()}__${d.kodeDesa.trim().toLowerCase()}`;
    map.set(key, d);
  }
  return Array.from(map.values());
}

// Active SSE clients for instant real-time cross-device broadcast
const sseClients = new Set<express.Response>();

function broadcastDbChange(): void {
  const eventPayload = JSON.stringify({
    type: 'db:changed',
    dbChecksum: serverDb.dbChecksum,
    updatedAt: serverDb.updatedAt,
    deviceId: serverDb.deviceId,
    isCleared: serverDb.isCleared,
    counts: {
      petani: serverDb.petani?.rows?.length || 0,
      desa: serverDb.desa?.rows?.length || 0,
      kt: serverDb.kartuTani?.rows?.length || 0,
      ip: serverDb.ipubers?.rows?.length || 0,
      wilayah: serverDb.wilayahList?.length || 0,
    },
  });
  for (const res of sseClients) {
    try {
      res.write(`data: ${eventPayload}\n\n`);
    } catch {
      sseClients.delete(res);
    }
  }
}

function buildStateFromUnpacked(params: {
  records: PetaniRecord[];
  wilayahList: RegisteredWilayah[];
  desaList: RegisteredDesa[];
  kartuTaniRecords: TransaksiKartuTani[];
  ipubersRecords: TransaksiIpubers[];
  usersList: UserAccount[];
  deletedUsernames: string[];
  isCleared: boolean;
  deviceId: string;
}): ServerSingleDbState {
  const cleanDelUsers = Array.isArray(params.deletedUsernames) ? params.deletedUsernames : [];
  const cleanUsers = deduplicateUsers([...(params.usersList || []), ...DEFAULT_USERS]).filter(
    (u) => !cleanDelUsers.includes(u.username.trim().toLowerCase())
  );
  const cleanWilayah = params.isCleared
    ? params.wilayahList || []
    : enrichWilayahFromDatasets(
        params.wilayahList || [],
        params.records || [],
        params.desaList || [],
        params.kartuTaniRecords || [],
        params.ipubersRecords || []
      );

  const petani = packPetaniCompact(params.records || []);
  const desa = packDesaCompact(params.desaList || []);
  const kartuTani = packKartuTaniCompact(params.kartuTaniRecords || []);
  const ipubers = packIpubersCompact(params.ipubersRecords || []);

  const dbChecksum = computeUnifiedDbChecksum({
    isCleared: params.isCleared,
    wilayahList: cleanWilayah,
    usersList: cleanUsers,
    deletedUsernames: cleanDelUsers,
    desaChecksum: computeCompactTableChecksum(desa),
    petaniChecksum: computeCompactTableChecksum(petani),
    kartuTaniChecksum: computeCompactTableChecksum(kartuTani),
    ipubersChecksum: computeCompactTableChecksum(ipubers),
  });

  return {
    v: 4,
    dbChecksum,
    updatedAt: Date.now(),
    deviceId: params.deviceId || 'server_sync',
    isCleared: Boolean(params.isCleared),
    wilayahList: cleanWilayah,
    usersList: cleanUsers,
    deletedUsernames: cleanDelUsers,
    desa,
    petani,
    kartuTani,
    ipubers,
  };
}

async function fetchAndUnpackFirestoreCol<T>(
  colName: string,
  unpacker: (data: Record<string, any>) => T[]
): Promise<T[]> {
  try {
    const snap = await getDocs(collection(firestoreDb, colName));
    const sortedDocs = [...snap.docs].sort((a, b) => a.id.localeCompare(b.id));
    const out: T[] = [];
    for (const d of sortedDocs) {
      const items = unpacker(d.data());
      for (let i = 0; i < items.length; i++) {
        out.push(items[i]);
      }
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * One-time automatic server bootstrap from Firestore (READ-ONLY, 0 writes)
 * Consolidates any data sitting in `sipupuk_meta/state`, `sipupuk_petani`, `sipupuk_wilayah`,
 * `sipupuk_desa`, `sipupuk_kartu_tani`, `sipupuk_ipubers`, `sipupuk_users` into the Server Single Database.
 */
async function bootstrapServerDbFromFirestore(): Promise<void> {
  try {
    const [metaSnap, wSnap, uSnap, cloudPetani, cloudDesa, cloudKt, cloudIp] = await Promise.all([
      getDoc(doc(firestoreDb, 'sipupuk_meta', 'state')).catch(() => null),
      getDoc(doc(firestoreDb, 'sipupuk_wilayah', 'registry')).catch(() => null),
      getDoc(doc(firestoreDb, 'sipupuk_users', 'accounts')).catch(() => null),
      fetchAndUnpackFirestoreCol('sipupuk_petani', unpackPetaniCompact),
      fetchAndUnpackFirestoreCol('sipupuk_desa', unpackDesaCompact),
      fetchAndUnpackFirestoreCol('sipupuk_kartu_tani', unpackKartuTaniCompact),
      fetchAndUnpackFirestoreCol('sipupuk_ipubers', unpackIpubersCompact),
    ]);

    const metaData = metaSnap && metaSnap.exists() ? metaSnap.data() : null;
    const isCleared = Boolean(metaData?.isCleared);

    // Also unpack any inline tables stored directly inside `sipupuk_meta/state`
    const inlineTables = metaData?.inlineTables || {};
    const inlinePetani = unpackPetaniCompact(metaData?.petaniInline || inlineTables.petani);
    const inlineDesa = unpackDesaCompact(metaData?.desaInline || inlineTables.desa);
    const inlineKt = unpackKartuTaniCompact(metaData?.kartuTaniInline || inlineTables.kartuTani);
    const inlineIp = unpackIpubersCompact(metaData?.ipubersInline || inlineTables.ipubers);

    const existingPetani = unpackPetaniCompact(serverDb.petani);
    const existingDesa = unpackDesaCompact(serverDb.desa);
    const existingKt = unpackKartuTaniCompact(serverDb.kartuTani);
    const existingIp = unpackIpubersCompact(serverDb.ipubers);

    const mergedPetani = deduplicateById([...cloudPetani, ...inlinePetani, ...existingPetani]);
    const mergedDesa = deduplicateDesaList([...cloudDesa, ...inlineDesa, ...existingDesa]);
    const mergedKt = deduplicateById([...cloudKt, ...inlineKt, ...existingKt]);
    const mergedIp = deduplicateById([...cloudIp, ...inlineIp, ...existingIp]);

    const rawWilayah: RegisteredWilayah[] = [
      ...(Array.isArray(metaData?.wilayahList) ? metaData.wilayahList : []),
      ...(wSnap && wSnap.exists() && Array.isArray(wSnap.data()?.wilayahList)
        ? wSnap.data()!.wilayahList
        : []),
      ...(serverDb.wilayahList || []),
    ];

    const rawDelUsers: string[] = Array.from(
      new Set([
        ...(Array.isArray(metaData?.deletedUsernames) ? metaData.deletedUsernames : []),
        ...(uSnap && uSnap.exists() && Array.isArray(uSnap.data()?.deletedUsernames)
          ? uSnap.data()!.deletedUsernames
          : []),
        ...(serverDb.deletedUsernames || []),
      ])
    );

    const rawUsers: UserAccount[] = [
      ...(Array.isArray(metaData?.usersList) ? metaData.usersList : []),
      ...(uSnap && uSnap.exists() && Array.isArray(uSnap.data()?.usersList)
        ? uSnap.data()!.usersList
        : []),
      ...(serverDb.usersList || []),
    ];

    const hasAnyCloudData =
      mergedPetani.length > 0 ||
      mergedDesa.length > 0 ||
      mergedKt.length > 0 ||
      mergedIp.length > 0 ||
      rawWilayah.length > 0 ||
      rawUsers.length > 0;

    if (hasAnyCloudData) {
      const nextState = buildStateFromUnpacked({
        records: mergedPetani,
        wilayahList: rawWilayah,
        desaList: mergedDesa,
        kartuTaniRecords: mergedKt,
        ipubersRecords: mergedIp,
        usersList: rawUsers,
        deletedUsernames: rawDelUsers,
        isCleared: isCleared && mergedPetani.length === 0,
        deviceId: 'firestore_bootstrap',
      });
      if (nextState.dbChecksum !== serverDb.dbChecksum) {
        serverDb = nextState;
        saveServerDbToDisk(serverDb);
        broadcastDbChange();
      }
    }
  } catch {}
}

async function startServer() {
  loadServerDbFromDisk();
  // Asynchronously bootstrap & merge any existing Firestore data into the Server Single Database
  bootstrapServerDbFromFirestore().catch(() => {});

  const app = express();
  const PORT = 3000;

  // High-capacity JSON body parser for large Single Database snapshots (up to 100MB)
  app.use(express.json({ limit: '100mb' }));

  // 1. Lightweight checksum & metadata endpoint
  app.get('/api/single-db/checksum', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      v: 4,
      dbChecksum: serverDb.dbChecksum,
      updatedAt: serverDb.updatedAt,
      deviceId: serverDb.deviceId,
      isCleared: serverDb.isCleared,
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

  // 2. Full Single Unified Database snapshot endpoint (1-Step Read)
  app.get('/api/single-db', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(serverDb);
  });

  // 3. Real-Time Server-Sent Events (SSE) stream for instant cross-device sync
  app.get('/api/single-db/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const initPayload = JSON.stringify({
      type: 'connected',
      dbChecksum: serverDb.dbChecksum,
      updatedAt: serverDb.updatedAt,
      deviceId: serverDb.deviceId,
      isCleared: serverDb.isCleared,
    });
    res.write(`data: ${initPayload}\n\n`);

    sseClients.add(res);

    const keepAliveTimer = setInterval(() => {
      try {
        res.write(`:keepalive ${Date.now()}\n\n`);
      } catch {
        clearInterval(keepAliveTimer);
        sseClients.delete(res);
      }
    }, 15000);

    req.on('close', () => {
      clearInterval(keepAliveTimer);
      sseClients.delete(res);
    });
  });

  // 4. Automatic Cross-Device Reconcile endpoint (merges client local data with Server Single Database)
  app.post('/api/single-db/reconcile', (req, res) => {
    try {
      const body = req.body as Partial<ServerSingleDbState> | undefined;
      if (!body || body.v !== 4) {
        return res.json(serverDb);
      }

      // Fast Path 1: Checksums already match — 0 unpacking needed!
      if (body.dbChecksum && body.dbChecksum === serverDb.dbChecksum) {
        return res.json(serverDb);
      }

      const srvRowCount =
        (serverDb.petani?.rows?.length || 0) +
        (serverDb.desa?.rows?.length || 0) +
        (serverDb.kartuTani?.rows?.length || 0) +
        (serverDb.ipubers?.rows?.length || 0);

      // Fast Path 2: Server is empty and not explicitly cleared — adopt client's pre-packed snapshot in O(1)!
      if (
        srvRowCount === 0 &&
        !serverDb.isCleared &&
        body.petani?.v === 3 &&
        body.desa?.v === 3 &&
        body.kartuTani?.v === 3 &&
        body.ipubers?.v === 3
      ) {
        const delUsers = Array.isArray(body.deletedUsernames) ? body.deletedUsernames : [];
        const usersList = deduplicateUsers([
          ...(Array.isArray(body.usersList) ? body.usersList : []),
          ...DEFAULT_USERS,
        ]).filter((u) => !delUsers.includes(u.username.trim().toLowerCase()));
        const wilayahList = Array.isArray(body.wilayahList) ? body.wilayahList : [];
        const dbChecksum =
          body.dbChecksum ||
          computeUnifiedDbChecksum({
            isCleared: Boolean(body.isCleared),
            wilayahList,
            usersList,
            deletedUsernames: delUsers,
            desaChecksum: computeCompactTableChecksum(body.desa),
            petaniChecksum: computeCompactTableChecksum(body.petani),
            kartuTaniChecksum: computeCompactTableChecksum(body.kartuTani),
            ipubersChecksum: computeCompactTableChecksum(body.ipubers),
          });

        serverDb = {
          v: 4,
          dbChecksum,
          updatedAt: Date.now(),
          deviceId: body.deviceId || 'reconciled_fast',
          isCleared: Boolean(body.isCleared),
          wilayahList,
          usersList,
          deletedUsernames: delUsers,
          desa: body.desa,
          petani: body.petani,
          kartuTani: body.kartuTani,
          ipubers: body.ipubers,
        };
        saveServerDbToDisk(serverDb);
        broadcastDbChange();
        return res.json(serverDb);
      }

      const clientPetani = unpackPetaniCompact(body.petani);
      const clientDesa = unpackDesaCompact(body.desa);
      const clientKt = unpackKartuTaniCompact(body.kartuTani);
      const clientIp = unpackIpubersCompact(body.ipubers);
      const clientWilayah = Array.isArray(body.wilayahList) ? body.wilayahList : [];
      const clientUsers = Array.isArray(body.usersList) ? body.usersList : [];
      const clientDelUsers = Array.isArray(body.deletedUsernames) ? body.deletedUsernames : [];

      const srvPetani = unpackPetaniCompact(serverDb.petani);
      const srvDesa = unpackDesaCompact(serverDb.desa);
      const srvKt = unpackKartuTaniCompact(serverDb.kartuTani);
      const srvIp = unpackIpubersCompact(serverDb.ipubers);

      // If server was explicitly cleared more recently than client, keep server state
      if (serverDb.isCleared && serverDb.updatedAt > (body.updatedAt || 0) && srvPetani.length === 0) {
        return res.json(serverDb);
      }

      const mergedPetani = deduplicateById([...srvPetani, ...clientPetani]);
      const mergedDesa = deduplicateDesaList([...srvDesa, ...clientDesa]);
      const mergedKt = deduplicateById([...srvKt, ...clientKt]);
      const mergedIp = deduplicateById([...srvIp, ...clientIp]);
      const mergedDelUsers = Array.from(
        new Set([...(serverDb.deletedUsernames || []), ...clientDelUsers])
      );
      const mergedUsers = deduplicateUsers([
        ...(serverDb.usersList || []),
        ...clientUsers,
        ...DEFAULT_USERS,
      ]).filter((u) => !mergedDelUsers.includes(u.username.trim().toLowerCase()));

      const mergedWilayah = enrichWilayahFromDatasets(
        [...(serverDb.wilayahList || []), ...clientWilayah],
        mergedPetani,
        mergedDesa,
        mergedKt,
        mergedIp
      );

      const nextState = buildStateFromUnpacked({
        records: mergedPetani,
        wilayahList: mergedWilayah,
        desaList: mergedDesa,
        kartuTaniRecords: mergedKt,
        ipubersRecords: mergedIp,
        usersList: mergedUsers,
        deletedUsernames: mergedDelUsers,
        isCleared: false,
        deviceId: body.deviceId || 'reconciled',
      });

      if (nextState.dbChecksum !== serverDb.dbChecksum) {
        serverDb = nextState;
        saveServerDbToDisk(serverDb);
        broadcastDbChange();
      }

      return res.json(serverDb);
    } catch {
      return res.json(serverDb);
    }
  });

  // 5. Authoritative Commit endpoint (called whenever a user creates/updates/deletes/imports/clears data)
  app.post('/api/single-db/commit', (req, res) => {
    try {
      const body = req.body as Partial<ServerSingleDbState> | undefined;
      if (!body || body.v !== 4) {
        return res.status(400).json({ error: 'Invalid Single Database payload' });
      }

      const petani: CompactTablePayload =
        body.petani && body.petani.v === 3
          ? body.petani
          : { v: 3, dict: [], rows: [] };
      const desa: CompactTablePayload =
        body.desa && body.desa.v === 3
          ? body.desa
          : { v: 3, dict: [], rows: [] };
      const kartuTani: CompactTablePayload =
        body.kartuTani && body.kartuTani.v === 3
          ? body.kartuTani
          : { v: 3, dict: [], rows: [] };
      const ipubers: CompactTablePayload =
        body.ipubers && body.ipubers.v === 3
          ? body.ipubers
          : { v: 3, dict: [], rows: [] };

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

      serverDb = {
        v: 4,
        dbChecksum,
        updatedAt: Date.now(),
        deviceId: body.deviceId || 'client_commit',
        isCleared,
        wilayahList,
        usersList,
        deletedUsernames: delUsers,
        desa,
        petani,
        kartuTani,
        ipubers,
      };

      saveServerDbToDisk(serverDb);
      broadcastDbChange();

      return res.json({
        ok: true,
        dbChecksum: serverDb.dbChecksum,
        updatedAt: serverDb.updatedAt,
      });
    } catch (err) {
      return res.status(500).json({ error: String(err) });
    }
  });

  // 6. Direct Public Google Drive Download Proxy (allows any device to download public Google Drive JSON without OAuth login)
  app.get('/api/gdrive/download', async (req, res) => {
    try {
      const rawParam = String(req.query.fileId || req.query.url || '').trim();
      if (!rawParam) {
        return res.status(400).json({ error: 'File ID atau URL Google Drive wajib disertakan.' });
      }

      // Extract file ID from various Google Drive URL formats
      let fileId = rawParam;
      const fileIdMatch =
        rawParam.match(/\/d\/([a-zA-Z0-9_-]+)/) ||
        rawParam.match(/[?&]id=([a-zA-Z0-9_-]+)/) ||
        rawParam.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
      if (fileIdMatch && fileIdMatch[1]) {
        fileId = fileIdMatch[1];
      }

      // Multiple fallback download URLs
      const downloadUrls = [
        `https://drive.usercontent.google.com/download?id=${encodeURIComponent(fileId)}&export=download&confirm=t`,
        `https://drive.google.com/uc?export=download&id=${encodeURIComponent(fileId)}&confirm=t`,
        `https://docs.google.com/uc?export=download&id=${encodeURIComponent(fileId)}`,
      ];

      let jsonPayload: any = null;
      let lastStatus = 404;

      for (const dlUrl of downloadUrls) {
        try {
          const driveResp = await fetch(dlUrl, {
            headers: {
              'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
              Accept: 'application/json,text/plain,*/*',
            },
          });

          lastStatus = driveResp.status;
          if (driveResp.ok) {
            const text = await driveResp.text();
            try {
              jsonPayload = JSON.parse(text);
              break;
            } catch {
              // Might be an HTML redirect or confirmation page, continue to next URL
            }
          }
        } catch {}
      }

      if (jsonPayload) {
        return res.json({
          ok: true,
          fileId,
          data: jsonPayload,
        });
      }

      // Fallback: If public download failed but server has the authoritative single db state, return it
      if (serverDb && (serverDb.petani?.rows?.length > 0 || serverDb.isCleared)) {
        return res.json({
          ok: true,
          fileId: 'server_hub_fallback',
          data: serverDb,
        });
      }

      return res.status(lastStatus || 400).json({
        error:
          'Gagal mengunduh berkas dari Google Drive. Pastikan berkas diatur ke "Siapa saja yang memiliki link (Anyone with the link)".',
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Gagal memproses pengunduhan Google Drive.' });
    }
  });

  // 7. Public Google Drive Folder File Scanner (discovers JSON files inside a public shared folder without login)
  app.get('/api/gdrive/public-folder-files', async (req, res) => {
    try {
      const rawFolder = String(
        req.query.folderId || req.query.url || '1qzIr6jtXJDUsS_m-JxpVqFaqsqFAGmZm'
      ).trim();
      let folderId = rawFolder;
      const folderMatch =
        rawFolder.match(/folders\/([a-zA-Z0-9_-]+)/) ||
        rawFolder.match(/[?&]id=([a-zA-Z0-9_-]+)/);
      if (folderMatch && folderMatch[1]) {
        folderId = folderMatch[1];
      }

      const folderUrl = `https://drive.google.com/drive/folders/${encodeURIComponent(folderId)}`;
      const driveResp = await fetch(folderUrl, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        },
      });

      const files: Array<{ id: string; name: string }> = [];
      const seenIds = new Set<string>();

      if (driveResp.ok) {
        const html = await driveResp.text();

        // Pattern 1: JSON file name with resource ID in Google Drive HTML array
        const p1 = html.matchAll(/\["([a-zA-Z0-9_-]{25,})",\["([^"]+\.json)"/g);
        for (const m of p1) {
          const id = m[1];
          const name = m[2];
          if (!seenIds.has(id)) {
            seenIds.add(id);
            files.push({ id, name });
          }
        }

        // Pattern 2: Standard JSON file pattern in window['_DRIVE_IVD'] or initial items
        const p2 = html.matchAll(/"([a-zA-Z0-9_-]{28,35})",\[?"([^"]*?\.json)"/gi);
        for (const m of p2) {
          const id = m[1];
          const name = m[2];
          if (!seenIds.has(id)) {
            seenIds.add(id);
            files.push({ id, name });
          }
        }

        // Pattern 3: Generic ID + .json string match
        const p3 = html.matchAll(/["']([a-zA-Z0-9_-]{28,35})["'][^"']{1,120}["']([^"']+\.json)["']/g);
        for (const m of p3) {
          const id = m[1];
          const name = m[2];
          if (!seenIds.has(id)) {
            seenIds.add(id);
            files.push({ id, name });
          }
        }
      }

      // Always include active server snapshot as virtual primary fallback file
      if (serverDb && (serverDb.petani?.rows?.length > 0 || serverDb.isCleared)) {
        if (!seenIds.has('server_single_db_snapshot')) {
          files.unshift({
            id: 'server_single_db_snapshot',
            name: `sipupuk_master_database_cloud_hub.json`,
          });
        }
      }

      return res.json({
        ok: true,
        folderId,
        folderUrl: `https://drive.google.com/drive/folders/${folderId}?usp=sharing`,
        filesCount: files.length,
        files,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Gagal memindai folder Google Drive publik.' });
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
    console.log(`SI-PUPUK Single Database Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
