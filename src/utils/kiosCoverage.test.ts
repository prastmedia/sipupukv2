import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyCoverageTransaction,
  buildInitialKiosCoverage,
  createEmptyKiosCoverageState,
  makeCoverageScopeKey,
  manuallyMoveKiosCoverage,
  mergeInitialKiosCoverage,
} from './kiosCoverage';
import type { PetaniRecord } from '../types/fertilizer';
import type { TransaksiKartuTani } from '../types/transaksi';
import { getKiosIdentityKey, isSameKios } from './kiosUtils';

const farmer = (overrides: Partial<PetaniRecord> = {}): PetaniRecord => ({
  id: 'farmer-1', kabupaten: 'Kabupaten Contoh', kecamatan: 'Kecamatan A',
  namaPenyuluh: '', kodeDesa: '3301010001', kodeKios: 'RT0000012345',
  namaKios: 'Kios Lama', gapoktan: '', namaPoktan: 'Mekar Tani',
  namaPetani: 'Petani Satu', ktp: '3301010101010001', tempatLahir: '',
  tanggalLahir: '', namaIbuKandung: '', alamat: '', subsektor: '',
  komoditasMT1: '', luasLahanMT1: 0, pupukUreaMT1: 100, pupukNpkMT1: 50,
  pupukNpkFormulaMT1: 0, pupukOrganikMT1: 0, pupukZaMT1: 0,
  komoditasMT2: '', luasLahanMT2: 0, pupukUreaMT2: 0, pupukNpkMT2: 0,
  pupukNpkFormulaMT2: 0, pupukOrganikMT2: 0, pupukZaMT2: 0,
  komoditasMT3: '', luasLahanMT3: 0, pupukUreaMT3: 0, pupukNpkMT3: 0,
  pupukNpkFormulaMT3: 0, pupukOrganikMT3: 0, pupukZaMT3: 0,
  ...overrides,
});

const tx = (overrides: Partial<TransaksiKartuTani> = {}): TransaksiKartuTani => ({
  id: 'tx-1', kabupaten: 'Kabupaten Contoh', kecamatan: 'Kecamatan A',
  kodeKios: 'RT0000099999', namaKios: 'Kios Baru', desa: '3301010001',
  kodeDesa: '3301010001', poktan: 'Mekar Tani', nik: '3301010101010001',
  namaPetani: 'Petani Satu', urea: 0, npk: 0, sp36: 0, za: 0,
  npkFormula: 0, organik: 0, organikCair: 0, tglTebus: '2026-01-01',
  tglInput: '2026-01-01', status: 'Menunggu', ...overrides,
});

test('initial coverage differentiates identical Poktan names in different villages', () => {
  const state = buildInitialKiosCoverage([
    farmer(),
    farmer({ id: 'farmer-2', kodeDesa: '3301010002', kodeKios: 'RT0000011111', namaKios: 'Kios Dua' }),
  ]);
  assert.equal(state.assignments.length, 2);
  assert.notEqual(
    makeCoverageScopeKey(state.assignments[0]),
    makeCoverageScopeKey(state.assignments[1]),
  );
});

test('initial conflicting kiosk mapping is not guessed', () => {
  const state = buildInitialKiosCoverage([
    farmer(),
    farmer({ id: 'farmer-2', kodeKios: 'RT0000011111', namaKios: 'Kios Lain' }),
  ]);
  assert.equal(state.assignments.length, 0);
});

test('pending transaction migrates a complete Poktan-village scope and records audit', () => {
  const state = buildInitialKiosCoverage([farmer(), farmer({ id: 'farmer-2', ktp: '3301010101010002' })]);
  const result = applyCoverageTransaction(state, tx(), 'kartu_tani', [
    farmer(), farmer({ id: 'farmer-2', ktp: '3301010101010002' }),
  ], 12345);
  assert.equal(result.migrated, true);
  assert.equal(result.state.assignments[0].namaKios, 'Kios Baru');
  assert.equal(result.state.migrations.length, 1);
  assert.equal(result.state.migrations[0].migratedAt, 12345);
});

test('canceled transaction does not trigger migration', () => {
  const state = buildInitialKiosCoverage([farmer()]);
  const result = applyCoverageTransaction(state, tx({ status: 'Dibatalkan' }), 'kartu_tani', [farmer()]);
  assert.equal(result.migrated, false);
  assert.equal(result.state.assignments[0].namaKios, 'Kios Lama');
  assert.equal(result.state.migrations.length, 0);
});

test('same transaction is idempotent', () => {
  const initial = buildInitialKiosCoverage([farmer()]);
  const first = applyCoverageTransaction(initial, tx(), 'kartu_tani', [farmer()], 10);
  const second = applyCoverageTransaction(first.state, tx(), 'kartu_tani', [farmer()], 20);
  assert.equal(first.migrated, true);
  assert.equal(second.migrated, false);
  assert.equal(second.state.migrations.length, 1);
});

