# PR #19 review fixes — W4/W5/W6 defensive UI

**Status:** implemented and verified locally, pushed to the PR for review
**Branch:** `web/w4-w6-integration` (base `ui-integration`)
**Review fix starting head:** `c7b7da7927d5f771a5625efb0938e59fc638f903`
**Date:** 2026-12-01
**Source of truth:** the `CHANGES_REQUESTED` review on PR #19 and `AGENTS.md`.
No backend, auth, storage, Compose, migration, database or `storage/` change was
made, and no real upload/deletion was performed.

## Scope

Five requested fixes from the PR #19 review. PhotoTile drag handling and the
Settings `GalleryShell` change belong to sibling PR #17 (`ui-integration`), and
the Light/Dark/Auto theme work belongs to #20; neither was absorbed here.

| # | Fix | Files |
|---|---|---|
| 1 | Never treat an in-window drag as an OS file drop; guard `dragleave` | `web/src/routes/(app)/photos/+page.svelte`, `web/src/lib/components/trash/TrashTile.svelte` |
| 2 | Wrong admin confirmation password keeps the dialog and the session | `web/src/lib/session/session.svelte.ts`, `web/src/lib/admin/users.ts`, `web/src/routes/(app)/settings/users/+page.svelte` |
| 3 | Stale deletion receipt cannot render under another id | `web/src/routes/(app)/trash/pending/[id]/+page.svelte` |
| 4 | No "Trash refreshed" toast when the reload did not succeed | `web/src/routes/(app)/trash/+page.svelte` |
| 5 | Empty `File.type` normalized from an accepted extension | `web/src/lib/api/assets.ts`, `web/src/lib/api/index.ts`, `web/src/lib/upload/queue.ts` |

Tests: `web/src/lib/api/assets.test.ts`, `web/src/lib/api/upload.test.ts`,
`web/src/lib/upload/queue.test.ts`, `web/src/lib/admin/users.test.ts`.

## Technical decisions

- **Drag guard.** `internalDrag` is set by a window `dragstart` and cleared by
  `dragend`; `hasFilePayload()` returns `false` while it is set, so an in-page
  drag never opens the overlay or reaches `upload.addFiles()`. This also covers
  PhotoTile before/alongside #17's `draggable="false"`. `onDragLeave` now
  requires the same file payload as `onDragEnter`, so unmatched leaves cannot
  decrement the nesting counter. `TrashTile` thumbnails are also marked
  `draggable="false"`. `onDrop` still calls `preventDefault()` for real file
  drags even when the library is unavailable, preserving the earlier fix that
  stops the browser from navigating to the dropped file.
- **Confirmation 401.** A wrong `currentPassword` is answered with `401` by the
  create/disable routes without revoking the cookie, so a bare `401` is not
  proof of an ended session. `session.probeSession()` re-reads `GET /me` and
  returns `active`, `expired` (only here does it reset local state) or
  `unknown`. The dialogs keep their state open, place the message in the
  password field, and only an `expired` probe reaches the existing sign-out
  guard.
- **Receipt identity.** `load(id)` clears a receipt whose `asset_id` differs
  from the new param before loading. The existing request epoch already
  protected `load`; the retry path is additionally guarded so a response for
  receipt A cannot be published while the URL shows receipt B.
- **Toast honesty.** The 412 (restore and delete) and 409 delete branches show
  their toast only when `trash.status === 'ready'` after the reload. A failed
  reload leaves the existing error screen as the visible state instead of
  claiming a refresh.
- **MIME recovery.** `resolveUploadMimeType()` uses the browser's type when
  present and otherwise maps `.jpg`/`.jpeg`/`.png`/`.webp`. The queue uses it
  for its local gate. `uploadAsset()` also sets the multipart part type from
  that fallback for an empty `File.type`, because the backend chooses its
  storage format from the declared part type and would otherwise reject valid
  bytes as `application/octet-stream`. The backend still verifies the actual
  bytes and format; nothing about server-side validation changed.

## Verification results (executed from `web/`)

| Command | Environment | Outcome | Notes |
|---|---|---|---|
| `npm ci` | Windows 11, Node v26.3.0, npm 12.0.2 | PASS | fresh isolated worktree; lockfile install |
| `npm run check` | same | PASS | `4592 FILES 0 ERRORS 0 WARNINGS 0 FILES_WITH_PROBLEMS` |
| `npm run test` | same | PASS | `18 files, 164 tests passed` (was 155; +9 new tests) |
| `npm run build` | same | PASS | `vite build` done; `adapter-auto` reports no production platform, as before |
| `npm run test:e2e` | — | NOT RUN | no e2e script in `web/package.json` |
| `npm run lint` | — | NOT RUN | no lint script in `web/package.json` |

No live browser check was performed in this environment. The drag behavior and
401 probe are covered by review reasoning plus unit-level coverage of the
extracted pure helpers; they were not re-verified against a running server or a
real browser here. No upload, deletion, database or storage operation was
executed.

## Security and data safety

- No `.env`, credential, token or private media was read, logged or committed.
- No development PostgreSQL or `storage/` access; no Docker operations.
- The client-only changes do not weaken preconditions: lifecycle mutations still
  require a strong `If-Match`, and the upload gate still rejects anything the
  backend does not accept.
- The `401` probe is a read-only `GET /me`; it never retries the rejected
  mutation.

## Known limitations and follow-ups

- Optional review polish not in this change: `toast.dismiss()` on session reset,
  removing `404` gallery entries in `PhotoViewer.moveToTrash()`, hiding
  "Disable account" for the signed-in admin, and keeping `UploadPanel` on
  `/photos/[id]`.
- `PhotoTile.svelte` `draggable="false"` and the `/settings/*` `GalleryShell`
  placement remain with PR #17; the window-level guard protects this branch in
  the meantime.
- Theme work (#20) was not started.
- Live-media acceptance for W4/W5 remains blocked as recorded on the PR.

## Reproduction

```bash
cd web
npm ci
npm run check
npm run test
npm run build
```
