import assert from 'node:assert/strict';
import test from 'node:test';
import { findNamaPoktanColumnIndex, findKodePoktanColumnIndex } from './erdkkHeaderUtils';

test('prefers explicit Nama Kelompok Tani over an earlier generic Poktan identifier column', () => {
  const headers = ['Kode Desa', 'Poktan', 'Nama Kelompok Tani', 'Nama Petani', 'NIK'];
  assert.equal(findNamaPoktanColumnIndex(headers), 2);
});

test('ignores Kode Poktan and ID Poktan columns when finding the display name', () => {
  const headers = ['Kode Poktan', 'ID Poktan', 'Nama Poktan', 'Nama Petani'];
  assert.equal(findNamaPoktanColumnIndex(headers), 2);
});

test('uses generic Poktan only when no explicit name column exists', () => {
  const headers = ['Kode Poktan', 'Poktan', 'Nama Petani'];
  assert.equal(findNamaPoktanColumnIndex(headers), 1);
});

test('returns -1 rather than treating a code column as a Poktan name', () => {
  const headers = ['Kode Poktan', 'ID Poktan', 'Nama Petani'];
  assert.equal(findNamaPoktanColumnIndex(headers), -1);
});

test('detects e-RDKK Poktan ID separately from its display name', () => {
  const headers = ['Nama Poktan', 'ID Poktan', 'Nama Petani'];
  assert.equal(findNamaPoktanColumnIndex(headers), 0);
  assert.equal(findKodePoktanColumnIndex(headers), 1);
});

test('detects Kode Poktan without confusing it with Nama Poktan', () => {
  const headers = ['Kode Poktan', 'Nama Kelompok Tani', 'NIK'];
  assert.equal(findKodePoktanColumnIndex(headers), 0);
  assert.equal(findNamaPoktanColumnIndex(headers), 1);
});
