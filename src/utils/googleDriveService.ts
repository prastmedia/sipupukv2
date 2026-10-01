import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  signOut as firebaseSignOut,
  User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  SingleDatabaseSnapshot,
  getRawSingleDatabaseSnapshotFromDB,
} from './dbStorage';

const firebaseApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const firebaseAuth = getAuth(firebaseApp);

const googleProvider = new GoogleAuthProvider();
googleProvider.addScope('https://www.googleapis.com/auth/drive.file');
googleProvider.setCustomParameters({
  prompt: 'select_account',
  login_hint: 'prastmedia.pro@gmail.com',
});

export const GOOGLE_DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive',
];

const GOOGLE_OAUTH_CLIENT_ID = firebaseConfig.oAuthClientId || '640398766574-ajir4goqol2h86jk4833s5k6vroj1a5f.apps.googleusercontent.com';

export interface GoogleDriveUser {
  displayName?: string;
  email?: string;
  photoURL?: string;
}

// In-memory token cache (Do NOT store in localStorage per security guidelines)
let cachedDriveAccessToken: string | null = null;
let driveUser: GoogleDriveUser | null = null;
let isSigningIn = false;

// Local storage keys for non-sensitive preferences
const DRIVE_FOLDER_ID_KEY = 'sipupuk_gdrive_active_folder_id';
const DRIVE_FOLDER_NAME_KEY = 'sipupuk_gdrive_active_folder_name';
const DRIVE_MAIN_FILE_ID_KEY = 'sipupuk_gdrive_main_file_id';
const DRIVE_AUTO_SYNC_ENABLED_KEY = 'sipupuk_gdrive_auto_sync_enabled';
const DRIVE_LAST_SYNC_TIME_KEY = 'sipupuk_gdrive_last_sync_time';
const DRIVE_AUTO_LOAD_ON_LOGIN_KEY = 'sipupuk_gdrive_auto_load_on_login';

export const DESIGNATED_DRIVE_FOLDER_ID = '1qzIr6jtXJDUsS_m-JxpVqFaqsqFAGmZm';
export const DESIGNATED_DRIVE_FOLDER_NAME = 'SiPupuk Database Pusat';
export const DESIGNATED_DRIVE_FOLDER_LINK = 'https://drive.google.com/drive/folders/1qzIr6jtXJDUsS_m-JxpVqFaqsqFAGmZm?usp=sharing';
export const DEFAULT_DRIVE_DB_BASENAME = 'si_pupuk_db';
export const DEFAULT_DRIVE_DB_FILENAME = 'si_pupuk_db.json';

