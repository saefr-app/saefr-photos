# Metadata Extraction Phase 3 — Completion report

- **Status:** Awaiting review
- **Branch and base commit:** `feat/metadata-phase3-worker` from `origin/integration` at `95260c534fb84b76e05171f721df8052d9fc1c40`
- **Implemented commit (if approved):** Pending review
- **Date:** 2026-12-05

## Goal and acceptance criteria

Wire the Phase 2 `ExifMetadataExtractor` into the Redis/BullMQ worker architecture and add a non-fatal upload fast path, atomic pending metadata rows, a bounded reconciliation sweep and Docker worker deployment wiring.

- [x] Add a versioned BullMQ metadata contract with a colon-free idempotent job ID (`metadata-<asset-uuid>`).
- [x] Create the `asset_metadata` `pending` row in the same transaction as the asset row.
- [x] Probe the optional M14 schema before writing `asset.taken_at` or metadata rows.
- [x] Add a non-fatal upload `taken_at` fast path bounded to 512 KiB.
- [x] Enqueue extraction best-effort after commit; a Redis outage never fails the upload.
- [x] Add a metadata processor that verifies storage identity before reads.
- [x] No-op missing assets, missing metadata schema and terminal (`completed`/`failed`) rows.
- [x] Persist every extracted field and update `asset.taken_at` when present.
- [x] Mark `MALFORMED_METADATA` and `UNSUPPORTED_FORMAT` failed without retry.
- [x] Retry `FILE_READ_ERROR` with bounded exponential backoff and mark failed only after exhaustion.
- [x] Add a bounded legacy/stalled sweep using a `LEFT JOIN ... WHERE am.asset_id IS NULL` query.
- [x] Insert legacy pending rows with `ON CONFLICT DO NOTHING`.
- [x] Re-enqueue stalled `pending` rows older than 60 seconds.
- [x] Run the sweep at startup, periodically and through a directly testable service method.
- [x] Catch Redis sweep errors and log only a sanitized code.
- [x] Keep the worker opt-in so the existing synthetic worker keeps its Redis-only startup contract.
- [x] Add a dedicated unprivileged Docker worker service with an internal network and read-only storage.
- [x] Run `bash -n` on the modified entrypoints.
- [x] Add tests for the upload fast path, worker completion, Redis outages, legacy backfill, permanent/transient errors and idempotent no-ops.

## Changed files

| Path | Change | Reason |
| --- | --- | --- |
| `server/src/metadata/metadata-queue.contract.ts` | New | Versioned job payload, asset validation and colon-free job ID. |
| `server/src/metadata/metadata-config.ts` | New | Redis, concurrency, sweep, stale and shutdown bounds; opt-in switch. |
| `server/src/metadata/metadata-queue.ts` | New | Producer/worker BullMQ connections and idempotent enqueue/repair. |
| `server/src/metadata/metadata.repository.ts` | New | Schema probe, target lookup, pending insert, completion and failure writes. |
| `server/src/metadata/metadata.processor.ts` | New | Single-job extraction, retry classification and safe no-ops. |
| `server/src/metadata/metadata-backfill.service.ts` | New | Bounded legacy and stalled pending reconciliation. |
| `server/src/metadata/metadata-runtime.ts` | New | BullMQ consumer, initial/periodic sweep, heartbeat and shutdown. |
| `server/src/metadata/metadata-storage-path.resolver.ts` | New | Fail-closed storage binding verification and exact original path checks. |
| `server/src/metadata/metadata.module.ts` | Modified | Exports the extractor and a best-effort API producer. |
| `server/src/metadata/exif-metadata.extractor.ts` | Modified | Export the 512 KiB fast-path read bound. |
| `server/src/metadata/index.ts` | Modified | Public Phase 3 exports. |
| `server/src/assets/assets.repository.ts` | Modified | M14 schema probe, atomic pending row and optional capture time. |
| `server/src/assets/assets.service.ts` | Modified | Non-fatal fast path and post-commit best-effort enqueue. |
| `server/src/assets/assets.module.ts` | Modified | Composes the metadata producer. |
| `server/src/worker/metadata-composition.ts` | New | Opt-in worker factory owning the DB pool, verifier and queue. |
| `server/src/worker/worker.module.ts` | Modified | Adds the optional metadata runtime provider. |
| `server/src/worker/main.ts` | Modified | Starts and stops the metadata runtime with the existing worker. |
| `server/Dockerfile` | Modified | Installs the worker entrypoint. |
| `docker/saefr-worker-entrypoint.sh` | New | Sources storage bindings and starts the worker process. |
| `docker/compose.yml` | Modified | Adds the unprivileged metadata worker service. |
| `docker/.env.example` | Modified | Describes Redis as the metadata extraction queue. |
| `server/test/worker-lifecycle.redis-spec.ts` | Modified | Includes the new worker composition modules in the mutant fixture. |
| `server/src/metadata/metadata.processor.spec.ts` | New | Permanent/transient classification, no-ops and bounded retries. |
| `server/src/metadata/metadata-backfill.service.spec.ts` | New | Legacy/stalled sweeps, Redis outage recovery and safe failures. |
| `server/src/metadata/metadata-queue.contract.spec.ts` | New | Contract, job ID and configuration bounds. |
| `server/src/assets/assets.metadata-upload.spec.ts` | New | EXIF fast path, no-EXIF, read failure, Redis failure and pre-M14 uploads. |
| `server/test/metadata-extraction.integration-spec.ts` | New | Atomic pending row, real EXIF completion, legacy/stalled backfill. |
| `server/test/metadata-worker.redis-spec.ts` | New | Real Redis consumption, duplicate jobs, retry and clean shutdown. |
| `docs/development/metadata-phase3-report.md` | New | This report. |

