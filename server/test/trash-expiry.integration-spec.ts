import { randomUUID } from 'node:crypto';

import { sql, type Kysely } from 'kysely';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { AssetDeletionAcceptanceRepository } from '../src/assets/asset-deletion-acceptance.repository.js';
import type { AssetDeletionExecutor } from '../src/assets/asset-deletion.executor.js';
import type { Database } from '../src/database/database.types.js';
import { DatabaseService } from '../src/database/database.service.js';
import {
  createMigrationDatabase,
  migrationConfig,
} from '../src/database/migrations/migration-config.js';
import { migrateToLatest } from '../src/database/migrations/migration-runner.js';
import type { StorageBinding } from '../src/storage/storage-binding.service.js';
import { TrashExpiryService } from '../src/trash/trash-expiry.service.js';
import { testConfig } from './helpers/integration-database.js';

describe('M15 automatic Trash expiry on disposable PostgreSQL 18', () => {
  const ownerId = '00000000-0000-4000-8000-000000001001';
  const overrideId = '00000000-0000-4000-8000-000000001002';
  const disabledId = '00000000-0000-4000-8000-000000001003';
  const foreignId = '00000000-0000-4000-8000-000000001004';
  const storageId = '00000000-0000-4000-8000-000000001005';
  const originalsId = '00000000-0000-4000-8000-000000001006';
  const thumbnailsId = '00000000-0000-4000-8000-000000001007';

  let admin: DatabaseService;
  let databaseName: string;
  let db: Kysely<Database>;
  let acceptance: AssetDeletionAcceptanceRepository;
  let verified: StorageBinding;

  function binding(overrides: Partial<StorageBinding> = {}): StorageBinding {
    return {
      singleton: true,
      storage_id: storageId,
      originals_binding_id: originalsId,
      thumbnails_binding_id: thumbnailsId,
      storage_layout_version: 1,
      ...overrides,
    };
  }

  function makeService(options: {
    defaultRetentionDays?: number;
    batchSize?: number;
    verify?: () => Promise<StorageBinding>;
    executor?: Pick<AssetDeletionExecutor, 'execute'>;
  } = {}) {
    const executor =
      options.executor ??
      ({
        execute: vi.fn(async () => 'completed' as const),
      } as unknown as Pick<AssetDeletionExecutor, 'execute'>);
    const verify =
      options.verify ??
      vi.fn(async () => verified);
    const service = new TrashExpiryService(
      { db } as DatabaseService,
      acceptance,
      executor,
      { assertVerified: verify },
      options.defaultRetentionDays ?? 30,
      options.batchSize ?? 100,
    );
    return { service, executor, verify };
  }

  async function insertUser(
    id: string,
    username: string,
    override: number | null,
  ) {
    await sql`insert into public.app_user (
      id, username, password_hash, role, status, password_change_required,
      created_at, updated_at, trash_retention_days)
      values (${id}::uuid, ${username}, 'synthetic-hash', 'user', 'active',
        false, clock_timestamp(), clock_timestamp(), ${override}::integer)`.execute(
      db,
    );
  }

  async function insertAsset(
    id: string,
    owner: string,
    trashedDaysAgo: number | null,
    mimeType = 'image/jpeg',
  ) {
    await sql`insert into public.asset (
      id, owner_id, filename, mime_type, size, storage_path, created_at,
      trashed_at, lifecycle_version)
      values (${id}::uuid, ${owner}::uuid, ${`${id}.jpg`}, ${mimeType},
        123, ${`/isolated/originals/${id}.jpg`},
        clock_timestamp() - interval '200 days',
        now() - make_interval(days => ${trashedDaysAgo}::integer),
        0)`.execute(db);
  }

  async function assetExists(id: string): Promise<boolean> {
    const result = await sql<{ present: boolean }>`select exists(
      select 1 from public.asset where id = ${id}::uuid) as present`.execute(
      db,
    );
    return result.rows[0].present;
  }

  async function journalCount(): Promise<number> {
    const result = await sql<{ count: number }>`select
      count(*)::integer as count from public.asset_deletion`.execute(db);
    return result.rows[0].count;
  }

  beforeAll(async () => {
    const config = testConfig();
    admin = new DatabaseService(config);
    databaseName = `saefr_m15_expiry_${randomUUID().replaceAll('-', '')}`;
    await sql`create database ${sql.id(databaseName)}`.execute(admin.db);
    db = createMigrationDatabase(
      migrationConfig({
        MIGRATION_POSTGRES_HOST: '127.0.0.1',
        MIGRATION_POSTGRES_PORT: String(
          config.getOrThrow<number>('POSTGRES_PORT'),
        ),
        MIGRATION_POSTGRES_DB: databaseName,
        MIGRATION_POSTGRES_USER: config.getOrThrow<string>('POSTGRES_USER'),
        MIGRATION_POSTGRES_PASSWORD:
          config.getOrThrow<string>('POSTGRES_PASSWORD'),
      }),
    ) as Kysely<Database>;
    await migrateToLatest(db);
    await insertUser(ownerId, 'expiry-owner', null);
    await insertUser(overrideId, 'expiry-override', null);
    await insertUser(disabledId, 'expiry-disabled', 0);
    await insertUser(foreignId, 'expiry-foreign', null);
    await sql`insert into public.storage_binding values
      (true, ${storageId}::uuid, ${originalsId}::uuid, ${thumbnailsId}::uuid, 1)`.execute(
      db,
    );
    acceptance = new AssetDeletionAcceptanceRepository({
      db,
    } as DatabaseService);
    verified = binding();
  });

  beforeEach(async () => {
    await sql`delete from public.asset_deletion`.execute(db);
    await sql`delete from public.asset`.execute(db);
    await sql`update public.app_user set trash_retention_days = null`.execute(
      db,
    );
    await sql`update public.app_user set trash_retention_days = 0
      where id = ${disabledId}::uuid`.execute(db);
    await sql`update public.storage_binding set
      storage_id = ${storageId}::uuid,
      originals_binding_id = ${originalsId}::uuid,
      thumbnails_binding_id = ${thumbnailsId}::uuid,
      storage_layout_version = 1
      where singleton = true`.execute(db);
    verified = binding();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await db?.destroy();
    if (admin && databaseName)
      await sql`drop database ${sql.id(databaseName)}`.execute(admin.db);
    await admin?.onModuleDestroy();
  });

  it('deletes due Trash items through the journal path and is idempotent on repeat sweeps', async () => {
    const due = randomUUID();
    const active = randomUUID();
    await insertAsset(due, ownerId, 31);
    await insertAsset(active, ownerId, null);
    const { service, executor, verify } = makeService();

    await expect(service.sweep()).resolves.toEqual({
      verified: true,
      candidates: 1,
      accepted: 1,
      completed: 1,
      pending: 0,
      failed: 0,
    });
    expect(verify).toHaveBeenCalledTimes(1);
    expect(executor.execute).toHaveBeenCalledWith(
      due,
      ownerId,
      undefined,
    );
    expect(await assetExists(due)).toBe(false);
    expect(await assetExists(active)).toBe(true);
    const rows = await sql<{
      asset_id: string;
      owner_id: string;
      original_extension: string;
      storage_id: string;
      accepted_lifecycle_version: string;
    }>`select asset_id, owner_id, original_extension, storage_id,
      accepted_lifecycle_version::text as accepted_lifecycle_version
      from public.asset_deletion`.execute(db);
    expect(rows.rows).toEqual([
      {
        asset_id: due,
        owner_id: ownerId,
        original_extension: '.jpg',
        storage_id: storageId,
        accepted_lifecycle_version: '0',
      },
    ]);

    await expect(service.sweep()).resolves.toEqual({
      verified: true,
      candidates: 0,
      accepted: 0,
      completed: 0,
      pending: 0,
      failed: 0,
    });
    expect(await journalCount()).toBe(1);
    expect(executor.execute).toHaveBeenCalledTimes(1);
  });

  it('keeps not-due, active and restored-before-expiry items and rechecks due-ness on acceptance', async () => {
    const recent = randomUUID();
    const restored = randomUUID();
    const active = randomUUID();
    await insertAsset(recent, ownerId, 29);
    await insertAsset(restored, ownerId, 40);
    await insertAsset(active, ownerId, null);
    await sql`update public.asset set trashed_at = null,
      lifecycle_version = lifecycle_version + 1
      where id = ${restored}::uuid`.execute(db);
    const { service, executor } = makeService({ batchSize: 10 });

    const result = await service.sweep();
    expect(result).toEqual({
      verified: true,
      candidates: 0,
      accepted: 0,
      completed: 0,
      pending: 0,
      failed: 0,
    });
    expect(executor.execute).not.toHaveBeenCalled();
    expect(await assetExists(recent)).toBe(true);
    expect(await assetExists(restored)).toBe(true);
    expect(await assetExists(active)).toBe(true);
    expect(await journalCount()).toBe(0);
    expect(
      await acceptance.acceptExpired(recent, ownerId, 30, verified),
    ).toEqual({ status: 'not_due' });
  });

  it('honors per-account overrides and disabled retention (null inherits, zero disables)', async () => {
    await sql`update public.app_user set trash_retention_days = 10
      where id = ${overrideId}::uuid`.execute(db);
    const shortOverride = randomUUID();
    const longDefault = randomUUID();
    const disabled = randomUUID();
    const inherited = randomUUID();
    await insertAsset(shortOverride, overrideId, 11);
    await insertAsset(longDefault, ownerId, 29);
    await insertAsset(disabled, disabledId, 400);
    await insertAsset(inherited, foreignId, 31);
    const { service } = makeService({ defaultRetentionDays: 30 });

    const result = await service.sweep();
    expect(result).toMatchObject({
      verified: true,
      candidates: 2,
      accepted: 2,
      completed: 2,
    });
    expect(await assetExists(shortOverride)).toBe(false);
    expect(await assetExists(inherited)).toBe(false);
    expect(await assetExists(longDefault)).toBe(true);
    expect(await assetExists(disabled)).toBe(true);
  });

  it('disables auto-expiry for all accounts when the deployment default is zero unless overridden', async () => {
    await sql`update public.app_user set trash_retention_days = 5
      where id = ${overrideId}::uuid`.execute(db);
    const inherited = randomUUID();
    const optedIn = randomUUID();
    const userDisabled = randomUUID();
    await insertAsset(inherited, ownerId, 400);
    await insertAsset(optedIn, overrideId, 6);
    await insertAsset(userDisabled, disabledId, 400);
    const { service } = makeService({ defaultRetentionDays: 0 });

    const result = await service.sweep();
    expect(result).toMatchObject({
      verified: true,
      candidates: 1,
      accepted: 1,
      completed: 1,
    });
    expect(await assetExists(inherited)).toBe(true);
    expect(await assetExists(userDisabled)).toBe(true);
    expect(await assetExists(optedIn)).toBe(false);
  });

  it('fails closed with zero deletions when storage verification fails', async () => {
    const due = randomUUID();
    await insertAsset(due, ownerId, 90);
    const executor = {
      execute: vi.fn(async () => 'completed' as const),
    } as unknown as Pick<AssetDeletionExecutor, 'execute'>;
    const { service } = makeService({
      verify: vi.fn(async () => {
        throw new Error('storage binding mismatch');
      }),
      executor,
    });

    await expect(service.sweep()).resolves.toEqual({
      verified: false,
      candidates: 0,
      accepted: 0,
      completed: 0,
      pending: 0,
      failed: 0,
    });
    expect(executor.execute).not.toHaveBeenCalled();
    expect(await assetExists(due)).toBe(true);
    expect(await journalCount()).toBe(0);
  });

  it('rejects acceptance when the database storage anchor does not match verification', async () => {
    const due = randomUUID();
    await insertAsset(due, ownerId, 90);
    await expect(
      acceptance.acceptExpired(
        due,
        ownerId,
        30,
        binding({ storage_id: randomUUID() }),
      ),
    ).resolves.toEqual({ status: 'failed' });
    expect(await assetExists(due)).toBe(true);
    expect(await journalCount()).toBe(0);
  });

  it('scopes acceptance by owner and returns the authoritative existing receipt on retry', async () => {
    const due = randomUUID();
    await insertAsset(due, ownerId, 40);
    await expect(
      acceptance.acceptExpired(due, foreignId, 30, verified),
    ).resolves.toEqual({ status: 'missing' });
    expect(await assetExists(due)).toBe(true);

    const accepted = await acceptance.acceptExpired(due, ownerId, 30, verified);
    expect(accepted.status).toBe('committed');
    if (accepted.status !== 'committed') throw new Error('Expected commit');
    expect(accepted.receipt.asset_id).toBe(due);
    expect(accepted.receipt.status).toBe('pending');
    expect(await assetExists(due)).toBe(false);

    const repeated = await acceptance.acceptExpired(
      due,
      ownerId,
      30,
      verified,
    );
    expect(repeated).toEqual({ status: 'existing', receipt: accepted.receipt });
    expect(await journalCount()).toBe(1);
  });

  it('uses each asset MIME type for the immutable original extension', async () => {
    const png = randomUUID();
    const webp = randomUUID();
    await insertAsset(png, ownerId, 45, 'image/png');
    await insertAsset(webp, ownerId, 45, 'image/webp');
    const { service } = makeService();
    const result = await service.sweep();
    expect(result).toMatchObject({ accepted: 2, completed: 2 });
    const rows = await sql<{ asset_id: string; original_extension: string }>`
      select asset_id, original_extension from public.asset_deletion
      order by asset_id`.execute(db);
    const extensions = new Map(
      rows.rows.map((row) => [row.asset_id, row.original_extension]),
    );
    expect(extensions.get(png)).toBe('.png');
    expect(extensions.get(webp)).toBe('.webp');
  });

  it('processes the oldest due items first within the configured batch bound', async () => {
    const oldest = randomUUID();
    const middle = randomUUID();
    const newest = randomUUID();
    await insertAsset(oldest, ownerId, 60);
    await insertAsset(middle, ownerId, 50);
    await insertAsset(newest, ownerId, 40);
    const calls: string[] = [];
    const executor = {
      execute: vi.fn(async (assetId: string) => {
        calls.push(assetId);
        return 'completed' as const;
      }),
    } as unknown as Pick<AssetDeletionExecutor, 'execute'>;
    const { service } = makeService({ batchSize: 2, executor });

    const first = await service.sweep();
    expect(first).toMatchObject({
      candidates: 2,
      accepted: 2,
      completed: 2,
    });
    expect(calls).toEqual([oldest, middle]);
    expect(await assetExists(oldest)).toBe(false);
    expect(await assetExists(middle)).toBe(false);
    expect(await assetExists(newest)).toBe(true);

    const second = await service.sweep();
    expect(second).toMatchObject({
      candidates: 1,
      accepted: 1,
      completed: 1,
    });
    expect(calls).toEqual([oldest, middle, newest]);
    expect(await assetExists(newest)).toBe(false);
  });

  it('reports failed and pending execution outcomes without retrying in the same sweep', async () => {
    const pending = randomUUID();
    const failed = randomUUID();
    await insertAsset(pending, ownerId, 100);
    await insertAsset(failed, ownerId, 90);
    const executor = {
      execute: vi.fn()
        .mockResolvedValueOnce('pending' as const)
        .mockResolvedValueOnce('unavailable' as const),
    } as unknown as Pick<AssetDeletionExecutor, 'execute'>;
    const { service } = makeService({ executor });
    const result = await service.sweep();
    expect(result).toEqual({
      verified: true,
      candidates: 2,
      accepted: 2,
      completed: 0,
      pending: 1,
      failed: 1,
    });
    expect(await journalCount()).toBe(2);
    expect(await assetExists(pending)).toBe(false);
    expect(await assetExists(failed)).toBe(false);
    expect(executor.execute).toHaveBeenCalledTimes(2);
  });
});
