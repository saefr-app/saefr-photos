import { BadRequestException, NotFoundException } from '@nestjs/common';
import { sql } from 'kysely';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { parsePageQuery } from '../src/assets/asset-lifecycle-contract.js';
import { AssetsRepository } from '../src/assets/assets.repository.js';
import { AssetsService } from '../src/assets/assets.service.js';
import type { AuthenticatedActor } from '../src/auth/auth-session.service.js';
import { DatabaseService } from '../src/database/database.service.js';
import { migrateToLatest } from '../src/database/migrations/migration-runner.js';
import type { LocalStorageService } from '../src/storage/local-storage.service.js';
import { testConfig } from './helpers/integration-database.js';

const OWNER = '00000000-0000-4000-8000-000000000100';
const FOREIGN = '00000000-0000-4000-8000-000000000200';

function actorFor(userId: string): AuthenticatedActor {
  return {
    userId,
    username: 'phase4-owner',
    role: 'user',
    sessionId: '00000000-0000-4000-8000-000000000300',
    expiresAt: new Date('2030-01-01T00:00:00Z'),
    passwordChangeRequired: false,
    csrfToken: Buffer.alloc(32),
  };
}

const actor = actorFor(OWNER);
const foreignActor = actorFor(FOREIGN);

interface MetadataFixture {
  status?: 'pending' | 'completed' | 'failed';
  timezoneOffset?: string | null;
  orientation?: number | null;
  exifWidth?: number | null;
  exifHeight?: number | null;
  cameraMake?: string | null;
  cameraModel?: string | null;
  lensModel?: string | null;
  fNumber?: number | null;
  exposureTime?: string | null;
  iso?: number | null;
  focalLength?: number | null;
  flash?: boolean | null;
  latitude?: number | null;
  longitude?: number | null;
  altitude?: number | null;
  extractedAt?: string | null;
  errorCode?: string | null;
}

