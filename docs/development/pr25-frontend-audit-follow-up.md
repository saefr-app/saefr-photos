# PR #25 frontend audit follow-up

- **Baseline:** `f63a5747745eb85da4a7b6d7d5e1ba1ed9c50ac2` on `feat/web-appearance-theme`
- **Scope:** B1 and S1–S15 from the December 2, 2026 consolidated frontend audit
- **Review:** [PR #25](https://github.com/saefr-app/saefr-photos/pull/25), targeting `integration`

## Verification environment

Build and static checks run from `web/`. Browser probes use a loopback-only static server serving the adapter output and falling back to `build/index.html` on app deep links. Synthetic browser fixtures supply sessions, account records, media, assets and deletion receipts. The static server rejects API requests that escape interception. These probes require no backend, database, Docker volume or media storage.

The release audit used earlier application builds. This follow-up ran all browser probes against the combined production bundle. The probes used headless Chromium and Edge with synthetic data and emulated touch. Physical iPhone Safari, Firefox and assistive-technology testing were unavailable. DOM semantics and keyboard interaction were checked in the browser.

The backend architecture and roadmap still describe `web/` as reserved for future work. This review used the implemented web application and its current [design system](../../web/docs/design.md) and [Appearance report](../../web/docs/appearance-theme-implementation.md).

## Release blocker reproduction

At the baseline, a synthetic 503 after pressing Enter on **Delete permanently** left focus on the document body. The next Tab presses reached page controls behind the dialog. Escape pressed immediately after the failure did not close the dialog. The baseline reproduced in Chromium at 390 px in both Light and Dark.

## Acceptance checks

| ID | Result and evidence |
| --- | --- |
| B1 | A synthetic 503 leaves focus on Cancel. At 390 and 1280 px, 10 Tab and 10 Shift+Tab presses stay inside, then Escape closes the dialog. At 390 px in Light and Dark, immediate Escape also closes it and returns focus to the trigger. |
| S1 | Empty current password, short new password and a rejected current password set `aria-invalid` on the corresponding field. Its visible error is associated through `aria-describedby` and sits 7 px under the field. |
| S2 | At 390 and 1280 px, real keyboard activation puts a visible focus ring on the next filename after restore (200/404) or delete (202), and on the first filename after a 412 refresh. List retry (200/202/404/503) focuses the current or next row's control. Detail retry (200/202/503) focuses Completed or returns to Retry. |
| S3 | After disabling a user, the updated row receives focus and shows a 2 px focus outline. |
| S4 | With 55 users, Add puts a status near the form (y ≈ 288 px in a 900 px viewport). Disable shows the status beside the focused row, including a row reached deep in the list. |
| S5 | At 390 px, the wordmark is 47 × 44 px, account rows are at least 232 × 44 px and Undo is 48 × 44 px. Trash links measure approximately 103 × 44, 134 × 44 and 75 × 44 px. Viewer arrows and zoom controls measure 44 × 44 px. Upload Retry and Dismiss controls meet the same minimum. The measured controls do not overlap. |
| S6 | At 390 px, the Move to Trash toast and Undo clear the fixed nav. The toast has 18 px clearance and the Undo button has 50 px clearance. The restore toast also clears the nav. |
| S7 | At 390 px, real Tab reaches the wordmark, Account and then Photos in the primary nav on the third press, before the six tiles in main content. |
| S8 | Across all five Settings pages, the content column measures 775 px at 899 px and 628 px at 900 px. Security inputs remain 588 px wide at 900 px. |
| S9 | The full synthetic username wraps in the Users list at 390 px and fits at 900 px. A 64-character username also wraps in the account menu at 390 and 900 px, with scroll width equal to client width. |
| S10 | Trash displays the entire long filename without clipping at 390 and 1280 px. The text wraps to five and three lines respectively and is exposed as the tile heading. |
| S11 | Escape and Close return focus to the same photo tile with its 560 px scroll position restored. A subsequent Tab reaches the next tile. |
| S12 | Real Tab shows the tile outline outside both black and white thumbnails in Light and Dark. Computed contrast against the canvas is 16.65:1 in Light and 18.22:1 in Dark. |
| S13 | Tab reaches Sign out during forced password change. Enter clears the synthetic session and lands on Login. A protected settings URL then redirects to Login. |
| S14 | Rendered Login placeholders measure 6.18:1 in Light and 6.08:1 in Dark against the input background. |
| S15 | 12 text and password inputs across Login, forced password change, Security, Add user and Disable user render at 16 px at 390 px. Focusing them with emulated touch leaves the viewport scale at 1. Physical iPhone Safari focus zoom remains unverified. |

## Build and regression checks

| Check | Result |
| --- | --- |
| `cd web` and `npm run check` | 0 errors, 0 warnings |
| `cd web` and `npm test` | 174 passed in 19 files |
| `cd web` and `npm run build` | SvelteKit adapter-static generated `web/build/` |
| Generated static fallback | Direct Settings deep link served `build/index.html` with its inline theme initialization. The HTML contained no nonce attribute or unexpanded SvelteKit placeholder. An unintercepted API request was denied. |
| Appearance | Light and Dark survived selection, reload and eight deep links per theme. Checks included the first animation frame and the computed color scheme. Auto also followed live system-theme emulation. |
| Browser probes | Trash and receipts 27/27, Auth and Settings 19/19, shell 9/9 and gallery, viewer and uploads 76/76. The independent 503 replay and mobile typography and appearance probes also passed. |

Local checks used Node 26.3.0 and npm 12.0.2. The repository selects Node 24 for CI. The web package has no lint script.
