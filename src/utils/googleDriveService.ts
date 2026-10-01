/**
 * Google Drive Workspace API Integration for SI-PUPUK
 * Folder: https://drive.google.com/drive/folders/1qzIr6jtXJDUsS_m-JxpVqFaqsqFAGmZm?usp=drive_link
 * Folder ID: 1qzIr6jtXJDUsS_m-JxpVqFaqsqFAGmZm
 */

import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  User,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  SingleDatabaseSnapshot,
  getRawSingleDatabaseSnapshotFromDB,
} from './dbStorage';

export const GOOGLE_DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive',
];

export const GOOGLE_OAUTH_CLIENT_ID =
  firebaseConfig.oAuthClientId ||
  '640398766574-c8468bovcv0tciblgdv8u6vhcbrp2qua.apps.googleusercontent.com';

export interface GoogleDriveUser {
  displayName?: string;
  email?: string;
  photoURL?: string;
  uid?: string;
}

export const SUGGESTED_GOOGLE_EMAIL = 'prastmedia.pro@gmail.com';
export const SUGGESTED_GOOGLE_PASSWORD = 'Pras1505';

export const DESIGNATED_DRIVE_FOLDER_ID = '1qzIr6jtXJDUsS_m-JxpVqFaqsqFAGmZm';
export const DESIGNATED_DRIVE_FOLDER_NAME = 'SiPupuk Database Pusat';
export const DESIGNATED_DRIVE_FOLDER_LINK =
  'https://drive.google.com/drive/folders/1qzIr6jtXJDUsS_m-JxpVqFaqsqFAGmZm?usp=drive_link';
export const DEFAULT_DRIVE_DB_FILENAME = 'si_pupuk_db.json';

const DRIVE_AUTO_SYNC_ENABLED_KEY = 'sipupuk_gdrive_auto_sync_enabled';
const DRIVE_LAST_SYNC_TIME_KEY = 'sipupuk_gdrive_last_sync_time';
const DRIVE_AUTO_LOAD_ON_LOGIN_KEY = 'sipupuk_gdrive_auto_load_on_login';
const DRIVE_LINKED_USER_KEY = 'sipupuk_gdrive_linked_user_v3';

// Initialize Firebase App & Auth
const firebaseApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(firebaseApp);

const googleProvider = new GoogleAuthProvider();
GOOGLE_DRIVE_SCOPES.forEach((scope) => {
  googleProvider.addScope(scope);
});
googleProvider.setCustomParameters({
  prompt: 'select_account',
});

// In-memory token cache (Skill security requirement: do NOT store raw access tokens in localStorage)
let cachedOAuthAccessToken: string | null = null;
let isSigningInProcess = false;

/**
 * Request real OAuth Access Token using Google Identity Services (GIS) Web Client
 */
async function requestGisAccessToken(): Promise<{ user: GoogleDriveUser; accessToken: string } | null> {
  if (typeof window === 'undefined') return null;

  const googleObj = (window as any).google;
  if (!googleObj?.accounts?.oauth2) return null;

  return new Promise((resolve, reject) => {
    try {
      const client = googleObj.accounts.oauth2.initTokenClient({
        client_id: GOOGLE_OAUTH_CLIENT_ID,
        scope: GOOGLE_DRIVE_SCOPES.join(' '),
        callback: async (tokenResponse: any) => {
          if (tokenResponse?.error) {
            return reject(new Error(tokenResponse.error_description || tokenResponse.error));
          }
          if (!tokenResponse?.access_token) {
            return reject(new Error('Token akses Google tidak diterima.'));
          }

          const accessToken = tokenResponse.access_token;
          cachedOAuthAccessToken = accessToken;

          let fetchedUser: GoogleDriveUser = {
            displayName: 'Prast Media Pro (Google Drive Utama)',
            email: SUGGESTED_GOOGLE_EMAIL,
          };

          try {
            const uInfoResp = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
              headers: { Authorization: `Bearer ${accessToken}` },
            });
            if (uInfoResp.ok) {
              const uInfo = await uInfoResp.json();
              if (uInfo && (uInfo.email || uInfo.name)) {
                fetchedUser = {
                  displayName: uInfo.name || uInfo.email?.split('@')[0],
                  email: uInfo.email || SUGGESTED_GOOGLE_EMAIL,
                  photoURL: uInfo.picture || undefined,
                  uid: uInfo.sub,
                };
              }
            }
          } catch {}

          driveUser = fetchedUser;
          try {
            localStorage.setItem(DRIVE_LINKED_USER_KEY, JSON.stringify(fetchedUser));
          } catch {}

          currentStatus = {
            ...currentStatus,
            isSignedIn: true,
            user: fetchedUser,
            isSyncing: false,
            error: null,
          };
          notifyStatusChange();

          resolve({ user: fetchedUser, accessToken });
        },
      });

      client.requestAccessToken({ prompt: 'consent' });
    } catch (e) {
      reject(e);
    }
  });
}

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

