import type { Kysely } from 'kysely';
import { sql } from 'kysely';

import type {
  AssetMetadataStatus,
  Database,
} from '../database/database.types.js';
import type { ExtractedAssetMetadata } from './exif-metadata.types.js';

export interface MetadataAssetRecord {
  id: string;
  mime_type: string;
  storage_path: string;
  taken_at: Date | null;
}

export interface MetadataTarget {
  asset: MetadataAssetRecord;
  metadata: { status: AssetMetadataStatus } | null;
}

/**
 * Direct Kysely access used by the metadata worker. The API never reads this
 * repository, and every write is idempotent against the asset primary key.
 */
export class MetadataRepository {
  constructor(private readonly db: Kysely<Database>) {}

  async schemaPresent(): Promise<boolean> {
    const result = await sql<{ present: boolean }>`select
      to_regclass('public.asset_metadata') is not null as present`.execute(
      this.db,
    );
    return result.rows[0]?.present === true;
  }

  async findTarget(assetId: string): Promise<MetadataTarget | null> {
    const asset = await this.db
      .selectFrom('asset')
      .select(['id', 'mime_type', 'storage_path', 'taken_at'])
      .where('id', '=', assetId)
      .executeTakeFirst();
    if (!asset) return null;
    const metadata = await this.db
      .selectFrom('asset_metadata')
      .select('status')
      .where('asset_id', '=', assetId)
      .executeTakeFirst();
    return { asset, metadata: metadata ?? null };
  }

  async ensurePending(assetId: string): Promise<void> {
    await this.db
      .insertInto('asset_metadata')
      .values({ asset_id: assetId, status: 'pending' })
      .onConflict((conflict) => conflict.column('asset_id').doNothing())
      .execute();
  }

  async findLegacyAssetIds(limit: number): Promise<string[]> {
    const rows = await this.db
      .selectFrom('asset as a')
      .leftJoin('asset_metadata as am', 'am.asset_id', 'a.id')
      .select('a.id')
      .where('am.asset_id', 'is', null)
      .orderBy('a.created_at', 'asc')
      .orderBy('a.id', 'asc')
      .limit(limit)
      .execute();
    return rows.map((row) => row.id);
  }

  async insertPending(assetIds: string[]): Promise<void> {
    if (assetIds.length === 0) return;
    await this.db
      .insertInto('asset_metadata')
      .values(
        assetIds.map((assetId) => ({
          asset_id: assetId,
          status: 'pending' as const,
        })),
      )
      .onConflict((conflict) => conflict.column('asset_id').doNothing())
      .execute();
  }

  async findStalledPendingAssetIds(
    limit: number,
    staleMs: number,
  ): Promise<string[]> {
    const rows = await sql<{ asset_id: string }>`select asset_id
      from public.asset_metadata
      where status = 'pending'
        and updated_at < now() - (${staleMs}::double precision * interval '1 millisecond')
      order by updated_at asc
      limit ${limit}`.execute(this.db);
    return rows.rows.map((row) => row.asset_id);
  }

  async touchPending(assetIds: string[]): Promise<void> {
    if (assetIds.length === 0) return;
    await this.db
      .updateTable('asset_metadata')
      .set({ updated_at: sql<Date>`now()` })
      .where('asset_id', 'in', assetIds)
      .where('status', '=', 'pending')
      .execute();
  }

  async complete(
    assetId: string,
    metadata: ExtractedAssetMetadata,
  ): Promise<void> {
    await this.db.transaction().execute(async (transaction) => {
      await transaction
        .updateTable('asset_metadata')
        .set({
          status: 'completed',
          timezone_offset: metadata.timezoneOffset,
          orientation: metadata.orientation,
          exif_width: metadata.exifWidth,
          exif_height: metadata.exifHeight,
          camera_make: metadata.cameraMake,
          camera_model: metadata.cameraModel,
          lens_model: metadata.lensModel,
          f_number: metadata.fNumber,
          exposure_time: metadata.exposureTime,
          iso: metadata.iso,
          focal_length: metadata.focalLength,
          flash: metadata.flash,
          latitude: metadata.latitude,
          longitude: metadata.longitude,
          altitude: metadata.altitude,
          extracted_at: sql<Date>`now()`,
          error_code: null,
          updated_at: sql<Date>`now()`,
        })
        .where('asset_id', '=', assetId)
        .execute();
      if (metadata.takenAt !== null) {
        await transaction
          .updateTable('asset')
          .set({ taken_at: metadata.takenAt })
          .where('id', '=', assetId)
          .execute();
      }
    });
  }

  /** Permanent parser failures are terminal and must not consume retries. */
  async fail(assetId: string, errorCode: string): Promise<void> {
    await this.db
      .updateTable('asset_metadata')
      .set({
        status: 'failed',
        error_code: errorCode,
        updated_at: sql<Date>`now()`,
      })
      .where('asset_id', '=', assetId)
      .where('status', '=', 'pending')
      .execute();
  }

  /**
   * Called only after bounded retries for a transient read failure. A row that
   * another worker completed in the meantime is left untouched.
   */
  async markFailedIfPending(assetId: string, errorCode: string): Promise<void> {
    await this.fail(assetId, errorCode);
  }
}
