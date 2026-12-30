import { ConfigService } from '@nestjs/config';

import { AssetDeletionAcceptanceRepository } from '../assets/asset-deletion-acceptance.repository.js';
import { AssetDeletionExecutor } from '../assets/asset-deletion.executor.js';
import { AssetDeletionRepository } from '../assets/asset-deletion.repository.js';
import { DatabaseService } from '../database/database.service.js';
import { LinuxPhysicalStorageObserver } from '../storage/linux-physical-storage.observer.js';
import { LocalStorageProvider } from '../storage/local-storage.provider.js';
import { StorageBindingVerifier } from '../storage/storage-binding.service.js';
import {
  TrashExpiryConfigError,
  trashExpiryConfig,
  trashExpiryEnabled,
} from '../trash/trash-expiry-config.js';
import { TrashExpiryRuntime } from '../trash/trash-expiry-runtime.js';
import { TrashExpiryService } from '../trash/trash-expiry.service.js';

export const TRASH_EXPIRY_RUNTIME = Symbol('TRASH_EXPIRY_RUNTIME');

function required(env: NodeJS.ProcessEnv, key: string): string {
  const value = env[key];
  if (!value || value.trim() !== value)
    throw new TrashExpiryConfigError(key);
  return value;
}

/**
 * Dedicated opt-in expiry worker. Disabled (null) unless
 * SAEFR_TRASH_EXPIRY_ENABLED=true so the synthetic worker keeps its original
 * Redis-only startup contract. Database, storage verifier and BullMQ consumer
 * are owned here and released together on shutdown.
 */
export async function createTrashExpiryRuntime(
  env: NodeJS.ProcessEnv,
): Promise<TrashExpiryRuntime | null> {
  if (!trashExpiryEnabled(env)) return null;
  const config = trashExpiryConfig(env);

  const port = required(env, 'POSTGRES_PORT');
  if (!/^[1-9][0-9]*$/.test(port) || Number(port) > 65535)
    throw new TrashExpiryConfigError('POSTGRES_PORT');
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
  const storage = new LocalStorageProvider(verifier, storageConfig);
  const journal = new AssetDeletionRepository(database);
  const acceptance = new AssetDeletionAcceptanceRepository(database);
  const executor = new AssetDeletionExecutor(journal, storage);
  const service = new TrashExpiryService(
    database,
    acceptance,
    executor,
    verifier,
    config.defaultRetentionDays,
    config.batchSize,
  );
  return new TrashExpiryRuntime(config, service, async () => {
    await database.onModuleDestroy();
  });
}
