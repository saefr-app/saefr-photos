import { safeErrorCode } from '../errors/safe-error-code.js';
import type { MetadataQueue } from './metadata-queue.js';
import type { MetadataRepository } from './metadata.repository.js';

export interface MetadataBackfillResult {
  skipped: boolean;
  legacy: number;
  stalled: number;
  enqueued: number;
}

export interface MetadataBackfillConfig {
  sweepBatchSize: number;
  pendingStaleMs: number;
}

/**
 * Bounded reconciliation for legacy rows and interrupted enqueues.
 *
 * Legacy assets receive a pending row exactly once (ON CONFLICT DO NOTHING).
 * Stalled pending rows are re-enqueued with the same idempotent job ID after a
 * retained terminal job is removed. Redis failures are logged safely and the
 * sweep simply returns; the next interval retries.
 */
export class MetadataBackfillService {
  constructor(
    private readonly repository: Pick<
      MetadataRepository,
      | 'schemaPresent'
      | 'findLegacyAssetIds'
      | 'insertPending'
      | 'findStalledPendingAssetIds'
      | 'touchPending'
    >,
    private readonly queue: Pick<MetadataQueue, 'enqueue'>,
    private readonly config: MetadataBackfillConfig,
    private readonly warn: (message: string) => void = () => undefined,
  ) {}

  async sweep(): Promise<MetadataBackfillResult> {
    const result: MetadataBackfillResult = {
      skipped: false,
      legacy: 0,
      stalled: 0,
      enqueued: 0,
    };

    try {
      if (!(await this.repository.schemaPresent())) {
        result.skipped = true;
        return result;
      }

      const legacy = await this.repository.findLegacyAssetIds(
        this.config.sweepBatchSize,
      );
      result.legacy = legacy.length;
      if (legacy.length > 0) {
        await this.repository.insertPending(legacy);
        for (const assetId of legacy) {
          if (!(await this.queue.enqueue(assetId, { replaceTerminal: true })))
            return this.deferred(result);
          result.enqueued++;
        }
      }

      const stalled = await this.repository.findStalledPendingAssetIds(
        this.config.sweepBatchSize,
        this.config.pendingStaleMs,
      );
      result.stalled = stalled.length;
      for (const assetId of stalled) {
        if (!(await this.queue.enqueue(assetId, { replaceTerminal: true })))
          return this.deferred(result);
        await this.repository.touchPending([assetId]);
        result.enqueued++;
      }

      return result;
    } catch (error: unknown) {
      this.warn(
        `Metadata backfill sweep deferred; ${safeErrorCode(error)}`,
      );
      return result;
    }
  }

  private deferred(result: MetadataBackfillResult): MetadataBackfillResult {
    this.warn('Metadata backfill enqueue unavailable; pending rows retained');
    return result;
  }
}
