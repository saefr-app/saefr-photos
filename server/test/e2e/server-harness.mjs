import 'reflect-metadata';

import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';

import { createHttpAdapter } from '../../dist/http-adapter.js';
import { registerAssetAccess } from '../../dist/auth/asset-lockdown.js';
import { AuthSessionService } from '../../dist/auth/auth-session.service.js';
import { PasswordService } from '../../dist/auth/password.service.js';
import { DatabaseService } from '../../dist/database/database.service.js';
import {
  createMigrationDatabase,
  migrationConfig,
} from '../../dist/database/migrations/migration-config.js';
import { migrateToLatest } from '../../dist/database/migrations/migration-runner.js';
import { M12ApplicationReadinessService } from '../../dist/storage/m12-application-readiness.service.js';
import { LinuxPhysicalStorageObserver } from '../../dist/storage/linux-physical-storage.observer.js';
import { LocalStorageProvider } from '../../dist/storage/local-storage.provider.js';
import { StorageBindingVerifier } from '../../dist/storage/storage-binding.service.js';
import { OperatorAccountsService } from '../../dist/users/operator-accounts.service.js';
import {
  createSyntheticObserver,
  PortableStorageProvider,
  provisionTestStorage,
} from './test-storage.mjs';

function required(name) {
  const value = process.env[name];
  if (typeof value !== 'string' || value.trim() === '')
    throw new Error(`${name} is required`);
  return value;
}

function requireUuid(name) {
  const value = required(name);
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(
      value,
    )
  )
    throw new Error(`${name} must be a UUID`);
  return value;
}

let app;
let interrupted = false;

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(signal, () => {
    interrupted = true;
    void shutdown(0);
  });
}

async function shutdown(code) {
  try {
    await app?.close();
  } catch {
    // Best-effort teardown; the orchestrator also kills the process.
  } finally {
    process.exit(code);
  }
}

async function main() {
  const storageRoot = required('STORAGE_ROOT');
  const ownerUsername = required('SAEFR_E2E_OWNER_USERNAME');
  const ownerPassword = required('SAEFR_E2E_OWNER_PASSWORD');
  const foreignUsername = required('SAEFR_E2E_FOREIGN_USERNAME');
  const foreignPassword = required('SAEFR_E2E_FOREIGN_PASSWORD');
  const host = required('HOST');
  const port = Number(required('PORT'));
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error('PORT must be an integer from 1 to 65535');

  const ids = {
    storage: requireUuid('STORAGE_ID'),
    originals: requireUuid('STORAGE_ORIGINALS_BINDING_ID'),
    thumbnails: requireUuid('STORAGE_THUMBNAILS_BINDING_ID'),
    filesystem: requireUuid('SAEFR_E2E_FILESYSTEM_ID'),
  };
  if (ids.originals === ids.thumbnails)
    throw new Error('Storage role binding ids must be distinct');

  await provisionTestStorage(storageRoot, ids);

  const migrationDb = createMigrationDatabase(migrationConfig(process.env));
  try {
    await migrateToLatest(migrationDb);
  } finally {
    await migrationDb.destroy();
  }
  if (interrupted) return;

  const { AppModule } = await import('../../dist/app.module.js');
  const observer = createSyntheticObserver(storageRoot, ids);
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(LinuxPhysicalStorageObserver)
    .useValue(observer)
    .overrideProvider(LocalStorageProvider)
    .useFactory({
      factory: (verifier, config) =>
        new PortableStorageProvider(verifier, config),
      inject: [StorageBindingVerifier, ConfigService],
    })
    .compile();

  app = moduleRef.createNestApplication(
    createHttpAdapter(false),
    { abortOnError: false },
  );
  app.enableShutdownHooks();
  registerAssetAccess(app);

  const database = app.get(DatabaseService);
  await database.db
    .insertInto('storage_binding')
    .values({
      singleton: true,
      storage_id: ids.storage,
      originals_binding_id: ids.originals,
      thumbnails_binding_id: ids.thumbnails,
      storage_layout_version: 1,
    })
    .execute();

  const accounts = new OperatorAccountsService(
    database.db,
    new PasswordService(),
  );
  await accounts.bootstrapFirstAdmin(ownerUsername, ownerPassword);
  const foreign = await accounts.createOrdinaryUser(
    foreignUsername,
    foreignPassword,
  );
  // Foreign accounts are created with a forced password change. The E2E seed
  // owns this disposable database, so clear it to allow direct browser login.
  await database.db
    .updateTable('app_user')
    .set({ password_change_required: false, updated_at: new Date() })
    .where('id', '=', foreign.id)
    .execute();

  const schema = await app.get(AuthSessionService).assertReady();
  if (schema !== 'm12')
    throw new Error(`Expected M12 schema, received ${schema}`);
  const readiness = await app.get(M12ApplicationReadinessService).assess();
  if (readiness !== 'media-ready')
    throw new Error(`Expected media-ready storage, received ${readiness}`);

  await app.listen({ host, port });
  process.stdout.write(
    `SAEFR_E2E_READY ${JSON.stringify({
      host,
      port,
      url: `http://${host}:${port}`,
      accounts: {
        owner: ownerUsername,
        foreign: foreignUsername,
      },
    })}\n`,
  );
}

main().catch(async (error) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`E2E server harness failed: ${message}`);
  try {
    await app?.close();
  } catch {
    // Ignore cleanup failures after startup errors.
  }
  process.exit(1);
});
