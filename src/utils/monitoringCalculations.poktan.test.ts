import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getPoktanTransactionBreakdowns,
  createEmptyBreakdown,
  type FarmerMonitoringRow,
  type PoktanDetailBreakdown,
  type MonthlyMonitoringBreakdown,
} from './monitoringCalculations';
import type { TransaksiKartuTani, TransaksiIpubers } from '../types/transaksi';

const allocation = (urea: number) => ({ ...createEmptyBreakdown(), urea, total: urea });

const detail = (namaPoktan: string, kodePoktan: string, urea = 100): PoktanDetailBreakdown => ({
  namaPoktan, kodePoktan, kodeDesa: '3301010001', namaDesa: 'Desa A', desa: 'Desa A',
  gapoktan: '-', komoditasList: [], luasLahanMT1: 0, luasLahanMT2: 0, luasLahanMT3: 0,
  alokasiMT1: allocation(urea), alokasiMT2: createEmptyBreakdown(),
  alokasiMT3: createEmptyBreakdown(), alokasiTahunan: allocation(urea), erdkkRecordCount: 1,
});

const ipTx = (poktan: string, urea: number): TransaksiIpubers => ({
  poktan, urea, npk: 0, za: 0, sp36: 0, organik: 0, organikCair: 0, npkFormula: 0,
} as TransaksiIpubers);

const ktTx = (urea: number): TransaksiKartuTani => ({
  urea, npk: 0, za: 0, sp36: 0, organik: 0, organikCair: 0, npkFormula: 0,
} as TransaksiKartuTani);

const makeRow = (
  details: PoktanDetailBreakdown[],
  ktTransactions: TransaksiKartuTani[] = [],
  ipTransactions: TransaksiIpubers[] = [],
): FarmerMonitoringRow => ({
  poktanDetails: details,
  monthlyBreakdowns: [{
    bulan: 'Januari', musimTanam: 'MT1', kt: createEmptyBreakdown(), ip: createEmptyBreakdown(),
    tebus: createEmptyBreakdown(), ktTxCount: ktTransactions.length, ipTxCount: ipTransactions.length,
    ktTransactions, ipTransactions,
  } as MonthlyMonitoringBreakdown],
} as FarmerMonitoringRow);

test('Kartu Tani without Poktan code is distributed across same-kiosk Poktan quota', () => {
  const a = detail('AGUNG REJEKI', '541594');
  const b = detail('TANI MAKMUR', '541595');
  const row = makeRow([a, b], [ktTx(100)]);
  const resultA = getPoktanTransactionBreakdowns(row, a);
  const resultB = getPoktanTransactionBreakdowns(row, b);
  assert.equal(resultA.kt.urea, 50);
  assert.equal(resultB.kt.urea, 50);
  assert.equal(resultA.ip.urea + resultB.ip.urea, 0);
});

test('i-Pubers Poktan code narrows allocation to the matching e-RDKK Poktan', () => {
  const a = detail('AGUNG REJEKI', '541594');
  const b = detail('TANI MAKMUR', '541595');
  const row = makeRow([a, b], [], [ipTx('541595', 80)]);
  const resultA = getPoktanTransactionBreakdowns(row, a);
  const resultB = getPoktanTransactionBreakdowns(row, b);
  assert.equal(resultA.ip.urea, 0);
  assert.equal(resultB.ip.urea, 80);
});

test('unmatched i-Pubers code falls back to NIK-kiosk Poktan quota allocation', () => {
  const a = detail('AGUNG REJEKI', '541594');
  const b = detail('TANI MAKMUR', '541595');
  const row = makeRow([a, b], [], [ipTx('999999', 100)]);
  const resultA = getPoktanTransactionBreakdowns(row, a);
  const resultB = getPoktanTransactionBreakdowns(row, b);
  assert.equal(resultA.ip.urea, 50);
  assert.equal(resultB.ip.urea, 50);
});
