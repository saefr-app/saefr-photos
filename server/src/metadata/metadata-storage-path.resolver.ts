import { posix } from 'node:path';

import { ConfigService } from '@nestjs/config';

import { StorageBindingVerifier } from '../storage/storage-binding.service.js';
import { roleLocation } from '../storage/storage-marker.js';

const FORMATS: Readonly<Record<string, string>> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Resolves the read-only original path only after the fail-closed storage
 * identity verifier accepts both role bindings. The stored path must be the
 * exact originals location for this asset; arbitrary database paths are never
 * opened by the extractor.
 */
export class MetadataStoragePathResolver {
  constructor(
    private readonly verifier: Pick<StorageBindingVerifier, 'assertVerified'>,
    private readonly config: Pick<ConfigService, 'getOrThrow'>,
  ) {}

  async resolve(asset: {
    id: string;
    mime_type: string;
    storage_path: string;
  }): Promise<string> {
    await this.verifier.assertVerified();

    const extension = FORMATS[asset.mime_type];
    if (!extension || !UUID.test(asset.id))
      throw new Error('Metadata storage target unavailable');

    const storagePath = asset.storage_path;
    if (storagePath.includes('\0'))
      throw new Error('Metadata storage target unavailable');

    const expectedName = `${asset.id.toLowerCase()}${extension}`;
    if (posix.basename(storagePath) !== expectedName)
      throw new Error('Metadata storage target unavailable');

    const originals = roleLocation(
      this.config.getOrThrow<string>('STORAGE_ROOT'),
      process.cwd(),
      'originals',
    );
    if (posix.dirname(storagePath) !== originals)
      throw new Error('Metadata storage target unavailable');

    return storagePath;
  }
}
