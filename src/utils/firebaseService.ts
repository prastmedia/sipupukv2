import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously } from 'firebase/auth';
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
import { TransaksiKartuTani, TransaksiIpubers } from '../types/transaksi';

// Initialize Firebase
const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);

// Authenticate anonymously so security rules (`request.auth != null`) pass seamlessly
signInAnonymously(auth).catch((err) => {
  console.warn('Firebase anonymous auth error:', err);
});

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

// ==================== PETANI RECORDS (MASTER DATA) ====================
const PETANI_COLLECTION = 'petani_records';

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
    // To avoid excessive writes, we batch upsert
    const batch = writeBatch(db);
    // Note: Firestore batch limit is 500 writes. If records are more than 500, we can chunk or write individually.
    for (const record of records) {
      if (!record.id) continue;
      const docRef = doc(db, PETANI_COLLECTION, record.id);
      batch.set(docRef, record);
    }
    await batch.commit();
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
    const batch = writeBatch(db);
    for (const r of existingRecords) {
      if (r.id) {
        batch.delete(doc(db, PETANI_COLLECTION, r.id));
      }
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, PETANI_COLLECTION);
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
    const batch = writeBatch(db);
    for (const item of items) {
      if (!item.id) continue;
      const docRef = doc(db, KARTU_TANI_COLLECTION, item.id);
      batch.set(docRef, item);
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, KARTU_TANI_COLLECTION);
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
    const batch = writeBatch(db);
    for (const item of items) {
      if (!item.id) continue;
      const docRef = doc(db, IPUBERS_COLLECTION, item.id);
      batch.set(docRef, item);
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, IPUBERS_COLLECTION);
  }
}

// ==================== USERS ====================
const USERS_COLLECTION = 'users';

export function subscribeUsers(onData: (users: UserAccount[]) => void): () => void {
  const colRef = collection(db, USERS_COLLECTION);
  const unsubscribe = onSnapshot(
    colRef,
    (snapshot) => {
      const items: UserAccount[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as UserAccount;
        if (data && data.id) {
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

export async function saveUsersBatch(users: UserAccount[]): Promise<void> {
  try {
    const batch = writeBatch(db);
    for (const u of users) {
      if (!u.id) continue;
      const docRef = doc(db, USERS_COLLECTION, u.id);
      batch.set(docRef, u);
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, USERS_COLLECTION);
  }
}
