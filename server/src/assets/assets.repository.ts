import {
  ForbiddenException,
  HttpException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { sql, type Insertable, type Selectable } from 'kysely';

import type { AuthenticatedActor } from '../auth/auth-session.service.js';
import { DatabaseService } from '../database/database.service.js';
import type { AssetTable } from '../database/database.types.js';
import { ASSET_LIFECYCLE_MIGRATION } from '../database/migrations/migration-provider.js';
import {
  nextVersion,
  parseIfMatch,
  type PageCursor,
} from './asset-lifecycle-contract.js';
import {
  assertAssetIdNotRetiredIfPresent,
  lockAssetId,
} from './asset-id-coordination.js';

export type AssetRecord = Pick<
  Selectable<AssetTable>,
  'id' | 'filename' | 'mime_type' | 'size' | 'created_at'
> & {
  lifecycle_version: string;
  /** Optional M14 fields; absent on pre-M14 schemas and legacy test doubles. */
  taken_at?: Date | null;
  taken_timestamp?: string | null;
  exif_width?: number | null;
  exif_height?: number | null;
  orientation?: number | null;
};

export type PageAssetRecord = AssetRecord & {
  cursor_timestamp: string;
  trashed_at?: Date | null;
  trashed_timestamp?: string | null;
};

/**
 * Flat detail row. Metadata columns are selected individually (never
 * `error_code`) so internal extraction failures cannot leak into responses.
 */
export interface AssetDetailRecord extends AssetRecord {
  trashed_timestamp?: string | null;
  has_metadata?: boolean;
  metadata_status?: 'pending' | 'completed' | 'failed' | null;
  timezone_offset?: string | null;
  camera_make?: string | null;
  camera_model?: string | null;
  lens_model?: string | null;
  f_number?: number | null;
  exposure_time?: string | null;
  iso?: number | null;
  focal_length?: number | null;
  flash?: boolean | null;
  latitude?: number | null;
  longitude?: number | null;
  altitude?: number | null;
  extracted_at?: Date | string | null;
  extracted_timestamp?: string | null;
}

export interface PendingDeletionRecord {
  asset_id: string;
  requested_timestamp: string;
  last_error_code: string | null;
}

export interface LifecycleResult {
  id: string;
  lifecycle_version: string;
  trashed_timestamp: string | null;
}

export type AssetFileRecord = Pick<
  Selectable<AssetTable>,
  'id' | 'mime_type' | 'storage_path'
>;

// M14 capture time is written only after the transaction confirms that the
// metadata schema exists. Callers can never smuggle a pre-M14 column reference.
export type NewAsset = Omit<Insertable<AssetTable>, 'owner_id' | 'taken_at'>;

export interface UploadMetadata {
  /** Best-effort EXIF capture time; `null` when absent or unreadable. */
  takenAt: Date | null;
}

export type AssetPersistenceResult =
  | { status: 'committed'; asset: AssetRecord; metadataPending: boolean }
  | { status: 'not_started'; error: unknown }
  | { status: 'rolled_back'; error: unknown }
  | { status: 'uncertain'; error: unknown };

class CallbackAbort extends Error {
  constructor(readonly original: unknown) {
    super('Asset transaction callback aborted');
  }
}

@Injectable()
export class AssetsRepository {
  constructor(private readonly database: DatabaseService) {}

  async hasLifecycleSchema(): Promise<boolean> {
    const result = await sql<{ present: boolean }>`select exists (
      select 1 from public.kysely_migration where name = ${ASSET_LIFECYCLE_MIGRATION}
    ) as present`.execute(this.database.db);
    return result.rows[0]?.present === true;
  }

  /** Probe the optional M14 relation before referencing `taken_at`. */
  async hasMetadataSchema(): Promise<boolean> {
    const result = await sql<{ present: boolean }>`select
      to_regclass('public.asset_metadata') is not null as present`.execute(
      this.database.db,
    );
    return result.rows[0]?.present === true;
  }

  async findPage(
    ownerId: string,
    collection: 'active' | 'trash',
    limit: number,
    cursor: PageCursor | null,
  ): Promise<PageAssetRecord[]> {
    const m12 = await this.hasLifecycleSchema();
    if (collection === 'trash' && !m12)
      throw new ServiceUnavailableException('Service unavailable');
    const m14 = await this.hasMetadataSchema();
    const afterActive = cursor
      ? sql`and (created_at, id) < (${cursor.timestamp}::timestamptz, ${cursor.id}::uuid)`
      : sql``;
    const afterTrash = cursor
      ? sql`and (trashed_at, id) < (${cursor.timestamp}::timestamptz, ${cursor.id}::uuid)`
      : sql``;
    const base = sql`id, filename, mime_type, size, created_at,
      to_char(created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as cursor_timestamp`;
    if (!m14) {
      // Pre-M14 schemas have no taken_at column or asset_metadata relation;
      // keep the historical queries byte-for-byte so dormant tests hold.
      if (!m12)
        return (
          await sql<PageAssetRecord>`select ${base}, '0'::text as lifecycle_version
          from public.asset where owner_id = ${ownerId}::uuid ${afterActive}
          order by created_at desc, id desc limit ${limit + 1}`.execute(
            this.database.db,
          )
        ).rows;
      if (collection === 'active')
        return (
          await sql<PageAssetRecord>`select ${base}, lifecycle_version::text as lifecycle_version
          from public.asset where owner_id = ${ownerId}::uuid and trashed_at is null ${afterActive}
          order by created_at desc, id desc limit ${limit + 1}`.execute(
            this.database.db,
          )
        ).rows;
      return (
        await sql<PageAssetRecord>`select ${base}, lifecycle_version::text as lifecycle_version,
        trashed_at, to_char(trashed_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as trashed_timestamp
        from public.asset where owner_id = ${ownerId}::uuid and trashed_at is not null ${afterTrash}
        order by trashed_at desc, id desc limit ${limit + 1}`.execute(
          this.database.db,
        )
      ).rows;
    }

    // M14: active listing follows the capture-date timeline so PostgreSQL can
    // use asset_active_owner_timeline_id_idx (owner_id, COALESCE(taken_at,
    // created_at) DESC, id DESC) WHERE trashed_at IS NULL. Trash ordering and
    // its cursor are unchanged; both collections LEFT JOIN the optional
    // metadata row only for display dimensions.
    const version = m12
      ? sql`a.lifecycle_version::text as lifecycle_version`
      : sql`'0'::text as lifecycle_version`;
    const activeFilter = m12 ? sql`and a.trashed_at is null` : sql``;
    const after =
      collection === 'active'
        ? cursor
          ? sql`and (coalesce(a.taken_at, a.created_at), a.id) < (${cursor.timestamp}::timestamptz, ${cursor.id}::uuid)`
          : sql``
        : cursor
          ? sql`and (a.trashed_at, a.id) < (${cursor.timestamp}::timestamptz, ${cursor.id}::uuid)`
          : sql``;
    const cursorTimestamp =
      collection === 'active'
        ? sql`to_char(coalesce(a.taken_at, a.created_at) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as cursor_timestamp`
        : sql`to_char(a.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as cursor_timestamp`;
    const trashedFields =
      collection === 'trash'
        ? sql`, a.trashed_at, to_char(a.trashed_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as trashed_timestamp`
        : sql``;
    const orderBy =
      collection === 'active'
        ? sql`order by coalesce(a.taken_at, a.created_at) desc, a.id desc`
        : sql`order by a.trashed_at desc, a.id desc`;
    const collectionFilter =
      collection === 'active'
        ? activeFilter
        : sql`and a.trashed_at is not null`;
    return (
      await sql<PageAssetRecord>`select a.id, a.filename, a.mime_type, a.size, a.created_at,
        a.taken_at,
        to_char(a.taken_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as taken_timestamp,
        ${cursorTimestamp}, am.exif_width, am.exif_height, am.orientation,
        ${version} ${trashedFields}
        from public.asset a
        left join public.asset_metadata am on am.asset_id = a.id
        where a.owner_id = ${ownerId}::uuid ${collectionFilter} ${after}
        ${orderBy} limit ${limit + 1}`.execute(this.database.db)
    ).rows;
  }

  /**
   * Owner-scoped collection total for the list envelope. It mirrors the same
   * collection predicate as findPage so the caption never disagrees with the
   * pages a client can actually read.
   */
  async countForOwner(
    ownerId: string,
    collection: 'active' | 'trash',
  ): Promise<number> {
    const m12 = await this.hasLifecycleSchema();
    if (collection === 'trash' && !m12)
      throw new ServiceUnavailableException('Service unavailable');
    const filter =
      collection === 'trash'
        ? sql`and trashed_at is not null`
        : m12
          ? sql`and trashed_at is null`
          : sql``;
    const result = await sql<{ total: number }>`select count(*)::integer as total
      from public.asset where owner_id = ${ownerId}::uuid ${filter}`.execute(
      this.database.db,
    );
    return result.rows[0]?.total ?? 0;
  }

  /** Bounded compatibility helper for isolated historical component tests. HTTP uses findPage. */
  async findAll(ownerId: string): Promise<AssetRecord[]> {
    return (await this.findPage(ownerId, 'active', 100, null)).slice(0, 100);
  }

  async findPendingDeletions(
    ownerId: string,
    limit: number,
    cursor: PageCursor | null,
  ): Promise<PendingDeletionRecord[]> {
    if (!(await this.hasLifecycleSchema()))
      throw new ServiceUnavailableException('Service unavailable');
    const after = cursor
      ? sql`and (requested_at, asset_id) < (${cursor.timestamp}::timestamptz, ${cursor.id}::uuid)`
      : sql``;
    return (
      await sql<PendingDeletionRecord>`select asset_id, last_error_code,
      to_char(requested_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as requested_timestamp
      from public.asset_deletion where owner_id = ${ownerId}::uuid and completed_at is null ${after}
      order by requested_at desc, asset_id desc limit ${limit + 1}`.execute(
        this.database.db,
      )
    ).rows;
  }

  async findById(
    assetId: string,
    ownerId: string,
  ): Promise<AssetRecord | undefined> {
    const m12 = await this.hasLifecycleSchema();
    const version = m12 ? sql`lifecycle_version::text` : sql`'0'::text`;
    const active = m12 ? sql`and trashed_at is null` : sql``;
    const result =
      await sql<AssetRecord>`select id, filename, mime_type, size, created_at,
      ${version} as lifecycle_version from public.asset
      where id = ${assetId}::uuid and owner_id = ${ownerId}::uuid ${active}`.execute(
        this.database.db,
      );
    return result.rows[0];
  }

  /**
   * Owner-scoped detail read for active AND trashed assets. Unlike findById
   * (active-only, kept for existing callers), this succeeds for a trashed
   * asset so the Trash viewer's Info drawer matches the main Photo Viewer.
   * error_code is never selected.
   */
  async findDetailById(
    assetId: string,
    ownerId: string,
  ): Promise<AssetDetailRecord | undefined> {
    const m12 = await this.hasLifecycleSchema();
    const m14 = await this.hasMetadataSchema();
    const version = m12
      ? sql`lifecycle_version::text as lifecycle_version`
      : sql`'0'::text as lifecycle_version`;
    if (!m14) {
      const trashed = m12
        ? sql`to_char(trashed_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as trashed_timestamp`
        : sql`null::text as trashed_timestamp`;
      const result =
        await sql<AssetDetailRecord>`select id, filename, mime_type, size, created_at,
        ${version}, ${trashed}, false as has_metadata
        from public.asset
        where id = ${assetId}::uuid and owner_id = ${ownerId}::uuid`.execute(
          this.database.db,
        );
      return result.rows[0];
    }
    const trashed = m12
      ? sql`to_char(a.trashed_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as trashed_timestamp`
      : sql`null::text as trashed_timestamp`;
    const aliasedVersion = m12
      ? sql`a.lifecycle_version::text as lifecycle_version`
      : sql`'0'::text as lifecycle_version`;
    const result =
      await sql<AssetDetailRecord>`select a.id, a.filename, a.mime_type, a.size, a.created_at,
      a.taken_at,
      to_char(a.taken_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as taken_timestamp,
      ${aliasedVersion}, ${trashed},
      am.asset_id is not null as has_metadata,
      am.status as metadata_status, am.timezone_offset, am.orientation,
      am.exif_width, am.exif_height, am.camera_make, am.camera_model,
      am.lens_model, am.f_number, am.exposure_time, am.iso,
      am.focal_length, am.flash, am.latitude, am.longitude, am.altitude,
      am.extracted_at,
      to_char(am.extracted_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as extracted_timestamp
      from public.asset a
      left join public.asset_metadata am on am.asset_id = a.id
      where a.id = ${assetId}::uuid and a.owner_id = ${ownerId}::uuid`.execute(
        this.database.db,
      );
    return result.rows[0];
  }

  async findFileById(
    assetId: string,
    ownerId: string,
  ): Promise<AssetFileRecord | undefined> {
    const active = (await this.hasLifecycleSchema())
      ? sql`and trashed_at is null`
      : sql``;
    const result = await sql<AssetFileRecord>`select id, mime_type, storage_path
      from public.asset where id = ${assetId}::uuid and owner_id = ${ownerId}::uuid ${active}`.execute(
      this.database.db,
    );
    return result.rows[0];
  }

  async findTrashFileById(
    assetId: string,
    ownerId: string,
  ): Promise<AssetFileRecord | undefined> {
    if (!(await this.hasLifecycleSchema()))
      throw new ServiceUnavailableException('Service unavailable');
    const result = await sql<AssetFileRecord>`select id, mime_type, storage_path
      from public.asset where id = ${assetId}::uuid and owner_id = ${ownerId}::uuid
        and trashed_at is not null`.execute(this.database.db);
    return result.rows[0];
  }

  async transition(
    actor: AuthenticatedActor,
    assetId: string,
    target: 'active' | 'trashed',
    ifMatch: string | string[] | undefined,
  ): Promise<LifecycleResult> {
    if (!(await this.hasLifecycleSchema()))
      throw new ServiceUnavailableException('Service unavailable');
    return this.database.db
      .transaction()
      .setIsolationLevel('read committed')
      .execute(async (transaction) => {
        const user = await transaction
          .selectFrom('app_user')
          .select(['status', 'password_change_required'])
          .where('id', '=', actor.userId)
          .forUpdate()
          .executeTakeFirst();
        if (!user || user.status !== 'active')
          throw new UnauthorizedException('Unauthorized');
        const session = await transaction
          .selectFrom('auth_session')
          .select('id')
          .where('id', '=', actor.sessionId)
          .where('user_id', '=', actor.userId)
          .forUpdate()
          .executeTakeFirst();
        if (!session) throw new UnauthorizedException('Unauthorized');
        await lockAssetId(transaction, assetId);
        const locked = await sql<
          LifecycleResult & { trashed_at: Date | null }
        >`select id,
        lifecycle_version::text as lifecycle_version, trashed_at,
        to_char(trashed_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as trashed_timestamp
        from public.asset where id = ${assetId}::uuid and owner_id = ${actor.userId}::uuid
        for update`.execute(transaction);
        const asset = locked.rows[0];
        if (!asset) throw new NotFoundException('Asset not found');
        const validity = await sql<{
          valid: boolean;
        }>`select s.expires_at > clock_timestamp() as valid
        from public.auth_session s where s.id = ${actor.sessionId}::uuid
          and s.user_id = ${actor.userId}::uuid`.execute(transaction);
        if (!validity.rows[0]?.valid)
          throw new UnauthorizedException('Unauthorized');
        if (user.password_change_required)
          throw new ForbiddenException('Forbidden');
        const expectedVersion = parseIfMatch(ifMatch, assetId);
        if (asset.lifecycle_version !== expectedVersion)
          throw new HttpException('Lifecycle version conflict', 412);
        if ((target === 'trashed') === (asset.trashed_at !== null))
          return {
            id: asset.id,
            lifecycle_version: asset.lifecycle_version,
            trashed_timestamp: asset.trashed_timestamp,
          };
        const version = nextVersion(asset.lifecycle_version);
        const timestamp =
          target === 'trashed' ? sql`clock_timestamp()` : sql`null`;
        const changed = await sql<LifecycleResult>`update public.asset
        set trashed_at = ${timestamp}, lifecycle_version = ${version}::bigint
        where id = ${assetId}::uuid and owner_id = ${actor.userId}::uuid
        returning id, lifecycle_version::text as lifecycle_version,
        to_char(trashed_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as trashed_timestamp`.execute(
          transaction,
        );
        return changed.rows[0];
      });
  }

  /**
   * Move every owned, currently-active asset in `ids` to Trash in one
   * statement. Missing, foreign-owned, and already-trashed rows are ignored.
   */
  async bulkTrash(ownerId: string, ids: string[]): Promise<string[]> {
    if (!(await this.hasLifecycleSchema()))
      throw new ServiceUnavailableException('Service unavailable');

    const result = await sql<{ id: string }>`update public.asset
      set trashed_at = clock_timestamp(),
        lifecycle_version = lifecycle_version + 1
      where id = any(${ids}::uuid[])
        and owner_id = ${ownerId}::uuid
        and trashed_at is null
      returning id`.execute(this.database.db);

    return result.rows.map((row) => row.id);
  }

  /**
   * Restore every owned, currently-trashed asset in `ids` in one statement.
   * Active, foreign-owned, and missing rows are ignored.
   */
  async bulkRestore(ownerId: string, ids: string[]): Promise<string[]> {
    if (!(await this.hasLifecycleSchema()))
      throw new ServiceUnavailableException('Service unavailable');

    const result = await sql<{ id: string }>`update public.asset
      set trashed_at = null,
        lifecycle_version = lifecycle_version + 1
      where id = any(${ids}::uuid[])
        and owner_id = ${ownerId}::uuid
        and trashed_at is not null
      returning id`.execute(this.database.db);

    return result.rows.map((row) => row.id);
  }

  /**
   * Permanently remove only owned assets that are already in Trash. Rows with
   * an outstanding M12 deletion receipt are skipped so the journal executor and
   * this direct path never race over the same asset. The returned storage keys
   * are used after commit for best-effort file cleanup.
   */
  async bulkDelete(
    ownerId: string,
    ids: string[],
  ): Promise<AssetFileRecord[]> {
    if (!(await this.hasLifecycleSchema()))
      throw new ServiceUnavailableException('Service unavailable');

    return this.database.db
      .transaction()
      .setIsolationLevel('read committed')
      .execute(async (transaction) => {
        const locked = await sql<AssetFileRecord>`select id, mime_type, storage_path
          from public.asset
          where id = any(${ids}::uuid[])
            and owner_id = ${ownerId}::uuid
            and trashed_at is not null
            and not exists (
              select 1 from public.asset_deletion d
              where d.asset_id = public.asset.id
            )
          for update`.execute(transaction);

        if (locked.rows.length === 0) return [];

        const lockedIds = locked.rows.map((row) => row.id);
        const deleted = await sql<{ id: string }>`delete from public.asset
          where id = any(${lockedIds}::uuid[])
            and owner_id = ${ownerId}::uuid
          returning id`.execute(transaction);

        const deletedIds = new Set(deleted.rows.map((row) => row.id));
        return locked.rows.filter((row) => deletedIds.has(row.id));
      });
  }

  /** Reject known collisions before streaming; createForActor remains authoritative. */
  async assertIdAvailableForPublication(assetId: string): Promise<void> {
    const result = await sql<{
      occupied: boolean;
      migrated: boolean;
      journal_present: boolean;
    }>`select
      exists(select 1 from public.asset where id = ${assetId}::uuid) as occupied,
      exists(select 1 from public.kysely_migration
        where name = ${ASSET_LIFECYCLE_MIGRATION}) as migrated,
      to_regclass('public.asset_deletion') is not null as journal_present`.execute(
      this.database.db,
    );
    const state = result.rows[0];
    if (!state || state.occupied || state.migrated !== state.journal_present)
      throw new Error('Asset identifier unavailable');
    if (state.migrated) {
      const retired = await this.database.db
        .selectFrom('asset_deletion')
        .select('asset_id')
        .where('asset_id', '=', assetId)
        .executeTakeFirst();
      if (retired) throw new Error('Asset identifier unavailable');
    }
  }

  async createForActor(
    actor: AuthenticatedActor,
    asset: NewAsset,
    metadata?: UploadMetadata,
  ): Promise<AssetPersistenceResult> {
    let callbackEntered = false;
    let callbackAbort: CallbackAbort | undefined;

    try {
      const created = await this.database.db
        .transaction()
        .setIsolationLevel('read committed')
        .execute(async (transaction) => {
          callbackEntered = true;
          try {
            const user = await transaction
              .selectFrom('app_user')
              .select(['status', 'password_change_required'])
              .where('id', '=', actor.userId)
              .forUpdate()
              .executeTakeFirst();
            if (!user || user.status !== 'active') {
              throw new UnauthorizedException('Unauthorized');
            }
            const session = await transaction
              .selectFrom('auth_session')
              .select('id')
              .where('id', '=', actor.sessionId)
              .where('user_id', '=', actor.userId)
              .forUpdate()
              .executeTakeFirst();
            if (!session) {
              throw new UnauthorizedException('Unauthorized');
            }

            // This separate statement uses database wall time after both
            // locks; current_timestamp would be fixed at transaction start.
            const expiry = await transaction
              .selectFrom('auth_session')
              .select(sql<boolean>`expires_at > clock_timestamp()`.as('valid'))
              .where('id', '=', actor.sessionId)
              .where('user_id', '=', actor.userId)
              .executeTakeFirst();
            if (!expiry?.valid) {
              throw new UnauthorizedException('Unauthorized');
            }
            if (user.password_change_required) {
              throw new ForbiddenException('Forbidden');
            }

            // The M12 upload/deletion boundary serializes UUID decisions.
            // Account and session locks must precede this advisory lock.
            await lockAssetId(transaction, asset.id);
            await assertAssetIdNotRetiredIfPresent(transaction, asset.id);

            // The advisory lock can wait past expiry. Row locks prevent
            // revocation races, but cannot stop database time from advancing.
            const afterCoordination = await transaction
              .selectFrom('auth_session')
              .select(sql<boolean>`expires_at > clock_timestamp()`.as('valid'))
              .where('id', '=', actor.sessionId)
              .where('user_id', '=', actor.userId)
              .executeTakeFirst();
            if (!afterCoordination?.valid) {
              throw new UnauthorizedException('Unauthorized');
            }

            // Probe inside the transaction so a pre-M14 schema never sees a
            // reference to the optional `taken_at` column or metadata table.
            const schema = await sql<{ present: boolean }>`select
              to_regclass('public.asset_metadata') is not null as present`.execute(
              transaction,
            );
            const metadataPresent = schema.rows[0]?.present === true;

            const values: Insertable<AssetTable> = {
              ...asset,
              owner_id: actor.userId,
            };
            if (metadataPresent) values.taken_at = metadata?.takenAt ?? null;

            const created = await transaction
              .insertInto('asset')
              .values(values)
              .returning(['id', 'filename', 'mime_type', 'size', 'created_at'])
              .executeTakeFirstOrThrow();

            if (metadataPresent) {
              // Same transaction as the asset row: the worker either sees a
              // pending row or no asset at all. Re-uploads cannot duplicate it.
              await transaction
                .insertInto('asset_metadata')
                .values({ asset_id: created.id, status: 'pending' })
                .onConflict((conflict) =>
                  conflict.column('asset_id').doNothing(),
                )
                .execute();
            }

            return { created, metadataPending: metadataPresent };
          } catch (error: unknown) {
            callbackAbort = new CallbackAbort(error);
            throw callbackAbort;
          }
        });
      return {
        status: 'committed',
        asset: { ...created.created, lifecycle_version: '0' },
        metadataPending: created.metadataPending,
      };
    } catch (error: unknown) {
      // Connection acquisition and BEGIN precede the callback. Without
      // callback entry this attempt could not have inserted metadata.
      if (!callbackEntered) {
        return { status: 'not_started', error };
      }
      // Installed Kysely rethrows the callback error only after rollback
      // succeeds; rollback failure replaces it. A failed COMMIT also enters
      // rollback, so post-callback failure is always treated as uncertain.
      if (callbackAbort && error === callbackAbort) {
        return { status: 'rolled_back', error: callbackAbort.original };
      }
      return { status: 'uncertain', error };
    }
  }
}
