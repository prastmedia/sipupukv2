# SIPUPUK Multi-Database Migration Plan

## Confirmed tenant mapping

The existing production database `sipupukv2` contains operational data for **Kabupaten Klaten, year 2026**.

Target logical tenant:
- Kabupaten: Kabupaten Klaten
- Year: 2026
- Target database name: `sipupuk_klaten_2026`

The existing `sipupukv2` database is the migration source and MUST remain untouched until the new tenant has passed data-integrity checks and production acceptance.

## Required database layout

- Identity database: `sipupuk_identity`
  - `sipupuk_users`
  - `sipupuk_sessions`
  - Global username uniqueness is enforced here.
  - User identity and credentials are shared across years.
- Operational tenant databases:
  - `sipupuk_klaten_2026`
  - `sipupuk_klaten_2027`
  - Other Kabupaten/year databases are provisioned separately.
- The server derives the tenant database from the authenticated account's authorized Kabupaten and selected year. A browser-supplied database name is never trusted.

## Non-destructive migration rules

1. Take a consistent MariaDB backup of `sipupukv2` before migration.
2. Create the destination database; do not rename, drop, truncate, or overwrite the source.
3. Copy the complete operational schema and data to `sipupuk_klaten_2026`, including:
   - `sipupuk_app_state`
   - `sipupuk_petani_records`
   - `sipupuk_desa_records`
   - `sipupuk_kartu_tani_records`
   - `sipupuk_ipubers_records`
   - `sipupuk_wilayah_records`
   - `sipupuk_kios_coverage_state`
   - `sipupuk_sk_dinas_state`
   - `sipupuk_push_sessions` and `sipupuk_push_chunks` (only if present and required by the chosen cutover procedure)
4. Copy `sipupuk_users` and valid `sipupuk_sessions` to `sipupuk_identity` without changing password hashes. Keep source copies until acceptance is complete.
5. Verify source and destination row counts, checksums, snapshot checksum, and the presence of kiosk-coverage and SK Dinas state before enabling the new tenant.
6. Do not run the application against the destination until the migration verifier passes.
7. Keep the source database read-only or otherwise protected during cutover; retain the backup and source until an explicit rollback window has passed.

## Access-control rules

- Central Super Admin: may select any configured Kabupaten and year.
- Kabupaten Super Admin: may select 2026 or 2027 for its one assigned Kabupaten only.
- Other users: may select years only within their assigned Kabupaten.
- Account administration is scoped to the assigned Kabupaten for local Super Admins.
- Username is globally unique across all Kabupaten and years.
- The server must enforce role scope, tenant scope, and session binding on every API request.

## Business logic invariants

This work changes database routing and authorization only. It must not change:
- e-RDKK calculations or aggregation rules;
- transaction/card-tani business logic;
- existing formulas, totals, or validation rules;
- existing table column names or data formats.

## Cutover status

Planning only. No production database has been copied or modified by this document. Do not Pull & Redeploy until tenant routing, identity migration, automated tests, and data-integrity verification are complete on the exact release commit.
