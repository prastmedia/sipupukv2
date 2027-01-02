import type { TransaksiIpubers, TransaksiKartuTani } from '../types/transaksi';
import { normalizeBulan } from './transaksiStorage';
import { cleanWilayahKey } from './skDinasStorage';
import { makeCoverageScopeKey, type KiosCoverageAssignment } from './kiosCoverage';
import { getResolvedNamaDesa } from './poktanUtils';

export const SK_DINAS_MONTHS = [
  'JAN', 'FEB', 'MAR', 'APR', 'MEI', 'JUN',
  'JUL', 'AUG', 'SEP', 'OKT', 'NOP', 'DES',
] as const;
export type SkMonth = typeof SK_DINAS_MONTHS[number];

export const SK_DINAS_FERTILIZERS = [
  'UREA', 'NPK', 'ZA', 'SP36', 'ORGANIK', 'ORGANIK CAIR', 'NPK FORMULA',
] as const;
export type SkFertilizer = typeof SK_DINAS_FERTILIZERS[number];

export interface AlokasiSKDinasBulanan {
  id: string;
  kabupaten: string;
  idDistributor: string;
  distributor: string;
  kodeKec: string;
  kecamatan: string;
  jenisPupuk: string;
  tahun: number;
  bulan: Record<SkMonth, number>;
  total: number;
  updatedAt?: number;
}

export type MonthlyFertilizerValues = Record<SkMonth, number>;

export const getStoredMonthlySkRows = (): AlokasiSKDinasBulanan[] => {
  try {
    if (typeof window === 'undefined') return [];
    const parsed = JSON.parse(localStorage.getItem('sipupuk_sk_dinas_monthly_v1') || '[]');
    return Array.isArray(parsed) ? parsed.map((row) => normalizeSkMonthlyRow(row)) : [];
  } catch { return []; }
};

export const saveStoredMonthlySkRows = (rows: AlokasiSKDinasBulanan[]): void => {
  try {
    if (typeof window === 'undefined') return;
    localStorage.setItem('sipupuk_sk_dinas_monthly_v1', JSON.stringify(rows));
    window.dispatchEvent(new CustomEvent('sipupuk:sk-dinas-monthly-updated', { detail: rows }));
  } catch {}
};

export const emptyMonthlyValues = (): MonthlyFertilizerValues =>
  Object.fromEntries(SK_DINAS_MONTHS.map((month) => [month, 0])) as MonthlyFertilizerValues;

export const normalizeSkMonth = (value: unknown): SkMonth | null => {
  const text = String(value ?? '').trim().toUpperCase();
  const aliases: Record<string, SkMonth> = {
    JANUARI:'JAN', JAN:'JAN', FEBRUARI:'FEB', FEB:'FEB', MARET:'MAR', MAR:'MAR',
    APRIL:'APR', APR:'APR', MEI:'MEI', MAY:'MEI', JUNI:'JUN', JUN:'JUN',
    JULI:'JUL', JUL:'JUL', AGUSTUS:'AUG', AGUST:'AUG', AUG:'AUG',
    SEPTEMBER:'SEP', SEPT:'SEP', SEP:'SEP', OKTOBER:'OKT', OKT:'OKT', OCT:'OKT',
    NOVEMBER:'NOP', NOV:'NOP', NOP:'NOP', DESEMBER:'DES', DES:'DES', DEC:'DES',
  };
  return aliases[text] || null;
};

const monthIndex: Record<SkMonth, number> = {
  JAN:0, FEB:1, MAR:2, APR:3, MEI:4, JUN:5,
  JUL:6, AUG:7, SEP:8, OKT:9, NOP:10, DES:11,
};

export const monthKeyFromTransaction = (transaction: TransaksiKartuTani | TransaksiIpubers): SkMonth | null => {
  const normalized = normalizeBulan(transaction.bulan, transaction.tglTebus);
  const names = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
  const index = names.findIndex((name) => name.toLowerCase() === String(normalized).toLowerCase());
  return index < 0 ? null : SK_DINAS_MONTHS[index];
};

