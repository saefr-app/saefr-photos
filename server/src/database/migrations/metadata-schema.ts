import { type Kysely, sql } from 'kysely';

import { MigrationSafetyError } from './legacy-asset-schema.js';
import { inspectMaintenanceSchemaTables } from './maintenance-schema.js';

const incompatible = () =>
  new MigrationSafetyError(
    'Incompatible M14 asset metadata schema; no repair attempted.',
  );

/** Names added by M14 must be free before its transactional DDL runs. */
export async function assertMetadataAbsent<DB>(db: Kysely<DB>): Promise<void> {
  const collision = await sql<{ present: boolean }>`select
    exists (select 1 from pg_catalog.pg_class c
      join pg_catalog.pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname in (
        'asset_metadata', 'asset_metadata_pkey',
        'asset_metadata_pending_status_updated_at_idx',
        'asset_active_owner_timeline_id_idx'))
    or exists (select 1 from pg_catalog.pg_attribute a
      join pg_catalog.pg_class c on c.oid = a.attrelid
      join pg_catalog.pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = 'asset'
        and a.attname = 'taken_at' and a.attnum > 0 and not a.attisdropped)
    or exists (select 1 from pg_catalog.pg_constraint k
      join pg_catalog.pg_namespace n on n.oid = k.connamespace
      where n.nspname = 'public'
        and k.conname like 'asset\\_metadata\\_%' escape '\\')
    as present`.execute(db);
  if (collision.rows[0].present) {
    throw new MigrationSafetyError(
      'A reserved M14 metadata object name is already in use; no repair attempted.',
    );
  }
}

