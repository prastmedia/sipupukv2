import { PetaniRecord, FarmerAggregated } from '../types/fertilizer';
import { resolveKiosName, getKiosIdentityKey, cleanKiosCode } from './kiosUtils';

// Shared text normalization for aggregation and regional summaries.
const normalize = (value?: string) => (value || '').normalize('NFKC').trim().toLocaleUpperCase('id-ID').replace(/\s+/g, ' ');

export interface AggregateFarmersResult {
  farmers: FarmerAggregated[];
  byNikMap: Map<string, FarmerAggregated[]>;
  stats: {
    totalRecords: number;
    totalPetani: number;
    multiPoktanCount: number;
    multiKiosCount: number;
    duplicateRecordCount: number;
    exceedingLandCount: number;
    totalUrea: number;
    totalNpk: number;
    totalNpkFormula: number;
    totalOrganik: number;
    totalZa: number;
    totalSp36: number;
    totalOrganikCair: number;
    grandTotalPupuk: number;
    totalLuasLahanHa: number;
  };
}

/**
 * Stable identity for one farmer allocation. A NIK may legitimately have
 * multiple registrations, so selection keys must also include district and kiosk.
 */
export function getFarmerAllocationKey(value: FarmerAggregated | PetaniRecord): string {
  const record = 'records' in value ? value.records[0] : value;
  const normalize = (input?: string) => (input || '').normalize('NFKC').trim().toLocaleUpperCase('id-ID').replace(/\s+/g, ' ');
  const nik = (value.ktp || record?.ktp || '').replace(/\s+/g, '').trim();
  const kioskCode = cleanKiosCode(record?.kodeKios);
  const kioskIdentity = kioskCode ? 'CODE:' + kioskCode : 'NAME:' + normalize(record?.namaKios);
  return [nik, normalize(record?.kabupaten), normalize(record?.kecamatan), kioskIdentity].join('::');
}

export function getPetaniAllocationRowSignature(r: PetaniRecord): string {
  const normalize = (input?: string) => (input || '').normalize('NFKC').trim().toLocaleUpperCase('id-ID').replace(/\s+/g, ' ');
  const nik = (r.ktp || '').replace(/\s+/g, '').trim();
  const kioskCode = cleanKiosCode(r.kodeKios);
  const kioskKey = kioskCode ? 'CODE:' + kioskCode : 'NAME:' + normalize(r.namaKios);
  const allocationKey = [nik, normalize(r.kabupaten), normalize(r.kecamatan), kioskKey].join('::');
  return [
    allocationKey, normalize(r.namaPetani), normalize(r.subsektor), normalize(r.kodeDesa), normalize(r.namaPoktan),
    normalize(r.komoditasMT1), normalize(r.komoditasMT2), normalize(r.komoditasMT3),
    Number(r.luasLahanMT1) || 0, Number(r.luasLahanMT2) || 0, Number(r.luasLahanMT3) || 0,
    Number(r.pupukUreaMT1) || 0, Number(r.pupukNpkMT1) || 0, Number(r.pupukNpkFormulaMT1) || 0,
    Number(r.pupukOrganikMT1) || 0, Number(r.pupukZaMT1) || 0, Number(r.pupukSp36MT1) || 0, Number(r.pupukOrganikCairMT1) || 0,
    Number(r.pupukUreaMT2) || 0, Number(r.pupukNpkMT2) || 0, Number(r.pupukNpkFormulaMT2) || 0,
    Number(r.pupukOrganikMT2) || 0, Number(r.pupukZaMT2) || 0, Number(r.pupukSp36MT2) || 0, Number(r.pupukOrganikCairMT2) || 0,
    Number(r.pupukUreaMT3) || 0, Number(r.pupukNpkMT3) || 0, Number(r.pupukNpkFormulaMT3) || 0,
    Number(r.pupukOrganikMT3) || 0, Number(r.pupukZaMT3) || 0, Number(r.pupukSp36MT3) || 0, Number(r.pupukOrganikCairMT3) || 0,
  ].join('|');
}