describe('Phase 4 timeline API on disposable PostgreSQL 18', () => {
  let database: DatabaseService;
  let service: AssetsService;

  async function insertAsset(input: {
    id: string;
    owner?: string;
    createdAt: string;
    takenAt?: string | null;
    trashedAt?: string | null;
    lifecycleVersion?: number;
  }): Promise<void> {
    await sql`insert into public.asset
      (id, owner_id, filename, mime_type, size, storage_path, created_at,
       taken_at, trashed_at, lifecycle_version)
      values (${input.id}::uuid, ${input.owner ?? OWNER}::uuid, 'phase4.jpg',
        'image/jpeg', 1234, ${`/isolated-phase4/originals/${input.id}.jpg`},
        ${input.createdAt}::timestamptz, ${input.takenAt ?? null}::timestamptz,
        ${input.trashedAt ?? null}::timestamptz, ${input.lifecycleVersion ?? 0})`.execute(
      database.db,
    );
  }

  async function insertMetadata(
    assetId: string,
    fixture: MetadataFixture,
  ): Promise<void> {
    await sql`insert into public.asset_metadata
      (asset_id, status, timezone_offset, orientation, exif_width, exif_height,
       camera_make, camera_model, lens_model, f_number, exposure_time, iso,
       focal_length, flash, latitude, longitude, altitude, extracted_at,
       error_code)
      values (${assetId}::uuid, ${fixture.status ?? 'pending'},
        ${fixture.timezoneOffset ?? null}, ${fixture.orientation ?? null},
        ${fixture.exifWidth ?? null}, ${fixture.exifHeight ?? null},
        ${fixture.cameraMake ?? null}, ${fixture.cameraModel ?? null},
        ${fixture.lensModel ?? null}, ${fixture.fNumber ?? null},
        ${fixture.exposureTime ?? null}, ${fixture.iso ?? null},
        ${fixture.focalLength ?? null}, ${fixture.flash ?? null},
        ${fixture.latitude ?? null}, ${fixture.longitude ?? null},
        ${fixture.altitude ?? null}, ${fixture.extractedAt ?? null}::timestamptz,
        ${fixture.errorCode ?? null})`.execute(database.db);
  }

  async function walkActive(limit: number): Promise<string[]> {
    const collected: string[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < 10; page += 1) {
      const result = await service.findPage(
        actor,
        'active',
        parsePageQuery(
          cursor
            ? `/api/v1/assets?limit=${limit}&cursor=${cursor}`
            : `/api/v1/assets?limit=${limit}`,
          OWNER,
          'active',
        ),
      );
      collected.push(...result.items.map((item) => item.id));
      cursor = result.next_cursor;
      if (cursor === null) return collected;
    }
    throw new Error('active pagination did not terminate');
  }

  beforeAll(async () => {
    database = new DatabaseService(testConfig());
    await database.ping();
    await migrateToLatest(database.db);
    await sql`insert into public.app_user values
      (${OWNER}::uuid, 'phase4-owner', 'test-hash', 'user', 'active', false,
       '2026-10-21T00:00:00Z', '2026-10-21T00:00:00Z', null),
      (${FOREIGN}::uuid, 'phase4-foreign', 'test-hash', 'user', 'active', false,
       '2026-10-21T00:00:00Z', '2026-10-21T00:00:00Z', null)`.execute(database.db);
    service = new AssetsService(
      new AssetsRepository(database),
      {} as LocalStorageService,
    );
  });

  beforeEach(async () => {
    await sql`truncate table public.asset_metadata, public.asset cascade`.execute(
      database.db,
    );
  });

  afterAll(async () => {
    if (!database) return;
    await sql`truncate table public.asset_metadata, public.asset cascade`.execute(
      database.db,
    );
    await sql`delete from public.app_user where id in (${OWNER}::uuid, ${FOREIGN}::uuid)`.execute(
      database.db,
    );
    await database.onModuleDestroy();
  });

  it('orders by COALESCE(taken_at, created_at) and walks every asset once', async () => {
    const oldTaken = '00000000-0000-4000-8000-0000000000b1';
    const nullTaken = '00000000-0000-4000-8000-0000000000b2';
    const tieLow = '00000000-0000-4000-8000-0000000000b3';
    const tieMid = '00000000-0000-4000-8000-0000000000b4';
    const tieHigh = '00000000-0000-4000-8000-0000000000b5';
    const foreignNewest = '00000000-0000-4000-8000-0000000000b6';
    const tie = '2024-06-01T10:00:00.123456Z';

    // Newest upload, but the oldest capture date: must sort last.
    await insertAsset({
      id: oldTaken,
      createdAt: '2026-01-05T00:00:00.000000Z',
      takenAt: '2020-01-01T00:00:00.000000Z',
    });
    await insertMetadata(oldTaken, {
      status: 'completed',
      orientation: 1,
      exifWidth: 4000,
      exifHeight: 3000,
    });
    // No taken_at: timeline position falls back to created_at (newest here).
    await insertAsset({
      id: nullTaken,
      createdAt: '2026-01-03T00:00:00.000000Z',
    });
    await insertAsset({
      id: tieLow,
      createdAt: '2026-01-01T00:00:00.000000Z',
      takenAt: tie,
    });
    await insertAsset({
      id: tieMid,
      createdAt: '2026-01-02T00:00:00.000000Z',
      takenAt: tie,
    });
    await insertMetadata(tieMid, {
      status: 'completed',
      orientation: 6,
      exifWidth: 4000,
      exifHeight: 3000,
    });
    await insertAsset({
      id: tieHigh,
      createdAt: '2026-01-04T00:00:00.000000Z',
      takenAt: tie,
    });
    await insertMetadata(tieHigh, { status: 'pending' });
    await insertAsset({
      id: foreignNewest,
      owner: FOREIGN,
      createdAt: '2026-01-06T00:00:00.000000Z',
      takenAt: '2027-01-01T00:00:00.000000Z',
    });

    const collected = await walkActive(2);
    expect(collected).toEqual([nullTaken, tieHigh, tieMid, tieLow, oldTaken]);
    expect(new Set(collected).size).toBe(collected.length);

    const firstPage = await service.findPage(actor, 'active', {
      limit: 50,
      cursor: null,
    });
    const byId = new Map(firstPage.items.map((item) => [item.id, item]));
    expect(byId.get(oldTaken)).toMatchObject({
      takenAt: '2020-01-01T00:00:00.000000Z',
      width: 4000,
      height: 3000,
    });
    expect(byId.get(nullTaken)).toMatchObject({
      takenAt: null,
      width: null,
      height: null,
    });
    expect(byId.get(tieMid)).toMatchObject({
      takenAt: tie,
      width: 3000,
      height: 4000,
    });
    expect(byId.get(tieHigh)).toMatchObject({ takenAt: tie, width: null });

    const foreignPage = await service.findPage(foreignActor, 'active', {
      limit: 50,
      cursor: null,
    });
    expect(foreignPage.items.map((item) => item.id)).toEqual([foreignNewest]);
  });

  it('moves an asset to its capture position when taken_at is backfilled', async () => {
    const backfilled = '00000000-0000-4000-8000-0000000000c1';
    const classic = '00000000-0000-4000-8000-0000000000c2';
    await insertAsset({
      id: backfilled,
      createdAt: '2026-02-01T00:00:00.000000Z',
    });
    await insertAsset({
      id: classic,
      createdAt: '2026-01-01T00:00:00.000000Z',
      takenAt: '2025-06-01T00:00:00.000000Z',
    });

    expect(await walkActive(50)).toEqual([backfilled, classic]);

    await sql`update public.asset
      set taken_at = '2019-01-01T00:00:00.000000Z'::timestamptz
      where id = ${backfilled}::uuid`.execute(database.db);

    expect(await walkActive(50)).toEqual([classic, backfilled]);
    const page = await service.findPage(actor, 'active', {
      limit: 50,
      cursor: null,
    });
    expect(page.items[1]).toMatchObject({
      id: backfilled,
      takenAt: '2019-01-01T00:00:00.000000Z',
    });
  });

  it('keeps trash ordering and adds timeline fields', async () => {
    const first = '00000000-0000-4000-8000-0000000000d1';
    const second = '00000000-0000-4000-8000-0000000000d2';
    const third = '00000000-0000-4000-8000-0000000000d3';
    await insertAsset({
      id: first,
      createdAt: '2026-01-01T00:00:00.000000Z',
      takenAt: '2024-01-01T00:00:00.000000Z',
      trashedAt: '2026-10-26T10:00:00.000001Z',
      lifecycleVersion: 1,
    });
    await insertAsset({
      id: second,
      createdAt: '2026-01-02T00:00:00.000000Z',
      takenAt: '2023-01-01T00:00:00.000000Z',
      trashedAt: '2026-10-26T11:00:00.000002Z',
      lifecycleVersion: 1,
    });
    await insertMetadata(second, {
      status: 'completed',
      orientation: 8,
      exifWidth: 4000,
      exifHeight: 3000,
    });
    await insertAsset({
      id: third,
      createdAt: '2026-01-03T00:00:00.000000Z',
      trashedAt: '2026-10-26T12:00:00.000003Z',
      lifecycleVersion: 1,
    });

    const page = await service.findPage(actor, 'trash', {
      limit: 50,
      cursor: null,
    });
    expect(page.items.map((item) => item.id)).toEqual([third, second, first]);
    expect(page.items[0].trashed_at).toBe('2026-10-26T12:00:00.000003Z');
    expect(page.items[1]).toMatchObject({
      takenAt: '2023-01-01T00:00:00.000000Z',
      width: 3000,
      height: 4000,
    });
    expect(page.items[2]).toMatchObject({
      takenAt: '2024-01-01T00:00:00.000000Z',
      width: null,
    });
  });

  it('returns full sanitized metadata for an active asset', async () => {
    const id = '00000000-0000-4000-8000-0000000000e1';
    await insertAsset({
      id,
      createdAt: '2026-01-01T00:00:00.000000Z',
      takenAt: '2024-06-01T10:15:30.123456Z',
    });
    await insertMetadata(id, {
      status: 'completed',
      timezoneOffset: '+02:00',
      orientation: 8,
      exifWidth: 4000,
      exifHeight: 3000,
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

    const { body, version } = await service.findByIdWithVersion(actor, id);
    expect(version).toBe('0');
    expect(body).toMatchObject({
      id,
      takenAt: '2024-06-01T10:15:30.123456Z',
      width: 3000,
      height: 4000,
      trashed_at: null,
    });
    expect(body.metadata).toEqual({
      status: 'completed',
      timezoneOffset: '+02:00',
      orientation: 8,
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
    expect(serialized).not.toContain('exifWidth');
    expect(serialized).not.toContain('storage_path');
    expect(serialized).not.toContain(`/isolated-phase4/originals/${id}.jpg`);
  });

  it('never leaks error_code for failed metadata', async () => {
    const id = '00000000-0000-4000-8000-0000000000e2';
    await insertAsset({
      id,
      createdAt: '2026-01-01T00:00:00.000000Z',
    });
    await insertMetadata(id, {
      status: 'failed',
      errorCode: 'MALFORMED_METADATA',
    });

    const { body } = await service.findByIdWithVersion(actor, id);
    expect(body.metadata).toMatchObject({ status: 'failed' });
    expect(body.width).toBeNull();
    const serialized = JSON.stringify(body);
    expect(serialized).not.toContain('MALFORMED_METADATA');
    expect(serialized).not.toContain('error_code');
    expect(serialized).not.toContain('errorCode');
  });

  it('serves trashed detail and clean nulls for legacy and pending rows', async () => {
    const trashed = '00000000-0000-4000-8000-0000000000e3';
    const legacy = '00000000-0000-4000-8000-0000000000e4';
    const pending = '00000000-0000-4000-8000-0000000000e5';
    await insertAsset({
      id: trashed,
      createdAt: '2026-01-01T00:00:00.000000Z',
      takenAt: '2024-03-01T00:00:00.000000Z',
      trashedAt: '2026-10-26T10:10:00.123456Z',
      lifecycleVersion: 1,
    });
    await insertMetadata(trashed, {
      status: 'completed',
      orientation: 1,
      exifWidth: 4000,
      exifHeight: 3000,
      cameraModel: 'Canon EOS R5',
    });
    await insertAsset({
      id: legacy,
      createdAt: '2026-01-02T00:00:00.000000Z',
      takenAt: '2024-04-01T00:00:00.000000Z',
    });
    await insertAsset({
      id: pending,
      createdAt: '2026-01-03T00:00:00.000000Z',
    });
    await insertMetadata(pending, { status: 'pending' });

    const trashedDetail = await service.findByIdWithVersion(actor, trashed);
    expect(trashedDetail.version).toBe('1');
    expect(trashedDetail.body).toMatchObject({
      id: trashed,
      trashed_at: '2026-10-26T10:10:00.123456Z',
      takenAt: '2024-03-01T00:00:00.000000Z',
      width: 4000,
      height: 3000,
    });
    expect(trashedDetail.body.metadata).toMatchObject({
      status: 'completed',
      orientation: 1,
    });

    const legacyDetail = await service.findByIdWithVersion(actor, legacy);
    expect(legacyDetail.body).toMatchObject({
      takenAt: '2024-04-01T00:00:00.000000Z',
      width: null,
      height: null,
      metadata: null,
    });

    const pendingDetail = await service.findByIdWithVersion(actor, pending);
    expect(pendingDetail.body.width).toBeNull();
    expect(pendingDetail.body.metadata).toEqual({
      status: 'pending',
      timezoneOffset: null,
      orientation: null,
      cameraMake: null,
      cameraModel: null,
      lensModel: null,
      fNumber: null,
      exposureTime: null,
      iso: null,
      focalLength: null,
      flash: null,
      latitude: null,
      longitude: null,
      altitude: null,
      extractedAt: null,
    });
  });

  it('denies cross-user and missing detail without leaking existence', async () => {
    const id = '00000000-0000-4000-8000-0000000000e6';
    await insertAsset({
      id,
      createdAt: '2026-01-01T00:00:00.000000Z',
    });

    await expect(
      service.findByIdWithVersion(foreignActor, id),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      service.findByIdWithVersion(
        actor,
        '00000000-0000-4000-8000-000000000099',
      ),
    ).rejects.toMatchObject({ status: 404 });
    expect(() =>
      parsePageQuery('/api/v1/assets?cursor=%%%bad', OWNER, 'active'),
    ).toThrow(BadRequestException);
  });

  it('has the Phase 1 timeline index backing the active ordering', async () => {
    const result = await sql<{
      indexdef: string;
    }>`select indexdef from pg_indexes
      where schemaname = 'public' and tablename = 'asset'
        and indexname = 'asset_active_owner_timeline_id_idx'`.execute(
      database.db,
    );
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].indexdef.toUpperCase()).toContain(
      'COALESCE(TAKEN_AT, CREATED_AT)',
    );
    expect(result.rows[0].indexdef.toUpperCase()).toContain(
      'TRASHED_AT IS NULL',
    );
  });
});