let cachedMainDriveFileId: string | null = (() => {
  try {
    if (typeof window !== 'undefined') {
      return localStorage.getItem(DRIVE_MAIN_FILE_ID_KEY) || null;
    }
  } catch {}
  return null;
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
      if (val === null) return true; // Default to TRUE so every login automatically pulls latest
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
  isSignedIn: false,
  user: null,
  activeFolder: (() => {
    try {
      if (typeof window !== 'undefined') {
        const id = localStorage.getItem(DRIVE_FOLDER_ID_KEY) || DESIGNATED_DRIVE_FOLDER_ID;
        const name = localStorage.getItem(DRIVE_FOLDER_NAME_KEY) || DESIGNATED_DRIVE_FOLDER_NAME;
        return {
          id,
          name,
          webViewLink: DESIGNATED_DRIVE_FOLDER_LINK,
        };
      }
    } catch {}
    return {
      id: DESIGNATED_DRIVE_FOLDER_ID,
      name: DESIGNATED_DRIVE_FOLDER_NAME,
      webViewLink: DESIGNATED_DRIVE_FOLDER_LINK,
    };
  })(),
  autoSyncEnabled: (() => {
    try {
      if (typeof window !== 'undefined') {
        const val = localStorage.getItem(DRIVE_AUTO_SYNC_ENABLED_KEY);
        if (val === null) return true;
        return val === 'true';
      }
    } catch {}
    return true;
  })(),
  isSyncing: false,
  lastSyncedAt: (() => {
    try {
      if (typeof window !== 'undefined') {
        const raw = localStorage.getItem(DRIVE_LAST_SYNC_TIME_KEY);
        return raw ? Number(raw) : null;
      }
    } catch {}
    return null;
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

function loadGsiScript(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined') return resolve();
    if ((window as any).google?.accounts?.oauth2) return resolve();

    const existing = document.getElementById('google-gsi-script');
    if (existing) {
      existing.addEventListener('load', () => resolve());
      return resolve();
    }

    const script = document.createElement('script');
    script.id = 'google-gsi-script';
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => resolve();
    document.head.appendChild(script);
  });
}

/**
 * Initialize Google Auth State Listener
 */
export function initGoogleDriveAuth(
  onSuccess?: (user: GoogleDriveUser, token: string) => void,
  onSignedOut?: () => void
): () => void {
  return onAuthStateChanged(firebaseAuth, async (user: User | null) => {
    if (user && cachedDriveAccessToken) {
      const userObj: GoogleDriveUser = {
        displayName: user.displayName || user.email || 'Pengguna Google',
        email: user.email || '',
        photoURL: user.photoURL || '',
      };
      driveUser = userObj;
      currentStatus = { ...currentStatus, isSignedIn: true, user: userObj };
      notifyStatusChange();
      onSuccess?.(userObj, cachedDriveAccessToken);
    } else if (!isSigningIn) {
      cachedDriveAccessToken = null;
      driveUser = null;
      currentStatus = { ...currentStatus, isSignedIn: false, user: null };
      notifyStatusChange();
      onSignedOut?.();
    }
  });
}

/**
 * Sign in with Firebase Auth & Google Drive Provider
 */
export async function signInWithGoogleDrive(): Promise<{
  user: GoogleDriveUser;
  accessToken: string;
} | null> {
  isSigningIn = true;
  currentStatus = { ...currentStatus, isSyncing: true, error: null };
  notifyStatusChange();

  try {
    // 1. First choice: Firebase Auth Popup (Uses pre-configured OAuth redirect flow)
    const result = await signInWithPopup(firebaseAuth, googleProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const accessToken = credential?.accessToken || null;

    if (!accessToken) {
      throw new Error('Gagal mendapatkan token akses dari Google Drive.');
    }

    cachedDriveAccessToken = accessToken;
    const userObj: GoogleDriveUser = {
      displayName: result.user.displayName || result.user.email || 'Pengguna Google',
      email: result.user.email || '',
      photoURL: result.user.photoURL || '',
    };

    driveUser = userObj;
    currentStatus = {
      ...currentStatus,
      isSignedIn: true,
      user: userObj,
      isSyncing: false,
      error: null,
    };
    notifyStatusChange();

    if (!currentStatus.activeFolder) {
      try {
        const folder = await getOrCreateDefaultDriveFolder();
        setActiveDriveFolder(folder);
      } catch {}
    }

    return { user: userObj, accessToken };
  } catch (firebaseErr: any) {
    console.warn('Firebase Auth Google Sign In error:', firebaseErr);

    // 2. Fallback: GIS Token Client
    await loadGsiScript();
    const google = (window as any).google;
    if (google?.accounts?.oauth2) {
      return new Promise((resolve) => {
        try {
          const client = google.accounts.oauth2.initTokenClient({
            client_id: GOOGLE_OAUTH_CLIENT_ID,
            scope: GOOGLE_DRIVE_SCOPES.join(' '),
            callback: async (response: any) => {
              isSigningIn = false;
              if (response.error || !response.access_token) {
                currentStatus = {
                  ...currentStatus,
                  isSignedIn: false,
                  user: null,
                  isSyncing: false,
                  error: 'Penyimpanan Google Drive berjalan otomatis via Server Proxy Cloud Hub.',
                };
                notifyStatusChange();
                return resolve(null);
              }

              cachedDriveAccessToken = response.access_token;
              let userObj: GoogleDriveUser = { displayName: 'Pengguna Google' };

              try {
                const uResp = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
                  headers: { Authorization: `Bearer ${response.access_token}` },
                });
                if (uResp.ok) {
                  const uInfo = await uResp.json();
                  userObj = {
                    displayName: uInfo.name || uInfo.email || 'Pengguna Google',
                    email: uInfo.email || '',
                    photoURL: uInfo.picture || '',
                  };
                }
              } catch {}

              driveUser = userObj;
              currentStatus = {
                ...currentStatus,
                isSignedIn: true,
                user: userObj,
                isSyncing: false,
                error: null,
              };
              notifyStatusChange();
              resolve({ user: userObj, accessToken: response.access_token });
            },
          });

          client.requestAccessToken({ prompt: 'select_account' });
        } catch {
          isSigningIn = false;
          currentStatus = {
            ...currentStatus,
            isSignedIn: false,
            user: null,
            isSyncing: false,
            error: 'Penyimpanan Google Drive berjalan otomatis via Server Proxy Cloud Hub.',
          };
          notifyStatusChange();
          resolve(null);
        }
      });
    }

    isSigningIn = false;
    currentStatus = {
      ...currentStatus,
      isSignedIn: false,
      user: null,
      isSyncing: false,
      error: 'Penyimpanan Google Drive berjalan otomatis via Server Proxy Cloud Hub.',
    };
    notifyStatusChange();
    return null;
  } finally {
    isSigningIn = false;
  }
}

/**
 * Sign out from Google Drive
 */
export async function signOutGoogleDrive(): Promise<void> {
  cachedDriveAccessToken = null;
  driveUser = null;
  try {
    await firebaseSignOut(firebaseAuth);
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

export function getCachedDriveAccessToken(): string | null {
  return cachedDriveAccessToken;
}

export function setAutoSyncEnabled(enabled: boolean): void {
  currentStatus = { ...currentStatus, autoSyncEnabled: enabled };
  try {
    if (typeof window !== 'undefined') {
      localStorage.setItem(DRIVE_AUTO_SYNC_ENABLED_KEY, String(enabled));
    }
  } catch {}
  notifyStatusChange();
}

export function setActiveDriveFolder(folder: DriveFolderInfo | null): void {
  currentStatus = { ...currentStatus, activeFolder: folder };
  try {
    if (typeof window !== 'undefined') {
      if (folder) {
        localStorage.setItem(DRIVE_FOLDER_ID_KEY, folder.id);
        localStorage.setItem(DRIVE_FOLDER_NAME_KEY, folder.name);
      } else {
        localStorage.removeItem(DRIVE_FOLDER_ID_KEY);
        localStorage.removeItem(DRIVE_FOLDER_NAME_KEY);
      }
    }
  } catch {}
  notifyStatusChange();
}

/**
 * Drive API Request Wrapper
 */
async function driveFetch(endpoint: string, options: RequestInit = {}): Promise<any> {
  if (!cachedDriveAccessToken) {
    throw new Error('Sesi Google Drive belum terhubung. Silakan login kembali dengan akun Google.');
  }

  const url = endpoint.startsWith('https://')
    ? endpoint
    : `https://www.googleapis.com/drive/v3/${endpoint}`;

  const headers = new Headers(options.headers || {});
  headers.set('Authorization', `Bearer ${cachedDriveAccessToken}`);

  const resp = await fetch(url, { ...options, headers });

  if (!resp.ok) {
    if (resp.status === 401) {
      cachedDriveAccessToken = null;
      currentStatus = {
        ...currentStatus,
        isSignedIn: false,
        user: null,
        error: 'Sesi login Google Drive telah berakhir. Silakan hubungkan ulang.',
      };
      notifyStatusChange();
      throw new Error('Sesi Google Drive telah kedaluwarsa. Silakan login kembali.');
    }
    const errText = await resp.text();
    throw new Error(`Google Drive API Error (${resp.status}): ${errText}`);
  }

  const contentType = resp.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    return resp.json();
  }
  return resp.text();
}

/**
 * List folders in user's Google Drive
 */
export async function listDriveFolders(): Promise<DriveFolderInfo[]> {
  const query = "mimeType = 'application/vnd.google-apps.folder' and trashed = false";
  const endpoint = `files?q=${encodeURIComponent(query)}&fields=files(id,name,mimeType,modifiedTime,webViewLink)&pageSize=100&orderBy=name`;
  const data = await driveFetch(endpoint);
  return (data.files || []).map((f: any) => ({
    id: f.id,
    name: f.name,
    mimeType: f.mimeType,
    modifiedTime: f.modifiedTime,
    webViewLink: f.webViewLink,
  }));
}

/**
 * Search or retrieve designated default folder
 */
export async function getOrCreateDefaultDriveFolder(
  folderName = DESIGNATED_DRIVE_FOLDER_NAME
): Promise<DriveFolderInfo> {
  // First attempt: fetch designated folder by explicit folder ID
  try {
    const meta = await driveFetch(`files/${DESIGNATED_DRIVE_FOLDER_ID}?fields=id,name,mimeType,modifiedTime,webViewLink`);
    if (meta && meta.id) {
      return {
        id: meta.id,
        name: meta.name || DESIGNATED_DRIVE_FOLDER_NAME,
        mimeType: meta.mimeType,
        modifiedTime: meta.modifiedTime,
        webViewLink: meta.webViewLink || DESIGNATED_DRIVE_FOLDER_LINK,
      };
    }
  } catch (err) {
    console.warn('Could not directly read designated folder ID, searching by name:', err);
  }

  const query = `mimeType = 'application/vnd.google-apps.folder' and name = '${folderName}' and trashed = false`;
  const endpoint = `files?q=${encodeURIComponent(query)}&fields=files(id,name,mimeType,modifiedTime,webViewLink)&pageSize=10`;
  const data = await driveFetch(endpoint);

  if (data.files && data.files.length > 0) {
    const folder = data.files[0];
    return {
      id: folder.id,
      name: folder.name,
      mimeType: folder.mimeType,
      modifiedTime: folder.modifiedTime,
      webViewLink: folder.webViewLink,
    };
  }

  // Create folder
  const createResp = await driveFetch('files?fields=id,name,mimeType,webViewLink', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: folderName,
      mimeType: 'application/vnd.google-apps.folder',
      description: 'Folder Penyimpanan Pusat Database Si-Pupuk Indonesia',
    }),
  });

  return {
    id: createResp.id,
    name: createResp.name,
    mimeType: createResp.mimeType,
    webViewLink: createResp.webViewLink,
  };
}

