# Step 1 QA readiness report — `v0.1.0-alpha`

- **Status:** QA and manual browser smoke test passed; awaiting review/commit approval (changes uncommitted)
- **Branch and base commit:** Detached `HEAD` at `957514b` (`Merge pull request #42 from saefr-app/fix/gallery-upload-ui-bugs`), the current `origin/integration` tip. The local `integration` ref is stale at `270fb6b`. The checkout was already detached before this audit; no branch switch, merge, push or tag was performed.
- **Date:** 2026-12-12
- **Scope:** Step 1 full end-to-end QA, followed by post-audit, user-requested text-brand UI polish. No milestone-document deletion, no production `docker-compose.yml` or packaging changes.

## Goal and acceptance criteria

Audit the five alpha subsystems (auth/owner isolation, upload/storage/worker, Trash lifecycle, timeline/layout/lightbox, UI states/responsiveness), fix confirmed P0/P1 defects with minimal edits, add critical regression tests, and re-run every verification gate until green.

Acceptance checklist:

- [x] Every pre-existing gate executed and recorded with real counts.
- [x] Security review of cookie auth, CSRF/Origin enforcement and owner scoping.
- [x] Upload, metadata worker and failure-path review.
- [x] Trash/Undo/Restore/permanent-delete review.
- [x] Timeline/grouping/layout/lightbox review.
- [x] Theme, empty/loading/error states and responsive markup review.
- [x] No confirmed P0 or P1 defect found.
- [x] Two zero-risk confirmed P2 UI defects fixed with regression tests.
- [x] Full suite re-run after the changes.
- [x] `git status` / `git diff --stat` reviewed; no debug or temp files added.
- [x] Manual browser smoke test completed by the maintainer against the disposable QA stack (all steps passed).
- [ ] Maintainer approval to commit.

## Changed files

| Path | Change | Reason |
| --- | --- | --- |
| `web/src/lib/gallery/gallery.svelte.ts` | `removeItem` decrements the cached server total, clamped at zero | Trashing/removing a photo from the viewer left the “N memories captured” caption stale until the next refresh |
| `web/src/lib/trash/trash.svelte.ts` | Same decrement for Trash rows | Restore/permanent delete from the viewer could show “1 item in Trash” beside the “Trash is empty” state |
| `web/src/lib/gallery/gallery.svelte.test.ts` | 3 regression tests | Total decrement, repeat-removal idempotency and non-negative clamp |
| `web/src/lib/trash/trash.svelte.test.ts` | New store test file, 3 tests | Same guarantees for Trash |
| `web/src/lib/api/assets.ts` | Corrected stale comment | Comment claimed no Trash-original route while `assetTrashOriginalPath` exists and is used by the viewer |
| `web/src/routes/(app)/photos/+page.svelte` | Corrected stale JSDoc | Comment above `updatePinnedGroup` described focus restoration instead of pinned-label tracking |
| `web/src/lib/components/SessionGate.svelte` | `replaceState: true` → `replace: true` in `goto` | SvelteKit 3 prints a `goto_replace_state_deprecated` console warning |
| `web/src/routes/(app)/settings/sessions/+page.svelte` | Same deprecation fix | Redirect to Security settings |
| `web/src/routes/(auth)/change-password/+page.svelte` | Same deprecation fix | Redirect to Login after password change |
| `docs/architecture.md` | Corrected one sentence | Documented Trash originals as non-existent while the owner-scoped route is implemented |

## Verification results (evidence, not estimates)

All commands were run in the worktree. Integration, migrations and Redis suites used disposable tmpfs containers (`saefr-m7-test-*`, `saefr-m13a-redis-*`) that removed themselves. The existing `saefr-photos-db` / `saefr-photos-redis` development containers and `storage/` were never touched.

### Before changes (baseline)

| Gate | Command | Outcome | Count / time |
| --- | --- | --- | --- |
| Backend build | `cd server && npm run build` | PASS | 6.97 s |
| Backend typecheck | `npm run typecheck` | PASS | 9.93 s |
| Backend lint | `npm run lint` | PASS | 1.74 s |
| Backend unit | `npm test` | PASS | 41 files / 450 tests, 12.74 s |
| Backend E2E | `npm run test:e2e` | PASS | 8 files / 61 tests, 8.31 s |
| Migrations | `npm run test:migrations` | PASS | 1 file / 119 tests, 37.01 s |
| PostgreSQL integration | `npm run test:integration` | PASS | 22 passed + 1 skipped files; 496 passed + 6 skipped tests; 231.38 s elapsed |
| Redis/BullMQ integration | `npm run test:redis` | PASS | 5 files / 51 tests; 160.21 s elapsed |
| Frontend check | `cd web && npm run check` | PASS | 0 errors, 0 warnings, 9.33 s |
| Frontend unit | `npm test` | PASS | 40 files / 286 tests, 19.16 s |
| Frontend build | `npm run build` | PASS | 8.53 s |

