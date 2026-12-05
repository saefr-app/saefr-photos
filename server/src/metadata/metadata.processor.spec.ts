import { describe, expect, it, vi } from 'vitest';

import {
  MetadataProcessor,
  MetadataTransientError,
} from './metadata.processor.js';
import type { MetadataTarget } from './metadata.repository.js';
import type { ExtractedAssetMetadata } from './exif-metadata.types.js';

const ASSET_ID = '550e8400-e29b-41d4-a716-446655440000';

const metadata: ExtractedAssetMetadata = {
  takenAt: new Date('2026-01-02T03:04:05.000Z'),
  timezoneOffset: 'Z',
  orientation: 1,
  exifWidth: 4000,
  exifHeight: 3000,
  cameraMake: 'Synthetic',
  cameraModel: 'Camera',
  lensModel: null,
  fNumber: 2.8,
  exposureTime: '1/250',
  iso: 100,
  focalLength: 35,
  flash: false,
  latitude: null,
  longitude: null,
  altitude: null,
};

function target(
  status: 'pending' | 'completed' | 'failed' | null,
): MetadataTarget {
  return {
    asset: {
      id: ASSET_ID,
      mime_type: 'image/jpeg',
      storage_path: `/storage/originals/${ASSET_ID}.jpg`,
      taken_at: null,
    },
    metadata: status === null ? null : { status },
  };
}

function setup(options: {
  schema?: boolean;
  target?: MetadataTarget | null;
  extract?:
    | { ok: true; metadata: ExtractedAssetMetadata }
    | { ok: false; errorCode: 'FILE_READ_ERROR' | 'MALFORMED_METADATA' | 'UNSUPPORTED_FORMAT' };
  resolve?: Error;
} = {}) {
  const repository = {
    schemaPresent: vi.fn().mockResolvedValue(options.schema ?? true),
    findTarget: vi
      .fn()
      .mockResolvedValue(options.target === undefined ? target('pending') : options.target),
    ensurePending: vi.fn().mockResolvedValue(undefined),
    complete: vi.fn().mockResolvedValue(undefined),
    fail: vi.fn().mockResolvedValue(undefined),
  };
  const extractor = {
    extractFromFile: vi
      .fn()
      .mockResolvedValue(
        options.extract ?? { ok: true, metadata },
      ),
  };
  const resolver = {
    resolve: options.resolve
      ? vi.fn().mockRejectedValue(options.resolve)
      : vi.fn().mockResolvedValue(`/storage/originals/${ASSET_ID}.jpg`),
  };
  return {
    processor: new MetadataProcessor(repository, extractor, resolver),
    repository,
    extractor,
    resolver,
  };
}

describe('MetadataProcessor', () => {
  it('treats a missing metadata schema as a safe no-op', async () => {
    const { processor, repository, extractor } = setup({ schema: false });

    await expect(
      processor.process(ASSET_ID, { attemptsMade: 0, attempts: 3 }),
    ).resolves.toEqual({ kind: 'noop', reason: 'schema' });
    expect(repository.findTarget).not.toHaveBeenCalled();
    expect(extractor.extractFromFile).not.toHaveBeenCalled();
  });

  it('no-ops for a missing asset', async () => {
    const { processor, extractor } = setup({ target: null });

    await expect(
      processor.process(ASSET_ID, { attemptsMade: 0, attempts: 3 }),
    ).resolves.toEqual({ kind: 'noop', reason: 'missing' });
    expect(extractor.extractFromFile).not.toHaveBeenCalled();
  });

  it.each(['completed', 'failed'] as const)(
    'no-ops an already %s row without touching storage',
    async (status) => {
      const { processor, resolver, extractor } = setup({
        target: target(status),
      });

      await expect(
        processor.process(ASSET_ID, { attemptsMade: 0, attempts: 3 }),
      ).resolves.toEqual({ kind: 'noop', reason: 'terminal' });
      expect(resolver.resolve).not.toHaveBeenCalled();
      expect(extractor.extractFromFile).not.toHaveBeenCalled();
    },
  );

  it('creates a pending row for legacy assets and completes extraction', async () => {
    const { processor, repository } = setup({ target: target(null) });

    await expect(
      processor.process(ASSET_ID, { attemptsMade: 0, attempts: 3 }),
    ).resolves.toEqual({ kind: 'completed' });
    expect(repository.ensurePending).toHaveBeenCalledWith(ASSET_ID);
    expect(repository.complete).toHaveBeenCalledWith(ASSET_ID, metadata);
    expect(repository.fail).not.toHaveBeenCalled();
  });

  it('marks malformed and unsupported metadata as permanent failures', async () => {
    for (const errorCode of ['MALFORMED_METADATA', 'UNSUPPORTED_FORMAT'] as const) {
      const { processor, repository, extractor } = setup({
        extract: { ok: false, errorCode },
      });

      await expect(
        processor.process(ASSET_ID, { attemptsMade: 0, attempts: 3 }),
      ).resolves.toEqual({ kind: 'failed', errorCode });
      expect(repository.fail).toHaveBeenCalledWith(ASSET_ID, errorCode);
      expect(extractor.extractFromFile).toHaveBeenCalledWith(
        `/storage/originals/${ASSET_ID}.jpg`,
      );
    }
  });

  it('throws a transient read error until the final bounded attempt', async () => {
    const { processor, repository } = setup({
      extract: { ok: false, errorCode: 'FILE_READ_ERROR' },
    });

    await expect(
      processor.process(ASSET_ID, { attemptsMade: 0, attempts: 3 }),
    ).rejects.toBeInstanceOf(MetadataTransientError);
    expect(repository.fail).not.toHaveBeenCalled();

    await expect(
      processor.process(ASSET_ID, { attemptsMade: 1, attempts: 3 }),
    ).rejects.toBeInstanceOf(MetadataTransientError);
    expect(repository.fail).not.toHaveBeenCalled();

    await expect(
      processor.process(ASSET_ID, { attemptsMade: 2, attempts: 3 }),
    ).resolves.toEqual({ kind: 'failed', errorCode: 'FILE_READ_ERROR' });
    expect(repository.fail).toHaveBeenCalledWith(ASSET_ID, 'FILE_READ_ERROR');
  });

  it('retries an unavailable storage binding and records a final read failure', async () => {
    const { processor, repository, extractor } = setup({
      resolve: new Error('Storage unavailable'),
    });

    await expect(
      processor.process(ASSET_ID, { attemptsMade: 0, attempts: 2 }),
    ).rejects.toBeInstanceOf(MetadataTransientError);
    expect(extractor.extractFromFile).not.toHaveBeenCalled();

    await expect(
      processor.process(ASSET_ID, { attemptsMade: 1, attempts: 2 }),
    ).resolves.toEqual({ kind: 'failed', errorCode: 'FILE_READ_ERROR' });
    expect(repository.fail).toHaveBeenCalledWith(ASSET_ID, 'FILE_READ_ERROR');
  });
});
