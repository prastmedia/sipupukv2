import { PetaniRecord, FarmerAggregated } from '../types/fertilizer';
import { TransaksiKartuTani, TransaksiIpubers } from '../types/transaksi';
import { formatKg } from './analytics';
import {
  resolveKiosName,
  getKiosIdentityKey,
  cleanKiosCode,
  isSameKios,
} from './kiosUtils';
import { resolvePoktanName } from './poktanUtils';
import { cleanKecamatanKey } from './wilayahUtils';
import { getMusimTanamFromDate } from './transaksiStorage';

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

export interface FarmerKiosMonitoring {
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
  // Alokasi e-RDKK di Kios ini
  alokasiMT1: FertilizerBreakdown;
  alokasiMT2: FertilizerBreakdown;
  alokasiMT3: FertilizerBreakdown;
  alokasiTahunan: FertilizerBreakdown;
  // Realisasi Tebus Kartu Tani di Kios ini
  ktMT1: FertilizerBreakdown;
  ktMT2: FertilizerBreakdown;
  ktMT3: FertilizerBreakdown;
  ktTahunan: FertilizerBreakdown;
  // Realisasi Tebus i-Pubers di Kios ini
  ipMT1: FertilizerBreakdown;
  ipMT2: FertilizerBreakdown;
  ipMT3: FertilizerBreakdown;
  ipTahunan: FertilizerBreakdown;
  // Total Tebus (KT + IP) di Kios ini
  tebusMT1: FertilizerBreakdown;
  tebusMT2: FertilizerBreakdown;
  tebusMT3: FertilizerBreakdown;
  tebusTahunan: FertilizerBreakdown;
  // Sisa Kuota di Kios ini
  sisaMT1: FertilizerBreakdown;
  sisaMT2: FertilizerBreakdown;
  sisaMT3: FertilizerBreakdown;
  sisaTahunan: FertilizerBreakdown;
  // Status di Kios ini
  statusMT1: 'MELEBIHI' | 'SESUAI' | 'BELUM_TEBUS';
  statusMT2: 'MELEBIHI' | 'SESUAI' | 'BELUM_TEBUS';
  statusMT3: 'MELEBIHI' | 'SESUAI' | 'BELUM_TEBUS';
  statusTahunan: 'MELEBIHI' | 'SESUAI' | 'BELUM_TEBUS';
  exceededMT1List: string[];
  exceededMT2List: string[];
  exceededMT3List: string[];
  exceededTahunanList: string[];
  // Riwayat Transaksi Detail di Kios ini
  ktTransactions: TransaksiKartuTani[];
  ipTransactions: TransaksiIpubers[];
}

