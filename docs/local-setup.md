# Alpha-1 local setup (prototype/test data only)

**Status:** Local runbook for a **fresh** prototype installation. It is not an
upgrade, migration or recovery procedure for an existing installation.

> **Stop before using existing data.** Do not run these commands against the
> existing `saefr_photos` database, the repository `storage/` directory, or any
> real media. The commands create database rows and storage markers. Use a new
> database name and a new, empty storage root. Never run `docker compose down -v`.

This runbook was checked against the current source in `server/src/`. The
operator CLIs deliberately do **not** load `.env`; each command reads its own
environment variables from the shell.

## Prerequisites

- Linux with Node.js 24 (`.nvmrc`), npm, Docker with Compose, and an interactive
  terminal (TTY).
- `cc` plus Linux UAPI headers, because `npm run build` compiles the native
  storage observer on Linux.
- An **ext4** filesystem for the storage root. The M12 storage profile is
  `linux-ext4-v1`; btrfs, tmpfs, overlayfs and other filesystems are rejected.
- A fresh PostgreSQL database with no assets, deletion receipts or storage
  binding.

Check the toolchain and filesystem:

```bash
node --version          # v24.x
cc --version
findmnt -T /path/to/storage -o FSTYPE -n   # must print: ext4
```

A checkout on btrfs is fine for source code, but its `storage/` directory is not
a valid storage root for this runbook. Use a separate ext4 path. Do not format or
mount a filesystem as part of this procedure unless you have reviewed that
operation separately.

## 1. Configure `.env` and create empty role directories

From the repository root:

```bash
cp .env.example .env
chmod 600 .env
```

Edit `.env` and set at least:

- `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`
- `SAEFR_REDIS_PASSWORD` (Compose interpolates this into `redis-server
--requirepass`; Compose fails closed if it is missing)
- `STORAGE_ROOT` to the absolute ext4 storage root, for example
  `/srv/saefr-alpha/storage`
- `APP_ORIGIN=http://localhost:5173` for the Vite development proxy

Leave `STORAGE_ID`, `STORAGE_ORIGINALS_BINDING_ID` and
`STORAGE_THUMBNAILS_BINDING_ID` empty until step 3. The provisioning command
generates them.

Create the two role directories. They must be empty: the provisioner rejects any
file, including `.gitkeep`, and rejects symlinked path components.

```bash
export STORAGE_ROOT=/srv/saefr-alpha/storage
sudo install -d -o "$USER" -g "$USER" -m 700 \
  "$STORAGE_ROOT/originals" "$STORAGE_ROOT/thumbnails"

findmnt -T "$STORAGE_ROOT" -o FSTYPE -n   # must print: ext4
test -z "$(ls -A "$STORAGE_ROOT/originals")" &&
  test -z "$(ls -A "$STORAGE_ROOT/thumbnails")" &&
  echo "role directories are empty"
```

Use a new database name, for example `saefr_alpha`. If you reuse the Compose
PostgreSQL server, create a separate database and never drop the existing one:

```bash
docker compose up -d database
docker compose exec database \
  psql -U saefr -d postgres -c 'CREATE DATABASE saefr_alpha;'
```

Replace `saefr` with your `POSTGRES_USER` if you changed it. Then set
`POSTGRES_DB=saefr_alpha` in `.env`. Creating a new database does not alter the
existing `saefr_photos` database.

## 2. Start PostgreSQL and Redis

```bash
docker compose up -d
docker compose ps
```

Both `saefr-photos-db` and `saefr-photos-redis` should be running. Redis is bound
to `127.0.0.1:6379`, uses `appendonly yes`, `--maxmemory-policy noeviction`, and
requires the configured password.

```bash
# Unauthenticated access must be refused:
docker compose exec redis redis-cli ping
# Expected: NOAUTH Authentication required.

# With the password from .env exported in your shell:
docker compose exec redis redis-cli -a "$SAEFR_REDIS_PASSWORD" \
  --no-auth-warning ping
# Expected: PONG
```

Redis is not used by the API server in this milestone. Do not start the worker.

## 3. Migrate, provision storage, and create the first administrator

Run all npm commands from `server/`.

### 3a. Database migrations

The migration CLI reads only `MIGRATION_POSTGRES_*`; it does not read `.env`.

```bash
cd server

export MIGRATION_POSTGRES_HOST=127.0.0.1
export MIGRATION_POSTGRES_PORT=5432
export MIGRATION_POSTGRES_DB=saefr_alpha
export MIGRATION_POSTGRES_USER=saefr
export MIGRATION_POSTGRES_PASSWORD='replace-with-local-password'

npm run db:migrate -- --confirm-database=saefr_alpha
npm run db:status
```

