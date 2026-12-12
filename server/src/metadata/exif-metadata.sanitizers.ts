import type {
  ExtractedTakenAt,
  ParsedMetadataTags,
  ParsedTag,
} from './exif-metadata.types.js';

const MAX_TEXT_LENGTH = 255;
const MAX_EXPOSURE_LENGTH = 32;
const MAX_DB_INTEGER = 2_147_483_647;
const TWO_DAYS_MS = 2 * 24 * 60 * 60 * 1000;
const UNIX_EPOCH_MS = Date.UTC(1970, 0, 1);
const CONTROL_CHARACTERS = /\p{Cc}/gu;

/**
 * Reads a string-ish value out of an ExifReader tag. ASCII tags are exposed as
 * arrays of NUL-separated strings; joining them without a separator preserves
 * the original text before sanitization.
 */
export function readRawText(value: unknown, depth = 0): string | null {
  if (depth > 3) return null;
  if (typeof value === 'string') return value;
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : null;
  }
  if (Array.isArray(value)) {
    const parts = value
      .map((item) => readRawText(item, depth + 1))
      .filter((item): item is string => item !== null);
    return parts.length > 0 ? parts.join('') : null;
  }
  if (typeof value === 'object' && value !== null) {
    const tag = value as ParsedTag;
    if (tag.value !== undefined) {
      const valueText = readRawText(tag.value, depth + 1);
      if (valueText !== null) return valueText;
    }
    if (typeof tag.description === 'string') return tag.description;
    if (tag.computed !== undefined) return readRawText(tag.computed, depth + 1);
  }
  return null;
}

/**
 * Removes NUL/control characters, collapses whitespace, trims, and caps the
 * value by Unicode code point so PostgreSQL `char_length` stays within the
 * schema's 255-character CHECK.
 */
export function sanitizeText(
  value: unknown,
  maxLength = MAX_TEXT_LENGTH,
): string | null {
  const raw = readRawText(value);
  if (raw === null) return null;
  const cleaned = raw
    .replace(CONTROL_CHARACTERS, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length === 0) return null;
  return Array.from(cleaned).slice(0, maxLength).join('');
}

/** Unwraps a tag object to its raw `value` without interpreting it. */
function unwrapValue(value: unknown, depth = 0): unknown {
  if (depth > 3) return undefined;
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    const tag = value as ParsedTag;
    if (tag.value !== undefined) return unwrapValue(tag.value, depth + 1);
  }
  return value;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * Converts numbers, `[numerator, denominator]` rationals and numeric strings
 * to a finite number. Zero denominators, NaN and infinities are rejected.
 */
export function toFiniteNumber(value: unknown, depth = 0): number | null {
  if (depth > 3) return null;
  if (isFiniteNumber(value)) return value;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.length === 0) return null;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  if (Array.isArray(value)) {
    if (value.length === 2 && isFiniteNumber(value[0]) && isFiniteNumber(value[1])) {
      if (value[1] === 0) return null;
      const quotient = value[0] / value[1];
      return Number.isFinite(quotient) ? quotient : null;
    }
    if (value.length === 1) return toFiniteNumber(value[0], depth + 1);
    return null;
  }
  if (typeof value === 'object' && value !== null) {
    const tag = value as ParsedTag;
    if (tag.computed !== undefined) {
      const computed = toFiniteNumber(tag.computed, depth + 1);
      if (computed !== null) return computed;
    }
    if (tag.value !== undefined) return toFiniteNumber(tag.value, depth + 1);
  }
  return null;
}

/** Accepts only an integer in the closed range 1..8. */
export function sanitizeOrientation(value: unknown): number | null {
  const number = toFiniteNumber(value);
  if (number === null || !Number.isInteger(number)) return null;
  return number >= 1 && number <= 8 ? number : null;
}

/** Accepts a positive integer that fits a PostgreSQL `integer` column. */
export function sanitizePositiveInteger(value: unknown): number | null {
  const number = toFiniteNumber(value);
  if (number === null || number <= 0) return null;
  const integer = Math.trunc(number);
  if (integer <= 0 || integer > MAX_DB_INTEGER) return null;
  return integer;
}

/** Accepts a finite, positive number, optionally capped. */
export function sanitizePositiveNumber(
  value: unknown,
  max = Number.MAX_VALUE,
): number | null {
  const number = toFiniteNumber(value);
  if (number === null || number <= 0 || number > max) return null;
  return number;
}

