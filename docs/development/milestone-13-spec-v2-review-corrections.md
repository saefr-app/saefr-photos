# Saefr Photos — Milestone 13: Background Jobs and Safe Maintenance

**Status:** REVISED PROPOSAL (v2) — incorporates Astra High independent architecture review of October 28, 2026 (**CONDITIONAL PASS:** H1, M1–M4, L1). **Not independently rechecked. Not implementation-authorized.** Approved product policy only: 30 days, configurable, automatic expiry OFF by default. Detailed retry/lock/storage/upgrade mechanisms below are proposed implementation contracts pending focused independent recheck and separate maintainer approval. **M13A may be considered separately only after its non-destructive foundation gate is accepted; M13B, M13C.1, M13C.2 and M13D remain individually gated.**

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
4. Restore and expiry must serialize safely; whichever **durably acknowledged** transaction commits first governs. If Restore wins, expiry must not accept. If expiry acceptance wins, Restore cannot resurrect. Revalidation after waits is mandatory. **Policy disable, retention extensions and the Trash/Restore transitions protecting expiry eligibility must commit with transaction-local `synchronous_commit=on`** even if a pooled PostgreSQL session inherits `off`; a success response must not precede the confirmed durable outcome. This assumes PostgreSQL WAL/fsync and actual storage durability are correctly configured; tests do not certify physical power loss.
5. Existing owners, restricted accounts, legacy NULL-owned assets, and admin privileges must never be translated into file deletion power via a queue payload. Background expiry needs narrowly scoped server authority, not a forged user session.
6. No database transactions held across filesystem I/O, Redis calls, sleeps, scans or streaming. No unbounded in-memory queue or table scans.
7. An existing accepted journal remains executable after the initiating user's session expires or is revoked, subject to its immutable authority and storage verification; new expiry acceptance is separately gated by server policy and account/state invariants.
8. No automatic unlink of unrecognized/orphan media, unknown temp files, or anything outside the exact accepted journal targets. Integrity scanners never mutate storage, DB asset rows, binding markers, or journal authority.
9. Redis job processing is **at least once**. Duplicate delivery, stale leases, missed schedules and worker restarts are expected and tested. PostgreSQL controls safety and recovery. A BullMQ job's `completed` state must never be presented as a completed deletion if the PostgreSQL receipt remains pending.
11. Restoring a PostgreSQL backup containing `auto_trash_expiry_enabled=true` must **not** by itself reactivate irreversible expiry. M13C.2 requires an operator-controlled, fail-closed restore/arming fence reviewed with the backup/recovery procedure. An unresolved/unknown recovery or policy state blocks new automatic acceptance. The mechanism and restart UX remain an explicit approval gate; no silent automatic re-enable after a restore.
12. Per-receipt journal claims are **not** a global resource limit. Bound worker dispatch plus any simultaneous API execution, maintain capacity accounting while provider calls are outstanding, and stop further destructive I/O when authorization/identity cannot be freshly verified. Termination cannot retroactively cancel issued syscalls.
10. No job may rewrite migration history or silently widen the verified Linux/ext4 support profile.

## 3. Proposed runtime topology

- `server/` remains a Node 24 + npm NestJS application; create independently runnable worker entrypoint (e.g. `server/src/worker/main.ts`) sharing narrowly defined application services but **not binding an HTTP listener**. Use separate runtime configuration and least-privilege execution identity where operationally possible.
- A Redis service with persistent data and secured network access; no direct internet exposure. Select and pin a currently supported BullMQ major/API in package-lock after compatibility review. Configure Redis persistence (AOF recommended as operational defense), bounded memory policy that never silently evicts queue state, health, shutdown and tested restart behavior. PostgreSQL reconciliation must work even if Redis loses all jobs.
- Start **one worker process** in alpha, with independently configurable **bounded per-category concurrency**, initial proposed worker destructive concurrency **1**. M12 executor currently caps active attempts at 2 **per API process**, not globally; journal claims constrain concurrent receipt mutation but do not cap aggregate I/O. Define and test an operator-configured deployment-wide budget for worker + API operations (including calls still draining after token expiry); do not silently claim a global cap merely from BullMQ or a DB lease. Any shared-capacity/fencing implementation must not hold PostgreSQL transactions or connections during filesystem I/O; decide the exact mechanism before M13B activation.
- Define job namespaces and versioned minimal schemas, e.g. `deletion.execute.v1` carrying only `asset_id` and optional non-authoritative diagnostics; `maintenance.discover-deletions.v1`; `trash.discover-expired.v1`; `integrity.scan.v1`. Job payloads must never contain raw paths, access tokens, user credentials, storage markers/handles, or trusted deletion targets.
- Queue-event listeners and scheduler lifecycle are non-authoritative; use current BullMQ **Job Schedulers** where supported. Do not use deprecated repeatable-job APIs or introduce an obsolete QueueScheduler by default. Scheduler execution timing is best effort, not a correctness clock. **A scheduler must not be the only mechanism that discovers pending journals or repairs the scheduler itself.**
- Worker may query database on each job to obtain committed authority and applicable policy. A durable PostgreSQL scan is necessary to recover missed enqueue operations. Redis deduplication/job IDs are an optimization, not correctness.

