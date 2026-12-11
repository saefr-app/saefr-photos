import { Logger } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';

import type { LocalStorageService } from '../storage/local-storage.service.js';
import type { AssetsRepository } from './assets.repository.js';
import type { AuthenticatedActor } from '../auth/auth-session.service.js';
import { AssetsService } from './assets.service.js';

const actor: AuthenticatedActor = {
  userId: '00000000-0000-4000-8000-000000000100',
  username: 'owner',
  role: 'user',
  sessionId: '00000000-0000-4000-8000-000000000200',
  expiresAt: new Date('2030-01-01T00:00:00Z'),
  passwordChangeRequired: false,
  csrfToken: Buffer.alloc(32),
};

const first = '550e8400-e29b-41d4-a716-446655440000';
const second = '6ba7b810-9dad-41d1-b04b-00c04fd430c8';
const third = '00000000-0000-4000-8000-000000000003';

function deletedAsset(id: string) {
  return {
    id,
    mime_type: 'image/jpeg',
    storage_path: `/originals/${id}.jpg`,
  };
}

describe('AssetsService bulk lifecycle', () => {
  it('reports only changed IDs in request order', async () => {
    const bulkTrash = vi.fn().mockResolvedValue([third, first]);
    const repository = { bulkTrash } as unknown as AssetsRepository;
    const service = new AssetsService(
      repository,
      {} as unknown as LocalStorageService,
    );

    await expect(
      service.bulkTrash(actor, [first, second, third]),
    ).resolves.toEqual({
      affectedIds: [first, third],
      requestedCount: 3,
      affectedCount: 2,
    });
    expect(bulkTrash).toHaveBeenCalledWith(actor.userId, [first, second, third]);
  });

  it('restores through the owner-scoped repository', async () => {
    const bulkRestore = vi.fn().mockResolvedValue([second]);
    const repository = { bulkRestore } as unknown as AssetsRepository;
    const service = new AssetsService(
      repository,
      {} as unknown as LocalStorageService,
    );

    await expect(
      service.bulkRestore(actor, [second]),
    ).resolves.toEqual({
      affectedIds: [second],
      requestedCount: 1,
      affectedCount: 1,
    });
    expect(bulkRestore).toHaveBeenCalledWith(actor.userId, [second]);
  });

  it('purges storage for every committed deletion', async () => {
    const records = [deletedAsset(first), deletedAsset(second)];
    const bulkDelete = vi.fn().mockResolvedValue(records);
    const purgeImage = vi.fn().mockResolvedValue(undefined);
    const service = new AssetsService(
      { bulkDelete } as unknown as AssetsRepository,
      { purgeImage } as unknown as LocalStorageService,
    );

    await expect(
      service.bulkDelete(actor, [second, first]),
    ).resolves.toEqual({
      affectedIds: [second, first],
      requestedCount: 2,
      affectedCount: 2,
    });
    expect(purgeImage).toHaveBeenCalledTimes(2);
    expect(purgeImage).toHaveBeenCalledWith(
      first,
      'image/jpeg',
      records[0].storage_path,
    );
    expect(purgeImage).toHaveBeenCalledWith(
      second,
      'image/jpeg',
      records[1].storage_path,
    );
  });

  it('does not purge anything when no row was deleted', async () => {
    const purgeImage = vi.fn();
    const service = new AssetsService(
      {
        bulkDelete: vi.fn().mockResolvedValue([]),
      } as unknown as AssetsRepository,
      { purgeImage } as unknown as LocalStorageService,
    );

    await expect(service.bulkDelete(actor, [first])).resolves.toEqual({
      affectedIds: [],
      requestedCount: 1,
      affectedCount: 0,
    });
    expect(purgeImage).not.toHaveBeenCalled();
  });

  it('keeps the committed result when storage cleanup fails', async () => {
    const log = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    const purgeImage = vi
      .fn()
      .mockRejectedValueOnce(new Error('disk offline'))
      .mockResolvedValue(undefined);
    const service = new AssetsService(
      {
        bulkDelete: vi
          .fn()
          .mockResolvedValue([deletedAsset(first), deletedAsset(second)]),
      } as unknown as AssetsRepository,
      { purgeImage } as unknown as LocalStorageService,
    );

    await expect(service.bulkDelete(actor, [first, second])).resolves.toEqual({
      affectedIds: [first, second],
      requestedCount: 2,
      affectedCount: 2,
    });
    expect(purgeImage).toHaveBeenCalledTimes(2);
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining(`Orphaned asset storage for ${first}`),
    );
    log.mockRestore();
  });

  it('falls back to deleteImage for storage doubles without purgeImage', async () => {
    const deleteImage = vi.fn().mockResolvedValue(undefined);
    const service = new AssetsService(
      {
        bulkDelete: vi.fn().mockResolvedValue([deletedAsset(first)]),
      } as unknown as AssetsRepository,
      { deleteImage } as unknown as LocalStorageService,
    );

    await service.bulkDelete(actor, [first]);
    expect(deleteImage).toHaveBeenCalledWith(first, 'image/jpeg');
  });
});
