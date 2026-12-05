/**
 * Sanitized metadata produced by {@link ExifMetadataExtractor}. Every field
 * maps 1-to-1 to a nullable column added by the M14 asset-metadata migration.
 *
 * A `null` means "the source did not provide a trustworthy value", not "the
 * extraction failed". Missing EXIF is a normal, successful outcome.
 */
export interface ExtractedAssetMetadata {
  takenAt: Date | null;
  timezoneOffset: string | null;
  orientation: number | null;
  /** Stored image dimensions before applying orientation, or both null. */
  exifWidth: number | null;
  exifHeight: number | null;
  cameraMake: string | null;
  cameraModel: string | null;
  lensModel: string | null;
  fNumber: number | null;
  exposureTime: string | null;
  iso: number | null;
  focalLength: number | null;
  flash: boolean | null;
  latitude: number | null;
  longitude: number | null;
  altitude: number | null;
}

/**
 * Short, path-free error codes suitable for the bounded `error_code` column.
 * Raw parser exceptions and filesystem paths must never leave this module.
 */
export type MetadataErrorCode =
  | 'FILE_READ_ERROR'
  | 'MALFORMED_METADATA'
  | 'UNSUPPORTED_FORMAT';

export type MetadataExtractionResult =
  | { ok: true; metadata: ExtractedAssetMetadata }
  | { ok: false; errorCode: MetadataErrorCode };

export interface ExtractedTakenAt {
  takenAt: Date | null;
  timezoneOffset: string | null;
}

export interface ExtractFromFileOptions {
  /**
   * Bytes read in the first pass. Defaults to 128 KiB and is clamped to the
   * 512 KiB hard cap used for the single fallback read.
   */
  maxReadBytes?: number;
}

/** Minimal shape of an ExifReader tag after `expanded: true`. */
export interface ParsedTag {
  value?: unknown;
  description?: unknown;
  computed?: unknown;
}

export type ParsedTagRecord = Record<string, ParsedTag | string | undefined>;

/**
 * The subset of ExifReader's expanded output this extractor consumes. It is
 * intentionally structural so tests can exercise sanitizers without pulling
 * in ExifReader's full type surface.
 */
export interface ParsedMetadataTags {
  exif?: ParsedTagRecord;
  gps?: {
    Latitude?: unknown;
    Longitude?: unknown;
    Altitude?: unknown;
  };
  file?: ParsedTagRecord;
  png?: ParsedTagRecord;
  pngFile?: ParsedTagRecord;
  pngText?: ParsedTagRecord;
  riff?: ParsedTagRecord;
  xmp?: ParsedTagRecord;
}

export type ImageFormat = 'jpeg' | 'png' | 'webp';
