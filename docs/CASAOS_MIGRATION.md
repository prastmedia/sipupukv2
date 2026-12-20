# SIPUPUK CasaOS + MariaDB

## Scope and safety boundary

This branch is isolated as `migration/casaos-mariadb`. It targets only `prastmedia/sipupukv2`.

- The application is configured to use the existing MariaDB database `sipupukv2`.
- The backend rejects any `DB_NAME` other than `sipupukv2`; SQL table names are application-prefixed.
- No MariaDB service is created, restarted, or reconfigured by this stack. It joins the existing Docker network `prastmedia_db_network` and connects to host `mariadb:3306`.
- The `hrd` and `simpro` databases are out of scope and must not be accessed.
- MongoDB Atlas, Vercel, and Cloudflare are not changed by this branch.
- Existing application data is not imported. The MariaDB snapshot starts empty.
- The repository's `.data` directory and legacy bundled database snapshots (`public/database.json` and `src/data/compiledDatabase.json`) are excluded from the Docker build context; they are not imported into MariaDB.

## Current implementation in this branch

- Express production server now connects to MariaDB through `mysql2/promise`; it no longer imports the MongoDB server backend.
- Startup fails if the MariaDB configuration is missing, the database name is not exactly `sipupukv2`, or the database cannot be reached.
- On first startup, the server creates three application-specific tables inside `sipupukv2`: `sipupuk_app_state`, `sipupuk_push_sessions`, and `sipupuk_push_chunks`.
- The existing compact v4 snapshot format is retained for compatibility with the current frontend: petani, desa, Kartu Tani, i-Pubers, wilayah, users, and deleted usernames are stored as one compressed snapshot. This is a compatibility stage, not a normalized relational redesign.
- Existing single-db endpoints are routed to MariaDB for read, chunk upload, finalize, and commit.
- Dockerfile, Compose stack, and GitHub Actions build workflow are included.

## Important: not production-ready yet

The current frontend still has browser-side authentication and known default account/password definitions in its source. The compatibility API currently accepts the role value sent by the browser; that is not secure server-side authorization. Read endpoints also need authenticated sessions before they can safely expose farmer and transaction data.

**Do not expose this container to the public internet or use it with real personal data until the next security stage is complete.** The next required work is to move login, password hashing, session cookies, and role/permission checks to the Express server, then remove client-trusted role checks and old MongoDB wording/sync controls from the UI. This branch is being prepared in stages; a successful container build alone will not mean the application is safe to publish.

## Deployment files

- `Dockerfile`: multi-stage Node 22 image.
- `docker-compose.yml`: one application container only; it does not define or modify MariaDB.
- `.env.example`: placeholder environment variables. Copy to `.env` on the host and set the actual password there; never commit the real file.
- `.dockerignore`: excludes local secrets, build output, and `.data`.

The Compose file expects the existing Docker network to be named `prastmedia_db_network`, with the MariaDB container resolvable as `mariadb`. If the actual network name differs, adjust only the Compose external network name after checking Portainer/CasaOS.

## Host environment

Required `.env` values:

- `DB_HOST=mariadb`
- `DB_PORT=3306`
- `DB_NAME=sipupukv2`
- `DB_USER=sipupuk_app`
- `DB_PASSWORD`: the password already assigned to the SIPUPUK-scoped MariaDB user
- `DB_CONNECTION_LIMIT=10`

The app listens on container port `3000`, mapped to host port `3000`. Cloudflare and public DNS are intentionally not configured here.

## Validation plan before deployment

1. Confirm the external Docker network name and MariaDB service DNS name in Portainer.
2. Complete server-side authentication and authorization.
3. Run GitHub Actions and fix any build/container errors.
4. Test against the empty `sipupukv2` database only.
5. Verify login, permissions, all modules, imports/exports, transaction workflows, concurrent updates, and restart persistence.
6. Have the owner review the branch before any merge or deployment.

No commands in this document should be run against `hrd` or `simpro`.
