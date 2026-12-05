import { constants } from 'node:fs';
import { open, type FileHandle } from 'node:fs/promises';

import { Inject, Injectable } from '@nestjs/common';
import ExifReader from 'exifreader';

import {
  normalizeTimezoneOffset,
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
import type {
  ExtractedAssetMetadata,
  ExtractedTakenAt,
  ExtractFromFileOptions,
  ImageFormat,
  MetadataExtractionResult,
  ParsedMetadataTags,
} from './exif-metadata.types.js';

export const METADATA_CLOCK = Symbol('METADATA_CLOCK');

const DEFAULT_READ_BYTES = 128 * 1024;
/** Upper bound reused by the non-fatal upload capture-time fast path. */
export const MAX_METADATA_READ_BYTES = 512 * 1024;
const HARD_READ_BYTES = MAX_METADATA_READ_BYTES;
const READ_FLAGS = constants.O_RDONLY | constants.O_NOFOLLOW;

const LOAD_OPTIONS = {
  expanded: true,
  async: false,
  includeTags: {
    exif: true,
    gps: true,
    file: true,
    png: true,
    riff: true,
    xmp: true,
  },
} as const;

function asciiAt(
  buffer: Uint8Array,
  offset: number,
  text: string,
): boolean {
  if (offset < 0 || offset + text.length > buffer.length) return false;
  for (let index = 0; index < text.length; index += 1) {
    if (buffer[offset + index] !== text.charCodeAt(index)) return false;
  }
  return true;
}

function readUint32BE(buffer: Uint8Array, offset: number): number {
  return (
    ((buffer[offset] << 24) |
      (buffer[offset + 1] << 16) |
      (buffer[offset + 2] << 8) |
      buffer[offset + 3]) >>>
    0
  );
}

function readUint32LE(buffer: Uint8Array, offset: number): number {
  return (
    (buffer[offset] |
      (buffer[offset + 1] << 8) |
      (buffer[offset + 2] << 16) |
      (buffer[offset + 3] << 24)) >>>
    0
  );
}

export function detectImageFormat(buffer: Uint8Array): ImageFormat | null {
  if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xd8) {
    return 'jpeg';
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'png';
  }
  if (
    buffer.length >= 12 &&
    asciiAt(buffer, 0, 'RIFF') &&
    asciiAt(buffer, 8, 'WEBP')
  ) {
    return 'webp';
  }
  return null;
}

type PixelDimensions = { width: number; height: number };

/**
 * ExifReader exposes VP8X canvas dimensions but does not decode dimensions
 * from the simple VP8 or VP8L bitstream. In those files the image is the first
 * RIFF chunk. Only its fixed-size header must fit in the bounded prefix.
 */
function readSimpleWebpDimensions(buffer: Uint8Array): PixelDimensions | null {
  if (buffer.length < 20) return null;
  const chunkSize = readUint32LE(buffer, 16);
  const chunkEnd = 20 + chunkSize + (chunkSize % 2);
  if (chunkEnd > 8 + readUint32LE(buffer, 4)) return null;

  if (asciiAt(buffer, 12, 'VP8 ') && chunkSize >= 10 && buffer.length >= 30) {
    // A WebP image starts with a VP8 key frame and its three-byte start code.
    if (
      (buffer[20] & 1) !== 0 ||
      buffer[23] !== 0x9d ||
      buffer[24] !== 0x01 ||
      buffer[25] !== 0x2a
    )
      return null;
    const width = (buffer[26] | (buffer[27] << 8)) & 0x3fff;
    const height = (buffer[28] | (buffer[29] << 8)) & 0x3fff;
    return width > 0 && height > 0 ? { width, height } : null;
  }

  if (asciiAt(buffer, 12, 'VP8L') && chunkSize >= 5 && buffer.length >= 25) {
    if (buffer[20] !== 0x2f) return null;
    const packed = readUint32LE(buffer, 21);
    if (packed >>> 29 !== 0) return null; // The VP8L version must be zero.
    return {
      width: (packed & 0x3fff) + 1,
      height: ((packed >>> 14) & 0x3fff) + 1,
    };
  }
  return null;
}

function readStoredDimensions(
  tags: ParsedMetadataTags,
  buffer: Uint8Array,
  format: ImageFormat,
): PixelDimensions | null {
  // The encoded frame/canvas is authoritative. EXIF/XMP dimension tags may
  // describe a prior edit or an already rotated image, so never use them
  // to supply either axis of a missing pair.
  const group =
    format === 'jpeg'
      ? tags.file
      : format === 'png'
        ? (tags.pngFile ?? tags.png)
        : tags.riff;
  const width = sanitizePositiveInteger(
    group?.[format === 'webp' ? 'ImageWidth' : 'Image Width'],
  );
  const height = sanitizePositiveInteger(
    group?.[format === 'webp' ? 'ImageHeight' : 'Image Height'],
  );
  if (width !== null && height !== null) return { width, height };
  return format === 'webp' ? readSimpleWebpDimensions(buffer) : null;
}

