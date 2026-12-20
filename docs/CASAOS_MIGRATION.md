# CasaOS + MariaDB migration

## Target
Run the existing React/Vite + Express application as one container on CasaOS. The application container will join the existing Docker network containing the MariaDB service and use the dedicated `sipupukv2` database. Do not modify the existing `hrd` or `simpro` databases.

Production remains on Vercel while this branch is developed and tested. MongoDB Atlas is not deleted or modified as part of this migration.

## Initial code audit

The application is not currently a conventional API-backed application. Important areas found:

- `src/App.tsx`: central state, module navigation, data hydration, and cloud synchronization.
- `src/types/fertilizer.ts`: farmer/master data model, user roles, and permissions.
- `src/types/transaksi.ts`: Kartu Tani and i-Pubers transaction models.
- `src/utils/dbStorage.ts`: unified compact database serialization and browser storage.
- `src/utils/transaksiStorage.ts`: transaction persistence and merge behavior.
- `src/utils/wilayahUtils.ts` and `src/utils/desaUtils.ts`: registered administrative areas and villages.
- `src/utils/skDinasStorage.ts`: SK Dinas allocations, currently browser-local.
- `src/utils/auth.ts`: browser-side accounts, role/permission defaults, and session handling.
- `src/utils/firebaseService.ts`, `src/utils/mongoService.ts`, `src/server/mongoBackend.ts`, and `api/single-db/*`: MongoDB snapshot synchronization and server endpoints.
- `src/components/*`: dashboard, audit, farmer master data, regional master data, imports, transaction monitoring, user administration, and database management screens.

This confirms that changing only the database connection string is insufficient. Browser persistence, synchronization, and authentication must be migrated to server-owned APIs.

## Deployment scaffolding added

- Docker image build for CasaOS.
- Docker ignore rules to keep local secrets and build artifacts out of the image.
- Environment variable template for MariaDB and session secrets.
- MariaDB Node driver dependency.
- Production TypeScript runner dependency.

## Required implementation before deployment

1. Implement a MariaDB connection pool using environment variables and fail-fast connection checks.
2. Design versioned SQL migrations after mapping all fields and access patterns used by every module.
3. Move authentication and authorization to the server. Store password hashes only; do not ship default credentials or user records in browser code.
4. Implement API services for farmer records, transactions, villages, regions, SK Dinas allocations, and user administration.
5. Refactor frontend persistence so MariaDB-backed APIs are authoritative. Browser storage may remain only as a non-sensitive cache.
6. Remove MongoDB synchronization and MongoDB credentials from the CasaOS deployment path. Keep the Atlas service and Vercel deployment untouched.
7. Add first-administrator bootstrap using a one-time secure setup mechanism; do not seed a known password.
8. Test build, database migrations, login, permissions, imports/exports, concurrent edits, and every module against an empty staging database.
9. Deploy a separate CasaOS test instance, validate it, and only then plan DNS/tunnel cutover.

## Security notes

The previous implementation contains browser-side authentication patterns and MongoDB connection configuration that must not be carried into the new deployment. Any previously exposed database credential should be rotated in its provider console. Real secrets belong only in CasaOS environment variables/secrets and must never be committed.
