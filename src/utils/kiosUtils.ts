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

/**
 * Resolves the full descriptive Nama Kios Pengecer Resmi (PPTS)
 * given a kode and/or existing nama.
 * Prevents displaying only a raw code (e.g., 'KS-001') when a user expects the Kios name.
 */
export function resolveKiosName(kodeKios?: string, namaKios?: string): string {
  const cleanKode = (kodeKios || '').trim();
  const cleanNama = (namaKios || '').trim();

  // If nama is provided, is not just the exact same code, and has meaningful length
  if (
    cleanNama &&
    cleanNama.toUpperCase() !== cleanKode.toUpperCase() &&
    cleanNama.length > 2 &&
    !cleanNama.startsWith('KS-')
  ) {
    return cleanNama;
  }

  // Lookup in known directory
  if (cleanKode) {
    const upperKode = cleanKode.toUpperCase();
    if (DEFAULT_KIOS_DIRECTORY[upperKode]) {
      return DEFAULT_KIOS_DIRECTORY[upperKode];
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
