# Issue #20 — Light/Dark/Auto theme and Settings Appearance

- **Status:** Awaiting review
- **Branch and base commit:** `feat/web-appearance-theme` from `origin/integration` (`e252a57`)
- **Implemented commit:** pending review
- **Date:** 2026-12-02
- **Issue:** <https://github.com/saefr-app/saefr-photos/issues/20>

## Goal and acceptance criteria

Add a complete Light Mode alongside the existing Dark Mode, with an Auto mode that
follows `prefers-color-scheme` and reacts to system changes. Persist the preference
per browser, apply the resolved theme before first paint, expose an Appearance tab
in `/settings`, and keep every user-facing surface legible in both themes.

Acceptance checklist from the issue:

- [x] Three theme modes: `Auto` (default), `Light`, `Dark`.
- [x] `Auto` follows the browser/OS setting and updates dynamically.
- [x] Appearance tab in `/settings` beside Account, Security, Sessions and Administration.
- [x] Selection persisted in `localStorage`.
- [x] Resolved theme applied before first paint from an inline `app.html` script.
- [x] Semantic, contrast-checked styling for `/login`, `/photos`, `/photos/[id]`,
      `/trash`, `/trash/pending`, `/settings/*`, `UploadPanel`, modals and toasts.
- [x] Palette moved to semantic tokens scoped under `[data-theme='light']` and
      `[data-theme='dark']`; components do not branch on the theme.

## Changed files

| Path | Change | Reason |
| --- | --- | --- |
| `web/src/lib/theme/theme.ts` | New | Pure preference parsing, resolution, storage and root-attribute helpers |
| `web/src/lib/theme/theme.svelte.ts` | New | Reactive browser store; system/storage listeners; applies theme |
| `web/src/lib/theme/index.ts` | New | Public `#lib/theme` boundary |
| `web/src/lib/theme/theme.test.ts` | New | 10 unit tests for resolution, storage failures and root application |
| `web/src/app.html` | Modified | Inline first-paint script; sets `data-theme`, preference and `color-scheme` before `%sveltekit.head%` |
| `web/src/routes/layout.css` | Reworked | One token layer with dark and light palettes, semantic surfaces, scrims, shadows, scrollbars and tooltip colors |
| `web/src/routes/+layout.svelte` | Modified | Initializes the theme store once the app mounts |
| `web/src/routes/(app)/settings/appearance/+page.svelte` | New | Accessible Auto/Light/Dark selector with live status and persistence copy |
| `web/src/routes/(app)/settings/+layout.svelte` | Modified | Adds the Appearance section |
| `web/src/lib/components/GalleryShell.svelte` | Modified | Appearance shortcut, tokenized shadow, tokenized tooltip colors |
| `web/src/routes/(auth)/login/+page.svelte` | Modified | Brand foreground and focused-input tokens |
| `web/src/routes/(auth)/change-password/+page.svelte` | Modified | Brand foreground and focused-input tokens |
| `web/src/lib/components/SessionGate.svelte` | Modified | Brand foreground token |
| `web/src/routes/(app)/photos/+page.svelte` | Modified | Tokenized drop overlay |
| `web/src/routes/(app)/trash/pending/+page.svelte` | Modified | Tokenized receipt separator |
| `web/src/routes/(app)/settings/account/+page.svelte` | Modified | Tokenized scrim and dialog elevation |
| `web/src/routes/(app)/settings/security/+page.svelte` | Modified | Tokenized scrim and dialog elevation |
| `web/src/routes/(app)/settings/users/+page.svelte` | Modified | Tokenized menu/dialog elevation and scrim |
| `web/src/lib/components/upload/UploadPanel.svelte` | Modified | Tokenized elevation |
| `web/src/lib/components/viewer/PhotoViewer.svelte` | Modified | Tokenized menu/notice elevation and viewer controls |
| `web/src/lib/components/viewer/ViewerInfo.svelte` | Modified | Tokenized elevation |
| `web/src/lib/components/trash/DeletePermanentlyDialog.svelte` | Modified | Tokenized scrim and elevation |
| `web/src/lib/components/svelte-bits/{WarmTooltip,SwipeToast,StatusMark,AnimatedList}.svelte` | Modified | Defaults/colors now use semantic tokens instead of dark literals |
| `web/docs/design.md` | Modified | Records light/dark as first-class and removes the old dark-only/always-dark-viewer constraints |

## Technical decisions

- **Resolved attribute, separate preference attribute.** The root element receives
  `data-theme="light|dark"` (the resolved theme) plus `data-theme-preference="auto|light|dark"`.
  CSS only matches the resolved value, while the inline script and store can tell
  whether the user chose `Auto`.
- **One inline script, one runtime store.** The script in `app.html` runs before the
  SvelteKit head payload, reads `saefr-theme`, applies the theme and listens for system
  changes. The runtime store adopts the same contract so the Appearance page starts in
  sync and can persist changes. The store also listens for cross-tab `storage` updates.
- **Storage failures are non-fatal.** Private/locked-down browser contexts fall back to
  `Auto`; the current page still applies the selection even when persistence fails.
- **Semantic tokens only.** Light and dark palettes use the same variable names. New
  surface tokens cover the previously hardcoded scrims, shadows, viewer controls,
  separators, focused inputs, tooltips and success state.
- **Viewer follows the theme.** The issue explicitly lists `/photos/[id]` among the
  surfaces that must be styled, so the viewer now uses `--color-viewer` in both themes
  instead of the prior always-dark rule. This is recorded in the updated design document.
- **Theme selection is a browser preference, not account state.** Nothing is sent to the
  backend; the server and media responses are unchanged.

