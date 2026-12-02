#!/bin/sh
# Runtime entrypoint for the Saefr Photos API container.
#
# Storage bindings are written once by `saefr-setup.sh` to /config/storage.env.
# When the file is absent the server still starts so that authenticated
# metadata-only behaviour and the fail-closed 503 media path are preserved.
set -eu

if [ -s /config/storage.env ]; then
  set -a
  # shellcheck disable=SC1091
  . /config/storage.env
  set +a
fi

exec node dist/main
