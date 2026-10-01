import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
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
const SI_PUPUK_DB_FILE_PATH = path.join(DATA_DIR, 'si_pupuk_db.json');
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
    const candidatePaths = [SI_PUPUK_DB_FILE_PATH, DB_FILE_PATH];
    for (const filePath of candidatePaths) {
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, 'utf-8');
        const parsed = JSON.parse(raw) as ServerSingleDbState;
        if (parsed && parsed.v === 4 && parsed.petani && parsed.desa) {
          serverDb = parsed;
          return true;
        }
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
    const serialized = JSON.stringify(state);
    fs.writeFileSync(SI_PUPUK_DB_FILE_PATH, serialized);
    fs.writeFileSync(DB_FILE_PATH, serialized);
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

async function startServer() {
  loadServerDbFromDisk();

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
      const body = req.body as any;
      if (!body) {
        return res.status(400).json({ error: 'Payload database tidak boleh kosong' });
      }

      let petani: CompactTablePayload;
      let desa: CompactTablePayload;
      let kartuTani: CompactTablePayload;
      let ipubers: CompactTablePayload;

      if (body.v === 4 && body.petani) {
        petani = body.petani && body.petani.v === 3 ? body.petani : { v: 3, dict: [], rows: [] };
        desa = body.desa && body.desa.v === 3 ? body.desa : { v: 3, dict: [], rows: [] };
        kartuTani = body.kartuTani && body.kartuTani.v === 3 ? body.kartuTani : { v: 3, dict: [], rows: [] };
        ipubers = body.ipubers && body.ipubers.v === 3 ? body.ipubers : { v: 3, dict: [], rows: [] };
      } else {
        petani = packPetaniCompact(Array.isArray(body.records) ? body.records : []);
        desa = packDesaCompact(Array.isArray(body.desaList) ? body.desaList : []);
        kartuTani = packKartuTaniCompact(Array.isArray(body.kartuTaniRecords) ? body.kartuTaniRecords : []);
        ipubers = packIpubersCompact(Array.isArray(body.ipubersRecords) ? body.ipubersRecords : []);
      }

      const delUsers = Array.isArray(body.deletedUsernames) ? body.deletedUsernames : [];
      const usersList = deduplicateUsers([
        ...(Array.isArray(body.usersList) ? body.usersList : Array.isArray(body.users) ? body.users : []),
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
        serverDb,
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

      if (
        rawParam === 'server_single_db_snapshot' ||
        rawParam === 'cloud_hub_si_pupuk_db' ||
        rawParam === 'server_hub' ||
        rawParam === 'cloud_hub'
      ) {
        return res.json({
          ok: true,
          fileId: rawParam,
          data: serverDb,
        });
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

        // Pattern 1: JSON / si_pupuk_db file name with resource ID in Google Drive HTML array
        const p1 = html.matchAll(/\["([a-zA-Z0-9_-]{25,})",\["(si_pupuk_db(?:\.json)?|[^"]+\.json)"/gi);
        for (const m of p1) {
          const id = m[1];
          const name = m[2];
          if (!seenIds.has(id)) {
            seenIds.add(id);
            files.push({ id, name });
          }
        }

        // Pattern 2: Standard JSON / si_pupuk_db file pattern in window['_DRIVE_IVD'] or initial items
        const p2 = html.matchAll(/"([a-zA-Z0-9_-]{28,35})",\[?"(si_pupuk_db(?:\.json)?|[^"]*?\.json)"/gi);
        for (const m of p2) {
          const id = m[1];
          const name = m[2];
          if (!seenIds.has(id)) {
            seenIds.add(id);
            files.push({ id, name });
          }
        }

        // Pattern 3: Generic ID + .json / si_pupuk_db string match
        const p3 = html.matchAll(/["']([a-zA-Z0-9_-]{28,35})["'][^"']{1,120}["'](si_pupuk_db(?:\.json)?|[^"']+\.json)["']/gi);
        for (const m of p3) {
          const id = m[1];
          const name = m[2];
          if (!seenIds.has(id)) {
            seenIds.add(id);
            files.push({ id, name });
          }
        }

        // Prioritize "si_pupuk_db" / "si_pupuk_db.json" at the top of the list
        files.sort((a, b) => {
          const aMain = a.name.toLowerCase().startsWith('si_pupuk_db') ? 0 : 1;
          const bMain = b.name.toLowerCase().startsWith('si_pupuk_db') ? 0 : 1;
          return aMain - bMain;
        });
      }

      // Always include active server snapshot as primary "si_pupuk_db.json" entry
      if (serverDb && !seenIds.has('server_single_db_snapshot')) {
        const approxSize = JSON.stringify(serverDb).length;
        files.unshift({
          id: 'server_single_db_snapshot',
          name: 'si_pupuk_db.json',
          size: String(approxSize),
          modifiedTime: new Date(serverDb.updatedAt || Date.now()).toISOString(),
          webViewLink: `https://drive.google.com/drive/folders/${folderId}?usp=sharing`,
        } as any);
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
