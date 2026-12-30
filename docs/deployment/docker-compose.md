# Self-hosting Saefr Photos with Docker Compose

This is the single-host, Immich-style deployment: PostgreSQL, Redis, the API,
the background worker (metadata extraction and automatic Trash expiry), and a
Caddy static/HTTPS front end. Only Caddy publishes host ports. PostgreSQL,
Redis, and the API stay on an internal Docker network with no route to or from
the host.

You only need two files in an empty directory — `docker-compose.yml` and
`.env` — plus Docker. No `git clone` required.

## Step 0: Requirements

- **`x86_64` (`linux/amd64`) host for `v0.1.0-alpha`.** The release images are
  published for `linux/amd64` only; `linux/arm64` support is planned post-Alpha.
- **Linux kernel 6.9 or newer.** The `linux-ext4-v1` storage profile uses
  `FS_IOC_GETFSUUID`, available on current Fedora and Ubuntu kernels.
- **A local `ext4` filesystem** for the storage root. Bind mounts on `btrfs`,
  `XFS`, `ZFS`, NFS, or SMB are rejected by the storage identity observer.
- **Docker Engine with Compose v2.20 or newer.**
- **A writable storage directory** owned by the same UID/GID that runs the
  containers (default `1000:1000`, configurable via `SAEFR_UID`/`SAEFR_GID`).
- **Hardware:** at least 2 vCPUs and 1–2 GB RAM for a modest personal setup;
  2–4 vCPUs and 4+ GB RAM recommended for smoother concurrent thumbnailing
  and metadata extraction. Allow roughly 5–15% extra space for thumbnails
  and database indexes on top of your originals.
- **Ports** `8080` and `8443` free on the host for the local HTTPS default,
  or `80`/`443` for a public domain.
- **Fedora/RHEL with SELinux:** relabel the bind mount by setting
  `SAEFR_STORAGE_MOUNT_OPTS=rw,Z` in `.env`.

## Step 1: Prepare the Storage Directory

```sh
sudo mkdir -p /srv/saefr-photos
sudo chown -R 1000:1000 /srv/saefr-photos
sudo chmod 700 /srv/saefr-photos
findmnt -T /srv/saefr-photos -o TARGET,FSTYPE   # must report ext4
```

The folder must be empty for a fresh installation. Do not point it at a
development checkout's `storage/` directory.

## Step 2: Download the Release Files

```sh
mkdir saefr-photos
cd saefr-photos
wget -O docker-compose.yml https://github.com/saefr-app/saefr-photos/releases/download/v0.1.0-alpha/docker-compose.yml
wget -O example.env https://github.com/saefr-app/saefr-photos/releases/download/v0.1.0-alpha/example.env
cp example.env .env
```

### Building locally from source

Clone the repository instead, then layer the build override on top of the
release Compose file so images are built from source rather than pulled
from GHCR:

```sh
git clone https://github.com/saefr-app/saefr-photos.git
cd saefr-photos
cp docker/.env.example docker/.env
$EDITOR docker/.env
docker compose -f docker/compose.yml -f docker/compose.build.yml --env-file docker/.env build
```

For the remaining steps in this mode, prefix Compose commands with
`-f docker/compose.yml -f docker/compose.build.yml --env-file docker/.env`
in place of plain `docker compose`.

## Step 3: Configure `.env`

Edit `.env` and replace every placeholder. The required settings are:

| Variable | Required | Notes |
| --- | --- | --- |
| `SAEFR_STORAGE_ROOT` | Yes | Host `ext4` directory from Step 1, for example `/srv/saefr-photos`. |
| `SAEFR_UID`, `SAEFR_GID` | Yes | UID/GID the containers run as. The storage root must be owned by this pair. |
| `APP_ORIGIN` | Yes | Exact browser origin, including port, with no trailing slash. |
| `POSTGRES_PASSWORD` | Yes | Long random secret for the database. |
| `SAEFR_REDIS_PASSWORD` | Yes | Long random secret for the internal Redis instance. |
| `SAEFR_VERSION` | No | Release to run (default `v0.1.0-alpha`). |
| `SAEFR_HTTP_PORT`, `SAEFR_HTTPS_PORT` | No | Host ports published by Caddy (defaults `8080`, `8443`). |
| `SAEFR_ADMIN_USERNAME` | No | First administrator username created by setup (default `admin`). |
| `SAEFR_METADATA_ENABLED` | No | Set to `false` to disable background EXIF/metadata extraction. |
| `SAEFR_TRASH_EXPIRY_ENABLED` | No | Automatic Trash deletion worker (default `true` in Compose). Set to `false` to disable it everywhere. |
| `SAEFR_TRASH_RETENTION_DAYS` | No | Deployment-wide Trash retention in days, `0`..`3650` (default `30`; `0` disables auto-expiry by default). Users can override this per account in Account settings. |
| `SAEFR_STORAGE_MOUNT_OPTS` | No | Storage bind mount options (default `rw`). The worker needs read/write/delete access for automatic Trash expiry, so the default includes `rw`; use `rw,Z` on SELinux hosts. |

