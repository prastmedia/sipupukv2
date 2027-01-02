import test from 'node:test';
import assert from 'node:assert/strict';
import { makeCoverageScopeKey } from './kiosCoverage';
import { aggregateMonthlySkRows } from './skDinasStorage';
import { buildMonthlyKioskAllocation, buildMonthlyKioskAnnualAllocation, buildMonthlyDashboard, emptyMonthlyValues, SK_DINAS_MONTHS, distributeMonthlyAllocation, getSkRowTotal, normalizeSkMonth, normalizeSkMonthlyRow } from './skDinasMonthly';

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
    bulan: Object.fromEntries(['JAN','FEB','MAR','APR','MEI','JUN','JUL','AUG','SEP','OKT','NOP','DES'].map((m) => [m, 10])) as ReturnType<typeof emptyMonthlyValues>,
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
    coverageAssignments: [],
    records: [
      { kodeKios:'K1', namaKios:'Kios 1', pupukUreaMT1:100, pupukUreaMT2:0, pupukUreaMT3:0 },
      { kodeKios:'K2', namaKios:'Kios 2', pupukUreaMT1:200, pupukUreaMT2:0, pupukUreaMT3:0 },
    ],
  });
  assert.equal(rows.reduce((sum, row) => sum + row.allocation, 0), 123.456);
  assert.ok(rows[1].allocation > rows[0].allocation);
});

test('annual PPTS allocation uses 4,000 kg steps and reconciles each month to district SK', () => {
  const districtMonthlyAllocations = emptyMonthlyValues();
  districtMonthlyAllocations.JAN = 10000;
  districtMonthlyAllocations.FEB = 12000;
  districtMonthlyAllocations.MAR = 5000;
  districtMonthlyAllocations.DES = 7000;
  const rows = buildMonthlyKioskAnnualAllocation({
    districtMonthlyAllocations,
    fertilizer:'UREA',
    coverageAssignments:[],
    records:[
      { kabupaten:'Klaten', kecamatan:'Pedan', kodeDesa:'1', namaPoktan:'A', kodeKios:'K1', namaKios:'Kios 1', pupukUreaMT1:100 },
      { kabupaten:'Klaten', kecamatan:'Pedan', kodeDesa:'2', namaPoktan:'B', kodeKios:'K2', namaKios:'Kios 2', pupukUreaMT1:200 },
    ],
  });
  assert.equal(rows.length,2);
  for (const row of rows) assert.ok(row.bulan.DES >= 0);
  assert.equal(rows.reduce((sum,row)=>sum+row.bulan.JAN,0),districtMonthlyAllocations.JAN);
  assert.equal(rows.reduce((sum,row)=>sum+row.bulan.FEB,0),districtMonthlyAllocations.FEB);
  assert.equal(rows.reduce((sum,row)=>sum+row.bulan.MAR,0),districtMonthlyAllocations.MAR);
  assert.equal(rows[1].bulan.JAN % 4000,0, 'non-balancing PPTS should use 4,000 kg steps');
  assert.equal(rows[1].bulan.FEB % 4000,0, 'non-balancing PPTS should use 4,000 kg steps');
  assert.equal(rows.reduce((sum,row)=>sum+row.bulan.DES,0),districtMonthlyAllocations.DES);
  const sourceAnnualTotal = SK_DINAS_MONTHS.reduce((sum,month)=>sum+districtMonthlyAllocations[month],0);
  const kioskAnnualTotal = rows.reduce((sum,row)=>sum+SK_DINAS_MONTHS.reduce((rowSum,month)=>rowSum+row.bulan[month],0),0);
  assert.equal(kioskAnnualTotal,sourceAnnualTotal);
});