### Independent recovery control loop and scheduling (proposed defaults; finalize M13A gate)
- Implement a **worker-owned control loop outside BullMQ jobs**, started after validated startup and resumed on Redis reconnect, with an independently enforced periodic wakeup (proposed 60 seconds, bounded jitter). Its control task independently **(a) verifies/upserts expected BullMQ Job Schedulers, including while the worker remains alive, and (b) queries PostgreSQL for authoritative pending receipts**. The control loop also performs periodic DB reconciliation directly, not only by publishing a scheduler job. A missing/replaced Redis scheduler cannot turn off its own repair mechanism. On control-loop failure, record degraded state, retry with bounded backoff, and never start destructive work merely because Redis reports health.
- In a future multi-worker deployment, elect/lease one reconciliation coordinator using **short PostgreSQL transactions with database-clock expiration**, or prove an equally bounded duplicate-safe alternative. The elected coordinator may not hold a PostgreSQL connection or row lock across periodic sleeps, Redis calls or scans. Lost lease/failover and simultaneous control-loop starts require deterministic tests. This coordinator lease is operational, never deletion authority.
- **Fair scan contract:** query committed pending receipts in deterministic indexed order `requested_at ASC, asset_id ASC`, with `LIMIT` (proposed 100), a persisted or otherwise crash-safe per-pass continuation, and a **wrap to the beginning** after the final page. Do not use offset or an ever-increasing watermark without wrap. Advance past individual blocked/temporarily ineligible receipts while preserving their due-state and operator visibility; if the entire database/Redis service is unavailable, mark the pass incomplete and retry. Distinguish **completed scan** from **interrupted scan**. Every eligible pending row must be revisited within a bounded number of successful passes, even if oldest receipts fail forever. A new pass considers changed/inserted rows; never equate a scanning cursor with a client sync token.
- Guarantee cursor progression and recovery after partial page enqueues, lost Redis acknowledgments, worker restart and re-election; a positive enqueue acknowledgement is not a deletion acknowledgement. Persist only narrow coordination/retry metadata in PostgreSQL, **not** a second general-purpose job queue. Demonstrate coverage with more rows than multiple page budgets and failures on both sides of scan-cycle wraparound.
- The proposed control-loop reconciliation tick is every **60 seconds**, with bounded page size **100** and per-cycle work/time caps. Neither rate nor exact budget is yet approved. No reliance on `OFFSET` over a changing large table.
- Trash-expiry discovery tick every **15 minutes** when enabled; repeat-safe, owner/state-filtered SQL using database UTC time. Disabling must stop **new acceptances**, even if delayed jobs remain queued.
- Integrity reporting manually invoked initially, optionally scheduled weekly only after read/IO budgets, output retention and visibility are approved.
- At startup, after reconnect, **and while continuously connected**, verify scheduler presence and resume authoritative PostgreSQL reconciliation through the independent control loop. Detect an interrupted scan, avoid false success, and log bounded degraded state rather than looping aggressively. If the queue was wiped, re-create scheduler configuration and reconstruct execution episodes from PostgreSQL; Redis job metadata is never the sole recovery record.
- Add indexes needed for bounded pending/expiry scanning via immutable versioned migrations. Confirm query plans on representative volumes; avoid full-table locks.

## 4. M13B — Automatic accepted-deletion recovery

