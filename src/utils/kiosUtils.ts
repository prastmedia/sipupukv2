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
  const raw = (kodeKios || '').trim();
  if (!raw || PLACEHOLDER_CODES.has(raw.toLowerCase())) return '';
  return raw.toUpperCase();
}

const kiosNameKeyCache = new Map<string, string>();

/**
 * Normalizes a Kios / Pengecer / PPTS name for reliable cross-dataset comparison
 * (strips entity prefixes like UD, CV, Kios, PPTS, Pengecer, Pupuk, Resmi, etc.).
 */
export function cleanKiosNameKey(namaKios?: string): string {
  if (!namaKios) return '';
  const cached = kiosNameKeyCache.get(namaKios);
  if (cached !== undefined) return cached;

  const cleaned = namaKios
    .toLowerCase()
    .replace(/\b(ud|cv|pt|tb|koperasi|kop|kios|pupuk|pengecer|resmi|ppts|toko)\b/gi, ' ')
    .replace(/[^a-z0-9]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const result = cleaned || namaKios.toLowerCase().replace(/[^a-z0-9]/g, '').trim();
  if (kiosNameKeyCache.size > 20000) kiosNameKeyCache.clear();
  kiosNameKeyCache.set(namaKios, result);
  return result;
}

/**
 * Resolves the full descriptive Nama Kios Pengecer Resmi (PPTS)
 * given a kode and/or existing nama.
 * Prevents displaying only a raw code (e.g., 'KS-001') when a user expects the Kios name.
 */
export function resolveKiosName(kodeKios?: string, namaKios?: string): string {
  const cleanKode = cleanKiosCode(kodeKios);
  const cleanNama = (namaKios || '').trim();

  // If nama is provided, is not just the exact same code, and has meaningful length
  if (
    cleanNama &&
    cleanNama.toUpperCase() !== cleanKode &&
    cleanNama.length > 2 &&
    !cleanNama.toUpperCase().startsWith('KS-')
  ) {
    return cleanNama;
  }

  // Lookup in known directory
  if (cleanKode) {
    if (DEFAULT_KIOS_DIRECTORY[cleanKode]) {
      return DEFAULT_KIOS_DIRECTORY[cleanKode];
    }
    if (cleanNama && cleanNama.length > 2) {
      return cleanNama;
    }
    return `Kios ${cleanKode}`;
  }

  if (cleanNama) {
    return cleanNama;
  }

  return 'Kios Pengecer Resmi (PPTS)';
}

/**
 * Generates a canonical identity key for a Kios Pengecer / PPTS.
 * Prioritizes normalized descriptive Kios name so two different Kios with missing/placeholder codes
 * are never merged into one.
 */
export function getKiosIdentityKey(kodeKios?: string, namaKios?: string): string {
  const resolvedName = resolveKiosName(kodeKios, namaKios);
  const nameKey = cleanKiosNameKey(resolvedName);
  const codeKey = cleanKiosCode(kodeKios);

  if (nameKey && nameKey !== 'kios pengecer resmi ppts') {
    return `NAME:${nameKey}`;
  }
  if (codeKey) {
    return `CODE:${codeKey}`;
  }
  return 'DEFAULT_KIOS';
}

/**
 * Checks whether two Kios references (from e-RDKK vs Kartu Tani / i-Pubers)
 * refer to the same Kios Pengecer / PPTS.
 */
export function isSameKios(
  kodeA?: string,
  namaA?: string,
  kodeB?: string,
  namaB?: string
): boolean {
  const resolvedA = resolveKiosName(kodeA, namaA);
  const resolvedB = resolveKiosName(kodeB, namaB);
  const nameKeyA = cleanKiosNameKey(resolvedA);
  const nameKeyB = cleanKiosNameKey(resolvedB);

  const hasValidNameA = Boolean(nameKeyA && nameKeyA !== 'kios pengecer resmi ppts' && !nameKeyA.startsWith('ks '));
  const hasValidNameB = Boolean(nameKeyB && nameKeyB !== 'kios pengecer resmi ppts' && !nameKeyB.startsWith('ks '));

  if (hasValidNameA && hasValidNameB) {
    if (nameKeyA === nameKeyB) return true;
    if (nameKeyA.length >= 5 && nameKeyB.length >= 5) {
      if (nameKeyA.includes(nameKeyB) || nameKeyB.includes(nameKeyA)) return true;
    }
    return false;
  }

  const codeA = cleanKiosCode(kodeA);
  const codeB = cleanKiosCode(kodeB);
  if (codeA && codeB && codeA === codeB) {
    return true;
  }

  return getKiosIdentityKey(kodeA, namaA) === getKiosIdentityKey(kodeB, namaB);
}

