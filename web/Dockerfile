# syntax=docker/dockerfile:1

FROM node:24-bookworm-slim AS builder

WORKDIR /app

COPY web/package.json web/package-lock.json ./
RUN npm ci

COPY web/ ./
RUN npm run build \
  && test -f build/index.html

FROM caddy:2-alpine

COPY --from=builder /app/build /srv
COPY docker/Caddyfile /etc/caddy/Caddyfile