const fertilizerField: Record<string, keyof TransaksiKartuTani> = {
  UREA:'urea', NPK:'npk', ZA:'za', SP36:'sp36', ORGANIK:'organik',
  'ORGANIK CAIR':'organikCair', 'NPK FORMULA':'npkFormula',
};

export const normalizeFertilizerName = (value: unknown): SkFertilizer | null => {
  const key = String(value ?? '').trim().toUpperCase().replace(/[._-]+/g, ' ').replace(/\s+/g, ' ');
  const aliases: Record<string, SkFertilizer> = {
    UREA:'UREA', NPK:'NPK', 'NPK PHONSKA':'NPK', ZA:'ZA', 'SP 36':'SP36', SP36:'SP36',
    ORGANIK:'ORGANIK', 'PUPUK ORGANIK':'ORGANIK', 'ORGANIK CAIR':'ORGANIK CAIR',
    'NPK FORMULA':'NPK FORMULA', 'NPK KHUSUS':'NPK FORMULA',
  };
  return aliases[key] || null;
};

export const getTransactionFertilizerAmount = (
  transaction: TransaksiKartuTani | TransaksiIpubers,
  fertilizer: SkFertilizer
): number => {
  const field = fertilizerField[fertilizer];
  return Math.max(0, Number((transaction as unknown as Record<string, unknown>)[String(field)] || 0));
};

export const isRealizedF6Transaction = (
  transaction: TransaksiKartuTani | TransaksiIpubers,
  source: 'kartu_tani' | 'ipubers'
): boolean => {
  const status = String(transaction.status || '').trim().toLocaleLowerCase('id-ID');
  if (source === 'kartu_tani') return status === 'berhasil';
  return status === 'tersalurkan' || status === 'berhasil';
};

export const getSkRowTotal = (row: AlokasiSKDinasBulanan): number =>
  SK_DINAS_MONTHS.reduce((sum, month) => sum + Math.max(0, Number(row.bulan?.[month] || 0)), 0);

export const normalizeSkMonthlyRow = (row: AlokasiSKDinasBulanan): AlokasiSKDinasBulanan => {
  const bulan = emptyMonthlyValues();
  for (const month of SK_DINAS_MONTHS) bulan[month] = Math.max(0, Number(row.bulan?.[month] || 0));
  return {
    ...row,
    kabupaten: String(row.kabupaten || '').trim(),
    idDistributor: String(row.idDistributor || '').trim(),
    distributor: String(row.distributor || '').trim(),
    kodeKec: String(row.kodeKec || '').trim(),
    kecamatan: String(row.kecamatan || '').trim(),
    jenisPupuk: normalizeFertilizerName(row.jenisPupuk) || String(row.jenisPupuk || '').trim().toUpperCase(),
    tahun: Number(row.tahun) || new Date().getFullYear(),
    bulan,
    total: SK_DINAS_MONTHS.reduce((sum, month) => sum + bulan[month], 0),
    updatedAt: Date.now(),
  };
};

export const upsertSkMonthlyRows = (
  existing: AlokasiSKDinasBulanan[],
  incoming: AlokasiSKDinasBulanan[]
): AlokasiSKDinasBulanan[] => {
  const map = new Map(existing.map((row) => [row.id, row]));
  for (const raw of incoming) {
    const row = normalizeSkMonthlyRow(raw);
    map.set(row.id, row);
  }
  return Array.from(map.values());
};

