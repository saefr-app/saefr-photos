import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { link, lstat, mkdir, open, readFile, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

import {
  locationFingerprint,
  roleLocation,
  serializeStorageMarker,
} from '../../dist/storage/storage-marker.js';

const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MARKER_NAME = '.saefr-storage.json';

function missing(error) {
  return error?.code === 'ENOENT';
}

class StorageInputTooLarge extends Error {}

/**
 * Minimal synthetic storage set for the browser E2E harness. The production
 * Linux ext4 observer and `/proc/self/fd` bound provider are not available on
 * Windows or macOS; this pair keeps the same marker/binding contract and
 * publication/removal semantics while mapping roles to ordinary directories.
 */
export async function provisionTestStorage(storageRoot, ids) {
  const roles = ['originals', 'thumbnails'];
  const locations = {};
  for (const role of roles) {
    const directory = join(storageRoot, role);
    await mkdir(directory, { recursive: true });
    const location = roleLocation(storageRoot, process.cwd(), role);
    locations[role] = location;
    await writeFile(
      join(directory, MARKER_NAME),
      serializeStorageMarker({
        version: 2,
        storage_id: ids.storage,
        binding_id: role === 'originals' ? ids.originals : ids.thumbnails,
        role,
        physical_identity: {
          format: 'linux-ext4-handle-v1',
          profile: 'linux-ext4-v1',
          filesystem_uuid: ids.filesystem,
          directory_handle_type: 1,
          directory_handle_hex: role === 'originals' ? 'aabb' : 'ccdd',
          location_sha256: locationFingerprint(location, role),
        },
      }),
    );
  }
  return locations;
}

export function createSyntheticObserver(storageRoot, ids) {
  if (!UUID.test(ids.filesystem)) throw new Error('Invalid test filesystem id');
  async function observeRole(role) {
    if (role !== 'originals' && role !== 'thumbnails')
      throw new Error('Invalid storage role');
    const markerBytes = await readFile(join(storageRoot, role, MARKER_NAME));
    return {
      markerBytes,
      identity: {
        format: 'linux-ext4-handle-v1',
        profile: 'linux-ext4-v1',
        filesystem_uuid: ids.filesystem,
        directory_handle_type: 1,
        directory_handle_hex: role === 'originals' ? 'aabb' : 'ccdd',
      },
    };
  }
  return {
    observe(role, _location) {
      return observeRole(role);
    },
    observePinned(role, _location, _directory) {
      return observeRole(role);
    },
  };
}

export class PortableStorageProvider {
  capabilities = {
    bindingObservation: true,
    exclusiveStaging: true,
    noReplacePublication: true,
    regularFileOpen: true,
    exactRemoval: true,
    authoritativeAbsence: true,
    deletionDurability: true,
  };

  constructor(verifier, config) {
    this.verifier = verifier;
    this.config = config;
    this.owned = new Map();
  }

  root() {
    return this.config.getOrThrow('STORAGE_ROOT');
  }

  roleDirectory(role) {
    if (role !== 'originals' && role !== 'thumbnails')
      throw new Error('Invalid storage role');
    return join(this.root(), role);
  }

  assertExpected(actual, expected) {
    if (
      expected &&
      (actual.storage_id !== expected.storage_id ||
        actual.originals_binding_id !== expected.originals_binding_id ||
        actual.thumbnails_binding_id !== expected.thumbnails_binding_id ||
        actual.storage_layout_version !== expected.storage_layout_version)
    )
      throw new Error('Storage binding unavailable');
  }

  async verifyBinding() {
    return this.verifier.assertVerified();
  }

  async pin(role, expected) {
    const binding = await this.verifier.assertVerified();
    this.assertExpected(binding, expected);
    const directory = this.roleDirectory(role);
    const info = await lstat(directory);
    if (!info.isDirectory() || info.isSymbolicLink())
      throw new Error('Storage path unavailable');
    return binding;
  }

  async recheck(role, expected) {
    this.assertExpected(await this.verifier.assertVerified(), expected);
  }

  name(target) {
    if (
      !UUID.test(target.assetId) ||
      !['.jpg', '.png', '.webp'].includes(target.extension) ||
      (target.role !== 'originals' && target.role !== 'thumbnails') ||
      (target.role === 'thumbnails' && target.extension !== '.jpg')
    )
      throw new Error('Invalid logical storage target');
    return `${target.assetId}${target.extension}`;
  }

  async syncFile(handle) {
    try {
      await handle.sync();
    } catch (error) {
      // Windows can reject fsync on a read-only handle even though the data
      // was written through a separate writable handle. The Linux CI target
      // still exercises real fsync; other platforms never ignore it.
      if (
        process.platform !== 'win32' ||
        !['EPERM', 'EACCES', 'EINVAL', 'EBADF', 'ENOTSUP'].includes(
          error?.code,
        )
      )
        throw error;
    }
  }

  async syncDirectory(role) {
    // Directory fsync is not portable (Windows rejects it, and some non-Linux
    // filesystems reject it too); this synthetic provider tolerates those
    // platform-specific rejections while still propagating unexpected I/O
    // errors, and verifies the binding for every operation.
    let handle;
    try {
      handle = await open(this.roleDirectory(role), constants.O_RDONLY);
      await handle.sync();
    } catch (error) {
      if (
        ![
          'EPERM',
          'EISDIR',
          'EINVAL',
          'EBADF',
          'ENOTSUP',
          'EACCES',
        ].includes(error?.code)
      )
        throw error;
    } finally {
      await handle?.close().catch(() => undefined);
    }
  }

  async publish(target, attemptId, source, beforePublish) {
    if (!UUID.test(attemptId)) return { status: 'unavailable', durable: false };
    let stagePath;
    let object;
    let linkAttempted = false;
    let inputError;
    let emptyInput = false;
    try {
      const destinationName = this.name(target);
      await this.pin(target.role);
      const directory = this.roleDirectory(target.role);
      const destination = join(directory, destinationName);
      const stageName = `.${target.assetId}.${attemptId}.${randomUUID()}.uploading`;
      stagePath = join(directory, stageName);
      const handle = await open(
        stagePath,
        constants.O_CREAT |
          constants.O_EXCL |
          constants.O_WRONLY |
          (constants.O_NOFOLLOW ?? 0),
        0o600,
      );
      const chunks = [];
      let size = 0;
      try {
        const limit = new Transform({
          transform(chunk, _encoding, callback) {
            size += chunk.length;
            if (size > MAX_UPLOAD_BYTES) {
              callback(new StorageInputTooLarge());
              return;
            }
            if (beforePublish) chunks.push(Buffer.from(chunk));
            callback(null, chunk);
          },
        });
        const destinationStream = handle.createWriteStream({ autoClose: true });
        let firstFault;
        let sourcePremature = false;
        source.once('error', () => {
          firstFault ??= 'source';
        });
        source.once('close', () => {
          if (!source.readableEnded) sourcePremature = true;
        });
        destinationStream.once('error', () => {
          firstFault ??= 'destination';
        });
        try {
          await pipeline(source, limit, destinationStream);
        } catch (error) {
          if (
            (firstFault === 'source' ||
              (sourcePremature && firstFault !== 'destination')) &&
            !(error instanceof StorageInputTooLarge)
          ) {
            inputError = error;
          }
          throw error;
        }
        if (size === 0) {
          emptyInput = true;
          throw new Error('Empty storage input');
        }
        if (beforePublish) {
          try {
            await beforePublish(Buffer.concat(chunks));
          } catch (error) {
            inputError = error;
            throw error;
          }
        }
      } finally {
        await handle.close().catch(() => undefined);
      }
      const syncHandle = await open(stagePath, constants.O_RDONLY);
      try {
        await this.syncFile(syncHandle);
      } finally {
        await syncHandle.close();
      }
      await this.recheck(target.role);
      object = {
        target,
        attemptId,
        byteLength: size,
        receiptId: randomUUID(),
      };
      this.owned.set(object.receiptId, {
        receipt: object,
        stageName,
        targetName: destinationName,
      });
      linkAttempted = true;
      await link(stagePath, destination);
      await this.syncDirectory(target.role);
      await this.recheck(target.role);
      return { status: 'published', object, durable: true };
    } catch (error) {
      source.destroy();
      if (linkAttempted && error?.code !== 'EEXIST') {
        return { status: 'uncertain', object, durable: false };
      }
      if (object) this.owned.delete(object.receiptId);
      if (stagePath) {
        try {
          await unlink(stagePath);
        } catch (cleanupError) {
          if (!missing(cleanupError))
            return { status: 'uncertain', durable: false };
        }
      }
      if (emptyInput) return { status: 'empty_input', durable: false };
      if (inputError !== undefined)
        return { status: 'input_error', error: inputError, durable: false };
      return {
        status:
          error instanceof StorageInputTooLarge
            ? 'too_large'
            : error?.code === 'EEXIST'
              ? 'collision'
              : 'unavailable',
        durable: false,
      };
    }
  }

  async open(target) {
    let handle;
    try {
      const name = this.name(target);
      await this.pin(target.role);
      const path = join(this.roleDirectory(target.role), name);
      handle = await open(
        path,
        constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0),
      );
      const info = await handle.stat();
      if (!info.isFile()) throw new Error('Storage target is not a regular file');
      await this.recheck(target.role);
      return {
        status: 'opened',
        stream: handle.createReadStream({ autoClose: true }),
        size: info.size,
      };
    } catch (error) {
      await handle?.close().catch(() => undefined);
      if (missing(error)) {
        try {
          await this.recheck(target.role);
          return { status: 'absent' };
        } catch {
          return { status: 'unavailable' };
        }
      }
      return { status: 'unavailable' };
    }
  }

  async removeExact(target, expected) {
    let removalAttempted = false;
    try {
      const name = this.name(target);
      await this.pin(target.role, expected);
      const path = join(this.roleDirectory(target.role), name);
      try {
        const info = await lstat(path);
        if (!info.isFile() || info.isSymbolicLink())
          return { status: 'unavailable', durable: false };
      } catch (error) {
        if (!missing(error)) throw error;
        await this.syncDirectory(target.role);
        await this.recheck(target.role, expected);
        return { status: 'absent', durable: true };
      }
      try {
        removalAttempted = true;
        await unlink(path);
      } catch (error) {
        if (!missing(error)) return { status: 'uncertain', durable: false };
      }
      await this.syncDirectory(target.role);
      await this.recheck(target.role, expected);
      return { status: 'removed', durable: true };
    } catch {
      return {
        status: removalAttempted ? 'uncertain' : 'unavailable',
        durable: false,
      };
    }
  }

  async removeExactGuarded(target, expected, guard) {
    if (!guard || !expected) return { status: 'unavailable', durable: false };
    if (!(await guard.observe()) || !guard.canDispatch())
      return { status: 'unavailable', durable: false };
    return this.removeExact(target, expected);
  }

  async confirmDirectoryPersistence(role, expected) {
    try {
      await this.pin(role, expected);
      await this.syncDirectory(role);
      await this.recheck(role, expected);
      return { status: 'durable' };
    } catch {
      return { status: 'unavailable' };
    }
  }

  async confirmDirectoryPersistenceGuarded(role, expected, guard) {
    if (!guard || !expected) return { status: 'unavailable' };
    if (!(await guard.observe()) || !guard.canDispatch())
      return { status: 'unavailable' };
    return this.confirmDirectoryPersistence(role, expected);
  }

  ownedStage(receipt) {
    const entry = this.owned.get(receipt.receiptId);
    return entry?.receipt === receipt ? entry : undefined;
  }

  async sameFile(entry, role) {
    const directory = this.roleDirectory(role);
    const [stage, target] = await Promise.all([
      lstat(join(directory, entry.stageName)),
      lstat(join(directory, entry.targetName)),
    ]);
    if (!stage.isFile() || !target.isFile()) return false;
    if (stage.ino !== 0 && target.ino !== 0) {
      return (
        stage.dev === target.dev &&
        stage.ino === target.ino &&
        stage.nlink >= 2
      );
    }
    return stage.size === target.size;
  }

  async compensateOwned(receipt) {
    const entry = this.ownedStage(receipt);
    if (!entry) return { status: 'unavailable', durable: false };
    try {
      await this.pin(receipt.target.role);
      if (!(await this.sameFile(entry, receipt.target.role)))
        return { status: 'unavailable', durable: false };
      const directory = this.roleDirectory(receipt.target.role);
      await unlink(join(directory, entry.targetName));
      await this.syncDirectory(receipt.target.role);
      await this.recheck(receipt.target.role);
      await unlink(join(directory, entry.stageName));
      await this.syncDirectory(receipt.target.role);
      await this.recheck(receipt.target.role);
      this.owned.delete(receipt.receiptId);
      return { status: 'removed', durable: true };
    } catch {
      return { status: 'uncertain', durable: false };
    }
  }

  async releaseOwned(receipt) {
    const entry = this.ownedStage(receipt);
    if (!entry) return { status: 'unavailable' };
    try {
      await this.pin(receipt.target.role);
      if (!(await this.sameFile(entry, receipt.target.role)))
        return { status: 'unavailable' };
      const directory = this.roleDirectory(receipt.target.role);
      await unlink(join(directory, entry.stageName));
      await this.syncDirectory(receipt.target.role);
      await this.recheck(receipt.target.role);
      this.owned.delete(receipt.receiptId);
      return { status: 'durable' };
    } catch {
      return { status: 'uncertain' };
    }
  }
}
