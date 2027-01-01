# Saefr Photos web

The browser frontend for Saefr Photos, built with SvelteKit, TypeScript, Tailwind
CSS and shadcn-svelte components.

## Development

```bash
npm ci
npm run dev        # Vite dev server, proxies /api to the backend
```

The backend must be running for API calls. See [`../docs/local-setup.md`](../docs/local-setup.md).

## Checks

```bash
npm run check      # svelte-check + TypeScript
npm test           # Vitest
npm run build      # production build
```

## Browser end-to-end tests

The Playwright Chromium suite covers the core product flows against the real
web app, real API and a disposable PostgreSQL 18 database:

- sign-in failure and success
- JPEG upload and timeline tile
- Mosaic/Grid layout switching and viewer/EXIF drawer with Escape handling
- Move to Trash, Undo, Trash restore, and permanent delete (cancel/confirm)
- owner isolation across two accounts (UI and API)
- appearance theme persistence across reloads

Prerequisites: Node.js 24 (`.nvmrc`), Docker, browser dependencies (Linux), and
installed dependencies in both `server/` and `web/`. One-time browser install,
then run the suite:

```bash
npm run test:e2e:setup      # install Playwright Chromium (add -- --with-deps on Linux CI)
npm run test:e2e            # full Chromium suite
npm run test:e2e -- e2e/trash.spec.ts   # focused spec
```

`npm run test:e2e` builds the server and web app, starts an isolated
`postgres:18` container with a random name, port and database, provisions a
temporary storage root, starts the API and Vite preview server on random
loopback ports, and runs Playwright. Everything is torn down afterward, even on
failure; the development database and `storage/` directory are never used. The
same command works on Windows, Linux and macOS.

The harness swaps the production Linux ext4 observer and `/proc/self/fd`
storage provider for a synthetic observer and portable provider that keep the
same marker/binding validation contract while mapping storage roles to
directories. This test-only storage profile is not a production storage mode;
the deployed server still requires `linux-ext4-v1`.

Partially implements
[#49](https://github.com/saefr-app/saefr-photos/issues/49) (Chromium core for
0.1.1). Firefox, WebKit and automated accessibility (`axe`) checks remain open
for beta and are represented as disabled placeholders in
`playwright.config.ts`. See
[`../docs/local-setup.md`](../docs/local-setup.md) for the operator runbook.

## Docs

- [Design system](docs/design.md)
- [Frontend foundation ADR](docs/adr-0001-frontend-foundation.md)