### After changes

| Gate | Command | Outcome | Count / time |
| --- | --- | --- | --- |
| Backend build | `cd server && npm run build` | PASS | duration not reported by Nest |
| Backend typecheck | `npm run typecheck` | PASS | no diagnostics |
| Backend lint | `npm run lint` | PASS | no diagnostics |
| Backend unit | `npm test` | PASS | 41 files / 450 tests, 25.74 s |
| Backend E2E | `npm run test:e2e` | PASS | 8 files / 61 tests, 18.38 s |
| Migrations | `npm run test:migrations` | PASS | 1 file / 119 tests, 30.64 s |
| PostgreSQL integration | `npm run test:integration` | PASS | 22 passed + 1 skipped files; 496 passed + 6 skipped tests; 160.66 s |
| Redis/BullMQ integration (first run) | `npm run test:redis` | **FAIL** | 3 timing-sensitive tests in `test/worker.redis-spec.ts`; 4/5 files, 48/51 tests, 147.97 s |
| Redis/BullMQ integration (isolated rerun) | `npm run test:redis` | PASS | 5/5 files, 51/51 tests, 131.18 s |
| Frontend check | `cd web && npm run check` | PASS | 0 errors, 0 warnings |
| Frontend unit | `npm test` | PASS | 41 files / 292 tests, 28.90 s |
| Frontend build | `npm run build` | PASS | production static build written |

The only skipped integration file remains `server/test/storage-native-http.integration-spec.ts` (`describe.skipIf(!nativeFixture)`); it needs the native ext4 fixture.

The Redis suite’s first post-change run failed three scheduler/shutdown timing assertions under host memory pressure (load average ≈ 3.4, swap near full). An isolated rerun passed 51/51 with no code change. This is recorded as a test-reliability risk, not a product failure.

## Findings

### P0 — release blockers

None found.

### P1 — high

None found.

Reviewed and found defensive: default-deny auth guard with per-request actor, `Origin` + CSRF token checks on every non-GET/HEAD API route, owner-scoped SQL for metadata/media/trash/deletion reads, path validation and `O_NOFOLLOW` storage reads, upload byte limits enforced twice, Sharp pixel/page limits, journal-gated permanent deletion, and lifecycle ETag concurrency checks.

### P2 — polish / low risk

| # | Finding | Path | Root cause | Status |
| --- | --- | --- | --- | --- |
| 1 | Gallery/Trash captions stayed stale after an in-place removal from the viewer | `web/src/lib/gallery/gallery.svelte.ts`, `web/src/lib/trash/trash.svelte.ts` | `removeItem` filtered `items` but never decremented the cached server `total` | **Fixed** + tests |
| 2 | Misleading comment claimed no Trash-original route | `web/src/lib/api/assets.ts` | Comment predates the implemented `/assets/trash/:id/original` route used by `PhotoViewer` | **Fixed** |
| 3 | Misleading JSDoc above `updatePinnedGroup` | `web/src/routes/(app)/photos/+page.svelte` | Copy-pasted focus-restoration comment | **Fixed** |
| 4 | Architecture doc claimed no Trash-original route | `docs/architecture.md` | Doc drift from implemented controller/service | **Fixed** |
| 5 | Redis worker tests are timing-sensitive under load | `server/test/worker.redis-spec.ts` | Scheduler/shutdown timing assertions depend on host scheduling | **Open** — isolated rerun green; consider bounded `waitFor` polling in a later test-hardening task |
| 6 | Post-upload follow-up refresh timers keep running after leaving Photos | `web/src/lib/gallery/gallery.svelte.ts` (`refreshAfterUploadsSettled`) | Module-level timers at 1.2 s / 3.5 s / 8 s are not cancelled on route change | **Open** — bounded, owner-safe, background GETs only; no UI corruption observed |
| 7 | Architecture doc says “No fully Dockerized backend or Redis/BullMQ worker yet” while `docker/compose.yml` defines `server`, `worker` and `redis` services | `docs/architecture.md`, `docker/compose.yml` | Release-boundary doc not updated with the staged Docker stack | **Flagged** — intentionally not edited because packaging/docs are outside Step 1 |
| 8 | Task description expects worker-generated WebP thumbnails/display derivatives | `server/src/storage/local-storage.service.ts`, `server/src/metadata/*` | Actual contract: synchronous Sharp **JPEG** 300 px thumbnail at upload; worker extracts EXIF/taken-at/dimensions only. No WebP or separate display derivatives exist | **Flagged for product decision** — not treated as a regression; changing the contract needs approval |
| 9 | SvelteKit deprecation warning on every session-gate redirect | `web/src/lib/components/SessionGate.svelte`, `web/src/routes/(app)/settings/sessions/+page.svelte`, `web/src/routes/(auth)/change-password/+page.svelte` | `goto(..., { replaceState: true })` is deprecated in SvelteKit 3 in favour of `replace: true` | **Fixed** — verified the warning is gone after reload |

