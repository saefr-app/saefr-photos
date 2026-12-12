# Contributing to Saefr Photos

Thanks for helping build a privacy-first, self-hosted photo and video manager.
This guide covers local setup, verification and the review workflow.

## Prerequisites

- **Node.js 24** (see `.nvmrc`) and npm.
- **Docker** with Compose (PostgreSQL 18 and Redis 7.4 for local development).
- A C toolchain (`cc`) plus Linux UAPI headers, because the backend build
  compiles a native storage observer on Linux.
- An **ext4** filesystem for any storage root you provision. The storage profile
  is `linux-ext4-v1`; btrfs, tmpfs and overlayfs are rejected.

## Local development

The full runbook for a fresh local installation (database, storage binding,
first administrator, smoke test) is [`docs/local-setup.md`](docs/local-setup.md).
In short:

```bash
cp .env.example .env      # then edit credentials and storage paths
docker compose up -d     # PostgreSQL + Redis
cd server && npm ci
```

Backend (from `server/`):

```bash
npm run start:dev        # API on http://127.0.0.1:3000, Swagger at /docs
```

Frontend (from `web/`):

```bash
npm ci
npm run dev              # Vite dev server, proxies /api to the backend
```

Never point a disposable test database at your normal `.env`, and never run
`docker compose down -v` against a database or storage directory you care about.

## Verification

Run the relevant checks before opening a pull request. Backend, from `server/`:

```bash
npm run build            # includes the native storage observer
npm run typecheck
npm run lint
npm test                 # unit tests
npm run test:e2e
npm run test:integration # disposable PostgreSQL; needs Docker
npm run test:migrations  # migration round-trip; disposable PostgreSQL
npm run test:redis       # Redis-backed worker tests; needs Docker
```

Frontend, from `web/`:

```bash
npm run check            # svelte-check / TypeScript
npm test
npm run build
```

Integration, migration and Redis suites use disposable containers. Prove
isolation before running anything that could touch real data. If a check cannot
run, say so explicitly in the pull request rather than claiming it passed.

## Branching strategy

- `integration` is the active development branch and the shared baseline.
- `main` is reserved for validated releases; it is not the day-to-day target.
- Create short-lived feature branches from an up-to-date `integration` (for
  example `feat/upload-panel` or `fix/trash-restore`), and open a pull request
  back into `integration`.
- Do not chain feature branches from one another, and never force-push over
  someone else's work.
- For phased work, keep one branch and one draft pull request; merge only after
  the full set of gates passes and a maintainer approves.

## Pull request guidelines

- Keep changes focused and reviewable; describe the problem, the approach and
  any user-visible behavior change.
- Preserve public API behavior unless the change is an explicit, documented
  contract change.
- Add or update tests for new behavior and for bug fixes.
- Include the exact commands you ran and their outcomes. Mark anything not run
  as **NOT RUN** with the reason.
- For schema changes, prefer backwards-compatible, reversible migrations and
  explain the upgrade path.
- Do not commit secrets, `.env` files, real media or local archives.

## Source-of-truth hierarchy

1. Implemented code and verified behavior for **current capabilities**.
2. Accepted decisions in `docs/decisions/` for **intended constraints**.
3. The current specification for **scope now**.
4. `docs/roadmap.md` for **future direction**.
5. Chat conversations for brainstorming, not as agent memory.

Report conflicts between these instead of silently picking one.

## AI coding tools

This repository is designed to be worked on with AI assistants as well as
humans. Before starting, point your tool at:

- [`AGENTS.md`](AGENTS.md) - durable repository rules and safety boundaries.
- [`.agents/`](.agents/) - workflow rules and the frontend design-engineer skill.
- [`web/docs/design.md`](web/docs/design.md) - the frontend design system.

Agents must follow the same review and verification rules as human
contributors. Nothing in repository instructions makes a destructive action
safe; review what a tool actually runs.

## License

By contributing, you agree that your contributions are licensed under the
GNU Affero General Public License v3.0. See [`LICENSE`](LICENSE).