For the default local setup, keep the self-signed HTTPS values and make
`APP_ORIGIN` match the published HTTPS port exactly:

```dotenv
SAEFR_SITE_ADDRESS=https://localhost
SAEFR_TLS_DIRECTIVE=tls internal
SAEFR_HTTPS_PORT=8443
APP_ORIGIN=https://localhost:8443
```

Never commit `.env`. The API also requires an exact HTTPS `APP_ORIGIN` in
production, so plain-HTTP browser origins are rejected by design.

## Step 4: First-Time Setup

```sh
docker compose run --rm setup
```

This interactive command (run it once, from a real terminal — do not pipe
its input or output):

1. Applies pending database migrations.
2. Verifies the storage directory is on `ext4` and creates `originals/` and
   `thumbnails/` inside it.
3. Provisions fresh storage bindings and writes `/config/storage.env` in the
   `config` volume. See [storage operations](../storage-operations.md) for
   how binding verification works.
4. Prompts twice for a hidden administrator password and creates the first
   administrator account named by `SAEFR_ADMIN_USERNAME`.

Storage provisioning is skipped on later runs when `/config/storage.env`
already exists. Database migration history and recovery rules are covered in
[database migrations](../database-migrations.md).

## Step 5: Start Saefr Photos and Sign In

```sh
docker compose up -d
docker compose ps
```

Open `https://localhost:8443` (or your exact `APP_ORIGIN`) and sign in with
the administrator you created. The first visit shows a browser certificate
warning because the default mode uses Caddy's internal CA (`tls internal`).
That is expected for a trusted local setup: continue past the warning, or
trust Caddy's root certificate from the `caddy_data` volume for a clean
browser experience.

Verify the API through the published edge:

```sh
curl -k https://localhost:8443/health
curl -k https://localhost:8443/health/ready
```

`/health` proves the API process is up; `/health/ready` additionally
requires PostgreSQL.

### Automatic Trash expiry and retention

The `worker` service runs automatic Trash expiry by default in this Compose
stack (`SAEFR_TRASH_EXPIRY_ENABLED=true`) and mounts the storage root read-write
so it can remove expired originals and thumbnails. Expired items are deleted
through the same journal-gated permanent-deletion path as manual deletion.

- **Deployment default.** `SAEFR_TRASH_RETENTION_DAYS` defaults to `30` and
  accepts integers from `0` to `3650`; `0` disables automatic deletion by
  default. The API and worker must receive the same value (Compose passes it to
  both).
- **Per-account override.** Each user can open **Settings → Account → Trash
  retention** to inherit the deployment default, disable auto-deletion for
  their account (`0`), or choose a custom whole number of days from `1` to
  `3650`. The effective value is stored on the account; `0` disables expiry for
  that account's items.
- **Remaining time.** Trash shows the remaining days for each item based on
  `trashed_at` plus the effective retention. Restoring an item removes it from
  Trash and clears its expiry clock; trashing it again starts a new clock.
- **Sweep behavior.** The worker checks the storage binding first and fails
  closed with no deletions if verification fails. It processes due items
  oldest-first in bounded batches, rechecks retention/ownership inside the
  deletion transaction, and tolerates downtime by detecting overdue items on
  the next sweep.
- **Disabling.** Set `SAEFR_TRASH_EXPIRY_ENABLED=false` in `.env` and restart
  (`docker compose up -d`) to disable the expiry worker completely. Users can
  still delete Trash items manually. Deletion receipts left pending by an
  interrupted execution require explicit retry; there is no automatic retry
  scheduler.

## Step 6: Remote Access

### Public domain with automatic HTTPS

Point DNS at the host, open ports 80 and 443, then set:

```dotenv
SAEFR_SITE_ADDRESS=photos.example.com
SAEFR_TLS_DIRECTIVE=
SAEFR_HTTP_PORT=80
SAEFR_HTTPS_PORT=443
APP_ORIGIN=https://photos.example.com
```

The blank `SAEFR_TLS_DIRECTIVE` disables `tls internal`, so Caddy obtains
and renews a Let's Encrypt certificate automatically. Restart with
`docker compose up -d`. Keep the installation on HTTPS: production requires
an exact HTTPS `APP_ORIGIN` and secure session cookies.

