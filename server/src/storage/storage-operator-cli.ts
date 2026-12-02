import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, open, rename, unlink } from 'node:fs/promises';
import { dirname, isAbsolute, join, resolve } from 'node:path';

import { ConfigService } from '@nestjs/config';

import { DatabaseService } from '../database/database.service.js';
import { getMigrationStatus } from '../database/migrations/migration-runner.js';
import {
  ASSET_LIFECYCLE_MIGRATION,
  ASSET_OWNERSHIP_MIGRATION,
  AUTHENTICATION_MIGRATION,
  INITIAL_ASSET_MIGRATION,
} from '../database/migrations/migration-provider.js';
import { LinuxPhysicalStorageObserver } from './linux-physical-storage.observer.js';
import { StorageBindingProvisioner } from './storage-binding-provisioner.js';
import { StorageBindingVerifier } from './storage-binding.service.js';

function required(name: string): string {
  const value = process.env[`STORAGE_OPERATOR_${name}`];
  if (!value || value.trim() !== value)
    throw new Error('Storage operator configuration unavailable');
  return value;
}

export interface StorageEnvBindings {
  readonly storageId: string;
  readonly originalsBindingId: string;
  readonly thumbnailsBindingId: string;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The optional flag is accepted only for `provision-fresh`. */
export function parseEnvOutArgument(
  action: string,
  args: readonly string[],
): string | undefined {
  if (action !== 'provision-fresh') return undefined;
  const flag = args[3];
  if (flag === undefined) return undefined;
  if (!flag.startsWith('--env-out=')) return undefined;
  const path = flag.slice('--env-out='.length);
  return path === '' ? undefined : path;
}

async function assertNoSymlinkedParent(directory: string): Promise<void> {
  let current = '/';
  for (const part of directory.split('/').filter(Boolean)) {
    current = join(current, part);
    const info = await lstat(current);
    if (info.isSymbolicLink() || !info.isDirectory())
      throw new Error('Unsafe storage environment output path');
  }
}

/**
 * Writes only the three fresh binding identifiers to an operator-selected
 * POSIX env file. The target must be absolute and symlink-free, may not
 * overwrite a non-empty file, and is replaced atomically at mode 0o600.
 */
export async function writeStorageEnvFile(
  path: string,
  identity: StorageEnvBindings,
): Promise<void> {
  if (!isAbsolute(path) || path.includes('\0'))
    throw new Error('Storage environment output path must be absolute');
  if (
    !UUID_PATTERN.test(identity.storageId) ||
    !UUID_PATTERN.test(identity.originalsBindingId) ||
    !UUID_PATTERN.test(identity.thumbnailsBindingId) ||
    identity.originalsBindingId === identity.thumbnailsBindingId
  )
    throw new Error('Storage environment bindings are invalid');

  const target = resolve(path);
  await assertNoSymlinkedParent(dirname(target));

  try {
    const existing = await lstat(target);
    if (existing.isSymbolicLink() || !existing.isFile() || existing.size > 0)
      throw new Error('Storage environment output target is not empty');
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }

  const contents = [
    `STORAGE_ID=${identity.storageId}`,
    `STORAGE_ORIGINALS_BINDING_ID=${identity.originalsBindingId}`,
    `STORAGE_THUMBNAILS_BINDING_ID=${identity.thumbnailsBindingId}`,
    '',
  ].join('\n');
  const temporary = `${target}.${process.pid}.${randomUUID()}.tmp`;

  try {
    const handle = await open(
      temporary,
      constants.O_CREAT |
        constants.O_EXCL |
        constants.O_WRONLY |
        constants.O_NOFOLLOW,
      0o600,
    );
    try {
      await handle.writeFile(contents, 'utf8');
      await handle.chmod(0o600);
      await handle.sync();
    } finally {
      await handle.close();
    }

    // Recheck immediately before the atomic replacement so a concurrently
    // created non-empty target is never clobbered.
    try {
      const current = await lstat(target);
      if (current.isSymbolicLink() || !current.isFile() || current.size > 0)
        throw new Error('Storage environment output target is not empty');
    } catch (error: unknown) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }

    await rename(temporary, target);
  } catch (error: unknown) {
    await unlink(temporary).catch(() => undefined);
    throw error;
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const [action, databaseFlag, rootFlag, fourthFlag, fifthFlag] = args;
  const databaseName = required('POSTGRES_DB');
  const root = required('ROOT');
  const adopting = action === 'adopt-historical';
  const recovering = action === 'reestablish-location';
  const envOut = parseEnvOutArgument(action, args);
  const stoppedFlag = adopting || recovering ? fourthFlag : undefined;
  const backupFlag = adopting || recovering ? fifthFlag : undefined;
  const expectedArgvLength = adopting || recovering ? 7 : envOut ? 6 : 5;
  if (
    (action !== 'provision-fresh' && !adopting && !recovering) ||
    databaseFlag !== `--confirm-database=${databaseName}` ||
    rootFlag !== `--confirm-root=${root}` ||
    (adopting || recovering
      ? stoppedFlag !== `--confirm-services-stopped=${databaseName}` ||
        backupFlag !==
          `--confirm-backup-record=${required('BACKUP_RECORD_SHA256')}`
      : stoppedFlag !== undefined || backupFlag !== undefined) ||
    process.argv.length !== expectedArgvLength ||
    !isAbsolute(root) ||
    !process.stdin.isTTY ||
    !process.stdout.isTTY
  )
    throw new Error(
      'Interactive exact database and root confirmation required',
    );
  const port = Number(required('POSTGRES_PORT'));
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error('Storage operator configuration unavailable');

  const identity = recovering
    ? {
        storageId: required('STORAGE_ID'),
        originalsBindingId: required('ORIGINALS_BINDING_ID'),
        thumbnailsBindingId: required('THUMBNAILS_BINDING_ID'),
      }
    : {
        storageId: randomUUID(),
        originalsBindingId: randomUUID(),
        thumbnailsBindingId: randomUUID(),
      };
  const config = new ConfigService({
    POSTGRES_HOST: required('POSTGRES_HOST'),
    POSTGRES_PORT: port,
    POSTGRES_DB: databaseName,
    POSTGRES_USER: required('POSTGRES_USER'),
    POSTGRES_PASSWORD: required('POSTGRES_PASSWORD'),
    STORAGE_ROOT: root,
    STORAGE_ID: identity.storageId,
    STORAGE_ORIGINALS_BINDING_ID: identity.originalsBindingId,
    STORAGE_THUMBNAILS_BINDING_ID: identity.thumbnailsBindingId,
    STORAGE_ORIGINALS_PROFILE: 'linux-ext4-v1',
    STORAGE_THUMBNAILS_PROFILE: 'linux-ext4-v1',
  });
  const database = new DatabaseService(config);
  try {
    const status = await getMigrationStatus(database.db);
    if (
      ![
        INITIAL_ASSET_MIGRATION,
        AUTHENTICATION_MIGRATION,
        ASSET_OWNERSHIP_MIGRATION,
        ASSET_LIFECYCLE_MIGRATION,
      ].every((name) =>
        status.migrations.some(
          (migration) => migration.name === name && migration.applied,
        ),
      )
    )
      throw new Error('Storage schema unavailable');
    const observer = new LinuxPhysicalStorageObserver();
    const verifier = new StorageBindingVerifier(database, config, observer);
    const provisioner = new StorageBindingProvisioner(
      database,
      config,
      observer,
      observer,
      verifier,
    );
    if (adopting) {
      await provisioner.adoptHistorical(
        required('EVIDENCE_PATH'),
        identity,
        required('BACKUP_RECORD_SHA256'),
      );
    } else if (recovering) {
      await provisioner.reestablishControlledLocation(
        required('EVIDENCE_PATH'),
        required('BACKUP_RECORD_SHA256'),
      );
    } else {
      await provisioner.provisionFresh(identity);
    }
    if (!recovering) console.log(JSON.stringify(identity));
    else console.log('Storage location verified');
    // Never create the operator env file unless provisioning fully succeeded.
    if (envOut !== undefined) await writeStorageEnvFile(envOut, identity);
  } finally {
    await database.onModuleDestroy();
  }
}

if (process.argv[1]?.endsWith('/storage/storage-operator-cli.js')) {
  try {
    await main();
  } catch {
    // Never reveal credentials, paths, SQL details or physical identities.
    console.error(
      'Storage provisioning unavailable; inspect operator prerequisites.',
    );
    process.exitCode = 1;
  }
}
