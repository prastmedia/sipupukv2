import test from 'node:test';
import assert from 'node:assert/strict';
import {
  findAlokasiSKDinasForKecamatan,
  removeAlokasiSKDinasFromList,
  upsertAlokasiSKDinasInList,
} from './skDinasStorage';
import type { AlokasiSKDinas } from './skDinasStorage';

const entry = (overrides: Partial<AlokasiSKDinas> = {}): AlokasiSKDinas => ({
  kabupaten: 'Kabupaten Klaten',
  kecamatan: 'Kecamatan Pedan',
  tahun: 2026,
  urea: 100,
  npk: 200,
  npkFormula: 0,
  organik: 0,
  za: 0,
  ...overrides,
});

test('SK Dinas upsert replaces the same Kabupaten/Kecamatan without duplicating it', () => {
  const first = entry();
  const updated = upsertAlokasiSKDinasInList([first], entry({ urea: 250 }));
  assert.equal(updated.length, 1);
  assert.equal(updated[0].urea, 250);
});

test('SK Dinas manual status is retained when saving a Kecamatan allocation', () => {
  const updated = upsertAlokasiSKDinasInList([], entry({ statusSK: 'Menunggu pengesahan' }));
  assert.equal(updated.length, 1);
  assert.equal(updated[0].statusSK, 'Menunggu pengesahan');
});

test('SK Dinas lookup normalizes Kabupaten and Kecamatan names', () => {
  const found = findAlokasiSKDinasForKecamatan(
    [entry()],
    'Klaten',
    'Pedan',
  );
  assert.equal(found?.urea, 100);
});

test('SK Dinas deletion only removes the selected regional allocation', () => {
  const list = [entry(), entry({ kecamatan: 'Kecamatan Cawas' })];
  const updated = removeAlokasiSKDinasFromList(list, 'Klaten', 'Pedan');
  assert.equal(updated.length, 1);
  assert.equal(updated[0].kecamatan, 'Kecamatan Cawas');
});
