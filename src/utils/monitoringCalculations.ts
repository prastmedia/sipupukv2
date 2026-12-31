import { PetaniRecord, FarmerAggregated } from '../types/fertilizer';
import { TransaksiKartuTani, TransaksiIpubers } from '../types/transaksi';
import { formatKg } from './analytics';
import {
  resolveKiosName,
  getKiosIdentityKey,
  cleanKiosCode,
  isSameKios,
} from './kiosUtils';
import { cleanKecamatanKey, isSameKabupaten } from './wilayahUtils';
import {
  BULAN_LIST,
  normalizeBulan,
  getBulanFromDate,
  getMusimTanamFromDate,
} from './transaksiStorage';
import { getResolvedNamaDesa, getPoktanCompositeKey, resolvePoktanName, isPoktanNameMatch } from './poktanUtils';

export interface FertilizerBreakdown {
  urea: number;
  npk: number;
  za: number;
  sp36: number;
  organik: number;
  organikCair: number;
  npkFormula: number;
  total: number;
}

export interface MonthlyMonitoringBreakdown {
  bulan: string;
  musimTanam: 'MT1' | 'MT2' | 'MT3';
  kt: FertilizerBreakdown;
  ip: FertilizerBreakdown;
  tebus: FertilizerBreakdown;
  ktTxCount: number;
  ipTxCount: number;
  ktTransactions: TransaksiKartuTani[];
  ipTransactions: TransaksiIpubers[];
}

export interface PoktanDetailBreakdown {
  namaPoktan: string;
  kodePoktan: string;
  kodeDesa: string;
  namaDesa: string;
  desa: string;
  gapoktan: string;
  komoditasList: string[];
  luasLahanMT1: number;
  luasLahanMT2: number;
  luasLahanMT3: number;
  alokasiMT1: FertilizerBreakdown;
  alokasiMT2: FertilizerBreakdown;
  alokasiMT3: FertilizerBreakdown;
  alokasiTahunan: FertilizerBreakdown;
  erdkkRecordCount: number;
}

export interface FarmerKiosMonitoring {
  rowKey: string; // Composite identity: NIK::KiosIdentityKey
  ktp: string;
  namaPetani: string;
  kiosKey: string;
  kodeKios: string;
  namaKios: string;
  isRegisteredInErdkk: boolean;
  erdkkRecordCount: number;
  poktanList: string[];
  desaList: string[];
  komoditasList: string[];
  poktanDetails: PoktanDetailBreakdown[];
  isMultiPoktanInSameKios: boolean;
  hasSiblingPoktanInSameKios?: boolean;
  siblingPoktansInSameKios?: string[];
  isRedeemedViaSiblingPoktan?: boolean;
  siblingPoktanRedeemedNames?: string[];
  siblingRedeemedTotal?: number;
  firstTxBulanName?: string;
  isNonErdkkNewKiosWithSisa?: boolean;
  transferredFromKiosName?: string;
  luasLahanMT1: number;
  luasLahanMT2: number;
  luasLahanMT3: number;
  // Alokasi e-RDKK khusus untuk identitas (NIK + Nama Pengecer) ini (diakumulasi dari seluruh poktan di PPTS ini)
  alokasiMT1: FertilizerBreakdown;
  alokasiMT2: FertilizerBreakdown;
  alokasiMT3: FertilizerBreakdown;
  alokasiTahunan: FertilizerBreakdown;
  // Rincian Transaksi Per Periode Bulan (Januari s/d Desember) di Pengecer ini
  monthlyBreakdowns: MonthlyMonitoringBreakdown[];
  // Realisasi Tebus Kartu Tani per Periode Musim Tanam di Pengecer ini
  ktMT1: FertilizerBreakdown;
  ktMT2: FertilizerBreakdown;
  ktMT3: FertilizerBreakdown;
  ktTahunan: FertilizerBreakdown;
  // Realisasi Tebus i-Pubers per Periode Musim Tanam di Pengecer ini
  ipMT1: FertilizerBreakdown;
  ipMT2: FertilizerBreakdown;
  ipMT3: FertilizerBreakdown;
  ipTahunan: FertilizerBreakdown;
  // Total Tebus (KT + IP) per Periode Musim Tanam di Pengecer ini
  tebusMT1: FertilizerBreakdown;
  tebusMT2: FertilizerBreakdown;
  tebusMT3: FertilizerBreakdown;
  tebusTahunan: FertilizerBreakdown;
  // Sisa Kuota (Alokasi - Tebus) khusus di Pengecer ini
  sisaMT1: FertilizerBreakdown;
  sisaMT2: FertilizerBreakdown;
  sisaMT3: FertilizerBreakdown;
  sisaTahunan: FertilizerBreakdown;
  // Status Monitoring khusus di Pengecer ini
  statusMT1: 'MELEBIHI' | 'SESUAI' | 'BELUM_TEBUS';
  statusMT2: 'MELEBIHI' | 'SESUAI' | 'BELUM_TEBUS';
  statusMT3: 'MELEBIHI' | 'SESUAI' | 'BELUM_TEBUS';
  statusTahunan: 'MELEBIHI' | 'SESUAI' | 'BELUM_TEBUS';
  exceededMT1List: string[];
  exceededMT2List: string[];
  exceededMT3List: string[];
  exceededTahunanList: string[];
  // Riwayat Transaksi Detail di Pengecer ini
  ktTransactions: TransaksiKartuTani[];
  ipTransactions: TransaksiIpubers[];
}

/**
 * Primary row in Monitoring Transaksi.
 * Logical identity = Composite of (NIK/KTP + Nama Pengecer),
 * ensuring all Poktans in the SAME PPTS are accumulated into 1 single record,
 * while different Kios Pengecer remain strictly separated.
 */
export interface FarmerMonitoringRow {
  rowKey: string; // Composite key: "${ktp}::${kiosKey}::${kecamatanKey}"
  ktp: string;
  namaPetani: string;
  kiosKey: string;
  namaKios: string; // nama PPTS
  kodeKios: string; // kode PPTS
  namaPoktan: string; // Nama Kelompok Tani (diakumulasi jika multi-poktan)
  poktanList: string[]; // List nama Poktan
  poktanDetails: PoktanDetailBreakdown[]; // Rincian per Poktan
  isMultiPoktanInSameKios: boolean;
  hasSiblingPoktanInSameKios?: boolean;
  siblingPoktansInSameKios?: string[];
  isRedeemedViaSiblingPoktan?: boolean;
  siblingPoktanRedeemedNames?: string[];
  siblingRedeemedTotal?: number;
  firstTxBulanName?: string;
  isNonErdkkNewKiosWithSisa?: boolean;
  transferredFromKiosName?: string;
  luasLahanMT1: number;
  luasLahanMT2: number;
  luasLahanMT3: number;
  kodeDesa: string; // Kode Desa resmi
  namaDesa: string; // Nama Desa (hasil lookup dari Kode Desa)
  poktanKey: string; // Composite key poktan
  gapoktan: string;
  desa: string; // Label Desa terformat lengkap
  kecamatan: string;
  kabupaten: string;
  // Metadata Registrasi e-RDKK & Multi-Kios untuk NIK ini
  isRegisteredInErdkk: boolean;
  erdkkCount: number; // Jumlah baris e-RDKK pada pasangan (NIK + Nama Pengecer) ini
  totalErdkkForThisNik: number; // Total baris e-RDKK untuk NIK ini di semua kios
  totalKiosForThisNik: number; // Jumlah Kios Pengecer berbeda untuk NIK ini
  kiosIndexForThisNik: number; // Urutan Kios (1..N) untuk NIK ini
  isMultiErdkk: boolean;
  isMultiKios: boolean;
  hasCrossKiosTx: boolean;
  // Daftar terpisah per-Kios untuk NIK yang sama (TIDAK digabung ke dalam perhitungan baris ini)
  kiosBreakdowns: FarmerKiosMonitoring[];
  // Rincian Transaksi Per Periode Bulan (Januari s/d Desember) untuk (NIK + Nama Pengecer) ini
  monthlyBreakdowns: MonthlyMonitoringBreakdown[];
  // Alokasi e-RDKK per MT untuk (NIK + Nama Pengecer) ini
  alokasiMT1: FertilizerBreakdown;
  alokasiMT2: FertilizerBreakdown;
  alokasiMT3: FertilizerBreakdown;
  alokasiTahunan: FertilizerBreakdown;
  // Realisasi Tebus Kartu Tani per MT untuk (NIK + Nama Pengecer) ini
  ktMT1: FertilizerBreakdown;
  ktMT2: FertilizerBreakdown;
  ktMT3: FertilizerBreakdown;
  ktTahunan: FertilizerBreakdown;
  // Realisasi Tebus i-Pubers per MT untuk (NIK + Nama Pengecer) ini
  ipMT1: FertilizerBreakdown;
  ipMT2: FertilizerBreakdown;
  ipMT3: FertilizerBreakdown;
  ipTahunan: FertilizerBreakdown;
  // Total Tebus (KT + IP) untuk (NIK + Nama Pengecer) ini
  tebusMT1: FertilizerBreakdown;
  tebusMT2: FertilizerBreakdown;
  tebusMT3: FertilizerBreakdown;
  tebusTahunan: FertilizerBreakdown;
  // Sisa Kuota (Alokasi - Tebus) untuk (NIK + Nama Pengecer) ini
  sisaMT1: FertilizerBreakdown;
  sisaMT2: FertilizerBreakdown;
  sisaMT3: FertilizerBreakdown;
  sisaTahunan: FertilizerBreakdown;
  // Statuses untuk (NIK + Nama Pengecer) ini
  statusMT1: 'MELEBIHI' | 'SESUAI' | 'BELUM_TEBUS';
  statusMT2: 'MELEBIHI' | 'SESUAI' | 'BELUM_TEBUS';
  statusMT3: 'MELEBIHI' | 'SESUAI' | 'BELUM_TEBUS';
  statusTahunan: 'MELEBIHI' | 'SESUAI' | 'BELUM_TEBUS';
  // Exceeded list untuk (NIK + Nama Pengecer) ini
  exceededMT1List: string[];
  exceededMT2List: string[];
  exceededMT3List: string[];
  exceededTahunanList: string[];
  // Transactions matched untuk (NIK + Nama Pengecer) ini
  ktTransactions: TransaksiKartuTani[];
  ipTransactions: TransaksiIpubers[];
}

