/**
 * Locate the human-readable e-RDKK Nama Poktan column.
 * Explicit name headers take precedence over generic/code columns.
 */
export function findNamaPoktanColumnIndex(headers: string[]): number {
  const normalized = headers.map((header) =>
    String(header ?? '').toLocaleLowerCase('id-ID')
      .replace(/[()[\].:_-]/g, ' ').replace(/\s+/g, ' ').trim()
  );
  const isIdentifier = (header: string) => /\b(kode|id|nomor|no)\b/.test(header);
  const explicitNames = new Set([
    'nama poktan', 'nama kelompok tani', 'nama poktan atau kelompok tani',
    'nama kelompok tani poktan', 'nama poktan kelompok tani',
  ]);
  const explicitIndex = normalized.findIndex((header) =>
    explicitNames.has(header) && !header.includes('gapoktan')
  );
  if (explicitIndex !== -1) return explicitIndex;
  const descriptiveIndex = normalized.findIndex((header) =>
    !header.includes('gapoktan') && !isIdentifier(header) &&
    ((header.includes('nama') && header.includes('poktan')) ||
     (header.includes('nama') && header.includes('kelompok tani')))
  );
  if (descriptiveIndex !== -1) return descriptiveIndex;
  // Never use a generic "Poktan" column as the display name: in several
  // e-RDKK exports it contains the Poktan ID/code rather than its name.
  return -1;
}

/** Locate the e-RDKK Poktan identifier, never the human-readable name. */
export function findKodePoktanColumnIndex(headers: string[]): number {
  const normalized = headers.map((header) =>
    String(header ?? '').toLocaleLowerCase('id-ID')
      .replace(/[()[\].:_-]/g, ' ').replace(/\s+/g, ' ').trim()
  );
  const exact = normalized.findIndex((header) =>
    ['kode poktan', 'id poktan', 'kode kelompok tani', 'id kelompok tani', 'nomor poktan', 'no poktan'].includes(header)
  );
  if (exact !== -1) return exact;
  return normalized.findIndex((header) =>
    (header.includes('poktan') || header.includes('kelompok tani')) &&
    /\b(kode|id|nomor|no)\b/.test(header) && !header.includes('gapoktan')
  );
}


/** Reject IDs/codes accidentally stored in the human-readable Poktan field. */
export function isValidNamaPoktan(value?: string): boolean {
  const clean = String(value ?? '').trim();
  if (!clean || clean === '-' || /^\d+$/.test(clean)) return false;
  return true;
}