## Technical decisions

- **Opt-in worker wiring.** `createMetadataRuntime` returns `null` unless `SAEFR_METADATA_ENABLED=true`. Metadata settings are not even parsed when disabled, so existing synthetic-only worker tests and deployments keep their Redis-only startup contract. The Docker `worker` service enables extraction explicitly.
- **Atomic pending row.** `AssetsRepository.createForActor` probes `to_regclass('public.asset_metadata')` inside the same read-committed transaction that inserts the asset. On M14 it writes `asset.taken_at` and inserts the `pending` row before commit; on earlier schemas it never references either name.
- **Non-fatal upload fast path.** After storage publication and before the transaction, `AssetsService` reads at most 512 KiB through the verified `openOriginal` provider and calls `extractTakenAtFromBuffer`. Any read, parser or configuration failure is caught and logged as a sanitized code; `taken_at` stays `null` and the upload still returns its normal `201`.
- **Best-effort producer.** Upload enqueue uses short producer command/socket deadlines, offline queueing disabled and `maxRetriesPerRequest: 1`. A failed enqueue returns `false`, logs a sanitized warning and leaves the committed pending row for the sweep. BullMQ custom job IDs cannot contain `:`; the contract uses `metadata-<lowercase-uuid>`.
- **Terminal-job repair.** BullMQ ignores an `add` whose custom job ID is retained. The sweep calls `removeTerminal`/`replaceTerminal`, removes only `completed` or `failed` jobs, and leaves active or waiting work untouched.
- **Processor classification.** Missing assets, a missing M14 schema and terminal rows are no-ops. `MALFORMED_METADATA` and `UNSUPPORTED_FORMAT` are recorded once. `FILE_READ_ERROR` throws `MetadataTransientError` until the final bounded attempt, where it is recorded and acknowledged. Storage verification failure follows the same bounded retry path and records `FILE_READ_ERROR` after exhaustion so a permanently unusable path cannot be swept forever.
- **Storage verification before reads.** `MetadataStoragePathResolver` calls `StorageBindingVerifier.assertVerified()` and then requires the stored path to be exactly `<verified originals>/<asset-id><expected-extension>`. Arbitrary database paths are never opened.
- **Bounded reconciliation.** Each sweep selects at most 100 legacy assets and at most 100 stalled pending rows. The initial sweep runs one second after startup and repeats every 60 seconds. Insertions use `ON CONFLICT DO NOTHING`; each successful stalled enqueue refreshes `updated_at` so the same row is not continuously re-enqueued.
- **Docker boundary.** The new worker reuses `saefr-photos-server:alpha`, runs as `1000:1000`, drops all capabilities, uses a read-only root filesystem and read-only storage/config mounts, joins only the internal network, and exposes no ports. Its healthcheck reads a process-private heartbeat file in `/tmp`.

## Verification results (evidence, not estimates)

All commands below ran from the isolated worktree's `server/` on Node.js `v24.22.0` / npm `11.19.1`. Docker commands use their own disposable containers and remove them afterwards.