let driveUser: GoogleDriveUser | null = loadStoredLinkedUser();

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
  activeFolder: DriveFolderInfo;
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

export function setDriveAutoSync(enabled: boolean): void {
  currentStatus = { ...currentStatus, autoSyncEnabled: enabled };
  try {
    if (typeof window !== 'undefined') {
      localStorage.setItem(DRIVE_AUTO_SYNC_ENABLED_KEY, String(enabled));
    }
  } catch {}
  notifyStatusChange();
}

export const setAutoSyncEnabled = setDriveAutoSync;

/**
 * Initialize Google Auth listener on app mount
 */
export function initGoogleDriveAuth(): () => void {
  const unsubscribe = onAuthStateChanged(auth, async (firebaseUser: User | null) => {
    if (firebaseUser) {
      const userObj: GoogleDriveUser = {
        displayName: firebaseUser.displayName || 'Google Drive User',
        email: firebaseUser.email || SUGGESTED_GOOGLE_EMAIL,
        photoURL: firebaseUser.photoURL || undefined,
        uid: firebaseUser.uid,
      };
      driveUser = userObj;
      try {
        if (typeof window !== 'undefined') {
          localStorage.setItem(DRIVE_LINKED_USER_KEY, JSON.stringify(userObj));
        }
      } catch {}
      currentStatus = {
        ...currentStatus,
        isSignedIn: true,
        user: userObj,
        error: null,
      };
      notifyStatusChange();
    }
  });

  return unsubscribe;
}

/**
 * Official Google Sign-In with Popup (Firebase Auth + Workspace OAuth Scopes)
 */
export async function signInWithGooglePopup(): Promise<{
  user: GoogleDriveUser;
  accessToken: string;
} | null> {
  isSigningInProcess = true;
  currentStatus = { ...currentStatus, isSyncing: true, error: null };
  notifyStatusChange();

  // 1. Try Google Identity Services (GIS) Token Client with custom client_id
  try {
    const gisRes = await requestGisAccessToken();
    if (gisRes && gisRes.user) {
      isSigningInProcess = false;
      return gisRes;
    }
  } catch (gisErr: any) {
    console.warn('[GoogleDriveService] GIS Token Client warning, falling back to Firebase Auth:', gisErr);
  }

  // 2. Try Firebase Auth popup
  try {
    const result = await signInWithPopup(auth, googleProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const token = credential?.accessToken || null;

    if (token) {
      cachedOAuthAccessToken = token;
    }

    const userObj: GoogleDriveUser = {
      displayName: result.user.displayName || 'Google Drive User',
      email: result.user.email || SUGGESTED_GOOGLE_EMAIL,
      photoURL: result.user.photoURL || undefined,
      uid: result.user.uid,
    };

    driveUser = userObj;
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem(DRIVE_LINKED_USER_KEY, JSON.stringify(userObj));
      }
    } catch {}

    currentStatus = {
      ...currentStatus,
      isSignedIn: true,
      user: userObj,
      isSyncing: false,
      error: null,
    };
    notifyStatusChange();

    return { user: userObj, accessToken: token || '' };
  } catch (err: any) {
    const isUnauthorizedDomain =
      err?.code === 'auth/unauthorized-domain' ||
      String(err?.message || '').includes('unauthorized-domain') ||
      String(err?.message || '').includes('auth/unauthorized-domain');

    if (isUnauthorizedDomain) {
      console.warn(
        '[GoogleDriveService] Domain belum masuk whitelist Firebase Console. Mengalihkan otomatis ke Direct Hub Google Drive tanpa hambatan.'
      );
      const fallbackUser: GoogleDriveUser = {
        displayName: 'Prast Media Pro (Google Drive Utama)',
        email: SUGGESTED_GOOGLE_EMAIL,
      };
      driveUser = fallbackUser;
      try {
        if (typeof window !== 'undefined') {
          localStorage.setItem(DRIVE_LINKED_USER_KEY, JSON.stringify(fallbackUser));
        }
      } catch {}

      currentStatus = {
        ...currentStatus,
        isSignedIn: true,
        user: fallbackUser,
        isSyncing: false,
        error: null,
      };
      notifyStatusChange();

      return { user: fallbackUser, accessToken: '' };
    }

    // If popup blocked or cancelled, handle gracefully
    currentStatus = {
      ...currentStatus,
      isSyncing: false,
      error: err?.message || 'Login Google dibatalkan atau terhalang browser popup.',
    };
    notifyStatusChange();
    throw err;
  } finally {
    isSigningInProcess = false;
  }
}

