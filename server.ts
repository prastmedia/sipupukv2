import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  CompactTablePayload,
  packPetaniCompact,
  unpackPetaniCompact,
  packDesaCompact,
  packKartuTaniCompact,
  packIpubersCompact,
} from './src/utils/compactCodec';
import {
  computeCompactTableChecksum,
  computeUnifiedDbChecksum,
  enrichWilayahFromDatasets,
  enrichDesaFromRecords,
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
const COMPILED_DB_PATH = path.resolve(process.cwd(), 'src/data/compiledDatabase.json');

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
    updatedAt: Date.now(),
    deviceId: 'local_server_init',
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
    const candidatePaths = [SI_PUPUK_DB_FILE_PATH, COMPILED_DB_PATH];
    for (const filePath of candidatePaths) {
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, 'utf-8');
        const parsed = JSON.parse(raw) as ServerSingleDbState;
        if (parsed && parsed.v === 4 && parsed.petani) {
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
    const serialized = JSON.stringify(state, null, 2);
    fs.writeFileSync(SI_PUPUK_DB_FILE_PATH, serialized);
  } catch {}
}

async function startServer() {
  loadServerDbFromDisk();

  const app = express();
  const PORT = 3000;

  // JSON body parser (up to 512MB for high-volume dataset payloads)
  app.use(express.json({ limit: '512mb' }));
  app.use(express.urlencoded({ limit: '512mb', extended: true }));

  // 1. Single Unified Database snapshot endpoint
  app.get('/api/single-db', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(serverDb);
  });

  // 2. Database Commit / Save endpoint
  app.post('/api/single-db/commit', (req, res) => {
    try {
      const body = req.body as any;
      if (!body) {
        return res.status(400).json({ error: 'Payload database tidak boleh kosong' });
      }

      if (body.v === 4 && body.petani) {
        serverDb = body;
      } else {
        const petani = packPetaniCompact(Array.isArray(body.records) ? body.records : []);
        const desa = packDesaCompact(Array.isArray(body.desaList) ? body.desaList : []);
        const kartuTani = packKartuTaniCompact(Array.isArray(body.kartuTaniRecords) ? body.kartuTaniRecords : []);
        const ipubers = packIpubersCompact(Array.isArray(body.ipubersRecords) ? body.ipubersRecords : []);
        const usersList = deduplicateUsers([
          ...(Array.isArray(body.usersList) ? body.usersList : []),
          ...DEFAULT_USERS,
        ]);
        const wilayahList = Array.isArray(body.wilayahList) ? body.wilayahList : [];
        const isCleared = Boolean(body.isCleared);

        const dbChecksum = computeUnifiedDbChecksum({
          isCleared,
          wilayahList,
          usersList,
          deletedUsernames: Array.isArray(body.deletedUsernames) ? body.deletedUsernames : [],
          desaChecksum: computeCompactTableChecksum(desa),
          petaniChecksum: computeCompactTableChecksum(petani),
          kartuTaniChecksum: computeCompactTableChecksum(kartuTani),
          ipubersChecksum: computeCompactTableChecksum(ipubers),
        });

        serverDb = {
          v: 4,
          dbChecksum,
          updatedAt: Date.now(),
          deviceId: body.deviceId || 'local_commit',
          isCleared,
          wilayahList,
          usersList,
          deletedUsernames: Array.isArray(body.deletedUsernames) ? body.deletedUsernames : [],
          desa,
          petani,
          kartuTani,
          ipubers,
        };
      }

      saveServerDbToDisk(serverDb);
      return res.json({ ok: true, dbChecksum: serverDb.dbChecksum, updatedAt: serverDb.updatedAt });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Gagal menyimpan database lokal.' });
    }
  });

  // 3. Database Download route
  app.get('/api/database/download', (_req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', 'attachment; filename="si_pupuk_db.json"');
    res.send(JSON.stringify(serverDb, null, 2));
  });

  // Vite Integration in Development
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    // Serve static files in production
    const distPath = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[SI-PUPUK] Local Storage Server running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('[SI-PUPUK] Server launch failed:', err);
});
