import { type Kysely, sql } from 'kysely';

import {
  assertTrashRetentionAbsent,
  inspectTrashRetentionSchema,
} from '../auth-schema.js';
import { MigrationSafetyError } from '../legacy-asset-schema.js';
import { inspectMetadataSchema } from '../metadata-schema.js';

/**
 * Adds a nullable per-account Trash retention override. NULL inherits the
 * deployment default; zero explicitly disables automatic expiry.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  if (!(await inspectMetadataSchema(db)))
    throw new MigrationSafetyError('M15 requires the verified M14 schema.');
  await assertTrashRetentionAbsent(db);

  await sql`alter table public.app_user
    add column trash_retention_days integer`.execute(db);
  await sql`alter table public.app_user
    add constraint app_user_trash_retention_days_check
    check (
      trash_retention_days is null or
      (trash_retention_days >= 0 and trash_retention_days <= 3650)
    )`.execute(db);

  await inspectTrashRetentionSchema(db);
}

export async function down(): Promise<never> {
  throw new MigrationSafetyError(
    'Trash retention migration cannot be rolled back automatically; per-account retention settings require a reviewed recovery plan.',
  );
}
