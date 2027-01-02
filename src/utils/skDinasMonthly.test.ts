import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMonthlyKioskAllocation, distributeMonthlyAllocation, getSkRowTotal, normalizeSkMonth, normalizeSkMonthlyRow } from './skDinasMonthly';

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

test('monthly PPTS kiosk breakdown preserves the exact district allocation', () => {
  const rows = buildMonthlyKioskAllocation({
    districtAllocation: 123.456,
    fertilizer: 'UREA',
    records: [
      { kodeKios:'K1', namaKios:'Kios 1', pupukUreaMT1:100, pupukUreaMT2:0, pupukUreaMT3:0 },
      { kodeKios:'K2', namaKios:'Kios 2', pupukUreaMT1:200, pupukUreaMT2:0, pupukUreaMT3:0 },
    ],
  });
  assert.equal(rows.reduce((sum, row) => sum + row.allocation, 0), 123.456);
  assert.ok(rows[1].allocation > rows[0].allocation);
});

test('monthly dashboard apportions F6 to distributor rows with no double counting', async () => {
  const { buildMonthlyDashboard, emptyMonthlyValues } = await import('./skDinasMonthly');
  const months = emptyMonthlyValues();
  months.JAN = 100;
  const base = {
    kabupaten:'Kabupaten Klaten', idDistributor:'D1', distributor:'Distributor 1',
    kodeKec:'331001', kecamatan:'Pedan', jenisPupuk:'UREA', tahun:2027,
    bulan:months, total:100,
  };
  const secondMonths = emptyMonthlyValues();
  secondMonths.JAN = 300;
  const dashboard = buildMonthlyDashboard({
    kabupaten:'Klaten', year:2027,
    skRows:[base, { ...base, id:'r2', idDistributor:'D2', distributor:'Distributor 2', bulan:secondMonths, total:300 }],
    records:[{ kabupaten:'Kabupaten Klaten', kecamatan:'Pedan', pupukUreaMT1:400 }],
    kartuTani:[{
      id:'tx1', kabupaten:'Kabupaten Klaten', kecamatan:'Pedan', kodeKios:'K1',
      namaKios:'Kios 1', nik:'1', namaPetani:'Petani 1', bulan:'Januari',
      urea:40, npk:0, sp36:0, za:0, npkFormula:0, organik:0, organikCair:0,
      tglTebus:'2027-01-10', tglInput:'2027-01-10', status:'Berhasil',
    }],
    ipubers:[],
  });
  const january = dashboard.filter((row) => row.bulan === 'JAN');
  assert.equal(january.length,2);
  assert.equal(january.reduce((sum,row)=>sum+row.alokasiSK,0),400);
  assert.equal(january.reduce((sum,row)=>sum+row.realisasiF6,0),40);
  assert.equal(january.reduce((sum,row)=>sum+row.alokasiErdkk,0),400);
});
