/**
 * Versioned BullMQ contract for background EXIF extraction.
 *
 * Job IDs are derived from the asset UUID only. BullMQ v5 rejects custom job
 * IDs containing `:` (the key separator), so the prefix uses a hyphen.
 */

export const METADATA_QUEUE_NAME = 'metadata-extraction';
export const METADATA_JOB_NAME = 'metadata.extract.v1';

const ASSET_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface MetadataJob {
  version: 1;
  assetId: string;
}

export function isMetadataAssetId(value: unknown): value is string {
  return typeof value === 'string' && ASSET_ID.test(value);
}

export function metadataJobId(assetId: string): string {
  if (!isMetadataAssetId(assetId)) throw new Error('Invalid metadata asset ID');
  return `metadata-${assetId.toLowerCase()}`;
}

export function metadataJob(assetId: string): MetadataJob {
  if (!isMetadataAssetId(assetId)) throw new Error('Invalid metadata asset ID');
  return { version: 1, assetId: assetId.toLowerCase() };
}

export function parseMetadataJob(value: unknown): MetadataJob {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    throw new Error('Invalid metadata job');
  const record = value as Record<string, unknown>;
  if (
    Object.keys(record).length !== 2 ||
    record.version !== 1 ||
    !isMetadataAssetId(record.assetId)
  )
    throw new Error('Invalid metadata job');
  return { version: 1, assetId: record.assetId.toLowerCase() };
}
