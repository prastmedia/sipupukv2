import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  getFirestore,
  collection,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot,
  getDocs,
  writeBatch
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { PetaniRecord, UserAccount } from '../types/fertilizer';
import { RegisteredWilayah } from './wilayahUtils';
import { RegisteredDesa } from './desaUtils';
import { TransaksiKartuTani, TransaksiIpubers } from '../types/transaksi';
import { getDeletedUsernames } from './auth';

// Initialize Firebase
const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
  };
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
}

// Helper: Commit batch operations safely in chunks (Firestore limit is 500)
async function commitBatchInChunks<T>(
  items: T[],
  operation: (batch: ReturnType<typeof writeBatch>, item: T) => void,
  chunkSize = 400
): Promise<void> {
  if (items.length === 0) return;
  for (let i = 0; i < items.length; i += chunkSize) {
    const chunk = items.slice(i, i + chunkSize);
    const batch = writeBatch(db);
    for (const item of chunk) {
      operation(batch, item);
    }
    await batch.commit();
  }
}

// ==================== PETANI RECORDS (MASTER DATA) ====================
const PETANI_COLLECTION = 'petani_records';

export async function testDatabaseConnection(): Promise<boolean> {
  try {
    await getDocs(collection(db, USERS_COLLECTION));
    console.log('Realtime Firestore database connection healthy and verified.');
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, USERS_COLLECTION);
    return false;
  }
}

export function subscribePetaniRecords(onData: (records: PetaniRecord[]) => void): () => void {
  const colRef = collection(db, PETANI_COLLECTION);
  const unsubscribe = onSnapshot(
    colRef,
    (snapshot) => {
      const items: PetaniRecord[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as PetaniRecord;
        if (data && data.id) {
          items.push(data);
        }
      });
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, PETANI_COLLECTION);
    }
  );
  return unsubscribe;
}

export async function savePetaniRecordsBatch(records: PetaniRecord[]): Promise<void> {
  try {
    const validRecords = records.filter((r) => r && r.id);
    await commitBatchInChunks(validRecords, (batch, record) => {
      const docRef = doc(db, PETANI_COLLECTION, record.id);
      batch.set(docRef, record);
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, PETANI_COLLECTION);
  }
}

export async function saveSinglePetaniRecord(record: PetaniRecord): Promise<void> {
  try {
    const docRef = doc(db, PETANI_COLLECTION, record.id);
    await setDoc(docRef, record);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${PETANI_COLLECTION}/${record.id}`);
  }
}

export async function deletePetaniRecordDoc(id: string): Promise<void> {
  try {
    const docRef = doc(db, PETANI_COLLECTION, id);
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${PETANI_COLLECTION}/${id}`);
  }
}

