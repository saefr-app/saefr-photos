#!/bin/sh
# Interactive first-run bootstrap for `docker compose run --rm setup`.
#
# 1. Applies pending database migrations.
# 2. Provisions fresh ext4 storage bindings and writes /config/storage.env.
# 3. Creates the first administrator account.
#
# The storage operator and the account operator both require a real TTY, so
# this script must never have its stdin/stdout piped.
set -eu

: "${POSTGRES_DB:?POSTGRES_DB must be set in docker/.env}"
: "${POSTGRES_USER:?POSTGRES_USER must be set in docker/.env}"
: "${POSTGRES_PASSWORD:?POSTGRES_PASSWORD must be set in docker/.env}"

DB_HOST="${POSTGRES_HOST:-database}"
DB_PORT="${POSTGRES_PORT:-5432}"
STORAGE_ROOT="${STORAGE_ROOT:-/var/lib/saefr/storage}"
ADMIN_USERNAME="${SAEFR_ADMIN_USERNAME:-admin}"

if [ ! -t 0 ] || [ ! -t 1 ]; then
  echo "saefr-setup needs an interactive terminal for hidden password prompts." >&2
  echo "Run it as: docker compose run --rm setup" >&2
  exit 1
fi

if [ ! -d "$STORAGE_ROOT" ]; then
  echo "Storage root '$STORAGE_ROOT' does not exist inside the container." >&2
  echo "Create the host directory mount and give it to the container UID/GID first." >&2
  exit 1
fi

if [ ! -w "$STORAGE_ROOT" ]; then
  echo "Storage root '$STORAGE_ROOT' is not writable by UID $(id -u), GID $(id -g)." >&2
  echo "On the host, create the directory and chown it to SAEFR_UID:SAEFR_GID, for example:" >&2
  echo "  sudo chown -R ${SAEFR_UID:-1000}:${SAEFR_GID:-1000} <host-storage-root>" >&2
  echo "On Fedora/RHEL also set SAEFR_STORAGE_MOUNT_OPTS=rw,Z for SELinux relabelling." >&2
  exit 1
fi

if ! mkdir -p "$STORAGE_ROOT/originals" "$STORAGE_ROOT/thumbnails" 2>/dev/null; then
  echo "Could not create $STORAGE_ROOT/originals and $STORAGE_ROOT/thumbnails." >&2
  echo "Check host ownership and, on Fedora/RHEL, the :Z SELinux mount option." >&2
  exit 1
fi

if ! chmod 700 "$STORAGE_ROOT/originals" "$STORAGE_ROOT/thumbnails" 2>/dev/null; then
  echo "Could not set mode 700 on the storage role directories." >&2
  echo "They must be owned by the same UID/GID that runs this container." >&2
  exit 1
fi

if [ ! -w /config ]; then
  # Normally unreachable: the config-init service runs before setup and
  # chowns a fresh volume to SAEFR_UID:SAEFR_GID. This guards against a
  # setup container started on its own (without its Compose dependencies).
  echo "/config is not writable by UID $(id -u)." >&2
  echo "Start setup through Compose (docker compose run --rm setup) so the" >&2
  echo "config-init service can set /config ownership to SAEFR_UID:SAEFR_GID first." >&2
  exit 1
fi

# The migration CLI deliberately ignores application POSTGRES_* settings and
# reads the explicit MIGRATION_POSTGRES_* namespace only.
export MIGRATION_POSTGRES_HOST="$DB_HOST"
export MIGRATION_POSTGRES_PORT="$DB_PORT"
export MIGRATION_POSTGRES_DB="$POSTGRES_DB"
export MIGRATION_POSTGRES_USER="$POSTGRES_USER"
export MIGRATION_POSTGRES_PASSWORD="$POSTGRES_PASSWORD"

# The storage operator reads only the STORAGE_OPERATOR_* namespace.
export STORAGE_OPERATOR_POSTGRES_HOST="$DB_HOST"
export STORAGE_OPERATOR_POSTGRES_PORT="$DB_PORT"
export STORAGE_OPERATOR_POSTGRES_DB="$POSTGRES_DB"
export STORAGE_OPERATOR_POSTGRES_USER="$POSTGRES_USER"
export STORAGE_OPERATOR_POSTGRES_PASSWORD="$POSTGRES_PASSWORD"
export STORAGE_OPERATOR_ROOT="$STORAGE_ROOT"

# The account operator reads only the AUTH_ADMIN_POSTGRES_* namespace.
export AUTH_ADMIN_POSTGRES_HOST="$DB_HOST"
export AUTH_ADMIN_POSTGRES_PORT="$DB_PORT"
export AUTH_ADMIN_POSTGRES_DB="$POSTGRES_DB"
export AUTH_ADMIN_POSTGRES_USER="$POSTGRES_USER"
export AUTH_ADMIN_POSTGRES_PASSWORD="$POSTGRES_PASSWORD"

echo "==> Applying database migrations"
node dist/database/migrations/cli.js up "--confirm-database=${POSTGRES_DB}"

if [ -s /config/storage.env ]; then
  echo "==> Storage bindings already present in /config/storage.env; skipping provisioning."
else
  echo "==> Provisioning fresh ext4 storage bindings"
  # Direct TTY handoff: the operator CLI refuses piped stdin/stdout. The
  # --env-out target must be the exact path that the entrypoint sources.
  node dist/storage/storage-operator-cli.js provision-fresh \
    "--confirm-database=${POSTGRES_DB}" \
    "--confirm-root=${STORAGE_ROOT}" \
    "--env-out=/config/storage.env"
fi

echo "==> Creating the first administrator '${ADMIN_USERNAME}'"
if ! node dist/users/operator-cli.js bootstrap \
  "--confirm-database=${POSTGRES_DB}" \
  "--username=${ADMIN_USERNAME}"; then
  echo "Administrator bootstrap failed. If an administrator already exists this" >&2
  echo "step is already complete; otherwise inspect the message above and re-run." >&2
  exit 1
fi

echo "==> Setup complete."
echo "Next steps:"
echo "  docker compose up -d"
echo "Then open https://localhost:8443 (or your APP_ORIGIN) and sign in as '${ADMIN_USERNAME}'."