export const distributeMonthlyAllocation = (
  districtTotal: number,
  kioskWeights: Array<{ id: string; weight: number }>
): Array<{ id: string; allocation: number }> => {
  const eligible = kioskWeights.filter((item) => Number.isFinite(item.weight) && item.weight > 0);
  const weightTotal = eligible.reduce((sum, item) => sum + item.weight, 0);
  if (weightTotal <= 0 || districtTotal <= 0) {
    return kioskWeights.map((item) => ({ id: item.id, allocation: 0 }));
  }
  const scale = 1000;
  const target = Math.round(districtTotal * scale);
  let assigned = 0;
  const result = eligible.map((item) => {
    const exact = target * item.weight / weightTotal;
    const floor = Math.floor(exact);
    assigned += floor;
    return { id: item.id, allocationScaled: floor, remainder: exact - floor };
  });
  let remaining = target - assigned;
  result.sort((a, b) => b.remainder - a.remainder || a.id.localeCompare(b.id));
  for (let i = 0; i < remaining; i++) result[i % result.length].allocationScaled++;
  const allocations = new Map(result.map((item) => [item.id, item.allocationScaled / scale]));
  return kioskWeights.map((item) => ({ id: item.id, allocation: allocations.get(item.id) || 0 }));
};

export const buildMonthlyKioskAnnualAllocation = (args: {
  districtMonthlyAllocations: Record<SkMonth, number>;
  records: Array<Record<string, unknown> & {
    kabupaten?: string; kecamatan?: string; kodeDesa?: string; namaPoktan?: string;
    kodeKios?: string; namaKios?: string;
  }>;
  coverageAssignments: KiosCoverageAssignment[];
  fertilizer: SkFertilizer;
}) => {
  const prefix: Record<SkFertilizer, string> = {
    UREA:'pupukUrea', NPK:'pupukNpk', ZA:'pupukZa', SP36:'pupukSp36',
    ORGANIK:'pupukOrganik', 'ORGANIK CAIR':'pupukOrganikCair', 'NPK FORMULA':'pupukNpkFormula',
  };
  const assignments = new Map(args.coverageAssignments.map((item) => [item.scopeKey, item]));
  const kiosWeights = new Map<string, { id:string; kodeKios:string; namaKios:string; weight:number }>();
  for (const row of args.records) {
    const scopeKey = makeCoverageScopeKey({
      kabupaten:String(row.kabupaten || ''), kecamatan:String(row.kecamatan || ''),
      kodeDesa:String(row.kodeDesa || ''),
      desa:getResolvedNamaDesa(String(row.kodeDesa || ''),String(row.kabupaten || ''),String(row.kecamatan || '')),
      poktan:String(row.namaPoktan || ''),
    });
    const assignment = assignments.get(scopeKey);
    const kodeKios = String(assignment?.kodeKios || row.kodeKios || '').trim();
    const namaKios = String(assignment?.namaKios || row.namaKios || '').trim();
    if (!kodeKios && !namaKios) continue;
    const id = kodeKios || namaKios.toLocaleUpperCase('id-ID');
    const weight = [1,2,3].reduce((sum, mt) => sum + Math.max(0, Number(row[prefix[args.fertilizer] + 'MT' + mt] || 0)), 0);
    const current = kiosWeights.get(id) || { id, kodeKios, namaKios, weight:0 };
    current.weight += weight;
    kiosWeights.set(id, current);
  }

  const allWeights = Array.from(kiosWeights.values());
  const positiveWeights = allWeights.filter((item) => item.weight > 0);
  const eligible = positiveWeights.length ? positiveWeights : allWeights;
  const weightTotal = eligible.reduce((sum, item) => sum + (item.weight || 1), 0);
  const annualDistrictTotal = SK_DINAS_MONTHS.reduce(
    (sum, month) => sum + Math.max(0, Number(args.districtMonthlyAllocations[month] || 0)), 0
  );

  const activeItems = allWeights.map((item) => ({
    ...item,
    shareWeight: positiveWeights.length ? item.weight : 1,
    annualShare: weightTotal > 0
      ? annualDistrictTotal * (positiveWeights.length ? item.weight : 1) / weightTotal
      : 0,
  }));
  const monthlyAllocations = new Map<string, MonthlyFertilizerValues>(
    activeItems.map((item) => [item.id, emptyMonthlyValues()])
  );

  // Reconcile every month to the district SK total. Non-balancing PPTS
  // receive the nearest permitted value (rounding up or down); the smallest
  // weighted PPTS absorbs the remaining balance. If nearest rounding would
  // exceed the district total, lower selected rounded values by one 4,000 kg
  // step until the balancing PPTS can remain non-negative.
  for (const month of SK_DINAS_MONTHS.slice(0, 11)) {
    const districtMonth = Math.max(0, Number(args.districtMonthlyAllocations[month] || 0));
    const ranked = activeItems.map((item) => ({
      ...item,
      exactShare: weightTotal > 0 ? districtMonth * item.shareWeight / weightTotal : 0,
    })).sort((a, b) => a.exactShare - b.exactShare || a.id.localeCompare(b.id));
    if (!ranked.length) continue;
    const balancingId = ranked[0].id;
    const roundedRows = ranked.slice(1).map((item) => {
      const exact = item.exactShare;
      let rounded = exact;
      if (exact >= 4000) rounded = Math.max(4000, Math.round(exact / 4000) * 4000);
      else if (exact >= 2000) rounded = 2000;
      else if (exact >= 1000) rounded = 1000;
      return { id: item.id, exact, rounded };
    });
    let assigned = roundedRows.reduce((sum, item) => sum + item.rounded, 0);
    while (assigned > districtMonth) {
      const reducible = roundedRows
        .filter((item) => item.rounded >= 4000 && item.rounded - 4000 <= districtMonth)
        .sort((a, b) => {
          const aCost = Math.abs(a.exact - (a.rounded - 4000)) - Math.abs(a.exact - a.rounded);
          const bCost = Math.abs(b.exact - (b.rounded - 4000)) - Math.abs(b.exact - b.rounded);
          return aCost - bCost || b.id.localeCompare(a.id);
        })[0];
      if (!reducible) break;
      reducible.rounded -= 4000;
      assigned -= 4000;
    }
    for (const item of roundedRows) monthlyAllocations.get(item.id)![month] = item.rounded;
    monthlyAllocations.get(balancingId)![month] = Math.max(0, districtMonth - assigned);
  }

  // December absorbs the annual remainder after the monthly rounding. If the
  // balancing PPTS received more than its annual weighted share, redistribute
  // December across PPTS with remaining capacity so no December value is
  // negative while the district's December and annual totals remain exact.
  const decemberCapacity = activeItems.map((item) => {
    const monthsAssigned = SK_DINAS_MONTHS.slice(0, 11).reduce(
      (sum, month) => sum + (monthlyAllocations.get(item.id)?.[month] || 0), 0
    );
    return { id: item.id, capacity: Math.max(0, item.annualShare - monthsAssigned), weight: item.shareWeight };
  });
  const districtDecember = Math.max(0, Number(args.districtMonthlyAllocations.DES || 0));
  const capacityTotal = decemberCapacity.reduce((sum, item) => sum + item.capacity, 0);
  const weightFallbackTotal = decemberCapacity.reduce((sum, item) => sum + item.weight, 0);
  for (const item of decemberCapacity) {
    const value = capacityTotal > 0
      ? districtDecember * item.capacity / capacityTotal
      : (weightFallbackTotal > 0 ? districtDecember * item.weight / weightFallbackTotal : 0);
    monthlyAllocations.get(item.id)!.DES = value;
  }

  return activeItems.map((item) => ({
    ...item,
    bulan: monthlyAllocations.get(item.id) || emptyMonthlyValues(),
  }));
};

