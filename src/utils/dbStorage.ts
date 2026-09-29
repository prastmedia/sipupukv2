import { PetaniRecord, UserAccount } from '../types/fertilizer';
import { TransaksiKartuTani, TransaksiIpubers } from '../types/transaksi';
import { RegisteredWilayah } from './wilayahUtils';
import { RegisteredDesa } from './desaUtils';

// High-capacity IndexedDB configuration (supports 100,000+ to 500,000+ rows without 5MB localStorage limits)
const IDB_NAME = 'si_pupuk_highcap_idb_v2';
const IDB_VERSION = 1;
const STORE_DATASETS = 'datasets';

let memoryMasterRecords: PetaniRecord[] = [];
let memoryKartuTaniRecords: TransaksiKartuTani[] = [];
let memoryIpubersRecords: TransaksiIpubers[] = [];

let idbPromise: Promise<IDBDatabase | null> | null = null;

function openHighCapDB(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !window.indexedDB) {
    return Promise.resolve(null);
  }
  if (idbPromise) return idbPromise;

  idbPromise = new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_DATASETS)) {
          db.createObjectStore(STORE_DATASETS);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return idbPromise;
}

async function idbSet<T>(key: string, value: T): Promise<boolean> {
  const db = await openHighCapDB();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_DATASETS, 'readwrite');
      const store = tx.objectStore(STORE_DATASETS);
      store.put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

async function idbGet<T>(key: string): Promise<T | null> {
  const db = await openHighCapDB();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_DATASETS, 'readonly');
      const store = tx.objectStore(STORE_DATASETS);
      const req = store.get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Purges only obsolete v1 localStorage keys that could hit the 5MB browser quota.
 * Keeps IndexedDB v2 active for high-capacity 100,000+ row persistence.
 */
export function purgeLegacyLocalCaches(): void {
  try {
    const keysToRemove = [
      'si_pupuk_master_records_v1',
      'si_pupuk_master_data_v1',
      'si_pupuk_transaksi_kartu_tani_v1',
      'si_pupuk_transaksi_ipubers_v1',
      'si_pupuk_drive_auto_write_v1',
      'si_pupuk_drive_auto_read_v1',
      'si_pupuk_drive_activity_logs_v1',
      'si_pupuk_drive_folder_id',
      'si_pupuk_drive_file_id',
    ];
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch (_) {}
}

export async function saveMasterRecordsToDB(records: PetaniRecord[]): Promise<boolean> {
  memoryMasterRecords = Array.isArray(records) ? records : [];
  return idbSet('master_records', memoryMasterRecords);
}

export async function loadMasterRecordsFromDB(): Promise<PetaniRecord[] | null> {
  if (memoryMasterRecords.length > 0) return memoryMasterRecords;
  const fromIdb = await idbGet<PetaniRecord[]>('master_records');
  if (Array.isArray(fromIdb) && fromIdb.length > 0) {
    memoryMasterRecords = fromIdb;
    return fromIdb;
  }
  return null;
}

export async function clearMasterRecordsFromDB(): Promise<void> {
  memoryMasterRecords = [];
  await idbSet('master_records', []);
}

export async function saveKartuTaniToDB(records: TransaksiKartuTani[]): Promise<boolean> {
  memoryKartuTaniRecords = Array.isArray(records) ? records : [];
  return idbSet('kartu_tani', memoryKartuTaniRecords);
}

export async function loadKartuTaniFromDB(): Promise<TransaksiKartuTani[] | null> {
  if (memoryKartuTaniRecords.length > 0) return memoryKartuTaniRecords;
  const fromIdb = await idbGet<TransaksiKartuTani[]>('kartu_tani');
  if (Array.isArray(fromIdb) && fromIdb.length > 0) {
    memoryKartuTaniRecords = fromIdb;
    return fromIdb;
  }
  return null;
}

export async function saveIpubersToDB(records: TransaksiIpubers[]): Promise<boolean> {
  memoryIpubersRecords = Array.isArray(records) ? records : [];
  return idbSet('ipubers', memoryIpubersRecords);
}

export async function loadIpubersFromDB(): Promise<TransaksiIpubers[] | null> {
  if (memoryIpubersRecords.length > 0) return memoryIpubersRecords;
  const fromIdb = await idbGet<TransaksiIpubers[]>('ipubers');
  if (Array.isArray(fromIdb) && fromIdb.length > 0) {
    memoryIpubersRecords = fromIdb;
    return fromIdb;
  }
  return null;
}

export async function saveWilayahToDB(list: RegisteredWilayah[]): Promise<boolean> {
  return idbSet('wilayah_list', Array.isArray(list) ? list : []);
}

export async function loadWilayahFromDB(): Promise<RegisteredWilayah[] | null> {
  return idbGet<RegisteredWilayah[]>('wilayah_list');
}

export async function saveDesaToDB(list: RegisteredDesa[]): Promise<boolean> {
  return idbSet('desa_list', Array.isArray(list) ? list : []);
}

export async function loadDesaFromDB(): Promise<RegisteredDesa[] | null> {
  return idbGet<RegisteredDesa[]>('desa_list');
}

export async function saveUsersToDB(list: UserAccount[]): Promise<boolean> {
  return idbSet('users_list', Array.isArray(list) ? list : []);
}

export async function loadUsersFromDB(): Promise<UserAccount[] | null> {
  return idbGet<UserAccount[]>('users_list');
}
