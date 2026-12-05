import { describe, expect, it, vi } from 'vitest';

import { MetadataBackfillService } from './metadata-backfill.service.js';

const OLD = '11111111-1111-4111-8111-111111111111';
const NEW = '22222222-2222-4222-8222-222222222222';

function setup(options: {
  schema?: boolean;
  legacy?: string[];
  stalled?: string[];
  enqueue?: (assetId: string) => Promise<boolean>;
} = {}) {
  const repository = {
    schemaPresent: vi.fn().mockResolvedValue(options.schema ?? true),
    findLegacyAssetIds: vi.fn().mockResolvedValue(options.legacy ?? []),
    insertPending: vi.fn().mockResolvedValue(undefined),
    findStalledPendingAssetIds: vi.fn().mockResolvedValue(options.stalled ?? []),
    touchPending: vi.fn().mockResolvedValue(undefined),
  };
  const enqueued: string[] = [];
  const queue = {
    enqueue: vi.fn(
      options.enqueue ??
        (async (assetId: string) => {
          enqueued.push(assetId);
          return true;
        }),
    ),
  };
  const warn = vi.fn();
  const service = new MetadataBackfillService(repository, queue, {
    sweepBatchSize: 100,
    pendingStaleMs: 60_000,
  }, warn);
  return { service, repository, queue, warn, enqueued };
}

describe('MetadataBackfillService', () => {
  it('skips safely when the optional metadata schema is absent', async () => {
    const { service, repository, queue } = setup({ schema: false });

    await expect(service.sweep()).resolves.toEqual({
      skipped: true,
      legacy: 0,
      stalled: 0,
      enqueued: 0,
    });
    expect(repository.findLegacyAssetIds).not.toHaveBeenCalled();
    expect(queue.enqueue).not.toHaveBeenCalled();
  });

  it('creates one pending row per legacy asset and enqueues bounded work', async () => {
    const { service, repository, enqueued } = setup({
      legacy: [OLD, NEW],
    });

    await expect(service.sweep()).resolves.toEqual({
      skipped: false,
      legacy: 2,
      stalled: 0,
      enqueued: 2,
    });
    expect(repository.findLegacyAssetIds).toHaveBeenCalledWith(100);
    expect(repository.insertPending).toHaveBeenCalledWith([OLD, NEW]);
    expect(enqueued).toEqual([OLD, NEW]);
  });

  it('re-enqueues stalled pending rows and refreshes their sweep clock', async () => {
    const { service, repository, enqueued } = setup({ stalled: [OLD] });

    await expect(service.sweep()).resolves.toEqual({
      skipped: false,
      legacy: 0,
      stalled: 1,
      enqueued: 1,
    });
    expect(repository.findStalledPendingAssetIds).toHaveBeenCalledWith(
      100,
      60_000,
    );
    expect(enqueued).toEqual([OLD]);
    expect(repository.touchPending).toHaveBeenCalledWith([OLD]);
  });

  it('retains pending rows when Redis is unavailable and recovers next sweep', async () => {
    let available = false;
    const { service, repository, warn } = setup({
      legacy: [OLD],
      enqueue: async () => available,
    });

    await expect(service.sweep()).resolves.toMatchObject({
      legacy: 1,
      enqueued: 0,
    });
    expect(repository.touchPending).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(
      'Metadata backfill enqueue unavailable; pending rows retained',
    );

    available = true;
    await expect(service.sweep()).resolves.toMatchObject({
      legacy: 1,
      enqueued: 1,
    });
  });

  it('logs a sanitized code and does not throw when a repository query fails', async () => {
    const { service, repository, warn } = setup();
    repository.findLegacyAssetIds.mockRejectedValueOnce(
      Object.assign(new Error('private database detail'), { code: '42P01' }),
    );

    await expect(service.sweep()).resolves.toMatchObject({ enqueued: 0 });
    expect(warn).toHaveBeenCalledWith(
      'Metadata backfill sweep deferred; PostgreSQL table missing',
    );
  });

  it('does nothing when there are no legacy or stalled rows', async () => {
    const { service, repository, queue } = setup();

    await expect(service.sweep()).resolves.toEqual({
      skipped: false,
      legacy: 0,
      stalled: 0,
      enqueued: 0,
    });
    expect(repository.insertPending).not.toHaveBeenCalled();
    expect(queue.enqueue).not.toHaveBeenCalled();
  });
});
