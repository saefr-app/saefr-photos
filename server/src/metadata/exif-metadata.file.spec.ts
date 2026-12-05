import {
  mkdir,
  mkdtemp,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { buildJpeg } from '../../test/fixtures/exif-image-fixtures.js';
import { ExifMetadataExtractor } from './exif-metadata.extractor.js';

const NOW = Date.UTC(2030, 0, 1, 0, 0, 0);
const extractor = new ExifMetadataExtractor(() => NOW);

describe('ExifMetadataExtractor bounded file reads', () => {
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'saefr-metadata-'));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('returns FILE_READ_ERROR for a missing path without leaking the path', async () => {
    const path = join(root, 'missing.jpg');
    const result = await extractor.extractFromFile(path);
    expect(result).toEqual({ ok: false, errorCode: 'FILE_READ_ERROR' });
    if (!result.ok) {
      expect(result.errorCode.length).toBeLessThanOrEqual(64);
      expect(result.errorCode).not.toContain(root);
    }
  });

  it('rejects directories and symlinks with FILE_READ_ERROR', async () => {
    const directory = join(root, 'directory.jpg');
    await mkdir(directory);
    expect(await extractor.extractFromFile(directory)).toEqual({
      ok: false,
      errorCode: 'FILE_READ_ERROR',
    });

    const target = join(root, 'target.jpg');
    const link = join(root, 'link.jpg');
    await writeFile(target, buildJpeg({ exif: { make: 'Canon' } }));
    await symlink(target, link);
    expect(await extractor.extractFromFile(link)).toEqual({
      ok: false,
      errorCode: 'FILE_READ_ERROR',
    });
  });

  it('returns UNSUPPORTED_FORMAT for a non-image file', async () => {
    const path = join(root, 'notes.txt');
    await writeFile(path, 'not an image');
    expect(await extractor.extractFromFile(path)).toEqual({
      ok: false,
      errorCode: 'UNSUPPORTED_FORMAT',
    });
  });

  it('succeeds on a 2 MiB file with a valid EXIF header at the start', async () => {
    const path = join(root, 'large.jpg');
    await writeFile(
      path,
      buildJpeg({
        exif: {
          make: 'Canon',
          dateTimeOriginal: '2023:08:14 18:30:05',
          offsetTimeOriginal: '+05:30',
        },
        trailingZeros: 2 * 1024 * 1024,
      }),
    );

    const result = await extractor.extractFromFile(path);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.metadata.cameraMake).toBe('Canon');
    expect(result.metadata.takenAt?.toISOString()).toBe(
      '2023-08-14T13:00:05.000Z',
    );
  });

  it('performs one fallback read when EXIF begins beyond the 128 KiB prefix', async () => {
    const path = join(root, 'fallback.jpg');
    await writeFile(
      path,
      buildJpeg({
        paddingBeforeExif: 200 * 1024,
        exif: {
          make: 'Canon',
          dateTimeOriginal: '2023:08:14 18:30:05',
          offsetTimeOriginal: '+05:30',
        },
      }),
    );

    const result = await extractor.extractFromFile(path);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.metadata.cameraMake).toBe('Canon');
    expect(result.metadata.takenAt?.toISOString()).toBe(
      '2023-08-14T13:00:05.000Z',
    );
  });

  it('finds a JPEG frame past the first prefix even when EXIF was already read', async () => {
    const original = await sharp({
      create: { width: 320, height: 180, channels: 3, background: '#336699' },
    })
      .jpeg()
      .toBuffer();
    const exif = buildJpeg({ exif: { orientation: 6 } });
    const padding = buildJpeg({ paddingBeforeExif: 200 * 1024 });
    const path = join(root, 'late-frame.jpg');
    await writeFile(
      path,
      Buffer.concat([
        exif.subarray(0, -2),
        padding.subarray(padding.indexOf(Buffer.from([0xff, 0xe2])), -2),
        original.subarray(2),
      ]),
    );

    const result = await extractor.extractFromFile(path);
    expect(result).toMatchObject({
      ok: true,
      metadata: { exifWidth: 320, exifHeight: 180, orientation: 6 },
    });
  });

  it('does not read beyond the 512 KiB hard cap to find EXIF at 600 KiB', async () => {
    const path = join(root, 'beyond-cap.jpg');
    await writeFile(
      path,
      buildJpeg({
        paddingBeforeExif: 600 * 1024,
        exif: {
          make: 'Canon',
          dateTimeOriginal: '2023:08:14 18:30:05',
        },
      }),
    );

    const result = await extractor.extractFromFile(path);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.metadata.cameraMake).toBeNull();
    expect(result.metadata.takenAt).toBeNull();
  });
});