### Additional audit notes (no defect)

- **Metadata worker is opt-in.** `SAEFR_METADATA_ENABLED=true` enables EXIF extraction in the Docker `worker` service. Without it, uploads still succeed and the gallery falls back to square tiles; `taken_at` stays null and grouping uses upload time. Documented in `docs/development/metadata-phase3-report.md`.
- **Legacy ownerless assets stay quarantined** by owner-scoped predicates; no mapping was attempted.
- **Trash original route is owner-only** and uses the same binding-aware storage provider as thumbnails.
- **Undo after trashing** calls `restoreAsset` then `gallery.reload()`, so the restored item and total are re-fetched rather than patched locally.

## New tests added

- `web/src/lib/gallery/gallery.svelte.test.ts`
  - removes a photo and decrements the server total
  - repeated removal of the same photo is idempotent
  - total never goes negative
- `web/src/lib/trash/trash.svelte.test.ts` (new)
  - removeItem drops a restored/deleted row and decrements the total
  - repeated removal is idempotent
  - total never goes negative

Frontend suite grew from 286 to 292 tests (+6) and 40 to 41 files (+1).

After the final SvelteKit deprecation fix, `npm run check` still reported 0 errors/0 warnings, `npm test` passed 41 files / 292 tests, and `npm run build` completed. The browser console warning was re-checked and is gone.

No new server tests were added: auth/CSRF/owner isolation, upload failure/rollback, Trash/Restore/permanent deletion and storage cleanup already have unit, E2E and PostgreSQL/Redis integration coverage.

## Remaining risks / decisions needed

1. **Branch state:** the checkout is detached at `957514b`, not a named `integration` branch. Confirm the preferred local branch setup before committing.
2. **Redis test flake:** decide whether to harden the scheduler/shutdown assertions in `worker.redis-spec.ts` now or track separately.
3. **Metadata worker dependency:** confirm the alpha deployment always starts the Docker `worker` with `SAEFR_METADATA_ENABLED=true`; otherwise aspect ratios and capture-date grouping degrade.
4. **Thumbnail contract:** decide whether WebP/display derivatives are required for alpha. If yes, that is a product/architecture change, not a QA fix.
5. **Doc drift:** update the remaining architecture “no worker yet” sentence and any other stale release-boundary text in a documentation pass.
6. **Platform coverage:** no physical iOS Safari, Firefox, screen-reader or low-end-device testing was performed. No Playwright/browser harness exists in the repo; UI tests run in jsdom.
7. **Unapproved operations:** no development database migration, storage adoption, permanent deletion against real data, or Docker volume change was performed.

## 10-minute manual browser smoke test

Use a disposable test account and disposable files. Do not run destructive steps against development data.

1. **Sign in / theme** — Load the app, sign in, toggle Auto → Light → Dark, reload, confirm the chosen theme persists and no icon/contrast disappears.
2. **Empty state** — Fresh account: confirm the Photos empty state and Trash empty state render without console errors.
3. **Upload** — Drag 2–3 JPEG/PNG/WebP files (one with EXIF, one without). Confirm progress, 201 completion, no duplicate rows, and that originals remain viewable.
4. **Timeline/layout** — Switch Day/Week/Month/Year and Justified/Grid; change photos-per-row; confirm no layout overflow, correct group labels, and the right-edge scrubber jumps to the expected section.
5. **Lightbox** — Open a photo, test `ArrowLeft` / `ArrowRight` / `Escape`, open the EXIF drawer, check long filename wrapping, and confirm focus returns to the originating tile on close.
6. **Trash + Undo** — Trash a photo from the viewer; confirm it disappears and the caption count drops. Click Undo; confirm it returns in the correct timeline position.
7. **Restore** — Trash another photo, open Trash, restore it, confirm it returns to Photos with a working thumbnail and appears only once.
8. **Permanent delete** — Trash one photo, open Trash, permanently delete it; confirm the confirmation dialog, success toast, row removal, and updated Trash count. If a “Pending deletions” notice appears, open it and confirm the receipt is listed.
9. **Owner isolation** — Sign out, sign in as a second disposable user, and confirm the first user’s photos/thumbnails/Trash URLs return 404/403 and never render.
10. **Error/offline** — With DevTools offline, attempt an upload and a Trash action; confirm honest “could not confirm” messaging (no false success) and that the app recovers after reconnecting. Watch the Console for unhandled rejections or 404s throughout.

