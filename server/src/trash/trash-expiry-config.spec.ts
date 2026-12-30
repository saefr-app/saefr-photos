import { describe, expect, it } from 'vitest';

import {
  TrashExpiryConfigError,
  trashExpiryConfig,
  trashExpiryEnabled,
} from './trash-expiry-config.js';

const redis = {
  SAEFR_REDIS_HOST: '127.0.0.1',
  SAEFR_REDIS_PORT: '6379',
  SAEFR_REDIS_PREFIX: 'saefr:test',
};

describe('trash expiry worker configuration', () => {
  it('is opt-in and parses strict booleans', () => {
    expect(trashExpiryEnabled({})).toBe(false);
    expect(trashExpiryEnabled({ SAEFR_TRASH_EXPIRY_ENABLED: 'false' })).toBe(
      false,
    );
    expect(trashExpiryEnabled({ SAEFR_TRASH_EXPIRY_ENABLED: 'true' })).toBe(
      true,
    );
    for (const value of ['1', 'yes', 'TRUE', '']) {
      expect(() =>
        trashExpiryEnabled({ SAEFR_TRASH_EXPIRY_ENABLED: value }),
      ).toThrow(TrashExpiryConfigError);
    }
  });

  it('uses bounded defaults with a 30-day retention default', () => {
    expect(trashExpiryConfig(redis)).toEqual({
      enabled: false,
      redis: {
        host: '127.0.0.1',
        port: 6379,
        tls: false,
        prefix: 'saefr:test',
      },
      intervalMs: 3_600_000,
      batchSize: 100,
      shutdownMs: 10_000,
      defaultRetentionDays: 30,
    });
  });

  it('accepts explicit interval, batch, shutdown, retention and heartbeat values', () => {
    expect(
      trashExpiryConfig({
        ...redis,
        SAEFR_TRASH_EXPIRY_ENABLED: 'true',
        SAEFR_TRASH_EXPIRY_INTERVAL_MS: '1000',
        SAEFR_TRASH_EXPIRY_BATCH_SIZE: '500',
        SAEFR_TRASH_EXPIRY_SHUTDOWN_MS: '30000',
        SAEFR_TRASH_RETENTION_DAYS: '0',
        SAEFR_TRASH_EXPIRY_HEARTBEAT_PATH: '/tmp/trash.heartbeat',
      }),
    ).toMatchObject({
      enabled: true,
      intervalMs: 1_000,
      batchSize: 500,
      shutdownMs: 30_000,
      defaultRetentionDays: 0,
      heartbeatPath: '/tmp/trash.heartbeat',
    });
  });

  it.each([
    ['SAEFR_TRASH_EXPIRY_INTERVAL_MS', '999'],
    ['SAEFR_TRASH_EXPIRY_INTERVAL_MS', '86400001'],
    ['SAEFR_TRASH_EXPIRY_BATCH_SIZE', '0'],
    ['SAEFR_TRASH_EXPIRY_BATCH_SIZE', '501'],
    ['SAEFR_TRASH_EXPIRY_SHUTDOWN_MS', '999'],
    ['SAEFR_TRASH_EXPIRY_SHUTDOWN_MS', '30001'],
    ['SAEFR_TRASH_RETENTION_DAYS', '3651'],
    ['SAEFR_TRASH_RETENTION_DAYS', '-1'],
    ['SAEFR_TRASH_RETENTION_DAYS', '1.5'],
    ['SAEFR_TRASH_EXPIRY_HEARTBEAT_PATH', ''],
    ['SAEFR_TRASH_EXPIRY_HEARTBEAT_PATH', '/tmp/bad\0path'],
  ])('rejects invalid %s=%j', (key, value) => {
    expect(() =>
      trashExpiryConfig({ ...redis, [key]: value }),
    ).toThrow(TrashExpiryConfigError);
  });

  it('reports redis configuration failure without leaking values', () => {
    try {
      trashExpiryConfig({
        SAEFR_REDIS_HOST: 'redis',
        SAEFR_REDIS_PASSWORD: 'private-secret',
      });
      throw new Error('Expected configuration validation to fail');
    } catch (error) {
      expect(error).toBeInstanceOf(TrashExpiryConfigError);
      expect(String(error)).not.toContain('private-secret');
    }
  });
});