/** ISO speed is a single positive integer; arrays contribute their first one. */
export function sanitizeIso(value: unknown): number | null {
  const raw = unwrapValue(value);
  const candidates = Array.isArray(raw) ? raw : [raw];
  for (const candidate of candidates) {
    const number = toFiniteNumber(candidate);
    if (number === null || number <= 0) continue;
    const integer = Math.trunc(number);
    if (integer > 0 && integer <= MAX_DB_INTEGER) return integer;
  }
  return null;
}

/** EXIF Flash bit 0 means "fired"; booleans and common strings are accepted. */
export function sanitizeFlash(value: unknown): boolean | null {
  const raw = unwrapValue(value);
  if (typeof raw === 'boolean') return raw;
  if (isFiniteNumber(raw)) return (Math.trunc(raw) & 1) === 1;
  if (Array.isArray(raw)) {
    for (const item of raw) {
      const parsed = sanitizeFlash(item);
      if (parsed !== null) return parsed;
    }
    return null;
  }
  if (typeof raw === 'string') {
    const normalized = raw.trim().toLowerCase();
    if (
      normalized === 'true' ||
      normalized === 'yes' ||
      normalized === 'fired' ||
      normalized === '1'
    ) {
      return true;
    }
    if (
      normalized === 'false' ||
      normalized === 'no' ||
      normalized === 'did not fire' ||
      normalized === '0'
    ) {
      return false;
    }
  }
  return null;
}

function greatestCommonDivisor(a: number, b: number): number {
  let left = Math.abs(a);
  let right = Math.abs(b);
  while (right !== 0) {
    const remainder = left % right;
    left = right;
    right = remainder;
  }
  return left || 1;
}

function isTerminatingDecimal(denominator: number): boolean {
  let remaining = denominator;
  while (remaining % 2 === 0) remaining /= 2;
  while (remaining % 5 === 0) remaining /= 5;
  return remaining === 1;
}

function formatDecimal(value: number): string {
  const text = String(value);
  return text.includes('e') ? value.toFixed(10).replace(/0+$/, '').replace(/\.$/, '') : text;
}

function formatRational(numerator: number, denominator: number): string | null {
  if (
    !Number.isInteger(numerator) ||
    !Number.isInteger(denominator) ||
    numerator <= 0 ||
    denominator <= 0
  ) {
    return null;
  }
  const divisor = greatestCommonDivisor(numerator, denominator);
  const reducedNumerator = numerator / divisor;
  const reducedDenominator = denominator / divisor;
  if (reducedDenominator === 1) return String(reducedNumerator);

  const value = reducedNumerator / reducedDenominator;
  if (value >= 0.5 && isTerminatingDecimal(reducedDenominator)) {
    return formatDecimal(value);
  }
  if (reducedNumerator === 1) return `1/${reducedDenominator}`;
  if (isTerminatingDecimal(reducedDenominator)) return formatDecimal(value);
  return `${reducedNumerator}/${reducedDenominator}`;
}

function formatNumericExposure(value: number): string | null {
  if (!Number.isFinite(value) || value <= 0) return null;
  if (value < 0.5) {
    const reciprocal = 1 / value;
    const rounded = Math.round(reciprocal);
    if (rounded > 0 && Math.abs(reciprocal - rounded) < 1e-6) {
      return `1/${rounded}`;
    }
  }
  return formatDecimal(value);
}

/**
 * Formats a rational or numeric exposure time into a compact, bounded string.
 * Examples: `[1, 250]` -> `1/250`, `[10, 2500]` -> `1/250`, `[2, 1]` -> `2`,
 * `[5, 10]` -> `0.5`.
 */
export function sanitizeExposureTime(value: unknown): string | null {
  const raw = unwrapValue(value);
  let formatted: string | null = null;
  if (Array.isArray(raw)) {
    if (raw.length === 2 && isFiniteNumber(raw[0]) && isFiniteNumber(raw[1])) {
      formatted = formatRational(raw[0], raw[1]);
    } else if (raw.length === 1) {
      return sanitizeExposureTime(raw[0]);
    }
  } else if (isFiniteNumber(raw)) {
    formatted = formatNumericExposure(raw);
  } else if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (/^(?:\d+(?:\.\d+)?|\d+\/\d+)$/.test(trimmed)) {
      formatted = trimmed;
    }
  }
  if (formatted === null) return null;
  return formatted.length <= MAX_EXPOSURE_LENGTH ? formatted : null;
}

