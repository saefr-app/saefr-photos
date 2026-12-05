import { Logger, Module } from '@nestjs/common';

import {
  ExifMetadataExtractor,
  METADATA_CLOCK,
} from './exif-metadata.extractor.js';
import { metadataRedisConfig } from './metadata-config.js';
import { MetadataQueue } from './metadata-queue.js';

export const METADATA_QUEUE = Symbol('METADATA_QUEUE');

/**
 * Build the API-side producer lazily. An invalid Redis deployment setting
 * disables background enqueue instead of preventing the API from starting;
 * the pending-row sweep recovers any asset that was not enqueued.
 */
export function createMetadataProducer(
  env: NodeJS.ProcessEnv,
): MetadataQueue | null {
  try {
    return new MetadataQueue(metadataRedisConfig(env), { mode: 'producer' });
  } catch {
    new Logger('MetadataModule').warn(
      'Metadata enqueue disabled by invalid Redis configuration',
    );
    return null;
  }
}

/**
 * Metadata extraction provider. The API imports this module only for the
 * best-effort enqueue and upload fast path; the worker composes the same
 * classes directly so its process keeps a separate startup boundary.
 */
@Module({
  providers: [
    { provide: METADATA_CLOCK, useValue: () => Date.now() },
    ExifMetadataExtractor,
    {
      provide: METADATA_QUEUE,
      useFactory: () => createMetadataProducer(process.env),
    },
  ],
  exports: [ExifMetadataExtractor, METADATA_QUEUE],
})
export class MetadataModule {}