### Discovery and durable execution episodes
- Query **only committed**, `completed_at IS NULL` `asset_deletion` receipts. Use deterministic indexed batches and fair scan/wraparound as in §3. Existing pending receipts already lost their asset rows, so they are not retried by rediscovering Trash.
- Enqueue a hint by asset ID, not an execution token or path. Duplicate enqueues and lost enqueue acknowledgments must be harmless. Periodic **independent** PostgreSQL reconciliation fills gaps after Redis data loss or outages.
- **Episode lifecycle:** maintain narrow durable per-receipt retry coordination (e.g. a migration-versioned `maintenance_retry_state` keyed by receipt ID, **not** a second job queue) recording a monotonically incremented episode/generation, last attempted/next eligible database times, bounded retry counters, and only allowlisted failure categories. The exact schema and indexing need M13B review; original M12 journal targets, authority and public HTTP DTO remain unchanged.
- Assign a BullMQ job ID incorporating the receipt ID **and persisted episode number**; a stable asset-only ID is forbidden while completed/failed jobs may be retained. Reconciliation first checks durable eligibility and current receipt, then creates or confirms an episode with short DB transactions. Duplicates for an **active** episode should deduplicate; a new eligible episode must use a distinct ID even if an older completed/failed job record persists. If Redis loses an active episode, independently detect its missing/stale delivery and safely schedule a later episode after a bounded timeout; do not leak unbounded IDs.
- Queue job completion while PostgreSQL is still `pending` must schedule a future due episode (or persist a defined blocked state), **never** mark the receipt complete. Exhausted immediate BullMQ attempts transition to a **bounded low-frequency cooling/retry regime** and durable operator-visible alert; they do not permanently disable reconciliation. Retain only bounded completed/failed job records by count/age, with explicit policies tested against duplicate suppression and Redis memory bounds. Never generate fresh episodes on every scan tick without durable `next_eligible_at`/cooldown.
- A permanently stalled or repeatedly unavailable receipt remains **pending** and visible, never silently marked complete, purged from PostgreSQL, or starved forever behind earlier failing receipts.

### Worker processing
1. Read committed journal and current status. If missing/inconsistent, report without touching files. If already completed, stop idempotently.
2. Use the existing journal-backed `AssetDeletionExecutor` and its 60-second claim/token, expiry/time, immutable authority, verified storage binding and exact target validation. Do **not** call owner HTTP retry method with fake credentials.
3. Respect the executor's active slots and request/deadline accounting; design separate worker invocation budgets if required, with explicit review before altering executor behavior.
4. When another claimant holds a live claim, defer with bounded retry; never steal or issue filesystem operations on a stale token. If a syscall remains outstanding after token expiry, preserve repeat-safe exact-target semantics and drain active calls before releasing process resources.
5. The current executor returns coarse `completed | pending | missing | unavailable` results. **Do not infer a precise transient/permanent cause from `pending` or `unavailable`.** If M13 needs finer control, add a narrow internal allowlisted outcome classification after independent executor-contract review, preserving M12 public responses and masking infrastructure details. A queue `completed` state is not evidence of completed deletion.
6. On transient outages, use bounded exponential backoff with jitter and a finite attempt ceiling **per persisted episode**, then durable operator-visible cooling state with low-frequency continued PostgreSQL reconciliation. No tight retry loops, unbounded Redis growth, repeated per-tick episode creation, or indefinite job-ID suppression.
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
- Default retention **30 days**; operator-configurable whole days. **Automatic expiry OFF by default** for new installs/upgrades. Ordinary worker restarts may use an approved persisted enabled policy **only through the reviewed runtime arming/restore fence**; restoring a backup with enabled policy cannot implicitly arm execution. The precise arming mechanism and restart experience are pending maintainer approval before M13C.2.
- Recommend initial validated range **1–365 days**; this numeric range is a proposal, not yet an approved policy decision. No zero-day implicit immediate deletion. Policy changes must never retroactively bypass locked current-state revalidation.
- Initially server-wide policy only, not per-user/album. Document which admin role may change it and a clear permanent-deletion warning.
- Manual M12 Trash/Restore and explicit permanent deletion must work when auto expiry is disabled.