`db:status` must show every migration as `applied`. The migration runner refuses
PostgreSQL versions other than 18.

### 3b. Fresh storage provisioning

The storage operator reads only `STORAGE_OPERATOR_*` variables:
`STORAGE_OPERATOR_ROOT` plus the five `STORAGE_OPERATOR_POSTGRES_*` settings. It
requires a TTY, an absolute root,
an exact `--confirm-database`, and an exact `--confirm-root`. It also requires
the `asset`, `asset_deletion` and `storage_binding` tables to be empty, and both
role directories to be empty.

```bash
export STORAGE_OPERATOR_POSTGRES_HOST=127.0.0.1
export STORAGE_OPERATOR_POSTGRES_PORT=5432
export STORAGE_OPERATOR_POSTGRES_DB=saefr_alpha
export STORAGE_OPERATOR_POSTGRES_USER=saefr
export STORAGE_OPERATOR_POSTGRES_PASSWORD='replace-with-local-password'
export STORAGE_OPERATOR_ROOT=/srv/saefr-alpha/storage

npm run storage:provision-fresh -- \
  --confirm-database=saefr_alpha \
  --confirm-root="$STORAGE_OPERATOR_ROOT"
```

On success it prints one JSON object, for example:

```json
{
  "storageId": "...",
  "originalsBindingId": "...",
  "thumbnailsBindingId": "..."
}
```

Copy those three values into `.env` under the matching names:

```dotenv
STORAGE_ID=<storageId>
STORAGE_ORIGINALS_BINDING_ID=<originalsBindingId>
STORAGE_THUMBNAILS_BINDING_ID=<thumbnailsBindingId>
STORAGE_ORIGINALS_PROFILE=linux-ext4-v1
STORAGE_THUMBNAILS_PROFILE=linux-ext4-v1
```

The command also writes `.saefr-storage.json` into each role directory. Do not
edit, copy or move those marker files. If provisioning fails, do not rerun
blindly: a partial marker may remain and must be inspected first.

### 3c. First administrator

The auth operator reads only `AUTH_ADMIN_POSTGRES_*` and requires a TTY.

```bash
export AUTH_ADMIN_POSTGRES_HOST=127.0.0.1
export AUTH_ADMIN_POSTGRES_PORT=5432
export AUTH_ADMIN_POSTGRES_DB=saefr_alpha
export AUTH_ADMIN_POSTGRES_USER=saefr
export AUTH_ADMIN_POSTGRES_PASSWORD='replace-with-local-password'

npm run auth:bootstrap -- \
  --confirm-database=saefr_alpha \
  --username=admin
```

It prompts twice for a password without echoing it. The password must be 15–128
characters and must not be one of the small built-in common-password entries.
The username is canonicalized to lowercase and must be 3–64 characters. This
command succeeds only when the database has no users.

## 4. Start the API and verify

From `server/`:

```bash
npm run start:dev
```

In another shell:

```bash
curl -fsS http://127.0.0.1:3000/health
# {"status":"ok","service":"saefr-photos"}

curl -fsS http://127.0.0.1:3000/health/ready
# {"status":"ok","database":"connected"}
```

The actual routes are `/health` and `/health/ready`; there is no
`/api/v1/health` route in the current controller.

Check that the binding row and both markers exist:

```bash
docker compose exec database psql -U saefr -d saefr_alpha -c \
  'select storage_id, originals_binding_id, thumbnails_binding_id, storage_layout_version from storage_binding;'
# Replace -U saefr with your POSTGRES_USER if you changed it.

test -s /srv/saefr-alpha/storage/originals/.saefr-storage.json &&
  test -s /srv/saefr-alpha/storage/thumbnails/.saefr-storage.json &&
  echo "both role markers exist"
```

### Readiness limitation in the current baseline

`GET /health/ready` checks PostgreSQL connectivity only. On exact M12 schema
history, `server/src/main.ts` also calls `M12ApplicationReadinessService.assess()`,
which returns `media-ready` or `metadata-only`, but the result is neither logged
nor exposed by the health endpoint. Therefore:

- A `200` from `/health/ready` proves the database is reachable.
- It does **not** prove that storage is `media-ready`.
- There is currently no HTTP response that distinguishes `media-ready` from
  `metadata-only`. A real authenticated upload and original read is the only
  end-to-end proof. Adding a bounded storage-readiness field to the health
  response is a separate API change and is not part of this milestone.

### Repeatable W2–W6 smoke script

