import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyCoverageTransaction,
  buildInitialKiosCoverage,
  createEmptyKiosCoverageState,
  makeCoverageScopeKey,
} from './kiosCoverage';
import type { PetaniRecord } from '../types/fertilizer';
import type { TransaksiKartuTani } from '../types/transaksi';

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
