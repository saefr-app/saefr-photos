import {
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import {
  parseEnvOutArgument,
  writeStorageEnvFile,
  type StorageEnvBindings,
} from './storage-operator-cli.js';

const identity: StorageEnvBindings = {
  storageId: 'a1111111-1111-4111-8111-111111111111',
  originalsBindingId: 'a2222222-2222-4222-8222-222222222222',
  thumbnailsBindingId: 'a3333333-3333-4333-8333-333333333333',
};

const expectedContents = [
  `STORAGE_ID=${identity.storageId}`,
  `STORAGE_ORIGINALS_BINDING_ID=${identity.originalsBindingId}`,
  `STORAGE_THUMBNAILS_BINDING_ID=${identity.thumbnailsBindingId}`,
  '',
].join('\n');

const temporaryDirectories: string[] = [];

async function temporaryDirectory(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'saefr-env-out-'));
  temporaryDirectories.push(directory);
  return directory;
}

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

describe('storage operator --env-out', () => {
  it('writes exactly the three binding variables with mode 0o600', async () => {
    const directory = await temporaryDirectory();
    const target = join(directory, 'storage.env');

    await writeStorageEnvFile(target, identity);

    expect(await readFile(target, 'utf8')).toBe(expectedContents);
    expect((await lstat(target)).mode & 0o777).toBe(0o600);
  });

  it('replaces an existing empty file but not a populated one', async () => {
    const directory = await temporaryDirectory();
    const empty = join(directory, 'empty.env');
    const populated = join(directory, 'populated.env');
    await writeFile(empty, '');
    await writeFile(populated, 'DO_NOT_TOUCH=1\n');

    await writeStorageEnvFile(empty, identity);
    expect(await readFile(empty, 'utf8')).toBe(expectedContents);

    await expect(writeStorageEnvFile(populated, identity)).rejects.toThrow();
    expect(await readFile(populated, 'utf8')).toBe('DO_NOT_TOUCH=1\n');
  });

  it('rejects a relative output path', async () => {
    await expect(
      writeStorageEnvFile('config/storage.env', identity),
    ).rejects.toThrow('absolute');
  });

  it('rejects a symlinked target without following it', async () => {
    const directory = await temporaryDirectory();
    const real = join(directory, 'real.env');
    const link = join(directory, 'storage.env');
    await writeFile(real, '');
    await symlink(real, link);

    await expect(writeStorageEnvFile(link, identity)).rejects.toThrow();
    expect(await readFile(real, 'utf8')).toBe('');
  });

  it('rejects a symlinked parent component', async () => {
    const directory = await temporaryDirectory();
    const real = join(directory, 'real');
    const link = join(directory, 'link');
    await mkdir(real);
    await symlink(real, link);

    await expect(
      writeStorageEnvFile(join(link, 'storage.env'), identity),
    ).rejects.toThrow('Unsafe');
  });

  it('rejects bindings that are not distinct UUIDs', async () => {
    const directory = await temporaryDirectory();
    const target = join(directory, 'storage.env');

    await expect(
      writeStorageEnvFile(target, {
        ...identity,
        originalsBindingId: 'not-a-uuid',
      }),
    ).rejects.toThrow('invalid');
    await expect(
      writeStorageEnvFile(target, {
        ...identity,
        thumbnailsBindingId: identity.originalsBindingId,
      }),
    ).rejects.toThrow('invalid');
  });

  it('keeps ordinary provision-fresh arguments unchanged', () => {
    expect(
      parseEnvOutArgument('provision-fresh', [
        'provision-fresh',
        '--confirm-database=saefr',
        '--confirm-root=/srv/media',
      ]),
    ).toBeUndefined();
    expect(
      parseEnvOutArgument('provision-fresh', [
        'provision-fresh',
        '--confirm-database=saefr',
        '--confirm-root=/srv/media',
        '--env-out=/config/storage.env',
      ]),
    ).toBe('/config/storage.env');
    expect(
      parseEnvOutArgument('provision-fresh', [
        'provision-fresh',
        '--confirm-database=saefr',
        '--confirm-root=/srv/media',
        '--env-out=',
      ]),
    ).toBeUndefined();
    expect(
      parseEnvOutArgument('adopt-historical', [
        'adopt-historical',
        '--confirm-database=saefr',
        '--confirm-root=/srv/media',
        '--confirm-services-stopped=saefr',
        '--confirm-backup-record=abc',
      ]),
    ).toBeUndefined();
  });
});