test('new farmer with explicit Poktan and village can be mapped without inventing e-RDKK allocation', () => {
  const result = applyCoverageTransaction(
    createEmptyKiosCoverageState(),
    tx({ nik: '3301010101019999', namaPetani: 'Petani Baru' }),
    'kartu_tani',
    [],
    77,
  );
  assert.equal(result.migrated, true);
  assert.equal(result.state.assignments.length, 1);
  assert.equal(result.state.migrations[0].triggerNik, '3301010101019999');
  assert.equal(result.state.newFarmers.length, 1);
  assert.equal(result.state.newFarmers[0].groupLabel, 'Petani Baru – Belum Terdaftar e-RDKK');
  assert.equal(result.state.newFarmers[0].allocationStatus, 'unknown');
});

test('new farmer without explicit Poktan and village remains unmapped', () => {
  const result = applyCoverageTransaction(
    createEmptyKiosCoverageState(),
    tx({ nik: '3301010101019999', poktan: '', desa: '', kodeDesa: '' }),
    'kartu_tani',
    [],
  );
  assert.equal(result.migrated, false);
  assert.equal(result.state.unmappedTransactions.length, 1);
});

test('manual coverage reassignment is audited and leaves one active assignment', () => {
  const initial = buildInitialKiosCoverage([farmer()]);
  const scopeKey = initial.assignments[0].scopeKey;
  const moved = manuallyMoveKiosCoverage(initial, scopeKey, {
    kodeKios: 'RT0000088888', namaKios: 'Kios Manual',
  }, 99);
  assert.equal(moved.assignments.length, 1);
  assert.equal(moved.assignments[0].namaKios, 'Kios Manual');
  assert.equal(moved.migrations.length, 1);
  assert.equal(moved.migrations[0].transactionType, 'manual');
});

test('NIK registered in another region is not silently classified as a new farmer', () => {
  const registeredElsewhere = farmer({ kabupaten: 'Kabupaten Lain', kecamatan: 'Kecamatan B' });
  const result = applyCoverageTransaction(
    createEmptyKiosCoverageState(),
    tx(),
    'kartu_tani',
    [registeredElsewhere],
  );
  assert.equal(result.migrated, false);
  assert.equal(result.state.newFarmers.length, 0);
  assert.equal(result.state.unmappedTransactions.length, 1);
});

test('non-canceled unverified status is also a migration trigger', () => {
  const result = applyCoverageTransaction(
    buildInitialKiosCoverage([farmer()]),
    tx({ status: 'Belum Diverifikasi' }),
    'kartu_tani',
    [farmer()],
    88,
  );
  assert.equal(result.migrated, true);
});

test('older historical transaction cannot reverse a newer migration', () => {
  const initial = buildInitialKiosCoverage([farmer()]);
  const newer = applyCoverageTransaction(
    initial,
    tx({ id: 'tx-new', tglInput: '2026-02-10', tglTebus: '2026-02-10' }),
    'kartu_tani',
    [farmer()],
    200,
  );
  const older = applyCoverageTransaction(
    newer.state,
    tx({ id: 'tx-old', kodeKios: 'RT0000012345', namaKios: 'Kios Lama', tglInput: '2026-01-10', tglTebus: '2026-01-10' }),
    'kartu_tani',
    [farmer()],
    300,
  );
  assert.equal(older.migrated, false);
  assert.equal(older.state.assignments[0].namaKios, 'Kios Baru');
});

test('e-RDKK reimport adds new scopes but preserves manual moves and migration audit', () => {
  const initial = buildInitialKiosCoverage([farmer()]);
  const moved = manuallyMoveKiosCoverage(initial, initial.assignments[0].scopeKey, {
    kodeKios: 'RT0000088888', namaKios: 'Kios Manual',
  }, 99);
  const merged = mergeInitialKiosCoverage(moved, [
    farmer(),
    farmer({ id: 'farmer-new-scope', kodeDesa: '3301010002', kodeKios: 'RT0000077777', namaKios: 'Kios Tiga' }),
  ]);
  assert.equal(merged.assignments.find(item => item.scopeKey === initial.assignments[0].scopeKey)?.namaKios, 'Kios Manual');
  assert.equal(merged.assignments.length, 2);
  assert.equal(merged.migrations.length, 1);
});

test('new farmer is removed from special group after NIK appears in e-RDKK', () => {
  const newFarmer = applyCoverageTransaction(
    createEmptyKiosCoverageState(),
    tx({ nik: '3301010101019999' }),
    'kartu_tani',
    [],
    77,
  );
  const registered = mergeInitialKiosCoverage(newFarmer.state, [
    farmer({ ktp: '3301010101019999', namaPetani: 'Petani Baru Terdaftar' }),
  ]);
  assert.equal(registered.newFarmers.length, 0);
});

test('kiosk matching ignores kiosk codes and requires matching descriptive names', () => {
  assert.equal(isSameKios('RT0000011111', 'Kios Makmur', 'RT0000099999', 'Kios Makmur'), true);
  assert.equal(isSameKios('RT0000011111', 'Kios Makmur', 'RT0000011111', 'Kios Sejahtera'), false);
  assert.equal(isSameKios('RT0000011111', '', 'RT0000011111', ''), false);
  assert.equal(getKiosIdentityKey('RT0000011111', ''), 'DEFAULT_KIOS');
  assert.equal(
    getKiosIdentityKey('RT0000011111', 'Kios Makmur'),
    getKiosIdentityKey('RT0000099999', 'Kios Makmur'),
  );
});
