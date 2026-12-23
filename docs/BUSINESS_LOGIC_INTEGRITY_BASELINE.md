# SIPUPUK Business Logic Integrity Baseline

This baseline records Git blob IDs from branch `feat/multi-database-tenant-isolation` before tenant-routing code changes. These files contain or directly support e-RDKK calculations, import behavior, farmer aggregation, and transaction/kiosk rules.

The multi-database work must not modify these files as part of database routing. If a narrowly scoped integration change is ever unavoidable, it must be reviewed separately and supported by regression tests proving identical business results.

| File | Baseline Git blob SHA |
|---|---|
| `src/utils/analytics.ts` | `ff1246b72f8605460508143c5b17986233a01411` |
| `src/utils/excelHandler.ts` | `3fc48b1d9f2d1ac51e2dd1d2bb3bca7d39a679b9` |
| `src/utils/transaksiStorage.ts` | `385b25ebc3eb26884177a0d8886cc200e267804a` |
| `src/utils/kiosCoverage.ts` | `a2fb5818caed3dcc842ac89b10409823ad9499c9` |
| `src/types/transaksi.ts` | `d842cbbad7fda2176cda6391f99169e936285d18` |
| `src/types/fertilizer.ts` | `eb80a59d28b12166951012c0b4d3b23efc6a8d44` |
| `src/components/ModalImport.tsx` | `3a42d065cee7e3bc4c09cc01d1a7a36b2c9178d9` |
| `src/components/ModalImportTransaksi.tsx` | `8505ea6374d1db028fe8f0d134f0c63067e56282` |
| `src/components/ModalTransaksiKartuTani.tsx` | `d0a1e83c63f1bac2ecd29bc6e63728832933dbe1` |
| `src/components/ModalTransaksiIpubers.tsx` | `6004d6a692b7ee837fc53edae83abde7fe4780eb` |
| `src/components/RekapitulasiView.tsx` | `741df937e0dafaf0c7c63e8e9490a994cf4a5af7` |
| `src/components/TransaksiPetaniView.tsx` | `d8251c7b0d74a40e4467acd225fdffaf27f7d132` |
| `src/components/MonitoringTransaksiPetaniView.tsx` | `cf0407c9036cdd46b84a883168025405189663a4` |
| `src/components/KiosCoverageView.tsx` | `a272e4112a03870bb37207ae6d7586bf4051f2ed` |

## Verification rule

Before the multi-database branch is considered release-ready, compare these blob IDs against the final branch tree. They should remain identical unless an explicitly reviewed exception is documented. In addition, run the repository's existing test suite, TypeScript check, and production build, then run tenant-isolation and empty-database integration tests.
