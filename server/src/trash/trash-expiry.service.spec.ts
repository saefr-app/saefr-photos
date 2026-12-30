import { describe, expect, it, vi } from 'vitest';

import type { AssetDeletionAcceptanceRepository } from '../assets/asset-deletion-acceptance.repository.js';
import type { AssetDeletionExecutor } from '../assets/asset-deletion.executor.js';
import type { DatabaseService } from '../database/database.service.js';
import type { StorageBinding } from '../storage/storage-binding.service.js';
import { TrashExpiryService } from './trash-expiry.service.js';

const binding = {
  singleton: true,
  storage_id: '00000000-0000-4000-8000-000000000001',
  originals_binding_id: '00000000-0000-4000-8000-000000000002',
  thumbnails_binding_id: '00000000-0000-4000-8000-000000000003',
  storage_layout_version: 1,
} as StorageBinding;

function service(
  options: {
    database?: DatabaseService;
    acceptance?: Partial<AssetDeletionAcceptanceRepository>;
    executor?: Partial<AssetDeletionExecutor>;
    verify?: () => Promise<StorageBinding>;
    batchSize?: number;
  } = {},
) {
  const acceptExpired = vi.fn();
  const acceptance = {
    acceptExpired,
    ...options.acceptance,
  } as unknown as AssetDeletionAcceptanceRepository;
  const execute = vi.fn();
  const executor = {
    execute,
    ...options.executor,
  } as unknown as AssetDeletionExecutor;
  const assertVerified = options.verify ?? vi.fn(async () => binding);
  const verifier = { assertVerified };
  const instance = new TrashExpiryService(
    options.database ?? ({} as DatabaseService),
    acceptance,
    executor,
    verifier,
    30,
    options.batchSize ?? 100,
  );
  return { instance, acceptExpired, execute, assertVerified };
}

describe('TrashExpiryService fail-closed orchestration', () => {
  it('makes no database or deletion calls when storage verification fails', async () => {
    const database = {
      get db(): never {
        throw new Error('Database must not be touched when verification fails');
      },
    } as unknown as DatabaseService;
    const { instance, acceptExpired, execute } = service({
      database,
      verify: vi.fn(async () => {
        throw new Error('storage binding unavailable');
      }),
    });
    await expect(instance.sweep()).resolves.toEqual({
      verified: false,
      candidates: 0,
      accepted: 0,
      completed: 0,
      pending: 0,
      failed: 0,
    });
    expect(acceptExpired).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
  });

  it('returns immediately when the signal is already aborted', async () => {
    const abort = new AbortController();
    abort.abort();
    const { instance, assertVerified } = service();
    await expect(instance.sweep(abort.signal)).resolves.toMatchObject({
      verified: false,
      candidates: 0,
    });
    expect(assertVerified).not.toHaveBeenCalled();
  });
});
