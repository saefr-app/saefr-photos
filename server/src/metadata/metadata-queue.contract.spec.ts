import { describe, expect, it } from 'vitest';

import {
  MetadataConfigError,
  metadataRedisConfig,
  metadataWorkerConfig,
} from './metadata-config.js';
import {
  metadataJob,
  metadataJobId,
  parseMetadataJob,
} from './metadata-queue.contract.js';

const ASSET_ID = '550E8400-E29B-41D4-A716-446655440000';

describe('metadata queue contract', () => {
  it('derives a colon-free, lowercase BullMQ job id', () => {
    const id = metadataJobId(ASSET_ID);
    expect(id).toBe('metadata-550e8400-e29b-41d4-a716-446655440000');
    expect(id).not.toContain(':');
    expect(metadataJob(ASSET_ID)).toEqual({
      version: 1,
      assetId: ASSET_ID.toLowerCase(),
    });
  });

  it('rejects malformed asset identifiers and payloads', () => {
    for (const value of [
      '',
      'not-a-uuid',
      `${ASSET_ID}:extra`,
      '../../etc/passwd',
    ]) {
      expect(() => metadataJobId(value)).toThrow('Invalid metadata asset ID');
    }
    for (const payload of [
      null,
      [],
      { version: 2, assetId: ASSET_ID },
      { version: 1, assetId: 'bad' },
      { version: 1, assetId: ASSET_ID, extra: true },
    ]) {
      expect(() => parseMetadataJob(payload)).toThrow('Invalid metadata job');
    }
  });
});

describe('metadata worker configuration', () => {
  it('is disabled by default and accepts an explicit opt-in', () => {
    expect(metadataWorkerConfig({}).enabled).toBe(false);
    expect(metadataWorkerConfig({ SAEFR_METADATA_ENABLED: 'true' }).enabled).toBe(
      true,
    );
    expect(() =>
      metadataWorkerConfig({ SAEFR_METADATA_ENABLED: 'yes' }),
    ).toThrow(MetadataConfigError);
  });

  it('requires a password and explicit internal-network opt-in off loopback', () => {
    expect(() => metadataRedisConfig({ SAEFR_REDIS_HOST: 'redis' })).toThrow(
      'SAEFR_REDIS_PASSWORD',
    );
    expect(() =>
      metadataRedisConfig({
        SAEFR_REDIS_HOST: 'redis',
        SAEFR_REDIS_PASSWORD: 'synthetic',
      }),
    ).toThrow('SAEFR_REDIS_INTERNAL_PLAINTEXT');
    expect(
      metadataRedisConfig({
        SAEFR_REDIS_HOST: 'redis',
        SAEFR_REDIS_PASSWORD: 'synthetic',
        SAEFR_REDIS_INTERNAL_PLAINTEXT: 'true',
      }),
    ).toMatchObject({ host: 'redis', tls: false, prefix: 'saefr:alpha' });
  });

  it('bounds concurrency, sweep size and intervals', () => {
    for (const env of [
      { SAEFR_METADATA_CONCURRENCY: '0' },
      { SAEFR_METADATA_CONCURRENCY: '9' },
      { SAEFR_METADATA_SWEEP_BATCH_SIZE: '0' },
      { SAEFR_METADATA_SWEEP_INTERVAL_MS: '999' },
      { SAEFR_METADATA_PENDING_STALE_MS: 'later' },
      { SAEFR_REDIS_PREFIX: 'unsafe/*' },
    ]) {
      expect(() => metadataWorkerConfig(env)).toThrow(MetadataConfigError);
    }
  });
});
