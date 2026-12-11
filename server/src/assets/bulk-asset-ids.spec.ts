import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';

import { MAX_BULK_ASSET_IDS, parseBulkAssetIds } from './bulk-asset-ids.js';

const first = '550e8400-e29b-41d4-a716-446655440000';
const second = '6ba7b810-9dad-41d1-80b4-00c04fd430c8';

function id(index: number): string {
  return `00000000-0000-4000-8000-${index.toString(16).padStart(12, '0')}`;
}

describe('parseBulkAssetIds', () => {
  it('accepts a non-empty list of canonical UUIDs', () => {
    expect(parseBulkAssetIds({ ids: [first, second] })).toEqual([
      first,
      second,
    ]);
  });

  it('collapses duplicates without reordering the caller list', () => {
    expect(parseBulkAssetIds({ ids: [second, first, second] })).toEqual([
      second,
      first,
    ]);
  });

  it.each([
    ['missing body', undefined],
    ['null body', null],
    ['array body', [first]],
    ['missing ids', {}],
    ['non-array ids', { ids: first }],
    ['empty ids', { ids: [] }],
    ['non-string id', { ids: [42] }],
    ['malformed UUID', { ids: ['not-a-uuid'] }],
    ['uppercase UUID', { ids: ['550E8400-E29B-41D4-A716-446655440000'] }],
    ['uuid version 9', { ids: ['550e8400-e29b-91d4-a716-446655440000'] }],
  ])('rejects %s with a safe 400', (_label, body) => {
    expect(() => parseBulkAssetIds(body)).toThrow(BadRequestException);
  });

  it('rejects more than the maximum number of IDs', () => {
    const ids = Array.from({ length: MAX_BULK_ASSET_IDS + 1 }, (_, index) =>
      id(index + 1),
    );
    expect(() => parseBulkAssetIds({ ids })).toThrow(BadRequestException);
  });

  it('accepts exactly the maximum number of IDs', () => {
    const ids = Array.from({ length: MAX_BULK_ASSET_IDS }, (_, index) =>
      id(index + 1),
    );
    expect(parseBulkAssetIds({ ids })).toHaveLength(MAX_BULK_ASSET_IDS);
  });
});
