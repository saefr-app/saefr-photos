import sharp, { type Sharp } from 'sharp';
import { describe, expect, it } from 'vitest';

import {
  buildJpeg,
  buildPng,
  buildWebp,
  buildXmp,
} from '../../test/fixtures/exif-image-fixtures.js';
import { resolveDisplayDimensions } from './display-dimensions.js';
import { ExifMetadataExtractor } from './exif-metadata.extractor.js';
import type { ExtractedAssetMetadata } from './exif-metadata.types.js';

const NOW = Date.UTC(2030, 0, 1, 0, 0, 0);
const extractor = new ExifMetadataExtractor(() => NOW);

const EMPTY_METADATA: ExtractedAssetMetadata = {
  takenAt: null,
  timezoneOffset: null,
  orientation: null,
  exifWidth: null,
  exifHeight: null,
  cameraMake: null,
  cameraModel: null,
  lensModel: null,
  fNumber: null,
  exposureTime: null,
  iso: null,
  focalLength: null,
  flash: null,
  latitude: null,
  longitude: null,
  altitude: null,
};

function metadataOf(
  result: ReturnType<ExifMetadataExtractor['extractFromBuffer']>,
): ExtractedAssetMetadata {
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error(result.errorCode);
  return result.metadata;
}

function exifDate(date: Date): string {
  const pad = (value: number): string => String(value).padStart(2, '0');
  return [
    date.getUTCFullYear(),
    pad(date.getUTCMonth() + 1),
    pad(date.getUTCDate()),
  ].join(':') + ` ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`;
}

