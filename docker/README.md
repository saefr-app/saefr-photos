# `docker/` - self-host container assets

Supporting files for the self-host Compose stack.

| File                        | Purpose                                                                 |
| --------------------------- | ----------------------------------------------------------------------- |
| `compose.yml`               | Single-host stack: Caddy, API, metadata worker, PostgreSQL and Redis.  |
| `Caddyfile`                 | Caddy static/HTTPS edge; the only service that publishes host ports.    |
| `.env.example`              | Template for `docker/.env` (storage root, ports, Postgres, Redis, admin).|
| `saefr-entrypoint.sh`       | API container entrypoint; loads `/config/storage.env` when present.     |
| `saefr-worker-entrypoint.sh`| Metadata worker entrypoint; same storage binding loading.               |
| `saefr-setup.sh`            | Interactive first-run setup: migrations, storage binding, admin user.   |

Copy `.env.example` to `docker/.env`, fill in the placeholders, then run setup
once before starting the stack.

Full deployment instructions live in
[`../docs/deployment/docker-compose.md`](../docs/deployment/docker-compose.md).
