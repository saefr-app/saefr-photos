# Self-hosting Saefr Photos with Docker Compose

This is the single-host, Immich-style deployment: PostgreSQL, Redis, the API and
a Caddy static/HTTPS front end. Only Caddy publishes host ports. PostgreSQL,
Redis and the API stay on an internal Docker network.

The stack lives in `docker/` and does **not** touch the root developer
`compose.yml`, `.env`, `storage/` or any running development containers.

## Prerequisites

- **Linux kernel 6.9 or newer.** The `linux-ext4-v1` storage profile uses
  `FS_IOC_GETFSUUID`; available on the current Fedora and Ubuntu kernels.
- **A local `ext4` filesystem** for the storage root. Bind mounts on `btrfs`,
  `XFS`, `ZFS`, NFS or SMB are rejected by the storage identity observer.
  Verify with:
  ```sh
  findmnt -T /srv/saefr-photos -o TARGET,FSTYPE
  ```
- **Docker Engine with Compose v2.20+** and permission to build images.
- **A writable storage directory** owned by the same UID/GID that runs the
  containers. The default is `1000:1000`.
- **Fedora/RHEL with SELinux:** relabel the bind mount by setting
  `SAEFR_STORAGE_MOUNT_OPTS=rw,Z` in `docker/.env`.
- **Ports** `8080` and `8443` free on the host for the local HTTPS default, or
  `80`/`443` for a public domain.
- **20 MiB or more of free space** per original upload plus thumbnails.

## Quickstart

### 1. Prepare an ext4 storage folder

```sh
sudo mkdir -p /srv/saefr-photos
sudo chown -R 1000:1000 /srv/saefr-photos
sudo chmod 700 /srv/saefr-photos
findmnt -T /srv/saefr-photos -o TARGET,FSTYPE   # must report ext4
```

The folder must be empty for a fresh installation. Do not point it at the
repository's `storage/` directory or at an existing development database.

### 2. Create the environment file

```sh
cp docker/.env.example docker/.env
$EDITOR docker/.env
```

Replace both `change_me_...` passwords. Keep `APP_ORIGIN` exactly equal to the
browser URL, including the published HTTPS port (`https://localhost:8443` by
default). Never commit `docker/.env`.

### 3. Run the one-command setup (interactive)

```sh
docker compose -f docker/compose.yml --env-file docker/.env run --rm setup
```

The setup command:

1. Applies pending database migrations.
2. Verifies the storage directory and creates `originals/` and `thumbnails/`.
3. Provisions fresh ext4 storage bindings and writes `/config/storage.env`.
4. Prompts twice for a hidden administrator password.

It needs a real terminal. Do not pipe its input/output. Run it once for a fresh
installation; the storage step is skipped when `/config/storage.env` already
exists.

### 4. Start the stack

```sh
docker compose -f docker/compose.yml --env-file docker/.env up -d
```

Open `https://localhost:8443` and sign in with `SAEFR_ADMIN_USERNAME`
(`admin` by default).

The first visit shows a certificate warning because Caddy uses its own internal
CA. Trust Caddy's root certificate from the `caddy_data` volume if you want a
clean browser experience, or use a public domain as described below.

## HTTPS modes

### Local self-signed HTTPS (default)

```dotenv
SAEFR_SITE_ADDRESS=https://localhost
SAEFR_TLS_DIRECTIVE=tls internal
SAEFR_HTTPS_PORT=8443
APP_ORIGIN=https://localhost:8443
```

### Public domain with automatic Let's Encrypt HTTPS

Point DNS at the host, open ports 80 and 443, then set:

```dotenv
SAEFR_SITE_ADDRESS=photos.example.com
SAEFR_TLS_DIRECTIVE=
SAEFR_HTTPS_PORT=443
SAEFR_HTTP_PORT=80
APP_ORIGIN=https://photos.example.com
```

The blank `SAEFR_TLS_DIRECTIVE` disables `tls internal`, so Caddy performs ACME
issuance automatically. `APP_ORIGIN` and `SAEFR_SITE_ADDRESS` must describe the
same public HTTPS origin.

## Verification

```sh
docker compose -f docker/compose.yml --env-file docker/.env ps
curl -k https://localhost:8443/health
curl -k https://localhost:8443/health/ready
```

`/health` proves the API process is up. `/health/ready` requires PostgreSQL.

After the stack is running, the alpha smoke test can create, read, trash and
permanently delete one disposable 1×1 PNG:

```sh
SAEFR_API_URL=https://localhost:8443 \
SAEFR_ORIGIN=https://localhost:8443 \
SAEFR_ADMIN_USERNAME=admin \
SAEFR_ADMIN_PASSWORD='<the password you entered>' \
NODE_TLS_REJECT_UNAUTHORIZED=0 \
node server/scripts/alpha-smoke.mjs
```

`NODE_TLS_REJECT_UNAUTHORIZED=0` is only for the local self-signed certificate;
never use it against a public deployment.

## Operations

```sh
# Follow logs
docker compose -f docker/compose.yml --env-file docker/.env logs -f

# Rebuild after pulling code changes
docker compose -f docker/compose.yml --env-file docker/.env build
docker compose -f docker/compose.yml --env-file docker/.env up -d

# Stop without deleting data
docker compose -f docker/compose.yml --env-file docker/.env down
```

Persistent data lives in the named volumes `db_data`, `redis_data`, `config`,
`caddy_data` and `caddy_config`, plus the host storage directory
`SAEFR_STORAGE_ROOT`. Back up all of them together; the database and the
storage bindings in `config` describe the same installation and must be
restored as a set.

## Security invariants

- `server` and `setup` run unprivileged as `SAEFR_UID:SAEFR_GID` with
  `cap_drop: [ALL]`, `no-new-privileges:true` and a read-only root filesystem.
- `server:3000`, `database:5432` and `redis:6379` are never published on the
  host.
- Only Caddy publishes ports. It terminates TLS, forwards the browser `Origin`
  and proxies `/api/*` and `/health*` to the API.
- The API requires `NODE_ENV=production` and an exact `https://` `APP_ORIGIN`.
- Redis requires a password and never evicts queue data.

## Troubleshooting

**Storage root not writable** — `setup` reports the container UID/GID. Chown
the host folder to `${SAEFR_UID}:${SAEFR_GID}` and, on Fedora/RHEL, set
`SAEFR_STORAGE_MOUNT_OPTS=rw,Z`.

**`Storage provisioning unavailable`** — most often the kernel is older than
6.9, the folder is not on `ext4`, the role directories are not empty, or the
database already contains assets or storage bindings. Fresh provisioning only
works on a new installation.

**Custom `SAEFR_UID`/`SAEFR_GID`** — the named `config` volume is initialized
for `1000:1000`. If you run with another UID/GID, pre-create and chown it once:
```sh
docker volume create saefr-photos-alpha_config
docker run --rm -v saefr-photos-alpha_config:/config alpine \
  sh -c 'chown -R 1001:1001 /config && chmod 700 /config'
```

**`An interactive terminal is required`** — run `setup` directly from a real
terminal without redirecting stdin/stdout.

**Address already in use** — change `SAEFR_HTTP_PORT` / `SAEFR_HTTPS_PORT` and
update `APP_ORIGIN` to match the new HTTPS port.
