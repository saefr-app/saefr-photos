import { Readable } from 'node:stream';

import { NotFoundException } from '@nestjs/common';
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

const asset = {
  id: '550e8400-e29b-41d4-a716-446655440000',
  filename: 'holiday.jpg',
  mime_type: 'image/jpeg',
  size: 2450000,
  storage_path: '/storage/originals/550e8400-e29b-41d4-a716-446655440000.jpg',
  created_at: new Date('2026-10-15T12:00:00.000Z'),
};

function createStorageMock() {
  const openOriginal = vi.fn().mockImplementation(async () => ({
    stream: Readable.from([Buffer.from('original')]),
    size: 8,
  }));

  const openThumbnail = vi.fn().mockImplementation(async () => ({
    stream: Readable.from([Buffer.from('thumbnail')]),
    size: 9,
  }));

  return {
    storage: {
      openOriginal,
      openThumbnail,
    } as unknown as LocalStorageService,
    openOriginal,
    openThumbnail,
  };
}

describe('AssetsService', () => {
  it('returns all assets as public metadata', async () => {
    const findAll = vi.fn().mockResolvedValue([asset]);
    const repository = {
      findAll,
    } as unknown as AssetsRepository;

    const { storage } = createStorageMock();
    const service = new AssetsService(repository, storage);

    await expect(service.findAll(actor)).resolves.toEqual([
      {
        id: asset.id,
        filename: asset.filename,
        mime_type: asset.mime_type,
        size: asset.size,
        created_at: '2026-10-15T12:00:00.000Z',
        takenAt: null,
        width: null,
        height: null,
      },
    ]);
    expect(findAll).toHaveBeenCalledWith(actor.userId);
  });

  it('returns one asset by UUID', async () => {
    const findById = vi.fn().mockResolvedValue(asset);
    const repository = {
      findById,
    } as unknown as AssetsRepository;

    const { storage } = createStorageMock();
    const service = new AssetsService(repository, storage);

    await expect(service.findById(actor, asset.id)).resolves.toMatchObject({
      id: asset.id,
      filename: 'holiday.jpg',
    });
    expect(findById).toHaveBeenCalledWith(asset.id, actor.userId);
  });

  it('throws 404 when an asset does not exist', async () => {
    const repository = {
      findById: vi.fn().mockResolvedValue(undefined),
    } as unknown as AssetsRepository;

    const { storage } = createStorageMock();
    const service = new AssetsService(repository, storage);

    await expect(
      service.findById(actor, '11111111-1111-4111-8111-111111111111'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('adds orientation-corrected timeline fields to active pages', async () => {
    const rotatedId = '550e8400-e29b-41d4-a716-446655440001';
    const plainId = '550e8400-e29b-41d4-a716-446655440002';
    const pendingId = '550e8400-e29b-41d4-a716-446655440003';
    const pageRow = (overrides: Record<string, unknown>) => ({
      ...asset,
      lifecycle_version: '0',
      cursor_timestamp: '2026-10-15T12:00:00.000000Z',
      ...overrides,
    });
    const findPage = vi.fn().mockResolvedValue([
      pageRow({
        id: rotatedId,
        taken_at: new Date('2024-06-01T10:15:30.123Z'),
        taken_timestamp: '2024-06-01T10:15:30.123456Z',
        exif_width: 4000,
        exif_height: 3000,
        orientation: 6,
        cursor_timestamp: '2024-06-01T10:15:30.123456Z',
      }),
      pageRow({
        id: plainId,
        taken_at: null,
        taken_timestamp: null,
        exif_width: 4000,
        exif_height: 3000,
        orientation: 1,
      }),
      pageRow({
        id: pendingId,
        taken_at: null,
        taken_timestamp: null,
        exif_width: null,
        exif_height: null,
        orientation: null,
      }),
    ]);
    const countForOwner = vi.fn().mockResolvedValue(3);
    const repository = {
      findPage,
      countForOwner,
    } as unknown as AssetsRepository;

    const { storage } = createStorageMock();
    const service = new AssetsService(repository, storage);

    const page = await service.findPage(actor, 'active', {
      limit: 50,
      cursor: null,
    });

    expect(page.total).toBe(3);
    expect(countForOwner).toHaveBeenCalledWith(actor.userId, 'active');
    expect(page.next_cursor).toBeNull();
    expect(page.items[0]).toMatchObject({
      id: rotatedId,
      takenAt: '2024-06-01T10:15:30.123456Z',
      width: 3000,
      height: 4000,
    });
    expect(page.items[1]).toMatchObject({
      id: plainId,
      takenAt: null,
      width: 4000,
      height: 3000,
    });
    expect(page.items[2]).toMatchObject({
      id: pendingId,
      takenAt: null,
      width: null,
      height: null,
    });
    for (const item of page.items) {
      expect(item).not.toHaveProperty('exif_width');
      expect(item).not.toHaveProperty('storage_path');
    }
    expect(findPage).toHaveBeenCalledWith(actor.userId, 'active', 50, null);
  });

  it('adds timeline fields to Trash pages without changing trash fields', async () => {
    const findPage = vi.fn().mockResolvedValue([
      {
        ...asset,
        lifecycle_version: '1',
        cursor_timestamp: '2026-10-15T12:00:00.000000Z',
        trashed_at: new Date('2026-10-26T10:10:00.123Z'),
        trashed_timestamp: '2026-10-26T10:10:00.123456Z',
        taken_at: null,
        taken_timestamp: null,
        exif_width: 4000,
        exif_height: 3000,
        orientation: 8,
      },
    ]);
    const countForOwner = vi.fn().mockResolvedValue(1);
    const repository = {
      findPage,
      countForOwner,
    } as unknown as AssetsRepository;

    const { storage } = createStorageMock();
    const service = new AssetsService(repository, storage);

    const page = await service.findPage(actor, 'trash', {
      limit: 50,
      cursor: null,
    });

    expect(page.total).toBe(1);
    expect(countForOwner).toHaveBeenCalledWith(actor.userId, 'trash');

    expect(page.items[0]).toMatchObject({
      id: asset.id,
      lifecycle_version: '1',
      trashed_at: '2026-10-26T10:10:00.123456Z',
      takenAt: null,
      width: 3000,
      height: 4000,
    });
  });

  it('returns sanitized detail metadata with swapped dimensions', async () => {
    const findDetailById = vi.fn().mockResolvedValue({
      ...asset,
      lifecycle_version: '3',
      taken_at: new Date('2024-06-01T10:15:30.123Z'),
      taken_timestamp: '2024-06-01T10:15:30.123456Z',
      trashed_timestamp: null,
      has_metadata: true,
      metadata_status: 'completed',
      timezone_offset: '+02:00',
      orientation: 6,
      exif_width: 4000,
      exif_height: 3000,
      camera_make: 'Canon',
      camera_model: 'Canon EOS R5',
      lens_model: 'RF24-105mm',
      f_number: 2.8,
      exposure_time: '1/250',
      iso: 400,
      focal_length: 35,
      flash: false,
      latitude: 51.5,
      longitude: -0.12,
      altitude: 87,
      extracted_at: new Date('2026-12-05T08:30:00.000Z'),
      extracted_timestamp: '2026-12-05T08:30:00.123456Z',
    });
    const repository = { findDetailById } as unknown as AssetsRepository;

    const { storage } = createStorageMock();
    const service = new AssetsService(repository, storage);

    const { body, version } = await service.findByIdWithVersion(
      actor,
      asset.id,
    );

    expect(version).toBe('3');
    expect(findDetailById).toHaveBeenCalledWith(asset.id, actor.userId);
    expect(body).toMatchObject({
      id: asset.id,
      takenAt: '2024-06-01T10:15:30.123456Z',
      width: 3000,
      height: 4000,
      trashed_at: null,
    });
    expect(body.metadata).toEqual({
      status: 'completed',
      timezoneOffset: '+02:00',
      orientation: 6,
      cameraMake: 'Canon',
      cameraModel: 'Canon EOS R5',
      lensModel: 'RF24-105mm',
      fNumber: 2.8,
      exposureTime: '1/250',
      iso: 400,
      focalLength: 35,
      flash: false,
      latitude: 51.5,
      longitude: -0.12,
      altitude: 87,
      extractedAt: '2026-12-05T08:30:00.123456Z',
    });
    const serialized = JSON.stringify(body);
    expect(serialized).not.toContain('error_code');
    expect(serialized).not.toContain('errorCode');
    expect(serialized).not.toContain('exif_width');
    expect(serialized).not.toContain('storage_path');
  });

  it('returns trashed detail with null metadata for legacy rows', async () => {
    const findDetailById = vi.fn().mockResolvedValue({
      ...asset,
      lifecycle_version: '1',
      taken_at: null,
      taken_timestamp: null,
      trashed_timestamp: '2026-10-26T10:10:00.123456Z',
      has_metadata: false,
      exif_width: null,
      exif_height: null,
      orientation: null,
    });
    const repository = { findDetailById } as unknown as AssetsRepository;

    const { storage } = createStorageMock();
    const service = new AssetsService(repository, storage);

    const body = await service.findById(actor, asset.id);

    expect(body).toMatchObject({
      id: asset.id,
      takenAt: null,
      width: null,
      height: null,
      trashed_at: '2026-10-26T10:10:00.123456Z',
      metadata: null,
    });
  });

  it('falls back to legacy findById doubles without a detail method', async () => {
    const findById = vi.fn().mockResolvedValue({
      ...asset,
      lifecycle_version: '0',
    });
    const repository = { findById } as unknown as AssetsRepository;

    const { storage } = createStorageMock();
    const service = new AssetsService(repository, storage);

    const { body, version } = await service.findByIdWithVersion(
      actor,
      asset.id,
    );

    expect(version).toBe('0');
    expect(findById).toHaveBeenCalledWith(asset.id, actor.userId);
    expect(body).toMatchObject({
      id: asset.id,
      takenAt: null,
      width: null,
      height: null,
      trashed_at: null,
      metadata: null,
    });
  });

  it('opens an original image through the storage service', async () => {
    const findFileById = vi.fn().mockResolvedValue(asset);
    const repository = {
      findFileById,
    } as unknown as AssetsRepository;

    const { storage, openOriginal } = createStorageMock();
    const service = new AssetsService(repository, storage);

    const file = await service.getOriginal(actor, asset.id);

    expect(file.contentType).toBe('image/jpeg');
    expect(file.size).toBe(8);
    expect(findFileById).toHaveBeenCalledWith(asset.id, actor.userId);

    expect(openOriginal).toHaveBeenCalledWith(
      asset.id,
      asset.mime_type,
      asset.storage_path,
    );

    file.stream.destroy();
  });

  it('opens a trashed original image through the storage service', async () => {
    const findTrashFileById = vi.fn().mockResolvedValue(asset);
    const repository = {
      findTrashFileById,
    } as unknown as AssetsRepository;

    const { storage, openOriginal } = createStorageMock();
    const service = new AssetsService(repository, storage);

    const file = await service.getTrashOriginal(actor, asset.id);

    expect(file.contentType).toBe('image/jpeg');
    expect(file.size).toBe(8);
    expect(findTrashFileById).toHaveBeenCalledWith(asset.id, actor.userId);
    expect(openOriginal).toHaveBeenCalledWith(
      asset.id,
      asset.mime_type,
      asset.storage_path,
    );

    file.stream.destroy();
  });

  it('rejects Trash originals for active or unknown assets', async () => {
    const repository = {
      findTrashFileById: vi.fn().mockResolvedValue(undefined),
    } as unknown as AssetsRepository;

    const { storage, openOriginal } = createStorageMock();
    const service = new AssetsService(repository, storage);

    await expect(
      service.getTrashOriginal(actor, '11111111-1111-4111-8111-111111111111'),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(openOriginal).not.toHaveBeenCalled();
  });

  it('opens thumbnails as JPEG files', async () => {
    const findFileById = vi.fn().mockResolvedValue(asset);
    const repository = {
      findFileById,
    } as unknown as AssetsRepository;

    const { storage, openThumbnail } = createStorageMock();
    const service = new AssetsService(repository, storage);

    const file = await service.getThumbnail(actor, asset.id);

    expect(file.contentType).toBe('image/jpeg');
    expect(findFileById).toHaveBeenCalledWith(asset.id, actor.userId);
    expect(openThumbnail).toHaveBeenCalledWith(asset.id);

    file.stream.destroy();
  });

  it('rejects file requests for unknown assets', async () => {
    const repository = {
      findFileById: vi.fn().mockResolvedValue(undefined),
    } as unknown as AssetsRepository;

    const { storage, openOriginal } = createStorageMock();
    const service = new AssetsService(repository, storage);

    await expect(
      service.getOriginal(actor, '11111111-1111-4111-8111-111111111111'),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(openOriginal).not.toHaveBeenCalled();
  });
});