const aggregateFarmersCache = new WeakMap<PetaniRecord[], AggregateFarmersResult>();
const aggregateCommoditiesCache = new WeakMap<PetaniRecord[], any[]>();
const aggregateWilayahCache = new WeakMap<PetaniRecord[], WilayahSummary[]>();

export function aggregateFarmers(records: PetaniRecord[]): AggregateFarmersResult {
  if (records && typeof records === 'object') {
    const cached = aggregateFarmersCache.get(records);
    if (cached && cached.stats.totalRecords === records.length) {
      return cached;
    }
  }

  // Allocation identity is NIK + source district + kiosk. Official kiosk code
  // wins; normalized kiosk name is used only when the code is unavailable.
  const farmerKioskMap = new Map<string, PetaniRecord[]>();
  const kiosByNikDistrict = new Map<string, Set<string>>();
  const poktansByNik = new Map<string, Set<string>>();
  // Duplicate registration is checked per NIK + district + commodity across
  // distinct source e-RDKK rows. Repeating a commodity across MT columns in
  // one source row is intentionally counted only once.
  const duplicateRegistrationCounts = new Map<string, number>();
  const rowSignature = (r: PetaniRecord, allocationKey: string) => [
    allocationKey, normalize(r.namaPetani), normalize(r.subsektor), normalize(r.kodeDesa), normalize(r.namaPoktan),
    normalize(r.komoditasMT1), normalize(r.komoditasMT2), normalize(r.komoditasMT3),
    Number(r.luasLahanMT1) || 0, Number(r.luasLahanMT2) || 0, Number(r.luasLahanMT3) || 0,
    Number(r.pupukUreaMT1) || 0, Number(r.pupukNpkMT1) || 0, Number(r.pupukNpkFormulaMT1) || 0,
    Number(r.pupukOrganikMT1) || 0, Number(r.pupukZaMT1) || 0, Number(r.pupukSp36MT1) || 0, Number(r.pupukOrganikCairMT1) || 0,
    Number(r.pupukUreaMT2) || 0, Number(r.pupukNpkMT2) || 0, Number(r.pupukNpkFormulaMT2) || 0,
    Number(r.pupukOrganikMT2) || 0, Number(r.pupukZaMT2) || 0, Number(r.pupukSp36MT2) || 0, Number(r.pupukOrganikCairMT2) || 0,
    Number(r.pupukUreaMT3) || 0, Number(r.pupukNpkMT3) || 0, Number(r.pupukNpkFormulaMT3) || 0,
    Number(r.pupukOrganikMT3) || 0, Number(r.pupukZaMT3) || 0, Number(r.pupukSp36MT3) || 0, Number(r.pupukOrganikCairMT3) || 0,
  ].join('|');

  for (const record of records) {
    const cleanKtp = (record.ktp || '').toString().replace(/\s+/g, '').trim();
    const code = cleanKiosCode(record.kodeKios);
    const kioskKey = code ? `CODE:${code}` : normalize(record.namaKios) ? `NAME:${normalize(record.namaKios)}` : 'KIOS:UNKNOWN';
    const districtKey = [normalize(record.kabupaten), normalize(record.kecamatan)].join('|');
    const allocationKey = [cleanKtp, districtKey, kioskKey].join('::');
    const rows = farmerKioskMap.get(allocationKey);
    if (rows) rows.push(record); else farmerKioskMap.set(allocationKey, [record]);
    if (cleanKtp) {
      const nikDistrictKey = [cleanKtp, districtKey].join('::');
      const kios = kiosByNikDistrict.get(nikDistrictKey) || new Set<string>();
      kios.add(kioskKey);
      kiosByNikDistrict.set(nikDistrictKey, kios);
    }
    if (cleanKtp && normalize(record.namaPoktan)) {
      const poktans = poktansByNik.get(cleanKtp) || new Set<string>();
      poktans.add(`${normalize(record.namaPoktan)}|${normalize(record.kodeDesa)}`);
      poktansByNik.set(cleanKtp, poktans);
    }
    const commoditiesInSourceRow = new Set([
      normalize(record.komoditasMT1),
      normalize(record.komoditasMT2),
      normalize(record.komoditasMT3),
    ].filter(Boolean));
    commoditiesInSourceRow.forEach((commodity) => {
      const duplicateKey = [cleanKtp, districtKey, commodity].join('::');
      duplicateRegistrationCounts.set(duplicateKey, (duplicateRegistrationCounts.get(duplicateKey) || 0) + 1);
    });
  }

  const aggregatedList: FarmerAggregated[] = [];
  const byNikMap = new Map<string, FarmerAggregated[]>();

  const multiPoktanCount = Array.from(poktansByNik.values()).filter((poktans) => poktans.size > 1).length;
  const multiKiosCount = Array.from(kiosByNikDistrict.values()).filter((kios) => kios.size > 1).length;
  let duplicateRecordCount = 0;
  let exceedingLandCount = 0;

  let totalUrea = 0;
  let totalNpk = 0;
  let totalNpkFormula = 0;
  let totalOrganik = 0;
  let totalZa = 0;
  let totalSp36 = 0;
  let totalOrganikCair = 0;
  let grandTotalPupuk = 0;
  let totalLuasLahanHa = 0;

  farmerKioskMap.forEach((farmerRecords, allocationKey) => {
    const ktpKey = (farmerRecords[0].ktp || '').toString().replace(/\s+/g, '').trim();
    const first = farmerRecords[0];

    const kabupatenSet = new Set<string>();
    const kecamatanSet = new Set<string>();
    const poktanSet = new Set<string>();
    const poktanIdentitySet = new Set<string>();
    const kiosMap = new Map<string, { kode: string; nama: string }>(); // identityKey -> { kode, nama }
    const penyuluhSet = new Set<string>();
    const desaSet = new Set<string>();
    const komoditasSet = new Set<string>();
    // Keep every source row for audit, but only count an identical allocation row once.
    const uniqueFarmerRecords: PetaniRecord[] = [];
    const seenAllocationRows = new Set<string>();
    farmerRecords.forEach((record) => {
      const signature = rowSignature(record, allocationKey);
      if (!seenAllocationRows.has(signature)) {
        seenAllocationRows.add(signature);
        uniqueFarmerRecords.push(record);
      }
    });

    let totalLuasLahanMT1 = 0;
    let totalLuasLahanMT2 = 0;
    let totalLuasLahanMT3 = 0;

    let ureaMT1 = 0;
    let npkMT1 = 0;
    let npkFormulaMT1 = 0;
    let organikMT1 = 0;
    let zaMT1 = 0;
    let sp36MT1 = 0;
    let organikCairMT1 = 0;

    let ureaMT2 = 0;
    let npkMT2 = 0;
    let npkFormulaMT2 = 0;
    let organikMT2 = 0;
    let zaMT2 = 0;
    let sp36MT2 = 0;
    let organikCairMT2 = 0;

    let ureaMT3 = 0;
    let npkMT3 = 0;
    let npkFormulaMT3 = 0;
    let organikMT3 = 0;
    let zaMT3 = 0;
    let sp36MT3 = 0;
    let organikCairMT3 = 0;

    uniqueFarmerRecords.forEach((r) => {
      if (r.kabupaten) kabupatenSet.add(r.kabupaten.trim());
      if (r.kecamatan) kecamatanSet.add(r.kecamatan.trim());
      if (r.namaPoktan) {
        poktanSet.add(r.namaPoktan.trim());
        poktanIdentitySet.add(`${normalize(r.namaPoktan)}|${normalize(r.kodeDesa)}`);
      }
      if (r.kodeKios || r.namaKios) {
        const kCode = cleanKiosCode(r.kodeKios);
        const kName = resolveKiosName(kCode, r.namaKios);
        const kKey = kCode ? `CODE:${kCode}` : getKiosIdentityKey(kCode, kName);
        const existing = kiosMap.get(kKey);
        if (!existing) {
          kiosMap.set(kKey, { kode: kCode || '-', nama: kName });
        } else if (existing.kode === '-' && kCode) {
          existing.kode = kCode;
        }
      }
      if (r.namaPenyuluh) penyuluhSet.add(r.namaPenyuluh.trim());
      if (r.kodeDesa) desaSet.add(r.kodeDesa.trim());

      if (r.komoditasMT1) komoditasSet.add(r.komoditasMT1.trim());
      if (r.komoditasMT2) komoditasSet.add(r.komoditasMT2.trim());
      if (r.komoditasMT3) komoditasSet.add(r.komoditasMT3.trim());

      totalLuasLahanMT1 += Number(r.luasLahanMT1) || 0;
      totalLuasLahanMT2 += Number(r.luasLahanMT2) || 0;
      totalLuasLahanMT3 += Number(r.luasLahanMT3) || 0;

      ureaMT1 += Number(r.pupukUreaMT1) || 0;
      npkMT1 += Number(r.pupukNpkMT1) || 0;
      npkFormulaMT1 += Number(r.pupukNpkFormulaMT1) || 0;
      organikMT1 += Number(r.pupukOrganikMT1) || 0;
      zaMT1 += Number(r.pupukZaMT1) || 0;
      sp36MT1 += Number(r.pupukSp36MT1) || 0;
      organikCairMT1 += Number(r.pupukOrganikCairMT1) || 0;

      ureaMT2 += Number(r.pupukUreaMT2) || 0;
      npkMT2 += Number(r.pupukNpkMT2) || 0;
      npkFormulaMT2 += Number(r.pupukNpkFormulaMT2) || 0;
      organikMT2 += Number(r.pupukOrganikMT2) || 0;
      zaMT2 += Number(r.pupukZaMT2) || 0;
      sp36MT2 += Number(r.pupukSp36MT2) || 0;
      organikCairMT2 += Number(r.pupukOrganikCairMT2) || 0;

      ureaMT3 += Number(r.pupukUreaMT3) || 0;
      npkMT3 += Number(r.pupukNpkMT3) || 0;
      npkFormulaMT3 += Number(r.pupukNpkFormulaMT3) || 0;
      organikMT3 += Number(r.pupukOrganikMT3) || 0;
      zaMT3 += Number(r.pupukZaMT3) || 0;
      sp36MT3 += Number(r.pupukSp36MT3) || 0;
      organikCairMT3 += Number(r.pupukOrganikCairMT3) || 0;
    });

    const totalMT1 = ureaMT1 + npkMT1 + npkFormulaMT1 + organikMT1 + zaMT1 + sp36MT1 + organikCairMT1;
    const totalMT2 = ureaMT2 + npkMT2 + npkFormulaMT2 + organikMT2 + zaMT2 + sp36MT2 + organikCairMT2;
    const totalMT3 = ureaMT3 + npkMT3 + npkFormulaMT3 + organikMT3 + zaMT3 + sp36MT3 + organikCairMT3;

    const totalUrea1Tahun = ureaMT1 + ureaMT2 + ureaMT3;
    const totalNpk1Tahun = npkMT1 + npkMT2 + npkMT3;
    const totalNpkFormula1Tahun = npkFormulaMT1 + npkFormulaMT2 + npkFormulaMT3;
    const totalOrganik1Tahun = organikMT1 + organikMT2 + organikMT3;
    const totalZa1Tahun = zaMT1 + zaMT2 + zaMT3;
    const totalSp361Tahun = sp36MT1 + sp36MT2 + sp36MT3;
    const totalOrganikCair1Tahun = organikCairMT1 + organikCairMT2 + organikCairMT3;
    const grandTotalPupuk1Tahun = totalMT1 + totalMT2 + totalMT3;

    const maxLuasLahanMT = Math.max(totalLuasLahanMT1, totalLuasLahanMT2, totalLuasLahanMT3);

    // Anomalies
    const nikPoktanCount = poktansByNik.get(ktpKey)?.size || poktanIdentitySet.size;
    const isMultiPoktan = nikPoktanCount > 1;
    const nikDistrictKey = [ktpKey, [normalize(first.kabupaten), normalize(first.kecamatan)].join('|')].join('::');
    const kiosInDistrict = kiosByNikDistrict.get(nikDistrictKey)?.size || 0;
    const isMultiKios = Boolean(ktpKey) && kiosInDistrict > 1;
    const isDuplicateEntry = farmerRecords.some((r) => {
      const commoditiesInSourceRow = new Set([
        normalize(r.komoditasMT1),
        normalize(r.komoditasMT2),
        normalize(r.komoditasMT3),
      ].filter(Boolean));
      return Array.from(commoditiesInSourceRow).some((commodity) => {
        const duplicateKey = [ktpKey, [normalize(r.kabupaten), normalize(r.kecamatan)].join('|'), commodity].join('::');
        return (duplicateRegistrationCounts.get(duplicateKey) || 0) > 1;
      });
    });
    const isExceedingMaxLand = maxLuasLahanMT > 2.0;
    const isInvalidNik = ktpKey.length !== 16 || !/^\d{16}$/.test(ktpKey);

    const anomalyReasons: string[] = [];
    if (isMultiPoktan) {
      anomalyReasons.push(`Terdaftar pada ${nikPoktanCount} kombinasi Poktan/Desa pada seluruh alokasi NIK`);
    }
    if (isMultiKios) {
      anomalyReasons.push(`NIK ini terdaftar pada ${kiosInDistrict} kios/pengecer berbeda dalam Kecamatan ${first.kecamatan || '-'}`);
      // Counted once per unique NIK above, not once per kiosk allocation.
    }
    if (isDuplicateEntry) {
      anomalyReasons.push('NIK terdaftar pada lebih dari satu baris e-RDKK dengan komoditas yang sama dalam kecamatan ini');
      duplicateRecordCount++;
    }
    if (isExceedingMaxLand) {
      anomalyReasons.push(`Luas lahan akumulasi ${maxLuasLahanMT.toFixed(2)} Ha melebihi ambang batas maksimal 2.0 Ha`);
      exceedingLandCount++;
    }
    if (isInvalidNik) {
      anomalyReasons.push(`Format NIK tidak standar (${ktpKey.length} digit, seharusnya 16 digit angka)`);
    }

    const kiosList = Array.from(kiosMap.values());

    const aggregated: FarmerAggregated = {
      ktp: ktpKey,
      namaPetani: first.namaPetani,
      tempatLahir: first.tempatLahir,
      tanggalLahir: first.tanggalLahir,
      namaIbuKandung: first.namaIbuKandung,
      alamat: first.alamat,
      subsektor: first.subsektor,

      kabupatenList: Array.from(kabupatenSet),
      kecamatanList: Array.from(kecamatanSet),
      poktanList: Array.from(poktanSet),
      kiosList,
      penyuluhList: Array.from(penyuluhSet),
      desaList: Array.from(desaSet),
      records: farmerRecords,

      totalLuasLahanMT1,
      totalLuasLahanMT2,
      totalLuasLahanMT3,
      maxLuasLahanMT,

      ureaMT1,
      npkMT1,
      npkFormulaMT1,
      organikMT1,
      zaMT1,
      sp36MT1,
      organikCairMT1,
      totalMT1,

      ureaMT2,
      npkMT2,
      npkFormulaMT2,
      organikMT2,
      zaMT2,
      sp36MT2,
      organikCairMT2,
      totalMT2,

      ureaMT3,
      npkMT3,
      npkFormulaMT3,
      organikMT3,
      zaMT3,
      sp36MT3,
      organikCairMT3,
      totalMT3,

      totalUrea1Tahun,
      totalNpk1Tahun,
      totalNpkFormula1Tahun,
      totalOrganik1Tahun,
      totalZa1Tahun,
      totalSp361Tahun,
      totalOrganikCair1Tahun,
      grandTotalPupuk1Tahun,

      komoditasList: Array.from(komoditasSet).filter(Boolean),

      isMultiPoktan,
      isMultiKios,
      isDuplicateEntry,
      isExceedingMaxLand,
      isInvalidNik,
      anomalyReasons,
    };

    aggregatedList.push(aggregated);
    const nikAllocations = byNikMap.get(ktpKey) || [];
    nikAllocations.push(aggregated);
    byNikMap.set(ktpKey, nikAllocations);

    totalUrea += totalUrea1Tahun;
    totalNpk += totalNpk1Tahun;
    totalNpkFormula += totalNpkFormula1Tahun;
    totalOrganik += totalOrganik1Tahun;
    totalZa += totalZa1Tahun;
    totalSp36 += totalSp361Tahun;
    totalOrganikCair += totalOrganikCair1Tahun;
    grandTotalPupuk += grandTotalPupuk1Tahun;
    totalLuasLahanHa += maxLuasLahanMT;
  });

  const result: AggregateFarmersResult = {
    farmers: aggregatedList,
    byNikMap,
    stats: {
      totalRecords: records.length,
      totalPetani: new Set(records.map((r) => (r.ktp || '').replace(/\s+/g, '').trim()).filter(Boolean)).size,
      multiPoktanCount,
      multiKiosCount,
      duplicateRecordCount,
      exceedingLandCount,
      totalUrea,
      totalNpk,
      totalNpkFormula,
      totalOrganik,
      totalZa,
      totalSp36,
      totalOrganikCair,
      grandTotalPupuk,
      totalLuasLahanHa,
    },
  };

  if (records && typeof records === 'object') {
    aggregateFarmersCache.set(records, result);
  }
  return result;
}

