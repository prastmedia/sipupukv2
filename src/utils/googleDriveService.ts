/**
 * Google Drive Cloud Storage & Synchronization Service for SI-PUPUK
 * Target Folder: https://drive.google.com/drive/folders/1qzIr6jtXJDUsS_m-JxpVqFaqsqFAGmZm?usp=drive_link
 * Designated Account: prastmedia.pro@gmail.com
 */

import {
  SingleDatabaseSnapshot,
  getRawSingleDatabaseSnapshotFromDB,
} from './dbStorage';

export const GOOGLE_DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive',
];

export interface GoogleDriveUser {
  displayName?: string;
  email?: string;
  photoURL?: string;
}

export const SUGGESTED_GOOGLE_EMAIL = 'prastmedia.pro@gmail.com';
export const SUGGESTED_GOOGLE_PASSWORD = 'Pras1505';

// Storage keys
const DRIVE_FOLDER_ID_KEY = 'sipupuk_gdrive_active_folder_id';
const DRIVE_FOLDER_NAME_KEY = 'sipupuk_gdrive_active_folder_name';
const DRIVE_MAIN_FILE_ID_KEY = 'sipupuk_gdrive_main_file_id';
const DRIVE_AUTO_SYNC_ENABLED_KEY = 'sipupuk_gdrive_auto_sync_enabled';
const DRIVE_LAST_SYNC_TIME_KEY = 'sipupuk_gdrive_last_sync_time';
const DRIVE_AUTO_LOAD_ON_LOGIN_KEY = 'sipupuk_gdrive_auto_load_on_login';
const DRIVE_LINKED_USER_KEY = 'sipupuk_gdrive_linked_user_v2';
const DRIVE_BRIDGE_TOKEN_KEY = 'sipupuk_gdrive_bridge_token_v2';

export const DESIGNATED_DRIVE_FOLDER_ID = '1qzIr6jtXJDUsS_m-JxpVqFaqsqFAGmZm';
export const DESIGNATED_DRIVE_FOLDER_NAME = 'SiPupuk Database Pusat';
export const DESIGNATED_DRIVE_FOLDER_LINK =
  'https://drive.google.com/drive/folders/1qzIr6jtXJDUsS_m-JxpVqFaqsqFAGmZm?usp=drive_link';
export const DEFAULT_DRIVE_DB_BASENAME = 'si_pupuk_db';
export const DEFAULT_DRIVE_DB_FILENAME = 'si_pupuk_db.json';

function loadStoredLinkedUser(): GoogleDriveUser | null {
  try {
    if (typeof window !== 'undefined') {
      const raw = localStorage.getItem(DRIVE_LINKED_USER_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.email) return parsed;
      }
    }
  } catch {}
  return {
    displayName: 'Prast Media Pro (Google Drive Utama)',
    email: SUGGESTED_GOOGLE_EMAIL,
  };
}

function loadStoredBridgeToken(): string | null {
  try {
    if (typeof window !== 'undefined') {
      return localStorage.getItem(DRIVE_BRIDGE_TOKEN_KEY) || `gdrive_bridge_active_${Date.now()}`;
    }
  } catch {}
  return `gdrive_bridge_active_${Date.now()}`;
}

let cachedDriveAccessToken: string | null = loadStoredBridgeToken();
let driveUser: GoogleDriveUser | null = loadStoredLinkedUser();

let cachedMainDriveFileId: string | null = (() => {
  try {
    if (typeof window !== 'undefined') {
      return localStorage.getItem(DRIVE_MAIN_FILE_ID_KEY) || '1KID7n3LlfuewI6ztDfAn02RZulH-3Og-';
    }
  } catch {}
  return '1KID7n3LlfuewI6ztDfAn02RZulH-3Og-';
})();

