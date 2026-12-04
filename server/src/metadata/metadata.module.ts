import { Module } from '@nestjs/common';

import {
  ExifMetadataExtractor,
  METADATA_CLOCK,
} from './exif-metadata.extractor.js';

/**
 * Isolated metadata module for later queue/worker wiring. It has no imports
 * and is intentionally not added to the application module in Phase 2, so it
 * cannot change upload or HTTP behavior.
 */
@Module({
  providers: [
    { provide: METADATA_CLOCK, useValue: () => Date.now() },
    ExifMetadataExtractor,
  ],
  exports: [ExifMetadataExtractor],
})
export class MetadataModule {}