### Proposed durable policy table
- Introduce `maintenance_policy` with one authoritative server configuration (`auto_trash_expiry_enabled=false`, `trash_retention_days=30`, monotonic revision, updated UTC timestamp, updater audit identity where applicable). Ensure compatible immutable migration history and exact schema readiness. Treat policy as DB authority, not an `ENV` default that could silently activate by setting a variable.
- **Durable policy writes (H1):** in the **actual PostgreSQL transaction**, issue `SET LOCAL synchronous_commit TO on` before changing enabled state or retention, require successful COMMIT before returning success, and independently confirm the exact intended revision/tuple after lost/uncertain COMMIT acknowledgement. If confirmation is not possible, respond with a sanitized **unknown outcome**, never a definitive success/failure; operator must read current policy before retrying. Do not silently overwrite a concurrent revision. Test inherited `synchronous_commit=off`, setting failures, lost acknowledgements, and crash timing under stated WAL/fsync assumptions. Disabling and lengthening retention protect against irreversible acceptance; shortening/re-enabling demands explicit warning and its own durable revision.
- **Durable lifecycle transitions (H1):** before activating expiry, modify and independently review the existing M12 `AssetsRepository.transition()` transaction so **both Trash and Restore** perform `SET LOCAL synchronous_commit TO on` within the transaction. Retain owner/session/asset-ID locking, strong lifecycle versions, empty-body semantics, unknown-COMMIT conservative response and accurate post-commit state discovery. Any uncertain Restore acknowledgement must not be assumed rolled back; read current state/version using a separate request or safe positive confirmation. A successful Restore is not acknowledged until its durability requirement is met. This is a scoped M13C prerequisite, not a reason to rewrite unrelated M12 history.
- An explicit admin-only API/CLI for reading and changing policy is allowed **only with approved authorization contract**: valid current admin session, exact Origin/CSRF if HTTP, current-password reauthentication, **current session row lock and expiry revalidation after waits**, strict validation, safe responses, conditional policy revision and auditable change. The existing `UsersService.reauthenticate()` validates an account but **does not itself lock/revalidate the session**; it is insufficient by itself. CLI vs HTTP remains an explicit maintainer choice; never expose a generic scheduler control endpoint by accident.
- **Critical disable semantics:** after a **durably successful** disable transaction, no later new expiry acceptance may commit. Acceptance and disable transactions must coordinate on the **same policy-row lock held until COMMIT** and recheck enabled/retention/revision after waits. Existing accepted journal authority remains executable; disabling cannot undo it. The service must not claim this guarantee when disable COMMIT is unknown/unconfirmed. If restored policy/arming state is unknown, no new acceptance may start.
- **Backup restoration fence:** any restore must stop and fence every process able to accept or execute deletion, reconcile DB and storage binding/receipts, and require explicit operator review/re-arming of automatic expiry. A restored enabled DB flag **alone** never reactivates new automatic acceptances. Define/test the exact independently controlled arming state before C.2; don't rely only on a flag restored from the same backup.

### Exact lock/order proposal — must pass independent deadlock review (M1)
All transactions acquire rows in consistent order, never lock `maintenance_policy` before a user row when they may later need that user. Use `READ COMMITTED` and re-evaluate database-clock eligibility/expiry **after lock waits**. `SET LOCAL synchronous_commit TO on` precedes relevant writes. Only lock rows required for the operation; do not hold a transaction through external I/O.

| Transaction | Lock order / final checks |
|---|---|
| M12 manual Trash/Restore | **Owner user `FOR UPDATE` → current session `FOR UPDATE` → per-asset ID advisory lock → owned asset `FOR UPDATE`**; recheck session expiry, role/restriction and ETag. Add durable acknowledgment for both transitions before enabling expiry. |
| M12 manual permanent-delete acceptance | **Owner user → session → asset-ID advisory lock → owned asset → `storage_binding` `FOR SHARE`**, recheck actor expiry and exact verified anchor; keep existing journal atomicity. |
| M13 background expiry | **Target owner user `FOR UPDATE` → policy singleton `FOR UPDATE` → asset-ID advisory lock → owned asset `FOR UPDATE` → `storage_binding` `FOR SHARE`**. No fabricated HTTP session; verify runtime restore/arming fence and approved owner eligibility. Keep policy lock until the journal/row-removal transaction commits; revalidate enabled/revision/retention/`trashed_at`/lifecycle version after waits. |
| M13 policy edit via HTTP | **Administrator user `FOR UPDATE` → current admin session `FOR UPDATE` → policy singleton `FOR UPDATE`**. After waits validate current admin role/status/password-change requirement, current-password reauth, current session validity/expiry, requested policy revision. Never then lock another owner's row in that transaction. |
| Existing account disable | Preserve existing **global admin-disable advisory lock → acting admin user → target user**, followed by session invalidation. Do not make policy mutations acquire the global admin-disable lock after an owner/policy lock; audit all cross-path interactions. |

For new automatic expiry eligibility, **propose fail-closed skipping disabled, removed, password-change-required or NULL-owned/quarantined accounts**, with skip reasons observable only to operators. Existing accepted journals remain executable after account disable. This is a **policy proposal requiring maintainer approval** before M13C.2. Never treat admin status as permission to bypass media ownership.

**Required concurrency proof:** controlled wait-graph tests for policy edit vs expiry on an admin-owned photo; account disable vs expiry; Restore → Trash again vs stale expiry candidate; manual acceptance vs expiry; policy disable waiting for an in-flight acceptance; storage-anchor preflight and lock waits. Show no cycle and which durable COMMIT wins. If the proposed order cannot be demonstrated safe, revise it before implementation.