| Command | Environment | Outcome | Notes |
| --- | --- | --- | --- |
| `npm run lint` | Local worktree | PASS | `oxlint --type-aware src/ test/` clean. |
| `npm run typecheck` | Local worktree | PASS | No TypeScript errors. |
| `npm run build` | Local worktree | PASS | Nest build and native observer build completed. |
| `npm test` | Local worktree | PASS | 409 tests passed in 40 files. |
| `npm run test:e2e` | Local worktree | PASS | 60 tests passed in 8 files. |
| `npm run test:migrations` | Disposable PostgreSQL 18 | PASS | 119 tests passed in 1 file; container removed. |
| `npm run test:integration` | Disposable PostgreSQL 18 | PASS | 488 tests passed in 21 files (6 skipped in 1 file); container removed. |
| `npm run test:redis` | Disposable Redis 7.4 | PASS | 51 tests passed in 5 files on the final run; container removed. |
| `npm run test:maintenance` | Disposable PostgreSQL + Redis | PASS | 54 tests passed in 2 files; containers removed. |
| `npm run test:runtime-smoke` | Local process smoke | PASS | Both safe-failure checks passed. |
| `bash -n docker/saefr-entrypoint.sh docker/saefr-worker-entrypoint.sh` | Local shell | PASS | Both entrypoints parse. |
| `docker compose -f docker/compose.yml config` | Synthetic env only | PASS | Worker topology validated without starting containers. |

## Security and data safety

- No development PostgreSQL database, `storage/` content, Docker volume, `.env` file or running application container was read or modified.
- Integration and Redis commands create and remove their own disposable containers with tmpfs storage, random credentials and loopback-only ports. They do not use Compose or the development volumes.
- The upload fast path is read-only and bounded to 512 KiB. The worker opens only the exact verified originals path with the Phase 2 `O_NOFOLLOW` extractor.
- Worker writes are limited to the optional `asset_metadata` row, `asset.taken_at` and the process-private heartbeat file.
- No migration, storage provisioning, adoption, deletion or recovery command was run.
- The Docker worker has no published ports, no external network, no capabilities and a read-only root filesystem.

## Findings and remaining risks

- **Confirmed:** A valid EXIF JPEG upload stores the capture date before commit and returns normally; a no-EXIF or unreadable original still returns normally.
- **Confirmed:** A committed upload always has a pending metadata row on M14, or no metadata writes on earlier schemas.
- **Confirmed:** A Redis outage during upload or sweep never fails the upload and leaves the pending row for the next sweep.
- **Confirmed:** Legacy assets receive exactly one pending row; stalled rows are re-enqueued and their sweep clock is refreshed.
- **Confirmed:** Permanent parser failures do not consume retries; transient read failures retry and then fail.
- **Known limitation:** The Phase 2 extractor reads at most 512 KiB per file, so metadata located later in a very large file is not found. This is inherited Phase 2 behavior, not a Phase 3 regression.
- **Known limitation:** Legacy assets whose stored path does not match the verified layout-1 originals directory fail after bounded retries with `FILE_READ_ERROR`. They are not deleted or modified.
- **Pre-existing flake observed:** `worker-shutdown.redis-spec.ts > requires initialized producer transport-end evidence across half-close (unsafe control: false)` failed intermittently on this workstation. The file is byte-identical to `origin/integration` and contains no metadata code. Running that single spec against fresh disposable Redis containers produced 2 passes and 1 failure across three attempts; the final full `test:redis` run passed 51/51. This is an existing timing-sensitive ioredis assertion, not a Phase 3 regression.
- **Unverified assumption:** A real production deployment has not been run. The Docker image, worker healthcheck and bind mounts were validated syntactically, not deployed.
- **Follow-up:** Phase 4 timeline ordering/pagination and the public API contract are intentionally outside this change.

## Reproduction

```bash
cd server
npm run lint
npm run typecheck
npm run build
npm test
npm run test:e2e
npm run test:migrations    # requires Docker
npm run test:integration   # requires Docker
npm run test:redis         # requires Docker
npm run test:maintenance   # requires Docker
npm run test:runtime-smoke

cd ..
bash -n docker/saefr-entrypoint.sh docker/saefr-worker-entrypoint.sh
```

Never point the integration or maintenance commands at the development database or media. They create their own disposable containers.

## Review gate

- [ ] Maintainer reviewed diff
- [x] Required automated tests passed (see table)
- [x] Documentation updated
- [x] Commit/push explicitly requested for this task
- [x] Next milestone not started before approval

## Questions to ask the implementation agent

1. Why keep the metadata worker opt-in instead of always starting it with the synthetic worker?
2. What happens when the M14 migration is absent or removed after jobs were queued?
3. Which tests use mocks and which use real PostgreSQL/Redis/storage?
4. Should storage verification failure keep retrying indefinitely, or is the bounded failure recorded here acceptable?
5. What should Phase 4 change in the public asset ordering contract?
