import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { buildJpeg } from '../../test/fixtures/exif-image-fixtures.js';
import { ExifMetadataExtractor } from './exif-metadata.extractor.js';

vi.mock('exifreader', () => ({
  default: {
    load: () => {
      throw new Error('raw parser message with /secret/path');
    },
  },
}));

const NOW = Date.UTC(2030, 0, 1, 0, 0, 0);
const extractor = new ExifMetadataExtractor(() => NOW);

describe('ExifMetadataExtractor parser failure mapping', () => {
  let root: string | undefined;

  afterEach(async () => {
    if (root !== undefined) {
      await rm(root, { recursive: true, force: true });
      root = undefined;
    }
  });

  it('maps a parser throw to a short MALFORMED_METADATA code', () => {
    const result = extractor.extractFromBuffer(
      buildJpeg({ exif: { make: 'Canon' } }),
    );
    expect(result).toEqual({
      ok: false,
      errorCode: 'MALFORMED_METADATA',
    });
    if (!result.ok) {
      expect(result.errorCode.length).toBeLessThanOrEqual(64);
      expect(result.errorCode).not.toContain('secret');
    }
  });

  it('keeps the Phase 3 fast path fail-safe when the parser throws', () => {
    expect(
      extractor.extractTakenAtFromBuffer(
        buildJpeg({ exif: { dateTimeOriginal: '2023:08:14 18:30:05' } }),
      ),
    ).toEqual({ takenAt: null, timezoneOffset: null });
  });

  it('maps a parser throw during file extraction to MALFORMED_METADATA', async () => {
    root = await mkdtemp(join(tmpdir(), 'saefr-metadata-malformed-'));
    const path = join(root, 'photo.jpg');
    await writeFile(path, buildJpeg({ exif: { make: 'Canon' } }));
    expect(await extractor.extractFromFile(path)).toEqual({
      ok: false,
      errorCode: 'MALFORMED_METADATA',
    });
  });
});