### Private access with Tailscale or WireGuard

Run the stack only on your tailnet or VPN interface and reach it at its
private hostname or IP. Keep `APP_ORIGIN` exactly equal to the HTTPS URL you
use in the browser. Plain-HTTP LAN access is not supported in `v0.1.0-alpha`;
trusted reverse-proxy and LAN modes are tracked as deferred work.

## Step 7: Updating

```sh
docker compose pull
docker compose run --rm migrate
docker compose up -d
```

`pull` fetches the images for the `SAEFR_VERSION` set in `.env`. The
non-interactive `migrate` service then applies any pending database
migrations (it exits cleanly when the database is already up to date and
never touches accounts or storage). Finally `up -d` recreates the changed
services. To move to a new release, bump `SAEFR_VERSION` in `.env` first.

## Step 8: Backups and Useful Commands

```sh
# Follow logs
docker compose logs -f

# Restart a single service
docker compose restart server

# Stop without deleting data
docker compose down

# Start again
docker compose up -d
```

Persistent data lives in the named volumes `saefr-photos_db_data`,
`saefr-photos_redis_data`, `saefr-photos_config`, `saefr-photos_caddy_data`,
and `saefr-photos_caddy_config`, plus the host storage directory named by
`SAEFR_STORAGE_ROOT`. Back up the storage root, the database, and the
`/config` volume **together**: the database and the storage bindings in
`config` describe the same installation and must be restored as a set. For
operator primitives such as historical adoption and location
re-establishment, see [storage operations](../storage-operations.md).

## Security invariants

- `server`, `worker`, `setup`, and `migrate` run unprivileged as
  `SAEFR_UID:SAEFR_GID` with `cap_drop: [ALL]`, `no-new-privileges:true`, a
  read-only root filesystem, and a `/tmp` tmpfs. The one exception is the
  short-lived `config-init` service, which runs as root with
  `cap_drop: [ALL]` plus `CHOWN` and `DAC_OVERRIDE` (without the latter it
  cannot even enter the `0700` `/config` folder owned by another UID),
  solely to hand `/config` to `SAEFR_UID:SAEFR_GID` before the other
  services start; it publishes no ports and exits immediately. No
  capability is added to any long-running service. The worker's storage bind
  mount is read-write so automatic Trash expiry can delete expired media; its
  container root filesystem remains read-only.
- `server:3000`, `database:5432`, and `redis:6379` are never published on
  the host; only Caddy publishes ports. It terminates TLS and proxies
  `/api/*` and `/health*` to the API.
- The API requires `NODE_ENV=production` and an exact HTTPS `APP_ORIGIN`.
  Session cookies are `__Host-` prefixed and `Secure`.
- Redis requires a password and never evicts queue data.

## Common Issues / Troubleshooting

**Storage is not on ext4** — `setup` fails closed with a storage
provisioning error. Point `SAEFR_STORAGE_ROOT` at a local `ext4` directory
and confirm with `findmnt -T <path> -o FSTYPE`. Network shares and `btrfs`
bind mounts are rejected by design.

**Storage root not writable** — `setup` reports the container UID/GID. Chown
the host folder to match, for example
`sudo chown -R 1000:1000 <host-storage-root>`, keeping the pair equal to
`SAEFR_UID:SAEFR_GID`. On Fedora/RHEL also set
`SAEFR_STORAGE_MOUNT_OPTS=rw,Z` so SELinux relabels the bind mount.

**Custom `SAEFR_UID`/`SAEFR_GID`** — nothing extra to do. A fresh `config`
volume starts out owned by `1000:1000`, so the stack includes a short-lived
`config-init` service that runs before `setup`, `server`, and `worker`,
hands `/config` to your `SAEFR_UID:SAEFR_GID`, and exits. It is the only
service allowed to run as root, and only to `chown` — the long-running
services stay non-root with `cap_drop: [ALL]`. `config-init` is idempotent:
on later starts, when `/config` already has the right owner, it changes
nothing. (The storage *directory* on the host is separate: Step 1 ownership
of `SAEFR_STORAGE_ROOT` is still yours to set.)

**Address already in use** — change `SAEFR_HTTP_PORT` / `SAEFR_HTTPS_PORT`
and update `APP_ORIGIN` to match the new HTTPS port exactly.

**Self-signed certificate warning** — expected in the default local mode.
Either continue past it on a trusted local setup, trust Caddy's root
certificate, or switch to a public domain as in Step 6.

**`An interactive terminal is required`** — run `setup` directly from a
real terminal without redirecting stdin/stdout. The `migrate` service is
the non-interactive alternative for migrations only.
