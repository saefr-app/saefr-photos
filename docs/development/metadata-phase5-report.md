# Metadata Extraction Phase 5 — Timeline Day Grouping, Justified Layout Switcher & EXIF Info Drawer

- **Status:** Ready for review (PR not merged)
- **Branch and base:** `feat/metadata-phase5-web` from `origin/integration` at `fd164d7cbf610973deaeea5a50c5834479c8941c` (PR #35 and PR #36 merged)
- **Date:** 2026-12-06

## Goal and acceptance criteria

- [x] Extend list/upload asset types additively with `takenAt`, `width`, and `height`, and add exact `AssetMetadata` / `AssetDetail` types plus `getAssetDetail`.
- [x] Group `/photos` by local calendar day through `takenAt ?? created_at`, with seamless multi-page boundary merging.
- [x] Keep `/trash` as one `trashed_at DESC` grid with no capture-date headers.
- [x] Add a persistent `Justified` / `Square (1:1)` layout preference under `Settings > Appearance`.
- [x] Apply a pure justified-row engine on both `/photos` and `/trash`, including ratio clamping, `null` dimension fallback, and an unstretched incomplete last row.
- [x] Fetch `GET /api/v1/assets/:assetId` on demand from `ViewerInfo`, with stale-response aborts and a pending-aware in-memory cache.
- [x] Render capture/timeline, file/dimensions, camera/exposure, and local-only GPS information with graceful loading, pending, failed, and `null` states.
- [x] Preserve PR #36 viewer behaviour (pure-black canvas, wheel zoom, Trash actions, theme contrast, dialog focus/Escape layering).
- [x] Keep the diff limited to `web/` and this report; do not merge or tag.

## Changed files

| Path | Change |
| --- | --- |
| `web/src/lib/api/types.ts` | Adds nullable `takenAt` / `width` / `height` to `Asset`; adds `AssetMetadata` (15 camelCase fields) and `AssetDetail` (`trashed_at`, `metadata`). |
| `web/src/lib/api/assets.ts` | Adds `getAssetDetail(id, signal)`; validates the new upload response fields. |
| `web/src/lib/api/transport.ts` | Forwards an optional `AbortSignal` through the shared fetch transport. |
| `web/src/lib/api/index.ts` | Exports the detail fetcher and new types. |
| `web/src/lib/gallery/timeline-groups.ts` (new) | Pure effective-timestamp resolution, local-day keying, Today/Yesterday/current-year/prior-year labels, consecutive grouping, invalid-date fallback. |
| `web/src/lib/gallery/justified-layout.ts` (new) | Pure row packer: 0.45–2.75 ratio clamp, square fallback, completed-row fill, capped incomplete row, zero/narrow width safety. |
| `web/src/lib/gallery/layout.ts` (new) | Pure `justified` / `square` preference parse/read/write helpers with safe storage fallbacks. |
| `web/src/lib/gallery/layout.svelte.ts` (new) | Runes store mirroring the theme store's SSR-safe `localStorage` pattern and cross-tab sync. |
| `web/src/lib/gallery/metadata-format.ts` (new) | Camera/host formatting helpers: brand deduplication, exposure pills, dimensions/MP, local coordinates, altitude, capture-time timezone context. |
| `web/src/lib/gallery/detail-cache.ts` (new) | Owner- and mode-scoped viewer-session cache that never pins `pending` metadata. |
| `web/src/lib/gallery/groups.ts`, `format.ts` | Removed the superseded month grouping and month-label helpers; `mergeAssetPage` remains for pagination deduplication. |
| `web/src/lib/components/gallery/GalleryGrid.svelte` (new) | ResizeObserver-backed layout host with measured-width fallback, justified rows, and the square grid. |
| `web/src/lib/components/gallery/PhotoTile.svelte`, `trash/TrashTile.svelte` | Tiles now fill their parent cell so justified pixel dimensions and square cells share one component. |
| `web/src/routes/(app)/photos/+page.svelte` | Day-grouped headers in both layouts via `GalleryGrid`; month grouping removed. |
| `web/src/routes/(app)/trash/+page.svelte` | Unified Trash grid via `GalleryGrid`; ordering unchanged. |
| `web/src/routes/(app)/settings/appearance/+page.svelte` | Adds the persistent Gallery Layout section with Justified and Square options. |
| `web/src/lib/components/viewer/ViewerInfo.svelte` | On-demand detail fetch, abort/token race protection, cache use, structured EXIF/GPS panel, copy button, graceful states. |
| `web/src/lib/components/viewer/PhotoViewer.svelte` | Keeps the Info drawer open across Prev/Next and permits keyboard navigation while it is open; passes the viewer mode to `ViewerInfo`. |
| `web/src/routes/(app)/photos/[id]/+page.svelte` | Removed the keyed remount so stepping photos keeps the drawer and its detail lifecycle in one viewer session. |
| `web/src/lib/.../*.test.ts` (new) | `timeline-groups`, `justified-layout`, `layout`, `metadata-format`, `viewer-info`, `layout-settings`, and `photos-timeline` coverage. |
| `web/src/lib/.../*.test.ts` (updated) | Asset fixtures gained the new nullable fields; Trash tile query no longer assumes a `.grid` wrapper; month-grouping tests were replaced by day-grouping tests. |
| `docs/development/metadata-phase5-report.md` | This report. |

## Technical decisions

- **Timeline grouping** resolves the effective timestamp strictly as `asset.takenAt ?? asset.created_at`, keys groups by the viewer's local calendar day (`YYYY-MM-DD`), and preserves backend order inside each group. Recomputing groups over the full appended page list is what makes a shared boundary day merge into one section with no duplicate headers.
- **Header labels** use fixed English short weekday/month names so output is stable across host locales: `Today`, `Yesterday`, `Thu, 10 Sep`, `Sat, 14 Sep 2024`. Unparseable timestamps collect under `Unknown date` rather than throwing.
- **Justified layout** greedily fills rows until the implied row height is at or below the target (160 px under 600 px, otherwise 220 px), with a 4 px gap. Aspect ratios are clamped to `[0.45, 2.75]`; missing or non-positive dimensions use `1:1`. Completed rows absorb sub-pixel rounding into the final tile so they end exactly at the container edge. The final incomplete row is capped at the target height and left-aligned, never stretched. `containerWidth <= 0` returns no rows and the host renders a square fallback until measurement.
- **Measurement** lives only inside a client `$effect`: `ResizeObserver` plus a resize listener, with `disconnect()`/`removeEventListener` teardown. Before the first measurement it uses a viewport-based fallback, which also keeps jsdom tests/tiles visible.
- **Layout persistence** mirrors the theme store: pure helpers, a runes store, guarded `localStorage` access, `storage` event sync, and module initialization only when `browser` is true. No first-paint script is needed because the gallery is client-rendered.
- **Viewer info fetching** is owned by `ViewerInfo`, so nothing is requested until the drawer opens. Each asset change aborts the previous controller and increments a token; both the asset id and token are checked before committing a response. Completed details are cached for the viewer session by owner + mode; `pending` details are never cached, so reopening can observe completed extraction.
- **Drawer/navigation interaction:** the drawer is no longer auto-closed on photo change, and arrow-key navigation works while it is open. This is what makes the on-demand refetch and stale-response race protection meaningful from both `/photos` and `/trash`.
- **Privacy:** GPS is rendered as local text with a clipboard action only. No map tiles, geocoders, fonts, CDNs, or other third-party requests were introduced; `orientation` is never used to swap the backend's already corrected `width`/`height`.

## Verification results (executed on this checkout)

Environment: Linux, Node.js `v24.22.0`, npm `11.19.1`; commands run from `web/`.

| Command | Outcome | Notes |
| --- | --- | --- |
| `npm ci` | PASS | 119 packages installed; `svelte-kit sync` completed. |
| `npm run check` | PASS | `svelte-check` reported **0 errors and 0 warnings**. |
| `npm test` | PASS | **242 passed in 32 files** (`vitest run`), including the existing PR #36 suite. |
| `npm run build` | PASS | Vite build succeeded; `@sveltejs/adapter-static` wrote the site to `build/`. |
| `git diff --check` | PASS | No whitespace errors. |

No server, Docker, database, migration, `.env`, or storage command was run. Component tests use jsdom and mocked API calls; pure layout/timeline/formatting tests use no network or database.

## Existing tests updated and why

- Asset fixtures in API, navigation, upload, trash, and viewer tests gained the new nullable `takenAt` / `width` / `height` fields required by the Phase 4 contract.
- `trash-view.test.ts` no longer selects tiles through the removed `.grid` wrapper; `GalleryGrid` now owns the layout container, so tiles are selected by `[data-trash-item]`.
- Month-grouping tests in `groups.test.ts` and `format.test.ts` were removed with the superseded `groupAssetsByMonth` / `formatMonthLabel` code; the new day-group tests cover the acceptance behaviour, including multi-page boundary merging.

## Known limitations / follow-ups

- Assets without extracted dimensions (pending or legacy) render as square tiles until the backend supplies `width`/`height`; the gallery intentionally does not read image dimensions client-side.
- Completed and failed detail responses are cached for the viewer session. Only `pending` is refetched, matching the Phase 5 requirement; a future sign-out hook could call `clearAssetDetailCache()` explicitly.
- `Today`/`Yesterday` labels are computed when the derived group recalculates; a gallery left open across midnight updates on the next reactive change rather than on a midnight timer.
- Manual browser checks (below) were not executable in this headless environment and must be performed by a reviewer.

## Reproduction

```bash
cd web
node --version
npm ci
npm run check
npm test
npm run build
```

Manual browser checklist for a reviewer:

1. On `/photos`, confirm day headers (`Today`, `Yesterday`, dated headers) and that a paginated boundary day produces one section.
2. Switch `Settings > Appearance` between Aspect Ratio (Justified) and Square (1:1), reload, and verify both `/photos` and `/trash` keep the choice.
3. In the viewer, open Info on an active and a Trashed photo; verify capture/upload/trash dates, dimensions, camera, exposure pills, and GPS copy with no external requests.
4. Rapidly press ArrowRight/ArrowLeft with Info open and confirm the panel never shows the previous photo's details.
5. In Trash, open the permanent-delete dialog and verify Escape closes the dialog first, focus returns, and the viewer remains open.

## Review gate

- [ ] Maintainer reviewed diff
- [x] `npm run check`, `npm test`, and `npm run build` passed
- [x] Documentation updated
- [x] Commit and push explicitly requested by the user
- [x] PR opened against `integration`: https://github.com/saefr-app/saefr-photos/pull/37
- [x] CI: `web-verification` and `worker-verification` passed
- [ ] Merge (intentionally not performed)
