import type { PetaniRecord } from '../types/fertilizer';
import type { TransaksiIpubers, TransaksiKartuTani } from '../types/transaksi';
import { getResolvedNamaDesa } from './poktanUtils';

export const NEW_FARMER_GROUP = 'Petani Baru – Belum Terdaftar e-RDKK';
export const KIOS_COVERAGE_VERSION = 1;

export type CoverageTransaction = TransaksiKartuTani | TransaksiIpubers;

export interface KiosCoverageScope {
  kabupaten: string;
  kecamatan: string;
  kodeDesa: string;
  desa: string;
  poktan: string;
}

export interface KiosCoverageAssignment extends KiosCoverageScope {
  scopeKey: string;
  kodeKios: string;
  namaKios: string;
  source: 'erdkk' | 'manual' | 'migration';
  updatedAt: number;
}

export interface KiosCoverageMigration {
  id: string;
  idempotencyKey: string;
  scopeKey: string;
  scope: KiosCoverageScope;
  sourceKodeKios: string;
  sourceNamaKios: string;
  destinationKodeKios: string;
  destinationNamaKios: string;
  transactionId: string;
  transactionType: 'kartu_tani' | 'ipubers' | 'manual';
  transactionStatus: string;
  transactionDate: string;
  triggerNik: string;
  migratedAt: number;
}

export interface KiosCoverageState {
  version: number;
  officialKiosks: Array<{ kodeKios: string; namaKios: string }>;
  assignments: KiosCoverageAssignment[];
  migrations: KiosCoverageMigration[];
  unmappedTransactions: Array<{ transactionId: string; reason: string; nik: string }>;
  newFarmers: Array<{
    nik: string; scopeKey: string; namaPetani: string; kabupaten: string; kecamatan: string;
    kodeDesa: string; desa: string; poktan: string; kodeKios: string; namaKios: string;
    groupLabel: string; allocationStatus: 'unknown'; transactionId: string;
  }>;
}

export interface CoverageMigrationResult {
  state: KiosCoverageState;
  migrated: boolean;
  reason?: string;
}

const norm = (value?: string): string =>
  String(value || '').normalize('NFKC').trim().toLocaleUpperCase('id-ID').replace(/\\s+/g, ' ');

const cleanCode = (value?: string): string => norm(value).replace(/[^A-Z0-9]/g, '');

export const makeCoverageScopeKey = (scope: KiosCoverageScope): string =>
  [scope.kabupaten, scope.kecamatan, scope.kodeDesa || scope.desa, scope.poktan]
    .map(norm).join('::');

const sameKios = (a: { kodeKios?: string; namaKios?: string }, b: { kodeKios?: string; namaKios?: string }): boolean => {
  const ac = cleanCode(a.kodeKios);
  const bc = cleanCode(b.kodeKios);
  if (ac && bc) return ac === bc;
  return norm(a.namaKios) !== '' && norm(a.namaKios) === norm(b.namaKios);
};

const resolvedScope = (record: PetaniRecord): KiosCoverageScope => ({
  kabupaten: record.kabupaten || '',
  kecamatan: record.kecamatan || '',
  kodeDesa: record.kodeDesa || '',
  desa: getResolvedNamaDesa(record.kodeDesa, record.kabupaten, record.kecamatan),
  poktan: record.namaPoktan || '',
});

export const createEmptyKiosCoverageState = (): KiosCoverageState => ({
  version: KIOS_COVERAGE_VERSION,
  officialKiosks: [],
  assignments: [],
  migrations: [],
  unmappedTransactions: [],
  newFarmers: [],
});

export const buildInitialKiosCoverage = (records: PetaniRecord[]): KiosCoverageState => {
  const state = createEmptyKiosCoverageState();
  const byScope = new Map<string, KiosCoverageAssignment[]>();
  const kiosks = new Map<string, { kodeKios: string; namaKios: string }>();

  for (const record of records || []) {
    const kodeKios = String(record.kodeKios || '').trim();
    const namaKios = String(record.namaKios || '').trim();
    if (kodeKios || namaKios) {
      const key = cleanCode(kodeKios) || norm(namaKios);
      if (!kiosks.has(key)) kiosks.set(key, { kodeKios, namaKios });
    }
    if (!record.namaPoktan || !record.kodeDesa || !record.kecamatan || !record.kabupaten || !kodeKios || !namaKios) continue;
    const scope = resolvedScope(record);
    const scopeKey = makeCoverageScopeKey(scope);
    const list = byScope.get(scopeKey) || [];
    if (!list.some(item => sameKios(item, { kodeKios, namaKios }))) {
      list.push({ ...scope, scopeKey, kodeKios, namaKios, source: 'erdkk', updatedAt: 0 });
    }
    byScope.set(scopeKey, list);
  }

  state.officialKiosks = [...kiosks.values()];
  // Conflicting e-RDKK kiosk assignments are deliberately omitted, never guessed.
  state.assignments = [...byScope.values()].filter(list => list.length === 1).map(list => list[0]);
  return state;
};