/** Exact post-M14 catalog contract; the frozen M13 inspector remains historical. */
export async function inspectMetadataSchema<DB>(
  db: Kysely<DB>,
): Promise<boolean> {
  const relation = await sql<{
    valid: boolean;
  }>`select c.relkind = 'r' and c.relpersistence = 'p'
    and not c.relrowsecurity and not c.relforcerowsecurity
    and not c.relispartition
    and not exists (select 1 from pg_catalog.pg_inherits i
      where i.inhrelid = c.oid or i.inhparent = c.oid)
    and not exists (select 1 from pg_catalog.pg_trigger t
      where t.tgrelid = c.oid and not t.tgisinternal)
    and not exists (select 1 from pg_catalog.pg_rewrite r
      where r.ev_class = c.oid) as valid
    from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'asset'`.execute(db);
  if (!relation.rows.length) return false;
  if (!relation.rows[0].valid) throw incompatible();

  const columns = await sql<{
    name: string;
    type: string;
    required: boolean;
    custom: boolean;
    default_expression: string | null;
  }>`select a.attname as name, pg_catalog.format_type(a.atttypid, a.atttypmod) as type,
      a.attnotnull as required,
      (a.attidentity <> '' or a.attgenerated <> '' or
       a.attcollation <> t.typcollation) as custom,
      pg_catalog.pg_get_expr(d.adbin, d.adrelid) as default_expression
    from pg_catalog.pg_attribute a join pg_catalog.pg_type t on t.oid = a.atttypid
    left join pg_catalog.pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
    where a.attrelid = 'public.asset'::regclass and a.attnum > 0 and not a.attisdropped
    order by a.attname`.execute(db);
  const expected: Record<string, string> = {
    created_at: 'timestamp with time zone',
    filename: 'character varying',
    id: 'uuid',
    lifecycle_version: 'bigint',
    mime_type: 'character varying',
    owner_id: 'uuid',
    size: 'integer',
    storage_path: 'character varying',
    taken_at: 'timestamp with time zone',
    trashed_at: 'timestamp with time zone',
  };
  if (
    columns.rows.length !== 10 ||
    columns.rows.some(
      (column) =>
        expected[column.name] !== column.type ||
        column.required !==
          !['owner_id', 'taken_at', 'trashed_at'].includes(column.name) ||
        column.custom ||
        column.default_expression !==
          (column.name === 'lifecycle_version' ? '0' : null),
    )
  ) {
    throw incompatible();
  }

  const constraints = await sql<{
    name: string;
    valid: boolean;
  }>`select conname as name,
    case conname
      when 'asset_pkey' then contype = 'p' and convalidated and conenforced
        and not condeferrable and not condeferred
        and conkey = array[(select attnum from pg_catalog.pg_attribute
          where attrelid = 'public.asset'::regclass and attname = 'id')]::smallint[]
      when 'asset_owner_id_fkey' then contype = 'f' and convalidated and conenforced
        and not condeferrable and not condeferred and confmatchtype = 's'
        and confdeltype = 'r' and confupdtype = 'a'
        and confrelid = 'public.app_user'::regclass
        and conkey = array[(select attnum from pg_catalog.pg_attribute
          where attrelid = 'public.asset'::regclass and attname = 'owner_id')]::smallint[]
        and confkey = array[(select attnum from pg_catalog.pg_attribute
          where attrelid = 'public.app_user'::regclass and attname = 'id')]::smallint[]
      when 'asset_owner_required_check' then contype = 'c' and not convalidated
        and conenforced and not condeferrable and not condeferred and not connoinherit
        and conkey = array[(select attnum from pg_catalog.pg_attribute
          where attrelid = 'public.asset'::regclass and attname = 'owner_id')]::smallint[]
        and regexp_replace(pg_catalog.pg_get_expr(conbin, conrelid), '[()]', '', 'g') = 'owner_id IS NOT NULL'
      when 'asset_lifecycle_version_check' then contype = 'c' and convalidated
        and conenforced and not condeferrable and not condeferred and not connoinherit
        and pg_catalog.pg_get_expr(conbin, conrelid) = '(lifecycle_version >= 0)'
      when 'asset_trashed_at_finite_check' then contype = 'c' and convalidated
        and conenforced and not condeferrable and not condeferred and not connoinherit
        and pg_catalog.pg_get_expr(conbin, conrelid) = '((trashed_at IS NULL) OR isfinite(trashed_at))'
      else false
    end as valid
    from pg_catalog.pg_constraint where conrelid = 'public.asset'::regclass
      and contype <> 'n'`.execute(db);
  if (
    constraints.rows.length !== 5 ||
    new Set(constraints.rows.map((constraint) => constraint.name)).size !== 5 ||
    constraints.rows.some((constraint) => !constraint.valid)
  )
    throw incompatible();

  // PostgreSQL enforces FKs with internal triggers. A privileged operator can
  // disable one without changing the still-valid pg_constraint definition.
  const ownershipTriggers = await sql<{
    relation: string;
    function_name: string;
    event_type: number;
    valid: boolean;
  }>`select c.relname as relation, p.proname as function_name,
      t.tgtype::integer as event_type,
      t.tgisinternal and t.tgenabled = 'O' and not t.tgdeferrable
        and not t.tginitdeferred and t.tgparentid = 0
        and t.tgqual is null and p.prokind = 'f'
        and pn.nspname = 'pg_catalog' and cn.nspname = 'public' as valid
    from pg_catalog.pg_constraint k
      join pg_catalog.pg_trigger t on t.tgconstraint = k.oid
      join pg_catalog.pg_class c on c.oid = t.tgrelid
      join pg_catalog.pg_namespace cn on cn.oid = c.relnamespace
      join pg_catalog.pg_proc p on p.oid = t.tgfoid
      join pg_catalog.pg_namespace pn on pn.oid = p.pronamespace
    where k.conrelid = 'public.asset'::regclass
      and k.conname = 'asset_owner_id_fkey' and k.contype = 'f'`.execute(db);
  const expectedTriggers = [
    ['app_user', 'RI_FKey_noaction_upd', 17], // AFTER ROW UPDATE
    ['app_user', 'RI_FKey_restrict_del', 9], // AFTER ROW DELETE
    ['asset', 'RI_FKey_check_ins', 5], // AFTER ROW INSERT
    ['asset', 'RI_FKey_check_upd', 17], // AFTER ROW UPDATE
  ];
  if (
    ownershipTriggers.rows.length !== expectedTriggers.length ||
    ownershipTriggers.rows.some(
      (trigger) =>
        !trigger.valid ||
        !expectedTriggers.some(
          ([relation, functionName, eventType]) =>
            trigger.relation === relation &&
            trigger.function_name === functionName &&
            trigger.event_type === eventType,
        ),
    ) ||
    new Set(
      ownershipTriggers.rows.map(
        (trigger) =>
          `${trigger.relation}:${trigger.function_name}:${trigger.event_type}`,
      ),
    ).size !== expectedTriggers.length
  )
    throw incompatible();

  const indexes = await sql<{
    name: string;
    valid: boolean;
  }>`select c.relname as name,
    case c.relname
      when 'asset_pkey' then i.indisprimary and i.indisunique
        and i.indnatts = 1 and i.indnkeyatts = 1
        and pg_catalog.pg_get_indexdef(c.oid) =
          'CREATE UNIQUE INDEX asset_pkey ON public.asset USING btree (id)'
      when 'asset_owner_created_id_idx' then not i.indisprimary and not i.indisunique
        and i.indnatts = 3 and i.indnkeyatts = 3
        and pg_catalog.pg_get_indexdef(c.oid) =
          'CREATE INDEX asset_owner_created_id_idx ON public.asset USING btree (owner_id, created_at DESC, id DESC)'
      when 'asset_active_owner_created_id_idx' then not i.indisprimary and not i.indisunique
        and i.indnatts = 3 and i.indnkeyatts = 3
        and pg_catalog.pg_get_indexdef(c.oid) =
          'CREATE INDEX asset_active_owner_created_id_idx ON public.asset USING btree (owner_id, created_at DESC, id DESC) WHERE (trashed_at IS NULL)'
      when 'asset_trash_owner_trashed_id_idx' then not i.indisprimary and not i.indisunique
        and i.indnatts = 3 and i.indnkeyatts = 3
        and pg_catalog.pg_get_indexdef(c.oid) =
          'CREATE INDEX asset_trash_owner_trashed_id_idx ON public.asset USING btree (owner_id, trashed_at DESC, id DESC) WHERE (trashed_at IS NOT NULL)'
      when 'asset_active_owner_timeline_id_idx' then not i.indisprimary and not i.indisunique
        and i.indnatts = 3 and i.indnkeyatts = 3 and i.indexprs is not null
        and pg_catalog.pg_get_indexdef(c.oid) =
          'CREATE INDEX asset_active_owner_timeline_id_idx ON public.asset USING btree (owner_id, COALESCE(taken_at, created_at) DESC, id DESC) WHERE (trashed_at IS NULL)'
      else false
    end and i.indisvalid and i.indisready
      and c.relpersistence = 'p' as valid
    from pg_catalog.pg_index i join pg_catalog.pg_class c on c.oid = i.indexrelid
    where i.indrelid = 'public.asset'::regclass`.execute(db);
  if (
    indexes.rows.length !== 5 ||
    new Set(indexes.rows.map((index) => index.name)).size !== 5 ||
    indexes.rows.some((index) => !index.valid)
  )
    throw incompatible();

  await inspectMetadataTable(db);
  await inspectMaintenanceSchemaTables(db);
  return true;
}

