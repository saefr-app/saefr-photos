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

## Docs

- [Design system](docs/design.md)
- [Frontend foundation ADR](docs/adr-0001-frontend-foundation.md)
