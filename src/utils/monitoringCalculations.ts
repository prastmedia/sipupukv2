import { PetaniRecord, FarmerAggregated } from '../types/fertilizer';
import { TransaksiKartuTani, TransaksiIpubers } from '../types/transaksi';
import { formatKg } from './analytics';
import {
  resolveKiosName,
  getKiosIdentityKey,
  cleanKiosCode,
  isSameKios,
} from './kiosUtils';
import { cleanKecamatanKey } from './wilayahUtils';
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
  luasLahanMT1: number;
  luasLahanMT2: number;
  luasLahanMT3: number;
  // Alokasi e-RDKK khusus untuk identitas (NIK + Nama Pengecer) ini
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
 * ensuring each Kios Pengecer is monitored accurately and never mixed.
 */
export interface FarmerMonitoringRow {
  rowKey: string; // Composite key: "${ktp}::${poktanKey}::${kiosKey}"
  ktp: string;
  namaPetani: string;
  kiosKey: string;
  namaKios: string; // nama PPTS
  kodeKios: string; // kode PPTS
  namaPoktan: string; // Nama Kelompok Tani (Poktan)
  kodeDesa: string; // Kode Desa resmi
  namaDesa: string; // Nama Desa (hasil lookup dari Kode Desa)
  poktanKey: string; // Composite key poktan (Poktan + Desa + PPTS + Kec)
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

export function checkExceeded(
  alokasi: FertilizerBreakdown,
  tebus: FertilizerBreakdown
): { status: 'MELEBIHI' | 'SESUAI' | 'BELUM_TEBUS'; exceededList: string[] } {
  const exceededList: string[] = [];

  if (tebus.urea > alokasi.urea) {
    exceededList.push(`Urea (+${formatKg(tebus.urea - alokasi.urea)} Kg)`);
  }
  if (tebus.npk > alokasi.npk) {
    exceededList.push(`NPK (+${formatKg(tebus.npk - alokasi.npk)} Kg)`);
  }
  if (tebus.za > alokasi.za) {
    exceededList.push(`ZA (+${formatKg(tebus.za - alokasi.za)} Kg)`);
  }
  if (tebus.sp36 > alokasi.sp36) {
    exceededList.push(`SP36 (+${formatKg(tebus.sp36 - alokasi.sp36)} Kg)`);
  }
  if (tebus.organik > alokasi.organik) {
    exceededList.push(`Organik (+${formatKg(tebus.organik - alokasi.organik)} Kg)`);
  }
  if (tebus.organikCair > alokasi.organikCair) {
    exceededList.push(`Organik Cair (+${formatKg(tebus.organikCair - alokasi.organikCair)} L)`);
  }
  if (tebus.npkFormula > alokasi.npkFormula) {
    exceededList.push(`NPK Formula Khusus (+${formatKg(tebus.npkFormula - alokasi.npkFormula)} Kg)`);
  }

  if (exceededList.length > 0 || tebus.total > alokasi.total) {
    return { status: 'MELEBIHI', exceededList };
  }
  if (tebus.total > 0) {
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
  rowKey: string; // "${ktp}::${poktanKey}::${kiosKey}"
  ktp: string;
  namaPetani: string;
  kiosKey: string;
  kodeKios: string;
  namaKios: string;
  kabupaten: string;
  kecamatan: string;
  namaPoktan: string;
  kodeDesa: string;
  namaDesa: string;
  poktanKey: string;
  isRegisteredInErdkk: boolean;
  erdkkRecordCount: number;
  gapoktanSet: Set<string>;
  komoditasSet: Set<string>;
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
 * 1. Identitas Petani = Gabungan antara NIK/KTP dan Nama Pengecer (`rowKey = NIK::KiosKey`).
 * 2. Alokasi Petani dihitung dengan mengakumulasi baris e-RDKK yang memiliki acuan
 *    NIK/KTP dan Nama Pengecer yang sama (mengabaikan Nama Petani sebagai kunci pengelompokan).
 * 3. Transaksi Petani (Kartu Tani & i-Pubers) dihitung dengan mengacu pada NIK/KTP dan Nama Pengecer,
 *    dikelompokkan sesuai periode per Bulan (Januari s/d Desember) dan per periode Musim Tanam (MT1, MT2, MT3).
 * 4. Jika ada petani (NIK/KTP) yang terdeteksi terdaftar atau bertransaksi di lebih dari 1 Kios Pengecer,
 *    maka perhitungannya dipisahkan ke dalam baris sesuai masing-masing Nama Kios Pengecer
 *    (TIDAK diakumulasikan ke dalam 1 transaksi petani gabungan).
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
  const sourceRecords: PetaniRecord[] =
    records && records.length > 0
      ? records
      : farmers.flatMap((f) => f.records || []);

  // Map of Composite Identity Key ("NIK::KiosKey") -> Bucket
  const identityMap = new Map<string, CompositeIdentityBucket>();
  // Index of buckets per NIK so we can detect Multi-Kios per NIK and match transactions accurately
  const bucketsByNik = new Map<string, CompositeIdentityBucket[]>();
  // Known Kios keys in this Kecamatan
  const kecKiosKeys = new Set<string>();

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
    const cleanKode = cleanKiosCode(kodeKiosRaw);
    const resolvedNama = resolveKiosName(cleanKode, namaKiosRaw);
    const candidateKiosKey = getKiosIdentityKey(cleanKode, resolvedNama);

    const existingListForNik = bucketsByNik.get(cleanNik) || [];
    const fallbackBucket = existingListForNik[0];

    const effectiveKec =
      (targetKecKey ? selectedKecamatan : '') ||
      meta.kecamatan ||
      (isErdkk ? selectedKecamatan : '') ||
      fallbackBucket?.kecamatan ||
      selectedKecamatan ||
      'Rawamerta';
    const effectiveKecKey = cleanKecamatanKey(effectiveKec);

    const cleanPoktan = (meta.poktan || '').trim() || (fallbackBucket?.namaPoktan || 'Tanpa Poktan');
    const rawKodeDesa = (meta.kodeDesa || meta.desa || '').trim() || (fallbackBucket?.kodeDesa || '-');
    const resolvedNamaDesa = getResolvedNamaDesa(
      rawKodeDesa,
      meta.kabupaten || fallbackBucket?.kabupaten || selectedKabupaten,
      effectiveKec
    );

    const cleanPoktanKey = cleanPoktan.toLowerCase();
    const cleanDesaKey = resolvedNamaDesa.toLowerCase();
    const poktanKey = getPoktanCompositeKey(cleanPoktan, resolvedNamaDesa, resolvedNama, effectiveKec);

    // 1. Check exact composite key match ("NIK::POKTAN::DESA::KIOS::KEC")
    const directRowKey = `${cleanNik}::${cleanPoktanKey}::${cleanDesaKey}::${candidateKiosKey}::${effectiveKecKey}`;
    const directMatch = identityMap.get(directRowKey);
    if (directMatch) {
      if (directMatch.kodeKios === '-' && cleanKode) directMatch.kodeKios = cleanKode;
      if (isErdkk) directMatch.isRegisteredInErdkk = true;
      if (meta.namaPetani && (!directMatch.namaPetani || directMatch.namaPetani === '-' || directMatch.namaPetani === 'Petani')) {
        directMatch.namaPetani = meta.namaPetani;
      }
      return directMatch;
    }

    // 2. If incoming transaction (!isErdkk), match against existing registered e-RDKK bucket for this NIK:
    if (!isErdkk && existingListForNik.length > 0) {
      const hasSpecificPoktan =
        cleanPoktan &&
        cleanPoktan !== 'Tanpa Poktan' &&
        cleanPoktan !== '-' &&
        cleanPoktan !== 'Poktan Umum';
      const hasSpecificDesa = resolvedNamaDesa && resolvedNamaDesa !== '-';

      // 2a. Match on Poktan (fuzzy/normalized) + Desa + Kios PPTS + Kecamatan
      if (hasSpecificPoktan && hasSpecificDesa) {
        const matchAll = existingListForNik.find(
          (b) =>
            isPoktanNameMatch(b.namaPoktan, cleanPoktan) &&
            (b.namaDesa.toLowerCase() === cleanDesaKey || (rawKodeDesa && b.kodeDesa === rawKodeDesa)) &&
            isSameKios(b.kodeKios, b.namaKios, cleanKode, resolvedNama) &&
            cleanKecamatanKey(b.kecamatan) === effectiveKecKey
        );
        if (matchAll) {
          if (matchAll.kodeKios === '-' && cleanKode) matchAll.kodeKios = cleanKode;
          return matchAll;
        }
      }

      // 2b. Match on Poktan (fuzzy/normalized) + Kios PPTS + Kecamatan
      if (hasSpecificPoktan) {
        const matchPoktanKios = existingListForNik.find(
          (b) =>
            isPoktanNameMatch(b.namaPoktan, cleanPoktan) &&
            isSameKios(b.kodeKios, b.namaKios, cleanKode, resolvedNama) &&
            cleanKecamatanKey(b.kecamatan) === effectiveKecKey
        );
        if (matchPoktanKios) {
          if (matchPoktanKios.kodeKios === '-' && cleanKode) matchPoktanKios.kodeKios = cleanKode;
          return matchPoktanKios;
        }

        // 2c. Match on Poktan (fuzzy/normalized) + Desa
        if (hasSpecificDesa) {
          const matchPoktanDesa = existingListForNik.find(
            (b) =>
              isPoktanNameMatch(b.namaPoktan, cleanPoktan) &&
              (b.namaDesa.toLowerCase() === cleanDesaKey || (rawKodeDesa && b.kodeDesa === rawKodeDesa))
          );
          if (matchPoktanDesa) {
            if (matchPoktanDesa.kodeKios === '-' && cleanKode) matchPoktanDesa.kodeKios = cleanKode;
            return matchPoktanDesa;
          }
        }

        // 2d. Match on Poktan alone (fuzzy/normalized match strictly binds transaction to the matching Poktan)
        const matchPoktanOnly = existingListForNik.find((b) =>
          isPoktanNameMatch(b.namaPoktan, cleanPoktan)
        );
        if (matchPoktanOnly) {
          if (matchPoktanOnly.kodeKios === '-' && cleanKode) matchPoktanOnly.kodeKios = cleanKode;
          return matchPoktanOnly;
        }
      }

      // 2e. Quota / Fertilizer-Type Intelligence for Multi-Poktan Farmers:
      // If transacted fertilizer volume is known (e.g. Urea 800 kg), match the Poktan that has positive allocation for it
      if (meta.transactedFertilizers) {
        const txU = Number(meta.transactedFertilizers.urea) || 0;
        const txN = Number(meta.transactedFertilizers.npk) || 0;
        const txZ = Number(meta.transactedFertilizers.za) || 0;
        const txSp = Number(meta.transactedFertilizers.sp36) || 0;
        const txO = Number(meta.transactedFertilizers.organik) || 0;
        const txOc = Number(meta.transactedFertilizers.organikCair) || 0;
        const txNf = Number(meta.transactedFertilizers.npkFormula) || 0;

        if (txU > 0) {
          const bucketsWithUrea = existingListForNik.filter(
            (b) => b.alokasiMT1.urea + b.alokasiMT2.urea + b.alokasiMT3.urea > 0
          );
          if (bucketsWithUrea.length === 1) {
            if (bucketsWithUrea[0].kodeKios === '-' && cleanKode) bucketsWithUrea[0].kodeKios = cleanKode;
            return bucketsWithUrea[0];
          }
          if (bucketsWithUrea.length > 1) {
            const matchK = bucketsWithUrea.find((b) => isSameKios(b.kodeKios, b.namaKios, cleanKode, resolvedNama));
            if (matchK) return matchK;
            bucketsWithUrea.sort(
              (a, b) =>
                b.alokasiMT1.urea + b.alokasiMT2.urea + b.alokasiMT3.urea -
                (a.alokasiMT1.urea + a.alokasiMT2.urea + a.alokasiMT3.urea)
            );
            return bucketsWithUrea[0];
          }
        }

        if (txN > 0) {
          const bucketsWithNpk = existingListForNik.filter(
            (b) => b.alokasiMT1.npk + b.alokasiMT2.npk + b.alokasiMT3.npk > 0
          );
          if (bucketsWithNpk.length === 1) {
            if (bucketsWithNpk[0].kodeKios === '-' && cleanKode) bucketsWithNpk[0].kodeKios = cleanKode;
            return bucketsWithNpk[0];
          }
          if (bucketsWithNpk.length > 1) {
            const matchK = bucketsWithNpk.find((b) => isSameKios(b.kodeKios, b.namaKios, cleanKode, resolvedNama));
            if (matchK) return matchK;
            bucketsWithNpk.sort(
              (a, b) =>
                b.alokasiMT1.npk + b.alokasiMT2.npk + b.alokasiMT3.npk -
                (a.alokasiMT1.npk + a.alokasiMT2.npk + a.alokasiMT3.npk)
            );
            return bucketsWithNpk[0];
          }
        }

        if (txZ > 0 || txSp > 0 || txO > 0 || txOc > 0 || txNf > 0) {
          const bucketsWithFert = existingListForNik.filter((b) => {
            if (txZ > 0 && b.alokasiMT1.za + b.alokasiMT2.za + b.alokasiMT3.za > 0) return true;
            if (txSp > 0 && b.alokasiMT1.sp36 + b.alokasiMT2.sp36 + b.alokasiMT3.sp36 > 0) return true;
            if (txO > 0 && b.alokasiMT1.organik + b.alokasiMT2.organik + b.alokasiMT3.organik > 0) return true;
            if (txOc > 0 && b.alokasiMT1.organikCair + b.alokasiMT2.organikCair + b.alokasiMT3.organikCair > 0) return true;
            if (txNf > 0 && b.alokasiMT1.npkFormula + b.alokasiMT2.npkFormula + b.alokasiMT3.npkFormula > 0) return true;
            return false;
          });
          if (bucketsWithFert.length === 1) {
            if (bucketsWithFert[0].kodeKios === '-' && cleanKode) bucketsWithFert[0].kodeKios = cleanKode;
            return bucketsWithFert[0];
          }
        }
      }

      // 2f. If NO specific poktan provided on transaction, match by Desa first (more granular than Kios)
      if (hasSpecificDesa) {
        const matchDesaKios = existingListForNik.find(
          (b) =>
            (b.namaDesa.toLowerCase() === cleanDesaKey || (rawKodeDesa && b.kodeDesa === rawKodeDesa)) &&
            isSameKios(b.kodeKios, b.namaKios, cleanKode, resolvedNama) &&
            cleanKecamatanKey(b.kecamatan) === effectiveKecKey
        );
        if (matchDesaKios) {
          if (matchDesaKios.kodeKios === '-' && cleanKode) matchDesaKios.kodeKios = cleanKode;
          return matchDesaKios;
        }

        const matchDesaOnly = existingListForNik.find(
          (b) =>
            b.namaDesa.toLowerCase() === cleanDesaKey || (rawKodeDesa && b.kodeDesa === rawKodeDesa)
        );
        if (matchDesaOnly) {
          if (matchDesaOnly.kodeKios === '-' && cleanKode) matchDesaOnly.kodeKios = cleanKode;
          return matchDesaOnly;
        }
      }

      // 2g. Match on (Kios PPTS + Kecamatan)
      const kioskMatch = existingListForNik.find(
        (b) =>
          cleanKecamatanKey(b.kecamatan) === effectiveKecKey &&
          isSameKios(b.kodeKios, b.namaKios, cleanKode, resolvedNama)
      );
      if (kioskMatch) {
        if (kioskMatch.kodeKios === '-' && cleanKode) kioskMatch.kodeKios = cleanKode;
        return kioskMatch;
      }

      // 2h. If candidateKiosKey is DEFAULT_KIOS and farmer has exactly 1 bucket
      if (candidateKiosKey === 'DEFAULT_KIOS' && existingListForNik.length === 1) {
        return existingListForNik[0];
      }

      // 2i. If farmer has exactly 1 bucket in e-RDKK, attribute transaction to it
      if (existingListForNik.length === 1) {
        return existingListForNik[0];
      }
    }

    // 3. Otherwise create a NEW distinct segregated bucket:
    const fallbackInSameKec = existingListForNik.find(
      (b) => cleanKecamatanKey(b.kecamatan) === effectiveKecKey
    ) || fallbackBucket;

    const newBucket: CompositeIdentityBucket = {
      rowKey: directRowKey,
      ktp: cleanNik,
      namaPetani:
        (meta.namaPetani && meta.namaPetani !== 'Petani' ? meta.namaPetani : '') ||
        fallbackInSameKec?.namaPetani ||
        meta.namaPetani ||
        '-',
      kiosKey: candidateKiosKey,
      kodeKios: cleanKode || '-',
      namaKios: resolvedNama,
      kabupaten:
        meta.kabupaten ||
        fallbackInSameKec?.kabupaten ||
        selectedKabupaten ||
        'Kabupaten Karawang',
      kecamatan: effectiveKec,
      namaPoktan: cleanPoktan,
      kodeDesa: rawKodeDesa,
      namaDesa: resolvedNamaDesa,
      poktanKey,
      isRegisteredInErdkk: isErdkk,
      erdkkRecordCount: 0,
      gapoktanSet: new Set<string>(),
      komoditasSet: new Set<string>(),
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

    if (meta.gapoktan && meta.gapoktan !== '-') newBucket.gapoktanSet.add(meta.gapoktan.trim());

    identityMap.set(directRowKey, newBucket);
    if (existingListForNik.length === 0) {
      bucketsByNik.set(cleanNik, [newBucket]);
    } else {
      existingListForNik.push(newBucket);
    }

    return newBucket;
  };

  // ============================================================================
  // STEP 1: Hitung Alokasi Petani (Akumulasi e-RDKK per NIK + Poktan + Desa + PPTS + Kec)
  //         Setiap Poktan dihitung terpisah dan tidak tercampur!
  // ============================================================================
  for (let i = 0; i < sourceRecords.length; i++) {
    const r = sourceRecords[i];
    if (targetKecKey) {
      const rKecKey = cleanKecamatanKey(r.kecamatan);
      if (rKecKey && rKecKey !== targetKecKey) continue;
    }
    const fNik = cleanNikFast(r.ktp);
    if (!fNik) continue;

    if (r.kodeKios || r.namaKios) {
      kecKiosKeys.add(getKiosIdentityKey(r.kodeKios, r.namaKios));
    }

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
    if (r.gapoktan) bucket.gapoktanSet.add(r.gapoktan.trim());
    if (r.komoditasMT1) bucket.komoditasSet.add(r.komoditasMT1.trim());
    if (r.komoditasMT2) bucket.komoditasSet.add(r.komoditasMT2.trim());
    if (r.komoditasMT3) bucket.komoditasSet.add(r.komoditasMT3.trim());

    bucket.luasLahanMT1 += Number(r.luasLahanMT1) || 0;
    bucket.luasLahanMT2 += Number(r.luasLahanMT2) || 0;
    bucket.luasLahanMT3 += Number(r.luasLahanMT3) || 0;

    // Akumulasi MT1 (7 Jenis Pupuk) untuk pasangan (NIK + Nama Pengecer) ini
    bucket.alokasiMT1.urea += Number(r.pupukUreaMT1) || 0;
    bucket.alokasiMT1.npk += Number(r.pupukNpkMT1) || 0;
    bucket.alokasiMT1.za += Number(r.pupukZaMT1) || 0;
    bucket.alokasiMT1.sp36 += Number(r.pupukSp36MT1) || 0;
    bucket.alokasiMT1.organik += Number(r.pupukOrganikMT1) || 0;
    bucket.alokasiMT1.organikCair += Number(r.pupukOrganikCairMT1) || 0;
    bucket.alokasiMT1.npkFormula += Number(r.pupukNpkFormulaMT1) || 0;

    // Akumulasi MT2 (7 Jenis Pupuk) untuk pasangan (NIK + Nama Pengecer) ini
    bucket.alokasiMT2.urea += Number(r.pupukUreaMT2) || 0;
    bucket.alokasiMT2.npk += Number(r.pupukNpkMT2) || 0;
    bucket.alokasiMT2.za += Number(r.pupukZaMT2) || 0;
    bucket.alokasiMT2.sp36 += Number(r.pupukSp36MT2) || 0;
    bucket.alokasiMT2.organik += Number(r.pupukOrganikMT2) || 0;
    bucket.alokasiMT2.organikCair += Number(r.pupukOrganikCairMT2) || 0;
    bucket.alokasiMT2.npkFormula += Number(r.pupukNpkFormulaMT2) || 0;

    // Akumulasi MT3 (7 Jenis Pupuk) untuk pasangan (NIK + Nama Pengecer) ini
    bucket.alokasiMT3.urea += Number(r.pupukUreaMT3) || 0;
    bucket.alokasiMT3.npk += Number(r.pupukNpkMT3) || 0;
    bucket.alokasiMT3.za += Number(r.pupukZaMT3) || 0;
    bucket.alokasiMT3.sp36 += Number(r.pupukSp36MT3) || 0;
    bucket.alokasiMT3.organik += Number(r.pupukOrganikMT3) || 0;
    bucket.alokasiMT3.organikCair += Number(r.pupukOrganikCairMT3) || 0;
    bucket.alokasiMT3.npkFormula += Number(r.pupukNpkFormulaMT3) || 0;
  }

  // ============================================================================
  // STEP 2: Hitung Transaksi Kartu Tani berdasarkan (NIK/KTP + Nama Kios Per Kecamatan)
  //         Kode kios di kartu tani diabaikan (berbeda format/sistem dengan e-RDKK)
  //         Dikelompokkan per Bulan (Jan-Des) dan per Musim Tanam (MT1, MT2, MT3)
  // ============================================================================
  for (let i = 0; i < kartuTaniRecords.length; i++) {
    const kt = kartuTaniRecords[i];
    if (isCancelledStatus(kt.status)) continue;

    // Acuan mutlak adalah NIK/KTP (abaikan pencocokan berdasarkan nama petani)
    const txNik = cleanNikFast(kt.nik);
    if (!txNik) continue;

    // Isolasi ketat per kecamatan: jika sedang memonitor targetKecamatan tertentu,
    // pastikan transaksi ini murni milik kecamatan ini (tidak boleh bocor data transaksi kecamatan lain).
    if (targetKecKey) {
      const txKecKey = cleanKecamatanKey(kt.kecamatan);
      const txKiosKey = getKiosIdentityKey(undefined, kt.namaKios);
      if (txKecKey && txKecKey !== targetKecKey) {
        continue;
      }
      if (!txKecKey) {
        const isNikInKec = bucketsByNik.has(txNik);
        const isKiosInKec = kt.namaKios && kecKiosKeys.has(txKiosKey);
        if (!isNikInKec && !isKiosInKec) {
          continue;
        }
      }
    }

    const ktFertilizers = {
      urea: Number(kt.urea) || 0,
      npk: Number(kt.npk) || 0,
      za: Number(kt.za) || 0,
      sp36: Number(kt.sp36) || 0,
      organik: Number(kt.organik) || 0,
      organikCair: Number(kt.organikCair) || 0,
      npkFormula: Number(kt.npkFormula) || 0,
    };

    // Resolusi nama Poktan dengan kecerdasan alokasi & normalisasi nama poktan
    const effectivePoktan = resolvePoktanName(txNik, kt.namaPetani, kt.poktan, sourceRecords, {
      namaKios: kt.namaKios,
      kecamatan: kt.kecamatan || selectedKecamatan,
      kabupaten: kt.kabupaten || selectedKabupaten,
      desa: kt.desa,
      kodeDesa: kt.kodeDesa,
      transactedFertilizers: ktFertilizers,
    });

    const bucket = getOrCreateIdentityBucket(txNik, undefined, kt.namaKios, false, {
      namaPetani: kt.namaPetani,
      kabupaten: kt.kabupaten,
      kecamatan: kt.kecamatan || selectedKecamatan,
      poktan: effectivePoktan,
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
  // STEP 3: Hitung Transaksi i-Pubers berdasarkan (NIK/KTP + Nama Kios Per Kecamatan)
  //         Dikelompokkan per Bulan (Jan-Des) dan per Musim Tanam (MT1, MT2, MT3)
  // ============================================================================
  for (let i = 0; i < ipubersRecords.length; i++) {
    const ip = ipubersRecords[i];
    if (isCancelledStatus(ip.status)) continue;

    // Acuan mutlak adalah NIK/KTP (abaikan pencocokan berdasarkan nama petani)
    const txNik = cleanNikFast(ip.nik);
    if (!txNik) continue;

    // Isolasi ketat per kecamatan: jika sedang memonitor targetKecamatan tertentu,
    // pastikan transaksi ini murni milik kecamatan ini (tidak boleh bocor data transaksi kecamatan lain).
    if (targetKecKey) {
      const txKecKey = cleanKecamatanKey(ip.kecamatan);
      const txKiosKey = getKiosIdentityKey(ip.kodeKios, ip.namaKios);
      if (txKecKey && txKecKey !== targetKecKey) {
        continue;
      }
      if (!txKecKey) {
        const isNikInKec = bucketsByNik.has(txNik);
        const isKiosInKec = (ip.namaKios || ip.kodeKios) && kecKiosKeys.has(txKiosKey);
        if (!isNikInKec && !isKiosInKec) {
          continue;
        }
      }
    }

    const ipFertilizers = {
      urea: Number(ip.urea) || 0,
      npk: Number(ip.npk) || 0,
      za: Number(ip.za) || 0,
      sp36: Number(ip.sp36) || 0,
      organik: Number(ip.organik) || 0,
      organikCair: Number(ip.organikCair) || 0,
      npkFormula: Number(ip.npkFormula) || 0,
    };

    const effectivePoktan = resolvePoktanName(txNik, ip.namaPetani, ip.poktan, sourceRecords, {
      namaKios: ip.namaKios,
      kodeKios: ip.kodeKios,
      kecamatan: ip.kecamatan || selectedKecamatan,
      kabupaten: ip.kabupaten || selectedKabupaten,
      desa: ip.desa,
      kodeDesa: ip.kodeDesa,
      komoditas: ip.komoditas,
      transactedFertilizers: ipFertilizers,
    });

    const bucket = getOrCreateIdentityBucket(txNik, ip.kodeKios, ip.namaKios, false, {
      namaPetani: ip.namaPetani,
      kabupaten: ip.kabupaten,
      kecamatan: ip.kecamatan || selectedKecamatan,
      poktan: effectivePoktan,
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
  // STEP 4: Finalisasi Perhitungan Per Identitas (NIK/KTP + Nama Pengecer)
  //         Per Bulan -> Per Musim Tanam (MT1, MT2, MT3) -> 1 Tahun
  //         Tanpa menggabungkan Kios yang berbeda ke dalam 1 baris!
  // ============================================================================
  const finalizedByRowKey = new Map<string, FarmerKiosMonitoring>();
  const finalizedListByNik = new Map<string, FarmerKiosMonitoring[]>();

  for (const b of identityMap.values()) {
    finalizeBreakdownTotal(b.alokasiMT1);
    finalizeBreakdownTotal(b.alokasiMT2);
    finalizeBreakdownTotal(b.alokasiMT3);
    const alokasiTahunan = sumBreakdowns(
      sumBreakdowns(b.alokasiMT1, b.alokasiMT2),
      b.alokasiMT3
    );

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

    const check1 = checkExceeded(b.alokasiMT1, tebusMT1);
    const check2 = checkExceeded(b.alokasiMT2, tebusMT2);
    const check3 = checkExceeded(b.alokasiMT3, tebusMT3);
    const checkThn = checkExceeded(alokasiTahunan, tebusTahunan);

    const combinedTahunanExceeded = [...checkThn.exceededList];
    if (check1.status === 'MELEBIHI' && combinedTahunanExceeded.length === 0) {
      combinedTahunanExceeded.push(`MT1: ${check1.exceededList.join(', ')}`);
    }
    if (check2.status === 'MELEBIHI' && combinedTahunanExceeded.length === 0) {
      combinedTahunanExceeded.push(`MT2: ${check2.exceededList.join(', ')}`);
    }
    if (check3.status === 'MELEBIHI' && combinedTahunanExceeded.length === 0) {
      combinedTahunanExceeded.push(`MT3: ${check3.exceededList.join(', ')}`);
    }

    const kiosMonitoringObj: FarmerKiosMonitoring = {
      rowKey: b.rowKey,
      ktp: b.ktp,
      namaPetani: b.namaPetani,
      kiosKey: b.kiosKey,
      kodeKios: b.kodeKios,
      namaKios: b.namaKios,
      isRegisteredInErdkk: b.isRegisteredInErdkk,
      erdkkRecordCount: b.erdkkRecordCount,
      poktanList: [b.namaPoktan],
      desaList: [b.namaDesa || b.kodeDesa],
      komoditasList: Array.from(b.komoditasSet),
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
    const arr = finalizedListByNik.get(b.ktp);
    if (arr) {
      arr.push(kiosMonitoringObj);
    } else {
      finalizedListByNik.set(b.ktp, [kiosMonitoringObj]);
    }
  }

  // Build final FarmerMonitoringRow[] where EACH (NIK + Poktan + Desa + PPTS + Kec) is its own independent row
  const rows: FarmerMonitoringRow[] = [];

  for (const b of identityMap.values()) {
    const kObj = finalizedByRowKey.get(b.rowKey)!;
    const siblingsForNik = finalizedListByNik.get(b.ktp) || [kObj];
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

    const desaFormatted =
      b.namaDesa && b.namaDesa !== '-'
        ? b.kodeDesa && b.kodeDesa !== '-' && b.kodeDesa !== b.namaDesa
          ? `${b.namaDesa} (${b.kodeDesa})`
          : b.namaDesa
        : b.kodeDesa && b.kodeDesa !== '-'
        ? b.kodeDesa
        : '-';

    rows.push({
      rowKey: b.rowKey,
      ktp: b.ktp,
      namaPetani: b.namaPetani,
      kiosKey: b.kiosKey,
      namaKios: b.namaKios,
      kodeKios: b.kodeKios,
      namaPoktan: b.namaPoktan || '-',
      kodeDesa: b.kodeDesa || '-',
      namaDesa: b.namaDesa || '-',
      desa: desaFormatted,
      poktanKey: b.poktanKey,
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
