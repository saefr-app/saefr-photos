# Alpha-1 — Clean baseline, local Compose and storage bootstrap report

- **Status:** Draft; awaiting review. Nothing is committed.
- **Branch and base commit:** `feat/m14-alpha-prototype` at `cddbe53b58f64e2be9d2894e5473a245fbab7c27`
- **Date:** 2026-11-29

## Goal and acceptance criteria

Add a local-only Redis service beside the existing PostgreSQL service, document
the missing storage/Redis/origin environment variables, and provide an exact
fresh-install runbook for prototype/test data.

- [x] Existing `postgres:18` service preserved unchanged.
- [x] `redis:7.4` service added on `127.0.0.1`, with password support, named
      volume, `appendonly yes` and `--maxmemory-policy noeviction`.
- [x] `.env.example` documents storage binding, Redis and `APP_ORIGIN`.
- [x] `docs/development/alpha-local-setup.md` created from actual CLI source.
- [x] `npm run build`, `npm run typecheck`, `npm run lint` and `npm test` pass.
- [ ] Runtime `docker compose up -d`, migrations, storage provisioning and admin
      bootstrap were **not** executed against the development environment.

## Changed files

| Path                                    | Change                                                                | Reason                                                   |
| --------------------------------------- | --------------------------------------------------------------------- | -------------------------------------------------------- |
| `compose.yml`                           | Added `redis:7.4` service and `saefr_photos_redis_data` named volume. | Local Redis for upcoming BullMQ work.                    |
| `.env.example`                          | Added storage binding, Redis and Vite-origin placeholders/comments.   | Missing configuration was undocumented.                  |
| `docs/development/alpha-local-setup.md` | New fresh-install runbook.                                            | Exact local bootstrap procedure for prototype/test data. |
| `docs/development/alpha-1-report.md`    | This report.                                                          | Milestone evidence and unresolved risks.                 |

## Technical decisions

- Compose interpolates `SAEFR_REDIS_PASSWORD` directly into
  `redis-server --requirepass`, so the Compose service and the existing worker
  configuration use one variable name. Compose fails closed if it is unset.
- Redis publishes only `127.0.0.1:6379`; the PostgreSQL port mapping was not
  changed.
- `APP_ORIGIN` now documents `http://localhost:5173` for the future Vite proxy.
  This is a development example only. It means unsafe requests with an origin of
  `127.0.0.1:3000` are rejected by the existing exact-Origin check; no
  enforcement code was changed.
- The runbook uses a dedicated empty ext4 storage root instead of the repository
  `storage/` directory. The provisioner requires both role directories to be
  empty and rejects non-ext4 filesystems.
- The migration, storage and auth operator CLIs do not load `.env`; the runbook
  exports their separate `MIGRATION_POSTGRES_*`, `STORAGE_OPERATOR_*` and
  `AUTH_ADMIN_POSTGRES_*` variables explicitly.

## Verification results

All npm commands were run from `server/` on Node.js `v24.22.0`.

| Command                             | Environment                    | Outcome | Notes                                                                                                                                                                             |
| ----------------------------------- | ------------------------------ | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm ci`                            | Local, existing `node_modules` | PASS    | Existing `node_modules` was stale and lacked `bullmq`/`ioredis`; lockfile-exact reinstall added 308 packages. 10 audit advisories reported (2 low, 8 moderate); no audit fix run. |
| `npm run build`                     | Local                          | PASS    | `nest build` and native observer build both completed.                                                                                                                            |
| `npm run typecheck`                 | Local                          | PASS    | `tsc --noEmit -p tsconfig.json`.                                                                                                                                                  |
| `npm run lint`                      | Local                          | PASS    | `oxlint --type-aware src/ test/`.                                                                                                                                                 |
| `npm test`                          | Local, unit tests              | PASS    | 30 test files, 294 tests passed. Expected error/warn log lines from negative-path tests.                                                                                          |
| `docker compose ... config --quiet` | Local, synthetic env file      | PASS    | Used a temporary `/tmp/opencode/compose-alpha.env`; did not read `.env`.                                                                                                          |
| `prettier --check`                  | Local                          | PASS    | `compose.yml`, the new runbook and this report.                                                                                                                                   |
| `git diff --check`                  | Local                          | PASS    | No whitespace errors.                                                                                                                                                             |

`git -c core.fsmonitor=false -c core.hooksPath=/dev/null diff --stat`:

```text
 .env.example | 31 ++++++++++++++++++++++++++++++-
 compose.yml  | 24 +++++++++++++++++++++++-
 2 files changed, 53 insertions(+), 2 deletions(-)
