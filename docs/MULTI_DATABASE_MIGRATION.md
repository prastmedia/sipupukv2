# SIPUPUK Multi-Database — Fresh Database Implementation Plan

## Confirmed implementation decision

The application will start with **new, empty databases**. Existing operational records do not need to be migrated. The application creates its tables at startup, but the MariaDB databases themselves must exist before startup.

The existing production database `sipupukv2` is retained untouched as a fallback/reference until the new architecture is accepted. This project must not drop, truncate, rename, or overwrite it.

## Database layout

### Central identity database

Database: `sipupuk_identity`

Owns:
- `sipupuk_users`: one globally unique username per account.
- `sipupuk_sessions`: authenticated session, selected Kabupaten, selected year, and expiry.

Accounts are shared across years. A user's Kabupaten scope is stored centrally and cannot be expanded by browser input.

### Operational tenant databases

Each configured Kabupaten/year pair gets a separate empty database. Initial configured tenants:

- `sipupuk_klaten_2026`
- `sipupuk_klaten_2027`

Additional Kabupaten/year databases can be created by the central Super Admin from the Database Management screen. The persistent registry is stored in `sipupuk_identity`; database names are derived server-side and the browser never supplies a database name.

Each tenant database initializes the existing operational schema through the existing schema initializer:
- `sipupuk_app_state`
- `sipupuk_petani_records`
- `sipupuk_desa_records`
- `sipupuk_kartu_tani_records`
- `sipupuk_ipubers_records`
- `sipupuk_wilayah_records`
- `sipupuk_kios_coverage_state`
- `sipupuk_sk_dinas_state`
- `sipupuk_push_sessions`
- `sipupuk_push_chunks`

All tenant databases start empty. Users enter/import the correct operational data after deployment.

## Login and authorization

1. Login screen asks for year (2026/2027) and Kabupaten before username/password.
2. Central Super Admin can choose any configured Kabupaten/year.
3. Kabupaten Super Admin and other local users can choose only their assigned Kabupaten, but may choose an enabled year.
4. The server validates the selected Kabupaten and year against the user's account and the configured tenant allowlist.
5. The validated tenant selection is bound to the server-side session.
6. Every operational API request resolves its database from the authenticated session, never from a client-supplied database name.
7. Central Super Admin can manage all accounts. Kabupaten Super Admin can manage only accounts assigned to the same Kabupaten and cannot create or promote a central administrator.
8. Username uniqueness is enforced by a unique index in the identity database.

## Non-negotiable business logic invariants

This work is limited to database routing, account/session storage, tenant authorization, and the login selection UI. It must preserve the existing application behavior and must not alter:
- e-RDKK import, parsing, calculation, aggregation, allocation, or recap formulas;
- farmer identity, NIK validation, farmer grouping, and duplicate/anomaly rules;
- Kartu Tani and i-Pubers transaction logic, validations, totals, or statuses;
- kios coverage, SK Dinas, and regional data business rules;
- existing operational table headers, record JSON fields, and data formats;
- manual Push/Pull workflow and Super Admin-only authorization.

Do not refactor calculation modules as part of tenant routing. Keep the current formula/analytics modules byte-for-byte unchanged unless a proven integration issue requires a narrowly scoped fix and separate regression evidence.

## Safe implementation sequence

1. Add request-scoped tenant database routing and a separate identity pool. Do not use a mutable process-global "current tenant" pool.
2. Add explicit tenant configuration/allowlist and verify database names are derived server-side.
3. Initialize central identity schema and empty tenant schemas; tenant creation accepts only a validated Kabupaten label and year, derives a restricted database identifier server-side, and never accepts raw SQL/database names from the browser.
4. Persist every tenant in `sipupuk_tenant_registry`; load the registry at startup so newly created tenants remain available after restarts.
5. Provisioning is available only through an authenticated central Super Admin endpoint. It creates the database, initializes the existing schema, and marks the tenant ready only after a successful ping.
4. Move authentication/session reads and writes to the identity database.
5. Add year selection to login and bind the selected year/Kabupaten to the server-side session.
6. Route snapshot, metadata, Push/Pull, and operational APIs through the authenticated tenant context.
7. Scope account administration by central/local Super Admin permissions.
8. Add tests for tenant isolation, cross-year account reuse, global username uniqueness, session binding, Push/Pull permissions, and empty-database initialization.
9. Run existing tests, TypeScript checks, production build, and regression tests for e-RDKK and transaction behavior.
10. Only after all checks pass on the exact release commit, prepare deployment instructions.

## Central Super Admin database provisioning

The Database Management screen includes a **Manajemen Database Kabupaten & Tahun** panel for central Super Admin only. It accepts a Kabupaten name and year, derives names such as `sipupuk_boyolali_2027`, rejects duplicate combinations, creates the empty database, initializes all existing SIPUPUK tables, and adds the tenant to the persistent identity registry. It does not delete, overwrite, or modify other tenant databases. A failed provisioning attempt remains marked failed and can be retried safely.

The provisioning MariaDB account needs only `CREATE ON *.*` and is used solely to create the database. Prefer a dedicated `DB_PROVISION_USER`/`DB_PROVISION_PASSWORD`. The normal `DB_USER` must have `SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, REFERENCES` on all `sipupuk_` tenant databases so it can initialize and use newly created schemas. For MariaDB accounts whose host is `%`, the database-level wildcard grant can be configured by the DBA with `GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, REFERENCES ON \`sipupuk\\_%\`.* TO 'sipupuk_app'@'%';` (replace the username/host with the actual account). If no dedicated provisioning credentials are supplied, the server falls back to `DB_USER`/`DB_PASSWORD`, which then also needs the global `CREATE` privilege. Never expose either credential to the browser. Do not grant `DROP`.

## Deployment prerequisites

Create the empty databases once in MariaDB (phpMyAdmin, Adminer, or MariaDB console):

```sql
CREATE DATABASE IF NOT EXISTS sipupuk_identity CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE DATABASE IF NOT EXISTS sipupuk_klaten_2026 CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE DATABASE IF NOT EXISTS sipupuk_klaten_2027 CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

- Provision `sipupuk_identity`, `sipupuk_klaten_2026`, and `sipupuk_klaten_2027` as empty MariaDB databases.
- Grant the application DB user access to the identity database and explicitly configured tenant databases.
- Configure `IDENTITY_DB_NAME=sipupuk_identity` and `SIPUPUK_TENANTS=Klaten:2026,Klaten:2027` in the stack environment (already provided as defaults in `docker-compose.yml`).
- Grant the application MariaDB user `SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, REFERENCES` privileges on these three databases. Do not grant privileges on unrelated databases.
- Configure a strong bootstrap central-admin username/password.
- Do not remove the old `sipupukv2` database or its volume.

## Current status

Implementation is in progress on the feature branch. No database has been created, cleared, copied, or modified. Startup now expects the configured empty databases to exist and initializes the tenant tables; account/session tables initialize in the identity database. Do not Pull & Redeploy until implementation and regression verification are complete on the exact release commit.
