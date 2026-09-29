import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  initializeFirestore,
  getFirestore,
  collection,
  doc,
  setDoc,
  getDoc,
  getDocFromServer,
  onSnapshot,
  getDocs,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { PetaniRecord, UserAccount } from '../types/fertilizer';
import {
  RegisteredWilayah,
  isSameKabupaten,
  isSameKecamatan,
  cleanKabupatenKey,
} from './wilayahUtils';
import { RegisteredDesa } from './desaUtils';
import { TransaksiKartuTani, TransaksiIpubers } from '../types/transaksi';
import { getDeletedUsernames, DEFAULT_USERS, deduplicateUsers } from './auth';

// Initialize Firebase with forced long-polling for instant, zero-delay real-time streaming across all browsers/iframes/ISPs
const app = initializeApp(firebaseConfig);
export const db = (() => {
  try {
    return initializeFirestore(
      app,
      {
        experimentalForceLongPolling: true,
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
})();
export const auth = getAuth(app);

export const CLIENT_DEVICE_ID = `dev_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function isQuotaExceededError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  const code = (error as { code?: string })?.code || '';
  return (
    code === 'resource-exhausted' ||
    msg.includes('Quota limit exceeded') ||
    msg.includes('Quota exceeded')
  );
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): void {
  if (isQuotaExceededError(error)) {
    notifySyncStatus(false, false);
    return;
  }
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

function sanitizeSlug(val?: string): string {
  const s = (val || 'umum')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return s.slice(0, 36) || 'umum';
}

// Fast 32-bit FNV-1a hash for O(N) partition change detection without JSON.stringify overhead
function fnv1aHash(str: string, seed = 0x811c9dc5): number {
  let h = seed >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

// ==================== REAL-TIME MODULAR FIRESTORE COLLECTIONS ====================
export const COL_META = 'sipupuk_meta';
export const DOC_META_STATE = 'state';

export const COL_WILAYAH = 'sipupuk_wilayah';
export const DOC_WILAYAH_REGISTRY = 'registry';

export const COL_USERS = 'sipupuk_users';
export const DOC_USERS_ACCOUNTS = 'accounts';

export const COL_PETANI = 'sipupuk_petani';
export const COL_DESA = 'sipupuk_desa';
export const COL_KARTU_TANI = 'sipupuk_kartu_tani';
export const COL_IPUBERS = 'sipupuk_ipubers';

// Legacy collections for automatic one-time migration
const LEGACY_CENTRAL_STORE = 'app_central_store';
const LEGACY_MANIFEST_DOC = 'manifest';
const LEGACY_PETANI_COL = 'petani_records';
const LEGACY_WILAYAH_COL = 'registered_wilayah';
const LEGACY_DESA_COL = 'registered_desa';
const LEGACY_KARTU_TANI_COL = 'transaksi_kartu_tani';
const LEGACY_IPUBERS_COL = 'transaksi_ipubers';
const LEGACY_USERS_COL = 'users';

export interface CloudSyncStatus {
  isSyncing: boolean;
  isConnected: boolean;
  lastSyncedAt?: number;
  progressLabel?: string;
}

let writeQueue: Promise<void> = Promise.resolve();
let activeWriteCount = 0;
let syncStatusListener: ((status: CloudSyncStatus) => void) | null = null;

function notifySyncStatus(
  isSyncing: boolean,
  isConnected = true,
  progressLabel?: string
): void {
  syncStatusListener?.({
    isSyncing,
    isConnected,
    lastSyncedAt: Date.now(),
    progressLabel,
  });
}

function enqueueCloudWrite(task: () => Promise<void>): Promise<void> {
  activeWriteCount++;
  notifySyncStatus(true, true);
  const next = writeQueue
    .catch(() => {})
    .then(async () => {
      try {
        await task();
      } finally {
        activeWriteCount = Math.max(0, activeWriteCount - 1);
        if (activeWriteCount === 0) {
          notifySyncStatus(false, true);
        }
      }
    });
  writeQueue = next;
  return next;
}

export function isCloudWriteInProgress(): boolean {
  return activeWriteCount > 0;
}

/**
 * Validate Connection to Firestore using getDocFromServer as required
 */
export async function testDatabaseConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
    return false;
  }
}

// ==================== NATIVE DICTIONARY + 1-CHAR KEY COMPACT PACKERS ====================
// Uses native Firestore Lists (dict: string[]) and Maps (items: Record<string, string|number>[])
// Reduces document count by 12x-25x (2,000-3,000 rows per doc) & shrinks payload size by ~75%!

class StringDictBuilder {
  public dict: string[] = [];
  private map = new Map<string, number>();

  public add(val?: string): number {
    const s = (val || '').trim();
    const existing = this.map.get(s);
    if (existing !== undefined) return existing;
    const idx = this.dict.length;
    this.dict.push(s);
    this.map.set(s, idx);
    return idx;
  }
}

function getDictStr(dict: string[], val: any, fallback = ''): string {
  if (typeof val === 'number' && val >= 0 && val < dict.length) {
    return dict[val] ?? fallback;
  }
  if (typeof val === 'string') return val;
  return fallback;
}

// 1. Transaksi Kartu Tani Compact Codec (2,500 rows per partition doc)
function packKartuTaniChunk(items: TransaksiKartuTani[]): {
  dict: string[];
  packed: Record<string, string | number>[];
} {
  const sb = new StringDictBuilder();
  const packed: Record<string, string | number>[] = new Array(items.length);

  for (let idx = 0; idx < items.length; idx++) {
    const r = items[idx];
    const row: Record<string, string | number> = {
      i: r.id || `tkt-${idx}`,
      k: sb.add(r.kabupaten),
      c: sb.add(r.kecamatan),
      o: sb.add(r.kodeKios),
      m: sb.add(r.namaKios),
      p: sb.add(r.poktan),
      n: r.nik || '',
      a: r.namaPetani || '',
      b: sb.add(r.bulan),
      e: sb.add(r.tglTebus),
      g: sb.add(r.tglInput),
      s: sb.add(r.status),
    };
    if (r.urea) row.u = r.urea;
    if (r.npk) row.v = r.npk;
    if (r.sp36) row.w = r.sp36;
    if (r.za) row.z = r.za;
    if (r.npkFormula) row.f = r.npkFormula;
    if (r.organik) row.r = r.organik;
    if (r.organikCair) row.l = r.organikCair;
    packed[idx] = row;
  }

  return { dict: sb.dict, packed };
}

function unpackKartuTaniDoc(data: Record<string, any>): TransaksiKartuTani[] {
  const rawItems = Array.isArray(data?.items) ? data.items : [];
  if (data?.v !== 2 || !Array.isArray(data?.dict)) {
    return rawItems as TransaksiKartuTani[];
  }
  const dict: string[] = data.dict;
  const out: TransaksiKartuTani[] = new Array(rawItems.length);
  for (let idx = 0; idx < rawItems.length; idx++) {
    const p = rawItems[idx];
    out[idx] = {
      id: String(p.i || `tkt-${idx}`),
      kabupaten: getDictStr(dict, p.k, 'Kabupaten Karawang'),
      kecamatan: getDictStr(dict, p.c, 'Rawamerta'),
      kodeKios: getDictStr(dict, p.o, ''),
      namaKios: getDictStr(dict, p.m, ''),
      poktan: getDictStr(dict, p.p, '-'),
      nik: String(p.n || ''),
      namaPetani: String(p.a || ''),
      bulan: getDictStr(dict, p.b, 'Maret'),
      urea: Number(p.u) || 0,
      npk: Number(p.v) || 0,
      sp36: Number(p.w) || 0,
      za: Number(p.z) || 0,
      npkFormula: Number(p.f) || 0,
      organik: Number(p.r) || 0,
      organikCair: Number(p.l) || 0,
      tglTebus: getDictStr(dict, p.e, ''),
      tglInput: getDictStr(dict, p.g, ''),
      status: getDictStr(dict, p.s, 'Berhasil'),
    };
  }
  return out;
}

// 2. Transaksi i-Pubers Compact Codec (2,500 rows per partition doc)
function packIpubersChunk(items: TransaksiIpubers[]): {
  dict: string[];
  packed: Record<string, string | number>[];
} {
  const sb = new StringDictBuilder();
  const packed: Record<string, string | number>[] = new Array(items.length);

  for (let idx = 0; idx < items.length; idx++) {
    const r = items[idx];
    const row: Record<string, string | number> = {
      i: r.id || `tip-${idx}`,
      k: sb.add(r.kabupaten),
      c: sb.add(r.kecamatan),
      t: r.noTransaksi || '',
      o: sb.add(r.kodeKios),
      m: sb.add(r.namaKios),
      p: sb.add(r.poktan),
      n: r.nik || '',
      a: r.namaPetani || '',
      d: sb.add(r.komoditas),
      b: sb.add(r.bulan),
      e: sb.add(r.tglTebus),
      g: sb.add(r.tglInput),
      s: sb.add(r.status),
    };
    if (r.urea) row.u = r.urea;
    if (r.npk) row.v = r.npk;
    if (r.sp36) row.w = r.sp36;
    if (r.za) row.z = r.za;
    if (r.npkFormula) row.f = r.npkFormula;
    if (r.organik) row.r = r.organik;
    if (r.organikCair) row.l = r.organikCair;
    packed[idx] = row;
  }

  return { dict: sb.dict, packed };
}

function unpackIpubersDoc(data: Record<string, any>): TransaksiIpubers[] {
  const rawItems = Array.isArray(data?.items) ? data.items : [];
  if (data?.v !== 2 || !Array.isArray(data?.dict)) {
    return rawItems as TransaksiIpubers[];
  }
  const dict: string[] = data.dict;
  const out: TransaksiIpubers[] = new Array(rawItems.length);
  for (let idx = 0; idx < rawItems.length; idx++) {
    const p = rawItems[idx];
    out[idx] = {
      id: String(p.i || `tip-${idx}`),
      kabupaten: getDictStr(dict, p.k, 'Kabupaten Karawang'),
      kecamatan: getDictStr(dict, p.c, 'Rawamerta'),
      noTransaksi: String(p.t || ''),
      kodeKios: getDictStr(dict, p.o, ''),
      namaKios: getDictStr(dict, p.m, ''),
      poktan: getDictStr(dict, p.p, '-'),
      nik: String(p.n || ''),
      namaPetani: String(p.a || ''),
      komoditas: getDictStr(dict, p.d, 'Padi'),
      bulan: getDictStr(dict, p.b, 'Maret'),
      urea: Number(p.u) || 0,
      npk: Number(p.v) || 0,
      sp36: Number(p.w) || 0,
      za: Number(p.z) || 0,
      npkFormula: Number(p.f) || 0,
      organik: Number(p.r) || 0,
      organikCair: Number(p.l) || 0,
      tglTebus: getDictStr(dict, p.e, ''),
      tglInput: getDictStr(dict, p.g, ''),
      status: getDictStr(dict, p.s, 'Tersalurkan'),
    };
  }
  return out;
}

// 3. Master Petani e-RDKK Compact Codec (1,500 rows per partition doc)
function packPetaniChunk(items: PetaniRecord[]): {
  dict: string[];
  packed: Record<string, string | number>[];
} {
  const sb = new StringDictBuilder();
  const packed: Record<string, string | number>[] = new Array(items.length);

  for (let idx = 0; idx < items.length; idx++) {
    const r = items[idx];
    const row: Record<string, string | number> = {
      i: r.id || `p-${idx}`,
      k: sb.add(r.kabupaten),
      c: sb.add(r.kecamatan),
      y: sb.add(r.namaPenyuluh),
      d: sb.add(r.kodeDesa),
      o: sb.add(r.kodeKios),
      m: sb.add(r.namaKios),
      g: sb.add(r.gapoktan),
      p: sb.add(r.namaPoktan),
      a: r.namaPetani || '',
      n: r.ktp || '',
      s: sb.add(r.subsektor),
      k1: sb.add(r.komoditasMT1),
      k2: sb.add(r.komoditasMT2),
      k3: sb.add(r.komoditasMT3),
    };
    if (r.tempatLahir) row.tl = sb.add(r.tempatLahir);
    if (r.tanggalLahir) row.tg = r.tanggalLahir;
    if (r.namaIbuKandung) row.ib = r.namaIbuKandung;
    if (r.alamat) row.al = r.alamat;
    if (r.statusVerifikasi && r.statusVerifikasi !== 'valid') row.sv = sb.add(r.statusVerifikasi);

    if (r.luasLahanMT1) row.l1 = r.luasLahanMT1;
    if (r.pupukUreaMT1) row.u1 = r.pupukUreaMT1;
    if (r.pupukNpkMT1) row.n1 = r.pupukNpkMT1;
    if (r.pupukNpkFormulaMT1) row.f1 = r.pupukNpkFormulaMT1;
    if (r.pupukOrganikMT1) row.r1 = r.pupukOrganikMT1;
    if (r.pupukZaMT1) row.z1 = r.pupukZaMT1;

    if (r.luasLahanMT2) row.l2 = r.luasLahanMT2;
    if (r.pupukUreaMT2) row.u2 = r.pupukUreaMT2;
    if (r.pupukNpkMT2) row.n2 = r.pupukNpkMT2;
    if (r.pupukNpkFormulaMT2) row.f2 = r.pupukNpkFormulaMT2;
    if (r.pupukOrganikMT2) row.r2 = r.pupukOrganikMT2;
    if (r.pupukZaMT2) row.z2 = r.pupukZaMT2;

    if (r.luasLahanMT3) row.l3 = r.luasLahanMT3;
    if (r.pupukUreaMT3) row.u3 = r.pupukUreaMT3;
    if (r.pupukNpkMT3) row.n3 = r.pupukNpkMT3;
    if (r.pupukNpkFormulaMT3) row.f3 = r.pupukNpkFormulaMT3;
    if (r.pupukOrganikMT3) row.r3 = r.pupukOrganikMT3;
    if (r.pupukZaMT3) row.z3 = r.pupukZaMT3;

    packed[idx] = row;
  }

  return { dict: sb.dict, packed };
}

function unpackPetaniDoc(data: Record<string, any>): PetaniRecord[] {
  const rawItems = Array.isArray(data?.items) ? data.items : [];
  if (data?.v !== 2 || !Array.isArray(data?.dict)) {
    return rawItems as PetaniRecord[];
  }
  const dict: string[] = data.dict;
  const out: PetaniRecord[] = new Array(rawItems.length);
  for (let idx = 0; idx < rawItems.length; idx++) {
    const p = rawItems[idx];
    out[idx] = {
      id: String(p.i || `p-${idx}`),
      kabupaten: getDictStr(dict, p.k, ''),
      kecamatan: getDictStr(dict, p.c, ''),
      namaPenyuluh: getDictStr(dict, p.y, 'Penyuluh Wilayah'),
      kodeDesa: getDictStr(dict, p.d, ''),
      kodeKios: getDictStr(dict, p.o, ''),
      namaKios: getDictStr(dict, p.m, ''),
      gapoktan: getDictStr(dict, p.g, ''),
      namaPoktan: getDictStr(dict, p.p, 'Poktan Umum'),
      namaPetani: String(p.a || ''),
      ktp: String(p.n || ''),
      tempatLahir: p.tl !== undefined ? getDictStr(dict, p.tl, '') : '',
      tanggalLahir: String(p.tg || ''),
      namaIbuKandung: String(p.ib || ''),
      alamat: String(p.al || ''),
      subsektor: getDictStr(dict, p.s, 'Tanaman Pangan'),

      komoditasMT1: getDictStr(dict, p.k1, 'Padi'),
      luasLahanMT1: Number(p.l1) || 0,
      pupukUreaMT1: Number(p.u1) || 0,
      pupukNpkMT1: Number(p.n1) || 0,
      pupukNpkFormulaMT1: Number(p.f1) || 0,
      pupukOrganikMT1: Number(p.r1) || 0,
      pupukZaMT1: Number(p.z1) || 0,

      komoditasMT2: getDictStr(dict, p.k2, 'Padi'),
      luasLahanMT2: Number(p.l2) || 0,
      pupukUreaMT2: Number(p.u2) || 0,
      pupukNpkMT2: Number(p.n2) || 0,
      pupukNpkFormulaMT2: Number(p.f2) || 0,
      pupukOrganikMT2: Number(p.r2) || 0,
      pupukZaMT2: Number(p.z2) || 0,

      komoditasMT3: getDictStr(dict, p.k3, ''),
      luasLahanMT3: Number(p.l3) || 0,
      pupukUreaMT3: Number(p.u3) || 0,
      pupukNpkMT3: Number(p.n3) || 0,
      pupukNpkFormulaMT3: Number(p.f3) || 0,
      pupukOrganikMT3: Number(p.r3) || 0,
      pupukZaMT3: Number(p.z3) || 0,

      statusVerifikasi: (p.sv !== undefined ? getDictStr(dict, p.sv, 'valid') : 'valid') as
        | 'valid'
        | 'warning'
        | 'duplicate',
    };
  }
  return out;
}

// 4. Master Desa Compact Codec (3,000 rows per partition doc)
function packDesaChunk(items: RegisteredDesa[]): {
  dict: string[];
  packed: Record<string, string | number>[];
} {
  const sb = new StringDictBuilder();
  const packed: Record<string, string | number>[] = new Array(items.length);
  for (let idx = 0; idx < items.length; idx++) {
    const d = items[idx];
    packed[idx] = {
      i: d.id || `desa_${idx}`,
      k: sb.add(d.namaKabupaten),
      c: sb.add(d.namaKecamatan),
      o: d.kodeDesa || '',
      n: d.namaDesa || '',
    };
  }
  return { dict: sb.dict, packed };
}

function unpackDesaDoc(data: Record<string, any>): RegisteredDesa[] {
  const rawItems = Array.isArray(data?.items) ? data.items : [];
  if (data?.v !== 2 || !Array.isArray(data?.dict)) {
    return rawItems as RegisteredDesa[];
  }
  const dict: string[] = data.dict;
  return rawItems.map((p: any, idx: number) => ({
    id: String(p.i || `desa_${idx}`),
    namaKabupaten: getDictStr(dict, p.k, ''),
    namaKecamatan: getDictStr(dict, p.c, ''),
    kodeDesa: String(p.o || ''),
    namaDesa: String(p.n || ''),
  }));
}

// ==================== PARTITIONED DIFFERENTIAL CLOUD ENGINE ====================

interface PartitionSnapshotEntry<T> {
  docId: string;
  partitionKey: string;
  shardIndex: number;
  checksum: string;
  items: T[];
}

class PartitionedCloudCollection<T> {
  private collectionName: string;
  private maxItemsPerDoc: number;
  private getPartitionKey: (item: T) => string;
  private getItemFingerprint: (item: T) => string;
  private packChunk: (items: T[]) => { dict: string[]; packed: Record<string, string | number>[] };
  private unpackDoc: (data: Record<string, any>) => T[];
  private serverDocs = new Map<string, PartitionSnapshotEntry<T>>();

  constructor(options: {
    collectionName: string;
    maxItemsPerDoc: number;
    getPartitionKey: (item: T) => string;
    getItemFingerprint: (item: T) => string;
    packChunk: (items: T[]) => { dict: string[]; packed: Record<string, string | number>[] };
    unpackDoc: (data: Record<string, any>) => T[];
  }) {
    this.collectionName = options.collectionName;
    this.maxItemsPerDoc = options.maxItemsPerDoc;
    this.getPartitionKey = options.getPartitionKey;
    this.getItemFingerprint = options.getItemFingerprint;
    this.packChunk = options.packChunk;
    this.unpackDoc = options.unpackDoc;
  }

  private computeChunkChecksum(items: T[]): string {
    let h = 0x811c9dc5;
    for (let i = 0; i < items.length; i++) {
      h = fnv1aHash(this.getItemFingerprint(items[i]), h);
    }
    return `${items.length}_${h.toString(16)}`;
  }

  public subscribe(
    onUpdate: (items: T[]) => void,
    onReady?: () => void,
    onError?: (err: unknown) => void
  ): () => void {
    const colRef = collection(db, this.collectionName);
    let firstSnapshot = true;

    return onSnapshot(
      colRef,
      (querySnap) => {
        const sortedDocs = [...querySnap.docs].sort((a, b) => a.id.localeCompare(b.id));
        const nextDocs = new Map<string, PartitionSnapshotEntry<T>>();
        const allItems: T[] = [];

        sortedDocs.forEach((docSnap, idx) => {
          const data = docSnap.data();
          const items = this.unpackDoc(data);
          const shardIndex = typeof data?.shardIndex === 'number' ? data.shardIndex : idx;
          const partitionKey = String(data?.partitionKey || docSnap.id);
          const checksum =
            typeof data?.checksum === 'string'
              ? data.checksum
              : this.computeChunkChecksum(items);

          nextDocs.set(docSnap.id, {
            docId: docSnap.id,
            partitionKey,
            shardIndex,
            checksum,
            items,
          });
          for (let i = 0; i < items.length; i++) {
            allItems.push(items[i]);
          }
        });

        this.serverDocs = nextDocs;

        if (firstSnapshot || !querySnap.metadata.hasPendingWrites) {
          firstSnapshot = false;
          onUpdate(allItems);
          onReady?.();
        }
      },
      (err) => {
        onError?.(err);
      }
    );
  }

  /**
   * Partitioned Differential Sync:
   * 1. Groups records by Partition Key (e.g., Kabupaten + Bulan for transactions, Kabupaten for master data).
   * 2. Splits each partition into high-density chunks (1,500 - 3,000 rows per doc) with FNV-1a checksums.
   * 3. Only writes partition documents whose checksum changed!
   *    Importing 50,000 rows for 1 Kabupaten + Bulan never touches any other Kabupaten or Bulan!
   */
  public async syncItems(rawItems: T[]): Promise<void> {
    const items = Array.isArray(rawItems) ? rawItems : [];

    // 1. Group items by partitionKey
    const partitions = new Map<string, T[]>();
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const pKey = this.getPartitionKey(item);
      let bucket = partitions.get(pKey);
      if (!bucket) {
        bucket = [];
        partitions.set(pKey, bucket);
      }
      bucket.push(item);
    }

    // 2. Build target partition documents and compare checksums with serverDocs
    const ops: {
      type: 'set' | 'delete';
      docId: string;
      partitionKey: string;
      shardIndex: number;
      checksum?: string;
      items?: T[];
    }[] = [];

    const targetDocIds = new Set<string>();
    const sortedPartitionKeys = Array.from(partitions.keys()).sort();

    for (const pKey of sortedPartitionKeys) {
      const pItems = partitions.get(pKey)!;
      const totalChunks = Math.ceil(pItems.length / this.maxItemsPerDoc);

      for (let cIdx = 0; cIdx < totalChunks; cIdx++) {
        const chunkItems = pItems.slice(
          cIdx * this.maxItemsPerDoc,
          (cIdx + 1) * this.maxItemsPerDoc
        );
        const docId = `part_${pKey}_${String(cIdx).padStart(3, '0')}`;
        targetDocIds.add(docId);

        const checksum = this.computeChunkChecksum(chunkItems);
        const existing = this.serverDocs.get(docId);

        if (!existing || existing.checksum !== checksum) {
          ops.push({
            type: 'set',
            docId,
            partitionKey: pKey,
            shardIndex: cIdx,
            checksum,
            items: chunkItems,
          });
        }
      }
    }

    // Delete any obsolete partition docs or legacy shard_ docs
    for (const existingDocId of this.serverDocs.keys()) {
      if (!targetDocIds.has(existingDocId)) {
        ops.push({
          type: 'delete',
          docId: existingDocId,
          partitionKey: '',
          shardIndex: -1,
        });
      }
    }

    if (ops.length === 0) return;

    // 3. Commit in atomic batches (up to 25 partition docs = ~50,000 rows per batch)
    const now = Date.now();
    const batchDocLimit = 25;
    for (let i = 0; i < ops.length; i += batchDocLimit) {
      const slice = ops.slice(i, i + batchDocLimit);
      const batch = writeBatch(db);

      for (const op of slice) {
        const ref = doc(db, this.collectionName, op.docId);
        if (op.type === 'set' && op.items && op.checksum) {
          const { dict, packed } = this.packChunk(op.items);
          batch.set(ref, {
            v: 2,
            partitionKey: op.partitionKey,
            shardIndex: op.shardIndex,
            count: op.items.length,
            checksum: op.checksum,
            dict,
            items: packed,
            updatedAt: now,
            deviceId: CLIENT_DEVICE_ID,
          });
          this.serverDocs.set(op.docId, {
            docId: op.docId,
            partitionKey: op.partitionKey,
            shardIndex: op.shardIndex,
            checksum: op.checksum,
            items: op.items,
          });
        } else if (op.type === 'delete') {
          batch.delete(ref);
          this.serverDocs.delete(op.docId);
        }
      }

      notifySyncStatus(
        true,
        true,
        `Menyinkronkan partisi database (${Math.min(i + slice.length, ops.length)}/${ops.length})...`
      );
      await batch.commit();
    }
  }
}

const petaniShardEngine = new PartitionedCloudCollection<PetaniRecord>({
  collectionName: COL_PETANI,
  maxItemsPerDoc: 1500,
  getPartitionKey: (r) => sanitizeSlug(cleanKabupatenKey(r.kabupaten) || 'umum'),
  getItemFingerprint: (r) =>
    `${r.id}|${r.ktp}|${r.namaPetani}|${r.kabupaten}|${r.kecamatan}|${r.namaPoktan}|${r.kodeKios}|${r.pupukUreaMT1}|${r.pupukNpkMT1}|${r.pupukUreaMT2}|${r.pupukNpkMT2}|${r.pupukUreaMT3}|${r.pupukNpkMT3}`,
  packChunk: packPetaniChunk,
  unpackDoc: unpackPetaniDoc,
});

const desaShardEngine = new PartitionedCloudCollection<RegisteredDesa>({
  collectionName: COL_DESA,
  maxItemsPerDoc: 3000,
  getPartitionKey: (d) => sanitizeSlug(cleanKabupatenKey(d.namaKabupaten) || 'umum'),
  getItemFingerprint: (d) => `${d.id}|${d.namaKabupaten}|${d.namaKecamatan}|${d.kodeDesa}|${d.namaDesa}`,
  packChunk: packDesaChunk,
  unpackDoc: unpackDesaDoc,
});

const kartuTaniShardEngine = new PartitionedCloudCollection<TransaksiKartuTani>({
  collectionName: COL_KARTU_TANI,
  maxItemsPerDoc: 2500,
  getPartitionKey: (r) =>
    `${sanitizeSlug(cleanKabupatenKey(r.kabupaten))}_${sanitizeSlug(r.bulan || 'maret')}`,
  getItemFingerprint: (r) =>
    `${r.id}|${r.nik}|${r.bulan}|${r.tglTebus}|${r.urea}|${r.npk}|${r.sp36}|${r.za}|${r.npkFormula}|${r.organik}|${r.organikCair}|${r.status}`,
  packChunk: packKartuTaniChunk,
  unpackDoc: unpackKartuTaniDoc,
});

const ipubersShardEngine = new PartitionedCloudCollection<TransaksiIpubers>({
  collectionName: COL_IPUBERS,
  maxItemsPerDoc: 2500,
  getPartitionKey: (r) =>
    `${sanitizeSlug(cleanKabupatenKey(r.kabupaten))}_${sanitizeSlug(r.bulan || 'maret')}`,
  getItemFingerprint: (r) =>
    `${r.id}|${r.noTransaksi}|${r.nik}|${r.bulan}|${r.tglTebus}|${r.urea}|${r.npk}|${r.sp36}|${r.za}|${r.npkFormula}|${r.organik}|${r.organikCair}|${r.status}`,
  packChunk: packIpubersChunk,
  unpackDoc: unpackIpubersDoc,
});

// ==================== ATOMIC CLOUD WRITE FUNCTIONS ====================

export async function syncWilayahToCloud(wilayahList: RegisteredWilayah[]): Promise<void> {
  return enqueueCloudWrite(async () => {
    const path = `${COL_WILAYAH}/${DOC_WILAYAH_REGISTRY}`;
    try {
      const cleanWilayah = (wilayahList || []).map((w) => ({
        namaKabupaten: String(w.namaKabupaten || '').trim(),
        namaKecamatan: String(w.namaKecamatan || '').trim(),
      }));
      await setDoc(doc(db, COL_WILAYAH, DOC_WILAYAH_REGISTRY), {
        wilayahList: cleanWilayah,
        updatedAt: Date.now(),
        deviceId: CLIENT_DEVICE_ID,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  });
}

export async function syncUsersToCloud(
  usersList: UserAccount[],
  deletedUsernames: string[] = getDeletedUsernames()
): Promise<void> {
  return enqueueCloudWrite(async () => {
    const path = `${COL_USERS}/${DOC_USERS_ACCOUNTS}`;
    try {
      const cleanUsers = deduplicateUsers(usersList).filter(
        (u) => !deletedUsernames.includes(u.username.trim().toLowerCase())
      );
      await setDoc(doc(db, COL_USERS, DOC_USERS_ACCOUNTS), {
        usersList: cleanUsers,
        deletedUsernames,
        updatedAt: Date.now(),
        deviceId: CLIENT_DEVICE_ID,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  });
}

export async function syncPetaniToCloud(
  records: PetaniRecord[],
  updatedWilayah?: RegisteredWilayah[],
  isCleared = false
): Promise<void> {
  return enqueueCloudWrite(async () => {
    try {
      const tasks: Promise<any>[] = [petaniShardEngine.syncItems(records)];

      if (updatedWilayah) {
        tasks.push(
          setDoc(doc(db, COL_WILAYAH, DOC_WILAYAH_REGISTRY), {
            wilayahList: updatedWilayah.map((w) => ({
              namaKabupaten: String(w.namaKabupaten || '').trim(),
              namaKecamatan: String(w.namaKecamatan || '').trim(),
            })),
            updatedAt: Date.now(),
            deviceId: CLIENT_DEVICE_ID,
          })
        );
      }

      tasks.push(
        setDoc(
          doc(db, COL_META, DOC_META_STATE),
          {
            initialized: true,
            isCleared: isCleared && records.length === 0,
            updatedAt: Date.now(),
            deviceId: CLIENT_DEVICE_ID,
          },
          { merge: true }
        )
      );

      await Promise.all(tasks);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, COL_PETANI);
    }
  });
}

export async function syncDesaToCloud(
  desaList: RegisteredDesa[],
  updatedWilayah?: RegisteredWilayah[]
): Promise<void> {
  return enqueueCloudWrite(async () => {
    try {
      const tasks: Promise<any>[] = [desaShardEngine.syncItems(desaList)];
      if (updatedWilayah) {
        tasks.push(
          setDoc(doc(db, COL_WILAYAH, DOC_WILAYAH_REGISTRY), {
            wilayahList: updatedWilayah.map((w) => ({
              namaKabupaten: String(w.namaKabupaten || '').trim(),
              namaKecamatan: String(w.namaKecamatan || '').trim(),
            })),
            updatedAt: Date.now(),
            deviceId: CLIENT_DEVICE_ID,
          })
        );
      }
      await Promise.all(tasks);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, COL_DESA);
    }
  });
}

export async function syncKartuTaniToCloud(
  records: TransaksiKartuTani[],
  updatedWilayah?: RegisteredWilayah[]
): Promise<void> {
  return enqueueCloudWrite(async () => {
    try {
      const tasks: Promise<any>[] = [kartuTaniShardEngine.syncItems(records)];
      if (updatedWilayah) {
        tasks.push(
          setDoc(doc(db, COL_WILAYAH, DOC_WILAYAH_REGISTRY), {
            wilayahList: updatedWilayah.map((w) => ({
              namaKabupaten: String(w.namaKabupaten || '').trim(),
              namaKecamatan: String(w.namaKecamatan || '').trim(),
            })),
            updatedAt: Date.now(),
            deviceId: CLIENT_DEVICE_ID,
          })
        );
      }
      await Promise.all(tasks);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, COL_KARTU_TANI);
    }
  });
}

export async function syncIpubersToCloud(
  records: TransaksiIpubers[],
  updatedWilayah?: RegisteredWilayah[]
): Promise<void> {
  return enqueueCloudWrite(async () => {
    try {
      const tasks: Promise<any>[] = [ipubersShardEngine.syncItems(records)];
      if (updatedWilayah) {
        tasks.push(
          setDoc(doc(db, COL_WILAYAH, DOC_WILAYAH_REGISTRY), {
            wilayahList: updatedWilayah.map((w) => ({
              namaKabupaten: String(w.namaKabupaten || '').trim(),
              namaKecamatan: String(w.namaKecamatan || '').trim(),
            })),
            updatedAt: Date.now(),
            deviceId: CLIENT_DEVICE_ID,
          })
        );
      }
      await Promise.all(tasks);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, COL_IPUBERS);
    }
  });
}

export async function syncFullStateToCloud(payload: {
  records: PetaniRecord[];
  wilayahList: RegisteredWilayah[];
  desaList: RegisteredDesa[];
  kartuTaniRecords: TransaksiKartuTani[];
  ipubersRecords: TransaksiIpubers[];
  usersList: UserAccount[];
  deletedUsernames?: string[];
  isCleared?: boolean;
}): Promise<void> {
  return enqueueCloudWrite(async () => {
    try {
      const delUsers = payload.deletedUsernames || getDeletedUsernames();
      const cleanUsers = deduplicateUsers(payload.usersList).filter(
        (u) => !delUsers.includes(u.username.trim().toLowerCase())
      );

      await Promise.all([
        petaniShardEngine.syncItems(payload.records),
        desaShardEngine.syncItems(payload.desaList),
        kartuTaniShardEngine.syncItems(payload.kartuTaniRecords),
        ipubersShardEngine.syncItems(payload.ipubersRecords),
        setDoc(doc(db, COL_WILAYAH, DOC_WILAYAH_REGISTRY), {
          wilayahList: (payload.wilayahList || []).map((w) => ({
            namaKabupaten: String(w.namaKabupaten || '').trim(),
            namaKecamatan: String(w.namaKecamatan || '').trim(),
          })),
          updatedAt: Date.now(),
          deviceId: CLIENT_DEVICE_ID,
        }),
        setDoc(doc(db, COL_USERS, DOC_USERS_ACCOUNTS), {
          usersList: cleanUsers,
          deletedUsernames: delUsers,
          updatedAt: Date.now(),
          deviceId: CLIENT_DEVICE_ID,
        }),
        setDoc(doc(db, COL_META, DOC_META_STATE), {
          initialized: true,
          isCleared: Boolean(payload.isCleared),
          updatedAt: Date.now(),
          deviceId: CLIENT_DEVICE_ID,
        }),
      ]);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, COL_META);
    }
  });
}

// ==================== AUTOMATIC MIGRATION FROM LEGACY / CENTRAL STORE ====================

const MIGRATION_DONE_KEY = 'sipupuk_legacy_migrated_v2';

function extractLegacyChunksFromDocs<T>(
  docs: { id: string; data: () => Record<string, any> }[],
  prefix: string
): T[] {
  const matching = docs
    .filter((d) => d.id.startsWith(`${prefix}_chunk_`))
    .sort((a, b) => {
      const idxA = parseInt(a.id.replace(`${prefix}_chunk_`, ''), 10) || 0;
      const idxB = parseInt(b.id.replace(`${prefix}_chunk_`, ''), 10) || 0;
      return idxA - idxB;
    });
  return matching.flatMap((d) => {
    const data = d.data();
    return Array.isArray(data?.items) ? (data.items as T[]) : [];
  });
}

async function migrateFromLegacyIfNeeded(): Promise<void> {
  try {
    if (typeof window !== 'undefined' && localStorage.getItem(MIGRATION_DONE_KEY) === 'true') {
      return;
    }

    const metaRef = doc(db, COL_META, DOC_META_STATE);
    const metaSnap = await getDoc(metaRef);
    if (metaSnap.exists() && metaSnap.data()?.initialized) {
      if (typeof window !== 'undefined') {
        localStorage.setItem(MIGRATION_DONE_KEY, 'true');
      }
      return;
    }

    const centralSnap = await getDocs(collection(db, LEGACY_CENTRAL_STORE)).catch(() => null);
    const centralDocs = centralSnap ? centralSnap.docs : [];
    const manifestDoc = centralDocs.find((d) => d.id === LEGACY_MANIFEST_DOC);
    const manifestData = manifestDoc ? manifestDoc.data() : null;

    const chunkPetani = extractLegacyChunksFromDocs<PetaniRecord>(centralDocs, 'petani');
    const chunkDesa = extractLegacyChunksFromDocs<RegisteredDesa>(centralDocs, 'desa');
    const chunkKt = extractLegacyChunksFromDocs<TransaksiKartuTani>(centralDocs, 'kartu_tani');
    const chunkIp = extractLegacyChunksFromDocs<TransaksiIpubers>(centralDocs, 'ipubers');

    const [
      colPetaniSnap,
      colWilayahSnap,
      colDesaSnap,
      colKtSnap,
      colIpSnap,
      colUsersSnap,
    ] = await Promise.all([
      chunkPetani.length === 0
        ? getDocs(collection(db, LEGACY_PETANI_COL)).catch(() => null)
        : Promise.resolve(null),
      getDocs(collection(db, LEGACY_WILAYAH_COL)).catch(() => null),
      chunkDesa.length === 0
        ? getDocs(collection(db, LEGACY_DESA_COL)).catch(() => null)
        : Promise.resolve(null),
      chunkKt.length === 0
        ? getDocs(collection(db, LEGACY_KARTU_TANI_COL)).catch(() => null)
        : Promise.resolve(null),
      chunkIp.length === 0
        ? getDocs(collection(db, LEGACY_IPUBERS_COL)).catch(() => null)
        : Promise.resolve(null),
      getDocs(collection(db, LEGACY_USERS_COL)).catch(() => null),
    ]);

    const petaniList: PetaniRecord[] =
      chunkPetani.length > 0
        ? chunkPetani
        : colPetaniSnap
        ? colPetaniSnap.docs.map((d) => d.data() as PetaniRecord).filter((r) => r && r.id)
        : [];

    const desaList: RegisteredDesa[] =
      chunkDesa.length > 0
        ? chunkDesa
        : colDesaSnap
        ? colDesaSnap.docs
            .map((d) => d.data() as RegisteredDesa)
            .filter((d) => d && d.kodeDesa && d.namaDesa)
        : [];

    const ktList: TransaksiKartuTani[] =
      chunkKt.length > 0
        ? chunkKt
        : colKtSnap
        ? colKtSnap.docs.map((d) => d.data() as TransaksiKartuTani).filter((r) => r && r.id)
        : [];

    const ipList: TransaksiIpubers[] =
      chunkIp.length > 0
        ? chunkIp
        : colIpSnap
        ? colIpSnap.docs.map((d) => d.data() as TransaksiIpubers).filter((r) => r && r.id)
        : [];

    const mergedWilayah: RegisteredWilayah[] = [];
    const addUniqueWilayah = (w?: RegisteredWilayah) => {
      if (!w || !w.namaKabupaten || !w.namaKecamatan) return;
      const kab = w.namaKabupaten.trim();
      const kec = w.namaKecamatan.trim();
      if (!kab || !kec) return;
      if (
        !mergedWilayah.some(
          (rw) => isSameKabupaten(rw.namaKabupaten, kab) && isSameKecamatan(rw.namaKecamatan, kec)
        )
      ) {
        mergedWilayah.push({ namaKabupaten: kab, namaKecamatan: kec });
      }
    };

    if (Array.isArray(manifestData?.wilayahList)) {
      manifestData.wilayahList.forEach(addUniqueWilayah);
    }
    colWilayahSnap?.docs.forEach((d) => addUniqueWilayah(d.data() as RegisteredWilayah));
    petaniList.forEach((r) => {
      if (r.kabupaten && r.kecamatan) {
        addUniqueWilayah({ namaKabupaten: r.kabupaten, namaKecamatan: r.kecamatan });
      }
    });
    desaList.forEach((d) => {
      if (d.namaKabupaten && d.namaKecamatan) {
        addUniqueWilayah({ namaKabupaten: d.namaKabupaten, namaKecamatan: d.namaKecamatan });
      }
    });

    const delUsers: string[] = Array.isArray(manifestData?.deletedUsernames)
      ? manifestData.deletedUsernames
      : getDeletedUsernames();

    const rawUsers: UserAccount[] = Array.isArray(manifestData?.usersList)
      ? manifestData.usersList
      : colUsersSnap
      ? colUsersSnap.docs.map((d) => d.data() as UserAccount).filter((u) => u && u.username)
      : [];

    const finalUsers = deduplicateUsers([...rawUsers, ...DEFAULT_USERS]).filter(
      (u) => !delUsers.includes(u.username.trim().toLowerCase())
    );

    await syncFullStateToCloud({
      records: petaniList,
      wilayahList: mergedWilayah,
      desaList,
      kartuTaniRecords: ktList,
      ipubersRecords: ipList,
      usersList: finalUsers,
      deletedUsernames: delUsers,
      isCleared: Boolean(manifestData?.isCleared),
    });

    if (typeof window !== 'undefined') {
      localStorage.setItem(MIGRATION_DONE_KEY, 'true');
    }
  } catch (err) {
    if (!isQuotaExceededError(err)) {
      console.warn('Migration check skipped:', err);
    }
    notifySyncStatus(false, false);
  }
}

// ==================== REAL-TIME MULTI-COLLECTION SUBSCRIPTION ====================

export interface CentralStoreCallbacks {
  onPetaniUpdated: (records: PetaniRecord[], isCleared: boolean) => void;
  onWilayahUpdated: (wilayahList: RegisteredWilayah[]) => void;
  onDesaUpdated: (desaList: RegisteredDesa[]) => void;
  onKartuTaniUpdated: (records: TransaksiKartuTani[]) => void;
  onIpubersUpdated: (records: TransaksiIpubers[]) => void;
  onUsersUpdated: (usersList: UserAccount[], deletedUsernames: string[]) => void;
  onSyncStatusChange?: (status: CloudSyncStatus) => void;
}

/**
 * Subscribes simultaneously to all 6 dedicated real-time Firestore collections.
 * Every change made on Device A is immediately streamed to Device B via onSnapshot without delay.
 */
export function subscribeCentralStore(callbacks: CentralStoreCallbacks): () => void {
  syncStatusListener = callbacks.onSyncStatusChange || null;
  notifySyncStatus(true, false);

  let isClearedState = false;
  let readyCount = 0;
  const markStreamReady = () => {
    readyCount++;
    if (readyCount >= 2) {
      notifySyncStatus(isCloudWriteInProgress(), true);
    }
  };

  migrateFromLegacyIfNeeded().catch(() => {});

  // 1. Meta State Listener
  const unsubMeta = onSnapshot(
    doc(db, COL_META, DOC_META_STATE),
    (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        isClearedState = Boolean(data?.isCleared);
      }
      markStreamReady();
    },
    () => {
      notifySyncStatus(false, false);
    }
  );

  // 2. Wilayah Real-Time Listener
  const unsubWilayah = onSnapshot(
    doc(db, COL_WILAYAH, DOC_WILAYAH_REGISTRY),
    (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        if (Array.isArray(data?.wilayahList)) {
          callbacks.onWilayahUpdated(data.wilayahList as RegisteredWilayah[]);
        }
      }
      markStreamReady();
    },
    () => {}
  );

  // 3. Users Real-Time Listener
  const unsubUsers = onSnapshot(
    doc(db, COL_USERS, DOC_USERS_ACCOUNTS),
    (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        const delList = Array.isArray(data?.deletedUsernames)
          ? (data.deletedUsernames as string[])
          : getDeletedUsernames();
        if (Array.isArray(data?.usersList) && data.usersList.length > 0) {
          const cleanUsers = deduplicateUsers(data.usersList as UserAccount[]).filter(
            (u) => !delList.includes(u.username.trim().toLowerCase())
          );
          callbacks.onUsersUpdated(cleanUsers, delList);
        }
      }
      markStreamReady();
    },
    () => {}
  );

  // 4. Master Petani Partitioned Collection Real-Time Listener
  const unsubPetani = petaniShardEngine.subscribe(
    (items) => {
      callbacks.onPetaniUpdated(items, isClearedState && items.length === 0);
      notifySyncStatus(isCloudWriteInProgress(), true);
    },
    markStreamReady
  );

  // 5. Master Desa Partitioned Collection Real-Time Listener
  const unsubDesa = desaShardEngine.subscribe(
    (items) => {
      callbacks.onDesaUpdated(items);
      notifySyncStatus(isCloudWriteInProgress(), true);
    },
    markStreamReady
  );

  // 6. Transaksi Kartu Tani Partitioned Collection Real-Time Listener
  const unsubKartuTani = kartuTaniShardEngine.subscribe(
    (items) => {
      callbacks.onKartuTaniUpdated(items);
      notifySyncStatus(isCloudWriteInProgress(), true);
    },
    markStreamReady
  );

  // 7. Transaksi i-Pubers Partitioned Collection Real-Time Listener
  const unsubIpubers = ipubersShardEngine.subscribe(
    (items) => {
      callbacks.onIpubersUpdated(items);
      notifySyncStatus(isCloudWriteInProgress(), true);
    },
    markStreamReady
  );

  return () => {
    syncStatusListener = null;
    unsubMeta();
    unsubWilayah();
    unsubUsers();
    unsubPetani();
    unsubDesa();
    unsubKartuTani();
    unsubIpubers();
  };
}