type CoverageRecordIndex = Map<string, PetaniRecord[]>;

const buildCoverageRecordIndex = (records: PetaniRecord[]): CoverageRecordIndex => {
  const index: CoverageRecordIndex = new Map();
  for (const record of records || []) {
    const nik = String(record.ktp || '').replace(/[^0-9]/g, '');
    if (!nik) continue;
    const bucket = index.get(nik);
    if (bucket) bucket.push(record);
    else index.set(nik, [record]);
  }
  return index;
};

const transactionScope = (
  tx: CoverageTransaction,
  records: PetaniRecord[],
  recordIndex?: CoverageRecordIndex,
): { scope?: KiosCoverageScope; reason?: string } => {
  const nik = String(tx.nik || '').replace(/[^0-9]/g, '');
  const txPoktan = norm(tx.poktan);
  const txKodeDesa = norm(tx.kodeDesa);
  const txDesa = norm(tx.desa);
  const candidates = (recordIndex ? recordIndex.get(nik) || [] : records).filter(record => {
    const recordDesaCode = norm(record.kodeDesa);
    const recordDesaName = norm(getResolvedNamaDesa(record.kodeDesa, record.kabupaten, record.kecamatan));
    const villageMatches =
      (!txKodeDesa || recordDesaCode === txKodeDesa) &&
      (!txDesa || recordDesaCode === txDesa || recordDesaName === txDesa);
    return String(record.ktp || '').replace(/[^0-9]/g, '') === nik &&
      norm(record.kabupaten) === norm(tx.kabupaten) &&
      norm(record.kecamatan) === norm(tx.kecamatan) &&
      (!txPoktan || norm(record.namaPoktan) === txPoktan) &&
      villageMatches;
  });
  const unique = new Map<string, KiosCoverageScope>();
  for (const record of candidates) {
    const scope = resolvedScope(record);
    unique.set(makeCoverageScopeKey(scope), scope);
  }
  if (unique.size === 1) return { scope: [...unique.values()][0] };
  if (unique.size > 1) return { reason: 'Identitas Poktan/Desa petani memiliki lebih dari satu cakupan e-RDKK; perlu pemetaan manual.' };
  if (unique.size === 0 && (recordIndex ? recordIndex.has(nik) : records.some(record => String(record.ktp || '').replace(/[^0-9]/g, '') === nik))) {
    return { reason: 'NIK ditemukan pada e-RDKK, tetapi Kabupaten/Kecamatan/Poktan/Desa transaksi tidak cocok. Perlu verifikasi manual.' };
  }

  // For new farmers, only resolve a scope when the transaction explicitly provides Poktan and village.
  if (txPoktan && (txKodeDesa || txDesa)) {
    return { scope: {
      kabupaten: tx.kabupaten || '',
      kecamatan: tx.kecamatan || '',
      kodeDesa: txKodeDesa ? tx.kodeDesa || '' : '',
      desa: txDesa ? tx.desa || '' : tx.kodeDesa || '',
      poktan: tx.poktan || '',
    }};
  }
  return { reason: 'NIK tidak ditemukan di e-RDKK dan transaksi tidak memiliki Poktan serta Desa yang cukup untuk pemetaan.' };
};

