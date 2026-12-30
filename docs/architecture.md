# Saefr Photos — Architecture (as implemented)

This document describes the implemented state of Saefr Photos for
`v0.1.0-alpha`. Implemented behavior is separated from planned work. Source code
and observed test results supersede this text when they disagree.

No production deployment, public exposure of media routes, or migration of the
existing development database has been approved.

## Overview

Saefr Photos is a self-hosted photo manager. A browser talks to a SvelteKit
static UI, which calls a NestJS API on Fastify under `/api/v1`. Media and
metadata live in PostgreSQL and on a local ext4 storage root. Redis backs a
BullMQ metadata worker.

```mermaid
flowchart TD
  Browser[SvelteKit static UI] --> Caddy[Caddy edge proxy / static files]
  Caddy --> API[NestJS on Fastify /api/v1]
  API --> DB[(PostgreSQL 18: assets, auth, storage binding)]
  API --> Storage[Bound image storage]
  Storage --> Originals[originals/]
  Storage --> Thumbs[thumbnails/]
  API --> Redis[(Redis 7.4)]
  Worker[BullMQ worker: metadata + Trash expiry] --> Redis
  Worker --> DB
  Worker --> Storage
```

## Stack

| Layer      | Implementation                                                                 |
| ---------- | ------------------------------------------------------------------------------ |
| Edge       | Caddy (HTTPS, static UI, reverse proxy) in the self-host stack.                  |
| API        | NestJS 12 on Fastify, Node.js 24, TypeScript ESM/NodeNext.                      |
| Database   | PostgreSQL 18 via Kysely and `pg`.                                              |
| Queue      | Redis 7.4 + BullMQ for metadata extraction and optional Trash expiry.            |
| Images     | Sharp/libvips: validation and synchronous 300 px bounding-box JPEG thumbnails.  |
| Frontend   | SvelteKit (static adapter) + shadcn-svelte components in `web/`.                 |
| Storage    | Linux ext4 storage root with originals and thumbnails role bindings.            |

## HTTP surface

All API routes are under `/api/v1` except health checks.

- Health: `GET /health`, `GET /health/ready`.
- Auth: `POST /auth/login`, `POST /auth/password`, `POST /auth/logout`,
  `POST /auth/logout-all`, `GET /auth/sessions`, `DELETE /auth/sessions/:id`,
  `GET /me`, `PATCH /me` (account Trash retention override).
- Users (administrator): `POST /users`, `GET /users`, `POST /users/:id/disable`.
- Assets: paginated `GET /assets`, `GET /assets/trash`,
  `GET /assets/deletions`, `POST /assets/upload`, Trash/Restore
  (`POST /assets/trash`, `/restore`, `/:assetId/trash`, `/:assetId/restore`),
  permanent delete (`POST /assets/delete`, `DELETE /assets/:assetId`),
  receipt status/retry (`GET /assets/deletions/:assetId`,
  `POST /assets/deletions/:assetId/retry`), and media reads for both active and
  Trash assets (`/:assetId/original`, `/:assetId/thumbnail`,
  `/trash/:assetId/original`, `/trash/:assetId/thumbnail`).

`/health/ready` checks PostgreSQL connectivity only; it does not prove storage is
media-ready. Swagger is disabled by default in the production composition.

## Authentication and authorization

- The API requires an exact `APP_ORIGIN`. Production requires HTTPS;
  development/test HTTP origins must be loopback.
- Login issues an opaque session credential in an `HttpOnly`, `SameSite=Lax`
  cookie (`__Host-saefr_session` with Secure/Path=/ in production). PostgreSQL
  stores only its SHA-256 hash.
- Session resolution rechecks account status and expiry on every protected
  request.
- Unsafe requests require an exact Origin and a per-session CSRF token.
- A Fastify `onRequest` gate plus a default-deny Nest guard protect the asset
  namespace before content parsing. Administrators get no media bypass.
- Asset reads, writes, Trash and deletion are owner-scoped in SQL. Legacy
  NULL-owned rows stay quarantined and invisible.