## Verification results (evidence, not estimates)

Commands run from `web/`:

| Command | Environment | Outcome | Notes |
| --- | --- | --- | --- |
| `npm ci` | Windows 11, Node v26.3.0, npm 12.0.2 | PASS | `package-lock.json` unchanged; CI uses Node 24 from `.nvmrc` |
| `npm run check` | same | PASS | `svelte-check`: 4597 files, 0 errors, 0 warnings |
| `npm test` | same | PASS | 19 test files, 174 tests |
| `npm run build` | same | PASS | Production client build completed; adapter-auto reported no production target, as before |
| `npm run lint` | — | NOT AVAILABLE | `web/package.json` defines no lint script, and the Web CI workflow runs check, test and build only |

Contrast ratios computed from the final palette (WCAG relative luminance):

| Pair | Ratio |
| --- | --- |
| Light primary on canvas | 16.65:1 |
| Light secondary on canvas / elevated / input | 6.86 / 7.51 / 6.18:1 |
| Light danger on canvas / elevated | 6.00 / 6.57:1 |
| Light brand-highlight on canvas | 5.00:1 |
| Light brand foreground on brand | 5.47:1 |
| Light disabled on canvas (disabled text only) | 3.63:1 |
| Dark primary on canvas | 18.22:1 |
| Dark secondary on canvas / elevated | 7.72 / 6.53:1 |
| Dark danger on canvas | 8.26:1 |
| Dark brand-highlight on canvas | 13.34:1 |

Browser verification used **Chrome DevTools MCP against an isolated synthetic API**
(`127.0.0.1:3199`) and Vite dev (`localhost:5178`). The mock served only in-memory
JSON/SVG fixtures. No development PostgreSQL database, Docker volume, `storage/`
file, backend route, `.env` or deployment was used.

Verified behaviour:

- Default first load with no saved value: `Auto`, resolved dark, `saefr-theme` absent.
- Selecting Light: `data-theme=light`, `data-theme-preference=light`, `saefr-theme=light`,
  canvas `rgb(243, 245, 243)`.
- Reload after selecting Light: still `light` on first evaluation; the inline script is
  present in `<head>` before `%sveltekit.head%`.
- Selecting Auto: resolved dark. Emulating system light changed `data-theme` to `light`
  and the status copy to “currently Light”; emulating system dark changed it back within
  the same page. An explicit Light selection stayed light while the system emulated dark.
- Screens inspected in Light: `/login`, `/photos`, `/photos/[id]`, `/trash`,
  `/trash/pending`, `/settings/account`, `/settings/appearance`, `/settings/security`,
  `/settings/sessions`, `/settings/users`, the sign-out dialog, the upload panel
  (including an error row), the mobile settings layout, and a toast after a real Trash
  restore.
- Screens inspected in Dark: `/photos`, `/photos/[id]`, `/trash`, `/settings/account`,
  the sign-out dialog, and a toast after a real Trash restore.
- Computed surfaces matched the tokens, e.g. light dialog `rgb(255, 255, 255)` with
  `rgb(18, 22, 21)` text and `rgba(0, 0, 0, 0.32)` scrim; dark dialog `rgb(26, 31, 30)`
  with `rgb(245, 246, 246)` text; light toast `rgb(255, 255, 255)` with
  `rgb(18, 22, 21)` text; dark toast `rgb(26, 31, 30)` with `rgb(245, 246, 246)` text.
- The restore toast was verified through DOM/computed styles immediately after the click.
  Screenshot capture latency exceeded the 3.6 s toast lifetime in some runs, so the
  software evidence is the computed-style check rather than a toast screenshot.

## Security and data safety

- Only files under `web/` and this report were modified.
- Browser checks used a disposable mock API with synthetic metadata and SVG images.
- No real photo bytes, development database, Docker volume, storage directory, secret or
  `.env` value was read or written.
- The change does not alter authentication, CSRF, ownership, lifecycle or storage code.
- Auth state remains cookie-only; the persisted value is a theme preference and contains
  no identity or media data.

## Findings and remaining risks

- **Confirmed:** Auto reacts to system changes; explicit choices are not overridden;
  the preference survives reloads; both themes render all listed surfaces.
- **Unverified assumption:** The inline script's pre-paint timing is guaranteed by its
  position before `%sveltekit.head%` and the absence of an earlier theme-dependent style
  block; a screen recorder was not used to capture the paint boundary.
- **Known limitation:** Local verification used Node v26.3.0 because Node 24 was not
  installed in this environment. CI installs Node 24 from `.nvmrc`; no Node-version-
  specific API is used by the change.
- **Known limitation:** The viewer now follows the light theme instead of always being
  dark, per the issue's route list. The design document was updated to match.
- **Follow-up:** If product preference later requires an always-dark viewer, it can be
  expressed as a viewer-scoped override without changing the preference model.

## Reproduction

```bash
cd web
npm ci
npm run check
npm test
npm run build
```

Manual browser check without touching real systems:

1. Run any disposable API that answers `GET /api/v1/me` with an authenticated user and
   returns synthetic `/api/v1/assets` pages.
2. Start the web app against it:
   `VITE_PORT=5178 VITE_API_TARGET=http://127.0.0.1:3199 npm run dev`.
3. Open `/settings/appearance`, switch Auto/Light/Dark, reload, and emulate
   `prefers-color-scheme` while Auto is selected.

## Review gate

- [ ] Maintainer reviewed diff
- [x] Required automated checks passed
- [x] Documentation updated
- [x] Commit/push authorized for this task
- [x] No next milestone started