test('PPTS with the smallest weighted share absorbs rounding remainder while others use 4,000 kg steps', () => {
  const districtMonthlyAllocations = emptyMonthlyValues();
  districtMonthlyAllocations.JAN = 24443;
  const rows = buildMonthlyKioskAnnualAllocation({
    districtMonthlyAllocations,
    fertilizer:'UREA',
    coverageAssignments:[],
    records:[
      { kabupaten:'Klaten', kecamatan:'Wonosari', kodeDesa:'1', namaPoktan:'A', kodeKios:'K1', namaKios:'Kios 1', pupukUreaMT1:18269 },
      { kabupaten:'Klaten', kecamatan:'Wonosari', kodeDesa:'2', namaPoktan:'B', kodeKios:'K2', namaKios:'Kios 2', pupukUreaMT1:2044 },
      { kabupaten:'Klaten', kecamatan:'Wonosari', kodeDesa:'3', namaPoktan:'C', kodeKios:'K3', namaKios:'Kios 3', pupukUreaMT1:4130 },
    ],
  });
  const byCode = new Map(rows.map((row) => [row.kodeKios, row]));
  assert.equal(byCode.get('K1')?.bulan.JAN, 20000, 'nearest 4,000 kg step may round up');
  assert.equal(byCode.get('K3')?.bulan.JAN, 4000);
  assert.equal(byCode.get('K2')?.bulan.JAN, 443, 'smallest PPTS must absorb the remainder after nearest rounding');
  assert.equal(rows.reduce((sum,row)=>sum+row.bulan.JAN,0),districtMonthlyAllocations.JAN);
});

test('small monthly PPTS shares fall back to 2,000 kg, 1,000 kg, or original amount', () => {
  const districtMonthlyAllocations = emptyMonthlyValues();
  districtMonthlyAllocations.JAN = 6000;
  districtMonthlyAllocations.DES = 1000;
  const rows = buildMonthlyKioskAnnualAllocation({
    districtMonthlyAllocations,
    fertilizer:'UREA',
    coverageAssignments:[],
    records:[
      { kabupaten:'Klaten', kecamatan:'Pedan', kodeDesa:'1', namaPoktan:'A', kodeKios:'K1', namaKios:'Kios 1', pupukUreaMT1:100 },
      { kabupaten:'Klaten', kecamatan:'Pedan', kodeDesa:'2', namaPoktan:'B', kodeKios:'K2', namaKios:'Kios 2', pupukUreaMT1:200 },
      { kabupaten:'Klaten', kecamatan:'Pedan', kodeDesa:'3', namaPoktan:'C', kodeKios:'K3', namaKios:'Kios 3', pupukUreaMT1:300 },
    ],
  });
  assert.equal(rows.reduce((sum,row)=>sum+row.bulan.JAN,0),6000);
  assert.ok(rows.every(row=>row.bulan.DES>=0));
  assert.equal(rows.reduce((sum,row)=>sum+row.bulan.DES,0),1000);
});

test('annual PPTS allocation follows active coverage and reconciles each district annual total', () => {
  const scope = { kabupaten:'Klaten', kecamatan:'Pedan', kodeDesa:'33100101', desa:'Desa A', poktan:'Poktan A' };
  const scopeKey = makeCoverageScopeKey(scope);
  const districtMonthlyAllocations = emptyMonthlyValues();
  districtMonthlyAllocations.JAN = 100.75;
  districtMonthlyAllocations.DES = 20.25;
  const rows = buildMonthlyKioskAnnualAllocation({
    districtMonthlyAllocations,
    fertilizer:'UREA',
    coverageAssignments:[{ ...scope, scopeKey, kodeKios:'KIOS-AKTIF', namaKios:'Kios Aktif', source:'manual', updatedAt:1 }],
    records:[
      { kabupaten:'Klaten', kecamatan:'Pedan', kodeDesa:'33100101', namaPoktan:'Poktan A', kodeKios:'KIOS-LAMA', namaKios:'Kios Lama', pupukUreaMT1:100 },
      { kabupaten:'Klaten', kecamatan:'Pedan', kodeDesa:'33100102', namaPoktan:'Poktan B', kodeKios:'KIOS-B', namaKios:'Kios B', pupukUreaMT1:100 },
    ],
  });
  assert.ok(rows.some(row=>row.kodeKios==='KIOS-AKTIF'));
  assert.ok(!rows.some(row=>row.kodeKios==='KIOS-LAMA'));
  assert.ok(Math.abs(rows.reduce((sum,row)=>sum+row.bulan.JAN,0)-100.75)<1e-9);
  assert.ok(Math.abs(rows.reduce((sum,row)=>sum+row.bulan.DES,0)-20.25)<1e-9);
  assert.ok(Math.abs(rows.reduce((sum,row)=>sum+row.bulan.JAN+row.bulan.DES,0)-121)<1e-9);
});

