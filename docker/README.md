# `docker/` - self-host container assets

Supporting files for the self-host Compose stack.

| File                        | Purpose                                                                    |
| --------------------------- | -------------------------------------------------------------------------- |
| `compose.yml`               | Standalone single-host stack (GHCR images): Caddy, API, metadata worker, PostgreSQL and Redis. Download it as `docker-compose.yml` to self-host without cloning the repo. |
| `compose.build.yml`         | Local build override: adds `build:` sections so `server`, `worker`, `web`, `setup`, and `migrate` build from source instead of pulling GHCR images. |
| `Caddyfile`                 | Caddy static/HTTPS edge; the only service that publishes host ports.      |
| `.env.example`              | Template for `.env` (version, storage root, HTTPS, Postgres, Redis, admin). |
| `saefr-entrypoint.sh`       | API container entrypoint; loads `/config/storage.env` when present.       |
| `saefr-worker-entrypoint.sh`| Metadata worker entrypoint; same storage binding loading.                  |
| `saefr-setup.sh`            | Interactive first-run setup: migrations, storage binding, admin user.     |
| `saefr-migrate.sh`          | Non-interactive, idempotent migration runner used by the `migrate` service for upgrades. |
| `saefr-config-init.sh`      | One-shot `config-init` service: hands the fresh `config` volume to `SAEFR_UID:SAEFR_GID` before `setup`/`server`/`worker` start, so a custom UID/GID needs no manual volume chown. |
| `config-init-smoke.sh`      | Smoke test for `saefr-config-init.sh` against fresh throwaway volumes (non-default and default UID/GID). |

Download `compose.yml` and `.env.example` into an empty directory (saved as
`docker-compose.yml` and `.env`), fill in the placeholders, then run setup
once before starting the stack:

```sh
docker compose run --rm setup
docker compose up -d
```

Full deployment instructions live in
[`../docs/deployment/docker-compose.md`](../docs/deployment/docker-compose.md).