function coordinateFromValue(value: unknown): number | null {
  if (isFiniteNumber(value)) return value;
  if (Array.isArray(value)) {
    if (value.length === 3) {
      const degrees = toFiniteNumber(value[0]);
      const minutes = toFiniteNumber(value[1]);
      const seconds = toFiniteNumber(value[2]);
      if (degrees === null || minutes === null || seconds === null) return null;
      const result = degrees + minutes / 60 + seconds / 3600;
      return Number.isFinite(result) ? result : null;
    }
    if (value.length === 1) return coordinateFromValue(value[0]);
  }
  if (typeof value === 'object' && value !== null) {
    const tag = value as ParsedTag;
    if (tag.computed !== undefined) {
      const computed = toFiniteNumber(tag.computed);
      if (computed !== null) return computed;
    }
    if (tag.value !== undefined) return coordinateFromValue(tag.value);
    if (tag.description !== undefined) return coordinateFromValue(tag.description);
  }
  return null;
}

function coordinateFromTag(
  coordinateTag: unknown,
  referenceTag: unknown,
): number | null {
  if (coordinateTag === undefined) return null;
  const raw = unwrapValue(coordinateTag);
  if (Array.isArray(raw) && raw.length === 0) return null;
  const value = coordinateFromValue(coordinateTag);
  if (value === null || !Number.isFinite(value)) return null;
  const reference =
    readRawText(unwrapValue(referenceTag))?.trim().toUpperCase() ?? '';
  if (reference === 'S' || reference === 'W') return -Math.abs(value);
  return value;
}

function altitudeFromTag(altitudeTag: unknown, referenceTag: unknown): number | null {
  if (altitudeTag === undefined) return null;
  const value = toFiniteNumber(altitudeTag);
  if (value === null) return null;
  const rawReference = unwrapValue(referenceTag);
  const reference = readRawText(rawReference)?.trim() ?? '';
  const belowSeaLevel =
    reference === '1' ||
    (isFiniteNumber(rawReference) && Math.trunc(rawReference) === 1);
  return belowSeaLevel ? -Math.abs(value) : value;
}

function inRange(value: number | null, min: number, max: number): number | null {
  if (value === null || !Number.isFinite(value)) return null;
  return value >= min && value <= max ? value : null;
}

/**
 * Resolves a complete latitude/longitude pair from either ExifReader's
 * pre-signed `gps` group or the raw GPS tags. A half-pair is never stored:
 * if either coordinate is missing or invalid, both become `null`.
 *
 * An explicit `(0, 0)` with present GPS tags and valid references is a real
 * coordinate. An absent or empty `GPSLatitude` remains `null`, never `0`.
 */
export function sanitizeGps(tags: ParsedMetadataTags): {
  latitude: number | null;
  longitude: number | null;
  altitude: number | null;
} {
  const exif = tags.exif ?? {};
  const expandedLatitude = inRange(toFiniteNumber(tags.gps?.Latitude), -90, 90);
  const expandedLongitude = inRange(
    toFiniteNumber(tags.gps?.Longitude),
    -180,
    180,
  );

  let latitude = expandedLatitude;
  let longitude = expandedLongitude;
  if (latitude === null || longitude === null) {
    latitude = inRange(
      coordinateFromTag(exif.GPSLatitude, exif.GPSLatitudeRef),
      -90,
      90,
    );
    longitude = inRange(
      coordinateFromTag(exif.GPSLongitude, exif.GPSLongitudeRef),
      -180,
      180,
    );
  }
  if (latitude === null || longitude === null) {
    latitude = null;
    longitude = null;
  }

  let altitude = toFiniteNumber(tags.gps?.Altitude);
  if (altitude === null) {
    altitude = altitudeFromTag(exif.GPSAltitude, exif.GPSAltitudeRef);
  }
  if (altitude !== null && !Number.isFinite(altitude)) altitude = null;

  return { latitude, longitude, altitude };
}

/**
 * Normalizes `+05:30`, `-0400` and `Z` to `±HH:MM` or `Z`. Offsets outside
 * the real-world range `-14:00..+14:00` are rejected.
 */
