# Saefr Photos

Saefr Photos is a privacy-first, self-hosted photo vault for Linux. It runs on
your own machine or server, keeps original image bytes on your own
`ext4`-formatted storage, and does not upload media to a third party.

> **Alpha software — prototype/test data only.** This is `v0.1.0-alpha` preparation.
> There is no stable upgrade, backup/restore certification, or production
> deployment guarantee yet. Do not point it at irreplaceable photos, and do not
> run the alpha setup against an existing database or media directory.

## Why it exists

- **Self-hosted and private by default.** The API binds to `127.0.0.1` and the
  browser talks to it through the local Vite proxy.
- **Fail-closed storage safety.** Media routes require a verified binding to a
  supported `linux-ext4-v1` storage profile. If storage is unavailable,
  unmounted, or on another filesystem, uploads are rejected rather than written
  somewhere unsafe.
- **Cookie-based sessions with CSRF and Origin checks.** Unsafe requests require
  an exact configured `APP_ORIGIN` and a per-session CSRF token; browser
  credentials are HttpOnly cookies and only their hashes are stored.
- **Multi-user isolation.** Asset reads, writes, Trash and deletion are
  owner-scoped. Administrators do not get a media bypass, and legacy
  ownerless records stay quarantined.

## Current Hero Alpha capabilities

The Hero Alpha covers the W2–W6 walkthrough:

| Area | Implemented |
| --- | --- |
| **W2 — Auth and sessions** | Administrator login/logout, `/api/v1/me`, session resolution on every request, CSRF rejection for unsafe requests, password change and session revocation. |
| **W3 — Gallery and viewer** | Owner-only asset gallery, 300px bounding-box JPEG thumbnails, full-size viewer, original and thumbnail streaming. |
| **W4 — Upload** | Streamed multipart upload for JPEG, PNG and WebP up to 20 MiB, real image validation, and Sharp-generated thumbnails. |
| **W5 — Trash and deletion** | Reversible Trash, Restore, and Permanent Delete with strong `If-Match` preconditions and deletion receipts. |
| **W6 — Administration** | `/settings/users` administrator controls to create, list and disable ordinary user accounts, with disabled-login rejection. |

The frontend lives in `web/` (SvelteKit + Vite). The API lives in `server/`
(NestJS 12 on Fastify, Node.js 24, PostgreSQL 18).

## Alpha limitations

- **Linux `ext4` only.** The storage profile is `linux-ext4-v1`; btrfs, tmpfs,
  overlayfs and other filesystems are rejected for the storage root.
- **Images only.** No video, HEIC/HEIF or camera RAW support.
- **No media library intelligence yet.** No EXIF timeline, albums, search,
  deduplication, face recognition or ML features.
- **No mobile app.** The browser UI is the only client at this stage.
- **Prototype data warning.** The alpha setup creates database rows and storage
  markers. Use a fresh database and an empty storage root; never run it against
  existing photos or the development database.
- **Single-instance local runtime.** Background jobs, backup/recovery
  certification, deployment hardening and upgrade guarantees are future work.

## Quick start (Alpha-1)

The full runbook is [`docs/development/alpha-local-setup.md`](docs/development/alpha-local-setup.md).
It covers prerequisites, `.env`, an empty PostgreSQL database, fresh `ext4`
storage provisioning, the first administrator, and the API/web startup steps.

At a high level:

```bash
cp .env.example .env
chmod 600 .env
# Edit .env: database credentials, APP_ORIGIN, STORAGE_ROOT, Redis password.

docker compose up -d          # PostgreSQL and Redis
cd server
npm ci
npm run db:migrate -- --confirm-database=<fresh-db>
npm run storage:provision-fresh -- --confirm-database=<fresh-db> --confirm-root=<ext4-root>
npm run auth:bootstrap -- --confirm-database=<fresh-db> --username=admin
npm run start:dev             # API on http://127.0.0.1:3000
```

In a second terminal:

```bash
cd web
npm ci
npm run dev                   # browser UI on http://localhost:5173
```

`APP_ORIGIN` must exactly match the browser origin (default
`http://localhost:5173`). The dev server proxies `/api` to the local API.

### Verify the backend end to end

With the API running and a disposable alpha database, use the repeatable smoke
script:

```bash
cd server
export SAEFR_API_URL=http://127.0.0.1:3000
export SAEFR_ORIGIN=http://localhost:5173
export SAEFR_ADMIN_USERNAME=admin
read -rsp 'Administrator password: ' SAEFR_ADMIN_PASSWORD; echo
export SAEFR_ADMIN_PASSWORD

npm run smoke:alpha
# Omit the W6 administrator-user checks:
# npm run smoke:alpha -- --skip-w6
unset SAEFR_ADMIN_PASSWORD
```

The script checks readiness, login, CSRF rejection, upload, gallery listing,
thumbnail/original download, Trash/Restore/Permanent Delete with `If-Match`
receipts, administrator user create/disable, and logout. It prints no passwords,
cookies, CSRF tokens or storage binding identifiers. See the runbook for
`--skip-w6` and timeout details.

## Verification

```bash
# Backend, from server/
npm run build
npm test
npm run lint

# Frontend, from web/
npm run check
npm test
npm run build
```

GitHub Actions runs backend checks in `.github/workflows/m13a-worker-ci.yml` and
frontend checks in `.github/workflows/web-ci.yml`.

## Repository layout

```text
server/          NestJS/Fastify API, migrations, storage and operator CLIs
web/             SvelteKit browser client
docs/            Architecture, roadmap, decisions and milestone reports
compose.yml      Local PostgreSQL and Redis services
storage/         Local media roots (not for real data during alpha)
```

## Documentation

- [Architecture (implemented state)](docs/architecture.md)
- [Roadmap and milestone status](docs/roadmap.md)
- [Alpha local setup runbook](docs/development/alpha-local-setup.md)
- [Design decisions](docs/decisions/)

## License and status

This project is under active development and has not received a production
security certification or deployment approval. Report issues through the
repository's issue tracker. Do not deploy publicly or expose media routes
without a separate security and recovery review.
