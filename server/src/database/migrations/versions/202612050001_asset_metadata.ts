import { type Kysely, sql } from 'kysely';

import { inspectMaintenanceSchema } from '../maintenance-schema.js';
import { MigrationSafetyError } from '../legacy-asset-schema.js';
import {
  assertMetadataAbsent,
  inspectMetadataSchema,
} from '../metadata-schema.js';

/**
 * Adds capture-date ordering and a 1-to-1 metadata row per asset.
 * Existing rows remain valid: taken_at stays NULL and no metadata row is
 * required until the Phase 3 backfill creates one.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  if (!(await inspectMaintenanceSchema(db)))
    throw new MigrationSafetyError('M14 requires the verified M13 schema.');
  await assertMetadataAbsent(db);

  await sql`alter table public.asset add column taken_at timestamptz`.execute(
    db,
  );
  await sql`create index asset_active_owner_timeline_id_idx on public.asset
    (owner_id, coalesce(taken_at, created_at) desc, id desc)
    where trashed_at is null`.execute(db);

  await sql`create table public.asset_metadata (
    asset_id uuid not null,
    status text not null default 'pending',
    timezone_offset text,
    orientation smallint,
    exif_width integer,
    exif_height integer,
    camera_make text,
    camera_model text,
    lens_model text,
    f_number double precision,
    exposure_time text,
    iso integer,
    focal_length double precision,
    flash boolean,
    latitude double precision,
    longitude double precision,
    altitude double precision,
    extracted_at timestamptz,
    error_code text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint asset_metadata_pkey primary key (asset_id),
    constraint asset_metadata_asset_id_fkey foreign key (asset_id)
      references public.asset (id) match simple
      on delete cascade on update no action,
    constraint asset_metadata_status_check check (
      status in ('pending', 'completed', 'failed')),
    constraint asset_metadata_timezone_offset_check check (
      timezone_offset is null or char_length(timezone_offset) <= 16),
    constraint asset_metadata_orientation_check check (
      orientation is null or (orientation >= 1 and orientation <= 8)),
    constraint asset_metadata_exif_width_check check (
      exif_width is null or exif_width > 0),
    constraint asset_metadata_exif_height_check check (
      exif_height is null or exif_height > 0),
    constraint asset_metadata_camera_make_check check (
      camera_make is null or char_length(camera_make) <= 255),
    constraint asset_metadata_camera_model_check check (
      camera_model is null or char_length(camera_model) <= 255),
    constraint asset_metadata_lens_model_check check (
      lens_model is null or char_length(lens_model) <= 255),
    constraint asset_metadata_f_number_check check (
      f_number is null or f_number > 0),
    constraint asset_metadata_exposure_time_check check (
      exposure_time is null or char_length(exposure_time) <= 32),
    constraint asset_metadata_iso_check check (iso is null or iso > 0),
    constraint asset_metadata_focal_length_check check (
      focal_length is null or focal_length > 0),
    constraint asset_metadata_latitude_check check (
      latitude is null or (latitude >= -90 and latitude <= 90)),
    constraint asset_metadata_longitude_check check (
      longitude is null or (longitude >= -180 and longitude <= 180)),
    constraint asset_metadata_error_code_check check (
      error_code is null or char_length(error_code) <= 64)
  )`.execute(db);
  await sql`create index asset_metadata_pending_status_updated_at_idx
    on public.asset_metadata (status, updated_at)
    where status = 'pending'`.execute(db);

  await inspectMetadataSchema(db);
}

export async function down(): Promise<never> {
  throw new MigrationSafetyError(
    'Asset metadata migration cannot be rolled back automatically; extracted metadata and capture dates require a reviewed recovery plan.',
  );
}
