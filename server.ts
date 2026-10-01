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
const DB_FILE_PATH = path.join(DATA_DIR, 'single_unified_db_v4.json');
const DEFAULT_GDRIVE_FOLDER_ID = '1qzIr6jtXJDUsS_m-JxpVqFaqsqFAGmZm';

function getServerDbRowCount(state: ServerSingleDbState | null | undefined): number {
  if (!state) return 0;
  return (
    (state.petani?.rows?.length || 0) +
    (state.desa?.rows?.length || 0) +
    (state.kartuTani?.rows?.length || 0) +
    (state.ipubers?.rows?.length || 0)
  );
}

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
let lastExternalDriveFileId = '1KID7n3LlfuewI6ztDfAn02RZulH-3Og-';

function loadServerDbFromDisk(): boolean {
  try {
    const candidatePaths = [SI_PUPUK_DB_FILE_PATH, DB_FILE_PATH];
    for (const filePath of candidatePaths) {
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, 'utf-8');
        const parsed = JSON.parse(raw) as ServerSingleDbState;
        if (parsed && parsed.v === 4 && parsed.petani && parsed.desa) {
          // If disk file was marked isCleared with 0 rows, ignore it so we can hydrate from Google Drive
          if (parsed.isCleared && getServerDbRowCount(parsed) === 0) {
            continue;
          }
          if (Array.isArray(parsed.usersList)) {
            parsed.usersList = parsed.usersList.map((u) => {
              if (u && u.username?.trim().toLowerCase() === 'verifikator_klt') {
                return {
                  ...u,
                  wilayahTugas: 'Kabupaten Klaten',
                  assignedKabupaten: ['Klaten'],
                };
              }
              return u;
            });
          }
          serverDb = parsed;
          return getServerDbRowCount(parsed) > 0;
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
  const cleanDesa = params.isCleared
    ? params.desaList || []
    : enrichDesaFromRecords(params.desaList || [], params.records || []);
  const cleanWilayah = params.isCleared
    ? params.wilayahList || []
    : enrichWilayahFromDatasets(
        params.wilayahList || [],
        params.records || [],
        cleanDesa,
        params.kartuTaniRecords || [],
        params.ipubersRecords || []
      );

  const petani = packPetaniCompact(params.records || []);
  const desa = packDesaCompact(cleanDesa);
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

/**
 * Converts any parsed database JSON (either Compact v4 or unpacked FullBackupPayload)
 * into the authoritative ServerSingleDbState, persists to disk, and broadcasts to SSE clients.
 */
function adoptRawJsonIntoServerDb(parsed: any, deviceId = 'gdrive_sync'): ServerSingleDbState {
  if (!parsed || typeof parsed !== 'object') {
    return serverDb;
  }

  let petani: CompactTablePayload;
  let desa: CompactTablePayload;
  let kartuTani: CompactTablePayload;
  let ipubers: CompactTablePayload;
  let unpackedPetaniForEnrich: PetaniRecord[] = [];
  let unpackedDesaForEnrich: RegisteredDesa[] = [];

  if (parsed.v === 4 && parsed.petani?.v === 3) {
    petani = parsed.petani;
    kartuTani = parsed.kartuTani?.v === 3 ? parsed.kartuTani : { v: 3, dict: [], rows: [] };
    ipubers = parsed.ipubers?.v === 3 ? parsed.ipubers : { v: 3, dict: [], rows: [] };
    if (parsed.desa?.v === 3 && parsed.desa.rows?.length > 0) {
      desa = parsed.desa;
    } else {
      unpackedPetaniForEnrich = unpackPetaniCompact(petani);
      unpackedDesaForEnrich = enrichDesaFromRecords([], unpackedPetaniForEnrich);
      desa = packDesaCompact(unpackedDesaForEnrich);
    }
  } else {
    const rawRecords: PetaniRecord[] = Array.isArray(parsed.records)
      ? parsed.records
      : Array.isArray(parsed)
      ? parsed
      : [];
    const rawDesa: RegisteredDesa[] = Array.isArray(parsed.desaList)
      ? parsed.desaList
      : Array.isArray(parsed.registeredDesa)
      ? parsed.registeredDesa
      : [];
    const rawKt: TransaksiKartuTani[] = Array.isArray(parsed.kartuTaniRecords)
      ? parsed.kartuTaniRecords
      : [];
    const rawIp: TransaksiIpubers[] = Array.isArray(parsed.ipubersRecords)
      ? parsed.ipubersRecords
      : [];

    unpackedPetaniForEnrich = rawRecords;
    unpackedDesaForEnrich = enrichDesaFromRecords(rawDesa, rawRecords);

    petani = packPetaniCompact(rawRecords);
    desa = packDesaCompact(unpackedDesaForEnrich);
    kartuTani = packKartuTaniCompact(rawKt);
    ipubers = packIpubersCompact(rawIp);
  }

  const delUsers: string[] = Array.isArray(parsed.deletedUsernames) ? parsed.deletedUsernames : [];
  const rawUsers: UserAccount[] = (
    Array.isArray(parsed.usersList)
      ? parsed.usersList
      : Array.isArray(parsed.users)
      ? parsed.users
      : []
  ).map((u: UserAccount) => {
    if (u && u.username?.trim().toLowerCase() === 'verifikator_klt') {
      return {
        ...u,
        wilayahTugas: 'Kabupaten Klaten',
        assignedKabupaten: ['Klaten'],
      };
    }
    return u;
  });
  const usersList = deduplicateUsers([
    ...rawUsers,
    ...(serverDb?.usersList || []),
    ...DEFAULT_USERS,
  ]).filter((u) => !delUsers.includes(u.username.trim().toLowerCase()));

  const rawWilayah: RegisteredWilayah[] = Array.isArray(parsed.wilayahList)
    ? parsed.wilayahList
    : Array.isArray(parsed.registeredWilayah)
    ? parsed.registeredWilayah
    : [];

  const wilayahList =
    rawWilayah.length > 0
      ? enrichWilayahFromDatasets(rawWilayah, unpackedPetaniForEnrich, unpackedDesaForEnrich)
      : enrichWilayahFromDatasets(
          serverDb?.wilayahList || [],
          unpackedPetaniForEnrich.length > 0 ? unpackedPetaniForEnrich : unpackPetaniCompact(petani),
          unpackedDesaForEnrich
        );

  const isCleared = Boolean(parsed.isCleared) && petani.rows.length === 0 && kartuTani.rows.length === 0 && ipubers.rows.length === 0;

  const dbChecksum = computeUnifiedDbChecksum({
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
    deviceId,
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
  return serverDb;
}

const GDRIVE_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36';

/**
 * Scans a public Google Drive folder (using embeddedfolderview + folder HTML) for JSON files.
 */
async function scanGoogleDriveFolderFiles(
  folderId = DEFAULT_GDRIVE_FOLDER_ID
): Promise<Array<{ id: string; name: string }>> {
  const files: Array<{ id: string; name: string }> = [];
  const seenIds = new Set<string>();

  // 1. Primary: Google Drive embeddedfolderview#list (clean, fast HTML structure)
  try {
    const embedUrl = `https://drive.google.com/embeddedfolderview?id=${encodeURIComponent(folderId)}#list`;
    const resp = await fetch(embedUrl, {
      headers: { 'User-Agent': GDRIVE_USER_AGENT },
    });
    if (resp.ok) {
      const html = await resp.text();
      const entryRegex =
        /id="entry-([a-zA-Z0-9_-]{20,})"[\s\S]*?class="flip-entry-title">([^<]+)<\/div>/gi;
      for (const match of html.matchAll(entryRegex)) {
        const id = match[1].trim();
        const name = match[2].trim();
        if (id && name && !seenIds.has(id)) {
          seenIds.add(id);
          files.push({ id, name });
        }
      }
    }
  } catch {}

  // 2. Fallback: standard folder view HTML
  if (files.length === 0) {
    try {
      const folderUrl = `https://drive.google.com/drive/folders/${encodeURIComponent(folderId)}`;
      const driveResp = await fetch(folderUrl, {
        headers: { 'User-Agent': GDRIVE_USER_AGENT },
      });
      if (driveResp.ok) {
        const html = await driveResp.text();
        const patterns = [
          /\["([a-zA-Z0-9_-]{25,})",\["(si_pupuk_db(?:\.json)?|[^"]+\.json)"/gi,
          /"([a-zA-Z0-9_-]{28,35})",\[?"(si_pupuk_db(?:\.json)?|[^"]*?\.json)"/gi,
          /["']([a-zA-Z0-9_-]{28,35})["'][^"']{1,120}["'](si_pupuk_db(?:\.json)?|[^"']+\.json)["']/gi,
        ];
        for (const p of patterns) {
          for (const m of html.matchAll(p)) {
            const id = m[1];
            const name = m[2];
            if (id && name && !seenIds.has(id)) {
              seenIds.add(id);
              files.push({ id, name });
            }
          }
        }
      }
    } catch {}
  }

  files.sort((a, b) => {
    const aMain = a.name.toLowerCase().startsWith('si_pupuk_db') ? 0 : 1;
    const bMain = b.name.toLowerCase().startsWith('si_pupuk_db') ? 0 : 1;
    return aMain - bMain;
  });

  if (files.length > 0) {
    lastExternalDriveFileId = files[0].id;
  } else if (!lastExternalDriveFileId) {
    lastExternalDriveFileId = '1KID7n3LlfuewI6ztDfAn02RZulH-3Og-';
  }

  return files;
}

/**
 * Downloads a JSON file from Google Drive by fileId, automatically resolving
 * Google Drive's large-file (>100MB) "Virus scan warning" confirmation form (uuid & confirm=t).
 */
async function downloadGoogleDriveFileJson(fileId: string): Promise<any | null> {
  const cleanId = (fileId || '').trim();
  if (!cleanId) return null;

  try {
    // Step 1: Request initial download URL
    const initialUrl = `https://drive.google.com/uc?export=download&id=${encodeURIComponent(cleanId)}`;
    const r1 = await fetch(initialUrl, {
      headers: {
        'User-Agent': GDRIVE_USER_AGENT,
        Accept: 'application/json,text/html,*/*',
      },
    });

    const setCookie = r1.headers.get('set-cookie') || '';

    if (r1.ok) {
      const text1 = await r1.text();
      const trimmed1 = text1.trim();
      if (trimmed1.startsWith('{') || trimmed1.startsWith('[')) {
        return JSON.parse(trimmed1);
      }

      // Check for Google Drive large-file Virus Scan Warning HTML form
      const uuidMatch = text1.match(/name="uuid"\s+value="([^"]+)"/i);
      const confirmMatch = text1.match(/name="confirm"\s+value="([^"]+)"/i);
      const actionMatch = text1.match(/action="(https:\/\/drive\.usercontent\.google\.com\/download[^"]*)"/i);

      if (uuidMatch?.[1] || confirmMatch?.[1] || actionMatch?.[1]) {
        const baseAction = actionMatch?.[1] || 'https://drive.usercontent.google.com/download';
        const confirmVal = confirmMatch?.[1] || 't';
        const uuidVal = uuidMatch?.[1] || '';
        const largeFileUrl = `${baseAction}?id=${encodeURIComponent(cleanId)}&export=download&confirm=${encodeURIComponent(confirmVal)}${
          uuidVal ? `&uuid=${encodeURIComponent(uuidVal)}` : ''
        }`;

        const r2 = await fetch(largeFileUrl, {
          headers: {
            'User-Agent': GDRIVE_USER_AGENT,
            Accept: 'application/json,text/plain,*/*',
            ...(setCookie ? { Cookie: setCookie } : {}),
          },
        });
        if (r2.ok) {
          const text2 = await r2.text();
          const trimmed2 = text2.trim();
          if (trimmed2.startsWith('{') || trimmed2.startsWith('[')) {
            return JSON.parse(trimmed2);
          }
        }
      }
    }

    // Step 2: Fallback direct usercontent download
    const fallbackUrl = `https://drive.usercontent.google.com/download?id=${encodeURIComponent(cleanId)}&export=download&confirm=t`;
    const r3 = await fetch(fallbackUrl, {
      headers: {
        'User-Agent': GDRIVE_USER_AGENT,
        Accept: 'application/json,text/plain,*/*',
        ...(setCookie ? { Cookie: setCookie } : {}),
      },
    });
    if (r3.ok) {
      const text3 = await r3.text();
      const trimmed3 = text3.trim();
      if (trimmed3.startsWith('{') || trimmed3.startsWith('[')) {
        return JSON.parse(trimmed3);
      }
    }
  } catch (err) {
    console.warn('Google Drive download warning:', err);
  }

  return null;
}

let hydrationInFlight: Promise<boolean> | null = null;

/**
 * Ensures `serverDb` is hydrated from the designated Google Drive folder if currently empty
 * or if a specific external Google Drive fileId is requested.
 */
async function ensureServerDbHydratedFromGoogleDrive(forceExternalFileId?: string): Promise<boolean> {
  const isSpecificExternal =
    forceExternalFileId &&
    forceExternalFileId !== 'server_single_db_snapshot' &&
    forceExternalFileId !== 'server_si_pupuk_db' &&
    forceExternalFileId !== 'cloud_hub_si_pupuk_db' &&
    forceExternalFileId !== 'server_hub' &&
    forceExternalFileId !== 'cloud_hub';

  if (!isSpecificExternal && getServerDbRowCount(serverDb) > 0) {
    return true;
  }

  if (hydrationInFlight) {
    return hydrationInFlight;
  }

  hydrationInFlight = (async () => {
    try {
      let targetFileId = isSpecificExternal ? forceExternalFileId! : '';
      if (!targetFileId) {
        const discovered = await scanGoogleDriveFolderFiles(DEFAULT_GDRIVE_FOLDER_ID);
        if (discovered.length > 0) {
          targetFileId = discovered[0].id;
        } else {
          targetFileId = lastExternalDriveFileId;
        }
      }

      if (!targetFileId) return getServerDbRowCount(serverDb) > 0;

      console.log(`[GoogleDriveHub] Downloading master database (${targetFileId}) from Google Drive...`);
      const parsed = await downloadGoogleDriveFileJson(targetFileId);
      if (parsed) {
        adoptRawJsonIntoServerDb(parsed, `gdrive_${targetFileId}`);
        console.log(
          `[GoogleDriveHub] Hydrated Single Database from Google Drive: ${
            serverDb.petani?.rows?.length || 0
          } Petani, ${serverDb.kartuTani?.rows?.length || 0} Kartu Tani, ${
            serverDb.ipubers?.rows?.length || 0
          } i-Pubers, ${serverDb.wilayahList?.length || 0} Wilayah, ${
            serverDb.desa?.rows?.length || 0
          } Desa`
        );
        return getServerDbRowCount(serverDb) > 0;
      }
      return getServerDbRowCount(serverDb) > 0;
    } catch (err) {
      console.warn('[GoogleDriveHub] Hydration failed:', err);
      return getServerDbRowCount(serverDb) > 0;
    } finally {
      hydrationInFlight = null;
    }
  })();

  return hydrationInFlight;
}

/**
 * Optional server-side upload/patch to Google Drive API if a real OAuth token is provided.
 */
async function mirrorStateToGoogleDriveApi(
  state: ServerSingleDbState,
  accessToken?: string,
  folderId = DEFAULT_GDRIVE_FOLDER_ID,
  fileName = 'si_pupuk_db.json'
): Promise<{ id: string; name: string; webViewLink?: string } | null> {
  if (
    !accessToken ||
    accessToken.startsWith('gdrive_bridge_') ||
    accessToken.startsWith('direct_session_')
  ) {
    return null;
  }

  try {
    const query = `'${folderId}' in parents and trashed = false and (name = 'si_pupuk_db.json' or name = 'si_pupuk_db' or name = '${fileName}')`;
    const searchUrl = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
      query
    )}&fields=files(id,name)&pageSize=10&orderBy=modifiedTime desc`;
    const sResp = await fetch(searchUrl, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    let existingId = '';
    if (sResp.ok) {
      const sData = await sResp.json();
      if (Array.isArray(sData?.files) && sData.files.length > 0) {
        existingId = sData.files[0].id;
      }
    }

    const serialized = JSON.stringify(state);
    const initUrl = existingId
      ? `https://www.googleapis.com/upload/drive/v3/files/${existingId}?uploadType=resumable`
      : `https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable`;
    const initMethod = existingId ? 'PATCH' : 'POST';
    const metadata = existingId
      ? { name: fileName, mimeType: 'application/json' }
      : { name: fileName, parents: [folderId], mimeType: 'application/json' };

    const initResp = await fetch(initUrl, {
      method: initMethod,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': 'application/json',
        'X-Upload-Content-Length': String(Buffer.byteLength(serialized, 'utf-8')),
      },
      body: JSON.stringify(metadata),
    });

    const uploadLocation = initResp.headers.get('location');
    if (initResp.ok && uploadLocation) {
      const putResp = await fetch(uploadLocation, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: serialized,
      });
      if (putResp.ok) {
        const uploaded = await putResp.json();
        return {
          id: uploaded.id || existingId,
          name: uploaded.name || fileName,
        };
      }
    }
  } catch (err) {
    console.warn('Server mirror to Google Drive API warning:', err);
  }
  return null;
}

