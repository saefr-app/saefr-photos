# Saefr Photos Roadmap

> Generated from `docs/roadmap.json`. Do not edit by hand — run `node docs/generate-roadmap.mjs`.

| Phase | Version | Target | Status |
| --- | --- | --- | --- |
| Saefr Photos Alpha | v0.1.0-alpha | Dec 2026 | Current Release |
| Saefr Photos 0.1.1 | v0.1.1 | Jan 2027 | In Progress |
| Saefr Photos Beta | v0.2.0-beta | Coming 2027 | Planned |
| Saefr Photos v1.0 | v1.0.0 | Coming 2027 | Planned |

## Saefr Photos Alpha

Status: Current Release · Target: Dec 2026 · Version: `v0.1.0-alpha`

The complete self-hosted foundation: reliable media ingestion, rich EXIF metadata, fast timeline layouts, single-item Trash recovery, and strict owner-scoped security.

- **Media ingestion & thumbnails:** Storage-first photo uploads with synchronous 300 px JPEG thumbnail generation and automatic orphan file cleanup.
- **EXIF & metadata extraction:** Background BullMQ worker parsing capture date, dimensions, file size, camera make/model, lens, focal length, aperture, shutter speed, and ISO.
- **Timeline, Mosaic & Grid layouts:** Chronological browsing with Justified Mosaic and uniform Grid views, adjustable photos-per-row density, Day/Week/Month/Year grouping, and a right-edge timeline scrubber.
- **Lightbox & metadata drawer:** Dark-locked full-screen photo viewer with keyboard shortcuts and a slide-over EXIF inspector.
- **Trash & recovery lifecycle:** Single-item Move to Trash, Undo, Restore, journal-gated Permanent Delete with storage reclamation, and configurable automatic Trash expiry through the background worker.
- **Security & account controls:** HTTPS-first session cookie auth, Origin/CSRF protection, strict owner-scoped asset isolation, and Account/Administration settings.
- **Themes & responsive UI:** Device-saved Auto, Light, and Dark modes inside a clean, mobile-friendly workspace shell.
- **Self-hosted stack & live demo:** Docker Compose stack powered by TypeScript, PostgreSQL 18, Redis, and BullMQ, with a live interactive preview available at demo.saefr.app.

## Saefr Photos 0.1.1

Status: In Progress · Target: Jan 2027 · Version: `v0.1.1`

Post-alpha fixes and test hardening, beginning with automated Chromium browser E2E coverage of the core photo workflows.

- **Chromium browser E2E harness:** Partially implements #49 (Chromium core for 0.1.1): Playwright Chromium core-flow suite (sign-in, upload, timeline/layout switching, viewer/EXIF details, Trash/Undo/Restore/permanent delete, owner isolation, theme persistence) against the real API with a disposable PostgreSQL 18 container and temporary storage, plus full teardown and CI execution.

## Saefr Photos Beta

Status: Planned · Target: Coming 2027 · Version: `v0.2.0-beta`

Bulk workflows, richer derivatives, video, and guided setup so a real household library can run entirely on its own hardware.

- **Multi-select & bulk Trash actions:** Multi-photo selection with Shift + Click ranges for bulk Move to Trash, Undo, Restore, and guarded Permanent Delete (#46).
- **WebP thumbnails & display derivatives:** Upgrade thumbnails to WebP plus medium/display-size derivatives with safe backfill for Alpha libraries (#47).
- **Video library:** Video uploads with generated thumbnails and in-browser playback.
- **Guided onboarding & flexible access:** Browser-based first-time onboarding wizard (#50), opt-in trusted reverse-proxy / plain-HTTP LAN mode (#51), and automated custom UID/GID config ownership (#52).
- **Organization & discovery:** Albums, favorites, and library search.
- **Storage flexibility:** Support for additional Linux filesystems and external library mounts.
- **Testing & CI hardening:** Remaining #49 Playwright coverage (Firefox/WebKit and accessibility) on top of the Chromium core harness, deterministic Redis worker tests (#44), upload refresh timer cleanup (#45), and automated native ext4 CI fixtures (#48).

## Saefr Photos v1.0

Status: Planned · Target: Coming 2027 · Version: `v1.0.0`

Native apps, pro formats, and sharing that make Saefr Photos a complete replacement for cloud photo services.

- **Native mobile apps:** iOS and Android apps with automatic camera-roll backup.
- **Professional formats:** HEIC, RAW, and Live Photos support.
- **Sharing:** Private shared albums and household sharing.
- **Local intelligence:** Opt-in local search and face grouping that never leaves your hardware.
- **Backup & migration:** Production backup, restore, and migration workflows.

For detailed issue tracking (`#44`–`#52`), see the [Post-Alpha Backlog](./post-alpha-backlog.md).
