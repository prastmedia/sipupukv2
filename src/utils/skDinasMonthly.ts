import type { TransaksiIpubers, TransaksiKartuTani } from '../types/transaksi';
import { normalizeBulan } from './transaksiStorage';
import { cleanWilayahKey } from './skDinasStorage';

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
  const key = String(value ?? '').trim().toUpperCase().replace(/[._-]+/g, ' ').replace(/\\s+/g, ' ');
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
  return Math.max(0, Number(transaction[field] || 0));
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

export const buildMonthlyDashboard = (args: {
  kabupaten: string;
  kecamatan?: string;
  year: number;
  skRows: AlokasiSKDinasBulanan[];
  records: Array<{
    kabupaten?: string; kecamatan?: string; kodeKios?: string; namaKios?: string;
    pupukUreaMT1?: number; pupukUreaMT2?: number; pupukUreaMT3?: number;
    pupukNpkMT1?: number; pupukNpkMT2?: number; pupukNpkMT3?: number;
    pupukZaMT1?: number; pupukZaMT2?: number; pupukZaMT3?: number;
    pupukSp36MT1?: number; pupukSp36MT2?: number; pupukSp36MT3?: number;
    pupukOrganikMT1?: number; pupukOrganikMT2?: number; pupukOrganikMT3?: number;
    pupukOrganikCairMT1?: number; pupukOrganikCairMT2?: number; pupukOrganikCairMT3?: number;
    pupukNpkFormulaMT1?: number; pupukNpkFormulaMT2?: number; pupukNpkFormulaMT3?: number;
  }>;
  kartuTani: TransaksiKartuTani[];
  ipubers: TransaksiIpubers[];
}) => {
  const kabKey = cleanWilayahKey(args.kabupaten);
  const kecKey = cleanWilayahKey(args.kecamatan);
  const isScoped = (row: { kabupaten?: string; kecamatan?: string }) =>
    cleanWilayahKey(row.kabupaten) === kabKey &&
    (!kecKey || cleanWilayahKey(row.kecamatan) === kecKey);

  const skRows = args.skRows.filter((row) => row.tahun === args.year && cleanWilayahKey(row.kabupaten) === kabKey && (!kecKey || cleanWilayahKey(row.kecamatan) === kecKey));
  const districtRecords = args.records.filter(isScoped);
  const transactions = [...args.kartuTani, ...args.ipubers].filter((tx) =>
    isScoped(tx) && String(tx.status || '').trim().toLowerCase() !== 'dibatalkan'
  );

  const result = SK_DINAS_MONTHS.map((month) => {
    const distributorGroups = new Map<string, {
      kabupaten: string; idDistributor: string; distributor: string; kecamatan: string;
      allocation: number; erdkk: number; realization: number;
    }>();
    const monthName = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'][monthIndex[month]];
    const txMonth = (tx: TransaksiKartuTani | TransaksiIpubers) => monthKeyFromTransaction(tx) === month;

    for (const sk of skRows) {
      const groupKey = [sk.idDistributor, sk.distributor, cleanWilayahKey(sk.kecamatan)].join('|');
      const entry = distributorGroups.get(groupKey) || {
        kabupaten: sk.kabupaten, idDistributor: sk.idDistributor, distributor: sk.distributor,
        kecamatan: sk.kecamatan, allocation: 0, erdkk: 0, realization: 0,
      };
      entry.allocation += Number(sk.bulan?.[month] || 0);
      distributorGroups.set(groupKey, entry);
    }

    for (const tx of transactions) {
      if (!txMonth(tx)) continue;
      const matched = Array.from(distributorGroups.values()).find((entry) =>
        cleanWilayahKey(entry.kecamatan) === cleanWilayahKey(tx.kecamatan)
      );
      if (!matched) continue;
      matched.realization += getTransactionFertilizerAmount(tx, normalizeFertilizerName('' + (tx as any).jenisPupuk) || 'UREA');
    }

    // e-RDKK's annual per-fertilizer amount is apportioned using the district's share
    // of the annual amount. The monthly split therefore respects SK monthly quantity
    // per fertilizer and sums exactly to the month's district SK total.
    const erdkkAnnual = new Map<string, number>();
    for (const row of districtRecords) {
      const fields: Record<SkFertilizer, string> = {
        UREA:'pupukUrea', NPK:'pupukNpk', ZA:'pupukZa', SP36:'pupukSp36',
        ORGANIK:'pupukOrganik', 'ORGANIK CAIR':'pupukOrganikCair', 'NPK FORMULA':'pupukNpkFormula',
      };
      for (const fertilizer of SK_DINAS_FERTILIZERS) {
        const prefix = fields[fertilizer];
        const annual = [1,2,3].reduce((sum, mt) => sum + Number((row as any)[prefix + 'MT' + mt] || 0), 0);
        erdkkAnnual.set(fertilizer, (erdkkAnnual.get(fertilizer) || 0) + annual);
      }
    }
    for (const sk of skRows) {
      const groupKey = [sk.idDistributor, sk.distributor, cleanWilayahKey(sk.kecamatan)].join('|');
      const entry = distributorGroups.get(groupKey)!;
      for (const tx of transactions) {
        if (!txMonth(tx) || cleanWilayahKey(tx.kecamatan) !== cleanWilayahKey(sk.kecamatan)) continue;
        if (skRows.filter((r) => r.idDistributor === sk.idDistributor && cleanWilayahKey(r.kecamatan) === cleanWilayahKey(sk.kecamatan)).length > 1) continue;
      }
      entry.erdkk = (erdkkAnnual.get(normalizeFertilizerName(sk.jenisPupuk) || 'UREA') || 0) * (Number(sk.bulan?.[month] || 0) / Math.max(1, SK_DINAS_MONTHS.reduce((sum, m) => sum + Number(sk.bulan?.[m] || 0), 0)));
    }

    return Array.from(distributorGroups.values()).map((row) => ({
      ...row, bulan: monthName, sisa: row.allocation - row.realization,
    }));
  });
  return result.flat();
};