### Expiry acceptance atomicity
1. The scheduler finds candidates with `trashed_at <= PostgreSQL_clock - retention_interval`; this read is non-authoritative.
2. An internal expiry service uses the **exact lock order above** and rechecks persisted policy, runtime restoration/arming state, eligible active owner, asset ownership, exact `trashed_at`, lifecycle version, and current database UTC time **after every relevant wait**. It never impersonates a human session.
3. It verifies storage binding before new irreversible acceptance, revalidates the same binding tuple under the in-transaction anchor lock, and retains transaction-local `synchronous_commit=on` and uncertain-COMMIT **positive journal confirmation**.
4. Only then atomically retire the asset row and create the same immutable `asset_deletion` journal. Enqueue is subsequent/best effort; reconciliation ensures no committed intent is lost if the process dies between commit and enqueue.
5. Worker performs exactly the M12 journal-backed deletion. If eligibility is no longer true, skip without touching files.

**Do not simply invoke `DELETE /assets/:id` from the worker**. That endpoint requires owner session/CSRF and is intentionally not a system actor. The internal expiry acceptance path needs an independent security review, including lock-order/deadlock analysis against Restore, upload, manual acceptance, disabling a user, and policy toggles. A speculative scan must never defeat a Restore that committed first.

### Operational interpretation
- Expiry age derives from `trashed_at`, **not** `created_at`, EXIF capture time or last-upload time.
- A `Restore` that is durably acknowledged before expiry acceptance must prevent acceptance on the old candidate; `Restore → Trash again` produces a **new** `trashed_at` and lifecycle version and must not be deleted by a stale candidate. Expiry already accepted into the committed journal cannot be undone by policy disable or Restore.
- Use PostgreSQL UTC wall clock for comparison, not worker machine clock.
- Policy edits apply to future acceptances. A shorter period may make existing Trash eligible after activation; warn and consider separate preview/count-before-enable. Pausing expiry must not attempt to reverse already committed journals.
- Only owner-visible Trash operations remain available until acceptance. After acceptance, asset is gone and deletion receipt is the status surface.
- Define and test no-expiry behavior for NULL-owned/quarantined rows, account-disabled edge cases and any future preservation holds; M13 must not invent sharing or family preservation semantics.

## 6. M13D — Integrity and orphan reporting (never cleanup)

- **Provider capability (M4):** the current M12 `StorageProvider` does **not** implement enumeration. Add a separately reviewed, strictly read-only, descriptor-bound **nonrecursive** enumeration capability for the certified storage profile. Use open directory descriptors / bounded incremental iteration; never materialize an entire directory through repeated whole-directory `readdir()` or use arbitrary configured path traversal. No ambient path, symlink-following, unsupported-filesystem, or raw `fs.readdir()` fallback to bypass provider verification. If the safe capability cannot be implemented, mark the scan **unsupported/incomplete**, not passed.
- Inventory must use finite per-tick entry/byte/time/IO budgets, bounded memory and scan-continuation metadata. On interruption, unsupported platform, namespace churn, binding loss or inability to prove a complete pass, record `incomplete`/`interrupted` with reason and progress; **never present a partial pass as a complete inventory**. For changing directories, prove eventual coverage in a stable follow-up cycle; validate descriptor identity at use and refuse unexpected symlinks, mount changes and target substitutions.
- Compare all committed asset rows **including legacy NULL-owned/quarantined rows**, pending/completed deletion journals, recognized originals/thumbnails and process-local uncertain-upload limitations. Categories are **missing expected media**, **suspected unreferenced canonical-looking media**, **suspected staging/upload residue**, **pending/mismatched journal**, **invalid layout**, and **binding unavailable**. Age and repeated sightings **cannot prove** an unreferenced file is disposable: an arbitrarily delayed or uncertain upload may have live publication ownership known only in the original process. Do not label any file a proven orphan based only on observations.
- A scanner finding is **not** authority to delete, reattach, regenerate, repair or reassign media. Reports should be bounded, durable with revision and scan timestamp, sanitized (IDs, categories, counts, safe relative labels only when permitted) and protected from ordinary users. Do not log full filenames or host paths by default.
- Prevent unbounded memory, full namespace locks or excessive IO; use rate limits, pagination, cancellation, backpressure and one active scan per storage profile.
- Define a bounded durable reporting/retention budget, operator-only access and sanitization **before M13D**; the numeric TTL, maximum rows and export permissions remain approval points. No general admin dashboard is required for alpha. Never infer repair authority from an inventory result.

## 7. Observability and failure classes

