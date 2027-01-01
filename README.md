# Saefr Photos

Saefr Photos is a privacy-first, self-hosted photo vault for Linux. It runs on
your own machine or server, keeps original image bytes on your own ext4 storage,
and does not upload media to a third party.

> **Alpha software.** This is `v0.1.0-alpha`. There is no stable upgrade,
> backup/restore certification, or production deployment guarantee yet. Do not
> point it at irreplaceable photos, and do not run the alpha setup against an
> existing database or media directory.

## Why it exists

- **Self-hosted and private by default.** The API binds to `127.0.0.1` and the
  browser talks to it through the local Vite proxy, or through Caddy in the
  self-host stack.
- **Fail-closed storage safety.** Media routes require a verified binding to a
  supported `linux-ext4-v1` storage profile. If storage is unavailable,
  unmounted, or on another filesystem, uploads are rejected rather than written
  somewhere unsafe.
- **Cookie-based sessions with CSRF and Origin checks.** Unsafe requests require
  an exact configured `APP_ORIGIN` and a per-session CSRF token; browser
  credentials are HttpOnly cookies and only their hashes are stored.
- **Multi-user isolation.** Asset reads, writes, Trash and deletion are
  owner-scoped. Administrators do not get a media bypass, and legacy ownerless
  records stay quarantined.

## Alpha capabilities

| Area | Implemented |
| --- | --- |
| **Auth and sessions** | Administrator login/logout, `/api/v1/me`, session resolution on every request, CSRF rejection for unsafe requests, password change and session revocation. |
| **Gallery and viewer** | Owner-only asset gallery with pagination, full-size viewer, original and thumbnail streaming. |
| **Upload** | Streamed multipart upload for JPEG, PNG and WebP up to 20 MiB, real image validation, and a synchronous Sharp 300 px bounding-box JPEG thumbnail. |
| **Metadata** | A BullMQ worker (enabled with `SAEFR_METADATA_ENABLED=true`) asynchronously extracts EXIF metadata and stored dimensions. |
| **Trash and deletion** | Single-item Trash, Undo/Restore, and journal-gated Permanent Delete with strong `If-Match` preconditions, deletion receipts and explicit retry. An opt-in worker (`SAEFR_TRASH_EXPIRY_ENABLED=true`) deletes due Trash items through the same journal-gated path using a configurable deployment default (30 days) and per-account retention override; `0` disables auto-expiry. |
| **Administration** | `/settings/users` administrator controls to create, list and disable ordinary user accounts, with disabled-login rejection. |

The frontend lives in `web/` (SvelteKit + Vite). The API and worker live in
`server/` (NestJS 12 on Fastify, Node.js 24, PostgreSQL 18, Redis 7.4).

## Alpha limitations

- **Linux ext4 only.** The storage profile is `linux-ext4-v1`; btrfs, tmpfs,
  overlayfs and other filesystems are rejected for the storage root.
- **Images only.** No video, HEIC/HEIF or camera RAW support.
- **Limited library intelligence.** No albums, search, deduplication, face
  recognition or ML features yet.
- **No mobile app.** The browser UI is the only client at this stage.
- **Prototype data warning.** The alpha setup creates database rows and storage
  markers. Use a fresh database and an empty storage root; never run it against
  existing photos or the development database.
- **Limited background maintenance.** Automatic Trash expiry is opt-in
  (`SAEFR_TRASH_EXPIRY_ENABLED=true`, enabled by default in the self-host
  Compose stack) with a 30-day default and per-account retention settings;
  automatic retry scheduling for pending deletion receipts, general orphan
  cleanup, backup/recovery certification and upgrade guarantees are future work.

## Quick start

The full runbook is [`docs/local-setup.md`](docs/local-setup.md). It covers
prerequisites, `.env`, an empty PostgreSQL database, fresh ext4 storage
provisioning, the first administrator, and API/web startup.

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

To run the metadata worker, set `SAEFR_METADATA_ENABLED=true` and start it from
`server/` with `npm run start:worker`. Automatic Trash expiry runs in the same
worker when `SAEFR_TRASH_EXPIRY_ENABLED=true`; optionally set the deployment
default with `SAEFR_TRASH_RETENTION_DAYS` (default `30`, `0` disables expiry).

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
npm run typecheck
npm test
npm run test:e2e
npm run lint

# Frontend, from web/
npm run check
npm test
npm run build

# Browser E2E, from web/ (requires Docker; disposable database and storage)
npm run test:e2e:setup
npm run test:e2e
```

The Chromium Playwright E2E suite exercises sign-in, upload, timeline/layout
switching, viewer/EXIF details, Trash/Undo/Restore/permanent delete, owner
isolation, and theme persistence against the real API with a disposable
PostgreSQL 18 container and temporary storage. It never touches the development
database or `storage/` directory. Partially implements
[#49](https://github.com/saefr-app/saefr-photos/issues/49) (Chromium core for
0.1.1); Firefox, WebKit, and accessibility checks remain open for beta. See
[`web/README.md`](web/README.md) for details.

GitHub Actions runs backend checks in `.github/workflows/ci-server.yml`,
frontend and browser E2E checks in `.github/workflows/ci-web.yml`, and
Docker/Compose verification in `.github/workflows/ci-docker.yml`.

## Repository layout

```text
server/          NestJS/Fastify API, worker, migrations, storage and operator CLIs
web/             SvelteKit browser client
docker/          Self-host Compose stack (Caddy, API, worker, PostgreSQL, Redis)
docs/            Architecture, roadmap, decisions, deployment and operations notes
compose.yml      Local PostgreSQL and Redis services
storage/         Local media roots (not for real data during alpha)
```

See [`docker/README.md`](docker/README.md) for the self-host stack files.

## Documentation

- [Architecture (implemented state)](docs/architecture.md)
- [Roadmap and milestone status](docs/roadmap.md)
- [Post-alpha backlog](docs/post-alpha-backlog.md)
- [Local setup runbook](docs/local-setup.md)
- [Database migrations](docs/database-migrations.md)
- [Storage operations](docs/storage-operations.md)
- [Self-host Docker Compose](docs/deployment/docker-compose.md)
- [Design decisions](docs/decisions/)
- [Contributing](CONTRIBUTING.md)
- [Security policy](SECURITY.md)

## License and status

This project is under active development and has not received a production
security certification or deployment approval. Report issues through the
repository's issue tracker, and report security problems privately as described
in [`SECURITY.md`](SECURITY.md). Do not deploy publicly or expose media routes
without a separate security and recovery review.

Licensed under the GNU Affero General Public License v3.0. See [`LICENSE`](LICENSE).
