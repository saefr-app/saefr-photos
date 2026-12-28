#!/bin/sh
# One-shot ownership bootstrap for the named `config` volume.
#
# A fresh named volume inherits the image layer's /config ownership
# (1000:1000), but self-hosters may run the stack as a different
# SAEFR_UID/SAEFR_GID. The long-running services cannot fix that themselves:
# they run unprivileged with cap_drop: [ALL] and cannot chown a folder that
# belongs to another user. This short-lived root init service runs first
# (the other services declare depends_on: service_completed_successfully),
# hands /config to the configured UID/GID, and exits. It is the only service
# allowed to run as root. Its only added capabilities are CHOWN (to change
# ownership) and DAC_OVERRIDE (root otherwise cannot even enter a
# 0700 folder owned by another UID to fix what is inside it); server,
# worker, and setup keep cap_drop: [ALL].
#
# Two Docker behaviours shape the details:
#   * /config is mode 0700 owned by 1000:1000 on a fresh volume, so without
#     DAC_OVERRIDE a root init process cannot read or traverse it and a
#     recursive chown fails with "Permission denied".
#   * Docker (re)populates a volume from the image layer whenever it mounts
#     an *empty* volume, which would silently reset the ownership set here
#     back to 1000:1000 before setup/server start. The tiny marker file
#     below keeps the volume non-empty so the fixed ownership persists.
#     It carries no configuration and is ignored by every service.
#
# Idempotent: when /config (and everything in it) already belongs to the
# configured UID/GID nothing is changed, so re-running on every `compose up`
# is a no-op for an already-provisioned volume.
set -eu

DESIRED_UID="${SAEFR_UID:-1000}"
DESIRED_GID="${SAEFR_GID:-1000}"
MARKER="/config/.saefr-config-init"

case "$DESIRED_UID" in
  *[!0-9]*|'')
    echo "SAEFR_UID must be a non-negative integer, got '${DESIRED_UID}'." >&2
    exit 1
    ;;
esac
case "$DESIRED_GID" in
  *[!0-9]*|'')
    echo "SAEFR_GID must be a non-negative integer, got '${DESIRED_GID}'." >&2
    exit 1
    ;;
esac

if [ "$(id -u)" != "0" ]; then
  echo "saefr-config-init must run as root (UID 0) to chown /config." >&2
  echo "Run it via the 'config-init' Compose service, which sets user: \"0:0\"." >&2
  exit 1
fi

if [ ! -d /config ]; then
  echo "/config does not exist inside the container; is the config volume mounted?" >&2
  exit 1
fi

# Only touch the volume when something is owned by the wrong UID/GID. This
# covers both a fresh volume (image-layer 1000:1000 vs a custom UID/GID) and
# a stale volume created by a previous UID, whose files need fixing too.
NEEDS_FIX=0
if [ "$(stat -c %u /config)" != "$DESIRED_UID" ] || [ "$(stat -c %g /config)" != "$DESIRED_GID" ]; then
  NEEDS_FIX=1
elif [ -n "$(find /config \( ! -uid "$DESIRED_UID" -o ! -gid "$DESIRED_GID" \) -print -quit 2>/dev/null)" ]; then
  NEEDS_FIX=1
fi

if [ "$NEEDS_FIX" -eq 1 ]; then
  echo "==> Setting /config ownership to ${DESIRED_UID}:${DESIRED_GID}"
  # Create the marker before chowning (root owns the new file, so chmod is
  # allowed) and let the recursive chown below hand it to the desired owner.
  if [ ! -e "$MARKER" ]; then
    printf '%s\n' 'created by saefr-config-init; safe to ignore' > "$MARKER"
    chmod 600 "$MARKER"
  fi
  # Mode 0700 is inherited from the image layer and preserved by chown.
  chown -R "${DESIRED_UID}:${DESIRED_GID}" /config
else
  echo "==> /config already owned by ${DESIRED_UID}:${DESIRED_GID}; nothing to do."
fi