export const applyCoverageTransaction = (
  current: KiosCoverageState | null | undefined,
  tx: CoverageTransaction,
  type: 'kartu_tani' | 'ipubers',
  records: PetaniRecord[],
  now = Date.now(),
  recordIndex?: CoverageRecordIndex,
): CoverageMigrationResult => {
  const state: KiosCoverageState = current ? {
    version: KIOS_COVERAGE_VERSION,
    officialKiosks: [...(current.officialKiosks || [])],
    assignments: [...(current.assignments || [])],
    migrations: [...(current.migrations || [])],
    unmappedTransactions: [...(current.unmappedTransactions || [])],
    newFarmers: [...(current.newFarmers || [])],
  } : buildInitialKiosCoverage(records);

  if (norm(tx.status) === 'DIBATALKAN') return { state, migrated: false, reason: 'Transaksi dibatalkan tidak memicu migrasi.' };
  const { scope, reason } = transactionScope(tx, records, recordIndex);
  if (!scope) {
    if (!state.unmappedTransactions.some(item => item.transactionId === tx.id)) {
      state.unmappedTransactions.push({ transactionId: tx.id, reason: reason || 'Cakupan tidak dapat dipastikan.', nik: tx.nik });
    }
    return { state, migrated: false, reason };
  }

  const scopeKey = makeCoverageScopeKey(scope);
  const target = { kodeKios: String(tx.kodeKios || '').trim(), namaKios: String(tx.namaKios || '').trim() };
  if (!target.kodeKios && !target.namaKios) return { state, migrated: false, reason: 'Identitas kios transaksi kosong.' };
  const existing = state.assignments.find(item => item.scopeKey === scopeKey);
  const transactionDate = String(tx.tglInput || tx.tglTebus || '').slice(0, 10);
  const latestMigration = state.migrations.filter(item => item.scopeKey === scopeKey)
    .sort((left, right) => String(right.transactionDate || '').localeCompare(String(left.transactionDate || '')))[0];
  if (latestMigration?.transactionDate && transactionDate && transactionDate < latestMigration.transactionDate) {
    return { state, migrated: false, reason: 'Transaksi lebih lama dari perpindahan cakupan terakhir; riwayat tidak boleh membalik migrasi.' };
  }
  const idempotencyKey = [type, tx.id, scopeKey, cleanCode(target.kodeKios) || norm(target.namaKios)].join('|');
  if (state.migrations.some(item => item.idempotencyKey === idempotencyKey)) return { state, migrated: false, reason: 'Transaksi ini sudah diproses.' };

  if (existing && sameKios(existing, target)) return { state, migrated: false, reason: 'Transaksi menggunakan kios aktif yang sama.' };
  const sourceKodeKios = existing?.kodeKios || '';
  const sourceNamaKios = existing?.namaKios || '';
  const assignment: KiosCoverageAssignment = {
    ...scope, scopeKey, kodeKios: target.kodeKios, namaKios: target.namaKios,
    source: 'migration', updatedAt: now,
  };
  state.assignments = existing
    ? state.assignments.map(item => item.scopeKey === scopeKey ? assignment : item)
    : [...state.assignments, assignment];
  const kioskKey = cleanCode(target.kodeKios) || norm(target.namaKios);
  if (!state.officialKiosks.some(item => (cleanCode(item.kodeKios) || norm(item.namaKios)) === kioskKey)) {
    state.officialKiosks.push(target);
  }
  state.migrations.push({
    id: idempotencyKey, idempotencyKey, scopeKey, scope,
    sourceKodeKios, sourceNamaKios,
    destinationKodeKios: target.kodeKios, destinationNamaKios: target.namaKios,
    transactionId: tx.id, transactionType: type, transactionStatus: tx.status || '',
    transactionDate, triggerNik: tx.nik, migratedAt: now,
  });
  state.unmappedTransactions = state.unmappedTransactions.filter(item => item.transactionId !== tx.id);
  const cleanNik = String(tx.nik || '').replace(/[^0-9]/g, '');
  const isRegistered = recordIndex ? recordIndex.has(cleanNik) : records.some(record => String(record.ktp || '').replace(/[^0-9]/g, '') === cleanNik);
  if (!isRegistered && cleanNik) {
    const existingNewFarmer = state.newFarmers.find(item => item.nik === cleanNik && item.scopeKey === scopeKey);
    const newFarmer = {
      nik: cleanNik, scopeKey, namaPetani: tx.namaPetani || '', kabupaten: scope.kabupaten,
      kecamatan: scope.kecamatan, kodeDesa: scope.kodeDesa, desa: scope.desa,
      poktan: scope.poktan, kodeKios: target.kodeKios, namaKios: target.namaKios,
      groupLabel: NEW_FARMER_GROUP, allocationStatus: 'unknown' as const, transactionId: tx.id,
    };
    if (existingNewFarmer) {
      state.newFarmers = state.newFarmers.map(item => item.nik === cleanNik && item.scopeKey === scopeKey ? newFarmer : item);
    } else {
      state.newFarmers.push(newFarmer);
    }
  }
  return { state, migrated: true };
};

