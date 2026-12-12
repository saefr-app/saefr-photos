# Saefr Photos — Roadmap and Milestone Status

**Status for `v0.1.0-alpha`.** This is the adopted direction, not a delivery
date. Completed capability is described in [architecture.md](architecture.md);
items intentionally deferred past the alpha are tracked in
[post-alpha-backlog.md](post-alpha-backlog.md) for `v0.1.1` and `v0.2.0-beta`.

## Completed foundation

- NestJS 12 + Fastify + TypeScript backend on Node.js 24, PostgreSQL 18 via
  Kysely, and versioned migrations.
- Streamed JPEG/PNG/WebP uploads, real image validation and Sharp thumbnails.
- Cookie sessions with CSRF/Origin checks, administrator account management and
  owner-scoped asset authorization.
- Asset lifecycle: pagination, Trash, Restore and journal-gated permanent
  deletion with receipts and retry.
- Linux ext4 storage bindings with marker verification and `O_NOFOLLOW` reads.
- BullMQ metadata worker for EXIF extraction and stored dimensions.
- Docker Compose self-host stack (Caddy, API, worker, PostgreSQL, Redis) and
  SvelteKit web client.

## `v0.1.0-alpha` focus

The alpha targets a secure, persistent, documented, self-hostable first release:

1. End-to-end QA of the web walkthrough (auth, gallery, upload, Trash, admin).
2. Clear documentation: README, CONTRIBUTING, SECURITY, architecture, roadmap,
   local setup, migrations, storage operations and Docker deployment.
3. Honest limitations and no unapproved exposure of media routes.
4. Merge to `main` and tag only after validation and maintainer approval.

## After the alpha

Deferred work is indexed in [post-alpha-backlog.md](post-alpha-backlog.md),
including automatic Trash expiry and maintenance scheduling, richer library
features, mobile and ML workstreams. See
[0002-background-processing-and-ml.md](decisions/0002-background-processing-and-ml.md)
for the background-processing direction.

## Branching

- `integration` is the active development branch.
- `main` holds validated releases.
- Feature branches are short-lived and merge back through pull requests. See
  [CONTRIBUTING.md](../CONTRIBUTING.md).

## Done means

Implementation satisfies agreed acceptance criteria, tests pass with recorded
evidence, docs reflect reality, changes are reviewed, and commit/push happens
only with human approval. An agent's completion report alone does not mean the
work is merged or released.