Emit structured **allowlisted** events, no raw DB/Redis errors, media paths or tokens. Suggested fields: job class, short safe status category, receipt UUID only when protected, attempt count, duration, queue age, scan cycle, storage ready/degraded flag, bounded backlog counts. Operator-only visibility for pending/failed receipts and worker heartbeat/last successful reconciliation.

| Failure | Required behavior |
|---|---|
| Redis disconnected, memory eviction, stale jobs | Stop/retry delivery safely; independent control loop restores schedulers and rescans PostgreSQL, including without worker restart |
| Worker crash during unlink | Journal pending until executor confirms; restart retries exact targets |
| PostgreSQL outage or uncertain commit | No unverified deletion; positive journal confirmation before execution |
| Storage identity mismatch/unmounted role | Fail closed, keep pending, alert; never rebind automatically |
| Restore/expiry concurrent | One committed winner; no restored asset deleted by new expiry acceptance |
| Policy disabled while scan enqueues | Hold policy lock through acceptance COMMIT; a durably confirmed disable prevents subsequent new acceptance; ambiguous disable returns unknown outcome |
| Completed receipt with queued retry | No-op against filesystem |
| BullMQ stalled/double-dispatched | M12 claims, fresh verification and exact-target repeat safety protect authority |
| Worker SIGTERM with outstanding syscall | Stop new work; retain occupied slot until I/O drains; forced stop leaves pending, no false completion |
| Disk full/permission denied | Pending with diagnostic; no broad cleanup or retry storm |
| Reported orphan | Report only; zero unlink/rename/repair |

## 8. Migration / config / operator rules

- Create new versioned M13 migrations and exact inspector; **never edit** M8/M10/M11/M12 historical migrations/inspectors or auto-apply migrations at API/worker startup.
- **Compatibility/upgrade (L1):** existing M12 binaries cannot simply coexist with an M13-migrated database because startup validates exact migration history. Document and test a coordinated, fenced order: stop relevant writers/worker executors, back up PostgreSQL/media/binding metadata and rehearsal evidence, deploy compatible API+worker binaries, apply the **explicit** M13 migration with approved CLI, verify exact M13 schema and adopted storage, then enable only permitted non-destructive services; independently rearm expiry after the restoration/upgrade gate. No silent mixed M12/M13 rolling deploy, automatic migration, downgrade or resumption of background deletion. Preserve historical inspectors/report evidence unchanged.
- Worker startup must reject incompatible history, missing/mismatched storage adoption for destructive jobs, invalid queue config and unsupported native runtime. Metadata/reporting may degrade only as explicitly reviewed; never silently fall back to unsafe path-based deletion.
- New installs require explicit supported storage provisioning/adoption and operator bootstrap; never auto-provision/adopt to satisfy a job.
- Provide documented Redis password/network policy, persistence/restart/backup approach, noeviction choice (or equivalent non-loss semantics), graceful shutdown, and warnings for Redis data loss. PostgreSQL recovery must reconcile with Redis only after storage binding/restore is re-established and workers properly fenced.
- Existing development DB and real `storage/` stay untouched; any real-data migration/adoption is a later separately approved gate.
- Do not promise hardware power-loss durability based only on process-kill tests.

## 9. Verification matrix and release criteria

**Unit/contract:** job payload validation, policy defaults and range, disabled behavior, retry **episode generation**, bounded job retention, backoff bounds/jitter, cursor wraparound, scheduler existence checks, dedupe, queue failure mapping, logs sanitization, scanner report-only/incomplete guardrails.

**PostgreSQL integration:** fresh/M12 upgrades with exact inspector/history and no mixed-version operation, index/query plans, active/trashed/journal states, multi-worker claim races, account restrictions and disabled users, policy disable/extension/re-enable **durable** transitions and Trash/Restore `synchronous_commit=on` under inherited `off`, unknown COMMIT plus positive confirmation, Restore→Trash-again vs stale candidate, deterministic admin-policy/account-disable/expiry wait graph, no transaction held across IO. Distinguish simulated lost ack and process crash from actual power-loss evidence.

**Redis/BullMQ integration:** two workers processing duplicates, lost enqueue acknowledgement, **scheduler deletion while worker remains connected**, Redis restart with empty queue, stalled/failed/completed **retained job IDs**, repair of missing schedules by non-scheduler control loop, independent PostgreSQL reconcile with **more rows than a scan budget across wraparound**, forever-failing early row fairness, lost/replayed episode acknowledgements, bounded Redis retention/retry outage, worker + API concurrent execution/expired lease with outstanding syscall, shutdown while syscall drains, no completed-journal relink.

**Real-socket HTTP:** admin policy authorization if endpoint added (CSRF, Origin, current password, 401/403, session revocation), existing Trash/Restore/receipt contracts unchanged, no public diagnostics.

