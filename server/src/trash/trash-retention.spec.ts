import { describe, expect, it } from 'vitest';

import {
  DEFAULT_TRASH_RETENTION_DAYS,
  effectiveTrashRetentionDays,
  parseTrashRetentionDaysEnv,
  trashRetentionSettings,
  validTrashRetentionDays,
} from './trash-retention.js';

describe('trash retention settings', () => {
  it('defaults to 30 days and accepts the inclusive configured range', () => {
    expect(DEFAULT_TRASH_RETENTION_DAYS).toBe(30);
    expect(parseTrashRetentionDaysEnv(undefined)).toBe(30);
    expect(parseTrashRetentionDaysEnv('0')).toBe(0);
    expect(parseTrashRetentionDaysEnv('30')).toBe(30);
    expect(parseTrashRetentionDaysEnv('3650')).toBe(3650);
    expect(validTrashRetentionDays(0)).toBe(true);
    expect(validTrashRetentionDays(3650)).toBe(true);
  });

  it.each([
    '',
    ' 30',
    '30 ',
    '+30',
    '-1',
    '1.5',
    '30days',
    '3651',
    '999999999999999999999',
  ])('rejects malformed or out-of-range env value %j', (value) => {
    expect(parseTrashRetentionDaysEnv(value)).toBeNull();
  });

  it.each([
    -1,
    3651,
    1.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    '30',
    null,
    undefined,
  ])('rejects invalid retention days %j', (value) => {
    expect(validTrashRetentionDays(value)).toBe(false);
  });

  it('distinguishes inherit (null), disabled (0) and explicit overrides', () => {
    expect(effectiveTrashRetentionDays(null, 30)).toBe(30);
    expect(effectiveTrashRetentionDays(undefined, 30)).toBe(30);
    expect(effectiveTrashRetentionDays(0, 30)).toBe(0);
    expect(effectiveTrashRetentionDays(14, 30)).toBe(14);

    expect(trashRetentionSettings(null, 30)).toEqual({
      trashRetentionDays: 30,
      trashRetentionDefaultDays: 30,
      trashRetentionOverrideDays: null,
    });
    expect(trashRetentionSettings(0, 30)).toEqual({
      trashRetentionDays: 0,
      trashRetentionDefaultDays: 30,
      trashRetentionOverrideDays: 0,
    });
    expect(trashRetentionSettings(14, 30)).toEqual({
      trashRetentionDays: 14,
      trashRetentionDefaultDays: 30,
      trashRetentionOverrideDays: 14,
    });
  });

  it('treats invalid persisted overrides as inheriting the default', () => {
    expect(trashRetentionSettings(3651, 30)).toEqual({
      trashRetentionDays: 30,
      trashRetentionDefaultDays: 30,
      trashRetentionOverrideDays: null,
    });
  });
});