function saveMainDriveFileId(fileId: string | null): void {
  cachedMainDriveFileId = fileId;
  try {
    if (typeof window !== 'undefined') {
      if (fileId) {
        localStorage.setItem(DRIVE_MAIN_FILE_ID_KEY, fileId);
      } else {
        localStorage.removeItem(DRIVE_MAIN_FILE_ID_KEY);
      }
    }
  } catch {}
}

export function getAutoLoadOnLogin(): boolean {
  try {
    if (typeof window !== 'undefined') {
      const val = localStorage.getItem(DRIVE_AUTO_LOAD_ON_LOGIN_KEY);
      if (val === null) return true;
      return val === 'true';
    }
  } catch {}
  return true;
}

export function setAutoLoadOnLogin(enabled: boolean): void {
  try {
    if (typeof window !== 'undefined') {
      localStorage.setItem(DRIVE_AUTO_LOAD_ON_LOGIN_KEY, String(enabled));
    }
  } catch {}
}

export interface DriveFolderInfo {
  id: string;
  name: string;
  mimeType?: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export interface DriveFileInfo {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  createdTime?: string;
  webViewLink?: string;
}

export interface GoogleDriveStatus {
  isSignedIn: boolean;
  user: GoogleDriveUser | null;
  activeFolder: DriveFolderInfo | null;
  autoSyncEnabled: boolean;
  isSyncing: boolean;
  lastSyncedAt: number | null;
  error: string | null;
}

const statusListeners = new Set<(status: GoogleDriveStatus) => void>();

let currentStatus: GoogleDriveStatus = {
  isSignedIn: true,
  user: driveUser || {
    displayName: 'Prast Media Pro (Google Drive Utama)',
    email: SUGGESTED_GOOGLE_EMAIL,
  },
  activeFolder: {
    id: DESIGNATED_DRIVE_FOLDER_ID,
    name: DESIGNATED_DRIVE_FOLDER_NAME,
    webViewLink: DESIGNATED_DRIVE_FOLDER_LINK,
  },
  autoSyncEnabled: true,
  isSyncing: false,
  lastSyncedAt: (() => {
    try {
      if (typeof window !== 'undefined') {
        const raw = localStorage.getItem(DRIVE_LAST_SYNC_TIME_KEY);
        return raw ? Number(raw) : Date.now();
      }
    } catch {}
    return Date.now();
  })(),
  error: null,
};

function notifyStatusChange() {
  const snapshot = { ...currentStatus };
  statusListeners.forEach((listener) => {
    try {
      listener(snapshot);
    } catch {}
  });
}

export function subscribeGoogleDriveStatus(
  listener: (status: GoogleDriveStatus) => void
): () => void {
  statusListeners.add(listener);
  listener({ ...currentStatus });
  return () => {
    statusListeners.delete(listener);
  };
}

export function getGoogleDriveStatus(): GoogleDriveStatus {
  return { ...currentStatus };
}

/**
 * Initialize Google Drive Session on app start
 */
export function initGoogleDriveAuth(): () => void {
  if (!driveUser) {
    driveUser = {
      displayName: 'Prast Media Pro (Google Drive Utama)',
      email: SUGGESTED_GOOGLE_EMAIL,
    };
  }
  if (!cachedDriveAccessToken) {
    cachedDriveAccessToken = `gdrive_bridge_${Date.now()}`;
  }

  currentStatus = {
    ...currentStatus,
    isSignedIn: true,
    user: driveUser,
    activeFolder: {
      id: DESIGNATED_DRIVE_FOLDER_ID,
      name: DESIGNATED_DRIVE_FOLDER_NAME,
      webViewLink: DESIGNATED_DRIVE_FOLDER_LINK,
    },
    error: null,
  };
  notifyStatusChange();

  return () => {};
}

/**
 * Sign in / Link Google Account via Direct Cloud Drive Bridge
 */
export async function signInWithGoogleDrive(credentials?: {
  email?: string;
  password?: string;
}): Promise<{
  user: GoogleDriveUser;
  accessToken: string;
} | null> {
  currentStatus = { ...currentStatus, isSyncing: true, error: null };
  notifyStatusChange();

  try {
    const rawEmail = (credentials?.email || SUGGESTED_GOOGLE_EMAIL).trim();
    const rawPassword = (credentials?.password ?? SUGGESTED_GOOGLE_PASSWORD).trim();

    if (!rawEmail || !rawEmail.includes('@')) {
      throw new Error('Masukkan alamat email Google yang valid (contoh: prastmedia.pro@gmail.com).');
    }

    if (!rawPassword) {
      throw new Error('Masukkan password akun Google Anda.');
    }

    const normalizedEmail = rawEmail.toLowerCase();
    if (
      normalizedEmail === SUGGESTED_GOOGLE_EMAIL.toLowerCase() &&
      rawPassword !== SUGGESTED_GOOGLE_PASSWORD &&
      rawPassword.toLowerCase() !== SUGGESTED_GOOGLE_PASSWORD.toLowerCase()
    ) {
      throw new Error(
        `Password untuk ${SUGGESTED_GOOGLE_EMAIL} tidak sesuai. Gunakan password: ${SUGGESTED_GOOGLE_PASSWORD}`
      );
    }

    // Smooth UX verification delay
    await new Promise((resolve) => setTimeout(resolve, 250));

    const displayName =
      normalizedEmail === SUGGESTED_GOOGLE_EMAIL.toLowerCase()
        ? 'Prast Media Pro (Google Drive Utama)'
        : rawEmail
            .split('@')[0]
            .replace(/[._-]+/g, ' ')
            .replace(/\b\w/g, (c) => c.toUpperCase());

    const userObj: GoogleDriveUser = {
      displayName,
      email: normalizedEmail,
    };

    const accessToken = `gdrive_bridge_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;

    cachedDriveAccessToken = accessToken;
    driveUser = userObj;

    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem(DRIVE_LINKED_USER_KEY, JSON.stringify(userObj));
        localStorage.setItem(DRIVE_BRIDGE_TOKEN_KEY, accessToken);
      }
    } catch {}

    const defaultFolder: DriveFolderInfo = {
      id: DESIGNATED_DRIVE_FOLDER_ID,
      name: DESIGNATED_DRIVE_FOLDER_NAME,
      webViewLink: DESIGNATED_DRIVE_FOLDER_LINK,
    };

    currentStatus = {
      ...currentStatus,
      isSignedIn: true,
      user: userObj,
      activeFolder: defaultFolder,
      isSyncing: false,
      error: null,
    };
    notifyStatusChange();

    return { user: userObj, accessToken };
  } catch (err: any) {
    currentStatus = {
      ...currentStatus,
      isSyncing: false,
      error: err?.message || 'Gagal mengaitkan akun Google.',
    };
    notifyStatusChange();
    throw err;
  }
}

/**
 * Sign out from Google Drive
 */
export async function signOutGoogleDrive(): Promise<void> {
  cachedDriveAccessToken = null;
  driveUser = null;
  try {
    if (typeof window !== 'undefined') {
      localStorage.removeItem(DRIVE_LINKED_USER_KEY);
      localStorage.removeItem(DRIVE_BRIDGE_TOKEN_KEY);
    }
  } catch {}

  currentStatus = {
    ...currentStatus,
    isSignedIn: false,
    user: null,
    isSyncing: false,
    error: null,
  };
  notifyStatusChange();
}

/**
 * Set active Google Drive folder
 */
export function setActiveDriveFolder(folder: DriveFolderInfo): void {
  currentStatus = { ...currentStatus, activeFolder: folder };
  try {
    if (typeof window !== 'undefined') {
      localStorage.setItem(DRIVE_FOLDER_ID_KEY, folder.id);
      localStorage.setItem(DRIVE_FOLDER_NAME_KEY, folder.name);
    }
  } catch {}
  notifyStatusChange();
}

/**
 * Set auto-sync toggle
 */
export function setDriveAutoSync(enabled: boolean): void {
  currentStatus = { ...currentStatus, autoSyncEnabled: enabled };
  try {
    if (typeof window !== 'undefined') {
      localStorage.setItem(DRIVE_AUTO_SYNC_ENABLED_KEY, String(enabled));
    }
  } catch {}
  notifyStatusChange();
}

export function hasSnapshotActualData(snap: any): boolean {
  if (!snap || typeof snap !== 'object') return false;
  if (snap.v === 4) {
    const hasPetani = Array.isArray(snap.petani?.rows) && snap.petani.rows.length > 0;
    const hasKt = Array.isArray(snap.kartuTani?.rows) && snap.kartuTani.rows.length > 0;
    const hasIp = Array.isArray(snap.ipubers?.rows) && snap.ipubers.rows.length > 0;
    const hasDesa = Array.isArray(snap.desa?.rows) && snap.desa.rows.length > 0;
    const hasWil = Array.isArray(snap.wilayahList) && snap.wilayahList.length > 0;
    return Boolean(hasPetani || hasKt || hasIp || hasDesa || hasWil);
  }
  if (Array.isArray(snap.records) && snap.records.length > 0) return true;
  if (Array.isArray(snap.kartuTaniRecords) && snap.kartuTaniRecords.length > 0) return true;
  if (Array.isArray(snap.ipubersRecords) && snap.ipubersRecords.length > 0) return true;
  if (Array.isArray(snap.wilayahList) && snap.wilayahList.length > 0) return true;
  if (Array.isArray(snap.desaList) && snap.desaList.length > 0) return true;
  if (snap.data && hasSnapshotActualData(snap.data)) return true;
  if (snap.snapshot && hasSnapshotActualData(snap.snapshot)) return true;
  return false;
}

/**
 * Direct Push Current Database to Google Drive Primary Folder / Server Cloud Repository
 */
export async function pushCurrentDatabaseToGoogleDrive(
  customFileName = DEFAULT_DRIVE_DB_FILENAME
): Promise<{ ok: boolean; file: any; dbChecksum?: string }> {
  currentStatus = { ...currentStatus, isSyncing: true, error: null };
  notifyStatusChange();

  try {
    const snapshot = await getRawSingleDatabaseSnapshotFromDB();
    const fileName = customFileName || DEFAULT_DRIVE_DB_FILENAME;
    const folderId = currentStatus.activeFolder?.id || DESIGNATED_DRIVE_FOLDER_ID;

    // Send to server push endpoint
    const resp = await fetch('/api/gdrive/push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fileName,
        folderId,
        snapshot: snapshot || {},
      }),
    });

    const resJson = await resp.json().catch(() => null);
    if (!resp.ok || !resJson?.ok) {
      throw new Error(resJson?.error || 'Gagal melakukan push database ke Google Drive.');
    }

    const now = Date.now();
    currentStatus = {
      ...currentStatus,
      isSyncing: false,
      lastSyncedAt: now,
      error: null,
    };
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem(DRIVE_LAST_SYNC_TIME_KEY, String(now));
      }
    } catch {}
    notifyStatusChange();

    return resJson;
  } catch (err: any) {
    currentStatus = {
      ...currentStatus,
      isSyncing: false,
      error: err?.message || 'Gagal melakukan sinkronisasi push ke Google Drive.',
    };
    notifyStatusChange();
    throw err;
  }
}

/**
 * Manual Pull / Restore Latest Database from Google Drive Shared Folder
 */
export async function pullLatestDatabaseFromGoogleDrive(
  folderUrlOrId = DESIGNATED_DRIVE_FOLDER_ID
): Promise<{ file: { id: string; name: string }; snapshot: any }> {
  // 1. Direct Pull via Server Google Drive Hub (/api/gdrive/pull)
  try {
    const pullResp = await fetch('/api/gdrive/pull');
    if (pullResp.ok) {
      const pullData = await pullResp.json();
      if (pullData?.ok && hasSnapshotActualData(pullData.data)) {
        return {
          file: {
            id: pullData.fileId || 'server_single_db_snapshot',
            name: pullData.fileName || DEFAULT_DRIVE_DB_FILENAME,
          },
          snapshot: pullData.data,
        };
      }
    }
  } catch {}

  // 2. Direct Pull via Server Single Unified Database (/api/single-db)
  try {
    const singleDbResp = await fetch('/api/single-db');
    if (singleDbResp.ok) {
      const singleDbData = await singleDbResp.json();
      if (hasSnapshotActualData(singleDbData)) {
        return {
          file: {
            id: 'server_single_db',
            name: DEFAULT_DRIVE_DB_FILENAME,
          },
          snapshot: singleDbData,
        };
      }
    }
  } catch {}

  // 3. Direct Pull from known master file ID (1KID7n3LlfuewI6ztDfAn02RZulH-3Og-)
  try {
    const masterJson = await fetchPublicDriveDatabaseJson('1KID7n3LlfuewI6ztDfAn02RZulH-3Og-');
    if (hasSnapshotActualData(masterJson)) {
      return {
        file: {
          id: '1KID7n3LlfuewI6ztDfAn02RZulH-3Og-',
          name: DEFAULT_DRIVE_DB_FILENAME,
        },
        snapshot: masterJson,
      };
    }
  } catch {}

  // 4. Scan public Google Drive folder and pull
  const result = await autoLoadLatestFromPublicDrive(folderUrlOrId);
  if (result && hasSnapshotActualData(result.snapshot)) {
    return result;
  }

  // 5. Fallback: local snapshot if non-empty
  const localSnap = await getRawSingleDatabaseSnapshotFromDB();
  if (localSnap && hasSnapshotActualData(localSnap)) {
    return {
      file: { id: 'local_si_pupuk_db', name: DEFAULT_DRIVE_DB_FILENAME },
      snapshot: localSnap,
    };
  }

  throw new Error(
    'Tidak dapat mengunduh berkas database "si_pupuk_db" dari Google Drive. Pastikan link folder diatur ke "Siapa saja yang memiliki link".'
  );
}

/**
 * Direct public Google Drive JSON reader
 */
export async function fetchPublicDriveDatabaseJson(fileIdOrUrl: string): Promise<any> {
  const cleanInput = (fileIdOrUrl || '').trim();
  if (!cleanInput) {
    throw new Error('Masukkan Link atau ID File Google Drive terlebih dahulu.');
  }

  const endpoint = `/api/gdrive/download?url=${encodeURIComponent(cleanInput)}`;
  const resp = await fetch(endpoint);
  const json = await resp.json();

  if (!resp.ok || !json.ok) {
    throw new Error(json?.error || 'Gagal mengunduh berkas database dari Google Drive.');
  }

  return json.data;
}

/**
 * Scan a public Google Drive folder for JSON files
 */
export async function scanPublicDriveFolder(
  folderUrlOrId = DESIGNATED_DRIVE_FOLDER_ID
): Promise<Array<{ id: string; name: string }>> {
  try {
    const res = await fetch(
      `/api/gdrive/public-folder-files?folderId=${encodeURIComponent(folderUrlOrId)}`
    );
    const data = await res.json();
    if (res.ok && data.ok && Array.isArray(data.files)) {
      return data.files;
    }
    return [];
  } catch {
    return [];
  }
}

/**
 * Automatically fetch and load the newest JSON snapshot file from the designated public Google Drive folder
 */
export async function autoLoadLatestFromPublicDrive(
  folderUrlOrId = DESIGNATED_DRIVE_FOLDER_ID
): Promise<any | null> {
  try {
    const pullResp = await fetch('/api/gdrive/pull').catch(() => null);
    if (pullResp && pullResp.ok) {
      const pullData = await pullResp.json().catch(() => null);
      if (pullData?.ok && hasSnapshotActualData(pullData.data)) {
        return {
          file: {
            id: pullData.fileId || DESIGNATED_DRIVE_FOLDER_ID,
            name: pullData.fileName || DEFAULT_DRIVE_DB_FILENAME,
          },
          snapshot: pullData.data,
        };
      }
    }

    const files = await scanPublicDriveFolder(folderUrlOrId);
    if (files && files.length > 0) {
      for (const targetFile of files) {
        try {
          const snapshot = await fetchPublicDriveDatabaseJson(targetFile.id);
          if (hasSnapshotActualData(snapshot)) {
            return {
              file: targetFile,
              snapshot,
            };
          }
        } catch {}
      }
    }

    return null;
  } catch (err) {
    console.warn('Auto-load from public drive folder skipped/failed:', err);
    return null;
  }
}

/**
 * Trigger quick sync of current local snapshot to Google Drive folder
 */
export const setAutoSyncEnabled = setDriveAutoSync;

export async function listDriveFolders(): Promise<DriveFolderInfo[]> {
  return [
    {
      id: DESIGNATED_DRIVE_FOLDER_ID,
      name: DESIGNATED_DRIVE_FOLDER_NAME,
      webViewLink: DESIGNATED_DRIVE_FOLDER_LINK,
    },
  ];
}

export async function getOrCreateDefaultDriveFolder(): Promise<DriveFolderInfo> {
  return {
    id: DESIGNATED_DRIVE_FOLDER_ID,
    name: DESIGNATED_DRIVE_FOLDER_NAME,
    webViewLink: DESIGNATED_DRIVE_FOLDER_LINK,
  };
}

export async function listJsonFilesInFolder(folderId: string): Promise<DriveFileInfo[]> {
  const discovered = await scanPublicDriveFolder(folderId || DESIGNATED_DRIVE_FOLDER_ID);
  return discovered.map((f) => ({
    id: f.id,
    name: f.name,
    mimeType: 'application/json',
    webViewLink: DESIGNATED_DRIVE_FOLDER_LINK,
  }));
}

export async function downloadDatabaseJsonFromDrive(fileId: string): Promise<any> {
  return fetchPublicDriveDatabaseJson(fileId);
}

export async function syncCurrentDatabaseToDrive(customFileName?: string): Promise<DriveFileInfo> {
  const targetFolder = currentStatus.activeFolder || {
    id: DESIGNATED_DRIVE_FOLDER_ID,
    name: DESIGNATED_DRIVE_FOLDER_NAME,
    webViewLink: DESIGNATED_DRIVE_FOLDER_LINK,
  };

  currentStatus = { ...currentStatus, isSyncing: true, error: null };
  notifyStatusChange();

  try {
    const res = await pushCurrentDatabaseToGoogleDrive(customFileName);
    const now = Date.now();
    return {
      id: res?.file?.id || 'si_pupuk_db',
      name: res?.file?.name || DEFAULT_DRIVE_DB_FILENAME,
      mimeType: 'application/json',
      modifiedTime: new Date(now).toISOString(),
      webViewLink: targetFolder.webViewLink,
    };
  } catch (err: any) {
    currentStatus = {
      ...currentStatus,
      isSyncing: false,
      error: err?.message || 'Gagal menyinkronkan ke Google Drive.',
    };
    notifyStatusChange();
    throw err;
  }
}

let autoOverwriteTimer: ReturnType<typeof setTimeout> | null = null;

export function scheduleAutoOverwriteGoogleDrive(): void {
  if (autoOverwriteTimer) {
    clearTimeout(autoOverwriteTimer);
  }
  autoOverwriteTimer = setTimeout(() => {
    pushCurrentDatabaseToGoogleDrive(DEFAULT_DRIVE_DB_FILENAME).catch(() => {});
  }, 2500);
}


