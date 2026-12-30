import {
  metadataRedisConfig,
  type MetadataRedisConfig,
} from '../metadata/metadata-config.js';
import { parseTrashRetentionDaysEnv } from './trash-retention.js';

export interface TrashExpiryConfig {
  enabled: boolean;
  redis: MetadataRedisConfig;
  intervalMs: number;
  batchSize: number;
  shutdownMs: number;
  defaultRetentionDays: number;
  heartbeatPath?: string;
}

export class TrashExpiryConfigError extends Error {
  constructor(field: string) {
    super(`Invalid trash expiry worker configuration: ${field}`);
    this.name = 'TrashExpiryConfigError';
  }
}

function integer(
  env: NodeJS.ProcessEnv,
  key: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const raw = env[key] ?? String(fallback);
  if (!/^[0-9]+$/.test(raw)) throw new TrashExpiryConfigError(key);
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < min || value > max)
    throw new TrashExpiryConfigError(key);
  return value;
}

function boolean(
  env: NodeJS.ProcessEnv,
  key: string,
  fallback: boolean,
): boolean {
  const raw = env[key];
  if (raw === undefined) return fallback;
  if (raw !== 'true' && raw !== 'false')
    throw new TrashExpiryConfigError(key);
  return raw === 'true';
}

export function trashExpiryEnabled(env: NodeJS.ProcessEnv): boolean {
  return boolean(env, 'SAEFR_TRASH_EXPIRY_ENABLED', false);
}

export function trashExpiryConfig(env: NodeJS.ProcessEnv): TrashExpiryConfig {
  let redis: MetadataRedisConfig;
  try {
    redis = metadataRedisConfig(env);
  } catch {
    throw new TrashExpiryConfigError('SAEFR_REDIS_*');
  }
  const retention = parseTrashRetentionDaysEnv(
    env.SAEFR_TRASH_RETENTION_DAYS,
  );
  if (retention === null)
    throw new TrashExpiryConfigError('SAEFR_TRASH_RETENTION_DAYS');
  const heartbeatPath = env.SAEFR_TRASH_EXPIRY_HEARTBEAT_PATH;
  if (
    heartbeatPath !== undefined &&
    (heartbeatPath.length === 0 || heartbeatPath.includes('\0'))
  )
    throw new TrashExpiryConfigError('SAEFR_TRASH_EXPIRY_HEARTBEAT_PATH');
  return {
    enabled: trashExpiryEnabled(env),
    redis,
    intervalMs: integer(
      env,
      'SAEFR_TRASH_EXPIRY_INTERVAL_MS',
      3_600_000,
      1_000,
      86_400_000,
    ),
    batchSize: integer(env, 'SAEFR_TRASH_EXPIRY_BATCH_SIZE', 100, 1, 500),
    shutdownMs: integer(
      env,
      'SAEFR_TRASH_EXPIRY_SHUTDOWN_MS',
      10_000,
      1_000,
      30_000,
    ),
    defaultRetentionDays: retention,
    ...(heartbeatPath === undefined ? {} : { heartbeatPath }),
  };
}
