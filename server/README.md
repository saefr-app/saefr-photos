# Saefr Photos backend

NestJS 12 on Fastify, Kysely, PostgreSQL 18, Redis 7.4 (BullMQ) and Sharp.
Node.js 24. This is the API and metadata worker for `v0.1.0-alpha`.

The API is intended to bind to localhost until deployment controls are
reviewed. Legacy NULL-owned assets remain inaccessible. No real-data upgrade or
production deployment has occurred. Run npm commands from `server/`.

## Setup and runtime configuration

```bash
npm ci
npm run start:dev        # API
npm run start:worker     # metadata + optional Trash expiry worker (see below)
```

Nest loads the root `.env` first, then `server/.env`; the root file wins if both
set a key. Process environment variables take precedence over either. Set
`POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` and an exact `APP_ORIGIN`.
Production requires an HTTPS origin; development/test HTTP origins must be
loopback. Optional settings and defaults:

| Setting         | Default                                               |
| --------------- | ----------------------------------------------------- |
| `POSTGRES_HOST` | `127.0.0.1`                                           |
| `POSTGRES_PORT` | `5432`                                                |
| `HOST`          | `127.0.0.1`                                           |
| `PORT`          | `3000`                                                |
| `NODE_ENV`      | `development` (`test` and `production` also accepted) |
| `STORAGE_ROOT`  | `../storage` relative to `server/`                    |
| `SAEFR_METADATA_ENABLED` | `false`                                      |
| `SAEFR_TRASH_EXPIRY_ENABLED` | `false` (worker opt-in)                      |
| `SAEFR_TRASH_RETENTION_DAYS` | `30` (`0` disables; `0`..`3650`)             |

`SAEFR_REDIS_*` settings configure the queue. Invalid settings stop startup with
a setting-specific error that does not print configured values.

## Routes

Auth endpoints are under `/api/v1/auth` (`login`, `password`, `logout`,
`logout-all`, `sessions`, `me`; `PATCH /me` updates the account's Trash
retention override). Administrator-only `/api/v1/users` routes
create, list and disable accounts. `/api/v1/assets` provides paginated gallery,
Trash and deletion listings, upload, Trash/Restore, journal-gated permanent
deletion with receipt status/retry, and original/thumbnail streaming for active
and Trash assets. `GET /health` and `GET /health/ready` are unversioned.

Swagger is disabled by default in the production composition. `/health/ready`
checks PostgreSQL connectivity only.

## Storage

Storage uses a Linux/ext4 binding profile with separate originals and
thumbnails role markers. `npm run build:native` compiles the storage observer
(requires `cc` and Linux UAPI headers) and is part of `npm run build` on Linux.
Media operations require verified role identities; a marker alone never
activates media. See [storage operations](../docs/storage-operations.md).

## Verification

```bash
npm run build
npm run typecheck
npm run lint
npm run test
npm run test:e2e
npm run test:integration   # disposable PostgreSQL
npm run test:migrations    # disposable PostgreSQL
npm run test:redis         # Redis-backed worker tests
npm run test:runtime-smoke
npm run test:native
```

Unit and HTTP E2E tests do not use the real PostgreSQL database. The integration
runner creates a uniquely named `postgres:18` container with in-memory storage
and a random localhost port, verifies isolation and removes the container
afterwards. It does not use the root Compose project, `.env`, the development
database volume, or files under `storage/`.

## Database migrations

`npm run db:status` inspects migration state. `npm run db:migrate` requires
explicit `MIGRATION_POSTGRES_*` settings and a matching `--confirm-database`
argument. API startup never runs migrations. See
[the migration guide](../docs/database-migrations.md). Do not run these commands
against the existing development database without separate approval.

## Docker

The self-host stack lives in [`../docker/`](../docker/README.md). The root
`compose.yml` starts only local development PostgreSQL and Redis.