export interface FarmerMonitoringRow {
  ktp: string;
  namaPetani: string;
  namaKios: string;
  kodeKios: string;
  namaPoktan: string;
  gapoktan: string;
  desa: string;
  kecamatan: string;
  kabupaten: string;
  // Multi-Registrasi e-RDKK & Multi-Kios metadata
  erdkkCount: number;
  isMultiErdkk: boolean;
  isMultiKios: boolean;
  hasCrossKiosTx: boolean;
  kiosBreakdowns: FarmerKiosMonitoring[];
  // Alokasi e-RDKK per MT (Akumulasi Petani di Kecamatan)
  alokasiMT1: FertilizerBreakdown;
  alokasiMT2: FertilizerBreakdown;
  alokasiMT3: FertilizerBreakdown;
  alokasiTahunan: FertilizerBreakdown;
  // Realisasi Tebus Kartu Tani per MT
  ktMT1: FertilizerBreakdown;
  ktMT2: FertilizerBreakdown;
  ktMT3: FertilizerBreakdown;
  ktTahunan: FertilizerBreakdown;
  // Realisasi Tebus i-Pubers per MT
  ipMT1: FertilizerBreakdown;
  ipMT2: FertilizerBreakdown;
  ipMT3: FertilizerBreakdown;
  ipTahunan: FertilizerBreakdown;
  // Total Tebus (KT + IP)
  tebusMT1: FertilizerBreakdown;
  tebusMT2: FertilizerBreakdown;
  tebusMT3: FertilizerBreakdown;
  tebusTahunan: FertilizerBreakdown;
  // Sisa Kuota (Alokasi - Tebus)
  sisaMT1: FertilizerBreakdown;
  sisaMT2: FertilizerBreakdown;
  sisaMT3: FertilizerBreakdown;
  sisaTahunan: FertilizerBreakdown;
  // Statuses
  statusMT1: 'MELEBIHI' | 'SESUAI' | 'BELUM_TEBUS';
  statusMT2: 'MELEBIHI' | 'SESUAI' | 'BELUM_TEBUS';
  statusMT3: 'MELEBIHI' | 'SESUAI' | 'BELUM_TEBUS';
  statusTahunan: 'MELEBIHI' | 'SESUAI' | 'BELUM_TEBUS';
  // Exceeded list
  exceededMT1List: string[];
  exceededMT2List: string[];
  exceededMT3List: string[];
  exceededTahunanList: string[];
  // Transactions matched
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

function cleanNikFast(s?: string): string {
  if (!s) return '';
  return s.indexOf(' ') === -1 && /^\d+$/.test(s) ? s : s.replace(/[^\d]/g, '').trim();
}

/**
 * Computes comprehensive Monitoring Transaksi rows for a Kecamatan (or global scope if selectedKecamatan is empty).
 * Evaluates all 7 fertilizer columns (UREA, NPK, ZA, SP36, Organik, Organik Cair, NPK Formula Khusus)
 * across MT1 (Jan-Apr), MT2 (Mei-Agt), MT3 (Sep-Des), and 1 Tahun, with full per-Kios breakdown.
 */
export function computeKecamatanMonitoringData(
  farmers: FarmerAggregated[],
  records: PetaniRecord[],
  kartuTaniRecords: TransaksiKartuTani[],
  ipubersRecords: TransaksiIpubers[],
  selectedKabupaten: string,
  selectedKecamatan: string
): FarmerMonitoringRow[] {
  const targetKecKey = cleanKecamatanKey(selectedKecamatan);

  // Build set of known Kios identity keys in this Kecamatan from e-RDKK records
  const kecKiosKeys = new Set<string>();
  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    if (r.kodeKios || r.namaKios) {
      kecKiosKeys.add(getKiosIdentityKey(r.kodeKios, r.namaKios));
    }
  }

  // Index Kartu Tani by NIK and Name
  const ktByNik = new Map<string, TransaksiKartuTani[]>();
  const ktByName = new Map<string, TransaksiKartuTani[]>();
  for (let i = 0; i < kartuTaniRecords.length; i++) {
    const kt = kartuTaniRecords[i];
    if (isCancelledStatus(kt.status)) continue;

    // Filter by Kecamatan if transaction explicitly specifies a different Kecamatan
    // (unless its Kios belongs to this Kecamatan)
    if (targetKecKey && kt.kecamatan) {
      const txKecKey = cleanKecamatanKey(kt.kecamatan);
      if (txKecKey && txKecKey !== targetKecKey && txKecKey !== 'rawamerta') {
        const txKiosKey = getKiosIdentityKey(kt.kodeKios, kt.namaKios);
        if (!kecKiosKeys.has(txKiosKey)) continue;
      }
    }

    const n = cleanNikFast(kt.nik);
    if (n) {
      const arr = ktByNik.get(n);
      if (arr) arr.push(kt);
      else ktByNik.set(n, [kt]);
    }
    const nm = (kt.namaPetani || '').trim().toLowerCase();
    if (nm) {
      const arr = ktByName.get(nm);
      if (arr) arr.push(kt);
      else ktByName.set(nm, [kt]);
    }
  }

  // Index i-Pubers by NIK and Name
  const ipByNik = new Map<string, TransaksiIpubers[]>();
  const ipByName = new Map<string, TransaksiIpubers[]>();
  for (let i = 0; i < ipubersRecords.length; i++) {
    const ip = ipubersRecords[i];
    if (isCancelledStatus(ip.status)) continue;

    if (targetKecKey && ip.kecamatan) {
      const txKecKey = cleanKecamatanKey(ip.kecamatan);
      if (txKecKey && txKecKey !== targetKecKey && txKecKey !== 'rawamerta') {
        const txKiosKey = getKiosIdentityKey(ip.kodeKios, ip.namaKios);
        if (!kecKiosKeys.has(txKiosKey)) continue;
      }
    }

    const n = cleanNikFast(ip.nik);
    if (n) {
      const arr = ipByNik.get(n);
      if (arr) arr.push(ip);
      else ipByNik.set(n, [ip]);
    }
    const nm = (ip.namaPetani || '').trim().toLowerCase();
    if (nm) {
      const arr = ipByName.get(nm);
      if (arr) arr.push(ip);
      else ipByName.set(nm, [ip]);
    }
  }

