import { describe, expect, it } from 'vitest';

import {
  normalizeTimezoneOffset,
  parseTimestamp,
  sanitizeExposureTime,
  sanitizeFlash,
  sanitizeGps,
  sanitizeIso,
  sanitizeOrientation,
  sanitizePositiveInteger,
  sanitizePositiveNumber,
  sanitizeTakenAt,
  sanitizeText,
} from './exif-metadata.sanitizers.js';
import type { ParsedMetadataTags } from './exif-metadata.types.js';

const NOW = Date.UTC(2030, 0, 1, 0, 0, 0);
const clock = (): number => NOW;

describe('EXIF value sanitizers', () => {
  it.each([
    [[1, 250], '1/250'],
    [[10, 2500], '1/250'],
    [[2, 1], '2'],
    [[5, 10], '0.5'],
    [[1, 60], '1/60'],
    [[1, 3], '1/3'],
    [[3, 10], '0.3'],
  ])('formats exposure rational %j as %s', (value, expected) => {
    expect(sanitizeExposureTime(value)).toBe(expected);
  });

  it('rejects invalid exposure values and overlong strings', () => {
    expect(sanitizeExposureTime([1, 0])).toBeNull();
    expect(sanitizeExposureTime([0, 1])).toBeNull();
    expect(sanitizeExposureTime(Number.NaN)).toBeNull();
    expect(sanitizeExposureTime(Number.POSITIVE_INFINITY)).toBeNull();
    expect(sanitizeExposureTime('1'.repeat(33))).toBeNull();
    expect(sanitizeExposureTime(0.004)).toBe('1/250');
    expect(sanitizeExposureTime(0.5)).toBe('0.5');
  });

  it('strips NUL/control characters, collapses whitespace and caps by code point', () => {
    const result = sanitizeText(`  Canon\u0000\u0001\t  EOS   R5  `);
    expect(result).toBe('Canon EOS R5');
    expect(sanitizeText('   ')).toBeNull();
    expect(sanitizeText('\u0000\u0001')).toBeNull();
    const emoji = sanitizeText('😀'.repeat(300));
    expect(emoji).not.toBeNull();
    expect(Array.from(emoji ?? '')).toHaveLength(255);
  });

  it('accepts only orientation 1..8', () => {
    for (let orientation = 1; orientation <= 8; orientation += 1) {
      expect(sanitizeOrientation(orientation)).toBe(orientation);
    }
    expect(sanitizeOrientation(0)).toBeNull();
    expect(sanitizeOrientation(9)).toBeNull();
    expect(sanitizeOrientation(3.5)).toBeNull();
  });

  it('keeps positive integers inside the PostgreSQL integer range', () => {
    expect(sanitizePositiveInteger(1)).toBe(1);
    expect(sanitizePositiveInteger([6000, 1])).toBe(6000);
    expect(sanitizePositiveInteger(2_147_483_647)).toBe(2_147_483_647);
    expect(sanitizePositiveInteger(0)).toBeNull();
    expect(sanitizePositiveInteger(-1)).toBeNull();
    expect(sanitizePositiveInteger(2_147_483_648)).toBeNull();
    expect(sanitizePositiveInteger([1, 0])).toBeNull();
  });

  it('keeps finite positive numbers within the optional cap', () => {
    expect(sanitizePositiveNumber(2.8, 1000)).toBeCloseTo(2.8);
    expect(sanitizePositiveNumber(1000, 1000)).toBe(1000);
    expect(sanitizePositiveNumber(1000.1, 1000)).toBeNull();
    expect(sanitizePositiveNumber(0)).toBeNull();
    expect(sanitizePositiveNumber(-1)).toBeNull();
    expect(sanitizePositiveNumber(Number.NaN)).toBeNull();
    expect(sanitizePositiveNumber(Number.POSITIVE_INFINITY)).toBeNull();
  });

  it('takes the first positive ISO value from arrays', () => {
    expect(sanitizeIso(400)).toBe(400);
    expect(sanitizeIso([400, 800])).toBe(400);
    expect(sanitizeIso([0, 200])).toBe(200);
    expect(sanitizeIso(0)).toBeNull();
    expect(sanitizeIso(-1)).toBeNull();
  });

  it('derives the flash fired bit safely', () => {
    expect(sanitizeFlash(1)).toBe(true);
    expect(sanitizeFlash(3)).toBe(true);
    expect(sanitizeFlash(0)).toBe(false);
    expect(sanitizeFlash(2)).toBe(false);
    expect(sanitizeFlash(true)).toBe(true);
    expect(sanitizeFlash(false)).toBe(false);
    expect(sanitizeFlash('fired')).toBe(true);
    expect(sanitizeFlash('did not fire')).toBe(false);
    expect(sanitizeFlash('unknown')).toBeNull();
  });
});

