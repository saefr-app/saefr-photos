import { Readable } from 'node:stream';

import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { LegacyAssetsTestModule } from './helpers/legacy-assets-test.module.js';
import { AssetsRepository } from '../src/assets/assets.repository.js';
import { RequestAuthenticator } from '../src/auth/request-auth.js';
import {
  assetActor,
  assetAuthenticator,
  assetHeaders,
} from './helpers/asset-auth.js';
import { DatabaseService } from '../src/database/database.service.js';
import { LocalStorageService } from '../src/storage/local-storage.service.js';

const asset = {
  id: '550e8400-e29b-41d4-a716-446655440000',
  filename: 'holiday.jpg',
  mime_type: 'image/jpeg',
  size: 2450000,
  storage_path: '/storage/originals/550e8400-e29b-41d4-a716-446655440000.jpg',
  created_at: new Date('2026-10-15T12:00:00.000Z'),
  cursor_timestamp: '2026-10-15T12:00:00.000000Z',
  lifecycle_version: '0',
  taken_at: new Date('2024-06-01T10:15:30.123Z'),
  taken_timestamp: '2024-06-01T10:15:30.123456Z',
  exif_width: 4000,
  exif_height: 3000,
  orientation: 6,
};

const detailAsset = {
  ...asset,
  trashed_timestamp: null,
  has_metadata: true,
  metadata_status: 'completed',
  timezone_offset: '+02:00',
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
};

const originalBytes = Buffer.from('original image bytes');
const thumbnailBytes = Buffer.from('thumbnail image bytes');

