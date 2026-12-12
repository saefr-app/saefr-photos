import { ConfigService } from '@nestjs/config';

import { DatabaseService } from '../database/database.service.js';
import {
  ExifMetadataExtractor,
} from '../metadata/exif-metadata.extractor.js';
import { MetadataBackfillService } from '../metadata/metadata-backfill.service.js';
import {
  MetadataConfigError,
  metadataEnabled,
  metadataWorkerConfig,
} from '../metadata/metadata-config.js';
import { MetadataProcessor } from '../metadata/metadata.processor.js';
import { MetadataQueue } from '../metadata/metadata-queue.js';
import { MetadataRepository } from '../metadata/metadata.repository.js';
import { MetadataRuntime } from '../metadata/metadata-runtime.js';
import { MetadataStoragePathResolver } from '../metadata/metadata-storage-path.resolver.js';
import { LinuxPhysicalStorageObserver } from '../storage/linux-physical-storage.observer.js';
import { StorageBindingVerifier } from '../storage/storage-binding.service.js';

export const METADATA_RUNTIME = Symbol('METADATA_RUNTIME');

function required(env: NodeJS.ProcessEnv, key: string): string {
  const value = env[key];
  if (!value || value.trim() !== value)
    throw new MetadataConfigError(key);
  return value;
}

/**
 * Dedicated opt-in extraction worker. Disabled (null) unless
 * `SAEFR_METADATA_ENABLED=true`, so the synthetic worker process keeps its
 * original Redis-only startup contract. The database pool, storage verifier
 * and Redis consumer are owned here and released together on shutdown.
 */
export async function createMetadataRuntime(
  env: NodeJS.ProcessEnv,
): Promise<MetadataRuntime | null> {
  // Preserve the synthetic worker's historical Redis-only startup contract:
  // metadata configuration is not inspected unless explicitly enabled.
  if (!metadataEnabled(env)) return null;
  const config = metadataWorkerConfig(env);

  const port = required(env, 'POSTGRES_PORT');
  if (!/^[1-9][0-9]*$/.test(port) || Number(port) > 65535)
    throw new MetadataConfigError('POSTGRES_PORT');

  const storageConfig = new ConfigService({
    ...env,
    POSTGRES_PORT: Number(port),
  });
  const database = new DatabaseService(storageConfig);
  await database.ping();

  const verifier = new StorageBindingVerifier(
    database,
    storageConfig,
    new LinuxPhysicalStorageObserver(),
  );
  const repository = new MetadataRepository(database.db);
  const extractor = new ExifMetadataExtractor();
  const resolver = new MetadataStoragePathResolver(verifier, storageConfig);
  const processor = new MetadataProcessor(repository, extractor, resolver);
  // The sweep only produces jobs; bounded producer deadlines keep a silent
  // Redis outage from hanging the reconciliation loop or shutdown.
  const queue = new MetadataQueue(config.redis, { mode: 'producer' });
  const backfill = new MetadataBackfillService(
    repository,
    queue,
    config,
    (message) => console.warn(message),
  );

  return new MetadataRuntime(config, processor, backfill, async () => {
    const results = await Promise.allSettled([
      queue.close(),
      database.onModuleDestroy(),
    ]);
    if (results.some((result) => result.status === 'rejected'))
      throw new Error('Metadata resource cleanup incomplete');
  });
}
