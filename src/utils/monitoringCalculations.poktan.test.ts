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
import type { PetaniRecord } from '../types/fertilizer';
import { buildKecamatanReferenceMaster, lookupPoktanNameByCode, lookupKiosMaster } from './poktanUtils';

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


test('district reference master keeps kiosk and Poktan codes scoped to their Kecamatan', () => {
  const records = [
    { ktp: '111', kabupaten: 'Klaten', kecamatan: 'Bayat', namaKios: 'JEMBATAN WIRA', kodeKios: 'RT000019456', namaPoktan: 'AGUNG REJEKI', kodePoktan: '1136125', kodeDesa: '3301010001' },
    { ktp: '222', kabupaten: 'Klaten', kecamatan: 'Wedi', namaKios: 'KIOS MAKMUR', kodeKios: 'RT000019457', namaPoktan: 'TANI MAKMUR', kodePoktan: '1136125', kodeDesa: '3301020001' },
  ] as PetaniRecord[];

  const master = buildKecamatanReferenceMaster(records);
  assert.equal(master.length, 2);
  assert.equal(lookupPoktanNameByCode('1136125', records, { kabupaten: 'Klaten', kecamatan: 'Bayat' }), 'AGUNG REJEKI');
  assert.equal(lookupPoktanNameByCode('1136125', records, { kabupaten: 'Klaten', kecamatan: 'Wedi' }), 'TANI MAKMUR');
  assert.equal(lookupKiosMaster(records, { kabupaten: 'Klaten', kecamatan: 'Bayat', kodeKios: 'RT000019456' })?.namaKios, 'JEMBATAN WIRA');
  const sameNameDifferentVillages = [
    { ktp: '333', kabupaten: 'Klaten', kecamatan: 'Bayat', namaKios: 'KIOS A', kodeKios: 'K-1', namaPoktan: 'TANI MAKMUR', kodePoktan: 'P-1', kodeDesa: '3301010001' },
    { ktp: '444', kabupaten: 'Klaten', kecamatan: 'Bayat', namaKios: 'KIOS B', kodeKios: 'K-2', namaPoktan: 'TANI MAKMUR', kodePoktan: 'P-2', kodeDesa: '3301010002' },
  ] as PetaniRecord[];
  const bayatMaster = buildKecamatanReferenceMaster(sameNameDifferentVillages).find(x => x.kecamatan === 'Bayat');
  assert.equal(bayatMaster?.poktan.length, 2);
  assert.equal(lookupPoktanNameByCode('P-1', sameNameDifferentVillages, { kabupaten: 'Klaten', kecamatan: 'Bayat', kodeDesa: '3301010001' }), 'TANI MAKMUR');
  assert.equal(lookupPoktanNameByCode('P-2', sameNameDifferentVillages, { kabupaten: 'Klaten', kecamatan: 'Bayat', kodeDesa: '3301010002' }), 'TANI MAKMUR');
});
