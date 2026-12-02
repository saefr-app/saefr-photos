# Issue #20 — Light/Dark/Auto theme and Settings Appearance

- **Status:** Awaiting review
- **Branch and base commit:** `feat/web-appearance-theme` from `origin/integration` (`e252a57`)
- **Implementation commits:** `a12c642` (theme support), `79c2c2b` (docs), `db51df2` (first-paint CSP nonce); contrast follow-up commit on this branch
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

## Follow-up: Issue #20 contrast DoD fix

An independent Chromium pass confirmed the palette, routes and pre-paint timing,
but found `--color-text-disabled` used for informative 12px labels and hints as
well as disabled controls. Measured ratios were Light canvas 3.63, elevated 3.98,
input 3.28; Dark canvas 4.45, elevated 3.76, input 3.50 — all below the 4.5:1
normal-text requirement. WCAG 1.4.3 exempts inactive components, so the fix
separates the two meanings instead of raising the disabled colour.

New semantic token in `web/src/routes/layout.css`:

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `--color-text-muted` | `#5C6661` | `#8E9894` | Informative low-emphasis labels, hints and metadata |

Switched from `--color-text-disabled` to `--color-text-muted`: the Settings
eyebrow and section descriptions (`settings/+layout.svelte`), the Account eyebrow
and `dt` labels, the Appearance eyebrow and hint, the Security eyebrow and
password hint, the Sessions eyebrow, and the Administration eyebrow, the
`Disabled` account-status label and dialog hints (`settings/users`).
`--color-text-disabled` remains only on genuinely disabled controls
(`:disabled` submit, text and icon actions), where WCAG 1.4.3 sets no minimum.
The decorative failed-thumbnail placeholders (`PhotoTile`, `TrashTile`) were
audited and left on the disabled token: they are `aria-hidden` icons, not text,
and already exceed 3:1 non-text contrast on their surfaces (Light 3.28, Dark
3.50).

Static WCAG ratios for the new token across every semantic surface:

| Surface | Light | Dark |
| --- | --- | --- |
| canvas | 5.43 | 6.64 |
| viewer | 5.00 | 6.46 |
| elevated | 5.95 | 5.62 |
| input | 4.90 | 5.23 |
| input-focus | 4.57 | 4.85 |
| palette-muted | 5.23 | 5.92 |
| palette-accent | 4.76 | 4.61 |
| **minimum** | **4.57** | **4.61** |

The review's suggested candidates (`#5F6964` / `#848E8A`) clear 4.5:1 on the
surfaces where this text actually appears, but fall to 4.37 (Light
`input-focus`) and 4.05 (Dark `palette-accent`). The shipped values were nudged
only enough to clear 4.5:1 on every semantic surface, so the token is safe
wherever it is composed.

### Browser contrast audit

Method: Chrome DevTools MCP against the same in-memory synthetic API, served on
a unique free port (`127.0.0.1:61319`) with Vite on a unique free port
(`localhost:52485`). For each route the audit walks every rendered text node,
composites its computed colour over the nearest opaque ancestor background
(including alpha layers), and compares against the 4.5:1 normal-text / 3:1
large-text thresholds. Transitions and animations are disabled while the
resolved `data-theme` is switched, so measurements are settled rather than
mid-transition. Disabled controls are recorded but exempt. The `/settings/users`
pass was additionally reloaded from a real persisted `saefr-theme=dark`
preference (`data-theme=dark` with `localStorage.saefr-theme=dark`) and
produced the same numbers.

| Surface | Text nodes | Failures Light | Failures Dark |
| --- | --- | --- | --- |
| `/settings/account` | 31 | 0 | 0 |
| `/settings/account` + sign-out modal | 35 | 0 | 0 |
| `/settings/appearance` | 28 | 0 | 0 |
| `/settings/security` | 30 | 0 | 0 |
| `/settings/security` + logout modal | 34 | 0 | 0 |
| `/settings/sessions` | 28 | 0 | 0 |
| `/settings/users` | 30 | 0 | 0 |
| `/settings/users` + Add-user modal | 39 | 0 | 0 |
| `/photos` | 9 | 0 | 0 |
| `/photos` + upload panel (error row) | 11 | 0 | 0 |
| `/photos/[id]` viewer | 2 | 0 | 0 |
| `/trash` | 10 | 0 | 0 |
| `/trash/pending` | 13 | 0 | 0 |
| `/login` (anonymous, 401 `/me`) | 7 | 0 | 0 |

Representative measured ratios (computed style, both themes):

| Element | Light | Dark |
| --- | --- | --- |
| Settings eyebrow and nav description (canvas) | 5.43 | 6.64 |
| Account `dt` (canvas) | 5.43 | 6.64 |
| Appearance hint (canvas) | 5.43 | 6.64 |
| Security password hint (canvas) | 5.43 | 6.64 |
| `Disabled` status label (canvas) | 5.43 | 6.64 |
| Users dialog hint (elevated) | 5.95 | 5.62 |
| Login eyebrow (brand) | 5.00 | 13.34 |

Limits of this pass:

- Both palettes are attribute-scoped under `[data-theme]`, so switching
  `data-theme` on a loaded document is equivalent to a reload for computed
  colours; the dark values were also confirmed after a real dark-preference
  reload on `/settings/users`.
- Pre-paint timing was not re-recorded here; the earlier explicit Light
  (22 ms / FP372), Dark (21 ms / FP212) and Auto (63 ms / FP348) measurements on
  Vite dev remain the evidence for the first-paint script.
- Disabled controls remain below 4.5:1 by design and are exempt under WCAG
  1.4.3; they are not counted as failures.
- The audit covers rendered text in the desktop viewport; mobile layout reuses
  the same tokens and was not separately re-measured in this follow-up.

### Automated checks after the fix

| Command | Environment | Outcome |
| --- | --- | --- |
| `npm ci` | Windows 11, Node v26.3.0, npm 12.0.2 | PASS — 90 packages |
| `npm run check` | same | PASS — 4597 files, 0 errors, 0 warnings |
| `npm test` | same | PASS — 19 files, 174 tests |
| `npm run build` | same | PASS — adapter-auto reports no production target, as before |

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

## Static build review follow-up

PR #26 changed the web build to use `@sveltejs/adapter-static` with an
`index.html` fallback. After merging `integration` at `32791d4` into
the feature branch, the theme initializer's nonce placeholder was removed
because a prerendered fallback cannot use a per-response nonce. The
initializer remains the first script in the document head.

Verified locally from `web/` on Windows with Node 26.3.0.

| Command or check | Result |
| --- | --- |
| `npm ci` | Exit 0 |
| `npm run check` | Exit 0, 0 errors and 0 warnings |
| `npm run test` | Exit 0, 174 tests across 19 files |
| `npm run build` | Exit 0, static adapter wrote `build/index.html` |
| Generated fallback smoke check | Exit 0. The first script is in the head without a nonce. Running the generated script with stubbed browser APIs applied Light, Dark and Auto correctly, including a system preference change. |

The fallback smoke check used the generated HTML and stubbed browser APIs.
The earlier browser paint measurements were taken before the adapter change.

## Review gate

- [ ] Maintainer reviewed diff
- [x] Required automated checks passed
- [x] Documentation updated
- [x] Commit/push authorized for this task
- [x] No next milestone started
