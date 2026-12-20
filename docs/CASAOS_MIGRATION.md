# SIPUPUK CasaOS + MariaDB

## Scope and safety boundary

This branch is isolated as `migration/casaos-mariadb`. It targets only `prastmedia/sipupukv2`.

- The application is configured to use only the existing MariaDB database `sipupukv2`.
- The backend rejects any `DB_NAME` other than `sipupukv2`; SQL tables are application-prefixed.
- No MariaDB service is created, restarted, or reconfigured by this stack. The app joins the external Docker network `prastmedia_db_network` and connects to host `mariadb:3306`.
- The `hrd` and `simpro` databases are out of scope and must not be accessed.
- MongoDB Atlas, Vercel, and Cloudflare are not changed by this branch. Legacy MongoDB connection strings have been removed from the active source files in this branch, but Git history may still retain old values; rotate the old Atlas database credential manually in Atlas when convenient. This branch does not access or change Atlas.
- Existing application data is not imported. The SIPUPUK snapshot starts empty.
- The repository's `.data` directory and legacy bundled database snapshots (`public/database.json` and `src/data/compiledDatabase.json`) are excluded from the Docker build context.

## Current implementation

- Express connects to MariaDB using `mysql2/promise`; the production server no longer imports the MongoDB backend.
- Startup fails if the DB configuration is missing, the database name is not exactly `sipupukv2`, or MariaDB cannot be reached.
- The server creates only SIPUPUK-prefixed tables in `sipupukv2`: `sipupuk_app_state`, `sipupuk_petani_records`, `sipupuk_desa_records`, `sipupuk_kartu_tani_records`, `sipupuk_ipubers_records`, `sipupuk_wilayah_records`, `sipupuk_push_sessions`, `sipupuk_push_chunks`, `sipupuk_users`, and `sipupuk_sessions`.
- Database schema v5 stores petani, desa, Kartu Tani, i-Pubers, and wilayah as separate InnoDB tables with row ordering, preserved JSON fields, and indexes for region, record ID, and display name. The API still assembles the existing compact v4-compatible payload so the frontend can continue using its current data contract. A compressed snapshot mirror is retained temporarily for backward compatibility and recovery.
- User accounts are stored separately in `sipupuk_users`; password hashes are generated server-side with scrypt. User profile APIs never return password hashes. New non-Super Admin accounts default to `Klt1234`; passwords require at least 6 characters with uppercase, lowercase, and numeric characters. Change the shared default after first login.
- Login uses a random HttpOnly session cookie. Sessions expire after eight hours and are stored as token hashes in MariaDB.
- The first Super Admin is created only when `sipupuk_users` is empty and valid bootstrap environment variables are supplied. Its username and password are set privately by the owner; Super Admin accounts cannot be created from the regular user-management form.
- Snapshot read APIs require login. Super Admin can read all regions; other accounts receive only their assigned Kabupaten and Kecamatan. NIK fields are removed from the response when the account lacks `canViewByNameNik`.
- Snapshot write APIs and user-management APIs require a server-authenticated Super Admin session. The browser-supplied role is not used as the authorization decision.
- User management creates and updates accounts through the MariaDB API.
- User lists/passwords are not copied into the application snapshot.
- Dockerfile, Compose stack, and GitHub Actions build workflow are included.

## Remaining validation before production

**Do not expose this container publicly or use it with real personal data until the remaining target-environment and application tests below have passed.** GitHub Actions run #50643889696 passed on 20 December 2026 for commit `ad147b428a543e2325cc62523f3bb1ee9811f5f4`: production dependency audit, frontend build, server bundle validation, isolated MariaDB 11 startup, schema v5 relational-table assertions and indexes, bootstrap Super Admin login, session-cookie validation, Super Admin authorization, snapshot write/read, regional filtering, NIK masking, unauthorized API rejection, and Docker image build. This is CI validation against an isolated MariaDB service, not a test against the owner's actual CasaOS MariaDB container/network. The UI also retains some legacy local-cache and manual snapshot-push workflow: edits on a browser are staged locally until a Super Admin pushes the unified snapshot. This behavior must be tested across multiple accounts/devices, including regional filtering and permissions.

