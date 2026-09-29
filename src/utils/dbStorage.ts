import { PetaniRecord } from '../types/fertilizer';
import { TransaksiKartuTani, TransaksiIpubers } from '../types/transaksi';

// Pure in-memory mirrors (Primary database is Firebase Firestore; localStorage/IndexedDB persistence disabled)
let memoryMasterRecords: PetaniRecord[] = [];
let memoryKartuTaniRecords: TransaksiKartuTani[] = [];
let memoryIpubersRecords: TransaksiIpubers[] = [];

/**
 * Purges any legacy localStorage and IndexedDB databases so stale local caches can never interfere with Firebase Firestore.
 */
export function purgeLegacyLocalCaches(): void {
  try {
    const keysToRemove = [
      'si_pupuk_master_records_v1',
      'si_pupuk_master_data_v1',
      'si_pupuk_registered_wilayah_v1',
      'si_pupuk_registered_desa_v1',
      'si_pupuk_transaksi_kartu_tani_v1',
      'si_pupuk_transaksi_ipubers_v1',
      'si_pupuk_users_v1',
      'si_pupuk_session_user_v1',
      'si_pupuk_deleted_usernames_v1',
      'si_pupuk_database_cleared_v1',
      'si_pupuk_central_sync_version_v1',
      'si_pupuk_initial_db_purged_v1',
      'si_pupuk_drive_auto_write_v1',
      'si_pupuk_drive_auto_read_v1',
      'si_pupuk_drive_activity_logs_v1',
      'si_pupuk_drive_folder_id',
      'si_pupuk_drive_file_id',
    ];
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch (_) {}

  try {
    if (typeof window !== 'undefined' && window.indexedDB) {
      window.indexedDB.deleteDatabase('si_pupuk_database_v1');
      window.indexedDB.deleteDatabase('si_pupuk_db');
    }
  } catch (_) {}
}

export async function saveMasterRecordsToDB(records: PetaniRecord[]): Promise<boolean> {
  memoryMasterRecords = Array.isArray(records) ? [...records] : [];
  return true;
}

export async function loadMasterRecordsFromDB(): Promise<PetaniRecord[] | null> {
  return memoryMasterRecords.length > 0 ? [...memoryMasterRecords] : null;
}

export async function clearMasterRecordsFromDB(): Promise<void> {
  memoryMasterRecords = [];
}

export async function saveKartuTaniToDB(records: TransaksiKartuTani[]): Promise<boolean> {
  memoryKartuTaniRecords = Array.isArray(records) ? [...records] : [];
  return true;
}

export async function loadKartuTaniFromDB(): Promise<TransaksiKartuTani[] | null> {
  return memoryKartuTaniRecords.length > 0 ? [...memoryKartuTaniRecords] : null;
}

export async function saveIpubersToDB(records: TransaksiIpubers[]): Promise<boolean> {
  memoryIpubersRecords = Array.isArray(records) ? [...records] : [];
  return true;
}

export async function loadIpubersFromDB(): Promise<TransaksiIpubers[] | null> {
  return memoryIpubersRecords.length > 0 ? [...memoryIpubersRecords] : null;
}
