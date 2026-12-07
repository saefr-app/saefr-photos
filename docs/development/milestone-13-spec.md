# Saefr Photos — Milestone 13: Background Jobs and Safe Maintenance

**Status:** Proposed implementation contract for maintainer review. **Retention policy approved** (30 days, configurable, automatic expiry disabled by default). The rest of this document specifies proposed implementation details and requires explicit maintainer approval before coding, Git publication, schema migration, or operational activation.

**Baseline:** `integration` merge `8cc3a9aa08ae784f294400260754e5573c6658b3` (M12 PR #9). This is a development baseline, not a production release. **Source of truth:** actual merged source > accepted ADR 0006 > approved M12 specification > this M13 proposal. Correct existing roadmap/architecture statements claiming M12 is unmerged in a separate documentation-only change or at an approved checkpoint; do not mistake their stale status for a code limitation.

**Existing safety boundary:** Node.js 24, NestJS 12/Fastify, TypeScript, PostgreSQL 18/Kysely; M12 journal-backed deletion, private owner-scoped Trash, strong lifecycle ETags, 60-second token claims, binding-verified native Linux/ext4 deletion. Redis/BullMQ and workers do not yet exist. Original bytes and existing storage/data must never be used as test fixtures.

## 1. Objective and release gates

Introduce a recoverable, observable background-job system, initially running one independently deployable Node.js worker process, for (i) retrying already accepted permanent deletions; (ii) opt-in automatic Trash expiry; and (iii) bounded report-only integrity scanning. Build for future Immich-class workload categories and multi-worker scale, without shipping unrelated media, ML, video or bulk operations.

M13 completion requires tested safe liveness during Redis loss/restart, worker restart and process crashes; explicit isolation from real data; review of schema/authorization and native storage behavior; a worker operations guide; and a separate maintainer-approved merge to `integration`. A first-alpha release requires later deployment, backup/restore and operational validation.

### In scope
- Redis and current supported BullMQ APIs, dedicated worker bootstrapping, configurations and health.
- PostgreSQL-authoritative discovery and automatic retry of *accepted* pending journals; restart/reconciliation loops.
- Server-level configurable 30-day Trash retention, **automatic expiry off by default**, opt-in/out controls with strong authorization and auditable policy revision.
- Scheduled expiry discovery and safe conversion of eligible trashed assets into committed M12 deletion receipts using a separately reviewed system-actor transaction.
- Bounded read-only integrity inventory, durable report of discrepancies, report-first orphan detection without automatic unlink/repair.
- Per-category limits, safe logging and metrics, operator visibility and controlled recovery.
- Synthetic database, Redis, HTTP, worker/process-kill, and certified Linux/ext4 regression evidence; versioned migrations and full documented verification.

### Out of scope
- Bulk deletion, Empty Trash, automatic orphan cleanup, arbitrary path cleanup, marker or binding repair, automatic re-adoption, data migration on startup, legacy NULL-owner mapping, receipt purging, sharing, media sync, albums, ML, video, full admin job UI, automatic thumbnail regeneration, photo capture metadata (M14), or cloud/NAS/macOS/Windows certification.
- Deleting existing real photographs or migrating the user's development database.
- Production deployment or first-alpha release approval.

## 2. Non-negotiable invariants

1. **PostgreSQL is the authority; Redis is a delivery hint.** No BullMQ payload, Redis acknowledgment, scheduler clock, admin button, or job lock alone authorizes irreversible file changes.
2. **Only a committed M12 `asset_deletion` receipt with its immutable exact targets** may authorize physical removal. Do not create a second deletion implementation. Preserve M12 transaction-local `synchronous_commit=on` for acceptance and completion, journal checks, claims, and binding verification.
3. Never infer rollback from an uncertain COMMIT, missing row on an unavailable database, Redis loss, or absent media on unverified storage. Fail closed. Do not report completion without M12's required verified absence and persistence acknowledgments.
4. Restore and expiry must serialize safely; whichever transaction commits first governs. If Restore wins, expiry must not accept. If expiry acceptance wins, Restore cannot resurrect. Revalidation after waits is mandatory.
5. Existing owners, restricted accounts, legacy NULL-owned assets, and admin privileges must never be translated into file deletion power via a queue payload. Background expiry needs narrowly scoped server authority, not a forged user session.
6. No database transactions held across filesystem I/O, Redis calls, sleeps, scans or streaming. No unbounded in-memory queue or table scans.
7. An existing accepted journal remains executable after the initiating user's session expires or is revoked, subject to its immutable authority and storage verification; new expiry acceptance is separately gated by server policy and account/state invariants.
8. No automatic unlink of unrecognized/orphan media, unknown temp files, or anything outside the exact accepted journal targets. Integrity scanners never mutate storage, DB asset rows, binding markers, or journal authority.
9. Redis job processing is **at least once**. Duplicate delivery, stale leases, missed schedules and worker restarts are expected and tested. PostgreSQL controls safety and recovery.
10. No job may rewrite migration history or silently widen the verified Linux/ext4 support profile.

## 3. Proposed runtime topology

- `server/` remains a Node 24 + npm NestJS application; create independently runnable worker entrypoint (e.g. `server/src/worker/main.ts`) sharing narrowly defined application services but **not binding an HTTP listener**. Use separate runtime configuration and least-privilege execution identity where operationally possible.
- A Redis service with persistent data and secured network access; no direct internet exposure. Select and pin a currently supported BullMQ major/API in package-lock after compatibility review. Configure Redis persistence (AOF recommended as operational defense), bounded memory policy that never silently evicts queue state, health, shutdown and tested restart behavior. PostgreSQL reconciliation must work even if Redis loses all jobs.
- Start **one worker process** in alpha, with independently configurable **bounded per-category concurrency**, default proposed 1 destructive active execution at first, subject to explicit perf/contract testing. M12 executor currently caps active attempts at 2 *per process*, not globally; preserve global concurrency safety using PostgreSQL claims and verify provider restrictions across processes.
- Define job namespaces and versioned minimal schemas, e.g. `deletion.execute.v1` carrying only `asset_id` and optional non-authoritative diagnostics; `maintenance.discover-deletions.v1`; `trash.discover-expired.v1`; `integrity.scan.v1`. Job payloads must never contain raw paths, access tokens, user credentials, storage markers/handles, or trusted deletion targets.
- Queue-event listeners and scheduler lifecycle are non-authoritative; use current BullMQ **Job Schedulers** where supported. Do not use deprecated repeatable-job APIs or introduce an obsolete QueueScheduler by default. Scheduler execution timing is best effort, not a correctness clock.
- Worker may query database on each job to obtain committed authority and applicable policy. A durable PostgreSQL scan is necessary to recover missed enqueue operations. Redis deduplication/job IDs are an optimization, not correctness.

### Scheduling (proposed starting defaults; tune after testing)
- Reconciliation tick every **60 seconds**, with bounded page size **100** and per-cycle work/time caps; processing should resume from an indexed cursor/watermark without permanent starvation of old pending rows. No reliance on `OFFSET` over a changing large table.
- Trash-expiry discovery tick every **15 minutes** when enabled; repeat-safe, owner/state-filtered SQL using database UTC time. Disabling must stop **new acceptances**, even if delayed jobs remain queued.
- Integrity reporting manually invoked initially, optionally scheduled weekly only after read/IO budgets, output retention and visibility are approved.
- At startup and after reconnect, reconcile PostgreSQL authoritative pending state. Detect an interrupted scan, ensure no active false success, and log a bounded degraded state rather than looping aggressively.
- Add indexes needed for bounded pending/expiry scanning via immutable versioned migrations. Confirm query plans on representative volumes; avoid full-table locks.

## 4. M13B — Automatic accepted-deletion recovery

### Discovery
- Query **only committed**, `completed_at IS NULL` `asset_deletion` receipts. Use deterministic indexed batches and maintain fair progress. Existing pending receipts already lost their asset rows, so they are not retried by rediscovering Trash.
- Enqueue a hint by asset ID, not an execution token or path. Duplicate enqueues and lost enqueue acknowledgments must be harmless. Periodic database reconciliation fills gaps after Redis data loss or outages.
- A permanently stalled or repeatedly unavailable receipt remains **pending** and visible, never silently marked complete or deleted from PostgreSQL.

### Worker processing
1. Read committed journal and current status. If missing/inconsistent, report without touching files. If already completed, stop idempotently.
2. Use the existing journal-backed `AssetDeletionExecutor` and its 60-second claim/token, expiry/time, immutable authority, verified storage binding and exact target validation. Do **not** call owner HTTP retry method with fake credentials.
3. Respect the executor's active slots and request/deadline accounting; design separate worker invocation budgets if required, with explicit review before altering executor behavior.
4. When another claimant holds a live claim, defer with bounded retry; never steal or issue filesystem operations on a stale token. If a syscall remains outstanding after token expiry, preserve repeat-safe exact-target semantics and drain active calls before releasing process resources.
5. Distinguish completed, pending/busy, transient-unavailable, authority mismatch/inconsistent, and actionable operator failure; never equate queue `completed` with journal `completed`.
6. On transient outages, use exponential backoff with jitter and a finite retry ceiling **per delivery episode**, followed by persistent operator-visible failure *and continued low-frequency PostgreSQL reconciliation* to allow eventual recovery. No tight retry loops or unbounded Redis growth.
7. On shutdown, stop new jobs, drain running provider calls with a bounded grace period, avoid claiming impossible cancellation of in-flight syscalls, and leave journal pending if incomplete. Restart must recover without trusting previous process state.

### Special cases
- Redis job success + PostgreSQL journal pending -> reconciliation retries; never present deletion as finished.
- Redis job failure + journal completed -> PostgreSQL wins; no extra file call.
- Database inaccessible -> no destructive execution; defer.
- Storage identity unavailable/mismatch -> no new file removal; leave journal pending and surface alert.
- Owner disabled/expired session -> accepted immutable deletion may still execute, but a queue payload cannot create fresh accepted authority.
- Receipt and asset row exist simultaneously -> inconsistent, stop and alert, not auto-fix.
- Never purge completed journals in M13; historical ID collision prevention depends on retained tombstones.

## 5. M13C — Trash retention and policy

### Approved product behavior
- Default retention **30 days**; operator-configurable whole days. **Automatic expiry OFF by default**, including new installs, upgrades, restored installations and worker restarts unless an approved persisted policy explicitly enables it.
- Recommend initial validated range **1–365 days**; this numeric range is a proposal, not yet an approved policy decision. No zero-day implicit immediate deletion. Policy changes must never retroactively bypass locked current-state revalidation.
- Initially server-wide policy only, not per-user/album. Document which admin role may change it and a clear permanent-deletion warning.
- Manual M12 Trash/Restore and explicit permanent deletion must work when auto expiry is disabled.

### Proposed durable policy table
- Introduce `maintenance_policy` with one authoritative server configuration (`auto_trash_expiry_enabled=false`, `trash_retention_days=30`, revision, updated UTC timestamp, updater audit identity where applicable). Ensure compatible immutable migration history and exact schema readiness. Treat policy as DB authority, not `ENV` default that could silently activate by setting a variable.
- An explicit admin-only API/CLI for reading and changing policy is allowed **only with approved authorization contract**: valid current admin session, exact Origin/CSRF, high-impact reauthentication, strict validation, safe responses and auditable revision. Consider an operator CLI instead of HTTP for alpha if simpler/safer; do not expose a general scheduler control endpoint by accident.
- **Critical disable semantics:** after a successful disable transaction, no later new expiry acceptance may commit. To guarantee this, acceptance and disable transactions must coordinate on the same policy-row lock and recheck enabled state after lock waits. Running work backed by *already committed* accepted deletion journals is irrevocable and may finish; communicate this clearly.

### Expiry acceptance atomicity
1. The scheduler finds candidates with `trashed_at <= PostgreSQL_clock - retention_interval`; this read is non-authoritative.
2. An internal expiry service validates candidate under short PostgreSQL transaction, obtains the required locks in a globally consistent order, locks policy and asset as required, and rechecks current policy/revision/retention, exact `trashed_at`, owner active-state rules (to be deliberately specified), ownership, lifecycle version, and restored/deleted state after waits. It may not fabricate a human session.
3. It checks verified bound storage preflight **before** irreversible acceptance and revalidates the same binding tuple in the acceptance transaction, as M12 does. Preserve transaction-local `synchronous_commit=on` and uncertain-commit positive confirmation.
4. Only then atomically retire the asset row and create the same immutable `asset_deletion` journal. Enqueue is subsequent/best effort; reconciliation ensures no committed intent is lost if the process dies between commit and enqueue.
5. Worker performs exactly the M12 journal-backed deletion. If eligibility is no longer true, skip without touching files.

**Do not simply invoke `DELETE /assets/:id` from the worker**. That endpoint requires owner session/CSRF and is intentionally not a system actor. The internal expiry acceptance path needs an independent security review, including lock-order/deadlock analysis against Restore, upload, manual acceptance, disabling a user, and policy toggles. A speculative scan must never defeat a Restore that committed first.

### Operational interpretation
- Expiry age derives from `trashed_at`, **not** `created_at`, EXIF capture time or last-upload time.
- Use PostgreSQL UTC wall clock for comparison, not worker machine clock.
- Policy edits apply to future acceptances. A shorter period may make existing Trash eligible after activation; warn and consider separate preview/count-before-enable. Pausing expiry must not attempt to reverse already committed journals.
- Only owner-visible Trash operations remain available until acceptance. After acceptance, asset is gone and deletion receipt is the status surface.
- Define and test no-expiry behavior for NULL-owned/quarantined rows, account-disabled edge cases and any future preservation holds; M13 must not invent sharing or family preservation semantics.

## 6. M13D — Integrity and orphan reporting (never cleanup)

- Scan in bounded pages, with strict read-only filesystem/provider access and verified storage identity before opening or enumerating. If a supported provider cannot safely enumerate names, report `unsupported` and do not use raw ambient paths as a fallback.
- Compare committed asset rows, journal target expectations, and recognized originals/thumbnails. Report categories: missing original, missing thumbnail, unrecognized canonical-looking media, staging residue, journal pending, journal mismatch/uncertain, invalid layout, and binding unavailable. Distinguish a possibly in-progress upload from an orphan using an explicit age threshold and repeated observations.
- A scanner finding is **not** authority to delete, reattach, regenerate, repair or reassign media. Reports should be bounded, durable with revision and scan timestamp, sanitized (IDs, categories, counts, safe relative labels only when permitted) and protected from ordinary users. Do not log full filenames or host paths by default.
- Prevent unbounded memory, full namespace locks or excessive IO; use rate limits, pagination, cancellation, backpressure and one active scan per storage profile.
- Discrepancy report TTL, retention, export permissions and admin UI are later approval points; avoid permanent unbounded snapshots or sensitive diagnostic exposure.

## 7. Observability and failure classes

Emit structured **allowlisted** events, no raw DB/Redis errors, media paths or tokens. Suggested fields: job class, short safe status category, receipt UUID only when protected, attempt count, duration, queue age, scan cycle, storage ready/degraded flag, bounded backlog counts. Operator-only visibility for pending/failed receipts and worker heartbeat/last successful reconciliation.

| Failure | Required behavior |
|---|---|
| Redis disconnected, memory eviction, stale jobs | Stop/retry delivery safely; authoritative PostgreSQL scan reconstructs missing work |
| Worker crash during unlink | Journal pending until executor confirms; restart retries exact targets |
| PostgreSQL outage or uncertain commit | No unverified deletion; positive journal confirmation before execution |
| Storage identity mismatch/unmounted role | Fail closed, keep pending, alert; never rebind automatically |
| Restore/expiry concurrent | One committed winner; no restored asset deleted by new expiry acceptance |
| Policy disabled while scan enqueues | Job rechecks policy in commit transaction, no new acceptance afterward |
| Completed receipt with queued retry | No-op against filesystem |
| BullMQ stalled/double-dispatched | M12 claims, fresh verification and exact-target repeat safety protect authority |
| Worker SIGTERM with outstanding syscall | Stop new work; drain; no false completion after deadline |
| Disk full/permission denied | Pending with diagnostic; no broad cleanup or retry storm |
| Reported orphan | Report only; zero unlink/rename/repair |

## 8. Migration / config / operator rules

- Create new versioned M13 migrations and exact inspector; **never edit** M8/M10/M11/M12 historical migrations/inspectors or auto-apply migrations at API/worker startup.
- Worker startup must reject incompatible history, missing/mismatched storage adoption for destructive jobs, invalid queue config and unsupported native runtime. Metadata/reporting may degrade only as explicitly reviewed; never silently fall back to unsafe path-based deletion.
- New installs require explicit supported storage provisioning/adoption and operator bootstrap; never auto-provision/adopt to satisfy a job.
- Provide documented Redis password/network policy, persistence/restart/backup approach, noeviction choice (or equivalent non-loss semantics), graceful shutdown, and warnings for Redis data loss. PostgreSQL recovery must reconcile with Redis only after storage binding/restore is re-established and workers properly fenced.
- Existing development DB and real `storage/` stay untouched; any real-data migration/adoption is a later separately approved gate.
- Do not promise hardware power-loss durability based only on process-kill tests.

## 9. Verification matrix and release criteria

**Unit/contract:** job payload validation, policy defaults and range, disabled behavior, backoff bounds/jitter, cursors, dedupe, queue failure mapping, logs sanitization, scanner report-only guardrails.

**PostgreSQL integration:** fresh and M12 upgrades, exact inspector/history, index/query plans, active/trashed/journal states, multi-worker claim races, policy toggles, session/owner restrictions, Restore-vs-expiry races under deterministic locks, uncertain COMMIT and `synchronous_commit=off` inherited config, no transaction held across IO.

**Redis/BullMQ integration:** two workers processing duplicates, lost enqueue acknowledgement, Redis restart with empty queue, stalled/failed jobs, job scheduler drift, delayed jobs after disable, reconciling pending journals, bounded retries with outage, no completed-journal relink.

**Real-socket HTTP:** admin policy authorization if endpoint added (CSRF, Origin, current password, 401/403, session revocation), existing Trash/Restore/receipt contracts unchanged, no public diagnostics.

**Native Linux/ext4 on disposable hosted environment:** provider binding refusal after swapped mount, partial original-only removal, process kill at acceptance/unlink/completion boundaries, exact retry and disappearance checks; cleanup of ephemeral PostgreSQL, Redis and ext4 fixtures. No real photos, persistent DB, real mounts or privileged local formatting.

**Acceptance outcomes:**
1. With default policy disabled, leaving a Trash asset beyond 30 days causes **zero new accepted deletions**, across restart and queued stale jobs.
2. When explicitly enabled, eligible Trash assets are accepted only under fresh policy/state/storage checks; Restore wins when committed first.
3. A journal accepted before Redis failure completes after restart/reconciliation, or remains visibly pending on a persistent unavailable/mismatched storage condition.
4. Every reported completion corresponds to a verified M12 journal and provider durability checks.
5. Unrecognized files are never automatically unlinked; scanning is strictly read-only.
6. Simultaneous worker instances cannot violate authority, alter wrong-owner files, or leave false completion.
7. Protected logs never expose secrets or physical paths; jobs are resource bounded and safely stoppable.
8. Local `build`, `typecheck`, `lint`, `test`, `test:e2e`, `test:integration`, `test:runtime-smoke`, applicable migrations and hosted native tests pass with exact counts. Explicitly label NOT RUN; do not invent certification.

## 10. Proposed reviewable implementation phases

| Phase | Deliverable | Stop/review gate |
|---|---|---|
| **M13A** | Versioned job contracts, Redis/BullMQ wiring, separate worker bootstrap, bounded concurrency, config, health and disposable Redis fixtures | Independent architecture and Redis failure/security review; no destructive job activated |
| **M13B** | PostgreSQL pending-journal discovery, reconcile/enqueue, executor reuse, bounded retry/failure visibility | Crash/restart/duplicate/lost-ack review + guarded native tests |
| **M13C.1** | Persisted retention policy and administrator/operator authorization, defaults OFF/30 | Migration + authorization and disable-semantics review; no scheduler activation |
| **M13C.2** | Expiry discovery, system-actor acceptance, policy fencing, Restore race and approval preview | Independent destructive-core security review before automatic expiry activation |
| **M13D** | Bounded identity-aware scanner and durable report-only observations | Proof no automatic deletion/repair and no unsafe enumeration fallback |
| **M13E** | Cross-phase regression, operator runbook, hosted native CI, integrated independent review | Maintainer approval before commit/PR merge; no real-data deployment |

Each phase needs a separate approval to implement and commit. Keep changes reviewable, record exact test evidence, and stop after milestone reporting.

## 11. Explicit approvals still needed

1. The **proposed** 1–365-day configuration range, policy-change warnings and whether enable requires a preview/delay.
2. The admin-only HTTP policy endpoint vs operator CLI (or both); password reauthentication, authorization model and audit record.
3. Disabled/removed user policy for new automatic expiry acceptance (accepted old journals remain authoritative), including no admin bypass for media.
4. Exact system-actor transaction lock order, receipt schema reuse and policy-disable fencing. Must be reviewed **before code**; do not assume M12 owner-session acceptance can simply be reused.
5. Reconciliation/schedule intervals, concurrency and operational resource budgets; Redis version/persistence configuration.
6. Integrity report schema, retention, privacy and how to enumerate storage safely under the certified provider.
7. Availability/degradation behavior, alarming and operator recovery controls.
8. Whether any metadata updates for the UI need to occur in M13 (default: none; M14 owns EXIF and capture chronology).

## 12. Next action and safety boundary

**Next:** independent architecture/security review of this proposed M13 contract, then maintainer approval of unresolved policy and system-actor acceptance details. Do **not** authorize M13A implementation from this document alone. Once approved, create `feat/m13-background-maintenance` from verified `integration` (or the latest approved baseline) in a clean isolated worktree; do not alter Sahil's frontend branch.

Never run migrations on development data, touch `storage/originals/`, `storage/thumbnails/`, their markers, persistent Docker volume `saefr_photos_db_data`, `.env`, or production. No git branch changes, commits, pushes or merges without separate authorization. `main` remains unreleased.

## Sources and verification notes

- Repository: M12 merged code at `8cc3a9aa08ae784f294400260754e5573c6658b3`, `docs/decisions/0006-asset-lifecycle-and-deletion.md`, `docs/development/milestone-12-spec.md`, `server/src/assets/asset-deletion.executor.ts`, `asset-deletion.repository.ts`, `asset-deletion-acceptance.repository.ts`.
- BullMQ official docs (reviewed October 28, 2026): https://docs.bullmq.io/guide/job-schedulers/ ; https://docs.bullmq.io/guide/jobs/stalled ; https://docs.bullmq.io/guide/going-to-production ; https://docs.bullmq.io/guide/retrying-failing-jobs . Version-specific APIs must be reverified when choosing an exact dependency.
- This document specifies design intent and test gates; it does not claim implementation, runtime performance, or native verification for M13.
