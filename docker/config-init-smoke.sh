#!/bin/sh
# Smoke test for saefr-config-init.sh (issue #52).
#
# Against a fresh, throwaway named volume, proves that:
#   1. config-init hands a fresh volume to a non-default UID/GID (1001:1001)
#      so that UID can write to /config with no manual pre-creation/chown;
#   2. a second config-init run is a harmless no-op (idempotent);
#   3. the default 1000:1000 behaviour is unchanged.
#
# Uses only its own uniquely named volumes and always removes them.
# Requires a built server image (see server/Dockerfile); override with
# SAEFR_SMOKE_IMAGE, SAEFR_SMOKE_UID, or SAEFR_SMOKE_GID.
set -eu

IMAGE="${SAEFR_SMOKE_IMAGE:-saefr-photos-server:ci}"
TEST_UID="${SAEFR_SMOKE_UID:-1001}"
TEST_GID="${SAEFR_SMOKE_GID:-1001}"
SUFFIX="$$-$(date +%s)"
VOLUME_CUSTOM="saefr-config-smoke-custom-${SUFFIX}"
VOLUME_DEFAULT="saefr-config-smoke-default-${SUFFIX}"

cleanup() {
  docker volume rm -f "$VOLUME_CUSTOM" "$VOLUME_DEFAULT" >/dev/null 2>&1 || true
}
trap cleanup EXIT INT TERM

run_init() {
  # Mirrors the config-init service in docker/compose.yml: root, and only
  # CHOWN + DAC_OVERRIDE added (see saefr-config-init.sh for why both).
  docker run --rm \
    --user 0:0 \
    --cap-drop ALL \
    --cap-add CHOWN \
    --cap-add DAC_OVERRIDE \
    --security-opt no-new-privileges:true \
    -e "SAEFR_UID=$1" -e "SAEFR_GID=$2" \
    -v "$3:/config" \
    --entrypoint /usr/local/bin/saefr-config-init.sh \
    "$IMAGE"
}

check_writable() {
  # $1=uid $2=gid $3=volume: that user owns /config and can write in it.
  docker run --rm \
    --user "$1:$2" \
    --cap-drop ALL \
    --security-opt no-new-privileges:true \
    -v "$3:/config" \
    --entrypoint sh \
    "$IMAGE" -c '
      test "$(stat -c %u /config)" = "$1" &&
      test "$(stat -c %g /config)" = "$2" &&
      touch /config/.saefr-config-init-smoke &&
      rm /config/.saefr-config-init-smoke
    ' sh "$1" "$2"
}

echo "==> Fresh ${TEST_UID}:${TEST_GID} volume: first init"
docker volume create "$VOLUME_CUSTOM" >/dev/null
run_init "$TEST_UID" "$TEST_GID" "$VOLUME_CUSTOM"
check_writable "$TEST_UID" "$TEST_GID" "$VOLUME_CUSTOM"
echo "    OK: UID ${TEST_UID} can write to a fresh /config."

echo "==> Second init run on the configured volume (must be a no-op)"
run_init "$TEST_UID" "$TEST_GID" "$VOLUME_CUSTOM"
check_writable "$TEST_UID" "$TEST_GID" "$VOLUME_CUSTOM"
echo "    OK: volume still writable after re-running init."

echo "==> Stale volume owned by 1000 (with a 0600 storage.env): init as ${TEST_UID}"
# Simulate a volume provisioned under the default UID, then handed to a
# custom UID: the 0600 bindings file must become readable by its new owner.
docker run --rm --user 0:0 \
  -v "$VOLUME_CUSTOM:/config" \
  --entrypoint sh "$IMAGE" -c '
    printf "STORAGE_ID=smoke\n" > /config/storage.env &&
    chmod 700 /config &&
    chmod 600 /config/storage.env &&
    chown -R 1000:1000 /config
  '
run_init "$TEST_UID" "$TEST_GID" "$VOLUME_CUSTOM"
docker run --rm \
  --user "$TEST_UID:$TEST_GID" \
  --cap-drop ALL \
  --security-opt no-new-privileges:true \
  -v "$VOLUME_CUSTOM:/config" \
  --entrypoint sh "$IMAGE" -c 'grep -q "^STORAGE_ID=smoke$" /config/storage.env'
echo "    OK: UID ${TEST_UID} can read the handed-over storage.env."

echo "==> Fresh default volume: init with defaults (1000:1000)"
docker volume create "$VOLUME_DEFAULT" >/dev/null
run_init 1000 1000 "$VOLUME_DEFAULT"
check_writable 1000 1000 "$VOLUME_DEFAULT"
echo "    OK: default UID 1000 can write to a fresh /config."

echo "PASS: saefr-config-init smoke test"