export function getPoktanTransactionBreakdowns(
  row: FarmerMonitoringRow,
  detail: PoktanDetailBreakdown,
  selectedBulan = '',
  selectedMT: 'all' | 'MT1' | 'MT2' | 'MT3' = 'all'
): { kt: FertilizerBreakdown; ip: FertilizerBreakdown } {
  // Primary identity is already constrained upstream by NIK + Kecamatan +
  // Nama Kios/Pengecer. Kartu Tani has no Poktan reference. i-Pubers may
  // additionally narrow eligible e-RDKK Poktans by matching POKTAN code;
  // if no code match exists, fall back to the primary identity + quota rules.
  const months = row.monthlyBreakdowns.filter((month) =>
    selectedBulan ? month.bulan === selectedBulan : selectedMT === 'all' || month.musimTanam === selectedMT
  );
  type FertilizerQuantityKey = Exclude<keyof FertilizerBreakdown, 'total'>;
  const fertilizerKeys: FertilizerQuantityKey[] = [
    'urea', 'npk', 'za', 'sp36', 'organik', 'organikCair', 'npkFormula',
  ];
  const getQuota = (candidate: PoktanDetailBreakdown, mt: 'MT1' | 'MT2' | 'MT3') => {
    const allocation = mt === 'MT1' ? candidate.alokasiMT1 : mt === 'MT2' ? candidate.alokasiMT2 : candidate.alokasiMT3;
    return allocation;
  };
  const normalizePoktanCode = (value?: string) => (value || '').normalize('NFKC').trim().toLocaleUpperCase('id-ID').replace(/\s+/g, '');
  const remaining = new Map<string, number>();
  for (const candidate of row.poktanDetails) {
    for (const mt of ['MT1', 'MT2', 'MT3'] as const) {
      const quota = getQuota(candidate, mt);
      for (const key of fertilizerKeys) {
        remaining.set(`${candidate.namaPoktan}::${candidate.kodeDesa}::${normalizePoktanCode(candidate.kodePoktan)}::${mt}::${key}`, Math.max(0, Number(quota[key]) || 0));
      }
    }
  }

  const kt = createEmptyBreakdown();
  const ip = createEmptyBreakdown();
  const targetKey = `${detail.namaPoktan}::${detail.kodeDesa}::${normalizePoktanCode(detail.kodePoktan)}`;
  const addAllocated = (
    target: FertilizerBreakdown,
    tx: TransaksiKartuTani | TransaksiIpubers,
    mt: 'MT1' | 'MT2' | 'MT3',
    source: 'kt' | 'ip'
  ) => {
    for (const fertilizer of fertilizerKeys) {
      let amountLeft = Math.max(0, Number(tx[fertilizer]) || 0);
      if (amountLeft <= EPSILON) continue;

      // i-Pubers POKTAN is an optional code-only discriminator. It must match
      // e-RDKK kodePoktan exactly; it is never used as the displayed name.
      const transactionPoktanCode = source === 'ip'
        ? normalizePoktanCode((tx as TransaksiIpubers).poktan)
        : '';
      const codeMatchedCandidates = transactionPoktanCode
        ? row.poktanDetails.filter((candidate) =>
            normalizePoktanCode(candidate.kodePoktan) === transactionPoktanCode
          )
        : [];
      // Narrow only when a real e-RDKK code match exists. Otherwise retain
      // the main NIK + district + kiosk identity and distribute by quota.
      const eligibleCandidates = codeMatchedCandidates.length > 0
        ? codeMatchedCandidates
        : row.poktanDetails;
      let eligible = eligibleCandidates.map((candidate) => {
        const key = `${candidate.namaPoktan}::${candidate.kodeDesa}::${normalizePoktanCode(candidate.kodePoktan)}::${mt}::${fertilizer}`;
        return { candidate, key, capacity: remaining.get(key) || 0 };
      }).filter((item) => item.capacity > EPSILON);

      while (amountLeft > EPSILON && eligible.length > 0) {
        const totalCapacity = eligible.reduce((sum, item) => sum + item.capacity, 0);
        if (totalCapacity <= EPSILON) break;
        const amountThisPass = Math.min(amountLeft, totalCapacity);
        let allocatedThisPass = 0;
        for (const item of eligible) {
          const share = Math.min(item.capacity, amountThisPass * (item.capacity / totalCapacity));
          if (share <= EPSILON) continue;
          if (`${item.candidate.namaPoktan}::${item.candidate.kodeDesa}::${normalizePoktanCode(item.candidate.kodePoktan)}` === targetKey) {
            target[fertilizer] += share;
          }
          const nextCapacity = Math.max(0, item.capacity - share);
          remaining.set(item.key, nextCapacity);
          allocatedThisPass += share;
        }
        amountLeft = Math.max(0, amountLeft - allocatedThisPass);
        eligible = eligible.map((item) => ({ ...item, capacity: remaining.get(item.key) || 0 }))
          .filter((item) => item.capacity > EPSILON);
        if (allocatedThisPass <= EPSILON) break;
      }
    }
  };

  for (const month of months) {
    // i-Pubers is processed first so an exact e-RDKK code match can reserve
    // its corresponding quota. Kartu Tani then uses the remaining quota only.
    for (const tx of month.ipTransactions) addAllocated(ip, tx, month.musimTanam, 'ip');
    for (const tx of month.ktTransactions) addAllocated(kt, tx, month.musimTanam, 'kt');
  }
  finalizeBreakdownTotal(kt);
  finalizeBreakdownTotal(ip);
  return { kt, ip };
}
export function createEmptyBreakdown(): FertilizerBreakdown {
  return {
    urea: 0,
    npk: 0,
    za: 0,
    sp36: 0,
    organik: 0,
    organikCair: 0,
    npkFormula: 0,
    total: 0,
  };
}

export function finalizeBreakdownTotal(b: FertilizerBreakdown): FertilizerBreakdown {
  b.total =
    b.urea +
    b.npk +
    b.za +
    b.sp36 +
    b.organik +
    b.organikCair +
    b.npkFormula;
  return b;
}

export function sumBreakdowns(a: FertilizerBreakdown, b: FertilizerBreakdown): FertilizerBreakdown {
  return {
    urea: a.urea + b.urea,
    npk: a.npk + b.npk,
    za: a.za + b.za,
    sp36: a.sp36 + b.sp36,
    organik: a.organik + b.organik,
    organikCair: a.organikCair + b.organikCair,
    npkFormula: a.npkFormula + b.npkFormula,
    total: a.total + b.total,
  };
}

export function diffBreakdowns(
  alokasi: FertilizerBreakdown,
  tebus: FertilizerBreakdown
): FertilizerBreakdown {
  return {
    urea: alokasi.urea - tebus.urea,
    npk: alokasi.npk - tebus.npk,
    za: alokasi.za - tebus.za,
    sp36: alokasi.sp36 - tebus.sp36,
    organik: alokasi.organik - tebus.organik,
    organikCair: alokasi.organikCair - tebus.organikCair,
    npkFormula: alokasi.npkFormula - tebus.npkFormula,
    total: alokasi.total - tebus.total,
  };
}

const EPSILON = 0.01;

export function checkExceeded(
  alokasi: FertilizerBreakdown,
  tebus: FertilizerBreakdown
): { status: 'MELEBIHI' | 'SESUAI' | 'BELUM_TEBUS'; exceededList: string[] } {
  const exceededList: string[] = [];

  if (tebus.urea - alokasi.urea > EPSILON) {
    exceededList.push(`Urea (+${formatKg(tebus.urea - alokasi.urea)} Kg)`);
  }
  if (tebus.npk - alokasi.npk > EPSILON) {
    exceededList.push(`NPK (+${formatKg(tebus.npk - alokasi.npk)} Kg)`);
  }
  if (tebus.za - alokasi.za > EPSILON) {
    exceededList.push(`ZA (+${formatKg(tebus.za - alokasi.za)} Kg)`);
  }
  if (tebus.sp36 - alokasi.sp36 > EPSILON) {
    exceededList.push(`SP36 (+${formatKg(tebus.sp36 - alokasi.sp36)} Kg)`);
  }
  if (tebus.organik - alokasi.organik > EPSILON) {
    exceededList.push(`Organik (+${formatKg(tebus.organik - alokasi.organik)} Kg)`);
  }
  if (tebus.organikCair - alokasi.organikCair > EPSILON) {
    exceededList.push(`Organik Cair (+${formatKg(tebus.organikCair - alokasi.organikCair)} L)`);
  }
  if (tebus.npkFormula - alokasi.npkFormula > EPSILON) {
    exceededList.push(`NPK Formula Khusus (+${formatKg(tebus.npkFormula - alokasi.npkFormula)} Kg)`);
  }

  if (exceededList.length > 0 || tebus.total - alokasi.total > EPSILON) {
    return { status: 'MELEBIHI', exceededList };
  }
  if (tebus.total > EPSILON) {
    return { status: 'SESUAI', exceededList: [] };
  }
  return { status: 'BELUM_TEBUS', exceededList: [] };
}