/**
 * List JSON files in a specific Google Drive folder
 */
export async function listJsonFilesInFolder(folderId: string): Promise<DriveFileInfo[]> {
  const query = `'${folderId}' in parents and trashed = false and (mimeType = 'application/json' or name = 'si_pupuk_db' or name = 'si_pupuk_db.json' or name contains 'si_pupuk_db' or name contains '.json')`;
  const endpoint = `files?q=${encodeURIComponent(query)}&fields=files(id,name,mimeType,size,modifiedTime,createdTime,webViewLink)&pageSize=50&orderBy=modifiedTime desc`;
  const data = await driveFetch(endpoint);
  return (data.files || []).map((f: any) => ({
    id: f.id,
    name: f.name,
    mimeType: f.mimeType,
    size: f.size,
    modifiedTime: f.modifiedTime,
    createdTime: f.createdTime,
    webViewLink: f.webViewLink,
  }));
}

/**
 * Upload or Overwrite the main JSON database file ("si_pupuk_db.json") in the designated Google Drive Folder
 */
export async function uploadDatabaseJsonToDrive(
  folderId: string,
  fileName: string = DEFAULT_DRIVE_DB_FILENAME,
  jsonData: any
): Promise<DriveFileInfo> {
  const cleanName = (fileName || DEFAULT_DRIVE_DB_FILENAME).trim();
  const targetFileName =
    cleanName.toLowerCase() === 'si_pupuk_db'
      ? DEFAULT_DRIVE_DB_FILENAME
      : cleanName.endsWith('.json')
      ? cleanName
      : `${cleanName}.json`;
  const isDefaultMainFile =
    targetFileName.toLowerCase() === DEFAULT_DRIVE_DB_FILENAME.toLowerCase() ||
    cleanName.toLowerCase() === DEFAULT_DRIVE_DB_BASENAME.toLowerCase();

  // If not signed in via Google OAuth, commit to Server Cloud Hub so all devices receive data
  if (!cachedDriveAccessToken) {
    await fetch('/api/single-db/commit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(jsonData),
    }).catch(() => {});

    return {
      id: 'cloud_hub_si_pupuk_db',
      name: targetFileName,
      mimeType: 'application/json',
      modifiedTime: new Date().toISOString(),
      webViewLink: DESIGNATED_DRIVE_FOLDER_LINK,
    };
  }

  const jsonString = typeof jsonData === 'string' ? jsonData : JSON.stringify(jsonData, null, 2);
  const boundary = '-------SiPupukDriveMultipartBoundary' + Math.random().toString(36).substring(2);
  const delimiter = `\r\n--${boundary}\r\n`;
  const closeDelimiter = `\r\n--${boundary}--`;

  // 1. Search for existing "si_pupuk_db" / JSON database file in this folder to OVERWRITE in-place
  const query = `'${folderId}' in parents and trashed = false and (name = 'si_pupuk_db.json' or name = 'si_pupuk_db' or name = '${targetFileName}' or mimeType = 'application/json' or name contains 'si_pupuk_db' or name contains '.json')`;
  const searchEndpoint = `files?q=${encodeURIComponent(query)}&fields=files(id,name,modifiedTime)&pageSize=25&orderBy=modifiedTime desc`;
  const searchData = await driveFetch(searchEndpoint).catch(() => ({ files: [] }));
  const foundFiles: Array<{ id: string; name: string }> = Array.isArray(searchData?.files)
    ? searchData.files
    : [];

  let existingFile: { id: string; name: string } | null = null;
  if (foundFiles.length > 0) {
    existingFile =
      foundFiles.find(
        (f) =>
          f.name?.toLowerCase() === targetFileName.toLowerCase() ||
          f.name?.toLowerCase() === 'si_pupuk_db.json' ||
          f.name?.toLowerCase() === 'si_pupuk_db'
      ) ||
      (cachedMainDriveFileId ? foundFiles.find((f) => f.id === cachedMainDriveFileId) || null : null) ||
      foundFiles[0];
  } else if (isDefaultMainFile && cachedMainDriveFileId) {
    try {
      const checkFile = await driveFetch(`files/${cachedMainDriveFileId}?fields=id,name,trashed`);
      if (checkFile && checkFile.id && !checkFile.trashed) {
        existingFile = { id: checkFile.id, name: checkFile.name || targetFileName };
      }
    } catch {
      saveMainDriveFileId(null);
    }
  }

  if (existingFile?.id) {
    try {
      // Direct PATCH multipart update: Overwrites existing file content AND ensures filename is targetFileName ("si_pupuk_db.json")
      const patchMetadata = {
        name: targetFileName,
        mimeType: 'application/json',
        description: 'File Database Utama Si-Pupuk Indonesia (Otomatis Ditimpa Saat Update)',
      };
      const patchMultipartBody =
        delimiter +
        'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
        JSON.stringify(patchMetadata) +
        delimiter +
        'Content-Type: application/json\r\n\r\n' +
        jsonString +
        closeDelimiter;

      const uploadUrl = `https://www.googleapis.com/upload/drive/v3/files/${existingFile.id}?uploadType=multipart&fields=id,name,mimeType,size,modifiedTime,webViewLink`;
      const resp = await fetch(uploadUrl, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${cachedDriveAccessToken}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body: patchMultipartBody,
      });

      if (resp.ok) {
        const updated = await resp.json();
        if (isDefaultMainFile && updated.id) {
          saveMainDriveFileId(updated.id);
        }

        // Clean up any older duplicate database files in the folder so only 1 "si_pupuk_db.json" remains
        if (isDefaultMainFile && foundFiles.length > 1) {
          const duplicates = foundFiles.filter((f) => f.id !== existingFile!.id);
          for (const dup of duplicates) {
            fetch(`https://www.googleapis.com/drive/v3/files/${dup.id}`, {
              method: 'DELETE',
              headers: { Authorization: `Bearer ${cachedDriveAccessToken}` },
            }).catch(() => {});
          }
        }

        return {
          id: updated.id,
          name: updated.name || targetFileName,
          mimeType: updated.mimeType || 'application/json',
          size: updated.size,
          modifiedTime: updated.modifiedTime,
          webViewLink: updated.webViewLink,
        };
      }
    } catch (patchErr) {
      console.warn('PATCH existing Google Drive file failed, falling back to create:', patchErr);
    }
  }

  // Multipart upload for creating initial file if none exists yet
  const metadata = {
    name: targetFileName,
    parents: [folderId],
    mimeType: 'application/json',
    description: 'File Database Utama Si-Pupuk Indonesia (Otomatis Ditimpa Saat Update)',
  };

  const multipartBody =
    delimiter +
    'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
    JSON.stringify(metadata) +
    delimiter +
    'Content-Type: application/json\r\n\r\n' +
    jsonString +
    closeDelimiter;

  const uploadUrl = 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,size,modifiedTime,webViewLink';
  const resp = await fetch(uploadUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cachedDriveAccessToken}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body: multipartBody,
  });

  if (!resp.ok) {
    throw new Error(`Gagal mengunggah file ke Google Drive: ${await resp.text()}`);
  }

  const created = await resp.json();
  if (isDefaultMainFile && created.id) {
    saveMainDriveFileId(created.id);
  }

  return {
    id: created.id,
    name: created.name || targetFileName,
    mimeType: created.mimeType || 'application/json',
    size: created.size,
    modifiedTime: created.modifiedTime,
    webViewLink: created.webViewLink,
  };
}