Required tests:
1. First-admin bootstrap and login; no default client passwords remain.
2. Session persistence after refresh, logout, expiry, and restart.
3. Create, edit, deactivate, and delete users; verify non-admin users cannot call user-management endpoints.
4. Confirm users only receive their assigned Kabupaten and NIK is withheld when permission is false.
5. Verify all modules, imports/exports, transaction workflows, concurrent snapshot pushes, and restart persistence.
6. Confirm no API path or SQL query touches `hrd` or `simpro`.
7. **Passed in CI:** `npm audit --omit=dev --audit-level=high` reports 0 production vulnerabilities.
8. **Passed in build/CI validation:** the security-maintained `@keep-lts/xlsx` package is installed and the app build succeeds. Confirm real `.xls` and `.xlsx` import/export behavior during CasaOS application testing.
9. Have the owner review the branch before any merge or deployment.

## Deployment files

- `Dockerfile`: multi-stage Node 22 image.
- `docker-compose.yml`: one application container only; it does not define or modify MariaDB. It is prepared for Portainer Stack environment variables, so no `.env` file needs to be committed to GitHub.
- `.env.example`: reference list of required and optional environment variables. Enter the real values privately in Portainer's Stack environment variables.
- `.dockerignore`: excludes local secrets, build output, local data, and bundled legacy database snapshots.

The Compose file expects the existing Docker network to be named `prastmedia_db_network`, with the MariaDB container resolvable as `mariadb`. If the actual network name differs, adjust only the Compose external network name after checking Portainer/CasaOS.

## Host environment

When creating the SIPUPUK Stack in Portainer, open the Environment variables section and enter these values privately (do not commit secrets to GitHub):

- `DB_HOST=mariadb`
- `DB_PORT=3306`
- `DB_NAME=sipupukv2` (must remain exactly this value)
- `DB_USER=sipupuk_app`
- `DB_PASSWORD`: the existing password for the SIPUPUK-scoped MariaDB user
- Ensure `sipupuk_app` has `CREATE`, `SELECT`, `INSERT`, `UPDATE`, `DELETE`, `INDEX`, and `REFERENCES` privileges on `sipupukv2` only. Do not grant global privileges or access to `hrd`/`simpro`.
- `DB_CONNECTION_LIMIT=10`
- `BOOTSTRAP_ADMIN_USERNAME`: choose the initial Super Admin username
- `BOOTSTRAP_ADMIN_PASSWORD`: choose your own private password of at least 6 characters containing uppercase, lowercase, and numeric characters
- `BOOTSTRAP_ADMIN_NAME`: display name for the initial administrator
- `COOKIE_SECURE=true` when accessed over HTTPS (including through Cloudflare Tunnel)

The bootstrap account is created once only when `sipupuk_users` is empty. Store the chosen credentials safely; they are not written into GitHub. Regular user accounts created by the Super Admin start with `Klt1234` unless a different compliant password is entered. If you temporarily test over plain HTTP on an isolated LAN, `COOKIE_SECURE=false` may be used only for that private test; restore `true` before any HTTPS/public deployment.

The app listens on container port `3000`, mapped to host port `3000`. Cloudflare and public DNS are intentionally not configured here.

## Validation plan before deployment

1. Confirm the external Docker network name and MariaDB service DNS name in Portainer.
2. **Passed:** CI build, production dependency audit, schema v5 relational-table integration tests, and Docker image build (run #50643889696). The actual CasaOS network/database and full application workflows still require owner-supervised staging tests.
3. Deploy only the SIPUPUK app container against the empty `sipupukv2` database.
4. Run the full authentication, authorization, module, multi-user, and persistence tests above.
5. Have the owner review this branch. The owner will perform any merge into `main` manually.

No commands in this document should be run against `hrd` or `simpro`.
