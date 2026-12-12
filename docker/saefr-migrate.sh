#!/bin/sh
# Non-interactive database migration runner for
# `docker compose run --rm migrate`.
#
# Applies any pending migrations and exits 0 when the database is already up
# to date. It never touches admin accounts or storage provisioning; run
# `docker compose run --rm setup` once for a fresh installation instead.
set -eu

: "${POSTGRES_DB:?POSTGRES_DB must be set in docker/.env}"
: "${POSTGRES_USER:?POSTGRES_USER must be set in docker/.env}"
: "${POSTGRES_PASSWORD:?POSTGRES_PASSWORD must be set in docker/.env}"

# The migration CLI deliberately ignores application POSTGRES_* settings and
# reads the explicit MIGRATION_POSTGRES_* namespace only.
export MIGRATION_POSTGRES_HOST="${POSTGRES_HOST:-database}"
export MIGRATION_POSTGRES_PORT="${POSTGRES_PORT:-5432}"
export MIGRATION_POSTGRES_DB="${POSTGRES_DB}"
export MIGRATION_POSTGRES_USER="${POSTGRES_USER}"
export MIGRATION_POSTGRES_PASSWORD="${POSTGRES_PASSWORD}"

echo "==> Applying database migrations"
node dist/database/migrations/cli.js up "--confirm-database=${POSTGRES_DB}"
echo "==> Migrations complete."