export const buildMonthlyKioskAllocation = (args: {
  districtAllocation: number;
  records: Array<Record<string, unknown> & {
    kabupaten?: string; kecamatan?: string; kodeDesa?: string; namaPoktan?: string;
    kodeKios?: string; namaKios?: string;
  }>;
  coverageAssignments: KiosCoverageAssignment[];
  fertilizer: SkFertilizer;
}) => {
  const prefix: Record<SkFertilizer, string> = {
    UREA:'pupukUrea', NPK:'pupukNpk', ZA:'pupukZa', SP36:'pupukSp36',
    ORGANIK:'pupukOrganik', 'ORGANIK CAIR':'pupukOrganikCair', 'NPK FORMULA':'pupukNpkFormula',
  };
  const assignments = new Map(args.coverageAssignments.map((item) => [item.scopeKey, item]));
  const kiosWeights = new Map<string, { id:string; kodeKios:string; namaKios:string; weight:number }>();
  for (const row of args.records) {
    const scopeKey = makeCoverageScopeKey({
      kabupaten:String(row.kabupaten || ''), kecamatan:String(row.kecamatan || ''),
      kodeDesa:String(row.kodeDesa || ''),
      desa:getResolvedNamaDesa(String(row.kodeDesa || ''),String(row.kabupaten || ''),String(row.kecamatan || '')),
      poktan:String(row.namaPoktan || ''),
    });
    const assignment = assignments.get(scopeKey);
    // Use the active PPTS coverage assignment (including manual moves); fall back
    // to the original e-RDKK kiosk only when no coverage assignment exists.
    const kodeKios = String(assignment?.kodeKios || row.kodeKios || '').trim();
    const namaKios = String(assignment?.namaKios || row.namaKios || '').trim();
    if (!kodeKios && !namaKios) continue;
    const id = kodeKios || namaKios.toLocaleUpperCase('id-ID');
    const weight = [1,2,3].reduce((sum, mt) => sum + Math.max(0, Number(row[prefix[args.fertilizer] + 'MT' + mt] || 0)), 0);
    const current = kiosWeights.get(id) || { id, kodeKios, namaKios, weight:0 };
    current.weight += weight;
    kiosWeights.set(id, current);
  }
  const weights = Array.from(kiosWeights.values());
  const positiveWeights = weights.filter((item) => item.weight > 0);
  const eligible = positiveWeights.length ? positiveWeights : weights;
  const distributed = distributeMonthlyAllocation(args.districtAllocation, eligible.map((item) => ({ id:item.id, weight:item.weight || 1 })));
  const allocationMap = new Map(distributed.map((item) => [item.id,item.allocation]));
  return weights.map((item) => ({ ...item, allocation:allocationMap.get(item.id) || 0 }));
};
export const buildMonthlyDashboard = (args: {
  kabupaten: string;
  kecamatan?: string;
  year: number;
  skRows: AlokasiSKDinasBulanan[];
  records: Array<Record<string, unknown> & { kabupaten?: string; kecamatan?: string; kodeKios?: string; namaKios?: string }>;
  kartuTani: TransaksiKartuTani[];
  ipubers: TransaksiIpubers[];
}) => {
  const kabKey = cleanWilayahKey(args.kabupaten);
  const kecKey = cleanWilayahKey(args.kecamatan);
  const inScope = (row: { kabupaten?: string; kecamatan?: string }) =>
    cleanWilayahKey(row.kabupaten) === kabKey && (!kecKey || cleanWilayahKey(row.kecamatan) === kecKey);
  const skRows = args.skRows.filter((row) =>
    Number(row.tahun) === args.year && cleanWilayahKey(row.kabupaten) === kabKey &&
    (!kecKey || cleanWilayahKey(row.kecamatan) === kecKey)
  );
  const records = args.records.filter(inScope);
  const txs = [
    ...args.kartuTani.filter((tx) => inScope(tx) && isRealizedF6Transaction(tx, 'kartu_tani')),
    ...args.ipubers.filter((tx) => inScope(tx) && isRealizedF6Transaction(tx, 'ipubers')),
  ];

  const fields: Record<SkFertilizer, string> = {
    UREA:'pupukUrea', NPK:'pupukNpk', ZA:'pupukZa', SP36:'pupukSp36',
    ORGANIK:'pupukOrganik', 'ORGANIK CAIR':'pupukOrganikCair', 'NPK FORMULA':'pupukNpkFormula',
  };
  const annualErdkkByDistrictFertilizer = new Map<string, number>();
  for (const row of records) {
    const regionKey = cleanWilayahKey(row.kecamatan);
    for (const fertilizer of SK_DINAS_FERTILIZERS) {
      const prefix = fields[fertilizer];
      const annual = [1,2,3].reduce((sum, mt) => sum + Number(row[prefix + 'MT' + mt] || 0), 0);
      const key = regionKey + '|' + fertilizer;
      annualErdkkByDistrictFertilizer.set(key, (annualErdkkByDistrictFertilizer.get(key) || 0) + annual);
    }
  }

  const grouped = new Map<string, AlokasiSKDinasBulanan[]>();
  for (const row of skRows) {
    const fertilizer = normalizeFertilizerName(row.jenisPupuk);
    if (!fertilizer) continue;
    const key = cleanWilayahKey(row.kecamatan) + '|' + fertilizer;
    grouped.set(key, [...(grouped.get(key) || []), row]);
  }

  const rows: Array<{
    kabupaten:string; idDistributor:string; distributor:string; kodeKec:string; kecamatan:string;
    jenisPupuk:SkFertilizer; bulan:SkMonth; alokasiSK:number; alokasiErdkk:number;
    realisasiF6:number; realisasiKecamatan:number; sisa:number;
  }> = [];

  for (const [groupKey, distributorRows] of grouped) {
    const [regionKey, fertilizerName] = groupKey.split('|');
    const fertilizer = fertilizerName as SkFertilizer;
    const districtMonthlySk = Object.fromEntries(SK_DINAS_MONTHS.map((month) => [
      month, distributorRows.reduce((sum, item) => sum + Number(item.bulan?.[month] || 0), 0),
    ])) as Record<SkMonth, number>;
    const annualSk = SK_DINAS_MONTHS.reduce((sum, month) => sum + districtMonthlySk[month], 0);
    const annualErdkk = annualErdkkByDistrictFertilizer.get(regionKey + '|' + fertilizer) || 0;

    const actualF6ByMonth = new Map<SkMonth, number>();
    for (const month of SK_DINAS_MONTHS) {
      const actual = txs.reduce((sum, tx) => {
        if (cleanWilayahKey(tx.kecamatan) !== regionKey || monthKeyFromTransaction(tx) !== month) return sum;
        return sum + getTransactionFertilizerAmount(tx, fertilizer);
      }, 0);
      actualF6ByMonth.set(month, actual);
    }

    for (const row of distributorRows) {
      for (const month of SK_DINAS_MONTHS) {
        const allocation = Math.max(0, Number(row.bulan?.[month] || 0));
        const monthSkTotal = districtMonthlySk[month];
        const share = monthSkTotal > 0 ? allocation / monthSkTotal : 0;
        const monthlyErdkk = annualSk > 0 ? annualErdkk * (monthSkTotal / annualSk) : 0;
        const erdkkShare = monthlyErdkk * share;
        const f6District = actualF6ByMonth.get(month) || 0;
        const f6Share = f6District * share;
        rows.push({
          kabupaten:row.kabupaten, idDistributor:row.idDistributor, distributor:row.distributor,
          kodeKec:row.kodeKec, kecamatan:row.kecamatan, jenisPupuk:fertilizer, bulan:month,
          alokasiSK:allocation, alokasiErdkk:erdkkShare,
          realisasiF6:f6Share, realisasiKecamatan:f6District, sisa:allocation-f6Share,
        });
      }
    }
  }
  return rows;
};
