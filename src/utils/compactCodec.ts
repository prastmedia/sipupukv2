import { PetaniRecord } from '../types/fertilizer';
import { TransaksiKartuTani, TransaksiIpubers } from '../types/transaksi';
import { RegisteredDesa } from './desaUtils';

/**
 * Fast 32-bit FNV-1a hash for O(N) partition change detection without JSON.stringify overhead
 */
export function fnv1aHash(str: string, seed = 0x811c9dc5): number {
  let h = seed >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/**
 * Deduplicates repeated strings (Kabupaten, Kecamatan, Poktan, Kios, Desa, Penyuluh, Bulan, Status, Tanggal)
 * into compact integer indices (0, 1, 2...) for 85%-90% payload reduction in both Firestore & LocalStorage.
 */
export class StringDictBuilder {
  public dict: string[] = [];
  private map = new Map<string, number>();

  public add(val?: string): number {
    const s = (val || '')
      .replace(/[\t\r\n]+/g, ' ')
      .trim();
    const existing = this.map.get(s);
    if (existing !== undefined) return existing;
    const idx = this.dict.length;
    this.dict.push(s);
    this.map.set(s, idx);
    return idx;
  }
}

function cleanTabStr(val?: string): string {
  if (!val) return '';
  return String(val)
    .replace(/[\t\r\n]+/g, ' ')
    .trim();
}

function getDictByIdxStr(dict: string[], rawIdx: string | undefined, fallback = ''): string {
  if (rawIdx === undefined || rawIdx === '') return fallback;
  const idx = Number(rawIdx);
  if (!Number.isNaN(idx) && idx >= 0 && idx < dict.length) {
    return dict[idx] || fallback;
  }
  return rawIdx || fallback;
}

function getDictFromAny(dict: string[], val: any, fallback = ''): string {
  if (typeof val === 'number' && val >= 0 && val < dict.length) {
    return dict[val] ?? fallback;
  }
  if (typeof val === 'string') return val;
  return fallback;
}

function fmtNum(val?: number): string {
  if (!val || Number.isNaN(val)) return '';
  return String(val);
}

function trimTrailingTabs(row: string): string {
  return row.replace(/\t+$/, '');
}

export interface CompactTablePayload {
  v: 3;
  dict: string[];
  rows: string[];
}

// ============================================================================
// 1. TRANSAKSI KARTU TANI COMPACT CODEC (v3 Tabular Tuple, 5,000 rows/doc)
// ============================================================================

export function packKartuTaniCompact(items: TransaksiKartuTani[]): CompactTablePayload {
  const sb = new StringDictBuilder();
  const rows: string[] = new Array(items.length);

  for (let i = 0; i < items.length; i++) {
    const r = items[i];
    const tuple = [
      cleanTabStr(r.id) || `tkt-${i}`,
      sb.add(r.kabupaten),
      sb.add(r.kecamatan),
      sb.add(r.kodeKios),
      sb.add(r.namaKios),
      sb.add(r.poktan),
      cleanTabStr(r.nik),
      cleanTabStr(r.namaPetani),
      sb.add(r.bulan),
      sb.add(r.tglTebus),
      sb.add(r.tglInput),
      sb.add(r.status),
      fmtNum(r.urea),
      fmtNum(r.npk),
      fmtNum(r.sp36),
      fmtNum(r.za),
      fmtNum(r.npkFormula),
      fmtNum(r.organik),
      fmtNum(r.organikCair),
    ].join('\t');
    rows[i] = trimTrailingTabs(tuple);
  }

  return { v: 3, dict: sb.dict, rows };
}

export function unpackKartuTaniCompact(data: Record<string, any> | null | undefined): TransaksiKartuTani[] {
  if (!data) return [];

  // v3: Tabular Tuple Schema (dict + rows: string[])
  if (data.v === 3 && Array.isArray(data.dict) && Array.isArray(data.rows)) {
    const dict: string[] = data.dict;
    const rows: string[] = data.rows;
    const out: TransaksiKartuTani[] = new Array(rows.length);

    for (let i = 0; i < rows.length; i++) {
      const c = String(rows[i] || '').split('\t');
      out[i] = {
        id: c[0] || `tkt-${i}`,
        kabupaten: getDictByIdxStr(dict, c[1], 'Kabupaten Karawang'),
        kecamatan: getDictByIdxStr(dict, c[2], 'Rawamerta'),
        kodeKios: getDictByIdxStr(dict, c[3], ''),
        namaKios: getDictByIdxStr(dict, c[4], ''),
        poktan: getDictByIdxStr(dict, c[5], '-'),
        nik: c[6] || '',
        namaPetani: c[7] || '',
        bulan: getDictByIdxStr(dict, c[8], 'Maret'),
        tglTebus: getDictByIdxStr(dict, c[9], ''),
        tglInput: getDictByIdxStr(dict, c[10], ''),
        status: getDictByIdxStr(dict, c[11], 'Berhasil'),
        urea: Number(c[12]) || 0,
        npk: Number(c[13]) || 0,
        sp36: Number(c[14]) || 0,
        za: Number(c[15]) || 0,
        npkFormula: Number(c[16]) || 0,
        organik: Number(c[17]) || 0,
        organikCair: Number(c[18]) || 0,
      };
    }
    return out;
  }

  // v2: 1-char Map Schema (dict + items: Record[])
  const rawItems = Array.isArray(data.items) ? data.items : [];
  if (data.v === 2 && Array.isArray(data.dict)) {
    const dict: string[] = data.dict;
    const out: TransaksiKartuTani[] = new Array(rawItems.length);
    for (let idx = 0; idx < rawItems.length; idx++) {
      const p = rawItems[idx];
      out[idx] = {
        id: String(p.i || `tkt-${idx}`),
        kabupaten: getDictFromAny(dict, p.k, 'Kabupaten Karawang'),
        kecamatan: getDictFromAny(dict, p.c, 'Rawamerta'),
        kodeKios: getDictFromAny(dict, p.o, ''),
        namaKios: getDictFromAny(dict, p.m, ''),
        poktan: getDictFromAny(dict, p.p, '-'),
        nik: String(p.n || ''),
        namaPetani: String(p.a || ''),
        bulan: getDictFromAny(dict, p.b, 'Maret'),
        urea: Number(p.u) || 0,
        npk: Number(p.v) || 0,
        sp36: Number(p.w) || 0,
        za: Number(p.z) || 0,
        npkFormula: Number(p.f) || 0,
        organik: Number(p.r) || 0,
        organikCair: Number(p.l) || 0,
        tglTebus: getDictFromAny(dict, p.e, ''),
        tglInput: getDictFromAny(dict, p.g, ''),
        status: getDictFromAny(dict, p.s, 'Berhasil'),
      };
    }
    return out;
  }

  // v1: Legacy raw items array
  return rawItems as TransaksiKartuTani[];
}

// ============================================================================
// 2. TRANSAKSI I-PUBERS COMPACT CODEC (v3 Tabular Tuple, 5,000 rows/doc)
// ============================================================================

export function packIpubersCompact(items: TransaksiIpubers[]): CompactTablePayload {
  const sb = new StringDictBuilder();
  const rows: string[] = new Array(items.length);

  for (let i = 0; i < items.length; i++) {
    const r = items[i];
    const tuple = [
      cleanTabStr(r.id) || `tip-${i}`,
      sb.add(r.kabupaten),
      sb.add(r.kecamatan),
      cleanTabStr(r.noTransaksi),
      sb.add(r.kodeKios),
      sb.add(r.namaKios),
      sb.add(r.poktan),
      cleanTabStr(r.nik),
      cleanTabStr(r.namaPetani),
      sb.add(r.komoditas),
      sb.add(r.bulan),
      sb.add(r.tglTebus),
      sb.add(r.tglInput),
      sb.add(r.status),
      fmtNum(r.urea),
      fmtNum(r.npk),
      fmtNum(r.sp36),
      fmtNum(r.za),
      fmtNum(r.npkFormula),
      fmtNum(r.organik),
      fmtNum(r.organikCair),
    ].join('\t');
    rows[i] = trimTrailingTabs(tuple);
  }

  return { v: 3, dict: sb.dict, rows };
}

export function unpackIpubersCompact(data: Record<string, any> | null | undefined): TransaksiIpubers[] {
  if (!data) return [];

  // v3: Tabular Tuple Schema (dict + rows: string[])
  if (data.v === 3 && Array.isArray(data.dict) && Array.isArray(data.rows)) {
    const dict: string[] = data.dict;
    const rows: string[] = data.rows;
    const out: TransaksiIpubers[] = new Array(rows.length);

    for (let i = 0; i < rows.length; i++) {
      const c = String(rows[i] || '').split('\t');
      out[i] = {
        id: c[0] || `tip-${i}`,
        kabupaten: getDictByIdxStr(dict, c[1], 'Kabupaten Karawang'),
        kecamatan: getDictByIdxStr(dict, c[2], 'Rawamerta'),
        noTransaksi: c[3] || '',
        kodeKios: getDictByIdxStr(dict, c[4], ''),
        namaKios: getDictByIdxStr(dict, c[5], ''),
        poktan: getDictByIdxStr(dict, c[6], '-'),
        nik: c[7] || '',
        namaPetani: c[8] || '',
        komoditas: getDictByIdxStr(dict, c[9], 'Padi'),
        bulan: getDictByIdxStr(dict, c[10], 'Maret'),
        tglTebus: getDictByIdxStr(dict, c[11], ''),
        tglInput: getDictByIdxStr(dict, c[12], ''),
        status: getDictByIdxStr(dict, c[13], 'Tersalurkan'),
        urea: Number(c[14]) || 0,
        npk: Number(c[15]) || 0,
        sp36: Number(c[16]) || 0,
        za: Number(c[17]) || 0,
        npkFormula: Number(c[18]) || 0,
        organik: Number(c[19]) || 0,
        organikCair: Number(c[20]) || 0,
      };
    }
    return out;
  }

  // v2: 1-char Map Schema
  const rawItems = Array.isArray(data.items) ? data.items : [];
  if (data.v === 2 && Array.isArray(data.dict)) {
    const dict: string[] = data.dict;
    const out: TransaksiIpubers[] = new Array(rawItems.length);
    for (let idx = 0; idx < rawItems.length; idx++) {
      const p = rawItems[idx];
      out[idx] = {
        id: String(p.i || `tip-${idx}`),
        kabupaten: getDictFromAny(dict, p.k, 'Kabupaten Karawang'),
        kecamatan: getDictFromAny(dict, p.c, 'Rawamerta'),
        noTransaksi: String(p.t || ''),
        kodeKios: getDictFromAny(dict, p.o, ''),
        namaKios: getDictFromAny(dict, p.m, ''),
        poktan: getDictFromAny(dict, p.p, '-'),
        nik: String(p.n || ''),
        namaPetani: String(p.a || ''),
        komoditas: getDictFromAny(dict, p.d, 'Padi'),
        bulan: getDictFromAny(dict, p.b, 'Maret'),
        urea: Number(p.u) || 0,
        npk: Number(p.v) || 0,
        sp36: Number(p.w) || 0,
        za: Number(p.z) || 0,
        npkFormula: Number(p.f) || 0,
        organik: Number(p.r) || 0,
        organikCair: Number(p.l) || 0,
        tglTebus: getDictFromAny(dict, p.e, ''),
        tglInput: getDictFromAny(dict, p.g, ''),
        status: getDictFromAny(dict, p.s, 'Tersalurkan'),
      };
    }
    return out;
  }

  return rawItems as TransaksiIpubers[];
}

// ============================================================================
// 3. MASTER PETANI e-RDKK COMPACT CODEC (v3 Tabular Tuple, 3,500 rows/doc)
// ============================================================================

export function packPetaniCompact(items: PetaniRecord[]): CompactTablePayload {
  const sb = new StringDictBuilder();
  const rows: string[] = new Array(items.length);

  for (let i = 0; i < items.length; i++) {
    const r = items[i];
    const tuple = [
      cleanTabStr(r.id) || `p-${i}`,
      sb.add(r.kabupaten),
      sb.add(r.kecamatan),
      sb.add(r.namaPenyuluh),
      sb.add(r.kodeDesa),
      sb.add(r.kodeKios),
      sb.add(r.namaKios),
      sb.add(r.gapoktan),
      sb.add(r.namaPoktan),
      cleanTabStr(r.namaPetani),
      cleanTabStr(r.ktp),
      r.tempatLahir ? sb.add(r.tempatLahir) : '',
      cleanTabStr(r.tanggalLahir),
      cleanTabStr(r.namaIbuKandung),
      cleanTabStr(r.alamat),
      sb.add(r.subsektor),
      sb.add(r.komoditasMT1),
      fmtNum(r.luasLahanMT1),
      fmtNum(r.pupukUreaMT1),
      fmtNum(r.pupukNpkMT1),
      fmtNum(r.pupukNpkFormulaMT1),
      fmtNum(r.pupukOrganikMT1),
      fmtNum(r.pupukZaMT1),
      sb.add(r.komoditasMT2),
      fmtNum(r.luasLahanMT2),
      fmtNum(r.pupukUreaMT2),
      fmtNum(r.pupukNpkMT2),
      fmtNum(r.pupukNpkFormulaMT2),
      fmtNum(r.pupukOrganikMT2),
      fmtNum(r.pupukZaMT2),
      r.komoditasMT3 ? sb.add(r.komoditasMT3) : '',
      fmtNum(r.luasLahanMT3),
      fmtNum(r.pupukUreaMT3),
      fmtNum(r.pupukNpkMT3),
      fmtNum(r.pupukNpkFormulaMT3),
      fmtNum(r.pupukOrganikMT3),
      fmtNum(r.pupukZaMT3),
      r.statusVerifikasi && r.statusVerifikasi !== 'valid' ? sb.add(r.statusVerifikasi) : '',
    ].join('\t');
    rows[i] = trimTrailingTabs(tuple);
  }

  return { v: 3, dict: sb.dict, rows };
}

export function unpackPetaniCompact(data: Record<string, any> | null | undefined): PetaniRecord[] {
  if (!data) return [];

  // v3: Tabular Tuple Schema (dict + rows: string[])
  if (data.v === 3 && Array.isArray(data.dict) && Array.isArray(data.rows)) {
    const dict: string[] = data.dict;
    const rows: string[] = data.rows;
    const out: PetaniRecord[] = new Array(rows.length);

    for (let i = 0; i < rows.length; i++) {
      const c = String(rows[i] || '').split('\t');
      out[i] = {
        id: c[0] || `p-${i}`,
        kabupaten: getDictByIdxStr(dict, c[1], ''),
        kecamatan: getDictByIdxStr(dict, c[2], ''),
        namaPenyuluh: getDictByIdxStr(dict, c[3], 'Penyuluh Wilayah'),
        kodeDesa: getDictByIdxStr(dict, c[4], ''),
        kodeKios: getDictByIdxStr(dict, c[5], ''),
        namaKios: getDictByIdxStr(dict, c[6], ''),
        gapoktan: getDictByIdxStr(dict, c[7], ''),
        namaPoktan: getDictByIdxStr(dict, c[8], 'Poktan Umum'),
        namaPetani: c[9] || '',
        ktp: c[10] || '',
        tempatLahir: c[11] !== undefined && c[11] !== '' ? getDictByIdxStr(dict, c[11], '') : '',
        tanggalLahir: c[12] || '',
        namaIbuKandung: c[13] || '',
        alamat: c[14] || '',
        subsektor: getDictByIdxStr(dict, c[15], 'Tanaman Pangan'),

        komoditasMT1: getDictByIdxStr(dict, c[16], 'Padi'),
        luasLahanMT1: Number(c[17]) || 0,
        pupukUreaMT1: Number(c[18]) || 0,
        pupukNpkMT1: Number(c[19]) || 0,
        pupukNpkFormulaMT1: Number(c[20]) || 0,
        pupukOrganikMT1: Number(c[21]) || 0,
        pupukZaMT1: Number(c[22]) || 0,

        komoditasMT2: getDictByIdxStr(dict, c[23], 'Padi'),
        luasLahanMT2: Number(c[24]) || 0,
        pupukUreaMT2: Number(c[25]) || 0,
        pupukNpkMT2: Number(c[26]) || 0,
        pupukNpkFormulaMT2: Number(c[27]) || 0,
        pupukOrganikMT2: Number(c[28]) || 0,
        pupukZaMT2: Number(c[29]) || 0,

        komoditasMT3: c[30] !== undefined && c[30] !== '' ? getDictByIdxStr(dict, c[30], '') : '',
        luasLahanMT3: Number(c[31]) || 0,
        pupukUreaMT3: Number(c[32]) || 0,
        pupukNpkMT3: Number(c[33]) || 0,
        pupukNpkFormulaMT3: Number(c[34]) || 0,
        pupukOrganikMT3: Number(c[35]) || 0,
        pupukZaMT3: Number(c[36]) || 0,

        statusVerifikasi: (c[37] !== undefined && c[37] !== ''
          ? getDictByIdxStr(dict, c[37], 'valid')
          : 'valid') as 'valid' | 'perlu_tinjauan' | 'ditolak',
      };
    }
    return out;
  }

  // v2: 1-char Map Schema
  const rawItems = Array.isArray(data.items) ? data.items : [];
  if (data.v === 2 && Array.isArray(data.dict)) {
    const dict: string[] = data.dict;
    const out: PetaniRecord[] = new Array(rawItems.length);
    for (let idx = 0; idx < rawItems.length; idx++) {
      const p = rawItems[idx];
      out[idx] = {
        id: String(p.i || `p-${idx}`),
        kabupaten: getDictFromAny(dict, p.k, ''),
        kecamatan: getDictFromAny(dict, p.c, ''),
        namaPenyuluh: getDictFromAny(dict, p.y, 'Penyuluh Wilayah'),
        kodeDesa: getDictFromAny(dict, p.d, ''),
        kodeKios: getDictFromAny(dict, p.o, ''),
        namaKios: getDictFromAny(dict, p.m, ''),
        gapoktan: getDictFromAny(dict, p.g, ''),
        namaPoktan: getDictFromAny(dict, p.p, 'Poktan Umum'),
        namaPetani: String(p.a || ''),
        ktp: String(p.n || ''),
        tempatLahir: p.tl !== undefined ? getDictFromAny(dict, p.tl, '') : '',
        tanggalLahir: String(p.tg || ''),
        namaIbuKandung: String(p.ib || ''),
        alamat: String(p.al || ''),
        subsektor: getDictFromAny(dict, p.s, 'Tanaman Pangan'),

        komoditasMT1: getDictFromAny(dict, p.k1, 'Padi'),
        luasLahanMT1: Number(p.l1) || 0,
        pupukUreaMT1: Number(p.u1) || 0,
        pupukNpkMT1: Number(p.n1) || 0,
        pupukNpkFormulaMT1: Number(p.f1) || 0,
        pupukOrganikMT1: Number(p.r1) || 0,
        pupukZaMT1: Number(p.z1) || 0,

        komoditasMT2: getDictFromAny(dict, p.k2, 'Padi'),
        luasLahanMT2: Number(p.l2) || 0,
        pupukUreaMT2: Number(p.u2) || 0,
        pupukNpkMT2: Number(p.n2) || 0,
        pupukNpkFormulaMT2: Number(p.f2) || 0,
        pupukOrganikMT2: Number(p.r2) || 0,
        pupukZaMT2: Number(p.z2) || 0,

        komoditasMT3: getDictFromAny(dict, p.k3, ''),
        luasLahanMT3: Number(p.l3) || 0,
        pupukUreaMT3: Number(p.u3) || 0,
        pupukNpkMT3: Number(p.n3) || 0,
        pupukNpkFormulaMT3: Number(p.f3) || 0,
        pupukOrganikMT3: Number(p.r3) || 0,
        pupukZaMT3: Number(p.z3) || 0,

        statusVerifikasi: (p.sv !== undefined ? getDictFromAny(dict, p.sv, 'valid') : 'valid') as
          | 'valid'
          | 'perlu_tinjauan'
          | 'ditolak',
      };
    }
    return out;
  }

  return rawItems as PetaniRecord[];
}

// ============================================================================
// 4. MASTER DESA COMPACT CODEC (v3 Tabular Tuple, 5,000 rows/doc)
// ============================================================================

export function packDesaCompact(items: RegisteredDesa[]): CompactTablePayload {
  const sb = new StringDictBuilder();
  const rows: string[] = new Array(items.length);

  for (let i = 0; i < items.length; i++) {
    const d = items[i];
    const tuple = [
      cleanTabStr(d.id) || `desa_${i}`,
      sb.add(d.namaKabupaten),
      sb.add(d.namaKecamatan),
      cleanTabStr(d.kodeDesa),
      cleanTabStr(d.namaDesa),
    ].join('\t');
    rows[i] = trimTrailingTabs(tuple);
  }

  return { v: 3, dict: sb.dict, rows };
}

export function unpackDesaCompact(data: Record<string, any> | null | undefined): RegisteredDesa[] {
  if (!data) return [];

  if (data.v === 3 && Array.isArray(data.dict) && Array.isArray(data.rows)) {
    const dict: string[] = data.dict;
    const rows: string[] = data.rows;
    const out: RegisteredDesa[] = new Array(rows.length);
    for (let i = 0; i < rows.length; i++) {
      const c = String(rows[i] || '').split('\t');
      out[i] = {
        id: c[0] || `desa_${i}`,
        namaKabupaten: getDictByIdxStr(dict, c[1], ''),
        namaKecamatan: getDictByIdxStr(dict, c[2], ''),
        kodeDesa: c[3] || '',
        namaDesa: c[4] || '',
      };
    }
    return out;
  }

  const rawItems = Array.isArray(data.items) ? data.items : [];
  if (data.v === 2 && Array.isArray(data.dict)) {
    const dict: string[] = data.dict;
    return rawItems.map((p: any, idx: number) => ({
      id: String(p.i || `desa_${idx}`),
      namaKabupaten: getDictFromAny(dict, p.k, ''),
      namaKecamatan: getDictFromAny(dict, p.c, ''),
      kodeDesa: String(p.o || ''),
      namaDesa: String(p.n || ''),
    }));
  }

  return rawItems as RegisteredDesa[];
}