describe('Assets API (e2e)', () => {
  let app: NestFastifyApplication;

  const findPage = vi.fn().mockResolvedValue([asset]);
  const countForOwner = vi.fn().mockResolvedValue(1);

  const findById = vi.fn().mockImplementation(async (id: string) => {
    return id === asset.id ? asset : undefined;
  });

  const findDetailById = vi.fn().mockImplementation(async (id: string) => {
    return id === asset.id ? detailAsset : undefined;
  });

  const findFileById = vi.fn().mockImplementation(async (id: string) => {
    return id === asset.id ? asset : undefined;
  });

  const bulkTrash = vi.fn().mockResolvedValue([asset.id]);
  const bulkRestore = vi.fn().mockResolvedValue([asset.id]);
  const bulkDelete = vi.fn().mockResolvedValue([
    {
      id: asset.id,
      mime_type: asset.mime_type,
      storage_path: asset.storage_path,
    },
  ]);
  const purgeImage = vi.fn().mockResolvedValue(undefined);

  const openOriginal = vi.fn().mockImplementation(async () => ({
    stream: Readable.from([originalBytes]),
    size: originalBytes.length,
  }));

  const openThumbnail = vi.fn().mockImplementation(async () => ({
    stream: Readable.from([thumbnailBytes]),
    size: thumbnailBytes.length,
  }));

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [LegacyAssetsTestModule],
    })
      .overrideProvider(DatabaseService)
      .useValue({
        ping: vi.fn().mockResolvedValue(undefined),
      })
      .overrideProvider(RequestAuthenticator)
      .useValue(assetAuthenticator)
      .overrideProvider(AssetsRepository)
      .useValue({
        findPage,
        countForOwner,
        findById,
        findDetailById,
        findFileById,
        bulkTrash,
        bulkRestore,
        bulkDelete,
      })
      .overrideProvider(LocalStorageService)
      .useValue({
        openOriginal,
        openThumbnail,
        purgeImage,
      })
      .compile();

    app = moduleFixture.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter({
        routerOptions: {
          ignoreTrailingSlash: true,
        },
      }),
    );

    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it('lists asset metadata', async () => {
    const response = await app.inject({
      headers: assetHeaders(),
      method: 'GET',
      url: '/api/v1/assets',
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      items: [
        {
          id: asset.id,
          filename: asset.filename,
          mime_type: asset.mime_type,
          size: asset.size,
          created_at: '2026-10-15T12:00:00.000Z',
          takenAt: '2024-06-01T10:15:30.123456Z',
          width: 3000,
          height: 4000,
          lifecycle_version: '0',
        },
      ],
      total: 1,
      next_cursor: null,
    });

    expect(response.json().items[0]).not.toHaveProperty('storage_path');
  });

  it('supports the trailing slash', async () => {
    const response = await app.inject({
      headers: assetHeaders(),
      method: 'GET',
      url: '/api/v1/assets/',
    });

    expect(response.statusCode).toBe(200);
  });

  it('retrieves metadata by UUID', async () => {
    const response = await app.inject({
      headers: assetHeaders(),
      method: 'GET',
      url: `/api/v1/assets/${asset.id}`,
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      id: asset.id,
      filename: asset.filename,
      takenAt: '2024-06-01T10:15:30.123456Z',
      width: 3000,
      height: 4000,
      trashed_at: null,
      metadata: {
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
      },
    });
    expect(response.json()).not.toHaveProperty('storage_path');
    expect(response.json()).not.toHaveProperty('error_code');
    expect(response.json().metadata).not.toHaveProperty('errorCode');
    expect(response.json().metadata).not.toHaveProperty('exifWidth');
  });

  it('rejects unauthenticated detail requests and malformed cursors', async () => {
    findDetailById.mockClear();
    const unauthenticated = await app.inject({
      method: 'GET',
      url: `/api/v1/assets/${asset.id}`,
    });
    expect(unauthenticated.statusCode).toBe(401);
    expect(findDetailById).not.toHaveBeenCalled();

    const malformed = await app.inject({
      headers: assetHeaders(),
      method: 'GET',
      url: '/api/v1/assets?cursor=!!!',
    });
    expect(malformed.statusCode).toBe(400);
  });

  it('returns 404 for an unknown asset', async () => {
    const response = await app.inject({
      headers: assetHeaders(),
      method: 'GET',
      url: '/api/v1/assets/11111111-1111-4111-8111-111111111111',
    });

    expect(response.statusCode).toBe(404);
  });

  it('returns 400 for an invalid UUID', async () => {
    const response = await app.inject({
      headers: assetHeaders(),
      method: 'GET',
      url: '/api/v1/assets/not-a-uuid',
    });

    expect(response.statusCode).toBe(400);
  });

  it('moves multiple owned photos to Trash and de-duplicates IDs', async () => {
    bulkTrash.mockClear();

    const response = await app.inject({
      headers: assetHeaders(true),
      method: 'POST',
      url: '/api/v1/assets/trash',
      payload: { ids: [asset.id, asset.id] },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      affectedIds: [asset.id],
      requestedCount: 1,
      affectedCount: 1,
    });
    expect(bulkTrash).toHaveBeenCalledWith(assetActor.userId, [asset.id]);
  });

  it('restores multiple owned photos from Trash', async () => {
    bulkRestore.mockClear();

    const response = await app.inject({
      headers: assetHeaders(true),
      method: 'POST',
      url: '/api/v1/assets/restore',
      payload: { ids: [asset.id] },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      affectedIds: [asset.id],
      requestedCount: 1,
      affectedCount: 1,
    });
    expect(bulkRestore).toHaveBeenCalledWith(assetActor.userId, [asset.id]);
  });

  it('permanently deletes selected Trash photos and purges their storage', async () => {
    bulkDelete.mockClear();
    purgeImage.mockClear();

    const response = await app.inject({
      headers: assetHeaders(true),
      method: 'POST',
      url: '/api/v1/assets/delete',
      payload: { ids: [asset.id] },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      affectedIds: [asset.id],
      requestedCount: 1,
      affectedCount: 1,
    });
    expect(bulkDelete).toHaveBeenCalledWith(assetActor.userId, [asset.id]);
    expect(purgeImage).toHaveBeenCalledWith(
      asset.id,
      asset.mime_type,
      asset.storage_path,
    );
  });

  it.each(['trash', 'restore', 'delete'])(
    'rejects an invalid bulk %s body with a safe 400',
    async (action) => {
      for (const payload of [
        {},
        { ids: [] },
        { ids: ['not-a-uuid'] },
        { ids: Array.from({ length: 201 }, () => asset.id) },
      ]) {
        const response = await app.inject({
          headers: assetHeaders(true),
          method: 'POST',
          url: `/api/v1/assets/${action}`,
          payload,
        });
        expect(response.statusCode).toBe(400);
        expect(response.json()).toEqual({
          statusCode: 400,
          message: 'Invalid request',
          error: 'Bad Request',
        });
      }
    },
  );

  it.each(['trash', 'restore', 'delete'])(
    'requires authentication and CSRF for bulk %s',
    async (action) => {
      const unauthenticated = await app.inject({
        method: 'POST',
        url: `/api/v1/assets/${action}`,
        payload: { ids: [asset.id] },
      });
      expect(unauthenticated.statusCode).toBe(401);

      const noCsrf = await app.inject({
        headers: assetHeaders(false),
        method: 'POST',
        url: `/api/v1/assets/${action}`,
        payload: { ids: [asset.id] },
      });
      expect(noCsrf.statusCode).toBe(403);

      const foreignOrigin = await app.inject({
        headers: {
          ...assetHeaders(false),
          Origin: 'http://evil.example',
          'X-CSRF-Token': assetActor.csrfToken.toString('base64url'),
        },
        method: 'POST',
        url: `/api/v1/assets/${action}`,
        payload: { ids: [asset.id] },
      });
      expect(foreignOrigin.statusCode).toBe(403);
    },
  );

  it('streams the original image', async () => {
    const response = await app.inject({
      headers: assetHeaders(),
      method: 'GET',
      url: `/api/v1/assets/${asset.id}/original`,
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toContain('image/jpeg');
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.rawPayload).toEqual(originalBytes);
  });

  it('streams the JPEG thumbnail', async () => {
    const response = await app.inject({
      headers: assetHeaders(),
      method: 'GET',
      url: `/api/v1/assets/${asset.id}/thumbnail`,
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toContain('image/jpeg');
    expect(response.rawPayload).toEqual(thumbnailBytes);
  });

  it('returns 404 for a missing thumbnail file', async () => {
    openThumbnail.mockRejectedValueOnce(
      new NotFoundException('Asset file not found'),
    );

    const response = await app.inject({
      headers: assetHeaders(),
      method: 'GET',
      url: `/api/v1/assets/${asset.id}/thumbnail`,
    });

    expect(response.statusCode).toBe(404);
  });

  it('returns 404 for an unknown original image', async () => {
    const response = await app.inject({
      headers: assetHeaders(),
      method: 'GET',
      url: '/api/v1/assets/11111111-1111-4111-8111-111111111111/original',
    });

    expect(response.statusCode).toBe(404);
  });

  it('rejects invalid UUIDs on file endpoints', async () => {
    const response = await app.inject({
      headers: assetHeaders(),
      method: 'GET',
      url: '/api/v1/assets/invalid/thumbnail',
    });

    expect(response.statusCode).toBe(400);
  });
});
