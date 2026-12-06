import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { sql } from 'kysely';
import sharp from 'sharp';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { AssetsRepository } from '../src/assets/assets.repository.js';
import type { AuthenticatedActor } from '../src/auth/auth-session.service.js';
import { DatabaseService } from '../src/database/database.service.js';
import { migrateToLatest } from '../src/database/migrations/migration-runner.js';
import { ExifMetadataExtractor } from '../src/metadata/exif-metadata.extractor.js';
import { MetadataBackfillService } from '../src/metadata/metadata-backfill.service.js';
import { MetadataProcessor } from '../src/metadata/metadata.processor.js';
import { MetadataRepository } from '../src/metadata/metadata.repository.js';
import { buildJpeg } from './fixtures/exif-image-fixtures.js';
import { testConfig } from './helpers/integration-database.js';

const USER_ID = randomUUID();

function assetId(): string {
  return randomUUID();
}

describe('metadata extraction on disposable PostgreSQL 18', () => {
  let database: DatabaseService;
  let assets: AssetsRepository;
  let metadata: MetadataRepository;
  let root: string;

  const actor: AuthenticatedActor = {
    userId: USER_ID,
    username: 'metadata-owner',
    role: 'user',
    sessionId: '00000000-0000-4000-8000-000000000200',
    expiresAt: new Date(Date.now() + 3_600_000),
    passwordChangeRequired: false,
    csrfToken: Buffer.alloc(32),
  };

  async function legacyAsset(id = assetId()): Promise<string> {
    await database.db
      .insertInto('asset')
      .values({
        id,
        owner_id: USER_ID,
        filename: 'legacy.jpg',
        mime_type: 'image/jpeg',
        size: 1,
        storage_path: `/isolated/originals/${id}.jpg`,
        created_at: new Date(),
      })
      .execute();
    return id;
  }

  beforeAll(async () => {
    database = new DatabaseService(testConfig());
    await database.ping();
    await migrateToLatest(database.db);
    assets = new AssetsRepository(database);
    metadata = new MetadataRepository(database.db);
    await database.db
      .insertInto('app_user')
      .values({
        id: USER_ID,
        username: `metadata-${USER_ID.slice(0, 8)}`,
        password_hash: 'synthetic-not-used',
        role: 'user',
        status: 'active',
        password_change_required: false,
        created_at: new Date(),
        updated_at: new Date(),
      })
      .execute();
  });

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'saefr-metadata-'));
    // Disposable database only. This file runs with fileParallelism=false.
    await sql`truncate table public.asset_metadata, public.asset cascade`.execute(
      database.db,
    );
    await database.db.deleteFrom('auth_session').execute();
    await database.db
      .insertInto('auth_session')
      .values({
        id: actor.sessionId,
        user_id: USER_ID,
        token_hash: Buffer.alloc(32, 1),
        csrf_token: Buffer.alloc(32, 1),
        created_at: new Date(),
        expires_at: new Date(Date.now() + 3_600_000),
      })
      .execute();
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  afterAll(async () => {
    if (!database) return;
    await sql`truncate table public.asset_metadata, public.asset cascade`.execute(
      database.db,
    );
    await database.db.deleteFrom('auth_session').execute();
    await database.db.deleteFrom('app_user').where('id', '=', USER_ID).execute();
    await database.onModuleDestroy();
  });

  it('creates the asset and its pending metadata row atomically', async () => {
    const id = assetId();
    const takenAt = new Date('2026-03-02T01:02:03.000Z');

    const result = await assets.createForActor(
      actor,
      {
        id,
        filename: 'photo.jpg',
        mime_type: 'image/jpeg',
        size: 10,
        storage_path: `/isolated/originals/${id}.jpg`,
        created_at: new Date(),
      },
      { takenAt },
    );

    expect(result).toMatchObject({
      status: 'committed',
      metadataPending: true,
    });
    const asset = await database.db
      .selectFrom('asset')
      .select(['taken_at'])
      .where('id', '=', id)
      .executeTakeFirstOrThrow();
    expect(asset.taken_at).toEqual(takenAt);
    const row = await database.db
      .selectFrom('asset_metadata')
      .select(['status', 'error_code'])
      .where('asset_id', '=', id)
      .executeTakeFirstOrThrow();
    expect(row).toEqual({ status: 'pending', error_code: null });
  });

  it('completes a real EXIF JPEG and updates the capture date', async () => {
    const id = assetId();
    const file = join(root, `${id}.jpg`);
    await writeFile(
      file,
      buildJpeg({ exif: { dateTimeOriginal: '2026:05:04 03:02:01' } }),
    );
    await assets.createForActor(actor, {
      id,
      filename: 'exif.jpg',
      mime_type: 'image/jpeg',
      size: 1,
      storage_path: `/isolated/originals/${id}.jpg`,
      created_at: new Date(),
    });

    const processor = new MetadataProcessor(
      metadata,
      new ExifMetadataExtractor(),
      { resolve: async () => file },
    );

    await expect(
      processor.process(id, { attemptsMade: 0, attempts: 3 }),
    ).resolves.toEqual({ kind: 'completed' });

    const row = await database.db
      .selectFrom('asset_metadata')
      .selectAll()
      .where('asset_id', '=', id)
      .executeTakeFirstOrThrow();
    expect(row.status).toBe('completed');
    expect(row.extracted_at).toBeInstanceOf(Date);
    expect(row.error_code).toBeNull();
    const asset = await database.db
      .selectFrom('asset')
      .select('taken_at')
      .where('id', '=', id)
      .executeTakeFirstOrThrow();
    expect(asset.taken_at).toEqual(new Date(Date.UTC(2026, 4, 4, 3, 2, 1)));
  });

  it('stores dimensions for a stripped JPEG without inventing a capture date', async () => {
    const id = assetId();
    const file = join(root, `${id}.jpg`);
    const jpeg = await sharp({
      create: { width: 640, height: 360, channels: 3, background: '#336699' },
    }).jpeg().toBuffer();
    await writeFile(file, jpeg);
    await assets.createForActor(actor, {
      id,
      filename: 'plain.jpg',
      mime_type: 'image/jpeg',
      size: jpeg.length,
      storage_path: `/isolated/originals/${id}.jpg`,
      created_at: new Date(),
    });

    const processor = new MetadataProcessor(
      metadata,
      new ExifMetadataExtractor(),
      { resolve: async () => file },
    );

    await expect(
      processor.process(id, { attemptsMade: 0, attempts: 3 }),
    ).resolves.toEqual({ kind: 'completed' });

    const row = await database.db
      .selectFrom('asset_metadata')
      .selectAll()
      .where('asset_id', '=', id)
      .executeTakeFirstOrThrow();
    expect(row.status).toBe('completed');
    expect(row).toMatchObject({
      exif_width: 640,
      exif_height: 360,
      orientation: null,
      camera_make: null,
    });
    const asset = await database.db
      .selectFrom('asset')
      .select('taken_at')
      .where('id', '=', id)
      .executeTakeFirstOrThrow();
    expect(asset.taken_at).toBeNull();
  });

  it('no-ops a repeated idempotent job after completion', async () => {
    const id = assetId();
    const file = join(root, `${id}.jpg`);
    await writeFile(
      file,
      buildJpeg({ exif: { dateTimeOriginal: '2026:05:04 03:02:01' } }),
    );
    await assets.createForActor(actor, {
      id,
      filename: 'idempotent.jpg',
      mime_type: 'image/jpeg',
      size: 1,
      storage_path: `/isolated/originals/${id}.jpg`,
      created_at: new Date(),
    });
    const processor = new MetadataProcessor(
      metadata,
      new ExifMetadataExtractor(),
      { resolve: async () => file },
    );
    await processor.process(id, { attemptsMade: 0, attempts: 3 });

    const extract = vi.fn();
    const repeated = new MetadataProcessor(
      metadata,
      { extractFromFile: extract },
      { resolve: async () => file },
    );
    await expect(
      repeated.process(id, { attemptsMade: 0, attempts: 3 }),
    ).resolves.toEqual({ kind: 'noop', reason: 'terminal' });
    expect(extract).not.toHaveBeenCalled();
  });

  it('backfills legacy rows and re-enqueues stalled pending rows once', async () => {
    const legacy = await legacyAsset();
    const stalled = await legacyAsset();
    await metadata.ensurePending(stalled);
    await sql`update public.asset_metadata
      set updated_at = now() - interval '10 minutes'
      where asset_id = ${stalled}::uuid`.execute(database.db);

    const enqueued: string[] = [];
    const queue = {
      enqueue: vi.fn(async (id: string) => {
        enqueued.push(id);
        return true;
      }),
    };
    const service = new MetadataBackfillService(metadata, queue, {
      sweepBatchSize: 100,
      pendingStaleMs: 60_000,
    });

    await expect(service.sweep()).resolves.toMatchObject({
      skipped: false,
      legacy: 1,
      stalled: 1,
      enqueued: 2,
    });
    expect(enqueued).toEqual([legacy, stalled]);
    const legacyRow = await database.db
      .selectFrom('asset_metadata')
      .select('status')
      .where('asset_id', '=', legacy)
      .executeTakeFirstOrThrow();
    expect(legacyRow.status).toBe('pending');

    const refreshed = await database.db
      .selectFrom('asset_metadata')
      .select('updated_at')
      .where('asset_id', '=', stalled)
      .executeTakeFirstOrThrow();
    expect(Date.now() - refreshed.updated_at.getTime()).toBeLessThan(30_000);

    // The legacy row now has a pending metadata row; a second sweep must not
    // create a duplicate or enqueue it again through the legacy path.
    await expect(service.sweep()).resolves.toMatchObject({ legacy: 0 });
  });
});