/**
 * Detects whether the first prefix could have missed a dimension or metadata
 * header. For JPEG, keep scanning through APP1 because SOF can follow it.
 * A prefix that reaches the image-header terminator is not read again.
 */
function needsFallbackRead(
  buffer: Uint8Array,
  format: ImageFormat,
  fileSize: number,
): boolean {
  if (fileSize <= buffer.length) return false;
  if (format === 'jpeg') return jpegNeedsMore(buffer, fileSize);
  if (format === 'png') return pngNeedsMore(buffer, fileSize);
  return webpNeedsMore(buffer, fileSize);
}

function jpegNeedsMore(buffer: Uint8Array, fileSize: number): boolean {
  let offset = 2;
  while (offset + 2 <= buffer.length) {
    if (buffer[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    let markerOffset = offset;
    while (markerOffset < buffer.length && buffer[markerOffset] === 0xff) {
      markerOffset += 1;
    }
    if (markerOffset >= buffer.length) return true;
    const marker = buffer[markerOffset];
    const afterMarker = markerOffset + 1;
    if (
      marker === 0xd8 ||
      marker === 0xd9 ||
      marker === 0x01 ||
      (marker >= 0xd0 && marker <= 0xd7)
    ) {
      if (marker === 0xd9) return false;
      offset = afterMarker;
      continue;
    }
    if (afterMarker + 2 > buffer.length) return true;
    const length = (buffer[afterMarker] << 8) | buffer[afterMarker + 1];
    if (length < 2) return true;
    const segmentEnd = afterMarker + length;
    if (marker === 0xda) return false;
    if (segmentEnd > buffer.length) return true;
    offset = segmentEnd;
  }
  return fileSize > buffer.length;
}

function pngNeedsMore(buffer: Uint8Array, fileSize: number): boolean {
  let offset = 8;
  while (offset + 8 <= buffer.length) {
    const length = readUint32BE(buffer, offset);
    const chunkEnd = offset + 12 + length;
    if (asciiAt(buffer, offset + 4, 'eXIf')) return chunkEnd > buffer.length;
    if (
      asciiAt(buffer, offset + 4, 'iTXt') &&
      asciiAt(buffer, offset + 8, 'XML:com.adobe.xmp\0')
    ) {
      return chunkEnd > buffer.length;
    }
    if (asciiAt(buffer, offset + 4, 'IEND')) return false;
    if (chunkEnd > buffer.length) return true;
    offset = chunkEnd;
  }
  return fileSize > buffer.length;
}

function webpNeedsMore(buffer: Uint8Array, fileSize: number): boolean {
  const riffEnd = Math.min(fileSize, 8 + readUint32LE(buffer, 4));
  let offset = 12;
  while (offset + 8 <= buffer.length) {
    const chunkSize = readUint32LE(buffer, offset + 4);
    const chunkEnd = offset + 8 + chunkSize + (chunkSize % 2);
    if (
      asciiAt(buffer, offset, 'EXIF') ||
      asciiAt(buffer, offset, 'XMP ')
    ) {
      return chunkEnd > buffer.length;
    }
    if (chunkEnd > buffer.length) return true;
    offset = chunkEnd;
    if (offset >= riffEnd) return false;
  }
  return fileSize > buffer.length;
}

function normalizeReadLimit(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) {
    return DEFAULT_READ_BYTES;
  }
  return Math.min(Math.max(Math.trunc(value), 1), HARD_READ_BYTES);
}

async function readAtMost(
  handle: FileHandle,
  length: number,
): Promise<Buffer> {
  const buffer = Buffer.allocUnsafe(length);
  let total = 0;
  while (total < length) {
    const { bytesRead } = await handle.read(
      buffer,
      total,
      length - total,
      total,
    );
    if (bytesRead === 0) break;
    total += bytesRead;
  }
  return buffer.subarray(0, total);
}

/**
 * Pure, fail-safe EXIF/PNG/WebP metadata extraction.
 *
 * The extractor never throws for untrusted media: `extractFromBuffer` and
 * `extractFromFile` return a discriminated result with a short, path-free
 * error code. Valid images without EXIF are a success and still report stored pixel
 * dimensions when the image header provides them.
 */
@Injectable()
export class ExifMetadataExtractor {
  constructor(
    @Inject(METADATA_CLOCK)
    private readonly now: () => number = () => Date.now(),
  ) {}

  extractFromBuffer(
    buffer: Uint8Array | Buffer,
  ): MetadataExtractionResult {
    if (!(buffer instanceof Uint8Array) || buffer.length === 0) {
      return { ok: false, errorCode: 'UNSUPPORTED_FORMAT' };
    }
    const format = detectImageFormat(buffer);
    if (format === null) {
      return { ok: false, errorCode: 'UNSUPPORTED_FORMAT' };
    }
    return this.parseBuffer(buffer, format);
  }

  /**
   * Reads a bounded prefix, with at most one fallback read up to 512 KiB when
   * the format indicates metadata could begin beyond the first prefix. The
   * file is opened with `O_NOFOLLOW`; symlinks and non-regular files fail
   * safely with `FILE_READ_ERROR`.
   */
  async extractFromFile(
    filePath: string,
    options: ExtractFromFileOptions = {},
  ): Promise<MetadataExtractionResult> {
    let handle: FileHandle | undefined;
    try {
      handle = await open(filePath, READ_FLAGS);
      const stat = await handle.stat();
      if (!stat.isFile()) {
        return { ok: false, errorCode: 'FILE_READ_ERROR' };
      }

      const initialLimit = normalizeReadLimit(options.maxReadBytes);
      let buffer = await readAtMost(handle, Math.min(initialLimit, stat.size));
      const format = detectImageFormat(buffer);
      if (format === null) {
        return { ok: false, errorCode: 'UNSUPPORTED_FORMAT' };
      }

      if (needsFallbackRead(buffer, format, stat.size)) {
        const fallbackLimit = Math.min(HARD_READ_BYTES, stat.size);
        if (fallbackLimit > buffer.length) {
          buffer = await readAtMost(handle, fallbackLimit);
        }
      }
      return this.parseBuffer(buffer, format);
    } catch {
      return { ok: false, errorCode: 'FILE_READ_ERROR' };
    } finally {
      if (handle !== undefined) {
        await handle.close().catch(() => undefined);
      }
    }
  }

  /**
   * Phase 3 fast path. Reuses the exact timestamp sanitizer so a worker can
   * update `asset.taken_at` without duplicating parsing or timezone rules.
   */
  extractTakenAtFromBuffer(
    buffer: Uint8Array | Buffer,
  ): ExtractedTakenAt {
    if (!(buffer instanceof Uint8Array) || buffer.length === 0) {
      return { takenAt: null, timezoneOffset: null };
    }
    if (detectImageFormat(buffer) === null) {
      return { takenAt: null, timezoneOffset: null };
    }
    try {
      const tags = ExifReader.load(
        buffer,
        LOAD_OPTIONS,
      ) as unknown as ParsedMetadataTags;
      return sanitizeTakenAt(tags, this.now);
    } catch {
      return { takenAt: null, timezoneOffset: null };
    }
  }

  private parseBuffer(
    buffer: Uint8Array,
    format: ImageFormat,
  ): MetadataExtractionResult {
    try {
      const tags = ExifReader.load(
        buffer,
        LOAD_OPTIONS,
      ) as unknown as ParsedMetadataTags;
      return {
        ok: true,
        metadata: this.buildMetadata(
          tags,
          readStoredDimensions(tags, buffer, format),
        ),
      };
    } catch {
      return { ok: false, errorCode: 'MALFORMED_METADATA' };
    }
  }

  private buildMetadata(
    tags: ParsedMetadataTags,
    dimensions: PixelDimensions | null,
  ): ExtractedAssetMetadata {
    const exif = tags.exif ?? {};
    const xmp = tags.xmp ?? {};
    const takenAt = sanitizeTakenAt(tags, this.now);
    const gps = sanitizeGps(tags);
    return {
      takenAt: takenAt.takenAt,
      timezoneOffset: takenAt.timezoneOffset,
      orientation: sanitizeOrientation(exif.Orientation ?? xmp.Orientation),
      exifWidth: dimensions?.width ?? null,
      exifHeight: dimensions?.height ?? null,
      cameraMake: sanitizeText(exif.Make ?? xmp.Make),
      cameraModel: sanitizeText(exif.Model ?? xmp.Model),
      lensModel: sanitizeText(exif.LensModel ?? xmp.LensModel),
      fNumber: sanitizePositiveNumber(exif.FNumber ?? xmp.FNumber, 1000),
      exposureTime: sanitizeExposureTime(
        exif.ExposureTime ?? xmp.ExposureTime,
      ),
      iso: sanitizeIso(
        exif.ISOSpeedRatings ??
          exif.PhotographicSensitivity ??
          xmp.ISOSpeedRatings,
      ),
      focalLength: sanitizePositiveNumber(
        exif.FocalLength ?? xmp.FocalLength,
      ),
      flash: sanitizeFlash(exif.Flash ?? xmp.Flash),
      latitude: gps.latitude,
      longitude: gps.longitude,
      altitude: gps.altitude,
    };
  }
}

// Keep the normalizer exported through the extractor module for Phase 3 tests
// and callers that need the same offset convention without parsing a file.
export { normalizeTimezoneOffset };
