# Metadata Extraction Phase 1 — Completion report

- **Status:** Awaiting review
- **Branch and base commit:** `feat/metadata-phase1-schema` from `origin/integration` at `6e1913b`
- **Implemented commit (if approved):** Not committed
- **Date:** 2026-12-05

## Goal and acceptance criteria

Add the PostgreSQL schema and forward-only migration required for EXIF metadata extraction and capture-date timeline ordering, without changing HTTP contracts, upload flows or frontend code.

- [x] Add nullable `asset.taken_at TIMESTAMPTZ`.
- [x] Add the active timeline expression index on `(owner_id, COALESCE(taken_at, created_at) DESC, id DESC)` with `WHERE trashed_at IS NULL`.
- [x] Add the optional 1-to-1 `asset_metadata` table with status, EXIF fields, coordinates, timestamps, bounded checks and `ON DELETE CASCADE`.
- [x] Add the partial pending index on `asset_metadata (status, updated_at) WHERE status = 'pending'`.
- [x] Keep pre-existing assets valid with `taken_at = NULL` and no required metadata row.
- [x] Add migration/schema tests for fresh installs, preservation, constraints, cascade and index definitions.
- [x] Update migration documentation.
- [x] Do not add EXIF parsing, change asset sorting, touch BullMQ queues, `docker/`, `web/`, `.env` or media.

## Changed files

| Path | Change | Reason |
| --- | --- | --- |
| `server/src/database/migrations/versions/202612050001_asset_metadata.ts` | New migration | Adds `taken_at`, the timeline index, `asset_metadata` and the pending index. |
| `server/src/database/migrations/metadata-schema.ts` | New inspector | Exact M14 catalog validation, reserved-name checks and premature-object rejection. |
| `server/src/database/migrations/migration-provider.ts` | Register version | Adds the immutable M14 provider entry. |
| `server/src/database/migrations/migration-runner.ts` | Dispatch M14 | Selects the M14 inspector and checks M14 objects are absent before it is applied. |
| `server/src/database/migrations/maintenance-schema.ts` | Extract table validation | Lets the M14 inspector reuse the frozen M12/M13 table contract without re-checking asset columns. |
| `server/src/database/database.types.ts` | Internal row types | Adds `taken_at` and `AssetMetadataTable` for later phases. |
| `server/test/migrations.integration-spec.ts` | Migration tests | Fresh install, preservation, constraints, cascade, index and drift coverage. |
| `server/test/assets.integration-spec.ts` | Column expectation | Includes the new nullable `taken_at` column. |
| `server/test/dormant-deletion-admission.integration-spec.ts` | Latest-schema checks | Builds a genuine M12 provider and expects the M14 exact-schema guard. |
| `server/test/maintenance-reconciliation.integration-spec.ts` | Truncate fixture | Includes `asset_metadata` in the FK-ordered truncate list. |
| `server/test/maintenance-delivery.maintenance-spec.ts` | Truncate fixture | Includes `asset_metadata` in the FK-ordered truncate list. |
| `server/test/permit-database.maintenance-spec.ts` | Truncate fixture | Includes `asset_metadata` in the FK-ordered truncate list. |
| `server/src/worker/dormant-deletion-admission.repository.ts` | Latest-schema guard | Requires the new latest M14 history. |
| `server/src/worker/recovery-permit.service.ts` | Latest-schema guard | Requires the new latest M14 history. |
| `docs/development/database-migrations.md` | Documentation | Records the M14 contract and safety boundaries. |

## Technical decisions

- The migration is immutable, forward-only and follows the existing `YYYYMMDDNNNN_name` version convention. `down` refuses automatic rollback because dropping metadata requires a reviewed recovery plan.
- The timeline index is partial on `trashed_at IS NULL`, matching the active-asset filter. It uses the future timeline key `COALESCE(taken_at, created_at)`; existing sorting is intentionally unchanged in Phase 1.
- `asset_metadata` uses `asset_id` as its primary key, giving a strict 1-to-1 relationship. No row is inserted or required by the migration, so existing assets remain valid.
- EXIF dimensions stay in `asset_metadata` because `asset` has no pixel `width`/`height` columns. This avoids duplicating a non-existent contract.
- Text fields are bounded by length. `error_code` is limited to 64 characters; a fixed allowlist of sanitized codes is left to the Phase 3 extraction worker.
- The M13 inspector remains frozen. The M14 inspector validates the new asset columns and metadata table, then reuses the extracted M12/M13 table validation.
- The two latest-schema guards in dormant/operator code now require M14 because the new binary supports the M14 history. The recovery pairing fingerprint still uses the M13 marker so existing permit fingerprints remain stable; M14 does not alter deletion/recovery tables.