describe('timezone and timestamp sanitization', () => {
  it.each([
    ['+05:30', '+05:30'],
    ['-0400', '-04:00'],
    ['Z', 'Z'],
    ['+14:00', '+14:00'],
    ['-14:00', '-14:00'],
    ['+14:30', null],
    ['+15:00', null],
    ['05:30', null],
    ['garbage', null],
  ])('normalizes offset %s to %s', (input, expected) => {
    expect(normalizeTimezoneOffset(input)).toBe(expected);
  });

  it('parses EXIF wall-clock time as UTC when no offset exists', () => {
    const result = parseTimestamp('2023:08:14 18:30:05', undefined, undefined, clock);
    expect(result.takenAt?.toISOString()).toBe('2023-08-14T18:30:05.000Z');
    expect(result.timezoneOffset).toBe('Z');
  });

  it('applies an explicit offset tag and embedded ISO fraction', () => {
    const tagged = parseTimestamp(
      '2023:08:14 18:30:05',
      '+05:30',
      undefined,
      clock,
    );
    expect(tagged.takenAt?.toISOString()).toBe('2023-08-14T13:00:05.000Z');
    expect(tagged.timezoneOffset).toBe('+05:30');

    const embedded = parseTimestamp(
      '2023-08-14T18:30:05.123+05:30',
      undefined,
      undefined,
      clock,
    );
    expect(embedded.takenAt?.toISOString()).toBe('2023-08-14T13:00:05.123Z');
    expect(embedded.timezoneOffset).toBe('+05:30');
  });

  it('rejects invalid calendar dates, pre-1970 values and far-future values', () => {
    expect(
      parseTimestamp('2023:02:30 10:00:00', undefined, undefined, clock).takenAt,
    ).toBeNull();
    expect(
      parseTimestamp('1969:12:31 23:59:59', undefined, undefined, clock).takenAt,
    ).toBeNull();
    expect(
      parseTimestamp('2999:01:01 00:00:00', undefined, undefined, clock).takenAt,
    ).toBeNull();
    expect(
      parseTimestamp('0000:00:00 00:00:00', undefined, undefined, clock).takenAt,
    ).toBeNull();
  });

  it('allows exactly two days ahead and rejects one second later', () => {
    const formatWallClock = (date: Date): string => {
      const pad = (value: number): string => String(value).padStart(2, '0');
      return `${date.getUTCFullYear()}:${pad(date.getUTCMonth() + 1)}:${pad(
        date.getUTCDate(),
      )} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(
        date.getUTCSeconds(),
      )}`;
    };
    const twoDays = new Date(NOW + 2 * 24 * 60 * 60 * 1000);
    expect(
      parseTimestamp(formatWallClock(twoDays), undefined, undefined, clock)
        .takenAt,
    ).not.toBeNull();

    const justOver = new Date(NOW + 2 * 24 * 60 * 60 * 1000 + 1000);
    expect(
      parseTimestamp(formatWallClock(justOver), undefined, undefined, clock)
        .takenAt,
    ).toBeNull();
  });

  it('uses the documented fallback chain', () => {
    const tags: ParsedMetadataTags = {
      exif: {
        DateTimeDigitized: { value: ['2023:08:14 18:30:05'] },
        OffsetTimeDigitized: { value: ['+02:00'] },
      },
    };
    expect(sanitizeTakenAt(tags, clock)).toEqual({
      takenAt: new Date('2023-08-14T16:30:05.000Z'),
      timezoneOffset: '+02:00',
    });

    const fallback: ParsedMetadataTags = {
      exif: {
        DateTime: { value: ['2023:08:14 18:30:05'] },
        OffsetTime: { value: ['-05:00'] },
      },
    };
    expect(sanitizeTakenAt(fallback, clock)).toEqual({
      takenAt: new Date('2023-08-14T23:30:05.000Z'),
      timezoneOffset: '-05:00',
    });
  });

  it('falls through an invalid DateTimeOriginal to a valid DateTimeDigitized', () => {
    const tags: ParsedMetadataTags = {
      exif: {
        DateTimeOriginal: { value: ['2023:02:30 10:00:00'] },
        DateTimeDigitized: { value: ['2023:08:14 18:30:05'] },
      },
    };
    expect(sanitizeTakenAt(tags, clock).takenAt?.toISOString()).toBe(
      '2023-08-14T18:30:05.000Z',
    );
  });
});

describe('GPS sanitization', () => {
  const rawGpsTags: ParsedMetadataTags = {
    exif: {
      GPSLatitude: {
        value: [
          [12, 1],
          [30, 1],
          [45, 1],
        ],
      },
      GPSLatitudeRef: { value: ['S'] },
      GPSLongitude: {
        value: [
          [77, 1],
          [35, 1],
          [30, 1],
        ],
      },
      GPSLongitudeRef: { value: ['W'] },
      GPSAltitude: { value: [500, 1] },
      GPSAltitudeRef: { value: 1 },
    },
  };

  it('handles raw GPS tags when ExifReader did not build the expanded group', () => {
    const gps = sanitizeGps(rawGpsTags);
    expect(gps.latitude).toBeCloseTo(-12.5125, 10);
    expect(gps.longitude).toBeCloseTo(-77.59166666666667, 10);
    expect(gps.altitude).toBeCloseTo(-500, 10);
  });

  it('prefers the expanded signed group when present', () => {
    const gps = sanitizeGps({
      gps: { Latitude: 10, Longitude: 20, Altitude: 30 },
      ...rawGpsTags,
    });
    expect(gps).toEqual({ latitude: 10, longitude: 20, altitude: 30 });
  });

  it('never stores a half pair or an out-of-range coordinate', () => {
    expect(
      sanitizeGps({
        exif: { GPSLatitude: rawGpsTags.exif?.GPSLatitude },
      }),
    ).toEqual({ latitude: null, longitude: null, altitude: null });

    expect(
      sanitizeGps({
        exif: {
          GPSLatitude: {
            value: [
              [95, 1],
              [0, 1],
              [0, 1],
            ],
          },
          GPSLatitudeRef: { value: ['N'] },
          GPSLongitude: {
            value: [
              [190, 1],
              [0, 1],
              [0, 1],
            ],
          },
          GPSLongitudeRef: { value: ['W'] },
        },
      }),
    ).toEqual({ latitude: null, longitude: null, altitude: null });
  });
});
