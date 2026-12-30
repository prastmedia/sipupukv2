/**
 * Shared report metadata for Excel and PDF exports.
 * Kept independent from workbook/parser modules so importing transaction storage
 * does not pull the full Excel export/import bundle into the initial application chunk.
 */
export const BRAND_FOOTER_ROW = [
  'https://sipupuk.prastmediapro.my.id @prast_AR',
];

export function buildReportTitleHeader(title: string, filterInfo?: string): string[][] {
  const fText = filterInfo ? `JUDUL FILTER / WILAYAH: ${filterInfo}` : 'FILTER / WILAYAH: SEMUA DATA (GLOBAL)';
  return [
    [`SI-PUPUK - ${title.toUpperCase()}`],
    [fText],
    [`WAKTU CETAK: ${new Date().toLocaleDateString('id-ID')} ${new Date().toLocaleTimeString('id-ID')} WIB`],
    [''],
  ];
}
