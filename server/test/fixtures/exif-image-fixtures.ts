/**
 * In-memory image fixtures for metadata-extractor unit tests. They are built
 * from bytes so the repository does not carry opaque binary test assets.
 */

export type Rational = [number, number];
export type Coordinate = [Rational, Rational, Rational];

export interface ExifFixtureOptions {
  make?: string;
  model?: string;
  lensModel?: string;
  orientation?: number;
  dateTime?: string;
  dateTimeOriginal?: string;
  dateTimeDigitized?: string;
  offsetTime?: string;
  offsetTimeOriginal?: string;
  offsetTimeDigitized?: string;
  subSecTime?: string;
  subSecTimeOriginal?: string;
  subSecTimeDigitized?: string;
  exposureTime?: Rational;
  fNumber?: Rational;
  iso?: number | number[];
  focalLength?: Rational;
  flash?: number;
  pixelXDimension?: number;
  pixelYDimension?: number;
  latitude?: Coordinate;
  latitudeRef?: string;
  longitude?: Coordinate;
  longitudeRef?: string;
  altitude?: Rational;
  altitudeRef?: number;
}

export interface PngFixtureOptions {
  width?: number;
  height?: number;
  exif?: ExifFixtureOptions;
  xmp?: string;
  /** Bytes placed in an IDAT chunk before the eXIf chunk. */
  paddingBeforeExif?: number;
}

export interface WebpFixtureOptions {
  width?: number;
  height?: number;
  exif?: ExifFixtureOptions;
  xmp?: string;
}

interface RawTag {
  id: number;
  type: number;
  data: Buffer;
}

const TYPE_BYTE = 1;
const TYPE_ASCII = 2;
const TYPE_SHORT = 3;
const TYPE_LONG = 4;
const TYPE_RATIONAL = 5;

function encodeTag(type: number, values: unknown): Buffer {
  if (type === TYPE_ASCII) {
    return Buffer.from(`${String(values)}\0`, 'latin1');
  }
  if (type === TYPE_SHORT) {
    const numbers = values as number[];
    const buffer = Buffer.alloc(numbers.length * 2);
    numbers.forEach((value, index) => {
      buffer.writeUInt16LE(value, index * 2);
    });
    return buffer;
  }
  if (type === TYPE_LONG) {
    const numbers = values as number[];
    const buffer = Buffer.alloc(numbers.length * 4);
    numbers.forEach((value, index) => {
      buffer.writeUInt32LE(value, index * 4);
    });
    return buffer;
  }
  if (type === TYPE_RATIONAL) {
    const pairs = values as Rational[];
    const buffer = Buffer.alloc(pairs.length * 8);
    pairs.forEach((pair, index) => {
      buffer.writeUInt32LE(pair[0], index * 8);
      buffer.writeUInt32LE(pair[1], index * 8 + 4);
    });
    return buffer;
  }
  if (type === TYPE_BYTE) {
    return Buffer.from(values as number[]);
  }
  throw new Error(`Unsupported fixture tag type ${type}`);
}

function tagCount(tag: RawTag): number {
  if (tag.type === TYPE_ASCII) return tag.data.length;
  if (tag.type === TYPE_RATIONAL) return tag.data.length / 8;
  if (tag.type === TYPE_SHORT) return tag.data.length / 2;
  if (tag.type === TYPE_LONG) return tag.data.length / 4;
  return tag.data.length;
}

