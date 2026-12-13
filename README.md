<div align="center">

# Saefr Photos

**Self-hosted, privacy-first photo management — on your own hardware.**

[Website](https://saefr.app) · [Live Demo](https://demo.saefr.app) · [Documentation](https://docs.saefr.app) · [Roadmap](https://docs.saefr.app/06-roadmap-and-faq/roadmap/)

[![Latest release](https://img.shields.io/github/v/release/saefr-app/saefr-photos?include_prereleases&sort=semver)](https://github.com/saefr-app/saefr-photos/releases/tag/v0.1.0-alpha)
[![Server CI](https://img.shields.io/github/actions/workflow/status/saefr-app/saefr-photos/ci-server.yml?branch=main)](https://github.com/saefr-app/saefr-photos/actions/workflows/ci-server.yml)
[![GHCR](https://img.shields.io/badge/GHCR-saefr--photos--server-2496ED)](https://github.com/saefr-app/saefr-photos/pkgs/container/saefr-photos-server)
[![License](https://img.shields.io/github/license/saefr-app/saefr-photos)](LICENSE)

</div>

> **Status: `v0.1.0-alpha`** — current release, not stable. No production
> deployment, upgrade, or backup/restore certification yet. Don't point it at
> irreplaceable photos. See the [Roadmap & Post-Alpha Backlog](https://docs.saefr.app/06-roadmap-and-faq/roadmap/).

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://saefr.app/landing/hero-laptop-dark.webp">
    <source media="(prefers-color-scheme: light)" srcset="https://saefr.app/landing/hero-laptop-light.webp">
    <img alt="Saefr Photos web interface" src="https://saefr.app/landing/hero-laptop-light.webp" width="100%">
  </picture>
</p>

## What's shipped in `v0.1.0-alpha`

- **Owner-scoped assets** — gallery, upload, Trash, and deletion are isolated per account in SQL; administrators get no media bypass, and legacy ownerless records stay quarantined.
- **Session & CSRF protection** — HttpOnly session cookies (only SHA-256 hashes stored), exact `APP_ORIGIN` + per-session CSRF token required on unsafe requests.
- **Strong ETag concurrency** — lifecycle mutations require strong `If-Match` preconditions with deletion receipts and explicit retry.
- **Background metadata & thumbnails** — synchronous Sharp 300 px JPEG thumbnails (JPEG/PNG/WebP, ≤20 MiB) plus a BullMQ worker for async EXIF extraction (`SAEFR_METADATA_ENABLED=true`).
- **Trash & recovery lifecycle** — single-item Trash, Undo/Restore, and journal-gated Permanent Delete verified against the storage binding before files are removed.
- **Single-host Docker Compose** — GHCR images for API, worker, and web; only Caddy publishes ports, PostgreSQL/Redis/API stay internal. Storage fails closed unless the root is a verified `linux-ext4-v1` filesystem.

Alpha limitations: Linux ext4 only (`linux/amd64`, kernel 6.9+), images only — no video, HEIC/HEIF, or RAW; no albums, search, deduplication, face recognition, ML, or mobile app yet. Full list in the [architecture docs](https://docs.saefr.app/05-architecture-and-contributions/architecture/).

## Quick Start (Docker Compose)

Requirements: `linux/amd64` host, Linux kernel 6.9+, local ext4 storage directory, Docker Compose v2.20+. Full guide: [Docker Compose Install](https://docs.saefr.app/02-install/docker-compose/).

**1. Download the release files and configure `.env`**

```sh
mkdir saefr-photos && cd saefr-photos
wget -O docker-compose.yml https://github.com/saefr-app/saefr-photos/releases/download/v0.1.0-alpha/docker-compose.yml
wget -O example.env https://github.com/saefr-app/saefr-photos/releases/download/v0.1.0-alpha/example.env
cp example.env .env   # set SAEFR_STORAGE_ROOT (empty ext4 dir), SAEFR_UID/SAEFR_GID,
                      # APP_ORIGIN, POSTGRES_PASSWORD, SAEFR_REDIS_PASSWORD
```

For the default local HTTPS setup, `APP_ORIGIN=https://localhost:8443` must match the published HTTPS port exactly.

**2. First-time setup** (migrations, ext4 storage provisioning, first administrator — interactive, run from a real terminal)

```sh
docker compose run --rm setup
```

**3. Start and sign in**

```sh
docker compose up -d
```

Open `https://localhost:8443` (accept the expected self-signed certificate warning, or use your exact `APP_ORIGIN`) and sign in with the administrator created in step 2.

## Architecture & Tech Stack

| Layer | Implementation |
| --- | --- |
| Frontend | SvelteKit (static adapter) + Svelte 5, Tailwind CSS, shadcn-svelte (`web/`) |
| Backend | NestJS 12 on Fastify, Node.js 24, TypeScript ESM/NodeNext (`server/`) |
| Database | PostgreSQL 18 via Kysely + `pg` |
| Queue / Worker | Redis 7.4 + BullMQ metadata worker (separate process) |
| Images | Sharp/libvips — validation and 300 px JPEG thumbnails |
| Deployment | Docker Compose — Caddy edge proxy, API, worker, PostgreSQL, Redis (GHCR images) |

Browser → Caddy → NestJS API (`/api/v1`) → PostgreSQL + bound ext4 storage; the BullMQ worker shares the database and storage via Redis. Details: [Architecture](https://docs.saefr.app/05-architecture-and-contributions/architecture/) · [Local Setup](https://docs.saefr.app/05-architecture-and-contributions/local-setup/).

## Documentation

| Topic | Link |
| --- | --- |
| Docker Compose Install | https://docs.saefr.app/02-install/docker-compose/ |
| Environment & Storage | https://docs.saefr.app/02-install/environment-and-storage/ |
| Storage Operations | https://docs.saefr.app/04-administration/storage-operations/ |
| Database Migrations | https://docs.saefr.app/04-administration/database-migrations/ |
| Architecture | https://docs.saefr.app/05-architecture-and-contributions/architecture/ |
| Local Setup | https://docs.saefr.app/05-architecture-and-contributions/local-setup/ |
| Roadmap | https://docs.saefr.app/06-roadmap-and-faq/roadmap/ |
| Contributing | https://docs.saefr.app/05-architecture-and-contributions/contributing/ |

## Contributing & License

Contributions welcome — start with the [Contributing guide](https://docs.saefr.app/05-architecture-and-contributions/contributing/). Report security problems privately per [`SECURITY.md`](SECURITY.md); don't expose media routes publicly without a separate review.

Licensed under the **GNU Affero General Public License v3.0** (AGPL-3.0-only) — see [`LICENSE`](LICENSE).