  return farmers.map((farmer) => {
    const fRecords = farmer.records;
    const fNik = cleanNikFast(farmer.ktp);
    const fNama = farmer.namaPetani.trim().toLowerCase();

    // Group farmer's e-RDKK registrations by Kios Pengecer (PPTS)
    const kiosMap = new Map<
      string,
      {
        kiosKey: string;
        kodeKios: string;
        namaKios: string;
        isRegisteredInErdkk: boolean;
        erdkkRecordCount: number;
        poktanSet: Set<string>;
        desaSet: Set<string>;
        komoditasSet: Set<string>;
        luasLahanMT1: number;
        luasLahanMT2: number;
        luasLahanMT3: number;
        alokasiMT1: FertilizerBreakdown;
        alokasiMT2: FertilizerBreakdown;
        alokasiMT3: FertilizerBreakdown;
        ktMT1: FertilizerBreakdown;
        ktMT2: FertilizerBreakdown;
        ktMT3: FertilizerBreakdown;
        ipMT1: FertilizerBreakdown;
        ipMT2: FertilizerBreakdown;
        ipMT3: FertilizerBreakdown;
        ktTransactions: TransaksiKartuTani[];
        ipTransactions: TransaksiIpubers[];
      }
    >();

    const getOrCreateKiosBucket = (
      kodeRaw?: string,
      namaRaw?: string,
      isErdkk = false
    ) => {
      const cleanKode = cleanKiosCode(kodeRaw);
      const resolvedNama = resolveKiosName(cleanKode, namaRaw);

      // Try matching against existing buckets for this farmer using isSameKios
      for (const bucket of kiosMap.values()) {
        if (isSameKios(bucket.kodeKios, bucket.namaKios, cleanKode, resolvedNama)) {
          if (bucket.kodeKios === '-' && cleanKode) bucket.kodeKios = cleanKode;
          if (isErdkk) bucket.isRegisteredInErdkk = true;
          return bucket;
        }
      }

      // If farmer has only 1 registered e-RDKK Kios and incoming transaction has generic placeholder code 'KS-RWM-01'
      if (!isErdkk && kiosMap.size === 1 && cleanKode === 'KS-RWM-01') {
        const singleBucket = Array.from(kiosMap.values())[0];
        if (singleBucket.isRegisteredInErdkk) {
          return singleBucket;
        }
      }

      const kiosKey = getKiosIdentityKey(cleanKode, resolvedNama);
      const newBucket = {
        kiosKey,
        kodeKios: cleanKode || '-',
        namaKios: resolvedNama,
        isRegisteredInErdkk: isErdkk,
        erdkkRecordCount: 0,
        poktanSet: new Set<string>(),
        desaSet: new Set<string>(),
        komoditasSet: new Set<string>(),
        luasLahanMT1: 0,
        luasLahanMT2: 0,
        luasLahanMT3: 0,
        alokasiMT1: createEmptyBreakdown(),
        alokasiMT2: createEmptyBreakdown(),
        alokasiMT3: createEmptyBreakdown(),
        ktMT1: createEmptyBreakdown(),
        ktMT2: createEmptyBreakdown(),
        ktMT3: createEmptyBreakdown(),
        ipMT1: createEmptyBreakdown(),
        ipMT2: createEmptyBreakdown(),
        ipMT3: createEmptyBreakdown(),
        ktTransactions: [],
        ipTransactions: [],
      };
      kiosMap.set(kiosKey, newBucket);
      return newBucket;
    };

    const poktanAllSet = new Set<string>();
    const gapoktanAllSet = new Set<string>();
    const desaAllSet = new Set<string>();

    // 1. Accumulate e-RDKK allocations per Kios and overall
    for (let i = 0; i < fRecords.length; i++) {
      const r = fRecords[i];
      if (r.namaPoktan) poktanAllSet.add(r.namaPoktan.trim());
      if (r.gapoktan) gapoktanAllSet.add(r.gapoktan.trim());
      if (r.kodeDesa) desaAllSet.add(r.kodeDesa.trim());

      const bucket = getOrCreateKiosBucket(r.kodeKios, r.namaKios, true);
      bucket.erdkkRecordCount++;
      if (r.namaPoktan) bucket.poktanSet.add(r.namaPoktan.trim());
      if (r.kodeDesa) bucket.desaSet.add(r.kodeDesa.trim());
      if (r.komoditasMT1) bucket.komoditasSet.add(r.komoditasMT1.trim());
      if (r.komoditasMT2) bucket.komoditasSet.add(r.komoditasMT2.trim());
      if (r.komoditasMT3) bucket.komoditasSet.add(r.komoditasMT3.trim());

      bucket.luasLahanMT1 += Number(r.luasLahanMT1) || 0;
      bucket.luasLahanMT2 += Number(r.luasLahanMT2) || 0;
      bucket.luasLahanMT3 += Number(r.luasLahanMT3) || 0;

      // MT1 (7 Jenis Pupuk)
      bucket.alokasiMT1.urea += Number(r.pupukUreaMT1) || 0;
      bucket.alokasiMT1.npk += Number(r.pupukNpkMT1) || 0;
      bucket.alokasiMT1.za += Number(r.pupukZaMT1) || 0;
      bucket.alokasiMT1.sp36 += Number(r.pupukSp36MT1) || 0;
      bucket.alokasiMT1.organik += Number(r.pupukOrganikMT1) || 0;
      bucket.alokasiMT1.organikCair += Number(r.pupukOrganikCairMT1) || 0;
      bucket.alokasiMT1.npkFormula += Number(r.pupukNpkFormulaMT1) || 0;

      // MT2 (7 Jenis Pupuk)
      bucket.alokasiMT2.urea += Number(r.pupukUreaMT2) || 0;
      bucket.alokasiMT2.npk += Number(r.pupukNpkMT2) || 0;
      bucket.alokasiMT2.za += Number(r.pupukZaMT2) || 0;
      bucket.alokasiMT2.sp36 += Number(r.pupukSp36MT2) || 0;
      bucket.alokasiMT2.organik += Number(r.pupukOrganikMT2) || 0;
      bucket.alokasiMT2.organikCair += Number(r.pupukOrganikCairMT2) || 0;
      bucket.alokasiMT2.npkFormula += Number(r.pupukNpkFormulaMT2) || 0;

      // MT3 (7 Jenis Pupuk)
      bucket.alokasiMT3.urea += Number(r.pupukUreaMT3) || 0;
      bucket.alokasiMT3.npk += Number(r.pupukNpkMT3) || 0;
      bucket.alokasiMT3.za += Number(r.pupukZaMT3) || 0;
      bucket.alokasiMT3.sp36 += Number(r.pupukSp36MT3) || 0;
      bucket.alokasiMT3.organik += Number(r.pupukOrganikMT3) || 0;
      bucket.alokasiMT3.organikCair += Number(r.pupukOrganikCairMT3) || 0;
      bucket.alokasiMT3.npkFormula += Number(r.pupukNpkFormulaMT3) || 0;
    }

    // 2. Match Kartu Tani transactions by NIK (or Name fallback) and bucket by Kios & Musim Tanam
    const rawMatchedKT =
      (fNik ? ktByNik.get(fNik) : undefined) ||
      (fNama ? ktByName.get(fNama) : undefined) ||
      [];

    for (let i = 0; i < rawMatchedKT.length; i++) {
      const tx = rawMatchedKT[i];
      const bucket = getOrCreateKiosBucket(tx.kodeKios, tx.namaKios, false);
      if (tx.poktan && tx.poktan !== '-') bucket.poktanSet.add(tx.poktan.trim());
      bucket.ktTransactions.push(tx);

      const mt = getMusimTanamFromDate(tx.tglTebus, tx.bulan);
      const target = mt === 'MT1' ? bucket.ktMT1 : mt === 'MT2' ? bucket.ktMT2 : bucket.ktMT3;
      target.urea += Number(tx.urea) || 0;
      target.npk += Number(tx.npk) || 0;
      target.za += Number(tx.za) || 0;
      target.sp36 += Number(tx.sp36) || 0;
      target.organik += Number(tx.organik) || 0;
      target.organikCair += Number(tx.organikCair) || 0;
      target.npkFormula += Number(tx.npkFormula) || 0;
    }

    // 3. Match i-Pubers transactions by NIK (or Name fallback) and bucket by Kios & Musim Tanam
    const rawMatchedIP =
      (fNik ? ipByNik.get(fNik) : undefined) ||
      (fNama ? ipByName.get(fNama) : undefined) ||
      [];

    for (let i = 0; i < rawMatchedIP.length; i++) {
      const tx = rawMatchedIP[i];
      const bucket = getOrCreateKiosBucket(tx.kodeKios, tx.namaKios, false);
      if (tx.poktan && tx.poktan !== '-') bucket.poktanSet.add(tx.poktan.trim());
      if (tx.komoditas && tx.komoditas !== '-') bucket.komoditasSet.add(tx.komoditas.trim());
      bucket.ipTransactions.push(tx);

      const mt = getMusimTanamFromDate(tx.tglTebus, tx.bulan);
      const target = mt === 'MT1' ? bucket.ipMT1 : mt === 'MT2' ? bucket.ipMT2 : bucket.ipMT3;
      target.urea += Number(tx.urea) || 0;
      target.npk += Number(tx.npk) || 0;
      target.za += Number(tx.za) || 0;
      target.sp36 += Number(tx.sp36) || 0;
      target.organik += Number(tx.organik) || 0;
      target.organikCair += Number(tx.organikCair) || 0;
      target.npkFormula += Number(tx.npkFormula) || 0;
    }

    // 4. Finalize per-Kios breakdowns and accumulate farmer-level totals
    let alokasiMT1 = createEmptyBreakdown();
    let alokasiMT2 = createEmptyBreakdown();
    let alokasiMT3 = createEmptyBreakdown();

    let ktMT1 = createEmptyBreakdown();
    let ktMT2 = createEmptyBreakdown();
    let ktMT3 = createEmptyBreakdown();

    let ipMT1 = createEmptyBreakdown();
    let ipMT2 = createEmptyBreakdown();
    let ipMT3 = createEmptyBreakdown();

    const kiosBreakdowns: FarmerKiosMonitoring[] = [];
    const kiosExceedNotesMT1: string[] = [];
    const kiosExceedNotesMT2: string[] = [];
    const kiosExceedNotesMT3: string[] = [];
    const kiosExceedNotesTahunan: string[] = [];

    for (const b of kiosMap.values()) {
      finalizeBreakdownTotal(b.alokasiMT1);
      finalizeBreakdownTotal(b.alokasiMT2);
      finalizeBreakdownTotal(b.alokasiMT3);
      const bAlokasiTahunan = sumBreakdowns(sumBreakdowns(b.alokasiMT1, b.alokasiMT2), b.alokasiMT3);

      finalizeBreakdownTotal(b.ktMT1);
      finalizeBreakdownTotal(b.ktMT2);
      finalizeBreakdownTotal(b.ktMT3);
      const bKtTahunan = sumBreakdowns(sumBreakdowns(b.ktMT1, b.ktMT2), b.ktMT3);

      finalizeBreakdownTotal(b.ipMT1);
      finalizeBreakdownTotal(b.ipMT2);
      finalizeBreakdownTotal(b.ipMT3);
      const bIpTahunan = sumBreakdowns(sumBreakdowns(b.ipMT1, b.ipMT2), b.ipMT3);

      const bTebusMT1 = sumBreakdowns(b.ktMT1, b.ipMT1);
      const bTebusMT2 = sumBreakdowns(b.ktMT2, b.ipMT2);
      const bTebusMT3 = sumBreakdowns(b.ktMT3, b.ipMT3);
      const bTebusTahunan = sumBreakdowns(bKtTahunan, bIpTahunan);

      const bSisaMT1 = diffBreakdowns(b.alokasiMT1, bTebusMT1);
      const bSisaMT2 = diffBreakdowns(b.alokasiMT2, bTebusMT2);
      const bSisaMT3 = diffBreakdowns(b.alokasiMT3, bTebusMT3);
      const bSisaTahunan = diffBreakdowns(bAlokasiTahunan, bTebusTahunan);

      const bCheck1 = checkExceeded(b.alokasiMT1, bTebusMT1);
      const bCheck2 = checkExceeded(b.alokasiMT2, bTebusMT2);
      const bCheck3 = checkExceeded(b.alokasiMT3, bTebusMT3);
      const bCheckThn = checkExceeded(bAlokasiTahunan, bTebusTahunan);

      if (kiosMap.size > 1) {
        if (bCheck1.status === 'MELEBIHI') {
          kiosExceedNotesMT1.push(`[${b.namaKios}: ${bCheck1.exceededList.join(', ')}]`);
        }
        if (bCheck2.status === 'MELEBIHI') {
          kiosExceedNotesMT2.push(`[${b.namaKios}: ${bCheck2.exceededList.join(', ')}]`);
        }
        if (bCheck3.status === 'MELEBIHI') {
          kiosExceedNotesMT3.push(`[${b.namaKios}: ${bCheck3.exceededList.join(', ')}]`);
        }
        if (bCheckThn.status === 'MELEBIHI') {
          kiosExceedNotesTahunan.push(`[${b.namaKios}: ${bCheckThn.exceededList.join(', ')}]`);
        }
      }

      kiosBreakdowns.push({
        kiosKey: b.kiosKey,
        kodeKios: b.kodeKios,
        namaKios: b.namaKios,
        isRegisteredInErdkk: b.isRegisteredInErdkk,
        erdkkRecordCount: b.erdkkRecordCount,
        poktanList: Array.from(b.poktanSet),
        desaList: Array.from(b.desaSet),
        komoditasList: Array.from(b.komoditasSet),
        luasLahanMT1: b.luasLahanMT1,
        luasLahanMT2: b.luasLahanMT2,
        luasLahanMT3: b.luasLahanMT3,
        alokasiMT1: b.alokasiMT1,
        alokasiMT2: b.alokasiMT2,
        alokasiMT3: b.alokasiMT3,
        alokasiTahunan: bAlokasiTahunan,
        ktMT1: b.ktMT1,
        ktMT2: b.ktMT2,
        ktMT3: b.ktMT3,
        ktTahunan: bKtTahunan,
        ipMT1: b.ipMT1,
        ipMT2: b.ipMT2,
        ipMT3: b.ipMT3,
        ipTahunan: bIpTahunan,
        tebusMT1: bTebusMT1,
        tebusMT2: bTebusMT2,
        tebusMT3: bTebusMT3,
        tebusTahunan: bTebusTahunan,
        sisaMT1: bSisaMT1,
        sisaMT2: bSisaMT2,
        sisaMT3: bSisaMT3,
        sisaTahunan: bSisaTahunan,
        statusMT1: bCheck1.status,
        statusMT2: bCheck2.status,
        statusMT3: bCheck3.status,
        statusTahunan: bCheckThn.status,
        exceededMT1List: bCheck1.exceededList,
        exceededMT2List: bCheck2.exceededList,
        exceededMT3List: bCheck3.exceededList,
        exceededTahunanList: bCheckThn.exceededList,
        ktTransactions: b.ktTransactions,
        ipTransactions: b.ipTransactions,
      });

      alokasiMT1 = sumBreakdowns(alokasiMT1, b.alokasiMT1);
      alokasiMT2 = sumBreakdowns(alokasiMT2, b.alokasiMT2);
      alokasiMT3 = sumBreakdowns(alokasiMT3, b.alokasiMT3);

      ktMT1 = sumBreakdowns(ktMT1, b.ktMT1);
      ktMT2 = sumBreakdowns(ktMT2, b.ktMT2);
      ktMT3 = sumBreakdowns(ktMT3, b.ktMT3);

      ipMT1 = sumBreakdowns(ipMT1, b.ipMT1);
      ipMT2 = sumBreakdowns(ipMT2, b.ipMT2);
      ipMT3 = sumBreakdowns(ipMT3, b.ipMT3);
    }

    const alokasiTahunan = sumBreakdowns(sumBreakdowns(alokasiMT1, alokasiMT2), alokasiMT3);
    const ktTahunan = sumBreakdowns(sumBreakdowns(ktMT1, ktMT2), ktMT3);
    const ipTahunan = sumBreakdowns(sumBreakdowns(ipMT1, ipMT2), ipMT3);

    const tebusMT1 = sumBreakdowns(ktMT1, ipMT1);
    const tebusMT2 = sumBreakdowns(ktMT2, ipMT2);
    const tebusMT3 = sumBreakdowns(ktMT3, ipMT3);
    const tebusTahunan = sumBreakdowns(ktTahunan, ipTahunan);

    const sisaMT1 = diffBreakdowns(alokasiMT1, tebusMT1);
    const sisaMT2 = diffBreakdowns(alokasiMT2, tebusMT2);
    const sisaMT3 = diffBreakdowns(alokasiMT3, tebusMT3);
    const sisaTahunan = diffBreakdowns(alokasiTahunan, tebusTahunan);

    const check1 = checkExceeded(alokasiMT1, tebusMT1);
    const check2 = checkExceeded(alokasiMT2, tebusMT2);
    const check3 = checkExceeded(alokasiMT3, tebusMT3);
    const checkThn = checkExceeded(alokasiTahunan, tebusTahunan);

    // Also flag if a specific Kios exceeded its e-RDKK allocation in Multi-Kios scenarios
    const finalStatusMT1 =
      check1.status === 'MELEBIHI' || kiosExceedNotesMT1.length > 0
        ? 'MELEBIHI'
        : check1.status;
    const finalStatusMT2 =
      check2.status === 'MELEBIHI' || kiosExceedNotesMT2.length > 0
        ? 'MELEBIHI'
        : check2.status;
    const finalStatusMT3 =
      check3.status === 'MELEBIHI' || kiosExceedNotesMT3.length > 0
        ? 'MELEBIHI'
        : check3.status;
    const finalStatusTahunan =
      checkThn.status === 'MELEBIHI' || kiosExceedNotesTahunan.length > 0
        ? 'MELEBIHI'
        : checkThn.status;

    const finalExceededMT1 =
      check1.exceededList.length > 0 ? check1.exceededList : kiosExceedNotesMT1;
    const finalExceededMT2 =
      check2.exceededList.length > 0 ? check2.exceededList : kiosExceedNotesMT2;
    const finalExceededMT3 =
      check3.exceededList.length > 0 ? check3.exceededList : kiosExceedNotesMT3;
    const finalExceededTahunan =
      checkThn.exceededList.length > 0 ? checkThn.exceededList : kiosExceedNotesTahunan;

    const registeredKiosCount = kiosBreakdowns.filter((k) => k.isRegisteredInErdkk).length;
    const isMultiKios = registeredKiosCount > 1 || kiosBreakdowns.length > 1;
    const hasCrossKiosTx = kiosBreakdowns.some(
      (k) => !k.isRegisteredInErdkk && k.tebusTahunan.total > 0
    );

    const allKiosNames = kiosBreakdowns.map((k) => k.namaKios).join(' • ');
    const allKiosCodes = kiosBreakdowns
      .map((k) => k.kodeKios)
      .filter((c) => c && c !== '-')
      .join(', ');

    const resolvedPrimaryPoktan = resolvePoktanName(
      farmer.ktp,
      farmer.namaPetani,
      Array.from(poktanAllSet).join(', ') || farmer.poktanList[0] || '-',
      records
    );

    return {
      ktp: farmer.ktp,
      namaPetani: farmer.namaPetani,
      namaKios: allKiosNames || resolveKiosName(farmer.kiosList[0]?.kode, farmer.kiosList[0]?.nama),
      kodeKios: allKiosCodes || farmer.kiosList[0]?.kode || '-',
      namaPoktan: resolvedPrimaryPoktan,
      gapoktan: Array.from(gapoktanAllSet).join(', ') || '-',
      desa: Array.from(desaAllSet).join(', ') || farmer.desaList[0] || '-',
      kecamatan: selectedKecamatan,
      kabupaten: selectedKabupaten,
      erdkkCount: fRecords.length,
      isMultiErdkk: fRecords.length > 1,
      isMultiKios,
      hasCrossKiosTx,
      kiosBreakdowns,
      alokasiMT1,
      alokasiMT2,
      alokasiMT3,
      alokasiTahunan,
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
      statusMT1: finalStatusMT1,
      statusMT2: finalStatusMT2,
      statusMT3: finalStatusMT3,
      statusTahunan: finalStatusTahunan,
      exceededMT1List: finalExceededMT1,
      exceededMT2List: finalExceededMT2,
      exceededMT3List: finalExceededMT3,
      exceededTahunanList: finalExceededTahunan,
      ktTransactions: rawMatchedKT,
      ipTransactions: rawMatchedIP,
    };
  });
}