function isCancelledStatus(status?: string): boolean {
  if (!status) return false;
  const s = status.trim().toLowerCase();
  return s === 'dibatalkan' || s === 'batal' || s === 'ditolak' || s === 'cancelled';
}

/**
 * Extracts normalized NIK/KTP digits strictly (never falls back to Nama Petani).
 */
export function cleanNikFast(s?: string): string {
  if (!s) return '';
  const digits = s.indexOf(' ') === -1 && /^\d+$/.test(s) ? s : s.replace(/[^\d]/g, '').trim();
  if (digits) return digits;
  return s.trim().toUpperCase();
}

function createInitialMonthlyMap(): Map<string, MonthlyMonitoringBreakdown> {
  const map = new Map<string, MonthlyMonitoringBreakdown>();
  for (let i = 0; i < BULAN_LIST.length; i++) {
    const bln = BULAN_LIST[i];
    const mt: 'MT1' | 'MT2' | 'MT3' = i < 4 ? 'MT1' : i < 8 ? 'MT2' : 'MT3';
    map.set(bln, {
      bulan: bln,
      musimTanam: mt,
      kt: createEmptyBreakdown(),
      ip: createEmptyBreakdown(),
      tebus: createEmptyBreakdown(),
      ktTxCount: 0,
      ipTxCount: 0,
      ktTransactions: [],
      ipTransactions: [],
    });
  }
  return map;
}

interface CompositeIdentityBucket {
  rowKey: string; // "${ktp}::${kiosKey}::${kecamatanKey}"
  ktp: string;
  namaPetani: string;
  kiosKey: string;
  kodeKios: string;
  namaKios: string;
  kabupaten: string;
  kecamatan: string;
  primaryNamaPoktan: string;
  primaryKodeDesa: string;
  primaryNamaDesa: string;
  poktanSet: Set<string>;
  desaSet: Set<string>;
  kodeDesaSet: Set<string>;
  gapoktanSet: Set<string>;
  komoditasSet: Set<string>;
  poktanDetailsMap: Map<string, PoktanDetailBreakdown>;
  isRegisteredInErdkk: boolean;
  erdkkRecordCount: number;
  firstTxBulanName?: string;
  isNonErdkkNewKiosWithSisa?: boolean;
  transferredFromKiosName?: string;
  sisaAtTx?: FertilizerBreakdown;
  luasLahanMT1: number;
  luasLahanMT2: number;
  luasLahanMT3: number;
  alokasiMT1: FertilizerBreakdown;
  alokasiMT2: FertilizerBreakdown;
  alokasiMT3: FertilizerBreakdown;
  monthlyMap: Map<string, MonthlyMonitoringBreakdown>;
  ktTransactions: TransaksiKartuTani[];
  ipTransactions: TransaksiIpubers[];
}

/**
 * Core Monitoring Calculation Engine:
 *
 * 1. Identitas Petani = Gabungan antara NIK/KTP dan PPTS/Pengecer (`rowKey = NIK::KiosKey::KecKey`).
 * 2. Jika seorang petani (NIK) terdaftar di lebih dari 1 Poktan pada PPTS/Pengecer yang sama,
 *    seluruh alokasinya diakumulasikan menjadi 1 dan transaksinya juga diakumulasikan menjadi 1,
 *    sehingga petani tidak terbaca melebihi alokasi selama alokasi dari poktan lainnya di PPTS tersebut masih ada.
 * 3. Rincian detail alokasi per Poktan tetap disimpan dalam `poktanDetails`, dan rincian transaksi
 *    lengkap tetap disimpan dalam `ktTransactions` dan `ipTransactions`.
 * 4. Jika petani terdaftar atau bertransaksi di lebih dari 1 Kios Pengecer yang BERBEDA (Multi-Kios),
 *    perhitungannya tetap dipisahkan per masing-masing Kios Pengecer (`isMultiKios = true`).
 */