async function inspectMetadataTable<DB>(db: Kysely<DB>): Promise<void> {
  const relation = await sql<{
    valid: boolean;
  }>`select c.relkind = 'r' and c.relpersistence = 'p'
    and not c.relrowsecurity and not c.relforcerowsecurity
    and not c.relispartition
    and not exists (select 1 from pg_catalog.pg_inherits i
      where i.inhrelid = c.oid or i.inhparent = c.oid)
    and not exists (select 1 from pg_catalog.pg_trigger t
      where t.tgrelid = c.oid and not t.tgisinternal)
    and not exists (select 1 from pg_catalog.pg_rewrite r
      where r.ev_class = c.oid) as valid
    from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'asset_metadata'`.execute(db);
  if (relation.rows.length !== 1 || !relation.rows[0].valid)
    throw incompatible();

  const columns = await sql<{
    name: string;
    type: string;
    required: boolean;
    custom: boolean;
    default_expression: string | null;
  }>`select a.attname as name, pg_catalog.format_type(a.atttypid, a.atttypmod) as type,
      a.attnotnull as required,
      (a.attidentity <> '' or a.attgenerated <> '' or
       a.attcollation <> t.typcollation) as custom,
      pg_catalog.pg_get_expr(d.adbin, d.adrelid) as default_expression
    from pg_catalog.pg_attribute a join pg_catalog.pg_type t on t.oid = a.atttypid
    left join pg_catalog.pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
    where a.attrelid = 'public.asset_metadata'::regclass
      and a.attnum > 0 and not a.attisdropped
    order by a.attname`.execute(db);
  const expected: Record<string, [string, boolean, string | null]> = {
    altitude: ['double precision', false, null],
    asset_id: ['uuid', true, null],
    camera_make: ['text', false, null],
    camera_model: ['text', false, null],
    created_at: ['timestamp with time zone', true, 'now()'],
    error_code: ['text', false, null],
    exif_height: ['integer', false, null],
    exif_width: ['integer', false, null],
    exposure_time: ['text', false, null],
    extracted_at: ['timestamp with time zone', false, null],
    f_number: ['double precision', false, null],
    flash: ['boolean', false, null],
    focal_length: ['double precision', false, null],
    iso: ['integer', false, null],
    latitude: ['double precision', false, null],
    lens_model: ['text', false, null],
    longitude: ['double precision', false, null],
    orientation: ['smallint', false, null],
    status: ['text', true, "'pending'::text"],
    timezone_offset: ['text', false, null],
    updated_at: ['timestamp with time zone', true, 'now()'],
  };
  if (
    columns.rows.length !== Object.keys(expected).length ||
    columns.rows.some((column) => {
      const definition = expected[column.name];
      return (
        !definition ||
        column.type !== definition[0] ||
        column.required !== definition[1] ||
        column.default_expression !== definition[2] ||
        column.custom
      );
    })
  )
    throw incompatible();

  const constraints = await sql<{
    name: string;
    kind: string;
    definition: string;
    valid: boolean;
    enforced: boolean;
    deferrable: boolean;
    deferred: boolean;
    no_inherit: boolean;
    referenced: string | null;
    match_type: string;
    delete_type: string;
    update_type: string;
    keys: number[];
    foreign_keys: number[];
  }>`select k.conname as name, k.contype as kind,
      pg_catalog.pg_get_constraintdef(k.oid) as definition,
      k.convalidated as valid, k.conenforced as enforced,
      k.condeferrable as deferrable, k.condeferred as deferred,
      k.connoinherit as no_inherit, fk.relname as referenced,
      k.confmatchtype as match_type, k.confdeltype as delete_type,
      k.confupdtype as update_type, k.conkey as keys,
      k.confkey as foreign_keys
    from pg_catalog.pg_constraint k
    join pg_catalog.pg_class c on c.oid = k.conrelid
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    left join pg_catalog.pg_class fk on fk.oid = k.confrelid
    where n.nspname = 'public' and c.relname = 'asset_metadata'
      and k.contype <> 'n'`.execute(db);
  const expectedConstraints: Record<string, [string, string]> = {
    asset_metadata_pkey: ['p', 'PRIMARY KEY (asset_id)'],
    asset_metadata_asset_id_fkey: [
      'f',
      'FOREIGN KEY (asset_id) REFERENCES asset(id) ON DELETE CASCADE',
    ],
    asset_metadata_status_check: [
      'c',
      "CHECK ((status = ANY (ARRAY['pending'::text, 'completed'::text, 'failed'::text])))",
    ],
    asset_metadata_timezone_offset_check: [
      'c',
      'CHECK (((timezone_offset IS NULL) OR (char_length(timezone_offset) <= 16)))',
    ],
    asset_metadata_orientation_check: [
      'c',
      'CHECK (((orientation IS NULL) OR ((orientation >= 1) AND (orientation <= 8))))',
    ],
    asset_metadata_exif_width_check: [
      'c',
      'CHECK (((exif_width IS NULL) OR (exif_width > 0)))',
    ],
    asset_metadata_exif_height_check: [
      'c',
      'CHECK (((exif_height IS NULL) OR (exif_height > 0)))',
    ],
    asset_metadata_camera_make_check: [
      'c',
      'CHECK (((camera_make IS NULL) OR (char_length(camera_make) <= 255)))',
    ],
    asset_metadata_camera_model_check: [
      'c',
      'CHECK (((camera_model IS NULL) OR (char_length(camera_model) <= 255)))',
    ],
    asset_metadata_lens_model_check: [
      'c',
      'CHECK (((lens_model IS NULL) OR (char_length(lens_model) <= 255)))',
    ],
    asset_metadata_f_number_check: [
      'c',
      'CHECK (((f_number IS NULL) OR (f_number > (0)::double precision)))',
    ],
    asset_metadata_exposure_time_check: [
      'c',
      'CHECK (((exposure_time IS NULL) OR (char_length(exposure_time) <= 32)))',
    ],
    asset_metadata_iso_check: ['c', 'CHECK (((iso IS NULL) OR (iso > 0)))'],
    asset_metadata_focal_length_check: [
      'c',
      'CHECK (((focal_length IS NULL) OR (focal_length > (0)::double precision)))',
    ],
    asset_metadata_latitude_check: [
      'c',
      "CHECK (((latitude IS NULL) OR ((latitude >= ('-90'::integer)::double precision) AND (latitude <= (90)::double precision))))",
    ],
    asset_metadata_longitude_check: [
      'c',
      "CHECK (((longitude IS NULL) OR ((longitude >= ('-180'::integer)::double precision) AND (longitude <= (180)::double precision))))",
    ],
    asset_metadata_error_code_check: [
      'c',
      'CHECK (((error_code IS NULL) OR (char_length(error_code) <= 64)))',
    ],
  };
  if (
    constraints.rows.length !== Object.keys(expectedConstraints).length ||
    constraints.rows.some((row) => {
      const expectedConstraint = expectedConstraints[row.name];
      return (
        !expectedConstraint ||
        row.kind !== expectedConstraint[0] ||
        row.definition !== expectedConstraint[1] ||
        !row.valid ||
        !row.enforced ||
        row.deferrable ||
        row.deferred ||
        row.no_inherit !== (row.kind !== 'c')
      );
    }) ||
    new Set(constraints.rows.map((row) => row.name)).size !==
      Object.keys(expectedConstraints).length
  )
    throw incompatible();

  const key = (table: string, column: string) =>
    sql<{
      number: number;
    }>`select attnum::integer as number from pg_catalog.pg_attribute
      where attrelid = ${`public.${table}`}::regclass and attname = ${column}`.execute(
      db,
    );
  const assetIdKey = (await key('asset_metadata', 'asset_id')).rows[0]?.number;
  const ownerIdKey = (await key('asset', 'id')).rows[0]?.number;
  for (const row of constraints.rows) {
    if (row.kind === 'p') {
      if (row.keys.length !== 1 || row.keys[0] !== assetIdKey)
        throw incompatible();
    } else if (row.kind === 'f') {
      if (
        row.referenced !== 'asset' ||
        row.match_type !== 's' ||
        row.delete_type !== 'c' ||
        row.update_type !== 'a' ||
        row.keys.length !== 1 ||
        row.keys[0] !== assetIdKey ||
        row.foreign_keys.length !== 1 ||
        row.foreign_keys[0] !== ownerIdKey
      )
        throw incompatible();
    } else if (row.kind !== 'c') throw incompatible();
  }

  const triggers = await sql<{
    relation: string;
    function_name: string;
    event_type: number;
    valid: boolean;
  }>`select c.relname as relation, p.proname as function_name,
      t.tgtype::integer as event_type,
      t.tgisinternal and t.tgenabled = 'O' and not t.tgdeferrable
        and not t.tginitdeferred and t.tgparentid = 0 and t.tgqual is null
        and p.prokind = 'f' and pn.nspname = 'pg_catalog'
        and cn.nspname = 'public' as valid
    from pg_catalog.pg_constraint k
      join pg_catalog.pg_trigger t on t.tgconstraint = k.oid
      join pg_catalog.pg_class c on c.oid = t.tgrelid
      join pg_catalog.pg_namespace cn on cn.oid = c.relnamespace
      join pg_catalog.pg_proc p on p.oid = t.tgfoid
      join pg_catalog.pg_namespace pn on pn.oid = p.pronamespace
    where k.conrelid = 'public.asset_metadata'::regclass
      and k.conname = 'asset_metadata_asset_id_fkey' and k.contype = 'f'`.execute(
    db,
  );
  const expectedTriggers = [
    ['asset', 'RI_FKey_cascade_del', 9], // referenced DELETE
    ['asset', 'RI_FKey_noaction_upd', 17], // referenced UPDATE
    ['asset_metadata', 'RI_FKey_check_ins', 5], // referencing INSERT
    ['asset_metadata', 'RI_FKey_check_upd', 17], // referencing UPDATE
  ];
  if (
    triggers.rows.length !== expectedTriggers.length ||
    triggers.rows.some(
      (trigger) =>
        !trigger.valid ||
        !expectedTriggers.some(
          ([relation, functionName, eventType]) =>
            trigger.relation === relation &&
            trigger.function_name === functionName &&
            trigger.event_type === eventType,
        ),
    ) ||
    new Set(
      triggers.rows.map(
        (trigger) =>
          `${trigger.relation}:${trigger.function_name}:${trigger.event_type}`,
      ),
    ).size !== expectedTriggers.length
  )
    throw incompatible();

  const indexes = await sql<{
    name: string;
    definition: string;
    valid: boolean;
    primary: boolean;
    unique: boolean;
  }>`select c.relname as name,
      pg_catalog.pg_get_indexdef(c.oid) as definition,
      i.indisvalid and i.indisready and c.relpersistence = 'p' as valid,
      i.indisprimary as primary, i.indisunique as unique
    from pg_catalog.pg_index i join pg_catalog.pg_class c on c.oid = i.indexrelid
    where i.indrelid = 'public.asset_metadata'::regclass`.execute(db);
  const expectedIndexes: Record<string, [string, boolean, boolean]> = {
    asset_metadata_pkey: [
      'CREATE UNIQUE INDEX asset_metadata_pkey ON public.asset_metadata USING btree (asset_id)',
      true,
      true,
    ],
    asset_metadata_pending_status_updated_at_idx: [
      "CREATE INDEX asset_metadata_pending_status_updated_at_idx ON public.asset_metadata USING btree (status, updated_at) WHERE (status = 'pending'::text)",
      false,
      false,
    ],
  };
  if (
    indexes.rows.length !== Object.keys(expectedIndexes).length ||
    indexes.rows.some((row) => {
      const expectedIndex = expectedIndexes[row.name];
      return (
        !expectedIndex ||
        row.definition !== expectedIndex[0] ||
        row.primary !== expectedIndex[1] ||
        row.unique !== expectedIndex[2] ||
        !row.valid
      );
    })
  )
    throw incompatible();
}
