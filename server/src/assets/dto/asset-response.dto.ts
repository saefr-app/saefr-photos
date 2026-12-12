import { ApiProperty } from '@nestjs/swagger';

export class AssetResponseDto {
  @ApiProperty({
    format: 'uuid',
    example: 'ab35d140-c846-4c7a-8cf8-9d72aa26f188',
  })
  id!: string;

  @ApiProperty({
    example: 'holiday.jpg',
  })
  filename!: string;

  @ApiProperty({
    example: 'image/jpeg',
    enum: ['image/jpeg', 'image/png', 'image/webp'],
  })
  mime_type!: string;

  @ApiProperty({
    type: 'integer',
    example: 93217,
  })
  size!: number;

  @ApiProperty({
    format: 'date-time',
    example: '2026-10-15T22:42:24.313Z',
  })
  created_at!: string;

  @ApiProperty({
    nullable: true,
    type: String,
    format: 'date-time',
    example: '2024-06-01T10:15:30.123456Z',
    description: 'EXIF capture time (taken_at), or null when not extracted.',
  })
  takenAt!: string | null;

  @ApiProperty({
    nullable: true,
    type: 'integer',
    example: 3000,
    description:
      'Orientation-corrected display width, or null when no stored ' +
      'dimensions are available yet.',
  })
  width!: number | null;

  @ApiProperty({
    nullable: true,
    type: 'integer',
    example: 4000,
    description:
      'Orientation-corrected display height, or null when no stored ' +
      'dimensions are available yet.',
  })
  height!: number | null;
}

export class AssetMetadataDto {
  @ApiProperty({
    enum: ['pending', 'completed', 'failed'],
    example: 'completed',
  })
  status!: 'pending' | 'completed' | 'failed';

  @ApiProperty({ nullable: true, type: String, example: '+02:00' })
  timezoneOffset!: string | null;

  @ApiProperty({ nullable: true, type: 'integer', example: 6 })
  orientation!: number | null;

  @ApiProperty({ nullable: true, type: String, example: 'Canon' })
  cameraMake!: string | null;

  @ApiProperty({ nullable: true, type: String, example: 'Canon EOS R5' })
  cameraModel!: string | null;

  @ApiProperty({ nullable: true, type: String, example: 'RF24-105mm' })
  lensModel!: string | null;

  @ApiProperty({ nullable: true, type: Number, example: 2.8 })
  fNumber!: number | null;

  @ApiProperty({ nullable: true, type: String, example: '1/250' })
  exposureTime!: string | null;

  @ApiProperty({ nullable: true, type: 'integer', example: 400 })
  iso!: number | null;

  @ApiProperty({ nullable: true, type: Number, example: 35 })
  focalLength!: number | null;

  @ApiProperty({ nullable: true, type: Boolean, example: false })
  flash!: boolean | null;

  @ApiProperty({ nullable: true, type: Number, example: 51.5 })
  latitude!: number | null;

  @ApiProperty({ nullable: true, type: Number, example: -0.12 })
  longitude!: number | null;

  @ApiProperty({ nullable: true, type: Number, example: 87 })
  altitude!: number | null;

  @ApiProperty({
    nullable: true,
    type: String,
    format: 'date-time',
    example: '2026-12-05T08:30:00.000000Z',
  })
  extractedAt!: string | null;
}

export class AssetDetailDto extends AssetResponseDto {
  @ApiProperty({
    nullable: true,
    type: String,
    format: 'date-time',
    example: '2026-10-26T10:10:00.123456Z',
    description: 'Trash timestamp, or null for an active asset.',
  })
  trashed_at!: string | null;

  @ApiProperty({ type: () => AssetMetadataDto, nullable: true })
  metadata!: AssetMetadataDto | null;
}

export class AssetPageItemDto extends AssetResponseDto {
  @ApiProperty({ example: '0', description: 'Decimal lifecycle version' })
  lifecycle_version!: string;
}

export class TrashPageItemDto extends AssetPageItemDto {
  @ApiProperty({
    format: 'date-time',
    example: '2026-10-26T10:10:00.123456Z',
  })
  trashed_at!: string;
}

export class AssetPageDto {
  @ApiProperty({ type: [AssetPageItemDto] })
  items!: AssetPageItemDto[];

  @ApiProperty({
    type: 'integer',
    example: 124,
    description:
      'Total owned assets in this collection, independent of the page size.',
  })
  total!: number;

  @ApiProperty({ nullable: true, type: String, example: null })
  next_cursor!: string | null;
}

export class TrashPageDto {
  @ApiProperty({ type: [TrashPageItemDto] })
  items!: TrashPageItemDto[];

  @ApiProperty({
    type: 'integer',
    example: 7,
    description:
      'Total owned trashed assets, independent of the page size.',
  })
  total!: number;

  @ApiProperty({ nullable: true, type: String, example: null })
  next_cursor!: string | null;
}

export class PendingDeletionDto {
  @ApiProperty({ format: 'uuid' })
  asset_id!: string;

  @ApiProperty({ enum: ['pending'], example: 'pending' })
  status!: 'pending';

  @ApiProperty({ format: 'date-time', example: '2026-10-26T10:15:00.123456Z' })
  requested_at!: string;

  @ApiProperty({ nullable: true, type: String, example: null })
  completed_at!: null;

  @ApiProperty({ nullable: true, type: String, example: 'storage_unavailable' })
  last_error_code!: string | null;
}

export class DeletionReceiptDto {
  @ApiProperty({ format: 'uuid' })
  asset_id!: string;

  @ApiProperty({ enum: ['pending', 'completed'] })
  status!: 'pending' | 'completed';

  @ApiProperty({ format: 'date-time', example: '2026-10-26T10:15:00.123456Z' })
  requested_at!: string;

  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  completed_at!: string | null;

  @ApiProperty({ nullable: true, type: String })
  last_error_code!: string | null;
}

export class PendingDeletionPageDto {
  @ApiProperty({ type: [PendingDeletionDto] })
  items!: PendingDeletionDto[];

  @ApiProperty({ nullable: true, type: String, example: null })
  next_cursor!: string | null;
}

export class LifecycleTransitionDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: ['active', 'trashed'], example: 'trashed' })
  state!: 'active' | 'trashed';

  @ApiProperty({
    nullable: true,
    type: String,
    example: '2026-10-26T10:10:00.123456Z',
  })
  trashed_at!: string | null;

  @ApiProperty({ example: '5', description: 'Decimal lifecycle version' })
  lifecycle_version!: string;
}

export class BulkAssetIdsDto {
  @ApiProperty({
    type: [String],
    format: 'uuid',
    minItems: 1,
    maxItems: 200,
    description:
      'Owned asset UUIDs. Duplicates are collapsed; up to 200 distinct IDs per request.',
  })
  ids!: string[];
}

export class BulkAssetResultDto {
  @ApiProperty({
    type: [String],
    format: 'uuid',
    description:
      'IDs this owner actually changed, in request order. Non-owned, missing, or out-of-state IDs are omitted.',
  })
  affectedIds!: string[];

  @ApiProperty({
    type: 'integer',
    example: 12,
    description: 'Distinct IDs requested after de-duplication.',
  })
  requestedCount!: number;

  @ApiProperty({
    type: 'integer',
    example: 10,
    description: 'Number of IDs actually changed.',
  })
  affectedCount!: number;
}