**Native Linux/ext4 on disposable hosted environment:** provider binding refusal after swapped mount, partial original-only removal, process kill at acceptance/unlink/completion boundaries, exact retry and disappearance checks; scanner descriptor-bound enumeration, interrupted passes, symlinks, namespace churn and **uncertain upload residue not classified as safely disposable**; cleanup of ephemeral PostgreSQL, Redis and ext4 fixtures. No real photos, persistent DB, real mounts or privileged local formatting.

**Acceptance outcomes:**
1. With default policy disabled, leaving a Trash asset beyond 30 days causes **zero new accepted deletions**, across restart and queued stale jobs.
2. When explicitly enabled and **reviewed restore/arming fence satisfied**, eligible Trash assets are accepted only under fresh policy/state/storage checks; **durably acknowledged Restore wins** when committed first, including Restore→Trash again and cached stale candidates.
3. A journal accepted before Redis failure completes after restart/reconciliation, or remains visibly pending on a persistent unavailable/mismatched storage condition.
4. Every reported completion corresponds to a verified M12 journal and provider durability checks.
5. Unrecognized files are never automatically unlinked; scanning is strictly read-only.
6. Simultaneous worker instances cannot violate authority, alter wrong-owner files, or leave false completion.
7. Protected logs never expose secrets or physical paths; jobs are resource bounded and safely stoppable.
8. Local `build`, `typecheck`, `lint`, `test`, `test:e2e`, `test:integration`, `test:runtime-smoke`, applicable migrations and hosted native tests pass with exact counts. Explicitly label NOT RUN; do not invent certification.
9. Disabling or extending retention with confirmed durable COMMIT prevents acceptance that would violate the new policy; inherited async commit, lost ack and database crash uncertainty fail closed without false success.
10. Redis scheduler disappearance with a still-running worker is repaired; repeated complete scans visit all eligible receipts despite a perpetually failing oldest row and deleted/retained BullMQ job IDs.
11. Restoring a backup containing an enabled policy does not resume expiry until a separate documented operator recovery/arming gate succeeds.
12. Scanner interruption/churn/unsupported enumeration reports incomplete and never declares a suspected unreferenced object safe to delete.

## 10. Proposed reviewable implementation phases

| Phase | Deliverable | Stop/review gate |
|---|---|---|
| **M13A** | Versioned job contracts, Redis/BullMQ wiring, separate worker bootstrap, **independent control-loop/scheduler repair skeleton**, bounded concurrency, config, health and disposable Redis fixtures | Approve loop ownership/lease, Redis disconnect/recovery behavior, runtime budget and shutdown contract; **no destructive job activated**, no expiry enabled |
| **M13B** | PostgreSQL pending-journal discovery, **fair wraparound + persisted retry episodes**, reconcile/enqueue, executor reuse, bounded retry/failure visibility | Approve retry state schema, retained job-ID strategy and global resource budget; crash/restart/duplicate/lost-ack review + guarded native tests |
| **M13C.1** | Persisted retention policy and administrator/operator authorization, **durable policy writes plus M12 lifecycle-transition durability hardening**, defaults OFF/30 | Migration + auth/session/unknown-COMMIT and inherited-async setting review; no scheduler activation |
| **M13C.2** | Expiry discovery, system-actor acceptance, **exact locks, account eligibility, restore/arming fence**, policy disable fencing, Restore race, approval preview | Independent transaction wait-graph/backup restore/destructive-core security review **before** automatic expiry activation |
| **M13D** | Bounded descriptor-bound provider enumeration, complete/incomplete scan accounting and durable **suspected** findings | Proof no automatic deletion/repair, unsafe enumeration fallback or false orphan certification |
| **M13E** | Cross-phase regression, operator runbook, hosted native CI, integrated independent review | Maintainer approval before commit/PR merge; no real-data deployment |

Each phase needs a separate approval to implement and commit. Keep changes reviewable, record exact test evidence, and stop after milestone reporting.

## 11. Explicit approvals still needed

Astra review status: **CONDITIONAL PASS**, no CRITICAL issues. Its H1 durability, M1 lock/account eligibility, M2 independent loop + scanner fairness, M3 retry episodes/job ID retention, M4 read-only scanner contract and L1 upgrade coordination are **incorporated as proposed contracts above** but are **not independently rechecked**. Do not treat them as accepted implementation or tested code.