export async function clearPetaniRecordsCollection(existingRecords: PetaniRecord[]): Promise<void> {
  try {
    const validRecords = existingRecords.filter((r) => r && r.id);
    await commitBatchInChunks(validRecords, (batch, record) => {
      batch.delete(doc(db, PETANI_COLLECTION, record.id));
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, PETANI_COLLECTION);
  }
}

export async function clearPetaniRecordsByKabupaten(kabupaten: string): Promise<void> {
  try {
    const q = collection(db, PETANI_COLLECTION);
    const snapshot = await getDocs(q);
    const docsToDelete = snapshot.docs.filter((docSnap) => {
      const data = docSnap.data();
      return (data?.kabupaten || '').trim().toLowerCase() === kabupaten.trim().toLowerCase();
    });
    await commitBatchInChunks(docsToDelete, (batch, docSnap) => {
      batch.delete(docSnap.ref);
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${PETANI_COLLECTION}?kabupaten=${kabupaten}`);
  }
}

// ==================== REGISTERED WILAYAH ====================
const WILAYAH_COLLECTION = 'registered_wilayah';

export function subscribeWilayahList(onData: (wilayah: RegisteredWilayah[]) => void): () => void {
  const colRef = collection(db, WILAYAH_COLLECTION);
  const unsubscribe = onSnapshot(
    colRef,
    (snapshot) => {
      const items: RegisteredWilayah[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as RegisteredWilayah;
        if (data && data.namaKabupaten && data.namaKecamatan) {
          items.push(data);
        }
      });
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, WILAYAH_COLLECTION);
    }
  );
  return unsubscribe;
}

export async function saveWilayahListFirestore(list: RegisteredWilayah[]): Promise<void> {
  try {
    const batch = writeBatch(db);
    // Clear / overwrite
    const snapshot = await getDocs(collection(db, WILAYAH_COLLECTION));
    snapshot.forEach((d) => batch.delete(d.ref));

    for (const w of list) {
      const docId = `${w.namaKabupaten}_${w.namaKecamatan}`.replace(/[^a-zA-Z0-9_]/g, '_');
      const docRef = doc(db, WILAYAH_COLLECTION, docId);
      batch.set(docRef, w);
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, WILAYAH_COLLECTION);
  }
}

// ==================== REGISTERED DESA ====================
const DESA_COLLECTION = 'registered_desa';

export function subscribeDesaList(onData: (desaList: RegisteredDesa[]) => void): () => void {
  const colRef = collection(db, DESA_COLLECTION);
  const unsubscribe = onSnapshot(
    colRef,
    (snapshot) => {
      const items: RegisteredDesa[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as RegisteredDesa;
        if (data && data.kodeDesa && data.namaDesa) {
          items.push(data);
        }
      });
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, DESA_COLLECTION);
    }
  );
  return unsubscribe;
}

export async function saveDesaListFirestore(list: RegisteredDesa[]): Promise<void> {
  try {
    const validList = list.filter((d) => d && d.kodeDesa && d.namaDesa);
    const snapshot = await getDocs(collection(db, DESA_COLLECTION));
    const batch = writeBatch(db);
    snapshot.forEach((d) => batch.delete(d.ref));
    await batch.commit();

    await commitBatchInChunks(validList, (b, item) => {
      const docId = item.id || `desa_${item.namaKabupaten}_${item.namaKecamatan}_${item.kodeDesa}`.replace(/[^a-zA-Z0-9_]/g, '_');
      const docRef = doc(db, DESA_COLLECTION, docId);
      b.set(docRef, item);
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, DESA_COLLECTION);
  }
}

export async function clearCollectionFirestore(collectionName: string): Promise<void> {
  try {
    const snapshot = await getDocs(collection(db, collectionName));
    const docs = snapshot.docs;
    await commitBatchInChunks(docs, (b, docSnap) => {
      b.delete(docSnap.ref);
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, collectionName);
  }
}

// ==================== TRANSAKSI KARTU TANI ====================
const KARTU_TANI_COLLECTION = 'transaksi_kartu_tani';

export function subscribeKartuTani(onData: (items: TransaksiKartuTani[]) => void): () => void {
  const colRef = collection(db, KARTU_TANI_COLLECTION);
  const unsubscribe = onSnapshot(
    colRef,
    (snapshot) => {
      const items: TransaksiKartuTani[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as TransaksiKartuTani;
        if (data && data.id) {
          items.push(data);
        }
      });
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, KARTU_TANI_COLLECTION);
    }
  );
  return unsubscribe;
}

export async function saveKartuTaniBatch(items: TransaksiKartuTani[]): Promise<void> {
  try {
    const validItems = items.filter((item) => item && item.id);
    await commitBatchInChunks(validItems, (batch, item) => {
      const docRef = doc(db, KARTU_TANI_COLLECTION, item.id);
      batch.set(docRef, item);
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, KARTU_TANI_COLLECTION);
  }
}

export async function deleteKartuTaniDoc(id: string): Promise<void> {
  try {
    const docRef = doc(db, KARTU_TANI_COLLECTION, id);
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${KARTU_TANI_COLLECTION}/${id}`);
  }
}

// ==================== TRANSAKSI IPUBERS ====================
const IPUBERS_COLLECTION = 'transaksi_ipubers';

export function subscribeIpubers(onData: (items: TransaksiIpubers[]) => void): () => void {
  const colRef = collection(db, IPUBERS_COLLECTION);
  const unsubscribe = onSnapshot(
    colRef,
    (snapshot) => {
      const items: TransaksiIpubers[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as TransaksiIpubers;
        if (data && data.id) {
          items.push(data);
        }
      });
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, IPUBERS_COLLECTION);
    }
  );
  return unsubscribe;
}

export async function saveIpubersBatch(items: TransaksiIpubers[]): Promise<void> {
  try {
    const validItems = items.filter((item) => item && item.id);
    await commitBatchInChunks(validItems, (batch, item) => {
      const docRef = doc(db, IPUBERS_COLLECTION, item.id);
      batch.set(docRef, item);
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, IPUBERS_COLLECTION);
  }
}

export async function deleteIpubersDoc(id: string): Promise<void> {
  try {
    const docRef = doc(db, IPUBERS_COLLECTION, id);
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${IPUBERS_COLLECTION}/${id}`);
  }
}

// ==================== USERS ====================
const USERS_COLLECTION = 'users';

export function subscribeUsers(onData: (users: UserAccount[]) => void): () => void {
  const colRef = collection(db, USERS_COLLECTION);
  const unsubscribe = onSnapshot(
    colRef,
    (snapshot) => {
      const deletedUsernames = getDeletedUsernames();
      const items: UserAccount[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as UserAccount;
        if (
          data &&
          data.id &&
          data.username &&
          !deletedUsernames.includes(data.username.trim().toLowerCase())
        ) {
          items.push(data);
        }
      });
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, USERS_COLLECTION);
    }
  );
  return unsubscribe;
}

export async function deleteUserDoc(userId: string, username?: string): Promise<void> {
  try {
    if (userId) {
      const docRef = doc(db, USERS_COLLECTION, userId);
      await deleteDoc(docRef);
    }
    if (username) {
      const cleanTarget = username.trim().toLowerCase();
      const snapshot = await getDocs(collection(db, USERS_COLLECTION));
      const batch = writeBatch(db);
      let count = 0;
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as UserAccount;
        if (
          data &&
          (data.id === userId || (data.username && data.username.trim().toLowerCase() === cleanTarget))
        ) {
          batch.delete(docSnap.ref);
          count++;
        }
      });
      if (count > 0) {
        await batch.commit();
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${USERS_COLLECTION}/${userId}`);
  }
}