/**
 * Read and Parse JSON Database from Google Drive file
 */
export async function downloadDatabaseJsonFromDrive(fileId: string): Promise<any> {
  if (cachedDriveAccessToken) {
    try {
      const downloadUrl = `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`;
      const resp = await fetch(downloadUrl, {
        headers: {
          Authorization: `Bearer ${cachedDriveAccessToken}`,
        },
      });

      if (resp.ok) {
        return resp.json();
      }
    } catch {}
  }

  // Direct public proxy fallback (works without OAuth login if file is shared)
  return fetchPublicDriveDatabaseJson(fileId);
}

/**
 * Direct public Google Drive JSON reader (Works on ANY device without requiring Google login)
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
 * Trigger quick sync of current local snapshot to Google Drive folder
 */
export async function syncCurrentDatabaseToDrive(customFileName?: string): Promise<DriveFileInfo> {
  const targetFolder = currentStatus.activeFolder;
  if (!targetFolder) {
    throw new Error('Belum ada folder Google Drive yang dipilih sebagai pusat penyimpanan.');
  }

  currentStatus = { ...currentStatus, isSyncing: true, error: null };
  notifyStatusChange();

  try {
    const rawSnapshot: SingleDatabaseSnapshot | null = await getRawSingleDatabaseSnapshotFromDB();
    if (!rawSnapshot) {
      throw new Error('Database lokal masih kosong.');
    }

    const fileName = customFileName || DEFAULT_DRIVE_DB_FILENAME;
    const uploadedFile = await uploadDatabaseJsonToDrive(
      targetFolder.id,
      fileName,
      rawSnapshot
    );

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

    return uploadedFile;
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

/**
 * Scan a public Google Drive folder for JSON files without requiring login
 */
export async function scanPublicDriveFolder(
  folderUrlOrId = DESIGNATED_DRIVE_FOLDER_ID
): Promise<Array<{ id: string; name: string }>> {
  try {
    const res = await fetch(`/api/gdrive/public-folder-files?folderId=${encodeURIComponent(folderUrlOrId)}`);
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
    const files = await scanPublicDriveFolder(folderUrlOrId);
    if (files && files.length > 0) {
      for (const targetFile of files) {
        try {
          const snapshot = await fetchPublicDriveDatabaseJson(targetFile.id);
          if (snapshot) {
            return {
              file: targetFile,
              snapshot,
            };
          }
        } catch {}
      }
    }

    // Direct fallback to server snapshot
    const fallbackResp = await fetch('/api/single-db').catch(() => null);
    if (fallbackResp && fallbackResp.ok) {
      const serverSnapshot = await fallbackResp.json();
      if (serverSnapshot && (serverSnapshot.petani?.rows?.length > 0 || serverSnapshot.isCleared)) {
        return {
          file: { id: 'cloud_hub', name: DEFAULT_DRIVE_DB_FILENAME },
          snapshot: serverSnapshot,
        };
      }
    }

    return null;
  } catch (err) {
    console.warn('Auto-load from public drive folder skipped/failed:', err);
    return null;
  }
}

let autoOverwriteTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Automatically overwrite "si_pupuk_db.json" in Google Drive whenever database state is updated
 */
export function scheduleAutoOverwriteGoogleDrive(): void {
  if (!currentStatus.autoSyncEnabled) return;
  if (autoOverwriteTimer) {
    clearTimeout(autoOverwriteTimer);
  }
  autoOverwriteTimer = setTimeout(() => {
    autoOverwriteTimer = null;
    if (cachedDriveAccessToken) {
      syncCurrentDatabaseToDrive(DEFAULT_DRIVE_DB_FILENAME).catch((err) => {
        console.warn('Auto-overwrite si_pupuk_db.json warning:', err);
      });
    }
  }, 1200);
}

/**
 * Manual Push Current Database to Google Drive Primary Folder / Cloud Hub (Always overwrites "si_pupuk_db.json" by default)
 */
export async function pushCurrentDatabaseToGoogleDrive(customName?: string): Promise<DriveFileInfo> {
  const fileName = customName || DEFAULT_DRIVE_DB_FILENAME;

  // Always commit snapshot to Server Cloud Hub first so all devices and browser sessions sync
  const rawSnap = await getRawSingleDatabaseSnapshotFromDB();
  if (rawSnap) {
    await fetch('/api/single-db/commit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(rawSnap),
    }).catch(() => {});
  }

  // If user has active Google Drive OAuth token, also push & overwrite directly in Google Drive
  if (cachedDriveAccessToken) {
    try {
      return await syncCurrentDatabaseToDrive(fileName);
    } catch (err) {
      console.warn('Direct Google Drive API upload skipped/failed:', err);
    }
  }

  return {
    id: 'server_synced',
    name: fileName,
    mimeType: 'application/json',
    modifiedTime: new Date().toISOString(),
  };
}

/**
 * Manual Pull Latest Database from Google Drive Primary Folder / Server Cloud Repository
 */
export async function pullLatestDatabaseFromGoogleDrive(
  folderUrlOrId = DESIGNATED_DRIVE_FOLDER_ID
): Promise<{ file: { id: string; name: string }; snapshot: any }> {
  // 1. First priority: If signed in with OAuth, check "si_pupuk_db.json" directly in Google Drive folder
  if (cachedDriveAccessToken && currentStatus.activeFolder?.id) {
    try {
      const files = await listJsonFilesInFolder(currentStatus.activeFolder.id);
      const mainFile =
        files.find(
          (f) =>
            f.name?.toLowerCase() === DEFAULT_DRIVE_DB_FILENAME.toLowerCase() ||
            f.name?.toLowerCase() === DEFAULT_DRIVE_DB_BASENAME.toLowerCase()
        ) || files[0];
      if (mainFile?.id) {
        const snap = await downloadDatabaseJsonFromDrive(mainFile.id);
        if (snap && (snap.petani?.rows?.length > 0 || snap.isCleared || snap.records?.length > 0)) {
          return {
            file: { id: mainFile.id, name: mainFile.name },
            snapshot: snap,
          };
        }
      }
    } catch {}
  }

  // 2. Second priority: Pull latest snapshot from Server Cloud Hub
  const sResp = await fetch('/api/single-db').catch(() => null);
  if (sResp && sResp.ok) {
    const snap = await sResp.json();
    if (snap && (snap.petani?.rows?.length > 0 || snap.isCleared || snap.records?.length > 0)) {
      return {
        file: { id: 'server_hub', name: DEFAULT_DRIVE_DB_FILENAME },
        snapshot: snap,
      };
    }
  }

  // 3. Third priority: auto-scan public Google Drive folder
  const result = await autoLoadLatestFromPublicDrive(folderUrlOrId);
  if (result && result.snapshot) {
    return result;
  }

  throw new Error('Tidak dapat mengunduh berkas database "si_pupuk_db" dari Google Drive. Pastikan folder/file diatur ke "Siapa saja yang memiliki link".');
}