1. The **proposed** 1–365-day configuration range, policy-change warnings and whether enable requires a preview/delay.
2. The admin-only HTTP policy endpoint vs operator CLI (or both); password reauthentication, authorization model and audit record.
3. Disabled/removed user policy for new automatic expiry acceptance (accepted old journals remain authoritative), including no admin bypass for media.
4. Exact system-actor lock-order **proposal** in §5, receipt schema reuse, disabled/restricted owner eligibility and policy-disable fencing. Require independent wait-graph review **before C.2 code**; do not assume M12 owner-session acceptance can simply be reused.
5. Reconciliation/schedule intervals, control-loop leader/lease behavior, per-cycle completeness, worker/API shared capacity, retry/cooldown/episode limits and Redis retention/persistence configuration. M13A approves only its **non-destructive skeleton**; M13B approval owns actual execution budgets.
6. Integrity report schema, retention, privacy, exact bounded provider enumerator and operator visibility; required before M13D.
7. Availability/degradation behavior, alerting, operator recovery controls and **the external restoration/arming mechanism** that prevents restoring an old enabled policy from starting deletion; required before C.2.
8. Whether any metadata updates for the UI need to occur in M13 (default: none; M14 owns EXIF and capture chronology).

## 12. Next action and safety boundary

**Next:** request a **focused read-only Astra High recheck of H1/M1–M4/L1 corrections**, especially lifecycle/policy durability, lock order vs M12, loop recovery, job episodes, restoration fence, and scanner limits. The revisions are design proposals only. After review, the maintainer may **separately approve M13A** once independent-loop ownership, Redis failure/connection behavior, resource limits and shutdown are settled. **Do not authorize M13B, C.1, C.2, D or automatic expiry** from this document alone. Once approved, create `feat/m13-background-maintenance` from verified `integration` (or the latest approved baseline) in a clean isolated worktree; do not alter Sahil's frontend branch.

Never run migrations on development data, touch `storage/originals/`, `storage/thumbnails/`, their markers, persistent Docker volume `saefr_photos_db_data`, `.env`, or production. No git branch changes, commits, pushes or merges without separate authorization. `main` remains unreleased.

## Sources and verification notes

- Repository: M12 merged code at `8cc3a9aa08ae784f294400260754e5573c6658b3`, `docs/decisions/0006-asset-lifecycle-and-deletion.md`, `docs/development/milestone-12-spec.md`, `server/src/assets/asset-deletion.executor.ts`, `asset-deletion.repository.ts`, `asset-deletion-acceptance.repository.ts`.
- BullMQ official docs (reviewed October 28, 2026): https://docs.bullmq.io/guide/job-schedulers/ ; https://docs.bullmq.io/guide/jobs/stalled ; https://docs.bullmq.io/guide/going-to-production ; https://docs.bullmq.io/guide/retrying-failing-jobs ; https://docs.bullmq.io/guide/jobs/job-ids ; https://docs.bullmq.io/guide/workers/graceful-shutdown ; PostgreSQL 18: https://www.postgresql.org/docs/18/runtime-config-wal.html . Version-specific APIs must be reverified when choosing an exact dependency.
- This document specifies design intent and test gates; it does not claim implementation, runtime performance, or native verification for M13.

## Appendix A. Review-correction traceability (v2, October 28, 2026)

| Astra finding | Proposed specification correction | Required next gate |
|---|---|---|
| H1 HIGH: policy/Restore durability | §2(4), §5: `SET LOCAL synchronous_commit TO on` for durable policy edits, retention extension, Trash/Restore; uncertain COMMIT confirmation; inherited-async tests | M13C.1 review + M13C.2 activation review |
| M1 MEDIUM: lock order / owner eligibility | §5 exact lock-order table, session revalidation, disabled/forced-change/NULL-owner fail-closed proposal | Independent wait graph + explicit maintainer decision before C.2 |
| M2 MEDIUM: self-healing schedulers / cursors | §3 independent worker control loop, scheduler verification, PostgreSQL lease/leader, bounded page wraparound | M13A loop design then M13B liveness tests |
| M3 MEDIUM: retained job IDs / retry exhaustion | §4 persisted episode IDs, bounded retention, due/cooling state, coarse outcome caveat | M13B schema/budget approval |
| M4 MEDIUM: scanner safety | §6 descriptor-bound incremental enumeration, incomplete scans, suspected residue only | M13D provider contract review |
| L1 LOW: stale docs/mixed-version upgrade | §§8–9 explicit schema/API/worker upgrade fencing, separate stale M12 docs update | M13 migration/operator review; docs-only cleanup |

**Review honesty:** This is a revision of a proposed contract, not proof these mechanisms are correct. None of the M13 code, migrations, tests, schedules, workers or new destructive operations has been implemented or validated by producing this file.