### Manual smoke test result

The project owner ran the full checklist above against the disposable QA stack on 2026-12-12 and reported that every step passed, including the optional mobile viewport check. This covers theme persistence, empty states, multi-format upload and rejection cases, timeline/layout/scrubber, lightbox and EXIF, Trash/Undo/Restore, permanent delete plus on-disk cleanup, owner isolation, offline/error recovery, and the absence of unexpected console errors.

This result is the maintainer’s browser execution, not an agent-run browser session; the agent verified the same paths beforehand through the automated suites and a static/jsdom UI pass.

## Reproduction

```sh
# Backend
cd server
npm run build
npm run typecheck
npm run lint
npm test
npm run test:e2e
npm run test:migrations
npm run test:integration
npm run test:redis

# Frontend
cd ../web
npm run check
npm test
npm run build
```

Prerequisites: Node 24, Docker for the disposable PostgreSQL 18 and Redis 7.4 suites. The integration/Redis runners create and remove their own tmpfs containers; no repository `.env` is required for the synthetic suites.

## Local QA stack used for the manual smoke test

The manual smoke test ran against a disposable stack, not the development database or `storage/`:

| Component | Address / path | Notes |
| --- | --- | --- |
| Web UI | `http://localhost:5173` | Vite dev server proxying `/api` to the API |
| API | `http://127.0.0.1:3000` | `GET /health`, `GET /health/ready` |
| PostgreSQL 18 | `127.0.0.1:55432` | `--tmpfs`, `--rm` container `saefr-qa-smoke-db-*` |
| Redis 7.4 | `127.0.0.1:56379` | `--tmpfs`, `--rm` container `saefr-qa-smoke-redis-*`, metadata worker enabled |
| QA storage | `/run/media/kartik/saefr-qa` | Fresh ext4 loop image at `/home/kartik/.saefr-dev/qa-storage-ext4.img` |
| Administrator | `admin` | Temporary password in a mode-600 file under `/tmp/opencode/qa/`, never committed |
| Sample files | `/tmp/opencode/qa/samples/` | Landscape EXIF JPEG, portrait PNG, square WebP, corrupt JPEG, 21 MiB oversized JPEG |

The existing `saefr-photos-db` / `saefr-photos-redis` development containers were found stopped after an external Docker restart; they were restarted and their volumes were not modified. No development data or repository `storage/` files were used.

After the smoke test, the disposable stack was torn down: the `saefr-qa-smoke-*` containers were stopped and removed, the QA loop image was detached and deleted, and the temporary credentials, logs and sample files under `/tmp/opencode/qa/` were deleted. The development containers/volumes and repository `storage/` were left untouched.

## Post-QA user-requested UI polish

After the QA audit, the maintainer asked for small text-brand changes. They are outside the Step 1 QA pass but are included in the same uncommitted working tree:

| Path | Change |
| --- | --- |
| `web/src/lib/assets/saefr-logo.png` | Deleted; the UI no longer uses an image logo |
| `web/src/lib/components/GalleryShell.svelte` | Text-only brand, `Saefr` semibold at `text-xl`, divider above Library |
| `web/src/lib/components/SessionGate.svelte` | Text-only brand in loading/unavailable states |
| `web/src/routes/(auth)/login/+page.svelte` | Text-only brand, `Saefr` semibold at `text-lg`, divider below brand |
| `web/src/routes/(auth)/change-password/+page.svelte` | Same treatment |
| `web/src/routes/layout.css` | Light-mode upload button made more vibrant |
| `web/src/lib/components/gallery-shell.test.ts` | Asserts the brand has no image and still renders the text |

Verification after this polish: `npm run check` 0 errors/0 warnings, `npm test` 41 files / 292 tests passed, `npm run build` passed. Before teardown, the running QA stack was visually checked for the sidebar and login card. These changes remain uncommitted.

## Review gate

- [ ] Maintainer reviewed the uncommitted diff.
- [ ] Full automated suite accepted (one transient Redis flake documented).
- [x] Manual browser smoke test completed.
- [ ] Commit explicitly approved.
- [ ] Step 2 (branding) not started before approval.
