# syntax=docker/dockerfile:1

# Debian glibc images match the prebuilt `sharp` and `argon2` binaries and the
# Linux C storage-identity observer used by the `linux-ext4-v1` profile.
FROM node:24-bookworm AS builder

WORKDIR /app

# `cc` plus glibc/UAPI headers compile the descriptor-based storage observer.
RUN apt-get update \
  && apt-get install -y --no-install-recommends build-essential \
  && rm -rf /var/lib/apt/lists/*

COPY server/package.json server/package-lock.json ./
RUN npm ci

COPY server/ ./
RUN npm run build \
  && test -x dist/native/storage-identity-observer

# The runtime only needs production dependencies.
RUN npm prune --omit=dev

FROM node:24-bookworm-slim AS runtime

# No compiler or build tooling is installed in the runtime image.
RUN apt-get update \
  && apt-get install -y --no-install-recommends tini ca-certificates \
  && rm -rf /var/lib/apt/lists/*

# Pre-create mount points so fresh named volumes inherit non-root ownership.
# The storage bind mount itself is prepared by the operator / setup service.
RUN install -d -o node -g node -m 700 /config /var/lib/saefr/storage

WORKDIR /app

COPY --from=builder --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/dist ./dist
COPY --from=builder --chown=node:node /app/package.json ./package.json

COPY docker/saefr-entrypoint.sh /usr/local/bin/saefr-entrypoint.sh
COPY docker/saefr-worker-entrypoint.sh /usr/local/bin/saefr-worker-entrypoint.sh
COPY docker/saefr-setup.sh /usr/local/bin/saefr-setup.sh
COPY docker/saefr-migrate.sh /usr/local/bin/saefr-migrate.sh
COPY docker/saefr-config-init.sh /usr/local/bin/saefr-config-init.sh
RUN chmod 0755 /usr/local/bin/saefr-entrypoint.sh /usr/local/bin/saefr-worker-entrypoint.sh /usr/local/bin/saefr-setup.sh /usr/local/bin/saefr-migrate.sh /usr/local/bin/saefr-config-init.sh

USER node

ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["/usr/local/bin/saefr-entrypoint.sh"]