/** Builds a little-endian TIFF block containing 0th, Exif and GPS IFDs. */
export function buildTiff(options: ExifFixtureOptions = {}): Buffer {
  const ifd0: RawTag[] = [];
  const exif: RawTag[] = [];
  const gps: RawTag[] = [];

  if (options.make !== undefined) {
    ifd0.push({ id: 0x010f, type: TYPE_ASCII, data: encodeTag(TYPE_ASCII, options.make) });
  }
  if (options.model !== undefined) {
    ifd0.push({ id: 0x0110, type: TYPE_ASCII, data: encodeTag(TYPE_ASCII, options.model) });
  }
  if (options.orientation !== undefined) {
    ifd0.push({ id: 0x0112, type: TYPE_SHORT, data: encodeTag(TYPE_SHORT, [options.orientation]) });
  }
  if (options.dateTime !== undefined) {
    ifd0.push({ id: 0x0132, type: TYPE_ASCII, data: encodeTag(TYPE_ASCII, options.dateTime) });
  }

  if (options.exposureTime !== undefined) {
    exif.push({ id: 0x829a, type: TYPE_RATIONAL, data: encodeTag(TYPE_RATIONAL, [options.exposureTime]) });
  }
  if (options.fNumber !== undefined) {
    exif.push({ id: 0x829d, type: TYPE_RATIONAL, data: encodeTag(TYPE_RATIONAL, [options.fNumber]) });
  }
  if (options.iso !== undefined) {
    const values = Array.isArray(options.iso) ? options.iso : [options.iso];
    exif.push({ id: 0x8827, type: TYPE_SHORT, data: encodeTag(TYPE_SHORT, values) });
  }
  if (options.dateTimeOriginal !== undefined) {
    exif.push({ id: 0x9003, type: TYPE_ASCII, data: encodeTag(TYPE_ASCII, options.dateTimeOriginal) });
  }
  if (options.dateTimeDigitized !== undefined) {
    exif.push({ id: 0x9004, type: TYPE_ASCII, data: encodeTag(TYPE_ASCII, options.dateTimeDigitized) });
  }
  if (options.offsetTime !== undefined) {
    exif.push({ id: 0x9010, type: TYPE_ASCII, data: encodeTag(TYPE_ASCII, options.offsetTime) });
  }
  if (options.offsetTimeOriginal !== undefined) {
    exif.push({ id: 0x9011, type: TYPE_ASCII, data: encodeTag(TYPE_ASCII, options.offsetTimeOriginal) });
  }
  if (options.offsetTimeDigitized !== undefined) {
    exif.push({ id: 0x9012, type: TYPE_ASCII, data: encodeTag(TYPE_ASCII, options.offsetTimeDigitized) });
  }
  if (options.flash !== undefined) {
    exif.push({ id: 0x9209, type: TYPE_SHORT, data: encodeTag(TYPE_SHORT, [options.flash]) });
  }
  if (options.focalLength !== undefined) {
    exif.push({ id: 0x920a, type: TYPE_RATIONAL, data: encodeTag(TYPE_RATIONAL, [options.focalLength]) });
  }
  if (options.subSecTime !== undefined) {
    exif.push({ id: 0x9290, type: TYPE_ASCII, data: encodeTag(TYPE_ASCII, options.subSecTime) });
  }
  if (options.subSecTimeOriginal !== undefined) {
    exif.push({ id: 0x9291, type: TYPE_ASCII, data: encodeTag(TYPE_ASCII, options.subSecTimeOriginal) });
  }
  if (options.subSecTimeDigitized !== undefined) {
    exif.push({ id: 0x9292, type: TYPE_ASCII, data: encodeTag(TYPE_ASCII, options.subSecTimeDigitized) });
  }
  if (options.pixelXDimension !== undefined) {
    exif.push({ id: 0xa002, type: TYPE_LONG, data: encodeTag(TYPE_LONG, [options.pixelXDimension]) });
  }
  if (options.pixelYDimension !== undefined) {
    exif.push({ id: 0xa003, type: TYPE_LONG, data: encodeTag(TYPE_LONG, [options.pixelYDimension]) });
  }
  if (options.lensModel !== undefined) {
    exif.push({ id: 0xa434, type: TYPE_ASCII, data: encodeTag(TYPE_ASCII, options.lensModel) });
  }

  if (options.latitude !== undefined) {
    gps.push({ id: 0x0002, type: TYPE_RATIONAL, data: encodeTag(TYPE_RATIONAL, options.latitude) });
  }
  if (options.latitudeRef !== undefined) {
    gps.push({ id: 0x0001, type: TYPE_ASCII, data: encodeTag(TYPE_ASCII, options.latitudeRef) });
  }
  if (options.longitude !== undefined) {
    gps.push({ id: 0x0004, type: TYPE_RATIONAL, data: encodeTag(TYPE_RATIONAL, options.longitude) });
  }
  if (options.longitudeRef !== undefined) {
    gps.push({ id: 0x0003, type: TYPE_ASCII, data: encodeTag(TYPE_ASCII, options.longitudeRef) });
  }
  if (options.altitude !== undefined) {
    gps.push({ id: 0x0006, type: TYPE_RATIONAL, data: encodeTag(TYPE_RATIONAL, [options.altitude]) });
  }
  if (options.altitudeRef !== undefined) {
    gps.push({ id: 0x0005, type: TYPE_BYTE, data: encodeTag(TYPE_BYTE, [options.altitudeRef]) });
  }

  if (exif.length > 0) {
    ifd0.push({ id: 0x8769, type: TYPE_LONG, data: Buffer.alloc(4) });
  }
  if (gps.length > 0) {
    ifd0.push({ id: 0x8825, type: TYPE_LONG, data: Buffer.alloc(4) });
  }

  const ifd0Size = 2 + ifd0.length * 12 + 4;
  const exifOffset = 8 + ifd0Size;
  const exifSize = exif.length > 0 ? 2 + exif.length * 12 + 4 : 0;
  const gpsOffset = exifOffset + exifSize;
  const gpsSize = gps.length > 0 ? 2 + gps.length * 12 + 4 : 0;
  const dataOffset = gpsOffset + gpsSize;

  for (const tag of ifd0) {
    if (tag.id === 0x8769) tag.data = encodeTag(TYPE_LONG, [exifOffset]);
    if (tag.id === 0x8825) tag.data = encodeTag(TYPE_LONG, [gpsOffset]);
  }

  const dataBlocks: Buffer[] = [];
  let dataLength = 0;

  const serializeIfd = (tags: RawTag[]): Buffer => {
    if (tags.length === 0) return Buffer.alloc(0);
    const sorted = [...tags].sort((left, right) => left.id - right.id);
    const buffer = Buffer.alloc(2 + sorted.length * 12 + 4);
    buffer.writeUInt16LE(sorted.length, 0);
    sorted.forEach((tag, index) => {
      const entryOffset = 2 + index * 12;
      buffer.writeUInt16LE(tag.id, entryOffset);
      buffer.writeUInt16LE(tag.type, entryOffset + 2);
      buffer.writeUInt32LE(tagCount(tag), entryOffset + 4);
      if (tag.data.length <= 4) {
        tag.data.copy(buffer, entryOffset + 8);
        return;
      }
      buffer.writeUInt32LE(dataOffset + dataLength, entryOffset + 8);
      dataBlocks.push(tag.data);
      dataLength += tag.data.length;
      const padding = (4 - (dataLength % 4)) % 4;
      if (padding > 0) {
        dataBlocks.push(Buffer.alloc(padding));
        dataLength += padding;
      }
    });
    return buffer;
  };

  const header = Buffer.alloc(8);
  header.write('II', 0, 'latin1');
  header.writeUInt16LE(42, 2);
  header.writeUInt32LE(8, 4);

  return Buffer.concat([
    header,
    serializeIfd(ifd0),
    serializeIfd(exif),
    serializeIfd(gps),
    ...dataBlocks,
  ]);
}