export async function saveUsersBatch(users: UserAccount[]): Promise<void> {
  try {
    const deletedUsernames = getDeletedUsernames();
    const cleanUsers = users.filter(
      (u) => u && u.username && !deletedUsernames.includes(u.username.trim().toLowerCase())
    );

    const snapshot = await getDocs(collection(db, USERS_COLLECTION));
    const activeIds = new Set(cleanUsers.map((u) => u.id));
    const activeUsernames = new Set(cleanUsers.map((u) => u.username.trim().toLowerCase()));

    const batch = writeBatch(db);

    snapshot.forEach((docSnap) => {
      const data = docSnap.data() as UserAccount;
      const dataUsername = data?.username ? data.username.trim().toLowerCase() : '';
      if (
        (dataUsername && deletedUsernames.includes(dataUsername)) ||
        (!activeIds.has(docSnap.id) && !activeUsernames.has(dataUsername))
      ) {
        batch.delete(docSnap.ref);
      }
    });

    for (const u of cleanUsers) {
      if (!u.id) continue;
      const docRef = doc(db, USERS_COLLECTION, u.id);
      batch.set(docRef, u);
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, USERS_COLLECTION);
  }
}

// ==================== ON-DEMAND FETCH METHODS ====================

export async function fetchPetaniRecords(): Promise<PetaniRecord[]> {
  try {
    const snapshot = await getDocs(collection(db, PETANI_COLLECTION));
    const items: PetaniRecord[] = [];
    snapshot.forEach((docSnap) => {
      const data = docSnap.data() as PetaniRecord;
      if (data && data.id) {
        items.push(data);
      }
    });
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, PETANI_COLLECTION);
    return [];
  }
}

export async function fetchWilayahList(): Promise<RegisteredWilayah[]> {
  try {
    const snapshot = await getDocs(collection(db, WILAYAH_COLLECTION));
    const items: RegisteredWilayah[] = [];
    snapshot.forEach((docSnap) => {
      const data = docSnap.data() as RegisteredWilayah;
      if (data && data.namaKabupaten && data.namaKecamatan) {
        items.push(data);
      }
    });
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, WILAYAH_COLLECTION);
    return [];
  }
}

export async function fetchDesaList(): Promise<RegisteredDesa[]> {
  try {
    const snapshot = await getDocs(collection(db, DESA_COLLECTION));
    const items: RegisteredDesa[] = [];
    snapshot.forEach((docSnap) => {
      const data = docSnap.data() as RegisteredDesa;
      if (data && data.kodeDesa && data.namaDesa) {
        items.push(data);
      }
    });
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, DESA_COLLECTION);
    return [];
  }
}

export async function fetchKartuTani(): Promise<TransaksiKartuTani[]> {
  try {
    const snapshot = await getDocs(collection(db, KARTU_TANI_COLLECTION));
    const items: TransaksiKartuTani[] = [];
    snapshot.forEach((docSnap) => {
      const data = docSnap.data() as TransaksiKartuTani;
      if (data && data.id) {
        items.push(data);
      }
    });
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, KARTU_TANI_COLLECTION);
    return [];
  }
}

export async function fetchIpubers(): Promise<TransaksiIpubers[]> {
  try {
    const snapshot = await getDocs(collection(db, IPUBERS_COLLECTION));
    const items: TransaksiIpubers[] = [];
    snapshot.forEach((docSnap) => {
      const data = docSnap.data() as TransaksiIpubers;
      if (data && data.id) {
        items.push(data);
      }
    });
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, IPUBERS_COLLECTION);
    return [];
  }
}

export async function fetchUsers(): Promise<UserAccount[]> {
  try {
    const snapshot = await getDocs(collection(db, USERS_COLLECTION));
    const items: UserAccount[] = [];
    snapshot.forEach((docSnap) => {
      const data = docSnap.data() as UserAccount;
      if (data && data.id) {
        items.push(data);
      }
    });
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, USERS_COLLECTION);
    return [];
  }
}