export function aggregateCommodities(records: PetaniRecord[]) {
  if (records && typeof records === 'object') {
    const cached = aggregateCommoditiesCache.get(records);
    if (cached) return cached;
  }

  const map = new Map<string, {
    komoditas: string;
    subsektor: string;
    totalLuasHa: number;
    ureaKg: number;
    npkKg: number;
    npkFormulaKg: number;
    organikKg: number;
    zaKg: number;
    sp36Kg: number;
    organikCairKg: number;
    totalPupukKg: number;
    petaniCount: Set<string>;
  }>();

  const seenAllocationRows = new Set<string>();
  records.forEach((r) => {
    const signature = getPetaniAllocationRowSignature(r);
    if (seenAllocationRows.has(signature)) return;
    seenAllocationRows.add(signature);
    // MT1
    if (r.komoditasMT1) {
      const k = r.komoditasMT1.trim();
      if (!map.has(k)) {
        map.set(k, {
          komoditas: k,
          subsektor: r.subsektor || 'Tanaman Pangan',
          totalLuasHa: 0,
          ureaKg: 0,
          npkKg: 0,
          npkFormulaKg: 0,
          organikKg: 0,
          zaKg: 0,
          sp36Kg: 0,
          organikCairKg: 0,
          totalPupukKg: 0,
          petaniCount: new Set(),
        });
      }
      const entry = map.get(k)!;
      entry.totalLuasHa += Number(r.luasLahanMT1) || 0;
      entry.ureaKg += Number(r.pupukUreaMT1) || 0;
      entry.npkKg += Number(r.pupukNpkMT1) || 0;
      entry.npkFormulaKg += Number(r.pupukNpkFormulaMT1) || 0;
      entry.organikKg += Number(r.pupukOrganikMT1) || 0;
      entry.zaKg += Number(r.pupukZaMT1) || 0;
      entry.sp36Kg += Number(r.pupukSp36MT1) || 0;
      entry.organikCairKg += Number(r.pupukOrganikCairMT1) || 0;
      if (r.ktp) entry.petaniCount.add(r.ktp);
    }

    // MT2
    if (r.komoditasMT2) {
      const k = r.komoditasMT2.trim();
      if (!map.has(k)) {
        map.set(k, {
          komoditas: k,
          subsektor: r.subsektor || 'Tanaman Pangan',
          totalLuasHa: 0,
          ureaKg: 0,
          npkKg: 0,
          npkFormulaKg: 0,
          organikKg: 0,
          zaKg: 0,
          sp36Kg: 0,
          organikCairKg: 0,
          totalPupukKg: 0,
          petaniCount: new Set(),
        });
      }
      const entry = map.get(k)!;
      entry.totalLuasHa += Number(r.luasLahanMT2) || 0;
      entry.ureaKg += Number(r.pupukUreaMT2) || 0;
      entry.npkKg += Number(r.pupukNpkMT2) || 0;
      entry.npkFormulaKg += Number(r.pupukNpkFormulaMT2) || 0;
      entry.organikKg += Number(r.pupukOrganikMT2) || 0;
      entry.zaKg += Number(r.pupukZaMT2) || 0;
      entry.sp36Kg += Number(r.pupukSp36MT2) || 0;
      entry.organikCairKg += Number(r.pupukOrganikCairMT2) || 0;
      if (r.ktp) entry.petaniCount.add(r.ktp);
    }

    // MT3
    if (r.komoditasMT3) {
      const k = r.komoditasMT3.trim();
      if (!map.has(k)) {
        map.set(k, {
          komoditas: k,
          subsektor: r.subsektor || 'Tanaman Pangan',
          totalLuasHa: 0,
          ureaKg: 0,
          npkKg: 0,
          npkFormulaKg: 0,
          organikKg: 0,
          zaKg: 0,
          sp36Kg: 0,
          organikCairKg: 0,
          totalPupukKg: 0,
          petaniCount: new Set(),
        });
      }
      const entry = map.get(k)!;
      entry.totalLuasHa += Number(r.luasLahanMT3) || 0;
      entry.ureaKg += Number(r.pupukUreaMT3) || 0;
      entry.npkKg += Number(r.pupukNpkMT3) || 0;
      entry.npkFormulaKg += Number(r.pupukNpkFormulaMT3) || 0;
      entry.organikKg += Number(r.pupukOrganikMT3) || 0;
      entry.zaKg += Number(r.pupukZaMT3) || 0;
      entry.sp36Kg += Number(r.pupukSp36MT3) || 0;
      entry.organikCairKg += Number(r.pupukOrganikCairMT3) || 0;
      if (r.ktp) entry.petaniCount.add(r.ktp);
    }
  });

  const list = Array.from(map.values()).map((item) => ({
    ...item,
    totalPupukKg:
      item.ureaKg +
      item.npkKg +
      item.npkFormulaKg +
      item.organikKg +
      item.zaKg +
      item.sp36Kg +
      item.organikCairKg,
    totalPetani: item.petaniCount.size,
  }));

  list.sort((a, b) => b.totalPupukKg - a.totalPupukKg);
  if (records && typeof records === 'object') {
    aggregateCommoditiesCache.set(records, list);
  }
  return list;
}

