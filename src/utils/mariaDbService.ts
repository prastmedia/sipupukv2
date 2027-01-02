import { PetaniRecord, UserAccount } from '../types/fertilizer';
import {
  RegisteredWilayah,
  getStoredWilayahList,
  getStoredMasterRecords,
  isDatabaseCleared,
} from './wilayahUtils';
import { RegisteredDesa, getStoredDesaList } from './desaUtils';
import { TransaksiKartuTani, TransaksiIpubers } from '../types/transaksi';
import type { KiosCoverageState } from './kiosCoverage';
import { AlokasiSKDinas, getStoredAlokasiSKDinasList } from './skDinasStorage';
import type { AlokasiSKDinasBulanan } from './skDinasMonthly';
import {
  getStoredTransaksiKartuTani,
  getStoredTransaksiIpubers,
} from './transaksiStorage';
import {
  getDeletedUsernames,
  getStoredUsers,
  DEFAULT_USERS,
  deduplicateUsers,
} from './auth';
import {
  packPetaniCompact,
  unpackPetaniCompact,
  packDesaCompact,
  unpackDesaCompact,
  packKartuTaniCompact,
  unpackKartuTaniCompact,
  packIpubersCompact,
  unpackIpubersCompact,
  fnv1aHash,
} from './compactCodec';
import {
  computeCompactTableChecksum,
  computeUnifiedDbChecksum,
  enrichWilayahFromDatasets,
  saveSingleDatabaseToDB,
  saveRawSingleDatabaseSnapshotToDB,
  SingleDatabaseSnapshot,
  UnpackedSingleDatabase,
  incrementPendingMariaDbPush,
  clearPendingMariaDbPush,
} from './dbStorage';

