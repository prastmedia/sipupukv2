import test from 'node:test';
import assert from 'node:assert/strict';
import { distributeMonthlyAllocation, getSkRowTotal, normalizeSkMonth, normalizeSkMonthlyRow } from './skDinasMonthly';

test('SK monthly header aliases normalize Indonesian month spellings', () => {
  assert.equal(normalizeSkMonth('JANUARI'), 'JAN');
  assert.equal(normalizeSkMonth('NOP'), 'NOP');
  assert.equal(normalizeSkMonth('Desember'), 'DES');
});

test('monthly row total is sum of all twelve kilogram columns', () => {
  const row = normalizeSkMonthlyRow({
    id: 'klaten:pedan:urea', kabupaten: 'Kabupaten Klaten', idDistributor: 'D01',
    distributor: 'Distributor A', kodeKec: '331012', kecamatan: 'Pedan',
    jenisPupuk: 'Urea', tahun: 2027,
    bulan: { ...Object.fromEntries(['JAN','FEB','MAR','APR','MEI','JUN','JUL','AUG','SEP','OKT','NOP','DES'].map((m) => [m, 10])) },
    total: 999,
  });
  assert.equal(getSkRowTotal(row), 120);
  assert.equal(row.total, 120);
});

test('proportional kiosk allocation reconciles exactly to district monthly quantity', () => {
  const result = distributeMonthlyAllocation(100, [
    { id: 'K1', weight: 1 }, { id: 'K2', weight: 2 }, { id: 'K3', weight: 3 },
  ]);
  assert.equal(result.reduce((sum, item) => sum + item.allocation, 0), 100);
});

test('zero e-RDKK kiosk weights do not receive artificial allocation', () => {
  const result = distributeMonthlyAllocation(50, [
    { id: 'K1', weight: 0 }, { id: 'K2', weight: 0 },
  ]);
  assert.deepEqual(result, [{ id: 'K1', allocation: 0 }, { id: 'K2', allocation: 0 }]);
});
