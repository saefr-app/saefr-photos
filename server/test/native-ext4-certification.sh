#!/usr/bin/env bash
set -Eeuo pipefail

# Distinguish fixture provisioning failures (exit 2, product tests never ran)
# from product/certification failures in CI annotations (#48).
PHASE=provisioning
trap 'code=$?; if [[ "${PHASE}" == provisioning ]]; then echo "::error title=Native ext4 fixture provisioning failed::exit ${code} - image/mount setup failed; product tests did not run."; else echo "::error title=Native ext4 certification failed::exit ${code} - product/certification checks failed."; fi' ERR

# This script may format only its own fresh image files on a GitHub-hosted VM.
if [[ "${GITHUB_ACTIONS:-}" != true ||
      "${EXPECTED_RUNNER_ENVIRONMENT:-}" != github-hosted ||
      "${EXPECTED_RUNNER_OS:-}" != Linux ||
      "${RUNNER_TEMP:-}" != /* ]]; then
  echo 'Disposable GitHub-hosted Linux VM required' >&2
  exit 2
fi

scratch="$(mktemp -d "${RUNNER_TEMP}/saefr-m12c-ext4.XXXXXXXX")"
first="${scratch}/first.img"
second="${scratch}/second.img"
first_mount="${scratch}/first"
second_mount="${scratch}/second"
cleanup() {
  local status=$?
  for mounted in "${first_mount}/thumbnails" "${second_mount}" "${first_mount}"; do
    if mountpoint -q -- "${mounted}"; then
      sudo umount -- "${mounted}" || status=1
    fi
  done
  if ! mountpoint -q -- "${second_mount}" &&
     ! mountpoint -q -- "${first_mount}"; then
    rm -rf -- "${scratch}"
    echo 'Disposable ext4 mounts and image files removed'
  else
    echo 'Disposable test mount remains attached; manual runner cleanup required' >&2
    status=1
  fi
  exit "${status}"
}
trap cleanup EXIT

mkdir -- "${first_mount}" "${second_mount}"
for image in "${first}" "${second}"; do
  # Refuse any existing path, symlink or block device. mkfs sees only a file
  # created exclusively in the fresh runner scratch directory.
  [[ ! -e "${image}" && ! -L "${image}" ]] || exit 2
  (set -C; : > "${image}")
  [[ -f "${image}" && ! -L "${image}" ]] || exit 2
  truncate -s 256M -- "${image}"
  [[ "$(stat -c %s -- "${image}")" == 268435456 ]] || exit 2
  mkfs.ext4 -F -q -- "${image}"
done

sudo mount -o loop,nodev,nosuid,noexec -- "${first}" "${first_mount}"
sudo mount -o loop,nodev,nosuid,noexec -- "${second}" "${second_mount}"
sudo chown "$(id -u):$(id -g)" "${first_mount}" "${second_mount}"
mkdir -- "${first_mount}/originals" "${first_mount}/thumbnails" "${second_mount}/originals"
chmod 755 "${scratch}" "${first_mount}" "${second_mount}" \
  "${first_mount}/originals" "${first_mount}/thumbnails" "${second_mount}/originals"

echo "Runner image: ${ImageOS:-unknown} ${ImageVersion:-unknown}"
echo "Kernel: $(uname -srvm)"
echo "Filesystem tools: $(mkfs.ext4 -V 2>&1 | head -1)"
findmnt -n -o FSTYPE,OPTIONS --target "${first_mount}"
findmnt -n -o FSTYPE,OPTIONS --target "${second_mount}"
[[ "$(stat -f -c %T -- "${first_mount}")" == ext2/ext3 ]] || {
  # GNU stat reports ext2/ext3 for ext4 on some coreutils versions.
  [[ "$(findmnt -n -o FSTYPE --target "${first_mount}")" == ext4 ]] || exit 2
}
[[ "$(findmnt -n -o FSTYPE --target "${second_mount}")" == ext4 ]] || exit 2
[[ "$(findmnt -n -o FSTYPE --target /dev/shm)" == tmpfs ]] || exit 2

echo 'Fixture provisioning complete; starting product certification checks.'
PHASE=certification
SAEFR_NATIVE_FIRST="${first_mount}" SAEFR_NATIVE_SECOND="${second_mount}" \
  SAEFR_NATIVE_UNSUPPORTED=/dev/shm \
  node test/native-ext4-certification.mjs

# Exercise the actual Nest HTTP composition against an independently owned,
# disposable PostgreSQL 18 container while both verified ext4 roles are live.
SAEFR_NATIVE_FIRST="${first_mount}" \
  node test/run-integration.mjs --native-storage-http

# The intended runtime container must work without root or capabilities.
docker run --rm --network none --read-only --cap-drop ALL \
  --security-opt no-new-privileges --user "$(id -u):$(id -g)" \
  --pids-limit 64 --memory 128m \
  --mount "type=bind,source=${first_mount},target=/test,readonly" \
  --mount "type=bind,source=${PWD}/dist/native/storage-identity-observer,target=/observer,readonly" \
  node:24-bookworm sh -c 'exec 3</test/originals; exec /observer --identity'

before="$(SAEFR_NATIVE_ROLE="${first_mount}/originals" node test/native-ext4-certification.mjs --identity)"
sudo umount "${first_mount}"
sudo mount -o loop,nodev,nosuid,noexec -- "${first}" "${first_mount}"
after="$(SAEFR_NATIVE_ROLE="${first_mount}/originals" node test/native-ext4-certification.mjs --identity)"
[[ "${before}" == "${after}" ]] || exit 2
echo 'Same ext4 image and marker retained identity after unmount/remount'

sudo mount --bind "${second_mount}/originals" "${first_mount}/thumbnails"
SAEFR_NATIVE_SWAPPED="${first_mount}/thumbnails" \
  node test/native-ext4-certification.mjs --swapped
sudo umount "${first_mount}/thumbnails"

sudo umount "${second_mount}"
mkdir -- "${second_mount}/originals"
cp -- "${first_mount}/originals/.saefr-storage.json" \
  "${second_mount}/originals/.saefr-storage.json"
SAEFR_NATIVE_MISSING="${second_mount}/originals" \
  node test/native-ext4-certification.mjs --missing