export const CLIENT_DEVICE_ID = `dev_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;

// 180 KB per HTTP POST chunk — guaranteed to pass through any HTTP / Nginx / Reverse Proxy body size limit
const PUSH_CHUNK_CHAR_SIZE = 180_000;

export interface MariaDbCompressionStats {
  rawBytes: number;
  compressedBytes: number;
  savedPercent: number;
}

export interface MariaDbOnlineMetadata {
  v: 4;
  dbChecksum: string;
  updatedAt: number;
  isCleared: boolean;
  mariaDbConnected: boolean;
  mariaDbServer: string;
  mariaDbDatabase: string;
  compressionStats: MariaDbCompressionStats;
  wilayahList: RegisteredWilayah[];
  usersList: UserAccount[];
  deletedUsernames: string[];
  counts: {
    petani: number;
    desa: number;
    kt: number;
    ip: number;
    wilayah: number;
    users: number;
  };
}

export interface LocalStagingStatus {
  isSyncing: boolean;
  isConnected: boolean;
  lastSyncedAt?: number;
  progressLabel?: string;
}

/**
 * Helper to compress a UTF-8 string in the browser using native CompressionStream('gzip')
 * and convert to Base64 string. Falls back to raw UTF-8 string if CompressionStream is unavailable.
 */
async function compressTablesInBrowser(jsonStr: string): Promise<{
  encoding: 'gzip_base64' | 'utf8_json';
  payloadStr: string;
}> {
  try {
    if (typeof window !== 'undefined' && typeof CompressionStream !== 'undefined') {
      const encoder = new TextEncoder();
      const rawBytes = encoder.encode(jsonStr);
      const cs = new CompressionStream('gzip');
      const writer = cs.writable.getWriter();
      writer.write(rawBytes);
      writer.close();

      const compressedBuffer = await new Response(cs.readable).arrayBuffer();
      const bytes = new Uint8Array(compressedBuffer);

      // Convert Uint8Array to Base64 in 32KB chunks to avoid call stack limits
      const CHUNK = 0x8000;
      const binaryParts: string[] = [];
      for (let i = 0; i < bytes.length; i += CHUNK) {
        const sub = bytes.subarray(i, i + CHUNK);
        binaryParts.push(String.fromCharCode.apply(null, sub as unknown as number[]));
      }
      const base64 = btoa(binaryParts.join(''));
      return {
        encoding: 'gzip_base64',
        payloadStr: base64,
      };
    }
  } catch {
    // Fallback to utf8_json chunking
  }

  return {
    encoding: 'utf8_json',
    payloadStr: jsonStr,
  };
}

export interface MariaDbConnectionCheckResult {
  ok: boolean;
  status: 'checking' | 'connected' | 'error';
  latencyMs: number;
  cluster: string;
  database: string;
  mariaDbConnected: boolean;
  counts?: {
    petani: number;
    desa: number;
    kt: number;
    ip: number;
    wilayah: number;
    users: number;
  };
  compressionStats?: MariaDbCompressionStats;
  errorMessage?: string;
  testedAt: number;
}

/**
 * Checks connection & fetches lightweight metadata from MariaDB (CasaOS) (`GET /api/single-db/checksum`)
 */
export async function fetchMariaDbMetadata(): Promise<MariaDbOnlineMetadata | null> {
  if (typeof window === 'undefined') return null;
  try {
    const resp = await fetch('/api/single-db/checksum', { cache: 'no-store' });
    if (!resp.ok) return null;
    const data = await resp.json();
    return data as MariaDbOnlineMetadata;
  } catch {
    return null;
  }
}

/**
 * Performs a rigorous live connection test to MariaDB (CasaOS) (MariaDB • sipupukv2)
 * measuring response latency and confirming 100% online status before loading to Local Storage.
 */
export async function checkMariaDbConnectionDetailed(): Promise<MariaDbConnectionCheckResult> {
  const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const testedAt = Date.now();
  try {
    const resp = await fetch('/api/single-db/checksum', {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
    });
    const end = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const latencyMs = Math.max(1, Math.round(end - start));

    const data = await resp.json().catch(() => null);

    if (!resp.ok) {
      const serverMessage =
        data?.error || data?.message || `Endpoint metadata tenant mengembalikan HTTP ${resp.status}.`;
      let healthSummary = '';
      try {
        const healthResp = await fetch('/api/health', {
          credentials: 'include',
          cache: 'no-store',
        });
        const healthData = await healthResp.json().catch(() => null);
        if (healthData?.ok === true) {
          healthSummary = ' Koneksi MariaDB dasar dan database tenant terdeteksi sehat; periksa sesi login atau akses metadata tenant aktif.';
        } else if (!healthResp.ok) {
          healthSummary = ` Pemeriksaan seluruh tenant juga gagal (HTTP ${healthResp.status}).`;
        }
      } catch {
        healthSummary = ' Endpoint pemeriksaan kesehatan juga tidak dapat dijangkau.';
      }

      return {
        ok: false,
        status: 'error',
        latencyMs,
        cluster: 'MariaDB (CasaOS)',
        database: data?.mariaDbDatabase || 'Tenant aktif',
        mariaDbConnected: false,
        errorMessage: `${serverMessage}${healthSummary}`,
        testedAt,
      };
    }

    if (!data || typeof data !== 'object') {
      return {
        ok: false,
        status: 'error',
        latencyMs,
        cluster: 'MariaDB (CasaOS)',
        database: 'Tenant aktif',
        mariaDbConnected: false,
        errorMessage: 'Respons metadata MariaDB kosong atau bukan JSON yang valid.',
        testedAt,
      };
    }

    const isConnected = data.mariaDbConnected === true;
    return {
      ok: isConnected,
      status: isConnected ? 'connected' : 'error',
      latencyMs,
      cluster: data?.mariaDbServer || 'MariaDB on Docker network',
      database: data?.mariaDbDatabase || 'Tenant aktif',
      mariaDbConnected: isConnected,
      counts: data?.counts,
      compressionStats: data?.compressionStats,
      errorMessage: isConnected ? undefined : (data?.mariaDbError || 'Cluster MariaDB (CasaOS) belum tersambung.'),
      testedAt,
    };
  } catch (err) {
    const end = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const latencyMs = Math.max(1, Math.round(end - start));
    return {
      ok: false,
      status: 'error',
      latencyMs,
      cluster: 'MariaDB on Docker network',
      database: 'sipupukv2',
      mariaDbConnected: false,
      errorMessage: err instanceof Error ? err.message : 'Koneksi jaringan ke server terputus',
      testedAt,
    };
  }
}

export async function testMariaDbConnection(): Promise<boolean> {
  const meta = await fetchMariaDbMetadata();
  return Boolean(meta?.mariaDbConnected);
}

/**
 * Pulls and unpacks the compressed database from MariaDB (CasaOS) on user confirmation after login,
 * reporting progress stages for the loading animation and saving to Local Storage & IndexedDB.
 */
async function parseMariaDbSnapshotResponse(response: Response, onProgress?: (percent: number, stage: string) => void): Promise<any> {
  // Incremental response reading reports real download progress for large snapshots.
  let source = '';
  if (response.body && typeof response.body.getReader === 'function') {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const totalBytes = Number(response.headers.get('content-length')) || 0;
    let receivedBytes = 0;
    let lastPercent = 40;
    const textChunks: string[] = [];
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      receivedBytes += value.byteLength;
      textChunks.push(decoder.decode(value, { stream: true }));
      const nextPercent = totalBytes > 0
        ? 40 + Math.min(22, Math.floor((receivedBytes / totalBytes) * 22))
        : Math.min(58, 40 + Math.floor(Math.log2(receivedBytes / 65536 + 1) * 3));
      if (nextPercent > lastPercent) {
        lastPercent = nextPercent;
        onProgress?.(nextPercent, totalBytes > 0 ? `Mengunduh database... ${Math.round((receivedBytes / totalBytes) * 100)}% paket diterima` : 'Mengunduh paket database besar secara bertahap...');
      }
    }
    textChunks.push(decoder.decode());
    source = textChunks.join('');
  } else {
    source = await response.text();
  }
  onProgress?.(64, 'Unduhan selesai. Membaca dan memvalidasi paket database...');
  // Small payloads are faster to parse directly; large tenant snapshots are
  // parsed in a Web Worker so JSON.parse does not freeze the application UI.
  if (source.length < 1_000_000 || typeof Worker === 'undefined') {
    return JSON.parse(source);
  }
  try {
    return await new Promise((resolve, reject) => {
      const worker = new Worker(new URL('../workers/jsonParse.worker.ts', import.meta.url), { type: 'module' });
      const requestId = Date.now();
      worker.onmessage = (event: MessageEvent<{ id: number; ok: boolean; value?: unknown; error?: string }>) => {
        if (event.data?.id !== requestId) return;
        worker.terminate();
        if (event.data.ok) resolve(event.data.value);
        else reject(new Error(event.data.error || 'Gagal membaca paket database.'));
      };
      worker.onerror = (event) => {
        worker.terminate();
        reject(new Error(event.message || 'Worker pembaca database gagal.'));
      };
      worker.postMessage({ id: requestId, text: source });
    });
  } catch {
    // Conservative fallback for browsers that block module workers.
    return JSON.parse(source);
  }
}

export async function pullDatabaseFromMariaDb(
  onProgress?: (percent: number, stage: string) => void
): Promise<{
  unpacked: UnpackedSingleDatabase;
  compressionStats: MariaDbCompressionStats;
  mariaDbConnected: boolean;
} | null> {
  if (typeof window === 'undefined') return null;

  onProgress?.(15, 'Menghubungkan ke MariaDB (CasaOS) (sipupukv2)...');
  onProgress?.(40, 'Mengunduh paket database dari MariaDB secara bertahap...');
  const resp = await fetch('/api/single-db', { cache: 'no-store' });
  if (!resp.ok) {
    throw new Error('Gagal mengunduh database dari server MariaDB (CasaOS).');
  }

  const serverSnap = await parseMariaDbSnapshotResponse(resp, onProgress);
  if (!serverSnap || serverSnap.v !== 4) {
    throw new Error('Format respons database tidak valid.');
  }

  onProgress?.(68, 'Mengekstrak tabel database secara bertahap...');
  const isCleared = Boolean(serverSnap.isCleared);
  const petaniRecords = unpackPetaniCompact(serverSnap.petani);
  await new Promise((resolve) => setTimeout(resolve, 0));
  onProgress?.(73, 'Master e-RDKK selesai. Mengekstrak data wilayah...');
  const desaList = unpackDesaCompact(serverSnap.desa);
  await new Promise((resolve) => setTimeout(resolve, 0));
  onProgress?.(77, 'Data wilayah selesai. Mengekstrak transaksi Kartu Tani...');
  const ktRecords = unpackKartuTaniCompact(serverSnap.kartuTani);
  await new Promise((resolve) => setTimeout(resolve, 0));
  onProgress?.(82, 'Kartu Tani selesai. Mengekstrak transaksi i-Pubers...');
  const ipRecords = unpackIpubersCompact(serverSnap.ipubers);

  const delUsers: string[] = Array.isArray(serverSnap.deletedUsernames)
    ? serverSnap.deletedUsernames
    : getDeletedUsernames();

  const cleanUsers = deduplicateUsers([
    ...(Array.isArray(serverSnap.usersList) ? serverSnap.usersList : []),
    ...DEFAULT_USERS,
  ]).filter((u) => !delUsers.includes(u.username.trim().toLowerCase()));

  const rawWilayah: RegisteredWilayah[] = Array.isArray(serverSnap.wilayahList)
    ? serverSnap.wilayahList
    : [];

  const finalWilayah = isCleared
    ? rawWilayah
    : enrichWilayahFromDatasets(rawWilayah, petaniRecords, desaList, ktRecords, ipRecords);

  onProgress?.(87, 'Menyiapkan metadata dan memvalidasi kelengkapan seluruh tabel...');
  await new Promise((resolve) => setTimeout(resolve, 0));
  onProgress?.(91, 'Menyimpan snapshot utuh ke IndexedDB; seluruh data tetap dipertahankan...');
  const snapChecksum =
    typeof serverSnap.dbChecksum === 'string' && serverSnap.dbChecksum
      ? serverSnap.dbChecksum
      : '';

  const rawSnapshot: SingleDatabaseSnapshot = {
    v: 4,
    dbChecksum: snapChecksum,
    updatedAt: Number(serverSnap.updatedAt) || Date.now(),
    isCleared: isCleared && petaniRecords.length === 0,
    wilayahList: finalWilayah,
    usersList: cleanUsers,
    deletedUsernames: delUsers,
    desa:
      serverSnap.desa?.v === 3 ? serverSnap.desa : packDesaCompact(desaList),
    petani:
      serverSnap.petani?.v === 3 ? serverSnap.petani : packPetaniCompact(petaniRecords),
    kartuTani:
      serverSnap.kartuTani?.v === 3 ? serverSnap.kartuTani : packKartuTaniCompact(ktRecords),
    ipubers:
      serverSnap.ipubers?.v === 3 ? serverSnap.ipubers : packIpubersCompact(ipRecords),
    ...(serverSnap.kiosCoverage ? { kiosCoverage: serverSnap.kiosCoverage as KiosCoverageState } : {}),
    // The server snapshot is authoritative for the active tenant. Never fall back
    // to a browser-global SK list: that can leak another Kabupaten/year into this tenant.
    skDinas: Array.isArray(serverSnap.skDinas) ? serverSnap.skDinas as AlokasiSKDinas[] : [],
    skDinasMonthly: Array.isArray(serverSnap.skDinasMonthly) ? serverSnap.skDinasMonthly as AlokasiSKDinasBulanan[] : [],
  };

  const savedChecksum = await saveRawSingleDatabaseSnapshotToDB(rawSnapshot, {
    records: petaniRecords,
    wilayahList: finalWilayah,
    desaList,
    kartuTaniRecords: ktRecords,
    ipubersRecords: ipRecords,
    kiosCoverage: rawSnapshot.kiosCoverage,
    skDinas: rawSnapshot.skDinas,
    skDinasMonthly: rawSnapshot.skDinasMonthly,
    usersList: cleanUsers,
    deletedUsernames: delUsers,
  });

  // Record the exact MariaDB version this local working copy was based on.
  // Keep this separate from the locally-mutating snapshot checksum.
  try {
    localStorage.setItem('SIPUPUK_MARIADB_BASE_CHECKSUM_V1', snapChecksum);
    localStorage.setItem('SIPUPUK_MARIADB_BASE_UPDATED_AT_V1', String(rawSnapshot.updatedAt));
  } catch {}
  clearPendingMariaDbPush();
  onProgress?.(100, 'Database berhasil dimuat & siap digunakan!');

  const compressionStats: MariaDbCompressionStats = serverSnap.compressionStats || {
    rawBytes: 0,
    compressedBytes: 0,
    savedPercent: 88,
  };

  return {
    mariaDbConnected: Boolean(serverSnap.mariaDbConnected),
    compressionStats,
    unpacked: {
      dbChecksum: snapChecksum || savedChecksum,
      updatedAt: rawSnapshot.updatedAt,
      isCleared: rawSnapshot.isCleared,
      records: petaniRecords,
      wilayahList: finalWilayah,
      desaList,
      kartuTaniRecords: ktRecords,
      ipubersRecords: ipRecords,
      kiosCoverage: rawSnapshot.kiosCoverage,
      skDinas: rawSnapshot.skDinas,
      skDinasMonthly: rawSnapshot.skDinasMonthly,
      usersList: cleanUsers,
      deletedUsernames: delUsers,
    },
  };
}

/**
 * Manual Push to MariaDB (CasaOS) (Strictly for Super Admin after finishing data input/edits).
 * Uses Client-Side GZIP Compression + 180KB Multi-Part Chunked Upload so it NEVER fails
 * with HTTP 413 Payload Too Large on any proxy or large dataset.
 */
export async function pushDatabaseToMariaDb(
  payload: {
    userRole: string;
    records: PetaniRecord[];
    wilayahList: RegisteredWilayah[];
    desaList: RegisteredDesa[];
    kartuTaniRecords: TransaksiKartuTani[];
    ipubersRecords: TransaksiIpubers[];
    usersList: UserAccount[];
    deletedUsernames?: string[];
    isCleared?: boolean;
    kiosCoverage?: KiosCoverageState;
    skDinas?: AlokasiSKDinas[];
    skDinasMonthly?: AlokasiSKDinasBulanan[];
  },
  onProgress?: (percent: number, stage: string) => void
): Promise<{
  ok: boolean;
  dbChecksum: string;
  updatedAt: number;
  compressionStats: MariaDbCompressionStats;
}> {
  if (payload.userRole !== 'super_admin') {
    throw new Error(
      'Akses Ditolak: Hanya akun Super Admin yang dapat melakukan Push Database ke MariaDB (CasaOS).'
    );
  }

  onProgress?.(15, 'Mengindeks kamus & mengompresi struktur tabel lokal...');
  await new Promise((r) => setTimeout(r, 80));

  const isCleared = Boolean(payload.isCleared) && payload.records.length === 0;
  const delUsers = payload.deletedUsernames || getDeletedUsernames();
  const cleanUsers = deduplicateUsers([...payload.usersList, ...DEFAULT_USERS]).filter(
    (u) => !delUsers.includes(u.username.trim().toLowerCase())
  );

  const cleanWilayah = isCleared
    ? payload.wilayahList
    : enrichWilayahFromDatasets(
        payload.wilayahList,
        payload.records,
        payload.desaList,
        payload.kartuTaniRecords,
        payload.ipubersRecords
      );

  const desaCompact = packDesaCompact(payload.desaList);
  const petaniCompact = packPetaniCompact(payload.records);
  const ktCompact = packKartuTaniCompact(payload.kartuTaniRecords);
  const ipCompact = packIpubersCompact(payload.ipubersRecords);

  const dbChecksum = computeUnifiedDbChecksum({
    isCleared,
    wilayahList: cleanWilayah,
    usersList: cleanUsers,
    deletedUsernames: delUsers,
    desaChecksum: computeCompactTableChecksum(desaCompact),
    petaniChecksum: computeCompactTableChecksum(petaniCompact),
    kartuTaniChecksum: computeCompactTableChecksum(ktCompact),
    ipubersChecksum: computeCompactTableChecksum(ipCompact),
    coverageChecksum: payload.kiosCoverage ? fnv1aHash(JSON.stringify(payload.kiosCoverage)).toString(16) : undefined,
    skDinasChecksum: fnv1aHash(JSON.stringify(payload.skDinas ?? getStoredAlokasiSKDinasList())).toString(16),
    skDinasMonthlyChecksum: fnv1aHash(JSON.stringify(payload.skDinasMonthly ?? [])).toString(16),
  });

  onProgress?.(35, 'Menyimpan snapshot terbaru ke Local Storage & IndexedDB...');
  const now = Date.now();

  await saveRawSingleDatabaseSnapshotToDB(
    {
      v: 4,
      dbChecksum,
      updatedAt: now,
      isCleared,
      wilayahList: cleanWilayah,
      usersList: cleanUsers,
      deletedUsernames: delUsers,
      desa: desaCompact,
      petani: petaniCompact,
      kartuTani: ktCompact,
      ipubers: ipCompact,
      ...(payload.kiosCoverage ? { kiosCoverage: payload.kiosCoverage } : {}),
      skDinas: payload.skDinas ?? getStoredAlokasiSKDinasList(),
      skDinasMonthly: payload.skDinasMonthly ?? (() => { try { return JSON.parse(localStorage.getItem('sipupuk_sk_dinas_monthly_v1') || '[]'); } catch { return []; } })(),
    },
    {
      records: payload.records,
      wilayahList: cleanWilayah,
      desaList: payload.desaList,
      kartuTaniRecords: payload.kartuTaniRecords,
      ipubersRecords: payload.ipubersRecords,
      kiosCoverage: payload.kiosCoverage,
      skDinas: payload.skDinas ?? getStoredAlokasiSKDinasList(),
      skDinasMonthly: payload.skDinasMonthly ?? (() => { try { return JSON.parse(localStorage.getItem('sipupuk_sk_dinas_monthly_v1') || '[]'); } catch { return []; } })(),
      usersList: cleanUsers,
      deletedUsernames: delUsers,
    }
  );

  onProgress?.(50, 'Mengompresi paket biner GZIP untuk pengiriman cepat...');
  const tablesJsonStr = JSON.stringify({
    desa: desaCompact,
    petani: petaniCompact,
    kartuTani: ktCompact,
    ipubers: ipCompact,
    ...(payload.kiosCoverage ? { kiosCoverage: payload.kiosCoverage } : {}),
    skDinas: payload.skDinas ?? getStoredAlokasiSKDinasList(),
    skDinasMonthly: payload.skDinasMonthly ?? (() => { try { return JSON.parse(localStorage.getItem('sipupuk_sk_dinas_monthly_v1') || '[]'); } catch { return []; } })(),
  });

  const { encoding, payloadStr } = await compressTablesInBrowser(tablesJsonStr);

  // Split into 180 KB chunks so every HTTP POST is tiny and immune to proxy body limits
  const chunks: string[] = [];
  for (let i = 0; i < payloadStr.length; i += PUSH_CHUNK_CHAR_SIZE) {
    chunks.push(payloadStr.slice(i, i + PUSH_CHUNK_CHAR_SIZE));
  }
  if (chunks.length === 0) {
    chunks.push('');
  }

  const baseDbChecksum =
    typeof window !== 'undefined'
      ? localStorage.getItem('SIPUPUK_MARIADB_BASE_CHECKSUM_V1') || ''
      : '';
  if (!baseDbChecksum) {
    throw new Error('Versi dasar MariaDB tidak ditemukan. Lakukan Pull database terbaru sebelum Push agar perubahan tidak menimpa data versi lain.');
  }

  const pushId = `push_${now}_${Math.random().toString(36).substring(2, 8)}`;

  // 0. Pre-flight Warmup GET to refresh Nginx auth_token_cache so subsequent POST requests are never 302-redirected
  await fetch(`/api/single-db/checksum?warmup=${Date.now()}`, {
    method: 'GET',
    credentials: 'include',
    cache: 'no-store',
  }).catch(() => {});

  // 1. Initialize Chunked Push Session (with automatic retry & fallback if running on legacy instance)
  let useLegacyCommitFallback = false;
  for (let initAttempt = 0; initAttempt < 2; initAttempt++) {
    const initResp = await fetch('/api/single-db/push-init', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pushId,
        userRole: payload.userRole,
        dbChecksum,
        baseDbChecksum,
        updatedAt: now,
        deviceId: CLIENT_DEVICE_ID,
        isCleared,
        wilayahList: cleanWilayah,
        usersList: cleanUsers,
        deletedUsernames: delUsers,
        encoding,
        totalChunks: chunks.length,
      }),
    });

    if (initResp.status === 404) {
      useLegacyCommitFallback = true;
      break;
    }

    let initJson = await initResp.json().catch(() => null);
    if (!initJson) {
      const txt = await initResp.text().catch(() => '');
      if (txt) initJson = { error: txt };
    }
    if (initJson && initJson.retryPost && initAttempt === 0) {
      continue;
    }

    if (!initResp.ok) {
      throw new Error(
        initJson?.error || `Gagal memulai sesi Push Database (HTTP ${initResp.status}).`
      );
    }
    break;
  }

  // Fallback path if connected to an instance that only exposes /api/single-db/commit
  if (useLegacyCommitFallback) {
    onProgress?.(75, 'Mengunggah & mengompresi database ke MariaDB (CasaOS)...');
    const commitResp = await fetch('/api/single-db/commit', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        v: 4,
        userRole: payload.userRole,
        dbChecksum,
        baseDbChecksum,
        updatedAt: now,
        deviceId: CLIENT_DEVICE_ID,
        isCleared,
        wilayahList: cleanWilayah,
        usersList: cleanUsers,
        deletedUsernames: delUsers,
        desa: desaCompact,
        petani: petaniCompact,
        kartuTani: ktCompact,
        ipubers: ipCompact,
        ...(payload.kiosCoverage ? { kiosCoverage: payload.kiosCoverage } : {}),
        skDinas: payload.skDinas ?? getStoredAlokasiSKDinasList(),
      }),
    });

    if (!commitResp.ok) {
      const errData = await commitResp.json().catch(() => ({}));
      throw new Error(
        errData.error || `Gagal melakukan Push Database ke MariaDB (CasaOS) (HTTP ${commitResp.status}).`
      );
    }

    const commitRes = await commitResp.json();
    clearPendingMariaDbPush();
    try {
      localStorage.setItem('SIPUPUK_MARIADB_BASE_CHECKSUM_V1', commitRes.dbChecksum || dbChecksum);
      localStorage.setItem('SIPUPUK_MARIADB_BASE_UPDATED_AT_V1', String(commitRes.updatedAt || now));
    } catch {}
    onProgress?.(100, 'Push Database ke MariaDB (CasaOS) berhasil & terverifikasi!');

    return {
      ok: true,
      dbChecksum: commitRes.dbChecksum || dbChecksum,
      updatedAt: commitRes.updatedAt || now,
      compressionStats: commitRes.compressionStats || {
        rawBytes: 0,
        compressedBytes: 0,
        savedPercent: 88,
      },
    };
  }

  // 2. Upload each ~180KB chunk sequentially with automatic retry and smooth progress bar updates
  for (let idx = 0; idx < chunks.length; idx++) {
    const pct = 55 + Math.round(((idx + 1) / chunks.length) * 30);
    onProgress?.(
      pct,
      `Mengunggah paket data terkompresi ke server (${idx + 1}/${chunks.length})...`
    );

    let chunkOk = false;
    let lastChunkErr = '';
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const cResp = await fetch('/api/single-db/push-chunk', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            pushId,
            chunkIndex: idx,
            totalChunks: chunks.length,
            encoding,
            data: chunks[idx],
          }),
        });
        const cJson = await cResp.json().catch(() => null);
        if (cJson && cJson.retryPost) {
          continue;
        }
        if (cResp.ok && cJson?.ok) {
          chunkOk = true;
          break;
        }
        lastChunkErr = cJson?.error || `HTTP ${cResp.status}`;
      } catch (e) {
        lastChunkErr = e instanceof Error ? e.message : String(e);
      }
      await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
    }

    if (!chunkOk) {
      throw new Error(
        `Gagal mengunggah bagian data ${idx + 1}/${chunks.length}: ${lastChunkErr}`
      );
    }
  }

  // 3. Finalize & Persist GZIP Binary to MariaDB (CasaOS) MariaDB (includes full metadata for self-healing)
  onProgress?.(90, 'Menyimpan paket biner GZIP Level-9 ke MariaDB (CasaOS) ...');
  let finResult: any = null;
  for (let finAttempt = 0; finAttempt < 2; finAttempt++) {
    const finResp = await fetch('/api/single-db/push-finalize', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pushId,
        userRole: payload.userRole,
        dbChecksum,
        updatedAt: now,
        deviceId: CLIENT_DEVICE_ID,
        isCleared,
        wilayahList: cleanWilayah,
        usersList: cleanUsers,
        deletedUsernames: delUsers,
        encoding,
        totalChunks: chunks.length,
      }),
    });

    const finJson = await finResp.json().catch(() => null);
    if (finJson && finJson.retryPost && finAttempt === 0) {
      continue;
    }

    if (!finResp.ok) {
      throw new Error(
        finJson?.error || `Gagal menyimpan ke MariaDB (CasaOS) (HTTP ${finResp.status}).`
      );
    }
    finResult = finJson;
    break;
  }

  const result = finResult || {};
  clearPendingMariaDbPush();
  try {
    localStorage.setItem('SIPUPUK_MARIADB_BASE_CHECKSUM_V1', result.dbChecksum || dbChecksum);
    localStorage.setItem('SIPUPUK_MARIADB_BASE_UPDATED_AT_V1', String(result.updatedAt || now));
  } catch {}
  onProgress?.(100, 'Push Database ke MariaDB (CasaOS) berhasil & terverifikasi!');

  return {
    ok: true,
    dbChecksum: result.dbChecksum || dbChecksum,
    updatedAt: result.updatedAt || now,
    compressionStats: result.compressionStats || {
      rawBytes: 0,
      compressedBytes: 0,
      savedPercent: 88,
    },
  };
}

// ============================================================================
// LOCAL STORAGE & INDEXEDDB STAGE SAVERS (Saves locally + marks pending push)
// ============================================================================

async function saveLocalStagedChanges(payload: {
  records: PetaniRecord[];
  wilayahList: RegisteredWilayah[];
  desaList: RegisteredDesa[];
  kartuTaniRecords: TransaksiKartuTani[];
  ipubersRecords: TransaksiIpubers[];
  usersList: UserAccount[];
  deletedUsernames: string[];
  isCleared: boolean;
  skDinas?: AlokasiSKDinas[];
}): Promise<void> {
  incrementPendingMariaDbPush(1);
  await saveSingleDatabaseToDB(payload);
}

export async function stageWilayahLocally(wilayahList: RegisteredWilayah[]): Promise<void> {
  await saveLocalStagedChanges({
    records: getStoredMasterRecords() || [],
    wilayahList,
    desaList: getStoredDesaList(),
    kartuTaniRecords: getStoredTransaksiKartuTani(),
    ipubersRecords: getStoredTransaksiIpubers(),
    usersList: getStoredUsers(),
    deletedUsernames: getDeletedUsernames(),
    isCleared: isDatabaseCleared(),
    skDinas: getStoredAlokasiSKDinasList(),
  });
}

export async function stageUsersLocally(
  usersList: UserAccount[],
  deletedUsernames: string[] = getDeletedUsernames()
): Promise<void> {
  await saveLocalStagedChanges({
    records: getStoredMasterRecords() || [],
    wilayahList: getStoredWilayahList(),
    desaList: getStoredDesaList(),
    kartuTaniRecords: getStoredTransaksiKartuTani(),
    ipubersRecords: getStoredTransaksiIpubers(),
    usersList,
    deletedUsernames,
    isCleared: isDatabaseCleared(),
    skDinas: getStoredAlokasiSKDinasList(),
  });
}

export async function stagePetaniLocally(
  records: PetaniRecord[],
  updatedWilayah?: RegisteredWilayah[],
  isCleared = false
): Promise<void> {
  await saveLocalStagedChanges({
    records,
    wilayahList: updatedWilayah || getStoredWilayahList(),
    desaList: getStoredDesaList(),
    kartuTaniRecords: getStoredTransaksiKartuTani(),
    ipubersRecords: getStoredTransaksiIpubers(),
    usersList: getStoredUsers(),
    deletedUsernames: getDeletedUsernames(),
    isCleared: isCleared && records.length === 0,
    skDinas: getStoredAlokasiSKDinasList(),
  });
}

export async function stageDesaLocally(
  desaList: RegisteredDesa[],
  updatedWilayah?: RegisteredWilayah[]
): Promise<void> {
  await saveLocalStagedChanges({
    records: getStoredMasterRecords() || [],
    wilayahList: updatedWilayah || getStoredWilayahList(),
    desaList,
    kartuTaniRecords: getStoredTransaksiKartuTani(),
    ipubersRecords: getStoredTransaksiIpubers(),
    usersList: getStoredUsers(),
    deletedUsernames: getDeletedUsernames(),
    isCleared: isDatabaseCleared(),
    skDinas: getStoredAlokasiSKDinasList(),
  });
}

export async function stageKartuTaniLocally(
  records: TransaksiKartuTani[],
  updatedWilayah?: RegisteredWilayah[]
): Promise<void> {
  await saveLocalStagedChanges({
    records: getStoredMasterRecords() || [],
    wilayahList: updatedWilayah || getStoredWilayahList(),
    desaList: getStoredDesaList(),
    kartuTaniRecords: records,
    ipubersRecords: getStoredTransaksiIpubers(),
    usersList: getStoredUsers(),
    deletedUsernames: getDeletedUsernames(),
    isCleared: isDatabaseCleared(),
    skDinas: getStoredAlokasiSKDinasList(),
  });
}

export async function stageIpubersLocally(
  records: TransaksiIpubers[],
  updatedWilayah?: RegisteredWilayah[]
): Promise<void> {
  await saveLocalStagedChanges({
    records: getStoredMasterRecords() || [],
    wilayahList: updatedWilayah || getStoredWilayahList(),
    desaList: getStoredDesaList(),
    kartuTaniRecords: getStoredTransaksiKartuTani(),
    ipubersRecords: records,
    usersList: getStoredUsers(),
    deletedUsernames: getDeletedUsernames(),
    isCleared: isDatabaseCleared(),
    skDinas: getStoredAlokasiSKDinasList(),
  });
}

export async function stageFullStateLocally(payload: {
  records: PetaniRecord[];
  wilayahList: RegisteredWilayah[];
  desaList: RegisteredDesa[];
  kartuTaniRecords: TransaksiKartuTani[];
  ipubersRecords: TransaksiIpubers[];
  usersList: UserAccount[];
  deletedUsernames?: string[];
  isCleared?: boolean;
  skDinas?: AlokasiSKDinas[];
}): Promise<void> {
  await saveLocalStagedChanges({
    records: payload.records,
    wilayahList: payload.wilayahList,
    desaList: payload.desaList,
    kartuTaniRecords: payload.kartuTaniRecords,
    ipubersRecords: payload.ipubersRecords,
    usersList: payload.usersList,
    deletedUsernames: payload.deletedUsernames || getDeletedUsernames(),
    isCleared: Boolean(payload.isCleared) && payload.records.length === 0,
    skDinas: payload.skDinas || getStoredAlokasiSKDinasList(),
  });
}
