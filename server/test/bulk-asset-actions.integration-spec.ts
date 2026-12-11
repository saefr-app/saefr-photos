import { randomUUID } from 'node:crypto';

import { sql } from 'kysely';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { AssetsRepository } from '../src/assets/assets.repository.js';
import { AssetsService } from '../src/assets/assets.service.js';
import type { AssetImageStorage } from '../src/assets/assets.service.js';
import type { AuthenticatedActor } from '../src/auth/auth-session.service.js';
import { DatabaseService } from '../src/database/database.service.js';
import { migrateToLatest } from '../src/database/migrations/migration-runner.js';
import { testConfig } from './helpers/integration-database.js';

const owner = randomUUID();
const foreign = randomUUID();
const actor: AuthenticatedActor = {
  userId: owner,
  username: 'bulkfixture',
  role: 'user',
  sessionId: randomUUID(),
  expiresAt: new Date(Date.now() + 3_600_000),
  passwordChangeRequired: false,
  csrfToken: Buffer.alloc(32),
};

describe('bulk asset actions with disposable PostgreSQL', () => {
  let database: DatabaseService;
  let repository: AssetsRepository;
  let service: AssetsService;
  const purged: Array<{ id: string; mimeType: string; path: string }> = [];

  const storage: AssetImageStorage = {
    saveImage: async () => {
      throw new Error('not used');
    },
    deleteImage: async () => undefined,
    purgeImage: async (id, mimeType, path) => {
      purged.push({ id, mimeType, path });
    },
    openOriginal: async () => {
      throw new Error('not used');
    },
    openThumbnail: async () => {
      throw new Error('not used');
    },
  };

  beforeAll(async () => {
    database = new DatabaseService(testConfig());
    await migrateToLatest(database.db);
    repository = new AssetsRepository(database);
    service = new AssetsService(repository, storage);

    for (const [id, username] of [
      [owner, 'bulkfixture'],
      [foreign, 'bulkforeign'],
    ] as const) {
      await database.db
        .insertInto('app_user')
        .values({
          id,
          username,
          password_hash: 'synthetic-hash',
          role: 'user',
          status: 'active',
          password_change_required: false,
          created_at: new Date(),
          updated_at: new Date(),
        })
        .execute();
    }
  });

  beforeEach(async () => {
    purged.length = 0;
    await database.db
      .deleteFrom('asset_deletion')
      .where('owner_id', 'in', [owner, foreign])
      .execute();
    await database.db
      .deleteFrom('asset')
      .where('owner_id', 'in', [owner, foreign])
      .execute();
  });

  afterAll(async () => {
    await database?.db
      .deleteFrom('asset_deletion')
      .where('owner_id', 'in', [owner, foreign])
      .execute();
    await database?.db
      .deleteFrom('asset')
      .where('owner_id', 'in', [owner, foreign])
      .execute();
    await database?.db
      .deleteFrom('app_user')
      .where('id', 'in', [owner, foreign])
      .execute();
    await database?.onModuleDestroy();
  });

  async function addAsset(
    id: string,
    ownerId = owner,
    trashedAt: string | null = null,
  ): Promise<void> {
    await sql`insert into public.asset
      (id, owner_id, filename, mime_type, size, storage_path, created_at, trashed_at)
      values (${id}::uuid, ${ownerId}::uuid, 'bulk.jpg', 'image/jpeg', 5,
        ${`/synthetic/originals/${id}.jpg`}, '2026-12-01T10:00:00.000000Z'::timestamptz,
        ${trashedAt}::timestamptz)`.execute(database.db);
    await sql`insert into public.asset_metadata (asset_id, status)
      values (${id}::uuid, 'completed')`.execute(database.db);
  }

  async function trashedAt(id: string): Promise<string | null> {
    const result = await sql<{ trashed: boolean; version: string }>`select
      trashed_at is not null as trashed,
      lifecycle_version::text as version
      from public.asset where id = ${id}::uuid`.execute(database.db);
    const row = result.rows[0];
    if (!row) return 'missing';
    return row.trashed ? 'trashed' : 'active';
  }

  it('trashes only owned active assets and reports the changed IDs', async () => {
    const activeOwned = randomUUID();
    const activeForeign = randomUUID();
    const alreadyTrashed = randomUUID();
    await addAsset(activeOwned);
    await addAsset(activeForeign, foreign);
    await addAsset(alreadyTrashed, owner, '2026-12-02T10:00:00.000000Z');

    const result = await service.bulkTrash(actor, [
      activeOwned,
      activeForeign,
      alreadyTrashed,
      randomUUID(),
    ]);

    expect(result).toEqual({
      affectedIds: [activeOwned],
      requestedCount: 4,
      affectedCount: 1,
    });
    await expect(trashedAt(activeOwned)).resolves.toBe('trashed');
    await expect(trashedAt(activeForeign)).resolves.toBe('active');
    await expect(trashedAt(alreadyTrashed)).resolves.toBe('trashed');
  });

  it('restores only owned trashed assets', async () => {
    const trashedOwned = randomUUID();
    const trashedForeign = randomUUID();
    const activeOwned = randomUUID();
    await addAsset(trashedOwned, owner, '2026-12-02T10:00:00.000000Z');
    await addAsset(trashedForeign, foreign, '2026-12-02T10:00:00.000000Z');
    await addAsset(activeOwned);

    const result = await service.bulkRestore(actor, [
      trashedOwned,
      trashedForeign,
      activeOwned,
    ]);

    expect(result).toEqual({
      affectedIds: [trashedOwned],
      requestedCount: 3,
      affectedCount: 1,
    });
    await expect(trashedAt(trashedOwned)).resolves.toBe('active');
    await expect(trashedAt(trashedForeign)).resolves.toBe('trashed');
    await expect(trashedAt(activeOwned)).resolves.toBe('active');
  });

  it('permanently deletes only owned Trash rows and cascades metadata', async () => {
    const trashedOwned = randomUUID();
    const activeOwned = randomUUID();
    const trashedForeign = randomUUID();
    await addAsset(trashedOwned, owner, '2026-12-02T10:00:00.000000Z');
    await addAsset(activeOwned);
    await addAsset(trashedForeign, foreign, '2026-12-02T10:00:00.000000Z');

    const result = await service.bulkDelete(actor, [
      trashedOwned,
      activeOwned,
      trashedForeign,
    ]);

    expect(result).toEqual({
      affectedIds: [trashedOwned],
      requestedCount: 3,
      affectedCount: 1,
    });
    await expect(trashedAt(trashedOwned)).resolves.toBe('missing');
    await expect(trashedAt(activeOwned)).resolves.toBe('active');
    await expect(trashedAt(trashedForeign)).resolves.toBe('trashed');

    const metadata = await sql<{ count: number }>`select count(*)::integer as count
      from public.asset_metadata where asset_id = ${trashedOwned}::uuid`.execute(
      database.db,
    );
    expect(metadata.rows[0]?.count).toBe(0);
    expect(purged).toEqual([
      {
        id: trashedOwned,
        mimeType: 'image/jpeg',
        path: `/synthetic/originals/${trashedOwned}.jpg`,
      },
    ]);
  });

  it('skips Trash rows with an outstanding deletion journal', async () => {
    const journaled = randomUUID();
    await addAsset(journaled, owner, '2026-12-02T10:00:00.000000Z');
    await sql`insert into public.asset_deletion
      (asset_id, owner_id, accepted_lifecycle_version, storage_id,
        originals_binding_id, thumbnails_binding_id, storage_layout_version,
        original_extension, requested_at)
      values (${journaled}::uuid, ${owner}::uuid, 0, ${randomUUID()}::uuid,
        ${randomUUID()}::uuid, ${randomUUID()}::uuid, 1, '.jpg', now())`.execute(
      database.db,
    );

    const result = await service.bulkDelete(actor, [journaled]);

    expect(result).toEqual({
      affectedIds: [],
      requestedCount: 1,
      affectedCount: 0,
    });
    await expect(trashedAt(journaled)).resolves.toBe('trashed');
    expect(purged).toEqual([]);
  });
});