function appSegment(marker: number, payload: Buffer): Buffer {
  const buffer = Buffer.alloc(4 + payload.length);
  buffer[0] = 0xff;
  buffer[1] = marker;
  buffer.writeUInt16BE(payload.length + 2, 2);
  payload.copy(buffer, 4);
  return buffer;
}

const APP0_PAYLOAD = Buffer.from(
  'JFIF\0\x01\x01\x00\x00\x01\x00\x01\x00\x00',
  'latin1',
);

export interface JpegFixtureOptions {
  frame?: { width: number; height: number };
  exif?: ExifFixtureOptions;
  /** APP2 padding segments placed before APP1. */
  paddingBeforeExif?: number;
  trailingZeros?: number;
}

/** Minimal structurally valid JPEG with optional EXIF APP1. */
export function buildJpeg(options: JpegFixtureOptions = {}): Buffer {
  const parts: Buffer[] = [
    Buffer.from([0xff, 0xd8]),
    appSegment(0xe0, APP0_PAYLOAD),
  ];
  if (options.paddingBeforeExif !== undefined) {
    const remaining = options.paddingBeforeExif;
    const payloadSize = 65_531;
    let written = 0;
    while (written < remaining) {
      const size = Math.min(payloadSize, remaining - written);
      parts.push(appSegment(0xe2, Buffer.alloc(size)));
      written += size;
    }
  }
  if (options.exif !== undefined) {
    const tiff = buildTiff(options.exif);
    parts.push(
      appSegment(
        0xe1,
        Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]),
      ),
    );
  }
  if (options.frame) {
    const frame = Buffer.from([8, 0, 0, 0, 0, 1, 1, 0x11, 0]);
    frame.writeUInt16BE(options.frame.height, 1);
    frame.writeUInt16BE(options.frame.width, 3);
    parts.push(appSegment(0xc0, frame));
  }
  parts.push(Buffer.from([0xff, 0xd9]));
  if (options.trailingZeros !== undefined) {
    parts.push(Buffer.alloc(options.trailingZeros));
  }
  return Buffer.concat(parts);
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[index] = value >>> 0;
  }
  return table;
})();

