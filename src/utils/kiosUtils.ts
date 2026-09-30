// src/utils/kiosUtils.ts

/**
 * Standard known Kios Pengecer directory (Kode -> Nama Resmi)
 */
export const DEFAULT_KIOS_DIRECTORY: Record<string, string> = {
  'KS-001': 'UD Tani Sejahtera Mandiri',
  'KS-002': 'Kios Pupuk Sumber Tani',
  'KS-003': 'Kios Subur Makmur',
  'KS-004': 'UD Barokah Tani',
  'KS-RWM-01': 'UD Tani Sejahtera Rawamerta',
  'KS-RWM-02': 'Kios Berkah Tani Sukamaju',
  'KS-TLG-01': 'Kios Tani Subur Telagasari',
  'KS-PGD-01': 'UD Sumber Rezeki Pasirjengkol',
  'KS-PBR-01': 'Kios Pupuk Mandiri Pabuaran',
  'KS-01': 'UD Tani Sejahtera Rawamerta',
  'KS-02': 'Kios Berkah Tani Sukamaju',
};

const PLACEHOLDER_CODES = new Set(['', '-', '--', '0', 'null', 'undefined', 'n/a', 'na']);

export function cleanKiosCode(kodeKios?: string): string {
  const raw = (kodeKios || '').replace(/^'+/, '').trim();
  if (!raw || PLACEHOLDER_CODES.has(raw.toLowerCase())) return '';
  return raw.toUpperCase();
}

const kiosNameKeyCache = new Map<string, string>();

/**
 * Normalizes a Nama Pengecer / Kios name (preserves all words in the name,
 * normalizing only case, punctuation, and whitespace so different Kios names are never merged).
 */
export function cleanKiosNameKey(namaKios?: string): string {
  if (!namaKios) return '';
  const cached = kiosNameKeyCache.get(namaKios);
  if (cached !== undefined) return cached;

  const cleaned = namaKios
    .toLowerCase()
    .replace(/[^a-z0-9]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const result =
    !cleaned ||
    cleaned === '-' ||
    cleaned === 'kios pengecer resmi ppts' ||
    cleaned === 'kios pengecer resmi'
      ? ''
      : cleaned;

  if (kiosNameKeyCache.size > 20000) kiosNameKeyCache.clear();
  kiosNameKeyCache.set(namaKios, result);
  return result;
}

/**
 * Resolves the descriptive Nama Kios Pengecer Resmi (PPTS)
 * given a kode and/or existing nama.
 */
export function resolveKiosName(kodeKios?: string, namaKios?: string): string {
  const cleanKode = cleanKiosCode(kodeKios);
  const cleanNama = (namaKios || '').trim();

  if (
    cleanNama &&
    cleanNama !== '-' &&
    cleanNama.toUpperCase() !== cleanKode &&
    !cleanNama.toUpperCase().startsWith('KS-')
  ) {
    return cleanNama;
  }

  if (cleanKode) {
    if (DEFAULT_KIOS_DIRECTORY[cleanKode]) {
      return DEFAULT_KIOS_DIRECTORY[cleanKode];
    }
    if (cleanNama && cleanNama !== '-') {
      return cleanNama;
    }
    return `Kios ${cleanKode}`;
  }

  if (cleanNama && cleanNama !== '-') {
    return cleanNama;
  }

  return 'Kios Pengecer Resmi (PPTS)';
}

/**
 * Generates a canonical composite identity key for a Kios Pengecer / PPTS
 * based primarily on Nama Pengecer / Kios:
 * `NAME:<normalized_nama_pengecer>`
 * (Kode kios di kartu tani diabaikan agar tidak memecah transaksi yang nama kiosnya sama).
 */
export function getKiosIdentityKey(kodeKios?: string, namaKios?: string): string {
  const rawNameKey = cleanKiosNameKey(namaKios);
  const codeKey = cleanKiosCode(kodeKios);
  const resolvedName = rawNameKey ? namaKios! : resolveKiosName(codeKey, namaKios);
  const nameKey = rawNameKey || cleanKiosNameKey(resolvedName);

  if (nameKey) {
    return `NAME:${nameKey}`;
  }
  if (codeKey) {
    return `CODE:${codeKey}`;
  }
  return 'DEFAULT_KIOS';
}

/**
 * Checks whether two Kios references (from e-RDKK vs Kartu Tani / i-Pubers)
 * refer to the same Kios Pengecer based on Nama Pengecer / Kios secara lengkap.
 * Kode kios di kartu tani diabaikan karena berbeda format/sistem dengan kode e-RDKK.
 */
export function isSameKios(
  kodeA?: string,
  namaA?: string,
  kodeB?: string,
  namaB?: string
): boolean {
  const nameKeyA = cleanKiosNameKey(namaA) || cleanKiosNameKey(resolveKiosName(cleanKiosCode(kodeA), namaA));
  const nameKeyB = cleanKiosNameKey(namaB) || cleanKiosNameKey(resolveKiosName(cleanKiosCode(kodeB), namaB));

  // Acuan utama: Nama Pengecer / Kios secara lengkap
  if (nameKeyA && nameKeyB) {
    return nameKeyA === nameKeyB;
  }

  // Fallback jika salah satu sisi tidak memiliki nama kios
  const codeA = cleanKiosCode(kodeA);
  const codeB = cleanKiosCode(kodeB);
  if (codeA && codeB) {
    return codeA === codeB;
  }

  return false;
}