async function startServer() {
  const loadedFromDisk = loadServerDbFromDisk();
  if (!loadedFromDisk || getServerDbRowCount(serverDb) === 0) {
    // Automatically hydrate from the designated Google Drive folder on server start
    ensureServerDbHydratedFromGoogleDrive().catch(() => {});
  }

  const app = express();
  const PORT = 3000;

  // High-capacity JSON body parser for massive Single Database snapshots (up to 1GB / 1024MB)
  app.use(express.json({ limit: '1024mb' }));
  app.use(express.urlencoded({ limit: '1024mb', extended: true }));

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
  app.get('/api/single-db', async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (getServerDbRowCount(serverDb) === 0 && !serverDb.isCleared) {
      await ensureServerDbHydratedFromGoogleDrive().catch(() => {});
    }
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
      const incomingRows =
        (petani?.rows?.length || 0) +
        (desa?.rows?.length || 0) +
        (kartuTani?.rows?.length || 0) +
        (ipubers?.rows?.length || 0);

      // Guard against an uninitialized empty client accidentally wiping out a populated server database
      if (
        incomingRows === 0 &&
        getServerDbRowCount(serverDb) > 0 &&
        !body.explicitClear
      ) {
        // Only merge any new users if present, preserving all existing dataset tables
        if (usersList.length > serverDb.usersList.length) {
          serverDb = {
            ...serverDb,
            usersList,
            deletedUsernames: delUsers,
          };
          saveServerDbToDisk(serverDb);
        }
        return res.json({
          ok: true,
          dbChecksum: serverDb.dbChecksum,
          updatedAt: serverDb.updatedAt,
          serverDb,
        });
      }

      if (desa.rows.length === 0 && petani.rows.length > 0) {
        const unpackedRecords = unpackPetaniCompact(petani);
        desa = packDesaCompact(enrichDesaFromRecords([], unpackedRecords));
      }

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

  // 5b. Direct Google Drive Push Endpoint (Super Admin Direct Push without Obstacles)
  app.post(['/api/gdrive/push', '/api/gdrive-proxy/push'], async (req, res) => {
    try {
      const body = req.body || {};
      const fileName = String(body.fileName || 'si_pupuk_db.json').trim() || 'si_pupuk_db.json';
      const folderId = String(body.folderId || DEFAULT_GDRIVE_FOLDER_ID).trim() || DEFAULT_GDRIVE_FOLDER_ID;
      const accessToken =
        String(body.accessToken || req.headers.authorization?.replace(/^Bearer\s+/i, '') || '').trim();

      const snapshotInput = body.snapshot || body;
      const hasIncomingData =
        snapshotInput &&
        ((snapshotInput.v === 4 && snapshotInput.petani) ||
          Array.isArray(snapshotInput.records) ||
          Array.isArray(snapshotInput.wilayahList));

      if (hasIncomingData) {
        adoptRawJsonIntoServerDb(snapshotInput, `super_admin_push_${Date.now()}`);
      } else {
        saveServerDbToDisk(serverDb);
        broadcastDbChange();
      }

      // Also attempt to mirror directly to Google Drive API if a real OAuth token was supplied
      const mirrored = await mirrorStateToGoogleDriveApi(serverDb, accessToken, folderId, fileName);

      return res.json({
        ok: true,
        file: {
          id: mirrored?.id || lastExternalDriveFileId || 'server_single_db_snapshot',
          name: fileName,
          mimeType: 'application/json',
          modifiedTime: new Date(serverDb.updatedAt || Date.now()).toISOString(),
          webViewLink: `https://drive.google.com/drive/folders/${folderId}?usp=sharing`,
        },
        dbChecksum: serverDb.dbChecksum,
        updatedAt: serverDb.updatedAt,
        counts: {
          petani: serverDb.petani?.rows?.length || 0,
          desa: serverDb.desa?.rows?.length || 0,
          kt: serverDb.kartuTani?.rows?.length || 0,
          ip: serverDb.ipubers?.rows?.length || 0,
          wilayah: serverDb.wilayahList?.length || 0,
          users: serverDb.usersList?.length || 0,
        },
      });
    } catch (err: any) {
      return res.status(500).json({
        error: err?.message || 'Gagal melakukan Push database ke Google Drive.',
      });
    }
  });

  // 5c. Direct Google Drive Pull Endpoint (Any username can pull the database uploaded/pushed to Google Drive)
  app.get(['/api/gdrive/pull', '/api/gdrive-proxy/pull'], async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const rawFileId = String(req.query.fileId || '').trim();
      const forceExternal = req.query.forceExternal === '1';

      if (getServerDbRowCount(serverDb) === 0 || forceExternal) {
        await ensureServerDbHydratedFromGoogleDrive(rawFileId || undefined);
      }

      if (getServerDbRowCount(serverDb) > 0 || serverDb.wilayahList?.length > 0) {
        return res.json({
          ok: true,
          fileId: lastExternalDriveFileId || 'server_single_db_snapshot',
          fileName: 'si_pupuk_db.json',
          data: serverDb,
        });
      }

      return res.status(404).json({
        ok: false,
        error: 'Database belum ditemukan di Google Drive.',
      });
    } catch (err: any) {
      return res.status(500).json({
        ok: false,
        error: err?.message || 'Gagal melakukan Pull database dari Google Drive.',
      });
    }
  });

  // 6. Direct Public Google Drive Download Proxy (allows any device to download public Google Drive JSON without OAuth login)
  app.get(['/api/gdrive/download', '/api/gdrive-proxy/download'], async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const rawParam = String(req.query.fileId || req.query.url || '').trim();
      if (!rawParam) {
        return res.status(400).json({ error: 'File ID atau URL Google Drive wajib disertakan.' });
      }

      if (
        rawParam === 'server_single_db_snapshot' ||
        rawParam === 'server_si_pupuk_db' ||
        rawParam === 'cloud_hub_si_pupuk_db' ||
        rawParam === 'server_hub' ||
        rawParam === 'cloud_hub'
      ) {
        if (getServerDbRowCount(serverDb) === 0) {
          await ensureServerDbHydratedFromGoogleDrive();
        }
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

      // If serverDb already has the latest data (either pushed by Super Admin or already hydrated from this fileId),
      // serve the pre-packed Compact v4 serverDb immediately in <200ms!
      if (
        getServerDbRowCount(serverDb) > 0 &&
        req.query.forceExternal !== '1' &&
        (serverDb.deviceId.startsWith('super_admin_push') ||
          serverDb.deviceId.includes(fileId) ||
          fileId === lastExternalDriveFileId)
      ) {
        return res.json({
          ok: true,
          fileId,
          data: serverDb,
        });
      }

      // Otherwise download from Google Drive (including large-file virus-scan warning uuid resolution) and pack into serverDb
      const hydrated = await ensureServerDbHydratedFromGoogleDrive(fileId);
      if (hydrated && getServerDbRowCount(serverDb) > 0) {
        return res.json({
          ok: true,
          fileId,
          data: serverDb,
        });
      }

      // Fallback: If public download failed but server has data, return it
      if (serverDb && getServerDbRowCount(serverDb) > 0) {
        return res.json({
          ok: true,
          fileId: 'server_hub_fallback',
          data: serverDb,
        });
      }

      return res.status(404).json({
        error:
          'Gagal mengunduh berkas dari Google Drive. Pastikan berkas diatur ke "Siapa saja yang memiliki link (Anyone with the link)".',
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Gagal memproses pengunduhan Google Drive.' });
    }
  });

  // 7. Public Google Drive Folder File Scanner (discovers JSON files inside a public shared folder without login)
  app.get(['/api/gdrive/public-folder-files', '/api/gdrive-proxy/scan-folder'], async (req, res) => {
    try {
      const rawFolder = String(
        req.query.folderId || req.query.url || DEFAULT_GDRIVE_FOLDER_ID
      ).trim();
      let folderId = rawFolder;
      const folderMatch =
        rawFolder.match(/folders\/([a-zA-Z0-9_-]+)/) ||
        rawFolder.match(/[?&]id=([a-zA-Z0-9_-]+)/);
      if (folderMatch && folderMatch[1]) {
        folderId = folderMatch[1];
      }

      const files = await scanGoogleDriveFolderFiles(folderId);

      // If no external files were discovered or serverDb has pushed data, ensure si_pupuk_db.json is listed
      if (files.length === 0 && getServerDbRowCount(serverDb) > 0) {
        files.push({
          id: 'server_single_db_snapshot',
          name: 'si_pupuk_db.json',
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