function crc32(buffer: Buffer): number {
  let value = 0xffffffff;
  for (const byte of buffer) {
    value = CRC_TABLE[(value ^ byte) & 0xff] ^ (value >>> 8);
  }
  return (value ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const typeBytes = Buffer.from(type, 'latin1');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBytes, data])));
  return Buffer.concat([length, typeBytes, data, crc]);
}

const PNG_SIGNATURE = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);

/** Structurally valid PNG with IHDR, optional eXIf/iTXt-XMP and IEND. */
export function buildPng(options: PngFixtureOptions = {}): Buffer {
  const width = options.width ?? 800;
  const height = options.height ?? 600;
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const parts: Buffer[] = [
    PNG_SIGNATURE,
    pngChunk('IHDR', ihdr),
  ];
  if (options.paddingBeforeExif !== undefined) {
    parts.push(pngChunk('IDAT', Buffer.alloc(options.paddingBeforeExif)));
  }
  if (options.exif !== undefined) {
    parts.push(pngChunk('eXIf', buildTiff(options.exif)));
  }
  if (options.xmp !== undefined) {
    const prefix = Buffer.from('XML:com.adobe.xmp\0', 'latin1');
    const metadata = Buffer.concat([
      prefix,
      Buffer.from([0, 0, 0, 0]),
      Buffer.from(options.xmp, 'utf8'),
    ]);
    parts.push(pngChunk('iTXt', metadata));
  }
  parts.push(pngChunk('IEND', Buffer.alloc(0)));
  return Buffer.concat(parts);
}

function riffChunk(id: string, data: Buffer): Buffer {
  const header = Buffer.alloc(8);
  header.write(id, 0, 4, 'latin1');
  header.writeUInt32LE(data.length, 4);
  const padding = data.length % 2 === 1 ? Buffer.alloc(1) : Buffer.alloc(0);
  return Buffer.concat([header, data, padding]);
}

/** Structurally valid WebP with VP8X and optional EXIF/XMP chunks. */
export function buildWebp(options: WebpFixtureOptions = {}): Buffer {
  const width = options.width ?? 800;
  const height = options.height ?? 600;
  const vp8x = Buffer.alloc(10);
  if (options.exif !== undefined) vp8x[0] = 0x08;
  if (options.xmp !== undefined) vp8x[0] |= 0x04;
  vp8x.writeUIntLE(width - 1, 4, 3);
  vp8x.writeUIntLE(height - 1, 7, 3);

  const chunks: Buffer[] = [riffChunk('VP8X', vp8x)];
  if (options.exif !== undefined) {
    chunks.push(
      riffChunk(
        'EXIF',
        Buffer.concat([
          Buffer.from('Exif\0\0', 'latin1'),
          buildTiff(options.exif),
        ]),
      ),
    );
  }
  if (options.xmp !== undefined) {
    chunks.push(riffChunk('XMP ', Buffer.from(options.xmp, 'utf8')));
  }

  const body = Buffer.concat([
    Buffer.from('WEBP', 'latin1'),
    ...chunks,
  ]);
  const header = Buffer.alloc(8);
  header.write('RIFF', 0, 'latin1');
  header.writeUInt32LE(body.length, 4);
  return Buffer.concat([header, body]);
}

export function buildXmp(attributes: Record<string, string>): string {
  const description = Object.entries(attributes)
    .map(([name, value]) => `${name}="${value.replaceAll('&', '&amp;').replaceAll('"', '&quot;')}"`)
    .join(' ');
  return [
    '<?xpacket begin="\ufeff" id="W5M0MpCehiHzreSzNTczkc9d"?>',
    '<x:xmpmeta xmlns:x="adobe:ns:meta/">',
    '<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">',
    `<rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:tiff="http://ns.adobe.com/tiff/1.0/" xmlns:exif="http://ns.adobe.com/exif/1.0/" ${description}/>`,
    '</rdf:RDF>',
    '</x:xmpmeta>',
    '<?xpacket end="w"?>',
  ].join('');
}
