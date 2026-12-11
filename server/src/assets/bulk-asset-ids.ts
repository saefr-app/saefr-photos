import { BadRequestException } from '@nestjs/common';

import { isCanonicalUuid } from './asset-lifecycle-contract.js';

/** Maximum number of distinct asset IDs accepted by one bulk mutation. */
export const MAX_BULK_ASSET_IDS = 200;

export interface BulkAssetIdsBody {
  ids: string[];
}

/**
 * Validate the JSON body shared by the bulk lifecycle routes. The browser
 * sends 1–200 canonical UUIDs; duplicates are collapsed while preserving the
 * caller's order so responses are deterministic.
 */
export function parseBulkAssetIds(body: unknown): string[] {
  if (typeof body !== 'object' || body === null || Array.isArray(body))
    throw new BadRequestException('Invalid request');

  const ids = (body as { ids?: unknown }).ids;
  if (!Array.isArray(ids) || ids.length === 0)
    throw new BadRequestException('Invalid request');

  if (ids.length > MAX_BULK_ASSET_IDS)
    throw new BadRequestException('Invalid request');

  const unique: string[] = [];
  const seen = new Set<string>();

  for (const id of ids) {
    if (typeof id !== 'string' || !isCanonicalUuid(id))
      throw new BadRequestException('Invalid request');
    if (seen.has(id)) continue;
    seen.add(id);
    unique.push(id);
  }

  return unique;
}
