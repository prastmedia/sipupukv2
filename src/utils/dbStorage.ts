/**
 * IndexedDB storage utility for large datasets in SI-PUPUK.
 * Eliminates browser localStorage 5MB quota limitations by using native IndexedDB
 * which supports hundreds of megabytes to gigabytes of data.
 */

import { PetaniRecord } from '../types/fertilizer';
import { TransaksiKartuTani, TransaksiIpubers } from '../types/transaksi';

const DB_NAME = 'si_pupuk_database_v1';
const DB_VERSION = 1;
const STORE_NAME = 'app_state';
const RECORDS_KEY = 'master_petani_records';
const KARTU_TANI_IDB_KEY = 'transaksi_kartu_tani_records';
const IPUBERS_IDB_KEY = 'transaksi_ipubers_records';
const LEGACY_LOCAL_STORAGE_KEY = 'si_pupuk_master_data_v1';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('IndexedDB is not supported in this environment.'));
      return;
    }

    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };

    request.onsuccess = (event) => {
      resolve((event.target as IDBOpenDBRequest).result);
    };

    request.onerror = (event) => {
      reject((event.target as IDBOpenDBRequest).error);
    };
  });
}

/**
 * Save master records to IndexedDB asynchronously.
 */
export async function saveMasterRecordsToDB(records: PetaniRecord[]): Promise<boolean> {
  try {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, 'readwrite');
      const store = transaction.objectStore(STORE_NAME);
      const request = store.put(records, RECORDS_KEY);

      request.onsuccess = () => {
        resolve(true);
      };

      request.onerror = () => {
        console.warn('Failed to save to IndexedDB:', request.error);
        reject(request.error);
      };

      transaction.oncomplete = () => {
        db.close();
      };
    });
  } catch (err) {
    console.error('Error saving records to IndexedDB:', err);
    return false;
  }
}

/**
 * Load master records from IndexedDB (with automatic migration from legacy localStorage).
 */
export async function loadMasterRecordsFromDB(): Promise<PetaniRecord[] | null> {
  try {
    const db = await openDatabase();
    const recordsFromIDB = await new Promise<PetaniRecord[] | null>((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, 'readonly');
      const store = transaction.objectStore(STORE_NAME);
      const request = store.get(RECORDS_KEY);

      request.onsuccess = () => {
        const val = request.result;
        if (Array.isArray(val)) {
          resolve(val);
        } else {
          resolve(null);
        }
      };

      request.onerror = () => {
        reject(request.error);
      };

      transaction.oncomplete = () => {
        db.close();
      };
    });

    if (recordsFromIDB !== null && Array.isArray(recordsFromIDB)) {
      // Clean up legacy localStorage key to permanently free up browser quota
      try {
        if (localStorage.getItem(LEGACY_LOCAL_STORAGE_KEY)) {
          localStorage.removeItem(LEGACY_LOCAL_STORAGE_KEY);
        }
      } catch (_) {}
      return recordsFromIDB;
    }

    // Check legacy localStorage for existing user data if IndexedDB is still empty
    try {
      const legacyData = localStorage.getItem(LEGACY_LOCAL_STORAGE_KEY);
      if (legacyData) {
        const parsed = JSON.parse(legacyData);
        if (Array.isArray(parsed) && parsed.length > 0) {
          // Migrate to IndexedDB immediately
          await saveMasterRecordsToDB(parsed);
          // Free localStorage quota
          localStorage.removeItem(LEGACY_LOCAL_STORAGE_KEY);
          return parsed;
        }
      }
    } catch (e) {
      console.warn('Could not read legacy localStorage', e);
      try {
        localStorage.removeItem(LEGACY_LOCAL_STORAGE_KEY);
      } catch (_) {}
    }

    return null;
  } catch (err) {
    console.warn('IndexedDB read error, checking fallback', err);
    // Fallback: if IndexedDB fails (e.g. private window restriction), try reading legacy
    try {
      const legacy = localStorage.getItem(LEGACY_LOCAL_STORAGE_KEY);
      if (legacy) return JSON.parse(legacy);
    } catch (_) {}
    return null;
  }
}

/**
 * Clear all master records from IndexedDB.
 */
export async function clearMasterRecordsFromDB(): Promise<void> {
  try {
    const db = await openDatabase();
    return new Promise((resolve) => {
      const transaction = db.transaction(STORE_NAME, 'readwrite');
      const store = transaction.objectStore(STORE_NAME);
      store.put([], RECORDS_KEY);

      transaction.oncomplete = () => {
        db.close();
        resolve();
      };
      transaction.onerror = () => {
        resolve();
      };
    });
  } catch (err) {
    console.error('Error clearing IndexedDB records:', err);
  } finally {
    try {
      localStorage.removeItem(LEGACY_LOCAL_STORAGE_KEY);
    } catch (_) {}
  }
}

export async function saveKartuTaniToDB(records: TransaksiKartuTani[]): Promise<boolean> {
  try {
    const db = await openDatabase();
    return new Promise((resolve) => {
      const transaction = db.transaction(STORE_NAME, 'readwrite');
      const store = transaction.objectStore(STORE_NAME);
      store.put(records, KARTU_TANI_IDB_KEY);
      transaction.oncomplete = () => {
        db.close();
        resolve(true);
      };
      transaction.onerror = () => {
        db.close();
        resolve(false);
      };
    });
  } catch {
    return false;
  }
}

export async function loadKartuTaniFromDB(): Promise<TransaksiKartuTani[] | null> {
  try {
    const db = await openDatabase();
    return new Promise((resolve) => {
      const transaction = db.transaction(STORE_NAME, 'readonly');
      const store = transaction.objectStore(STORE_NAME);
      const req = store.get(KARTU_TANI_IDB_KEY);
      req.onsuccess = () => {
        resolve(Array.isArray(req.result) ? req.result : null);
      };
      req.onerror = () => resolve(null);
      transaction.oncomplete = () => db.close();
    });
  } catch {
    return null;
  }
}

export async function saveIpubersToDB(records: TransaksiIpubers[]): Promise<boolean> {
  try {
    const db = await openDatabase();
    return new Promise((resolve) => {
      const transaction = db.transaction(STORE_NAME, 'readwrite');
      const store = transaction.objectStore(STORE_NAME);
      store.put(records, IPUBERS_IDB_KEY);
      transaction.oncomplete = () => {
        db.close();
        resolve(true);
      };
      transaction.onerror = () => {
        db.close();
        resolve(false);
      };
    });
  } catch {
    return false;
  }
}

export async function loadIpubersFromDB(): Promise<TransaksiIpubers[] | null> {
  try {
    const db = await openDatabase();
    return new Promise((resolve) => {
      const transaction = db.transaction(STORE_NAME, 'readonly');
      const store = transaction.objectStore(STORE_NAME);
      const req = store.get(IPUBERS_IDB_KEY);
      req.onsuccess = () => {
        resolve(Array.isArray(req.result) ? req.result : null);
      };
      req.onerror = () => resolve(null);
      transaction.oncomplete = () => db.close();
    });
  } catch {
    return null;
  }
}