describe('ExifMetadataExtractor buffer extraction', () => {
  it('extracts JPEG metadata and prefers the frame over conflicting EXIF dimensions', () => {
    const buffer = buildJpeg({
      frame: { width: 6000, height: 4000 },
      exif: {
        make: 'Canon',
        model: 'EOS R5',
        lensModel: 'RF24-70mm F2.8 L IS USM',
        orientation: 6,
        dateTimeOriginal: '2023:08:14 18:30:05',
        offsetTimeOriginal: '+05:30',
        fNumber: [28, 10],
        exposureTime: [1, 250],
        iso: 400,
        focalLength: [24, 1],
        flash: 1,
        pixelXDimension: 4000,
        pixelYDimension: 6000,
        latitude: [
          [12, 1],
          [30, 1],
          [45, 1],
        ],
        latitudeRef: 'S',
        longitude: [
          [77, 1],
          [35, 1],
          [30, 1],
        ],
        longitudeRef: 'W',
        altitude: [500, 1],
        altitudeRef: 1,
      },
    });

    const metadata = metadataOf(extractor.extractFromBuffer(buffer));
    expect(metadata.takenAt?.toISOString()).toBe('2023-08-14T13:00:05.000Z');
    expect(metadata.timezoneOffset).toBe('+05:30');
    expect(metadata.orientation).toBe(6);
    expect(metadata.exifWidth).toBe(6000);
    expect(metadata.exifHeight).toBe(4000);
    expect(metadata.cameraMake).toBe('Canon');
    expect(metadata.cameraModel).toBe('EOS R5');
    expect(metadata.lensModel).toBe('RF24-70mm F2.8 L IS USM');
    expect(metadata.fNumber).toBeCloseTo(2.8, 10);
    expect(metadata.exposureTime).toBe('1/250');
    expect(metadata.iso).toBe(400);
    expect(metadata.focalLength).toBeCloseTo(24, 10);
    expect(metadata.flash).toBe(true);
    expect(metadata.latitude).toBeCloseTo(-12.5125, 10);
    expect(metadata.longitude).toBeCloseTo(-77.59166666666667, 10);
    expect(metadata.altitude).toBeCloseTo(-500, 10);
  });

  it('reports a non-fired flash as false', () => {
    const metadata = metadataOf(
      extractor.extractFromBuffer(
        buildJpeg({ exif: { flash: 0, make: 'Canon' } }),
      ),
    );
    expect(metadata.flash).toBe(false);
  });

  it('extracts PNG eXIf metadata and reads dimensions from IHDR', () => {
    const buffer = buildPng({
      width: 800,
      height: 600,
      exif: {
        make: 'Fujifilm',
        model: 'X-T5',
        orientation: 3,
        dateTimeOriginal: '2024:02:29 23:59:58',
        offsetTimeOriginal: '-04:00',
        exposureTime: [10, 2500],
        fNumber: [56, 10],
        iso: 125,
        focalLength: [33, 1],
        flash: 0,
      },
    });

    const metadata = metadataOf(extractor.extractFromBuffer(buffer));
    expect(metadata.takenAt?.toISOString()).toBe('2024-03-01T03:59:58.000Z');
    expect(metadata.timezoneOffset).toBe('-04:00');
    expect(metadata.cameraMake).toBe('Fujifilm');
    expect(metadata.cameraModel).toBe('X-T5');
    expect(metadata.orientation).toBe(3);
    expect(metadata.exifWidth).toBe(800);
    expect(metadata.exifHeight).toBe(600);
    expect(metadata.exposureTime).toBe('1/250');
    expect(metadata.fNumber).toBeCloseTo(5.6, 10);
    expect(metadata.iso).toBe(125);
    expect(metadata.focalLength).toBeCloseTo(33, 10);
    expect(metadata.flash).toBe(false);
  });

  it('extracts WebP EXIF metadata and VP8X dimensions', () => {
    const buffer = buildWebp({
      width: 1920,
      height: 1080,
      exif: {
        make: 'Sony',
        model: 'ILCE-7M4',
        dateTimeOriginal: '2023:12:31 23:59:59',
        offsetTimeOriginal: '+09:00',
        orientation: 8,
      },
    });

    const metadata = metadataOf(extractor.extractFromBuffer(buffer));
    expect(metadata.takenAt?.toISOString()).toBe('2023-12-31T14:59:59.000Z');
    expect(metadata.timezoneOffset).toBe('+09:00');
    expect(metadata.cameraMake).toBe('Sony');
    expect(metadata.cameraModel).toBe('ILCE-7M4');
    expect(metadata.orientation).toBe(8);
    expect(metadata.exifWidth).toBe(1920);
    expect(metadata.exifHeight).toBe(1080);
  });

  it('parses an ISO-8601 XMP CreateDate when EXIF has no timestamp', () => {
    const xmp = buildXmp({
      'xmp:CreateDate': '2023-08-14T18:30:05+05:30',
      'tiff:Make': 'Sony',
    });
    const metadata = metadataOf(
      extractor.extractFromBuffer(buildPng({ xmp })),
    );
    expect(metadata.takenAt?.toISOString()).toBe('2023-08-14T13:00:05.000Z');
    expect(metadata.timezoneOffset).toBe('+05:30');
    expect(metadata.cameraMake).toBe('Sony');
  });

  it('uses DateTimeDigitized before DateTime and DateTime before ModifyDate', () => {
    const digitized = metadataOf(
      extractor.extractFromBuffer(
        buildJpeg({
          exif: {
            dateTimeDigitized: '2023:08:14 18:30:05',
            offsetTimeDigitized: '+02:00',
            dateTime: '2020:01:01 00:00:00',
            offsetTime: '-05:00',
          },
        }),
      ),
    );
    expect(digitized.takenAt?.toISOString()).toBe(
      '2023-08-14T16:30:05.000Z',
    );
    expect(digitized.timezoneOffset).toBe('+02:00');

    const fallback = metadataOf(
      extractor.extractFromBuffer(
        buildJpeg({
          exif: {
            dateTime: '2023:08:14 18:30:05',
            offsetTime: '-05:00',
          },
        }),
      ),
    );
    expect(fallback.takenAt?.toISOString()).toBe(
      '2023-08-14T23:30:05.000Z',
    );
    expect(fallback.timezoneOffset).toBe('-05:00');
  });

  it('interprets an EXIF timestamp without an offset as UTC deterministically', () => {
    const metadata = metadataOf(
      extractor.extractFromBuffer(
        buildJpeg({
          exif: { dateTimeOriginal: '2023:08:14 18:30:05' },
        }),
      ),
    );
    expect(metadata.takenAt?.toISOString()).toBe(
      '2023-08-14T18:30:05.000Z',
    );
    expect(metadata.timezoneOffset).toBe('Z');
  });

  it('applies SubSecTimeOriginal milliseconds', () => {
    const metadata = metadataOf(
      extractor.extractFromBuffer(
        buildJpeg({
          exif: {
            dateTimeOriginal: '2023:08:14 18:30:05',
            subSecTimeOriginal: '987',
          },
        }),
      ),
    );
    expect(metadata.takenAt?.toISOString()).toBe(
      '2023-08-14T18:30:05.987Z',
    );
  });

  it.each([
    '0000:00:00 00:00:00',
    '2023:02:30 10:00:00',
    '1969:12:31 23:59:59',
    '2999:01:01 00:00:00',
  ])('rejects nonsense or out-of-range timestamp %s without failing extraction', (date) => {
    const metadata = metadataOf(
      extractor.extractFromBuffer(
        buildJpeg({ exif: { make: 'Canon', dateTimeOriginal: date } }),
      ),
    );
    expect(metadata.takenAt).toBeNull();
    expect(metadata.timezoneOffset).toBeNull();
    expect(metadata.cameraMake).toBe('Canon');
  });

  it('rejects a timestamp more than two days ahead of the injected clock', () => {
    const future = new Date(NOW + 3 * 24 * 60 * 60 * 1000);
    const metadata = metadataOf(
      extractor.extractFromBuffer(
        buildJpeg({ exif: { dateTimeOriginal: exifDate(future) } }),
      ),
    );
    expect(metadata.takenAt).toBeNull();
  });

  it('rejects out-of-range, half-pair and zero-denominator GPS values', () => {
    const outOfRange = metadataOf(
      extractor.extractFromBuffer(
        buildJpeg({
          exif: {
            latitude: [
              [95, 1],
              [0, 1],
              [0, 1],
            ],
            latitudeRef: 'N',
            longitude: [
              [190, 1],
              [0, 1],
              [0, 1],
            ],
            longitudeRef: 'W',
          },
        }),
      ),
    );
    expect(outOfRange.latitude).toBeNull();
    expect(outOfRange.longitude).toBeNull();

    const halfPair = metadataOf(
      extractor.extractFromBuffer(
        buildJpeg({
          exif: {
            latitude: [
              [12, 1],
              [30, 1],
              [0, 1],
            ],
            latitudeRef: 'N',
          },
        }),
      ),
    );
    expect(halfPair.latitude).toBeNull();
    expect(halfPair.longitude).toBeNull();

    const zeroDenominator = metadataOf(
      extractor.extractFromBuffer(
        buildJpeg({
          exif: {
            latitude: [
              [1, 0],
              [0, 1],
              [0, 1],
            ],
            latitudeRef: 'N',
            longitude: [
              [1, 1],
              [0, 1],
              [0, 1],
            ],
            longitudeRef: 'E',
            altitude: [1, 0],
          },
        }),
      ),
    );
    expect(zeroDenominator.latitude).toBeNull();
    expect(zeroDenominator.longitude).toBeNull();
    expect(zeroDenominator.altitude).toBeNull();
  });

  it('keeps an explicit valid (0, 0) coordinate but not an absent coordinate', () => {
    const nullIsland = metadataOf(
      extractor.extractFromBuffer(
        buildJpeg({
          exif: {
            latitude: [
              [0, 1],
              [0, 1],
              [0, 1],
            ],
            latitudeRef: 'N',
            longitude: [
              [0, 1],
              [0, 1],
              [0, 1],
            ],
            longitudeRef: 'E',
          },
        }),
      ),
    );
    expect(nullIsland.latitude).toBe(0);
    expect(nullIsland.longitude).toBe(0);

    const absent = metadataOf(
      extractor.extractFromBuffer(buildJpeg({ exif: { make: 'Canon' } })),
    );
    expect(absent.latitude).toBeNull();
    expect(absent.longitude).toBeNull();
  });

  it('strips control characters, collapses whitespace and caps strings at 255 characters', () => {
    const long = 'A'.repeat(400);
    const metadata = metadataOf(
      extractor.extractFromBuffer(
        buildJpeg({
          exif: {
            make: `Canon\u0000\u0001  \tEOS   R5 ${long}`,
            model: `Model\u0007${'B'.repeat(400)}`,
            lensModel: `Lens\u0000${'C'.repeat(300)}`,
          },
        }),
      ),
    );

    expect(metadata.cameraMake).not.toBeNull();
    expect(metadata.cameraMake).toContain('Canon EOS R5');
    expect(metadata.cameraMake?.length).toBeLessThanOrEqual(255);
    expect(metadata.cameraMake).not.toMatch(/\p{Cc}/u);
    expect(metadata.cameraModel?.length).toBe(255);
    expect(metadata.cameraModel).not.toMatch(/\p{Cc}/u);
    expect(metadata.lensModel?.length).toBe(255);
    expect(metadata.lensModel).not.toMatch(/\p{Cc}/u);
  });

  it('turns empty strings into null', () => {
    const metadata = metadataOf(
      extractor.extractFromBuffer(
        buildJpeg({
          exif: { make: '', model: '', lensModel: '' },
        }),
      ),
    );
    expect(metadata.cameraMake).toBeNull();
    expect(metadata.cameraModel).toBeNull();
    expect(metadata.lensModel).toBeNull();
  });

  it.each([0, 9])('rejects orientation %i', (orientation) => {
    const metadata = metadataOf(
      extractor.extractFromBuffer(
        buildJpeg({ exif: { orientation, make: 'Canon' } }),
      ),
    );
    expect(metadata.orientation).toBeNull();
  });

  it.each([
    { format: 'JPEG', encode: (image: Sharp) => image.jpeg() },
    {
      format: 'progressive JPEG',
      encode: (image: Sharp) => image.jpeg({ progressive: true }),
    },
    { format: 'PNG', encode: (image: Sharp) => image.png() },
    {
      format: 'WebP VP8',
      encode: (image: Sharp) => image.webp(),
      chunk: 'VP8 ',
    },
    {
      format: 'WebP VP8L',
      encode: (image: Sharp) => image.webp({ lossless: true }),
      chunk: 'VP8L',
    },
    {
      format: 'WebP VP8X',
      encode: (image: Sharp) => image.ensureAlpha(0.5).webp(),
      chunk: 'VP8X',
    },
  ])(
    'extracts stored dimensions and leaves other fields empty for stripped $format',
    async ({ encode, chunk }) => {
      const buffer = await encode(
        sharp({
          create: {
            width: 321,
            height: 127,
            channels: 3,
            background: '#336699',
          },
        }),
      ).toBuffer();
      if (chunk) {
        expect(buffer.toString('ascii', 12, 16)).toBe(chunk);
        expect(buffer.includes(Buffer.from('EXIF'))).toBe(false);
      }
      expect(metadataOf(extractor.extractFromBuffer(buffer))).toEqual({
        ...EMPTY_METADATA,
        exifWidth: 321,
        exifHeight: 127,
      });
    },
  );

  it.each([false, true])(
    'reads a simple WebP header from a partial buffer (lossless=%s)',
    async (lossless) => {
      const image = await sharp({
        create: { width: 321, height: 127, channels: 3, background: '#336699' },
      })
        .webp({ lossless })
        .toBuffer();
      const headerSize = lossless ? 25 : 30;
      expect(image.length).toBeGreaterThan(headerSize);
      expect(
        metadataOf(extractor.extractFromBuffer(image.subarray(0, headerSize))),
      ).toMatchObject({
        exifWidth: 321,
        exifHeight: 127,
      });
      expect(
        metadataOf(
          extractor.extractFromBuffer(image.subarray(0, headerSize - 1)),
        ),
      ).toMatchObject({
        exifWidth: null,
        exifHeight: null,
      });
    },
  );

  it.each([6, 8])(
    'keeps a real JPEG with orientation %i in stored pixel order',
    async (orientation) => {
      const buffer = await sharp({
        create: { width: 400, height: 300, channels: 3, background: '#336699' },
      })
        .withMetadata({ orientation })
        .jpeg()
        .toBuffer();
      const {
        exifWidth,
        exifHeight,
        orientation: storedOrientation,
      } = metadataOf(extractor.extractFromBuffer(buffer));
      expect({ exifWidth, exifHeight, storedOrientation }).toEqual({
        exifWidth: 400,
        exifHeight: 300,
        storedOrientation: orientation,
      });
      expect(
        resolveDisplayDimensions(exifWidth, exifHeight, storedOrientation),
      ).toEqual({
        width: 300,
        height: 400,
      });
    },
  );

  it('leaves both axes empty when the header has no dimensions even if EXIF supplies them', () => {
    const metadata = metadataOf(
      extractor.extractFromBuffer(
        buildJpeg({
          exif: {
            pixelXDimension: 3000,
            pixelYDimension: 4000,
            orientation: 6,
          },
        }),
      ),
    );
    expect(metadata).toEqual({ ...EMPTY_METADATA, orientation: 6 });
  });

  it('rejects unsupported bytes without throwing', () => {
    expect(extractor.extractFromBuffer(Buffer.from('not an image'))).toEqual({
      ok: false,
      errorCode: 'UNSUPPORTED_FORMAT',
    });
    expect(extractor.extractFromBuffer(Buffer.alloc(0))).toEqual({
      ok: false,
      errorCode: 'UNSUPPORTED_FORMAT',
    });
  });

  it('never throws on corrupt recognized-format bytes and keeps errors path-free', () => {
    const corrupt = Buffer.from([
      0xff, 0xd8, 0xff, 0xe1, 0x00, 0x20, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00,
      0x49, 0x49, 0x2a, 0x00,
    ]);
    expect(() => extractor.extractFromBuffer(corrupt)).not.toThrow();
    const result = extractor.extractFromBuffer(corrupt);
    if (!result.ok) {
      expect(result.errorCode).toBe('MALFORMED_METADATA');
      expect(result.errorCode.length).toBeLessThanOrEqual(64);
    }
  });

  it('exposes the Phase 3 fast path with identical timestamp sanitization', () => {
    const buffer = buildJpeg({
      exif: {
        dateTimeOriginal: '2023:08:14 18:30:05',
        offsetTimeOriginal: '+05:30',
      },
    });
    const full = metadataOf(extractor.extractFromBuffer(buffer));
    expect(extractor.extractTakenAtFromBuffer(buffer)).toEqual({
      takenAt: full.takenAt,
      timezoneOffset: full.timezoneOffset,
    });
    expect(
      extractor.extractTakenAtFromBuffer(Buffer.from('not an image')),
    ).toEqual({ takenAt: null, timezoneOffset: null });
  });
});
