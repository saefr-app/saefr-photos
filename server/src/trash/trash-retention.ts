export const DEFAULT_TRASH_RETENTION_DAYS = 30;
export const MIN_TRASH_RETENTION_DAYS = 0;
export const MAX_TRASH_RETENTION_DAYS = 3650;

export interface TrashRetentionSettings {
  /** Effective number of days; 0 means automatic expiry is disabled. */
  trashRetentionDays: number;
  /** Deployment-wide default used when an account has no override. */
  trashRetentionDefaultDays: number;
  /** Per-account override; null inherits the deployment default. */
  trashRetentionOverrideDays: number | null;
}

export function validTrashRetentionDays(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= MIN_TRASH_RETENTION_DAYS &&
    value <= MAX_TRASH_RETENTION_DAYS
  );
}

/**
 * Strict parser for SAEFR_TRASH_RETENTION_DAYS. Undefined uses the 30-day
 * default; zero disables automatic expiry. Returns null for invalid input.
 */
export function parseTrashRetentionDaysEnv(
  value: string | undefined,
): number | null {
  if (value === undefined) return DEFAULT_TRASH_RETENTION_DAYS;
  if (!/^[0-9]+$/.test(value)) return null;
  const parsed = Number(value);
  return validTrashRetentionDays(parsed) ? parsed : null;
}

export function effectiveTrashRetentionDays(
  override: number | null | undefined,
  defaultDays: number,
): number {
  return override === null || override === undefined ? defaultDays : override;
}

export function trashRetentionSettings(
  override: number | null | undefined,
  defaultDays: number,
): TrashRetentionSettings {
  const safeOverride =
    override !== null && override !== undefined &&
    validTrashRetentionDays(override)
      ? override
      : null;
  return {
    trashRetentionDays: effectiveTrashRetentionDays(safeOverride, defaultDays),
    trashRetentionDefaultDays: defaultDays,
    trashRetentionOverrideDays: safeOverride,
  };
}
