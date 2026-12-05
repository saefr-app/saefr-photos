import { isIP } from 'node:net';

export interface MetadataRedisConfig {
  host: string;
  port: number;
  password?: string;
  tls: boolean;
  prefix: string;
}

export interface MetadataWorkerConfig {
  enabled: boolean;
  redis: MetadataRedisConfig;
  concurrency: number;
  sweepIntervalMs: number;
  sweepBatchSize: number;
  pendingStaleMs: number;
  shutdownMs: number;
  heartbeatPath?: string;
}

export class MetadataConfigError extends Error {
  constructor(field: string) {
    super(`Invalid metadata worker configuration: ${field}`);
    this.name = 'MetadataConfigError';
  }
}

const LOOPBACK = ['127.0.0.1', 'localhost', '::1'];

function integer(
  env: NodeJS.ProcessEnv,
  key: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const raw = env[key] ?? String(fallback);
  if (!/^[0-9]+$/.test(raw)) throw new MetadataConfigError(key);
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < min || value > max)
    throw new MetadataConfigError(key);
  return value;
}

function boolean(env: NodeJS.ProcessEnv, key: string, fallback: boolean) {
  const raw = env[key];
  if (raw === undefined) return fallback;
  if (raw !== 'true' && raw !== 'false') throw new MetadataConfigError(key);
  return raw === 'true';
}

function hostname(value: string): boolean {
  const label = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/;
  return (
    isIP(value) !== 0 ||
    (value.length <= 253 && value.split('.').every((part) => label.test(part)))
  );
}

/**
 * Redis settings are shared by the API producer and the standalone worker.
 * Plaintext is accepted off loopback only when both password authentication
 * and the explicit internal-network opt-in are present; the Docker stack uses
 * an internal-only network. TLS remains available for any other deployment.
 */
export function metadataRedisConfig(
  env: NodeJS.ProcessEnv,
): MetadataRedisConfig {
  const host = env.SAEFR_REDIS_HOST ?? '127.0.0.1';
  if (!hostname(host)) throw new MetadataConfigError('SAEFR_REDIS_HOST');
  const port = integer(env, 'SAEFR_REDIS_PORT', 6379, 1, 65535);
  const tls = boolean(env, 'SAEFR_REDIS_TLS', false);
  const password = env.SAEFR_REDIS_PASSWORD;
  if (password !== undefined && password.length === 0)
    throw new MetadataConfigError('SAEFR_REDIS_PASSWORD');

  const internalPlaintext = boolean(
    env,
    'SAEFR_REDIS_INTERNAL_PLAINTEXT',
    false,
  );
  if (!LOOPBACK.includes(host)) {
    if (!password) throw new MetadataConfigError('SAEFR_REDIS_PASSWORD');
    if (!tls && !internalPlaintext)
      throw new MetadataConfigError('SAEFR_REDIS_INTERNAL_PLAINTEXT');
  }

  const prefix = env.SAEFR_REDIS_PREFIX ?? 'saefr:alpha';
  if (!/^[a-zA-Z0-9_-]{1,64}(?::[a-zA-Z0-9_-]{1,64})*$/.test(prefix))
    throw new MetadataConfigError('SAEFR_REDIS_PREFIX');

  return { host, port, password, tls, prefix };
}

/** The worker process remains synthetic-only unless this switch is explicit. */
export function metadataEnabled(env: NodeJS.ProcessEnv): boolean {
  return boolean(env, 'SAEFR_METADATA_ENABLED', false);
}

export function metadataWorkerConfig(
  env: NodeJS.ProcessEnv,
): MetadataWorkerConfig {
  const heartbeatPath = env.SAEFR_METADATA_HEARTBEAT_PATH;
  if (
    heartbeatPath !== undefined &&
    (heartbeatPath.length === 0 || heartbeatPath.includes('\0'))
  )
    throw new MetadataConfigError('SAEFR_METADATA_HEARTBEAT_PATH');

  return {
    enabled: metadataEnabled(env),
    redis: metadataRedisConfig(env),
    concurrency: integer(env, 'SAEFR_METADATA_CONCURRENCY', 2, 1, 8),
    sweepIntervalMs: integer(
      env,
      'SAEFR_METADATA_SWEEP_INTERVAL_MS',
      60_000,
      1_000,
      600_000,
    ),
    sweepBatchSize: integer(
      env,
      'SAEFR_METADATA_SWEEP_BATCH_SIZE',
      100,
      1,
      500,
    ),
    pendingStaleMs: integer(
      env,
      'SAEFR_METADATA_PENDING_STALE_MS',
      60_000,
      0,
      3_600_000,
    ),
    shutdownMs: integer(env, 'SAEFR_METADATA_SHUTDOWN_MS', 10_000, 1_000, 30_000),
    ...(heartbeatPath === undefined ? {} : { heartbeatPath }),
  };
}
