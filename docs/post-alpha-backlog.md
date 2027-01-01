# Post-alpha backlog

Items intentionally scoped out of `v0.1.0-alpha` after QA sign-off. Each item is
tracked as a GitHub issue labelled `post-alpha` for `v0.1.1` or `v0.2.0-beta`.
This file is the permanent in-repo index; the linked issues hold the detail.

| Item | Area | Target Release | GitHub Issue | Alpha Workaround / Current Behaviour |
| --- | --- | --- | --- | --- |
| Harden timing-sensitive scheduler and shutdown assertions in `worker.redis-spec.ts` | Worker testing | `v0.1.1` | [#44](https://github.com/saefr-app/saefr-photos/issues/44) | Suite can flake under host load; isolated reruns pass. No alpha workaround needed beyond rerunning. |
| Cancel post-upload gallery refresh timers on route navigation | Web gallery | `v0.1.1` | [#45](https://github.com/saefr-app/saefr-photos/issues/45) | Bounded follow-up GETs (1.2 s / 3.5 s / 8 s) may still fire after leaving `/photos`. Harmless, but wasteful. |
| Re-introduce bulk selection, restore, and permanent delete UI | Web Trash/gallery | `v0.1.1` | [#46](https://github.com/saefr-app/saefr-photos/issues/46) | Single-item Trash, Undo, Restore, and Permanent Delete only. May move to `v0.2.0-beta` depending on scope. |
| Automate non-default `SAEFR_UID`/`SAEFR_GID` config volume ownership | Docker/self-host | `v0.1.1` | [#52](https://github.com/saefr-app/saefr-photos/issues/52) | Named `config` volume defaults to `1000:1000`; custom UID/GID requires manual volume pre-creation and `chown` before first setup. |
| Upgrade thumbnail pipeline to WebP thumbnails and display-size derivatives | Media/storage | `v0.2.0-beta` | [#47](https://github.com/saefr-app/saefr-photos/issues/47) | Synchronous Sharp 300 px JPEG thumbnail at upload; worker extracts EXIF/dimensions only. |
| Add Playwright browser E2E harness and cross-platform QA coverage | Testing | `v0.1.1` | [#49](https://github.com/saefr-app/saefr-photos/issues/49) | Partially implements #49 (Chromium core for 0.1.1) via `npm run test:e2e`; Firefox/WebKit and accessibility coverage remain open for beta. |
| Enable native ext4 HTTP storage integration fixture in automated runs | CI/testing | `v0.2.0-beta` | [#48](https://github.com/saefr-app/saefr-photos/issues/48) | `storage-native-http.integration-spec.ts` skips when `nativeFixture` is absent. |
| Add browser-based first-time onboarding wizard | Setup/web | `v0.2.0-beta` | [#50](https://github.com/saefr-app/saefr-photos/issues/50) | TTY-only `docker compose run --rm setup` CLI creates the first administrator. |
| Support opt-in trusted reverse-proxy and plain-HTTP LAN mode | Auth/deployment | `v0.2.0-beta` | [#51](https://github.com/saefr-app/saefr-photos/issues/51) | Production requires an `https://` `APP_ORIGIN` and `__Host-`/`Secure` cookies (Caddy `tls internal` locally); no supported proxy/LAN opt-in. |

## Target: `v0.1.1`

Bug fixes and test hardening deferred from alpha, plus the bulk-actions UI if
scope allows (otherwise it moves to `v0.2.0-beta`).

- **Worker test hardening** — replace timing-sensitive waits in
  `server/test/worker.redis-spec.ts` with bounded `waitFor` polling so CI and
  local runs are deterministic under load.
  [Issue #44](https://github.com/saefr-app/saefr-photos/issues/44)
- **Gallery refresh timer cancellation** — track and cancel the module-level
  post-upload refresh timers in `web/src/lib/gallery/gallery.svelte.ts` on
  route exit/unmount, with a unit test for cancellation.
  [Issue #45](https://github.com/saefr-app/saefr-photos/issues/45)
- **Bulk selection and actions UI** — re-introduce multi-select (Shift+Click
  ranges, select/clear), bulk Move to Trash + Undo, bulk Restore, and bulk
  Permanent Delete with confirmation guards and owner-scoped atomic batch
  checks. Affected paths include `web/src/lib/gallery/`,
  `web/src/lib/trash/`, the Photos/Trash routes, and `server/src/assets/`.
  [Issue #46](https://github.com/saefr-app/saefr-photos/issues/46)
- **Config volume ownership for custom UID/GID** — automate or simplify
  ownership handling so a non-default `SAEFR_UID`/`SAEFR_GID` works against
  a fresh `config` volume without manual pre-creation and `chown`, without
  weakening the non-root / `cap_drop: [ALL]` hardening.
  [Issue #52](https://github.com/saefr-app/saefr-photos/issues/52)
- **Chromium Playwright E2E harness** — partially implements
  [#49](https://github.com/saefr-app/saefr-photos/issues/49) (Chromium core for
  0.1.1): a cross-platform Chromium core-flow suite covering sign-in, upload,
  timeline/layout switching, viewer/EXIF details, Trash/Undo/Restore/permanent
  delete, owner isolation, and theme persistence against the real API with a
  disposable PostgreSQL container and temporary storage, with full teardown and
  CI execution. Cross-browser and accessibility coverage remains open for beta.

## Target: `v0.2.0-beta`

Larger media, testing, and CI investments planned for the beta milestone.

- **WebP thumbnails and display derivatives** — upgrade
  `server/src/storage/local-storage.service.ts` (currently a synchronous
  300 px JPEG at upload) and the worker pipeline in `server/src/metadata/*`
  to generate WebP thumbnails and medium/display-size derivatives, with a
  safe migration/backfill path for existing Alpha libraries.
  [Issue #47](https://github.com/saefr-app/saefr-photos/issues/47)
- **Cross-browser and accessibility E2E** — remaining scope of
  [#49](https://github.com/saefr-app/saefr-photos/issues/49) after the Chromium
  core harness in v0.1.1: extend Playwright coverage to Firefox and WebKit, and
  add automated accessibility scans with CI shards budgeted for them.
- **Native ext4 HTTP fixture in CI** — document and wire up fixture
  provisioning so `server/test/storage-native-http.integration-spec.ts`
  runs automatically instead of skipping via
  `describe.skipIf(!nativeFixture)`.
  [Issue #48](https://github.com/saefr-app/saefr-photos/issues/48)
- **Browser-based onboarding wizard** — allow first-time administrator
  creation and guided initial setup in the web UI as a friendly alternative
  to the TTY-only `docker compose run --rm setup` CLI, with strict one-time
  locking and CSRF/rate-limit hardening.
  [Issue #50](https://github.com/saefr-app/saefr-photos/issues/50)
- **Trusted reverse-proxy and plain-HTTP LAN mode** — design an audited,
  explicit opt-in for self-hosters behind Tailscale/WireGuard, external
  reverse proxies (Traefik, NPM, Cloudflare Tunnel), or plain-HTTP LAN IPs,
  without weakening the default HTTPS-first posture (`https://` `APP_ORIGIN`,
  `__Host-`/`Secure` cookies).
  [Issue #51](https://github.com/saefr-app/saefr-photos/issues/51)