export function computeKecamatanMonitoringData(
  farmers: FarmerAggregated[],
  records: PetaniRecord[],
  kartuTaniRecords: TransaksiKartuTani[],
  ipubersRecords: TransaksiIpubers[],
  selectedKabupaten: string,
  selectedKecamatan: string
): FarmerMonitoringRow[] {
  const isAllKec =
    !selectedKecamatan ||
    selectedKecamatan.toUpperCase() === 'ALL' ||
    selectedKecamatan.toLowerCase() === 'semua kecamatan' ||
    selectedKecamatan.toLowerCase() === 'semua';
  const targetKecKey = isAllKec ? '' : cleanKecamatanKey(selectedKecamatan);

  // Source e-RDKK records: prefer raw records array, fallback to farmers.flatMap
  const allSourceRecords: PetaniRecord[] =
    records && records.length > 0 ? records : farmers.flatMap((f) => f.records || []);
  // Keep the farmer identity index inside the active Kabupaten as well as Kecamatan.
  const sourceRecords: PetaniRecord[] = selectedKabupaten
    ? allSourceRecords.filter((record) => isSameKabupaten(record.kabupaten, selectedKabupaten))
    : allSourceRecords;

  // Global index of all e-RDKK records by clean NIK across all sourceRecords
  const erdkkRecordsByNik = new Map<string, PetaniRecord[]>();
  for (let i = 0; i < sourceRecords.length; i++) {
    const r = sourceRecords[i];
    const n = cleanNikFast(r.ktp);
    if (!n) continue;
    let list = erdkkRecordsByNik.get(n);
    if (!list) {
      list = [];
      erdkkRecordsByNik.set(n, list);
    }
    list.push(r);
  }

  // Map of Composite Identity Key ("NIK::KiosKey::KecKey") -> Bucket
  const identityMap = new Map<string, CompositeIdentityBucket>();
  // Index of buckets per NIK so we can detect Multi-Kios per NIK and match transactions accurately
  const bucketsByNik = new Map<string, CompositeIdentityBucket[]>();
  // Direct index for (NIK + canonical Kios identity + optional Kecamatan).
  // This preserves the isSameKios matching semantics while avoiding a linear
  // scan of every existing Kios bucket for each transaction.
  const identityBucketByNikKios = new Map<string, CompositeIdentityBucket>();
  // Known Kios keys in this Kecamatan
  const kecKiosKeys = new Set<string>();
  const kecKiosNames = new Set<string>();
  const kecDesaKeys = new Set<string>();
  const normalizeDesaKey = (value?: string) => (value || '').normalize('NFKC').trim().toLocaleLowerCase('id-ID').replace(/\s+/g, ' ');
  const isTransactionInTargetKecamatan = (
    nikRaw: string, kabupatenRaw: string | undefined, kecamatanRaw: string | undefined,
    kodeKiosRaw: string | undefined, namaKiosRaw: string | undefined, desaRaw: string | undefined
  ): boolean => {
    if (selectedKabupaten && kabupatenRaw && !isSameKabupaten(kabupatenRaw, selectedKabupaten)) return false;
    const txKecKey = cleanKecamatanKey(kecamatanRaw);
    // In tampilan semua kecamatan, transaksi lama tanpa kecamatan tidak boleh
    // ditebak masuk ke kecamatan pertama yang kebetulan ditemukan.
    if (!targetKecKey) return !!txKecKey;
    if (txKecKey) return txKecKey === targetKecKey;

    const registrations = erdkkRecordsByNik.get(cleanNikFast(nikRaw)) || [];
    const registeredKecamatans = new Set(registrations.map((record) => cleanKecamatanKey(record.kecamatan)).filter(Boolean));
    const desaKey = normalizeDesaKey(desaRaw);

    // Untuk NIK lintas kecamatan, bukti kios/desa harus menunjuk tepat ke satu
    // kecamatan. Nama kios yang kebetulan sama di dua kecamatan tidak cukup.
    if (registeredKecamatans.size > 1) {
      const matchingKiosRecords = registrations.filter((record) =>
        namaKiosRaw && isSameKios(record.kodeKios, record.namaKios, '', namaKiosRaw)
      );
      if (matchingKiosRecords.length > 0) {
        const matchingKecamatans = new Set(matchingKiosRecords.map((record) => cleanKecamatanKey(record.kecamatan)).filter(Boolean));
        return matchingKecamatans.size === 1 && matchingKecamatans.has(targetKecKey);
      }
      if (desaKey) {
        const matchingDesaRecords = registrations.filter((record) => {
          const recordCode = normalizeDesaKey(record.kodeDesa);
          const recordName = normalizeDesaKey(getResolvedNamaDesa(record.kodeDesa, record.kabupaten, record.kecamatan));
          return desaKey === recordCode || desaKey === recordName;
        });
        const matchingKecamatans = new Set(matchingDesaRecords.map((record) => cleanKecamatanKey(record.kecamatan)).filter(Boolean));
        return matchingDesaRecords.length > 0 && matchingKecamatans.size === 1 && matchingKecamatans.has(targetKecKey);
      }
      return false;
    }

    const kiosKey = getKiosIdentityKey(undefined, namaKiosRaw);
    if ((kodeKiosRaw || namaKiosRaw) && (kecKiosKeys.has(kiosKey) || kecKiosNames.has(normalizeDesaKey(namaKiosRaw)))) return true;
    if (desaKey && kecDesaKeys.has(desaKey)) return true;
    // Legacy transaksi hanya boleh masuk bila registrasi NIK menunjukkan satu kecamatan.
    return registeredKecamatans.size === 1 && registeredKecamatans.has(targetKecKey);
  };

  const getOrCreateIdentityBucket = (
    nikRaw: string,
    kodeKiosRaw: string | undefined,
    namaKiosRaw: string | undefined,
    isErdkk: boolean,
    meta: {
      namaPetani?: string;
      kabupaten?: string;
      kecamatan?: string;
      poktan?: string;
      gapoktan?: string;
      desa?: string;
      kodeDesa?: string;
      komoditas?: string;
      transactedFertilizers?: {
        urea?: number;
        npk?: number;
        za?: number;
        sp36?: number;
        organik?: number;
        organikCair?: number;
        npkFormula?: number;
      };
    }
  ): CompositeIdentityBucket => {
    const cleanNik = cleanNikFast(nikRaw);
    // Keep kiosk code as display metadata only; identity keys below are name-only.
    const cleanKode = cleanKiosCode(kodeKiosRaw || '');
    const resolvedNama = resolveKiosName('', namaKiosRaw);
    const candidateKiosKey = getKiosIdentityKey(undefined, resolvedNama);

    const existingListForNik = bucketsByNik.get(cleanNik) || [];
    const firstFallbackBucket = existingListForNik[0];

    const effectiveKec =
      (targetKecKey ? selectedKecamatan : '') ||
      meta.kecamatan ||
      (isErdkk ? selectedKecamatan : '') ||
      firstFallbackBucket?.kecamatan ||
      selectedKecamatan ||
      'Rawamerta';
    const effectiveKecKey = cleanKecamatanKey(effectiveKec);
    // Metadata fallback harus berasal dari kecamatan yang sama, bukan bucket
    // NIK yang kebetulan dibuat lebih dulu di kecamatan lain.
    const fallbackBucket =
      existingListForNik.find((bucket) => cleanKecamatanKey(bucket.kecamatan) === effectiveKecKey) ||
      (targetKecKey || meta.kecamatan ? undefined : firstFallbackBucket);

    const cleanPoktan = (meta.poktan || '').trim() || (fallbackBucket?.primaryNamaPoktan || 'Tanpa Poktan');
    const rawKodeDesa = (meta.kodeDesa || meta.desa || '').trim() || (fallbackBucket?.primaryKodeDesa || '-');
    const resolvedNamaDesa = getResolvedNamaDesa(
      rawKodeDesa,
      meta.kabupaten || fallbackBucket?.kabupaten || selectedKabupaten,
      effectiveKec
    );

    // 1. Cek bucket berdasarkan identitas kios kanonis. getKiosIdentityKey
    // menggunakan aturan normalisasi nama/kode yang sama dengan isSameKios.
    // Kunci kecamatan hanya dipakai saat perhitungan dibatasi ke satu kecamatan,
    // sama seperti kondisi filter pada pencarian bucket sebelumnya.
    const kiosBucketIndexKey = `${cleanNik}::${candidateKiosKey}::${effectiveKecKey}`;
    let existingKiosBucket = identityBucketByNikKios.get(kiosBucketIndexKey);
    if (!existingKiosBucket) {
      // Fallback untuk alias lama yang identitas kiosnya berubah dari DEFAULT_KIOS
      // menjadi kode/nama eksplisit. Cache hasilnya agar transaksi berikutnya O(1).
      existingKiosBucket = existingListForNik.find((b) => {
        const matchKios = isSameKios(b.kodeKios, b.namaKios, '', resolvedNama);
        if (!matchKios) return false;
        if (cleanKecamatanKey(b.kecamatan) !== effectiveKecKey) return false;
        return true;
      });
      if (existingKiosBucket) identityBucketByNikKios.set(kiosBucketIndexKey, existingKiosBucket);
    }

    if (existingKiosBucket) {
      if (existingKiosBucket.kodeKios === '-' && cleanKode) {
        existingKiosBucket.kodeKios = cleanKode;
      }
      if (isErdkk) existingKiosBucket.isRegisteredInErdkk = true;
      if (
        meta.namaPetani &&
        (!existingKiosBucket.namaPetani ||
          existingKiosBucket.namaPetani === '-' ||
          existingKiosBucket.namaPetani === 'Petani')
      ) {
        existingKiosBucket.namaPetani = meta.namaPetani;
      }
      return existingKiosBucket;
    }

    // 2. Jika transaksi (!isErdkk) dan kios tidak spesifik (tidak tercantum nama/kode kios pada transaksi):
    if (!isErdkk && candidateKiosKey === 'DEFAULT_KIOS' && existingListForNik.length === 1) {
      const singleBucket = existingListForNik[0];
      if (cleanKode && singleBucket.kodeKios === '-') singleBucket.kodeKios = cleanKode;
      return singleBucket;
    }

    // 3. Jika belum ada bucket untuk (NIK + Kios Pengecer ini), buat bucket baru:
    const directRowKey = `${cleanNik}::${candidateKiosKey}::${effectiveKecKey}`;
    const newBucket: CompositeIdentityBucket = {
      rowKey: directRowKey,
      ktp: cleanNik,
      namaPetani:
        (meta.namaPetani && meta.namaPetani !== 'Petani' ? meta.namaPetani : '') ||
        fallbackBucket?.namaPetani ||
        meta.namaPetani ||
        '-',
      kiosKey: candidateKiosKey,
      kodeKios: cleanKode || '-',
      namaKios: resolvedNama,
      kabupaten:
        meta.kabupaten ||
        fallbackBucket?.kabupaten ||
        selectedKabupaten ||
        'Kabupaten Karawang',
      kecamatan: effectiveKec,
      primaryNamaPoktan: cleanPoktan,
      primaryKodeDesa: rawKodeDesa,
      primaryNamaDesa: resolvedNamaDesa,
      poktanSet: new Set<string>(),
      desaSet: new Set<string>(),
      kodeDesaSet: new Set<string>(),
      gapoktanSet: new Set<string>(),
      komoditasSet: new Set<string>(),
      poktanDetailsMap: new Map<string, PoktanDetailBreakdown>(),
      isRegisteredInErdkk: isErdkk,
      erdkkRecordCount: 0,
      luasLahanMT1: 0,
      luasLahanMT2: 0,
      luasLahanMT3: 0,
      alokasiMT1: createEmptyBreakdown(),
      alokasiMT2: createEmptyBreakdown(),
      alokasiMT3: createEmptyBreakdown(),
      monthlyMap: createInitialMonthlyMap(),
      ktTransactions: [],
      ipTransactions: [],
    };

    if (cleanPoktan && cleanPoktan !== 'Tanpa Poktan') newBucket.poktanSet.add(`${cleanPoktan}::${normalizeDesaKey(rawKodeDesa)}`);
    if (resolvedNamaDesa && resolvedNamaDesa !== '-') newBucket.desaSet.add(resolvedNamaDesa);
    if (rawKodeDesa && rawKodeDesa !== '-') newBucket.kodeDesaSet.add(rawKodeDesa);
    if (meta.gapoktan && meta.gapoktan !== '-') newBucket.gapoktanSet.add(meta.gapoktan.trim());

    identityMap.set(directRowKey, newBucket);
    identityBucketByNikKios.set(kiosBucketIndexKey, newBucket);
    if (existingListForNik.length === 0) {
      bucketsByNik.set(cleanNik, [newBucket]);
    } else {
      existingListForNik.push(newBucket);
    }

    return newBucket;
  };

  // ============================================================================
  // STEP 1: Hitung Alokasi Petani (Akumulasi e-RDKK per NIK + PPTS)
  //         Petani yang terdaftar di >1 Poktan dalam 1 PPTS total alokasinya
  //         diakumulasi menjadi 1, dengan rincian per Poktan tersimpan lengkap!
  // ============================================================================
  for (let i = 0; i < sourceRecords.length; i++) {
    const r = sourceRecords[i];
    if (targetKecKey) {
      const rKecKey = cleanKecamatanKey(r.kecamatan);
      if (rKecKey !== targetKecKey) continue;
    }
    const fNik = cleanNikFast(r.ktp);
    if (!fNik) continue;

    if (r.kodeKios || r.namaKios) {
      kecKiosKeys.add(getKiosIdentityKey(undefined, r.namaKios));
    }
    if (r.namaKios) kecKiosNames.add(normalizeDesaKey(r.namaKios));
    if (r.kodeDesa) kecDesaKeys.add(normalizeDesaKey(r.kodeDesa));

    const bucket = getOrCreateIdentityBucket(fNik, r.kodeKios, r.namaKios, true, {
      namaPetani: r.namaPetani,
      kabupaten: r.kabupaten,
      kecamatan: r.kecamatan,
      poktan: r.namaPoktan,
      gapoktan: r.gapoktan,
      desa: r.kodeDesa,
      kodeDesa: r.kodeDesa,
    });

    bucket.erdkkRecordCount++;
    if (r.namaPetani && (!bucket.namaPetani || bucket.namaPetani === '-')) {
      bucket.namaPetani = r.namaPetani;
    }

    const cleanRNomPoktan = (r.namaPoktan || '').trim() || 'Tanpa Poktan';
    const rawRKodeDesa = (r.kodeDesa || '').trim();
    bucket.poktanSet.add(`${cleanRNomPoktan}::${normalizeDesaKey(rawRKodeDesa)}`);

    if (rawRKodeDesa) bucket.kodeDesaSet.add(rawRKodeDesa);
    const resRDesa = getResolvedNamaDesa(
      rawRKodeDesa,
      r.kabupaten || selectedKabupaten,
      r.kecamatan || selectedKecamatan
    );
    if (resRDesa && resRDesa !== '-') bucket.desaSet.add(resRDesa);

    if (r.gapoktan) bucket.gapoktanSet.add(r.gapoktan.trim());
    if (r.komoditasMT1) bucket.komoditasSet.add(r.komoditasMT1.trim());
    if (r.komoditasMT2) bucket.komoditasSet.add(r.komoditasMT2.trim());
    if (r.komoditasMT3) bucket.komoditasSet.add(r.komoditasMT3.trim());

    const rLuas1 = Number(r.luasLahanMT1) || 0;
    const rLuas2 = Number(r.luasLahanMT2) || 0;
    const rLuas3 = Number(r.luasLahanMT3) || 0;
    bucket.luasLahanMT1 += rLuas1;
    bucket.luasLahanMT2 += rLuas2;
    bucket.luasLahanMT3 += rLuas3;

    // Akumulasi MT1 pupuk ke bucket total (NIK + PPTS):
    bucket.alokasiMT1.urea += Number(r.pupukUreaMT1) || 0;
    bucket.alokasiMT1.npk += Number(r.pupukNpkMT1) || 0;
    bucket.alokasiMT1.za += Number(r.pupukZaMT1) || 0;
    bucket.alokasiMT1.sp36 += Number(r.pupukSp36MT1) || 0;
    bucket.alokasiMT1.organik += Number(r.pupukOrganikMT1) || 0;
    bucket.alokasiMT1.organikCair += Number(r.pupukOrganikCairMT1) || 0;
    bucket.alokasiMT1.npkFormula += Number(r.pupukNpkFormulaMT1) || 0;

    // Akumulasi MT2 pupuk ke bucket total (NIK + PPTS):
    bucket.alokasiMT2.urea += Number(r.pupukUreaMT2) || 0;
    bucket.alokasiMT2.npk += Number(r.pupukNpkMT2) || 0;
    bucket.alokasiMT2.za += Number(r.pupukZaMT2) || 0;
    bucket.alokasiMT2.sp36 += Number(r.pupukSp36MT2) || 0;
    bucket.alokasiMT2.organik += Number(r.pupukOrganikMT2) || 0;
    bucket.alokasiMT2.organikCair += Number(r.pupukOrganikCairMT2) || 0;
    bucket.alokasiMT2.npkFormula += Number(r.pupukNpkFormulaMT2) || 0;

    // Akumulasi MT3 pupuk ke bucket total (NIK + PPTS):
    bucket.alokasiMT3.urea += Number(r.pupukUreaMT3) || 0;
    bucket.alokasiMT3.npk += Number(r.pupukNpkMT3) || 0;
    bucket.alokasiMT3.za += Number(r.pupukZaMT3) || 0;
    bucket.alokasiMT3.sp36 += Number(r.pupukSp36MT3) || 0;
    bucket.alokasiMT3.organik += Number(r.pupukOrganikMT3) || 0;
    bucket.alokasiMT3.organikCair += Number(r.pupukOrganikCairMT3) || 0;
    bucket.alokasiMT3.npkFormula += Number(r.pupukNpkFormulaMT3) || 0;

    // Rincian Alokasi Per Kelompok Tani (Poktan Detail Breakdown)
    const cleanRKodePoktan = (r.kodePoktan || '').trim();
    const poktanDesaKey = `${cleanRNomPoktan.trim().toLocaleUpperCase('id-ID')}::${normalizeDesaKey(rawRKodeDesa)}`;
    let pDetail = bucket.poktanDetailsMap.get(poktanDesaKey);
    if (!pDetail) {
      pDetail = {
        namaPoktan: cleanRNomPoktan,
        kodePoktan: cleanRKodePoktan,
        kodeDesa: rawRKodeDesa || '-',
        namaDesa: resRDesa || '-',
        desa: resRDesa ? (rawRKodeDesa ? `${resRDesa} (${rawRKodeDesa})` : resRDesa) : (rawRKodeDesa || '-'),
        gapoktan: (r.gapoktan || '').trim() || '-',
        komoditasList: [],
        luasLahanMT1: 0,
        luasLahanMT2: 0,
        luasLahanMT3: 0,
        alokasiMT1: createEmptyBreakdown(),
        alokasiMT2: createEmptyBreakdown(),
        alokasiMT3: createEmptyBreakdown(),
        alokasiTahunan: createEmptyBreakdown(),
        erdkkRecordCount: 0,
      };
      bucket.poktanDetailsMap.set(poktanDesaKey, pDetail);
    }
    pDetail.erdkkRecordCount++;
    pDetail.luasLahanMT1 += rLuas1;
    pDetail.luasLahanMT2 += rLuas2;
    pDetail.luasLahanMT3 += rLuas3;
    if (r.gapoktan && pDetail.gapoktan === '-') pDetail.gapoktan = r.gapoktan.trim();
    if (r.komoditasMT1 && !pDetail.komoditasList.includes(r.komoditasMT1.trim())) pDetail.komoditasList.push(r.komoditasMT1.trim());
    if (r.komoditasMT2 && !pDetail.komoditasList.includes(r.komoditasMT2.trim())) pDetail.komoditasList.push(r.komoditasMT2.trim());
    if (r.komoditasMT3 && !pDetail.komoditasList.includes(r.komoditasMT3.trim())) pDetail.komoditasList.push(r.komoditasMT3.trim());

    pDetail.alokasiMT1.urea += Number(r.pupukUreaMT1) || 0;
    pDetail.alokasiMT1.npk += Number(r.pupukNpkMT1) || 0;
    pDetail.alokasiMT1.za += Number(r.pupukZaMT1) || 0;
    pDetail.alokasiMT1.sp36 += Number(r.pupukSp36MT1) || 0;
    pDetail.alokasiMT1.organik += Number(r.pupukOrganikMT1) || 0;
    pDetail.alokasiMT1.organikCair += Number(r.pupukOrganikCairMT1) || 0;
    pDetail.alokasiMT1.npkFormula += Number(r.pupukNpkFormulaMT1) || 0;

    pDetail.alokasiMT2.urea += Number(r.pupukUreaMT2) || 0;
    pDetail.alokasiMT2.npk += Number(r.pupukNpkMT2) || 0;
    pDetail.alokasiMT2.za += Number(r.pupukZaMT2) || 0;
    pDetail.alokasiMT2.sp36 += Number(r.pupukSp36MT2) || 0;
    pDetail.alokasiMT2.organik += Number(r.pupukOrganikMT2) || 0;
    pDetail.alokasiMT2.organikCair += Number(r.pupukOrganikCairMT2) || 0;
    pDetail.alokasiMT2.npkFormula += Number(r.pupukNpkFormulaMT2) || 0;

    pDetail.alokasiMT3.urea += Number(r.pupukUreaMT3) || 0;
    pDetail.alokasiMT3.npk += Number(r.pupukNpkMT3) || 0;
    pDetail.alokasiMT3.za += Number(r.pupukZaMT3) || 0;
    pDetail.alokasiMT3.sp36 += Number(r.pupukSp36MT3) || 0;
    pDetail.alokasiMT3.organik += Number(r.pupukOrganikMT3) || 0;
    pDetail.alokasiMT3.organikCair += Number(r.pupukOrganikCairMT3) || 0;
    pDetail.alokasiMT3.npkFormula += Number(r.pupukNpkFormulaMT3) || 0;
  }

  // ============================================================================
  // STEP 2: Hitung Transaksi Kartu Tani berdasarkan (NIK/KTP + PPTS Per Kecamatan)
  //         Diakumulasikan ke dalam bucket PPTS petani tersebut,
  //         namun tetap menyimpan catatan detail setiap transaksi!
  // ============================================================================
  for (let i = 0; i < kartuTaniRecords.length; i++) {
    const kt = kartuTaniRecords[i];
    if (isCancelledStatus(kt.status)) continue;

    const txNik = cleanNikFast(kt.nik);
    if (!txNik) continue;

    if (!isTransactionInTargetKecamatan(txNik, kt.kabupaten, kt.kecamatan, kt.kodeKios, kt.namaKios, kt.desa || kt.kodeDesa)) continue;

    const ktFertilizers = {
      urea: Number(kt.urea) || 0,
      npk: Number(kt.npk) || 0,
      za: Number(kt.za) || 0,
      sp36: Number(kt.sp36) || 0,
      organik: Number(kt.organik) || 0,
      organikCair: Number(kt.organikCair) || 0,
      npkFormula: Number(kt.npkFormula) || 0,
    };

    const bucket = getOrCreateIdentityBucket(txNik, kt.kodeKios, kt.namaKios, false, {
      namaPetani: kt.namaPetani,
      kabupaten: kt.kabupaten,
      kecamatan: kt.kecamatan || selectedKecamatan,
      poktan: kt.poktan,
      desa: kt.desa || kt.kodeDesa,
      kodeDesa: kt.kodeDesa,
      transactedFertilizers: ktFertilizers,
    });

    bucket.ktTransactions.push(kt);

    const bulanName = normalizeBulan(kt.bulan, kt.tglTebus) || getBulanFromDate(kt.tglTebus);
    const monthEntry = bucket.monthlyMap.get(bulanName) || bucket.monthlyMap.get('Januari')!;

    monthEntry.ktTxCount++;
    monthEntry.ktTransactions.push(kt);
    monthEntry.kt.urea += Number(kt.urea) || 0;
    monthEntry.kt.npk += Number(kt.npk) || 0;
    monthEntry.kt.za += Number(kt.za) || 0;
    monthEntry.kt.sp36 += Number(kt.sp36) || 0;
    monthEntry.kt.organik += Number(kt.organik) || 0;
    monthEntry.kt.organikCair += Number(kt.organikCair) || 0;
    monthEntry.kt.npkFormula += Number(kt.npkFormula) || 0;
  }

  // ============================================================================
  // STEP 3: Hitung Transaksi i-Pubers berdasarkan (NIK/KTP + PPTS Per Kecamatan)
  //         Diakumulasikan ke dalam bucket PPTS petani tersebut,
  //         namun tetap menyimpan catatan detail setiap transaksi!
  // ============================================================================
  for (let i = 0; i < ipubersRecords.length; i++) {
    const ip = ipubersRecords[i];
    if (isCancelledStatus(ip.status)) continue;

    const txNik = cleanNikFast(ip.nik);
    if (!txNik) continue;

    if (!isTransactionInTargetKecamatan(txNik, ip.kabupaten, ip.kecamatan, ip.kodeKios, ip.namaKios, ip.desa || ip.kodeDesa)) continue;

    const ipFertilizers = {
      urea: Number(ip.urea) || 0,
      npk: Number(ip.npk) || 0,
      za: Number(ip.za) || 0,
      sp36: Number(ip.sp36) || 0,
      organik: Number(ip.organik) || 0,
      organikCair: Number(ip.organikCair) || 0,
      npkFormula: Number(ip.npkFormula) || 0,
    };

    const bucket = getOrCreateIdentityBucket(txNik, ip.kodeKios, ip.namaKios, false, {
      namaPetani: ip.namaPetani,
      kabupaten: ip.kabupaten,
      kecamatan: ip.kecamatan || selectedKecamatan,
      poktan: ip.poktan,
      desa: ip.desa || ip.kodeDesa,
      kodeDesa: ip.kodeDesa,
      komoditas: ip.komoditas,
      transactedFertilizers: ipFertilizers,
    });

    if (ip.komoditas && ip.komoditas !== '-') {
      bucket.komoditasSet.add(ip.komoditas.trim());
    }
    bucket.ipTransactions.push(ip);

    const bulanName = normalizeBulan(ip.bulan, ip.tglTebus) || getBulanFromDate(ip.tglTebus);
    const monthEntry = bucket.monthlyMap.get(bulanName) || bucket.monthlyMap.get('Januari')!;

    monthEntry.ipTxCount++;
    monthEntry.ipTransactions.push(ip);
    monthEntry.ip.urea += Number(ip.urea) || 0;
    monthEntry.ip.npk += Number(ip.npk) || 0;
    monthEntry.ip.za += Number(ip.za) || 0;
    monthEntry.ip.sp36 += Number(ip.sp36) || 0;
    monthEntry.ip.organik += Number(ip.organik) || 0;
    monthEntry.ip.organikCair += Number(ip.organikCair) || 0;
    monthEntry.ip.npkFormula += Number(ip.npkFormula) || 0;
  }

  // ============================================================================
  // STEP 4: Finalisasi Perhitungan Per Identitas (NIK/KTP + PPTS)
  //         Per Bulan -> Per Musim Tanam (MT1, MT2, MT3) -> 1 Tahun
  //         Jika petani terdaftar e-RDKK bertransaksi di Pengecer Baru (non e-RDKK),
  //         alokasi di Pengecer Baru dihitung berdasarkan sisa alokasi petani sejak transaksi pertama di Pengecer Baru!
  // ============================================================================
  for (const [nik, nikBuckets] of bucketsByNik.entries()) {
    const regBuckets = nikBuckets.filter((b) => b.isRegisteredInErdkk);
    const nonRegBuckets = nikBuckets.filter(
      (b) => !b.isRegisteredInErdkk && (b.ktTransactions.length > 0 || b.ipTransactions.length > 0)
    );

    const nikKecamatanScopeCount = new Set(nikBuckets.map((bucket) => cleanKecamatanKey(bucket.kecamatan))).size;
    // Transfer sisa hanya aman jika seluruh bucket NIK berada pada satu kecamatan;
    // selain itu alokasi lintas kecamatan tidak boleh dipakai sebagai sumber.
    if (nonRegBuckets.length > 0 && nikKecamatanScopeCount === 1) {
      let regAlokMT1 = createEmptyBreakdown();
      let regAlokMT2 = createEmptyBreakdown();
      let regAlokMT3 = createEmptyBreakdown();
      let regKiosNames = '';
      let refErdkkRecord: PetaniRecord | undefined;
      let registeredSourceKiosKey = '';

      if (regBuckets.length === 1) {
        const rb = regBuckets[0];
        regAlokMT1 = sumBreakdowns(regAlokMT1, rb.alokasiMT1);
        regAlokMT2 = sumBreakdowns(regAlokMT2, rb.alokasiMT2);
        regAlokMT3 = sumBreakdowns(regAlokMT3, rb.alokasiMT3);
        regKiosNames = rb.namaKios;
        registeredSourceKiosKey = rb.kiosKey;
      }


      finalizeBreakdownTotal(regAlokMT1);
      finalizeBreakdownTotal(regAlokMT2);
      finalizeBreakdownTotal(regAlokMT3);
      const regAlokTahunan = sumBreakdowns(sumBreakdowns(regAlokMT1, regAlokMT2), regAlokMT3);

      if (regAlokTahunan.total > 0) {
        for (const nrb of nonRegBuckets) {
          let firstTxMonthIdx = 11;
          for (let m = 0; m < BULAN_LIST.length; m++) {
            const bln = BULAN_LIST[m];
            const mEntry = nrb.monthlyMap.get(bln);
            if (mEntry && (mEntry.ktTxCount > 0 || mEntry.ipTxCount > 0)) {
              firstTxMonthIdx = m;
              break;
            }
          }

          let priorTebus = createEmptyBreakdown();
          if (regBuckets.length > 0) {
            for (const rb of regBuckets) {
              for (const kt of rb.ktTransactions) {
                priorTebus.urea += Number(kt.urea) || 0;
                priorTebus.npk += Number(kt.npk) || 0;
                priorTebus.za += Number(kt.za) || 0;
                priorTebus.sp36 += Number(kt.sp36) || 0;
                priorTebus.organik += Number(kt.organik) || 0;
                priorTebus.organikCair += Number(kt.organikCair) || 0;
                priorTebus.npkFormula += Number(kt.npkFormula) || 0;
              }
              for (const ip of rb.ipTransactions) {
                priorTebus.urea += Number(ip.urea) || 0;
                priorTebus.npk += Number(ip.npk) || 0;
                priorTebus.za += Number(ip.za) || 0;
                priorTebus.sp36 += Number(ip.sp36) || 0;
                priorTebus.organik += Number(ip.organik) || 0;
                priorTebus.organikCair += Number(ip.organikCair) || 0;
                priorTebus.npkFormula += Number(ip.npkFormula) || 0;
              }
            }
          } else {
            // Hitung transaksi di kios sebelumnya dari riwayat transaksi petani
            for (let i = 0; i < kartuTaniRecords.length; i++) {
              const kt = kartuTaniRecords[i];
              if (cleanNikFast(kt.nik) === nik && isTransactionInTargetKecamatan(kt.nik, kt.kabupaten, kt.kecamatan, kt.kodeKios, kt.namaKios, kt.desa || kt.kodeDesa)) {
                const kKey = getKiosIdentityKey(undefined, kt.namaKios);
                if (registeredSourceKiosKey && kKey === registeredSourceKiosKey) {
                  priorTebus.urea += Number(kt.urea) || 0;
                  priorTebus.npk += Number(kt.npk) || 0;
                  priorTebus.za += Number(kt.za) || 0;
                  priorTebus.sp36 += Number(kt.sp36) || 0;
                  priorTebus.organik += Number(kt.organik) || 0;
                  priorTebus.organikCair += Number(kt.organikCair) || 0;
                  priorTebus.npkFormula += Number(kt.npkFormula) || 0;
                }
              }
            }
            for (let i = 0; i < ipubersRecords.length; i++) {
              const ip = ipubersRecords[i];
              if (cleanNikFast(ip.nik) === nik && isTransactionInTargetKecamatan(ip.nik, ip.kabupaten, ip.kecamatan, ip.kodeKios, ip.namaKios, ip.desa || ip.kodeDesa)) {
                const kKey = getKiosIdentityKey(undefined, ip.namaKios);
                if (registeredSourceKiosKey && kKey === registeredSourceKiosKey) {
                  priorTebus.urea += Number(ip.urea) || 0;
                  priorTebus.npk += Number(ip.npk) || 0;
                  priorTebus.za += Number(ip.za) || 0;
                  priorTebus.sp36 += Number(ip.sp36) || 0;
                  priorTebus.organik += Number(ip.organik) || 0;
                  priorTebus.organikCair += Number(ip.organikCair) || 0;
                  priorTebus.npkFormula += Number(ip.npkFormula) || 0;
                }
              }
            }
          }
          finalizeBreakdownTotal(priorTebus);

          const sisaAtTxRaw = diffBreakdowns(regAlokTahunan, priorTebus);
          const sisaAtTx: FertilizerBreakdown = {
            urea: Math.max(0, sisaAtTxRaw.urea),
            npk: Math.max(0, sisaAtTxRaw.npk),
            za: Math.max(0, sisaAtTxRaw.za),
            sp36: Math.max(0, sisaAtTxRaw.sp36),
            organik: Math.max(0, sisaAtTxRaw.organik),
            organikCair: Math.max(0, sisaAtTxRaw.organikCair),
            npkFormula: Math.max(0, sisaAtTxRaw.npkFormula),
            total: 0,
          };
          finalizeBreakdownTotal(sisaAtTx);

          nrb.firstTxBulanName = BULAN_LIST[firstTxMonthIdx] || 'Oktober';
          nrb.isNonErdkkNewKiosWithSisa = true;
          nrb.transferredFromKiosName = regKiosNames || 'Pengecer Sebelumnya';
          nrb.sisaAtTx = sisaAtTx;

          if (firstTxMonthIdx >= 8) {
            nrb.alokasiMT3 = { ...sisaAtTx };
            nrb.alokasiMT1 = createEmptyBreakdown();
            nrb.alokasiMT2 = createEmptyBreakdown();
          } else if (firstTxMonthIdx >= 4) {
            nrb.alokasiMT2 = { ...sisaAtTx };
            nrb.alokasiMT3 = { ...sisaAtTx };
            nrb.alokasiMT1 = createEmptyBreakdown();
          } else {
            nrb.alokasiMT1 = { ...sisaAtTx };
            nrb.alokasiMT2 = { ...sisaAtTx };
            nrb.alokasiMT3 = { ...sisaAtTx };
          }

          // Rincian Poktan & Desa untuk Pengecer Baru
          const refBucket = regBuckets[0];
          const primaryPoktan = (nrb.primaryNamaPoktan && nrb.primaryNamaPoktan !== 'Tanpa Poktan'
            ? nrb.primaryNamaPoktan
            : refBucket?.primaryNamaPoktan || refErdkkRecord?.namaPoktan || 'Tanpa Poktan').trim();
          const primaryKodeDesa = (nrb.primaryKodeDesa && nrb.primaryKodeDesa !== '-'
            ? nrb.primaryKodeDesa
            : refBucket?.primaryKodeDesa || refErdkkRecord?.kodeDesa || '-').trim();
          const primaryNamaDesa = (nrb.primaryNamaDesa && nrb.primaryNamaDesa !== '-'
            ? nrb.primaryNamaDesa
            : refBucket?.primaryNamaDesa || (refErdkkRecord?.kodeDesa ? getResolvedNamaDesa(refErdkkRecord.kodeDesa, '') : '-')).trim();
          const desaLabel = primaryNamaDesa !== '-'
            ? primaryKodeDesa !== '-' ? `${primaryNamaDesa} (${primaryKodeDesa})` : primaryNamaDesa
            : primaryKodeDesa;

          nrb.primaryNamaPoktan = primaryPoktan;
          nrb.primaryKodeDesa = primaryKodeDesa;
          nrb.primaryNamaDesa = primaryNamaDesa;
          nrb.poktanSet.add(`${primaryPoktan}::${normalizeDesaKey(primaryKodeDesa)}`);
          if (primaryNamaDesa !== '-') nrb.desaSet.add(primaryNamaDesa);
          if (primaryKodeDesa !== '-') nrb.kodeDesaSet.add(primaryKodeDesa);

          const primaryPoktanDesaKey = `${primaryPoktan.trim().toLocaleUpperCase('id-ID')}::${normalizeDesaKey(primaryKodeDesa)}`;
          let pDetail = nrb.poktanDetailsMap.get(primaryPoktanDesaKey);
          if (!pDetail) {
            pDetail = {
              namaPoktan: primaryPoktan,
              kodePoktan: refErdkkRecord?.kodePoktan || '',
              kodeDesa: primaryKodeDesa,
              namaDesa: primaryNamaDesa,
              desa: desaLabel,
              gapoktan: Array.from(nrb.gapoktanSet).join(', ') || (refBucket ? Array.from(refBucket.gapoktanSet).join(', ') : refErdkkRecord?.gapoktan || '-'),
              komoditasList: Array.from(nrb.komoditasSet).length > 0 ? Array.from(nrb.komoditasSet) : (refBucket ? Array.from(refBucket.komoditasSet) : []),
              luasLahanMT1: 0,
              luasLahanMT2: 0,
              luasLahanMT3: 0,
              alokasiMT1: { ...nrb.alokasiMT1 },
              alokasiMT2: { ...nrb.alokasiMT2 },
              alokasiMT3: { ...nrb.alokasiMT3 },
              alokasiTahunan: { ...sisaAtTx },
              erdkkRecordCount: 0,
            };
            nrb.poktanDetailsMap.set(primaryPoktanDesaKey, pDetail);
          } else {
            pDetail.alokasiMT1 = { ...nrb.alokasiMT1 };
            pDetail.alokasiMT2 = { ...nrb.alokasiMT2 };
            pDetail.alokasiMT3 = { ...nrb.alokasiMT3 };
            pDetail.alokasiTahunan = { ...sisaAtTx };
          }
        }
      }
    }
  }

  const finalizedByRowKey = new Map<string, FarmerKiosMonitoring>();
  const finalizedListByNik = new Map<string, FarmerKiosMonitoring[]>();

  for (const b of identityMap.values()) {
    finalizeBreakdownTotal(b.alokasiMT1);
    finalizeBreakdownTotal(b.alokasiMT2);
    finalizeBreakdownTotal(b.alokasiMT3);
    const alokasiTahunan = b.isNonErdkkNewKiosWithSisa && b.sisaAtTx
      ? { ...b.sisaAtTx }
      : sumBreakdowns(sumBreakdowns(b.alokasiMT1, b.alokasiMT2), b.alokasiMT3);

    // Finalisasi rincian alokasi per Poktan
    const poktanDetails: PoktanDetailBreakdown[] = [];
    for (const p of b.poktanDetailsMap.values()) {
      finalizeBreakdownTotal(p.alokasiMT1);
      finalizeBreakdownTotal(p.alokasiMT2);
      finalizeBreakdownTotal(p.alokasiMT3);
      p.alokasiTahunan = b.isNonErdkkNewKiosWithSisa && b.sisaAtTx
        ? { ...b.sisaAtTx }
        : sumBreakdowns(sumBreakdowns(p.alokasiMT1, p.alokasiMT2), p.alokasiMT3);
      poktanDetails.push(p);
    }
    poktanDetails.sort((a, b) => a.namaPoktan.localeCompare(b.namaPoktan));

    const poktanList = Array.from(new Set(
      poktanDetails.map((detail) =>
        detail.namaDesa && detail.namaDesa !== '-'
          ? `${detail.namaPoktan} — ${detail.namaDesa}`
          : detail.namaPoktan
      )
    ));
    const isMultiPoktanInSameKios = poktanDetails.length > 1;

    let ktMT1 = createEmptyBreakdown();
    let ktMT2 = createEmptyBreakdown();
    let ktMT3 = createEmptyBreakdown();

    let ipMT1 = createEmptyBreakdown();
    let ipMT2 = createEmptyBreakdown();
    let ipMT3 = createEmptyBreakdown();

    const monthlyBreakdowns: MonthlyMonitoringBreakdown[] = [];

    for (let mIdx = 0; mIdx < BULAN_LIST.length; mIdx++) {
      const bln = BULAN_LIST[mIdx];
      const mEntry = b.monthlyMap.get(bln)!;
      finalizeBreakdownTotal(mEntry.kt);
      finalizeBreakdownTotal(mEntry.ip);
      mEntry.tebus = sumBreakdowns(mEntry.kt, mEntry.ip);
      monthlyBreakdowns.push(mEntry);

      const mt = mEntry.musimTanam || getMusimTanamFromDate(undefined, bln);
      if (mt === 'MT1') {
        ktMT1 = sumBreakdowns(ktMT1, mEntry.kt);
        ipMT1 = sumBreakdowns(ipMT1, mEntry.ip);
      } else if (mt === 'MT2') {
        ktMT2 = sumBreakdowns(ktMT2, mEntry.kt);
        ipMT2 = sumBreakdowns(ipMT2, mEntry.ip);
      } else {
        ktMT3 = sumBreakdowns(ktMT3, mEntry.kt);
        ipMT3 = sumBreakdowns(ipMT3, mEntry.ip);
      }
    }

    const ktTahunan = sumBreakdowns(sumBreakdowns(ktMT1, ktMT2), ktMT3);
    const ipTahunan = sumBreakdowns(sumBreakdowns(ipMT1, ipMT2), ipMT3);

    const tebusMT1 = sumBreakdowns(ktMT1, ipMT1);
    const tebusMT2 = sumBreakdowns(ktMT2, ipMT2);
    const tebusMT3 = sumBreakdowns(ktMT3, ipMT3);
    const tebusTahunan = sumBreakdowns(ktTahunan, ipTahunan);

    const sisaMT1 = diffBreakdowns(b.alokasiMT1, tebusMT1);
    const sisaMT2 = diffBreakdowns(b.alokasiMT2, tebusMT2);
    const sisaMT3 = diffBreakdowns(b.alokasiMT3, tebusMT3);
    const sisaTahunan = diffBreakdowns(alokasiTahunan, tebusTahunan);

    // Evaluasi status melebihi alokasi terhadap ALOKASI PPTS:
    const check1 = checkExceeded(b.alokasiMT1, tebusMT1);
    const check2 = checkExceeded(b.alokasiMT2, tebusMT2);
    const check3 = checkExceeded(b.alokasiMT3, tebusMT3);
    const checkThn = checkExceeded(alokasiTahunan, tebusTahunan);

    const combinedTahunanExceeded = [...checkThn.exceededList];

    const desaList = Array.from(b.desaSet);

    const kiosMonitoringObj: FarmerKiosMonitoring = {
      rowKey: b.rowKey,
      ktp: b.ktp,
      namaPetani: b.namaPetani,
      kiosKey: b.kiosKey,
      kodeKios: b.kodeKios,
      namaKios: b.namaKios,
      isRegisteredInErdkk: b.isRegisteredInErdkk,
      erdkkRecordCount: b.erdkkRecordCount,
      poktanList,
      desaList,
      komoditasList: Array.from(b.komoditasSet),
      poktanDetails,
      isMultiPoktanInSameKios,
      hasSiblingPoktanInSameKios: isMultiPoktanInSameKios,
      siblingPoktansInSameKios: isMultiPoktanInSameKios ? poktanList.slice(1) : [],
      isRedeemedViaSiblingPoktan: false,
      siblingPoktanRedeemedNames: [],
      siblingRedeemedTotal: 0,
      firstTxBulanName: b.firstTxBulanName,
      isNonErdkkNewKiosWithSisa: b.isNonErdkkNewKiosWithSisa,
      transferredFromKiosName: b.transferredFromKiosName,
      luasLahanMT1: b.luasLahanMT1,
      luasLahanMT2: b.luasLahanMT2,
      luasLahanMT3: b.luasLahanMT3,
      alokasiMT1: b.alokasiMT1,
      alokasiMT2: b.alokasiMT2,
      alokasiMT3: b.alokasiMT3,
      alokasiTahunan,
      monthlyBreakdowns,
      ktMT1,
      ktMT2,
      ktMT3,
      ktTahunan,
      ipMT1,
      ipMT2,
      ipMT3,
      ipTahunan,
      tebusMT1,
      tebusMT2,
      tebusMT3,
      tebusTahunan,
      sisaMT1,
      sisaMT2,
      sisaMT3,
      sisaTahunan,
      statusMT1: check1.status,
      statusMT2: check2.status,
      statusMT3: check3.status,
      statusTahunan: checkThn.status,
      exceededMT1List: check1.exceededList,
      exceededMT2List: check2.exceededList,
      exceededMT3List: check3.exceededList,
      exceededTahunanList: combinedTahunanExceeded,
      ktTransactions: b.ktTransactions,
      ipTransactions: b.ipTransactions,
    };

    finalizedByRowKey.set(b.rowKey, kiosMonitoringObj);
    const nikDistrictKey = `${b.ktp}::${cleanKecamatanKey(b.kecamatan)}`;
    const arr = finalizedListByNik.get(nikDistrictKey);
    if (arr) {
      arr.push(kiosMonitoringObj);
    } else {
      finalizedListByNik.set(nikDistrictKey, [kiosMonitoringObj]);
    }
  }

  // Bangun baris final FarmerMonitoringRow[]
  const rows: FarmerMonitoringRow[] = [];

  for (const b of identityMap.values()) {
    const kObj = finalizedByRowKey.get(b.rowKey)!;
    const siblingsForNik = finalizedListByNik.get(`${b.ktp}::${cleanKecamatanKey(b.kecamatan)}`) || [kObj];
    const totalKiosForThisNik = siblingsForNik.length;
    const kiosIndexForThisNik =
      siblingsForNik.findIndex((s) => s.rowKey === b.rowKey) + 1;
    const totalErdkkForThisNik = siblingsForNik.reduce(
      (acc, s) => acc + s.erdkkRecordCount,
      0
    );
    const hasCrossKiosTx = siblingsForNik.some(
      (s) => !s.isRegisteredInErdkk && (s.ktTransactions.length > 0 || s.ipTransactions.length > 0)
    );

    const poktanJoined =
      kObj.poktanList.length > 0
        ? kObj.poktanList.join(', ')
        : b.primaryNamaPoktan || '-';
    const desaJoined =
      kObj.desaList.length > 0
        ? kObj.desaList.join(', ')
        : b.primaryNamaDesa || b.primaryKodeDesa || '-';
    const kodeDesaJoined =
      Array.from(b.kodeDesaSet).join(', ') || b.primaryKodeDesa || '-';

    const poktanKey = getPoktanCompositeKey(
      kObj.poktanList[0] || b.primaryNamaPoktan || 'Tanpa Poktan',
      kObj.desaList[0] || b.primaryNamaDesa || '-',
      b.namaKios,
      b.kecamatan
    );

    rows.push({
      rowKey: b.rowKey,
      ktp: b.ktp,
      namaPetani: b.namaPetani,
      kiosKey: b.kiosKey,
      namaKios: b.namaKios,
      kodeKios: b.kodeKios,
      namaPoktan: poktanJoined,
      poktanList: kObj.poktanList,
      poktanDetails: kObj.poktanDetails,
      isMultiPoktanInSameKios: kObj.isMultiPoktanInSameKios,
      hasSiblingPoktanInSameKios: kObj.isMultiPoktanInSameKios,
      siblingPoktansInSameKios: kObj.siblingPoktansInSameKios,
      isRedeemedViaSiblingPoktan: false,
      siblingPoktanRedeemedNames: [],
      siblingRedeemedTotal: 0,
      firstTxBulanName: b.firstTxBulanName,
      isNonErdkkNewKiosWithSisa: b.isNonErdkkNewKiosWithSisa,
      transferredFromKiosName: b.transferredFromKiosName,
      luasLahanMT1: b.luasLahanMT1,
      luasLahanMT2: b.luasLahanMT2,
      luasLahanMT3: b.luasLahanMT3,
      kodeDesa: kodeDesaJoined,
      namaDesa: desaJoined,
      desa: desaJoined,
      poktanKey,
      gapoktan: Array.from(b.gapoktanSet).join(', ') || '-',
      kecamatan: b.kecamatan,
      kabupaten: b.kabupaten,
      isRegisteredInErdkk: b.isRegisteredInErdkk,
      erdkkCount: b.erdkkRecordCount,
      totalErdkkForThisNik,
      totalKiosForThisNik,
      kiosIndexForThisNik,
      isMultiErdkk: totalErdkkForThisNik > 1,
      isMultiKios: totalKiosForThisNik > 1,
      hasCrossKiosTx,
      kiosBreakdowns: siblingsForNik,
      monthlyBreakdowns: kObj.monthlyBreakdowns,
      alokasiMT1: kObj.alokasiMT1,
      alokasiMT2: kObj.alokasiMT2,
      alokasiMT3: kObj.alokasiMT3,
      alokasiTahunan: kObj.alokasiTahunan,
      ktMT1: kObj.ktMT1,
      ktMT2: kObj.ktMT2,
      ktMT3: kObj.ktMT3,
      ktTahunan: kObj.ktTahunan,
      ipMT1: kObj.ipMT1,
      ipMT2: kObj.ipMT2,
      ipMT3: kObj.ipMT3,
      ipTahunan: kObj.ipTahunan,
      tebusMT1: kObj.tebusMT1,
      tebusMT2: kObj.tebusMT2,
      tebusMT3: kObj.tebusMT3,
      tebusTahunan: kObj.tebusTahunan,
      sisaMT1: kObj.sisaMT1,
      sisaMT2: kObj.sisaMT2,
      sisaMT3: kObj.sisaMT3,
      sisaTahunan: kObj.sisaTahunan,
      statusMT1: kObj.statusMT1,
      statusMT2: kObj.statusMT2,
      statusMT3: kObj.statusMT3,
      statusTahunan: kObj.statusTahunan,
      exceededMT1List: kObj.exceededMT1List,
      exceededMT2List: kObj.exceededMT2List,
      exceededMT3List: kObj.exceededMT3List,
      exceededTahunanList: kObj.exceededTahunanList,
      ktTransactions: kObj.ktTransactions,
      ipTransactions: kObj.ipTransactions,
    });
  }

  if (targetKecKey) {
    return rows.filter((r) => cleanKecamatanKey(r.kecamatan) === targetKecKey);
  }

  return rows;
}
