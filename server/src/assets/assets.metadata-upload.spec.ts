import { Readable } from 'node:stream';

import { describe, expect, it, vi } from 'vitest';

import type { AssetsRepository } from './assets.repository.js';
import { AssetsService } from './assets.service.js';
import type { AuthenticatedActor } from '../auth/auth-session.service.js';
import { ExifMetadataExtractor } from '../metadata/exif-metadata.extractor.js';
import type { MetadataQueue } from '../metadata/metadata-queue.js';
import type { LocalStorageService } from '../storage/local-storage.service.js';
import { buildJpeg } from '../../test/fixtures/exif-image-fixtures.js';

const actor: AuthenticatedActor = {
  userId: '00000000-0000-4000-8000-000000000100',
  username: 'owner',
  role: 'user',
  sessionId: '00000000-0000-4000-8000-000000000200',
  expiresAt: new Date('2030-01-01T00:00:00Z'),
  passwordChangeRequired: false,
  csrfToken: Buffer.alloc(32),
};

function setup(options: {
  schema?: boolean;
  file?: Buffer | Error;
  enqueue?: () => Promise<boolean>;
} = {}) {
  const createForActor = vi.fn(async (_actor, asset) => ({
    status: 'committed' as const,
    asset,
    metadataPending: options.schema ?? true,
  }));
  const repository = {
    assertIdAvailableForPublication: vi.fn().mockResolvedValue(undefined),
    hasMetadataSchema: vi.fn().mockResolvedValue(options.schema ?? true),
    createForActor,
  } as unknown as AssetsRepository;

  const openOriginal = vi.fn(async () => {
    if (options.file instanceof Error) throw options.file;
    return {
      stream: Readable.from([options.file ?? buildJpeg()]),
      size: options.file?.length ?? 2,
    };
  });
  const storage = {
    saveImage: vi.fn().mockResolvedValue({
      storagePath: '/storage/originals/new.jpg',
      mimeType: 'image/jpeg',
      size: 128,
    }),
    deleteImage: vi.fn(),
    openOriginal,
  } as unknown as LocalStorageService;

  const enqueue = vi.fn(options.enqueue ?? (async () => true));
  const queue = { enqueue } as unknown as MetadataQueue;

  const service = new AssetsService(
    repository,
    storage,
    new ExifMetadataExtractor(),
    queue,
  );

  return { service, createForActor, openOriginal, enqueue };
}

const upload = {
  filename: 'holiday.jpg',
  mimeType: 'image/jpeg',
  stream: Readable.from([Buffer.from('image')]),
};

describe('upload metadata fast path', () => {
  it('stores the EXIF capture time and enqueues extraction after commit', async () => {
    const jpeg = buildJpeg({
      exif: { dateTimeOriginal: '2026:05:04 03:02:01' },
    });
    const { service, createForActor, enqueue } = setup({ file: jpeg });

    await expect(service.upload(actor, upload)).resolves.toMatchObject({
      filename: 'holiday.jpg',
      mime_type: 'image/jpeg',
    });

    expect(createForActor).toHaveBeenCalledWith(
      actor,
      expect.objectContaining({ mime_type: 'image/jpeg' }),
      { takenAt: new Date(Date.UTC(2026, 4, 4, 3, 2, 1)) },
    );
    expect(enqueue).toHaveBeenCalledWith(expect.any(String));
  });

  it('keeps a valid image without EXIF and still schedules worker extraction', async () => {
    const { service, createForActor, enqueue } = setup({
      file: buildJpeg(),
    });

    await expect(service.upload(actor, upload)).resolves.toBeDefined();

    expect(createForActor).toHaveBeenCalledWith(
      actor,
      expect.any(Object),
      { takenAt: null },
    );
    expect(enqueue).toHaveBeenCalledOnce();
  });

  it('does not fail the upload when the original cannot be read', async () => {
    const { service, createForActor, enqueue } = setup({
      file: Object.assign(new Error('private storage path'), { code: 'EIO' }),
    });

    await expect(service.upload(actor, upload)).resolves.toBeDefined();

    expect(createForActor).toHaveBeenCalledWith(
      actor,
      expect.any(Object),
      { takenAt: null },
    );
    expect(enqueue).toHaveBeenCalledOnce();
  });

  it('does not fail the upload when Redis is unavailable', async () => {
    const { service } = setup({
      enqueue: async () => {
        throw new Error('private redis credential');
      },
    });

    await expect(service.upload(actor, upload)).resolves.toBeDefined();
  });

  it('omits metadata writes on a pre-M14 schema', async () => {
    const { service, createForActor, openOriginal, enqueue } = setup({
      schema: false,
    });

    await expect(service.upload(actor, upload)).resolves.toBeDefined();

    expect(createForActor).toHaveBeenCalledWith(actor, expect.any(Object));
    expect(createForActor.mock.calls[0]).toHaveLength(2);
    expect(openOriginal).not.toHaveBeenCalled();
    expect(enqueue).not.toHaveBeenCalled();
  });
});
