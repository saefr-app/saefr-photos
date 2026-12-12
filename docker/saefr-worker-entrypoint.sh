#!/bin/sh
# Runtime entrypoint for the metadata extraction worker.
#
# Storage bindings are written once by `saefr-setup.sh` to /config/storage.env.
# The worker needs them to read originals. When they are absent it still starts
# so the process can report readiness, and the fail-closed storage verifier
# rejects extraction until the bindings exist.
set -eu

if [ -s /config/storage.env ]; then
  set -a
  # shellcheck disable=SC1091
  . /config/storage.env
  set +a
fi

exec node dist/worker/main.js