test('monthly dashboard apportions F6 to distributor rows with no double counting', () => {
  const months = emptyMonthlyValues();
  months.JAN = 100;
  const base = {
    id:'r1', kabupaten:'Kabupaten Klaten', idDistributor:'D1', distributor:'Distributor 1',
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

test('monthly distributor rows are the canonical annual SK total per district and fertilizer', () => {
  const monthsA = emptyMonthlyValues();
  monthsA.JAN = 100;
  monthsA.FEB = 50;
  const monthsB = emptyMonthlyValues();
  monthsB.JAN = 250;
  const monthsOtherYear = emptyMonthlyValues();
  monthsOtherYear.JAN = 999;
  const aggregate = aggregateMonthlySkRows([
    { kabupaten:'Kabupaten Klaten', kecamatan:'Pedan', jenisPupuk:'UREA', tahun:2027, bulan:monthsA },
    { kabupaten:'Klaten', kecamatan:'Pedan', jenisPupuk:'Urea', tahun:2027, bulan:monthsB },
    { kabupaten:'Kabupaten Klaten', kecamatan:'Pedan', jenisPupuk:'UREA', tahun:2026, bulan:monthsOtherYear },
    { kabupaten:'Kabupaten Klaten', kecamatan:'Wedi', jenisPupuk:'UREA', tahun:2027, bulan:monthsOtherYear },
  ], 'Klaten', 'Pedan', 2027);
  assert.ok(aggregate);
  assert.equal(aggregate?.totals.urea, 400);
  assert.equal(aggregate?.year, 2027);
  assert.equal(aggregate?.rowCount, 2);
});

test('monthly PPTS allocation follows active coverage assignment instead of original e-RDKK kiosk', () => {
  const scope = { kabupaten:'Klaten', kecamatan:'Pedan', kodeDesa:'33100101', desa:'Desa A', poktan:'Poktan A' };
  const recordScope = { kabupaten:scope.kabupaten, kecamatan:scope.kecamatan, kodeDesa:scope.kodeDesa, namaPoktan:scope.poktan };
  const scopeKey = makeCoverageScopeKey(scope);
  const rows = buildMonthlyKioskAllocation({
    districtAllocation:100,
    fertilizer:'UREA',
    coverageAssignments:[{
      ...scope, scopeKey, kodeKios:'KIOS-MANUAL', namaKios:'Kios Manual',
      source:'manual', updatedAt:1,
    }],
    records:[
      { ...recordScope, kodeKios:'KIOS-LAMA', namaKios:'Kios Lama', pupukUreaMT1:100 },
      { kabupaten:'Klaten', kecamatan:'Pedan', kodeDesa:'33100102', namaPoktan:'Poktan B', kodeKios:'KIOS-B', namaKios:'Kios B', pupukUreaMT1:100 },
    ],
  });
  assert.equal(rows.length,2);
  assert.ok(rows.some(row=>row.kodeKios==='KIOS-MANUAL'&&row.allocation===50));
  assert.ok(!rows.some(row=>row.kodeKios==='KIOS-LAMA'));
  assert.equal(rows.reduce((sum,row)=>sum+row.allocation,0),100);
});