export function normalizeTimezoneOffset(value: unknown): string | null {
  const text = readRawText(value)?.trim();
  if (!text) return null;
  if (/^z$/i.test(text)) return 'Z';
  const match = /^([+-])(\d{2}):?(\d{2})$/.exec(text);
  if (!match) return null;
  const hours = Number(match[2]);
  const minutes = Number(match[3]);
  if (hours > 14 || minutes > 59 || (hours === 14 && minutes !== 0)) {
    return null;
  }
  return `${match[1]}${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

function offsetMinutes(normalized: string): number {
  if (normalized === 'Z') return 0;
  const sign = normalized.startsWith('-') ? -1 : 1;
  const hours = Number(normalized.slice(1, 3));
  const minutes = Number(normalized.slice(4, 6));
  return sign * (hours * 60 + minutes);
}

function subsecondMilliseconds(value: string | null): number {
  if (!value) return 0;
  const digits = value.replace(/\D/g, '');
  if (digits.length === 0) return 0;
  return Number((digits + '000').slice(0, 3));
}

const TIMESTAMP_PATTERN =
  /^(\d{4})[:-](\d{2})[:-](\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?(?:\s*(Z|[+-]\d{2}:?\d{2}))?$/;

/**
 * Parses an EXIF (`YYYY:MM:DD HH:MM:SS`) or ISO-8601 timestamp without ever
 * consulting the host timezone.
 *
 * When neither the value nor the matching offset tag carries a timezone, the
 * wall-clock value is deterministically interpreted as UTC and `timezoneOffset`
 * is reported as `Z`. This keeps the stored instant identical on every host.
 */
export function parseTimestamp(
  text: string | null,
  offsetTag: unknown,
  subsecondTag: unknown,
  now: () => number,
): ExtractedTakenAt {
  const empty: ExtractedTakenAt = { takenAt: null, timezoneOffset: null };
  if (!text) return empty;
  const cleaned = text.replace(CONTROL_CHARACTERS, ' ').trim();
  const match = TIMESTAMP_PATTERN.exec(cleaned);
  if (!match) return empty;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = match[6] === undefined ? 0 : Number(match[6]);
  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    return empty;
  }

  const milliseconds = subsecondMilliseconds(
    match[7] ?? readRawText(subsecondTag),
  );
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(hour, minute, second, milliseconds);
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day ||
    date.getUTCHours() !== hour ||
    date.getUTCMinutes() !== minute ||
    date.getUTCSeconds() !== second
  ) {
    return empty;
  }

  const rawOffset = match[8] ?? readRawText(offsetTag);
  const normalizedOffset = rawOffset ? normalizeTimezoneOffset(rawOffset) : null;
  const timezoneOffset = normalizedOffset ?? 'Z';
  const timestamp = date.getTime() - offsetMinutes(timezoneOffset) * 60_000;
  if (!Number.isFinite(timestamp)) return empty;

  const clock = now();
  const nowMs = Number.isFinite(clock) ? clock : Date.now();
  if (timestamp < UNIX_EPOCH_MS || timestamp > nowMs + TWO_DAYS_MS) {
    return empty;
  }
  return { takenAt: new Date(timestamp), timezoneOffset };
}

function tagText(
  record: Record<string, ParsedTag | string | undefined> | undefined,
  name: string,
): string | null {
  return readRawText(record?.[name]);
}

/**
 * Applies the timestamp fallback chain:
 * `DateTimeOriginal` -> `DateTimeDigitized`/`CreateDate` -> `DateTime`/`ModifyDate`.
 * Each candidate uses its matching offset and subsecond tag.
 */
export function sanitizeTakenAt(
  tags: ParsedMetadataTags,
  now: () => number,
): ExtractedTakenAt {
  const exif = tags.exif;
  const xmp = tags.xmp;
  const pngText = tags.pngText;

  const candidates: Array<{
    value: string | null;
    offset: unknown;
    subsecond: unknown;
  }> = [
    {
      value:
        tagText(exif, 'DateTimeOriginal') ??
        tagText(xmp, 'DateTimeOriginal'),
      offset:
        exif?.OffsetTimeOriginal ??
        xmp?.OffsetTimeOriginal,
      subsecond: exif?.SubSecTimeOriginal,
    },
    {
      value:
        tagText(exif, 'DateTimeDigitized') ??
        tagText(xmp, 'CreateDate') ??
        tagText(pngText, 'Creation Time') ??
        tagText(pngText, 'date:create'),
      offset:
        exif?.OffsetTimeDigitized ??
        xmp?.OffsetTimeDigitized,
      subsecond: exif?.SubSecTimeDigitized,
    },
    {
      value:
        tagText(exif, 'DateTime') ??
        tagText(xmp, 'ModifyDate') ??
        tagText(pngText, 'Modify Date') ??
        tagText(pngText, 'date:modify'),
      offset: exif?.OffsetTime ?? xmp?.OffsetTime,
      subsecond: exif?.SubSecTime,
    },
  ];

  for (const candidate of candidates) {
    if (!candidate.value) continue;
    const parsed = parseTimestamp(
      candidate.value,
      candidate.offset,
      candidate.subsecond,
      now,
    );
    if (parsed.takenAt !== null) return parsed;
  }
  return { takenAt: null, timezoneOffset: null };
}
