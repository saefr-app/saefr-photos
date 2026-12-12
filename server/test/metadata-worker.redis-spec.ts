import { Queue } from 'bullmq';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { metadataRedisConfig } from '../src/metadata/metadata-config.js';
import {
  METADATA_QUEUE_NAME,
  parseMetadataJob,
} from '../src/metadata/metadata-queue.contract.js';
import {
  MetadataQueue,
  metadataConsumerConnection,
} from '../src/metadata/metadata-queue.js';
import { MetadataRuntime } from '../src/metadata/metadata-runtime.js';
import type { MetadataWorkerConfig } from '../src/metadata/metadata-config.js';
import { MetadataTransientError } from '../src/metadata/metadata.processor.js';

const port = process.env.SAEFR_REDIS_PORT;
const password = process.env.SAEFR_REDIS_PASSWORD;
const prefix = process.env.SAEFR_REDIS_PREFIX;
if (
  !process.env.SAEFR_REDIS_TEST_CONTAINER_ID ||
  !port ||
  !password ||
  !prefix
) {
  throw new Error('Disposable Redis runner required');
}

const ASSET = '550e8400-e29b-41d4-a716-446655440000';
const RETRY_ASSET = '550e8400-e29b-41d4-a716-446655440001';
const redis = metadataRedisConfig({ ...process.env, SAEFR_REDIS_HOST: '127.0.0.1' });
const config: MetadataWorkerConfig = {
  enabled: true,
  redis,
  concurrency: 2,
  sweepIntervalMs: 60_000,
  sweepBatchSize: 10,
  pendingStaleMs: 60_000,
  shutdownMs: 5_000,
};

const producer = new MetadataQueue(redis, {
  mode: 'worker',
  attempts: 2,
  backoffMs: 20,
});
const inspection = new Queue(METADATA_QUEUE_NAME, {
  connection: metadataConsumerConnection(redis),
  prefix: redis.prefix,
});
const runtimes: MetadataRuntime[] = [];

async function eventually(check: () => boolean | Promise<boolean>, timeout = 10_000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('Metadata worker condition not reached');
}

async function completed(assetId: string): Promise<boolean> {
  const job = await inspection.getJob(`metadata-${assetId}`);
  return (await job?.getState()) === 'completed';
}

beforeAll(async () => {
  await Promise.all([
    producer.waitUntilReady(),
    inspection.waitUntilReady(),
  ]);
});

afterAll(async () => {
  for (const runtime of runtimes.reverse()) await runtime.stop();
  await Promise.all([producer.close(), inspection.close()]);
});

describe('metadata BullMQ runtime', () => {
  it('consumes one idempotent job per asset and shuts down cleanly', async () => {
    const process = vi.fn(async () => ({ kind: 'completed' as const }));
    const runtime = new MetadataRuntime(config, { process }, {
      sweep: vi.fn().mockResolvedValue({
        skipped: false,
        legacy: 0,
        stalled: 0,
        enqueued: 0,
      }),
    });
    runtimes.push(runtime);
    await runtime.start();

    expect(await producer.enqueue(ASSET)).toBe(true);
    await eventually(() => process.mock.calls.length === 1);
    await eventually(() => completed(ASSET));

    expect(await producer.enqueue(ASSET)).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(process).toHaveBeenCalledOnce();
    expect(process).toHaveBeenCalledWith(ASSET, {
      attemptsMade: 0,
      attempts: 2,
    });

    expect(await runtime.stop()).toBe(true);
  }, 20_000);

  it('retries a transient processor failure with bounded attempts', async () => {
    const process = vi
      .fn()
      .mockRejectedValueOnce(new MetadataTransientError('FILE_READ_ERROR'))
      .mockResolvedValueOnce({ kind: 'completed' });
    const runtime = new MetadataRuntime(config, { process }, {
      sweep: vi.fn().mockResolvedValue({
        skipped: false,
        legacy: 0,
        stalled: 0,
        enqueued: 0,
      }),
    });
    runtimes.push(runtime);
    await runtime.start();

    expect(await producer.enqueue(RETRY_ASSET)).toBe(true);
    await eventually(() => process.mock.calls.length === 2);
    expect(process.mock.calls[1][1]).toEqual({
      attemptsMade: 1,
      attempts: 2,
    });
    await eventually(() => completed(RETRY_ASSET));

    expect(await runtime.stop()).toBe(true);
  }, 20_000);

  it('parses only the versioned metadata payload', async () => {
    expect(parseMetadataJob({ version: 1, assetId: ASSET })).toEqual({
      version: 1,
      assetId: ASSET,
    });
  });
});