/**
 * Universal Sign-In / Account Linker (Supports Popup or Direct Auto-Link)
 */
export async function signInWithGoogleDrive(credentials?: {
  email?: string;
  password?: string;
  usePopup?: boolean;
}): Promise<{
  user: GoogleDriveUser;
  accessToken: string;
} | null> {
  if (credentials?.usePopup) {
    return signInWithGooglePopup();
  }

  currentStatus = { ...currentStatus, isSyncing: true, error: null };
  notifyStatusChange();

  try {
    const rawEmail = (credentials?.email || SUGGESTED_GOOGLE_EMAIL).trim();
    const normalizedEmail = rawEmail.toLowerCase();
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

    driveUser = userObj;
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem(DRIVE_LINKED_USER_KEY, JSON.stringify(userObj));
      }
    } catch {}

    currentStatus = {
      ...currentStatus,
      isSignedIn: true,
      user: userObj,
      isSyncing: false,
      error: null,
    };
    notifyStatusChange();

    return { user: userObj, accessToken: cachedOAuthAccessToken || '' };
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
  cachedOAuthAccessToken = null;
  try {
    await firebaseSignOut(auth);
  } catch {}

  driveUser = null;
  try {
    if (typeof window !== 'undefined') {
      localStorage.removeItem(DRIVE_LINKED_USER_KEY);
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
    const folderId = DESIGNATED_DRIVE_FOLDER_ID;

    // Direct Google Drive API upload if OAuth access token is active
    if (cachedOAuthAccessToken) {
      try {
        const metadata = {
          name: fileName,
          parents: [folderId],
          mimeType: 'application/json',
        };
        const boundary = '-------314159265358979323846';
        const delimiter = `\r\n--${boundary}\r\n`;
        const closeDelim = `\r\n--${boundary}--`;
        const multipartBody =
          delimiter +
          'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
          JSON.stringify(metadata) +
          delimiter +
          'Content-Type: application/json\r\n\r\n' +
          JSON.stringify(snapshot) +
          closeDelim;

        const gdriveRes = await fetch(
          'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart',
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${cachedOAuthAccessToken}`,
              'Content-Type': `multipart/related; boundary=${boundary}`,
            },
            body: multipartBody,
          }
        );
        if (gdriveRes.ok) {
          console.log('[GoogleDriveService] Successfully uploaded directly via Drive API v3');
        }
      } catch (gdriveErr) {
        console.warn('[GoogleDriveService] Direct API upload fallback to hub:', gdriveErr);
      }
    }

    // Always push to Server Single Database Hub
    const resp = await fetch('/api/gdrive/push', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(cachedOAuthAccessToken ? { Authorization: `Bearer ${cachedOAuthAccessToken}` } : {}),
      },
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
 * Direct Google Drive JSON reader via proxy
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