`server/scripts/alpha-smoke.mjs` is a dependency-free Node script that checks the
running API end to end: readiness, administrator login, `/me`, CSRF rejection,
multipart upload, asset list, thumbnail and original download (byte-for-byte),
Trash → restore → Trash, permanent deletion with an `If-Match` precondition,
administrator user creation and disablement, and logout.

It creates one 1×1 PNG test asset and permanently deletes it. By default it also
creates a timestamped ordinary user and disables it; pass `--skip-w6` to omit
those checks. There is no API endpoint to delete a user, so the disabled
temporary account remains in the database.

From `server/`, with the API already running:

```bash
export SAEFR_API_URL=http://127.0.0.1:3000
export SAEFR_ORIGIN=http://localhost:5173
export SAEFR_ADMIN_USERNAME=admin
read -rsp 'Administrator password: ' SAEFR_ADMIN_PASSWORD; echo
export SAEFR_ADMIN_PASSWORD

npm run smoke:alpha
# Skip the W6 administrator-user checks:
# npm run smoke:alpha -- --skip-w6

unset SAEFR_ADMIN_PASSWORD
```

- `SAEFR_ORIGIN` must exactly match the server's `APP_ORIGIN`; the default
  `http://localhost:5173` matches the `.env.example` Vite proxy value.
- The script reads environment variables only. It does not load `.env`, start
  services, mount disks, run migrations, or read storage binding identifiers.
- Passwords, cookie values and CSRF tokens are never printed. On failure it
  prints the step, HTTP status and a sanitized server message.
- Run it against a **fresh disposable alpha database**, never the existing
  development database or real media.
- `SAEFR_SMOKE_TIMEOUT_MS` optionally overrides the per-request timeout
  (default `30000` ms).

## 5. Stop

Stop the development server with `Ctrl-C`, then:

```bash
docker compose stop
```

Do not use `docker compose down -v`, do not remove the named volumes, and do not
delete the database or storage root unless you have a reviewed recovery plan.

## 6. Browser E2E checks (disposable environment)

The Playwright Chromium core-flow suite from `web/` runs against the real API
and a disposable PostgreSQL 18 container on Windows, Linux, and macOS. It does
not read `.env`, start the Compose stack, or touch the development database,
`storage/`, or any existing media. Requirements: Node.js 24 (`.nvmrc`), Docker,
and dependencies installed in both `server/` and `web/`.

```bash
cd web
npm run test:e2e:setup    # one-time Playwright Chromium install; add -- --with-deps on Linux
npm run test:e2e          # full Chromium suite
```

The runner builds the server and web app, starts a randomly named `postgres:18`
container on a random loopback port with a temporary database, creates a
temporary storage root, seeds disposable owner and foreign accounts, and starts
the API and built web app on random loopback ports. A successful run removes
the container and temporary storage even when tests fail.

The harness uses a synthetic storage observer and portable provider that keep
the same marker and binding verification contract as production while mapping
`originals` and `thumbnails` to ordinary directories. This is a test-only
profile; production still requires the `linux-ext4-v1` profile on ext4.

Covered flows: sign-in error/success, JPEG upload/timeline, Mosaic/Grid layout
switching, viewer/EXIF drawer and Escape handling, Trash/Undo/Restore/permanent
delete, owner isolation (UI and API), and theme persistence across reloads.
Partially implements
[#49](https://github.com/saefr-app/saefr-photos/issues/49) (Chromium core for
0.1.1); the issue stays open for Firefox, WebKit, and accessibility checks in
`v0.2.0-beta`.

## Exact failure modes

| Message / symptom                                                       | Cause                                                                                                                                                                                          |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Set SAEFR_REDIS_PASSWORD in .env` from Compose                         | `SAEFR_REDIS_PASSWORD` is missing; Compose interpolates it for every command that parses the file.                                                                                             |
| `Storage provisioning unavailable; inspect operator prerequisites.`     | Generic sanitized failure: missing TTY, non-ext4 filesystem, non-empty role directory, symlinked path, non-empty database tables, missing migration history, or mismatched confirmation flags. |
| `Storage schema unavailable`                                            | The M12 migration history is incomplete; run `db:migrate` first.                                                                                                                               |
| `First administrator already initialized.`                              | The database already has a user. Use `npm run auth:recover` only after reviewing the existing account.                                                                                         |
| `Migration requires --confirm-database matching MIGRATION_POSTGRES_DB.` | The flag and `MIGRATION_POSTGRES_DB` differ.                                                                                                                                                   |
| Startup fails before listening                                          | The managed schema/history is absent or incompatible. Startup does not run migrations.                                                                                                         |