export const manuallyMoveKiosCoverage = (
  current: KiosCoverageState,
  scopeKey: string,
  destination: { kodeKios: string; namaKios: string },
  now = Date.now(),
): KiosCoverageState => {
  const state: KiosCoverageState = {
    ...current,
    officialKiosks: [...current.officialKiosks],
    assignments: [...current.assignments],
    migrations: [...current.migrations],
    unmappedTransactions: [...current.unmappedTransactions],
    newFarmers: [...(current.newFarmers || [])],
  };
  const existing = state.assignments.find(item => item.scopeKey === scopeKey);
  if (!existing || sameKios(existing, destination) || (!destination.kodeKios && !destination.namaKios)) return state;
  const id = `manual|${scopeKey}|${now}|${cleanCode(destination.kodeKios) || norm(destination.namaKios)}`;
  state.assignments = state.assignments.map(item => item.scopeKey === scopeKey
    ? { ...item, kodeKios: destination.kodeKios.trim(), namaKios: destination.namaKios.trim(), source: 'manual', updatedAt: now }
    : item
  );
  const kioskKey = cleanCode(destination.kodeKios) || norm(destination.namaKios);
  if (!state.officialKiosks.some(item => (cleanCode(item.kodeKios) || norm(item.namaKios)) === kioskKey)) {
    state.officialKiosks.push({ kodeKios: destination.kodeKios.trim(), namaKios: destination.namaKios.trim() });
  }
  state.migrations.push({
    id, idempotencyKey: id, scopeKey, scope: existing,
    sourceKodeKios: existing.kodeKios, sourceNamaKios: existing.namaKios,
    destinationKodeKios: destination.kodeKios.trim(), destinationNamaKios: destination.namaKios.trim(),
    transactionId: id, transactionType: 'manual', transactionStatus: 'PERPINDAHAN MANUAL',
    transactionDate: new Date(now).toISOString().slice(0, 10), triggerNik: '', migratedAt: now,
  });
  return state;
};

export const mergeInitialKiosCoverage = (
  current: KiosCoverageState,
  records: PetaniRecord[],
): KiosCoverageState => {
  const initial = buildInitialKiosCoverage(records);
  const existingScopes = new Set(current.assignments.map(item => item.scopeKey));
  const addedAssignments = initial.assignments.filter(item => !existingScopes.has(item.scopeKey));
  const kioskMap = new Map<string, { kodeKios: string; namaKios: string }>();
  [...current.officialKiosks, ...initial.officialKiosks].forEach(item => {
    const key = cleanCode(item.kodeKios) || norm(item.namaKios);
    if (key && !kioskMap.has(key)) kioskMap.set(key, item);
  });
  return {
    ...current,
    officialKiosks: [...kioskMap.values()],
    assignments: [...current.assignments, ...addedAssignments],
    newFarmers: (current.newFarmers || []).filter(item =>
      !records.some(record => String(record.ktp || '').replace(/[^0-9]/g, '') === item.nik)
    ),
  };
};


/** Applies the exact same date/id ordered coverage transitions while yielding between batches. */
export const applyCoverageTransactionsInBatches = async (
  current: KiosCoverageState,
  transactions: Array<{ record: CoverageTransaction; type: 'kartu_tani' | 'ipubers' }>,
  records: PetaniRecord[],
  onProgress?: (processed: number, total: number) => void,
  now = Date.now(),
  batchSize = 250,
): Promise<KiosCoverageState> => {
  const ordered = [...transactions].sort((a, b) => {
    const dateA = String(a.record.tglInput || a.record.tglTebus || '').slice(0, 10);
    const dateB = String(b.record.tglInput || b.record.tglTebus || '').slice(0, 10);
    return dateA.localeCompare(dateB) || String(a.record.id).localeCompare(String(b.record.id));
  });
  const recordIndex = buildCoverageRecordIndex(records);
  let state = current;
  for (let start = 0; start < ordered.length; start += batchSize) {
    const end = Math.min(start + batchSize, ordered.length);
    for (let i = start; i < end; i++) {
      const item = ordered[i];
      state = applyCoverageTransaction(state, item.record, item.type, records, now, recordIndex).state;
    }
    onProgress?.(end, ordered.length);
    if (end < ordered.length) await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
  return state;
};

export const applyCoverageTransactions = (
  current: KiosCoverageState,
  transactions: Array<{ record: CoverageTransaction; type: 'kartu_tani' | 'ipubers' }>,
  records: PetaniRecord[],
  now = Date.now(),
): KiosCoverageState => {
  const ordered = [...transactions].sort((a, b) => {
    const dateA = String(a.record.tglInput || a.record.tglTebus || '').slice(0, 10);
    const dateB = String(b.record.tglInput || b.record.tglTebus || '').slice(0, 10);
    return dateA.localeCompare(dateB) || String(a.record.id).localeCompare(String(b.record.id));
  });
  return ordered.reduce(
    (state, item) => applyCoverageTransaction(state, item.record, item.type, records, now).state,
    current,
  );
};