export function formatKg(val: number): string {
  return new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 }).format(val);
}

export function formatHa(val: number): string {
  return new Intl.NumberFormat('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(val);
}

export interface WilayahSummary {
  kabupaten: string;
  kecamatan: string;
  totalPetani: number;
  totalDesa: number;
  totalPoktan: number;
  totalKios: number;
  totalLuasHa: number;
  ureaKg: number;
  npkKg: number;
  npkFormulaKg: number;
  organikKg: number;
  zaKg: number;
  sp36Kg: number;
  organikCairKg: number;
  totalPupukKg: number;
}

export function aggregateByWilayah(records: PetaniRecord[]): WilayahSummary[] {
  if (records && typeof records === 'object') {
    const cached = aggregateWilayahCache.get(records);
    if (cached) return cached;
  }

  const map = new Map<string, {
    kabupaten: string;
    kecamatan: string;
    petaniSet: Set<string>;
    desaSet: Set<string>;
    poktanSet: Set<string>;
    kiosSet: Set<string>;
    totalLuasHa: number;
    ureaKg: number;
    npkKg: number;
    npkFormulaKg: number;
    organikKg: number;
    zaKg: number;
    sp36Kg: number;
    organikCairKg: number;
  }>();

  const seenAllocationRows = new Set<string>();
  records.forEach((r) => {
    const signature = getPetaniAllocationRowSignature(r);
    if (seenAllocationRows.has(signature)) return;
    seenAllocationRows.add(signature);
    const kab = (r.kabupaten || '').trim() || 'Kabupaten Belum Ditentukan';
    const kec = (r.kecamatan || '').trim() || 'Kecamatan Belum Ditentukan';
    const key = `${kab}___${kec}`;

    if (!map.has(key)) {
      map.set(key, {
        kabupaten: kab,
        kecamatan: kec,
        petaniSet: new Set(),
        desaSet: new Set(),
        poktanSet: new Set(),
        kiosSet: new Set(),
        totalLuasHa: 0,
        ureaKg: 0,
        npkKg: 0,
        npkFormulaKg: 0,
        organikKg: 0,
        zaKg: 0,
        sp36Kg: 0,
        organikCairKg: 0,
      });
    }

    const item = map.get(key)!;
    if (r.ktp) item.petaniSet.add(r.ktp);
    if (r.kodeDesa) item.desaSet.add(r.kodeDesa);
    if (r.namaPoktan && r.namaPoktan.trim()) {
      item.poktanSet.add(`${normalize(r.namaPoktan)}|${normalize(r.kodeDesa)}`);
    }
    const kName = resolveKiosName(r.kodeKios, r.namaKios);
    const kCode = cleanKiosCode(r.kodeKios);
    if (kCode || kName) {
      item.kiosSet.add(kCode ? `CODE:${kCode}` : `NAME:${normalize(kName)}`);
    }

    const luas = Math.max(
      Number(r.luasLahanMT1) || 0,
      Number(r.luasLahanMT2) || 0,
      Number(r.luasLahanMT3) || 0
    );
    item.totalLuasHa += luas;

    const u = (Number(r.pupukUreaMT1) || 0) + (Number(r.pupukUreaMT2) || 0) + (Number(r.pupukUreaMT3) || 0);
    const n = (Number(r.pupukNpkMT1) || 0) + (Number(r.pupukNpkMT2) || 0) + (Number(r.pupukNpkMT3) || 0);
    const nf = (Number(r.pupukNpkFormulaMT1) || 0) + (Number(r.pupukNpkFormulaMT2) || 0) + (Number(r.pupukNpkFormulaMT3) || 0);
    const o = (Number(r.pupukOrganikMT1) || 0) + (Number(r.pupukOrganikMT2) || 0) + (Number(r.pupukOrganikMT3) || 0);
    const z = (Number(r.pupukZaMT1) || 0) + (Number(r.pupukZaMT2) || 0) + (Number(r.pupukZaMT3) || 0);
    const sp = (Number(r.pupukSp36MT1) || 0) + (Number(r.pupukSp36MT2) || 0) + (Number(r.pupukSp36MT3) || 0);
    const oc = (Number(r.pupukOrganikCairMT1) || 0) + (Number(r.pupukOrganikCairMT2) || 0) + (Number(r.pupukOrganikCairMT3) || 0);

    item.ureaKg += u;
    item.npkKg += n;
    item.npkFormulaKg += nf;
    item.organikKg += o;
    item.zaKg += z;
    item.sp36Kg += sp;
    item.organikCairKg += oc;
  });

  const list: WilayahSummary[] = Array.from(map.values()).map((v) => ({
    kabupaten: v.kabupaten,
    kecamatan: v.kecamatan,
    totalPetani: v.petaniSet.size,
    totalDesa: v.desaSet.size,
    totalPoktan: v.poktanSet.size,
    totalKios: v.kiosSet.size,
    totalLuasHa: v.totalLuasHa,
    ureaKg: v.ureaKg,
    npkKg: v.npkKg,
    npkFormulaKg: v.npkFormulaKg,
    organikKg: v.organikKg,
    zaKg: v.zaKg,
    sp36Kg: v.sp36Kg,
    organikCairKg: v.organikCairKg,
    totalPupukKg:
      v.ureaKg +
      v.npkKg +
      v.npkFormulaKg +
      v.organikKg +
      v.zaKg +
      v.sp36Kg +
      v.organikCairKg,
  }));

  list.sort((a, b) => {
    if (a.kabupaten !== b.kabupaten) return a.kabupaten.localeCompare(b.kabupaten);
    return a.kecamatan.localeCompare(b.kecamatan);
  });

  if (records && typeof records === 'object') {
    aggregateWilayahCache.set(records, list);
  }
  return list;
}