```

The new runbook and report are untracked, so they do not appear in that diff.

## Security and data safety

- `.env` was not read, edited or staged.
- No file in `storage/` was listed, opened or modified. Only the directory's
  filesystem type was queried with `stat -f` to confirm it is not ext4.
- No migration, storage-provisioning, auth-bootstrap or deletion command was run.
- No Docker service was started; only `docker compose config` was evaluated with
  a synthetic environment file.
- A repository-wide grep for Redis terms incidentally surfaced one matching line
  from `docs/development/milestone-13-spec.md`. That file was not opened, edited
  or staged; the match was not used in this change.
- No branch switch, commit, push or deployment occurred.
- The existing PostgreSQL volume, named volumes and development media were not
  touched.

## Findings and remaining risks

- **Branch mismatch:** the task named `feat/alpha-prototype`, but the checkout is
  `feat/m14-alpha-prototype`. The branch was not switched.
- **Health route mismatch:** the requested `GET /api/v1/health/ready` does not
  exist. The controller serves `GET /health` and `GET /health/ready`.
- **No media-readiness signal:** `/health/ready` checks PostgreSQL only.
  `M12ApplicationReadinessService.assess()` runs at startup on exact M12 history
  but its `media-ready`/`metadata-only` result is neither logged nor exposed.
  The runbook documents this gap rather than claiming a successful media-ready
  check.
- **Host filesystem:** this checkout and its `storage/` directory are on btrfs.
  Fresh provisioning requires ext4 and was not attempted. A dedicated ext4
  mount is required for a real local media-ready prototype.
- **Compose prerequisite:** because `SAEFR_REDIS_PASSWORD` is required by
  interpolation, an existing `.env` must gain that variable manually before any
  `docker compose` command. The runbook states this.
- **Repo storage is not provisionable as-is:** `storage/originals` and
  `storage/thumbnails` contain tracked `.gitkeep` files, and the existing
  directory may contain real media. The provisioner requires empty role
  directories; use a separate root.
- **Runtime Compose not exercised:** Redis startup, AOF persistence, password
  enforcement and volume behavior were validated by configuration only, not by
  starting the container.
- **Dependency advisories:** `npm ci` reported 10 advisories. No automatic
  remediation was applied because that would be outside this milestone.

## Reproduction

```bash
cd /home/kartik/Saefr/saefr-photos/server
npm ci
npm run build
npm run typecheck
npm run lint
npm test
```

Compose validation without reading the real `.env`:

```bash
cd /home/kartik/Saefr/saefr-photos
printf 'POSTGRES_DB=test_db\nPOSTGRES_USER=test_user\nPOSTGRES_PASSWORD=test_pw\nSAEFR_REDIS_PASSWORD=test_redis_pw\n' \
  > /tmp/opencode/compose-alpha.env
docker compose --env-file /tmp/opencode/compose-alpha.env -f compose.yml config --quiet
```

The full fresh-install procedure is in
[`alpha-local-setup.md`](alpha-local-setup.md).

## Review gate

- [ ] Maintainer reviewed diff
- [x] Required automated tests passed
- [x] Documentation updated
- [ ] Commit/push explicitly approved
- [ ] Next milestone not started before approval