## Upload and media processing

1. The controller accepts one multipart `file` part and enforces size limits.
2. Sharp validates the real image format and dimensions, and generates a
   thumbnail synchronously.
3. Storage streams to private staging, then publishes to UUID-derived names
   without replacement, verifying role bindings.
4. The repository locks the actor's user and session rows, rechecks status and
   expires, and inserts metadata with the owner UUID.
5. Failures clean up temporary files where possible. Cross-filesystem/DB
   atomicity is **not guaranteed**; reconciliation remains planned.

Thumbnails are 300 px bounding-box JPEGs (quality 85). Uploads are limited to
20 MiB and 40 million pixels; JPEG, PNG and WebP are accepted.

## Background workers

The BullMQ worker runs as a separate process (`npm run start:worker`), shares
the database and storage bindings with the API, and does not serve HTTP.

- **Metadata extraction** is enabled only when `SAEFR_METADATA_ENABLED=true`.
  It extracts EXIF metadata and stored dimensions.
- **Automatic Trash expiry** is enabled only when
  `SAEFR_TRASH_EXPIRY_ENABLED=true`. It verifies storage bindings before
  querying candidates, then processes due Trash items oldest-first in a bounded
  batch. The deployment default is `SAEFR_TRASH_RETENTION_DAYS` (default `30`,
  range `0..3650`; `0` disables expiry). Each account may override the default
  in Account settings via `PATCH /me` with `{ "trashRetentionDays": number |
  null }` (`null` inherits, `0` disables; range `0..3650`).
- Expiry acceptance rechecks ownership, due-ness, retention and the verified
  storage anchor inside the journal transaction before using the existing M12
  permanent-deletion path. A failed storage verification fails closed with no
  deletions. Journal receipts that remain pending require explicit retry;
  there is no automatic retry scheduler.

## Storage and permanent deletion

- Storage uses a Linux/ext4 profile (`linux-ext4-v1`) with separate originals and
  thumbnails role bindings and marker files. Filesystem reads use `O_NOFOLLOW`.
- Permanent deletion is journal-gated: acceptance writes an immutable deletion
  receipt in a transaction, and the executor verifies the storage binding before
  removing exact UUID-named files. Partial or uncertain outcomes stay pending
  for explicit retry.
- Automatic Trash expiry uses the same journal acceptance and executor as manual
  permanent deletion. It is evaluated from `trashed_at` plus the account's
  effective retention, so restoring an item clears its expiry clock.

## Database and migrations

- Migrations are versioned Kysely migrations with a lock. API startup validates
  the exact applied history and never runs migrations.
- `npm run db:status` and `npm run db:migrate` use dedicated
  `MIGRATION_POSTGRES_*` settings and a matching `--confirm-database` argument.
- See [database-migrations.md](database-migrations.md) and
  [storage-operations.md](storage-operations.md).

## Repository layout

```text
server/    NestJS API, worker, migrations, storage and operator CLIs
web/       SvelteKit browser client
docker/    Self-host Compose stack (Caddy, API, worker, PostgreSQL, Redis)
docs/      Architecture, roadmap, decisions, deployment and operations notes
compose.yml  Local development PostgreSQL and Redis
storage/   Local media roots (not for real data during alpha)
```

## Known limitations

- Linux ext4 only; images only (no video, HEIC/HEIF or RAW).
- No albums, search, deduplication, face recognition or ML features yet.
- No mobile application.
- Automatic Trash expiry is opt-in (`SAEFR_TRASH_EXPIRY_ENABLED=true`, enabled
  in the self-host Compose stack); there is no automatic retry scheduler for
  pending deletion receipts or general orphan cleanup.
- Cross-system upload durability, startup recovery and backup/restore
  certification are not complete.
- The API can bind beyond localhost if `HOST` is set explicitly; TLS, proxy and
  deployment controls still require review before public exposure.
- Logs have no request correlation, durable collection or alerting yet.

## Documentation rule

Update this file when architecture changes, and mark new capabilities as
**planned** until implemented and verified.
