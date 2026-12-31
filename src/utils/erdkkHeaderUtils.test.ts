import assert from 'node:assert/strict';
import test from 'node:test';
import { findNamaPoktanColumnIndex } from './erdkkHeaderUtils';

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
