/**
 * Locate the human-readable e-RDKK Nama Poktan column.
 * Explicit name headers always take precedence over generic "Poktan" columns,
 * which are often numeric identifiers in regional exports.
 */
export function findNamaPoktanColumnIndex(headers: string[]): number {
  const normalized = headers.map((header) =>
    String(header ?? '')
      .toLocaleLowerCase('id-ID')
      .replace(/[()[\].:_-]/g, ' ')
      .replace(/\\s+/g, ' ')
      .trim()
  );

  const isIdentifier = (header: string) =>
    /\\b(kode|id|nomor|no)\\b/.test(header);

  const explicitNames = new Set([
    'nama poktan',
    'nama kelompok tani',
    'nama poktan atau kelompok tani',
    'nama kelompok tani poktan',
    'nama poktan kelompok tani',
  ]);

  const explicitIndex = normalized.findIndex(
    (header) => explicitNames.has(header) && !header.includes('gapoktan')
  );
  if (explicitIndex !== -1) return explicitIndex;

  // Human-readable variants such as "Nama Kelompok Tani (Penerima)".
  const descriptiveIndex = normalized.findIndex((header) =>
    !header.includes('gapoktan') &&
    !isIdentifier(header) &&
    ((header.includes('nama') && header.includes('poktan')) ||
      (header.includes('nama') && header.includes('kelompok tani')))
  );
  if (descriptiveIndex !== -1) return descriptiveIndex;

  // Generic labels are only a fallback after all explicit name headers.
  return normalized.findIndex((header) =>
    !header.includes('gapoktan') &&
    !isIdentifier(header) &&
    (header === 'poktan' || header === 'kelompok tani')
  );
}
