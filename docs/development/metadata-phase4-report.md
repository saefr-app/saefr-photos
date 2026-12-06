# Metadata Extraction Phase 4 — Timeline Sorting, Display Dimensions & Detail Metadata API

- **Status:** Ready for review
- **Branch and base:** `feat/metadata-phase4-api` from `origin/integration` at `c79b736` (PRs #31–#34 merged)
- **Date:** 2026-12-06

## Goal and acceptance criteria

- [x] Sort `GET /api/v1/assets` by `COALESCE(taken_at, created_at) DESC, id DESC` with the existing deterministic keyset cursor.
- [x] Return `takenAt`, orientation-corrected `width`, and `height` on every active and Trash list item.
- [x] Return `takenAt`, `width`, `height`, `trashed_at`, and the sanitized `metadata` object on `GET /api/v1/assets/:assetId` for active and trashed assets owned by the caller.
- [x] Never expose `error_code`, EXIF storage dimensions, storage paths, or cross-user existence.
- [x] Keep pre-M14 (dormant) schemas and legacy repository test doubles working unchanged.
- [x] No migration, no `web/` or `docker/` changes, no merge, no tag.

## Changed files

| Path | Change |
| --- | --- |
| `server/src/assets/assets.repository.ts` | Timeline ordering/predicate and metadata join for M14 page queries; legacy pre-M14 queries preserved; new owner-scoped `findDetailById` (active + trashed, `error_code` never selected). |
| `server/src/assets/assets.service.ts` | Serializes `takenAt`/`width`/`height` via `resolveDisplayDimensions` once; detail serializer builds the sanitized camelCase `metadata` DTO; legacy `findById` doubles fall back safely. |
| `server/src/assets/dto/asset-response.dto.ts` | Adds nullable `takenAt`/`width`/`height` to `AssetResponseDto`; adds `AssetMetadataDto` and `AssetDetailDto` (extends base, adds `trashed_at` + `metadata`). |
| `server/src/assets/assets.controller.ts` | `GET /:assetId` now documents/returns `AssetDetailDto`; guard, UUID pipe, ETag, and 404 behaviour unchanged. |
| `server/src/assets/assets.service.spec.ts` | Orientation cases (1, 6, 8, pending/missing), Trash fields, sanitized detail, legacy fallback. |
| `server/test/assets.e2e-spec.ts` | List/detail field assertions, unauthenticated detail (401), malformed cursor (400). |
| `server/test/metadata-phase4.integration-spec.ts` (new) | Real PostgreSQL timeline walk (ties, NULL fallback, backfill reorder), Trash fields, active/trashed/legacy/pending/failed detail, cross-user 404, malformed cursor, timeline index presence. |
| `server/test/assets.integration-spec.ts`, `asset-ownership-http.integration-spec.ts`, `asset-lifecycle.integration-spec.ts` | Updated exact-shape expectations for the new fields; trashed detail now returns 200 (see Behaviour changes). |

## API contract changes

Existing snake_case fields (`id`, `filename`, `mime_type`, `size`, `created_at`, `lifecycle_version`, `trashed_at`) are unchanged. All new fields are additive and nullable.

### `GET /api/v1/assets` and `GET /api/v1/assets/trash`

Every item additionally carries:

| Field | Type | Meaning |
| --- | --- | --- |
| `takenAt` | `string \| null` | ISO-8601 UTC capture time from `asset.taken_at` (microsecond format from PostgreSQL), or `null`. |
| `width` | `number \| null` | Orientation-corrected display width (`resolveDisplayDimensions(exif_width, exif_height, orientation)`), swapped for orientations 5–8, or `null`. |
| `height` | `number \| null` | Orientation-corrected display height, or `null`. |

Trash ordering (`trashed_at DESC, id DESC`) and the Trash cursor are unchanged. The upload response (`POST /api/v1/assets/upload`) also carries the three fields: `takenAt` is the committed fast-path capture time when extracted, and `width`/`height` are `null` until the worker completes extraction.

### `GET /api/v1/assets/:assetId`

Returns the base fields above plus:

| Field | Type | Meaning |
| --- | --- | --- |
| `trashed_at` | `string \| null` | Trash timestamp, or `null` for an active asset. |
| `metadata` | `AssetMetadataDto \| null` | `null` when no `asset_metadata` row exists (or pre-M14); otherwise the object below. |

```ts
{
  status: 'pending' | 'completed' | 'failed';
  timezoneOffset: string | null;
  orientation: number | null;
  cameraMake: string | null;
  cameraModel: string | null;
  lensModel: string | null;
  fNumber: number | null;
  exposureTime: string | null;
  iso: number | null;
  focalLength: number | null;
  flash: boolean | null;
  latitude: number | null;
  longitude: number | null;
  altitude: number | null;
  extractedAt: string | null;
}
```

Strictly omitted from every response: `error_code`/`errorCode` (the column is never selected), `exif_width`/`exif_height`/`exifWidth`/`exifHeight` (exposed only as corrected `width`/`height`), `storage_path`, and any host file path.

### Behaviour changes

- **Trashed detail (intentional):** `GET /api/v1/assets/:assetId` previously returned 404 for trashed assets (`findById` is active-only). It now returns the detail for active **and** trashed assets owned by the caller, so the Trash viewer's Info drawer works identically. Repository `findById`/`findFileById` remain active-only; original/thumbnail routes are unchanged. Missing IDs and other users' assets still return the identical 404 `Asset not found`.
- **Active list order:** now capture-date timeline instead of upload order (the purpose of this phase). Assets whose capture date is backfilled later move to their historical position on subsequent queries.

## Cursor encoding and SQL index usage

- Cursor format is unchanged: base64url JSON `{v:1, owner, collection, timestamp, id}` with the existing strict validation (canonical encoding, owner/collection binding, microsecond timestamp, UUID) and 400 rejection of malformed cursors. No cursor version bump was needed because `timestamp` was already an opaque timeline position; its meaning only widened from `created_at` to `COALESCE(taken_at, created_at)`.
- Active query (M14 schemas): `ORDER BY COALESCE(a.taken_at, a.created_at) DESC, a.id DESC` with keyset predicate `(COALESCE(a.taken_at, a.created_at), a.id) < ($cursorTimestamp, $cursorId)`, filtered by `a.owner_id = $1 AND a.trashed_at IS NULL`. This matches the Phase 1 partial index `asset_active_owner_timeline_id_idx` on `(owner_id, COALESCE(taken_at, created_at) DESC, id DESC) WHERE trashed_at IS NULL`, so PostgreSQL can walk the index for both ordering and paging. `cursor_timestamp` is `to_char(COALESCE(...) AT TIME ZONE 'UTC', ...US...)`, preserving full microsecond precision (a JS `Date` would truncate to milliseconds and could skip/duplicate burst rows).
- Both collections `LEFT JOIN public.asset_metadata am ON am.asset_id = a.id` only on M14 schemas; assets without a metadata row (or pending rows with null dimensions) serialize `width: null, height: null` via `resolveDisplayDimensions`, applied exactly once to the stored pre-rotation pair.
- Pre-M14 compatibility: `findPage` and `findDetailById` probe `to_regclass('public.asset_metadata')` (the existing `hasMetadataSchema`) and, when absent, run the historical queries without referencing `taken_at` or `asset_metadata`. The service also tolerates repository doubles that only implement the legacy `findById` (used by dormant e2e suites), defaulting the new fields to `null`.

## Verification

All commands ran from `server/` on Node.js v24.23.0 / npm 11.21.3 (Windows host; Docker-backed suites use disposable containers). Lint, typecheck, and build are clean.

| Command | Outcome | Notes |
| --- | --- | --- |
| `npm run lint` | Passed | 0 warnings, 0 errors. |
| `npm run typecheck` | Passed | No TypeScript errors. |
| `npm run build` | Passed | Nest build + native step (no-op on Windows). |
| `npm test` (targeted Phase 4/unit files) | Passed | 52 passed in 5 files, including new orientation/detail/fallback cases. |
| `npm test` (full) | 370 passed, 72 failed, 6 skipped (448) | All 72 failures are pre-existing Windows/POSIX incompatibilities in untouched storage/worker specs (`process.geteuid is not a function`, symlink `EPERM`, file-permission semantics). |
| `npm run test:e2e` | 56 passed, 5 failed (61) | All 5 failures are in `storage-bound-media.e2e-spec.ts` (POSIX physical-identity/symlink semantics). Assets/Swagger/error e2e files pass. |
| `npm run test:migrations` | Passed | 119 passed in 1 file (disposable PostgreSQL 18). |
| `npm run test:integration` (targeted) | Passed | `metadata-phase4` (8), `assets`, `metadata-extraction`, `asset-lifecycle`, `asset-ownership-http` specs pass against disposable PostgreSQL 18 (58 passed across the final targeted run). |
| `npm run test:integration` (full) | 402 passed, 94 failed, 6 skipped (502) | All 94 failures are in 5 untouched POSIX suites (`storage-provisioning`, `asset-deletion-executor`, `auth-operator`, `controlled-deletion`, `recovery-permit`): symlink `EPERM` and `geteuid`/`getegid` absence on Windows. |
| `npm run test:redis` | 23 passed, 4 failed, 24 skipped (51) | Failures are real-worker-process signal/shutdown specs (Windows process semantics). |
| `npm run test:maintenance` | 4 passed, 50 failed (54) | Failures are symlink/process POSIX assumptions in maintenance mutant fixtures. |
| `npm run test:runtime-smoke` | Passed | Both startup failure-path checks passed. |

The Windows-host failures above are platform limitations documented in earlier phase reports (Phase 3.5 ran the authoritative Linux suites in a disposable container and via pull-request CI).

Pull-request CI (`worker-verification`, ubuntu-24.04, Node.js 24) passed every step on the first run:

| CI step | Outcome |
| --- | --- |
| Build / Typecheck / Lint | Passed |
| Unit tests | 448 passed in 41 files |
| HTTP E2E tests | 61 passed in 8 files |
| Disposable Redis integration tests | 51 passed in 5 files |
| Disposable PostgreSQL integration tests | 496 passed, 6 skipped (502) in 23 files |
| Combined maintenance integration tests | 54 passed in 2 files |
| Runtime smoke checks | Passed |

Existing tests updated for the new fields: `assets.service.spec.ts` (findAll exact shape), `assets.e2e-spec.ts` (list exact shape, detail assertions), `assets.integration-spec.ts` (service findById exact shape), `asset-ownership-http.integration-spec.ts` (detail key set + detail-read spy), `asset-lifecycle.integration-spec.ts` (trashed detail 404 → 200 with ETag/`trashed_at` assertions).

## Data safety and follow-ups

- Tests use generated fixtures and the repository's isolated disposable PostgreSQL/Redis harnesses only. The development database, `storage/` media, `.env` files, and running services were not read or modified. No migration was added or run against development data.
- Phase 5 (frontend) can consume `takenAt ?? createdAt` grouping, `width`/`height` aspect ratios, and the detail `metadata` object directly; no further server contract change is expected.
- Known limitation: assets captured before extraction completes (pending rows) and legacy assets without metadata rows report `width`/`height: null`; the gallery should fall back to thumbnails until the worker backfill completes.