## Verification results (evidence, not estimates)

All commands were run from `server/` on Node.js 24.22.0.

| Command | Environment | Outcome | Notes |
| --- | --- | --- | --- |
| `npm run build` | Local worktree | PASS | Nest build and native build completed. |
| `npm run typecheck` | Local worktree | PASS | No TypeScript errors. |
| `npm run lint` | Local worktree | PASS | `oxlint --type-aware src/ test/` clean. |
| `npm test` | Local worktree | PASS | 321 tests passed (32 files). |
| `npm run test:e2e` | Local worktree | PASS | 60 tests passed (8 files). |
| `npm run test:migrations` | Disposable PostgreSQL 18 | PASS | 119 tests passed (1 file). |
| `npm run test:integration` | Disposable PostgreSQL 18 | PASS | 483 passed, 6 skipped (20 files passed, 1 skipped). |
| `npm run test:redis` | Disposable Redis 7.4 | PASS | 48 tests passed (4 files). |
| `npm run test:maintenance` | Disposable PostgreSQL 18 + Redis | PASS | 54 tests passed (2 files). |
| `npm run test:runtime-smoke` | Local process smoke | PASS | Safe startup-failure checks passed. |

The migration suite used a real disposable PostgreSQL 18 container with tmpfs storage and verified container identity. It did not use mocks for schema or constraint behavior. No test used the development database or media.

## Security and data safety

- Only disposable Docker containers were created, each with a random name, tmpfs data directory, loopback-only port and auto-remove. They were removed after the runs.
- No command targeted the development PostgreSQL instance, `storage/`, `.env`, `docker/.env`, `/home/kartik/.saefr-dev/mnt-ext4` or running application containers.
- No development database or media was migrated, adopted, deleted or modified.
- No secrets, connection strings, passwords or media content were logged.
- The five pre-existing untracked files were not touched.

## Findings and remaining risks

- **Confirmed:** Existing assets survive the migration with `taken_at = NULL`; no `asset_metadata` row is required.
- **Confirmed:** `ON DELETE CASCADE`, status, orientation, coordinate, positive-value and bounded-length checks behave as specified.
- **Confirmed:** Both new indexes exist with the exact expected definitions in `pg_indexes`.
- **Unverified assumption:** No real development or production database was migrated. Applying M14 to an existing installation still requires a separate approved backup, recovery plan and isolated rehearsal.
- **Known limitation:** The new expression index is not used by the current `created_at` ordering until Phase 2 changes the asset query.
- **Known limitation:** `error_code` is bounded by length but not yet restricted to an allowlist; Phase 3 should emit only sanitized codes.
- **Follow-up:** Phase 2 timeline sorting and cursor changes; Phase 3 EXIF extraction, backfill sweep and worker integration.

## Reproduction

```bash
cd server
npm run build
npm run typecheck
npm run lint
npm test
npm run test:e2e
npm run test:migrations
npm run test:integration
npm run test:redis
npm run test:maintenance
npm run test:runtime-smoke
```

The integration commands start their own disposable containers and require Docker. Do not point them at the development database or media.

## Review gate

- [ ] Maintainer reviewed diff
- [x] Required automated tests passed
- [x] Documentation updated
- [ ] Commit/push explicitly approved
- [x] Next milestone not started before approval

## Questions to ask the implementation agent

1. Why use a separate `asset_metadata` table instead of adding nullable EXIF columns to `asset`?
2. What happens if the Phase 3 worker inserts a metadata row for a missing asset?
3. Which tests touch real PostgreSQL/Redis and which use mocks?
4. Should `error_code` become an allowlist before Phase 3 writes it?
5. How should an existing installation be backed up and rehearsed before applying M14?
