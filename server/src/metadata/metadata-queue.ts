import type { OnModuleDestroy } from '@nestjs/common';
import { Queue, type ConnectionOptions, type Job } from 'bullmq';

import {
  METADATA_JOB_NAME,
  METADATA_QUEUE_NAME,
  metadataJob,
  metadataJobId,
} from './metadata-queue.contract.js';
import type { MetadataRedisConfig } from './metadata-config.js';

export interface MetadataQueueOptions {
  /** Short producer deadlines for best-effort upload enqueues. */
  mode?: 'producer' | 'worker';
  attempts?: number;
  backoffMs?: number;
  queueName?: string;
}

export interface MetadataEnqueueOptions {
  /**
   * Remove a retained terminal job before re-adding. Backfill sweeps need this
   * because BullMQ ignores an add whose custom job ID still exists.
   */
  replaceTerminal?: boolean;
}

const PRODUCER_TIMEOUT_MS = 1_500;
const PRODUCER_CLOSE_MS = 1_000;

function retryStrategy(attempt: number): number {
  return Math.min(100 * 2 ** Math.min(attempt, 5), 2_000);
}

export function metadataProducerConnection(
  redis: MetadataRedisConfig,
): ConnectionOptions {
  return {
    host: redis.host,
    port: redis.port,
    password: redis.password,
    tls: redis.tls ? {} : undefined,
    connectTimeout: 1_500,
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
    commandTimeout: PRODUCER_TIMEOUT_MS,
    socketTimeout: 2_000,
    retryStrategy,
  };
}

export function metadataConsumerConnection(
  redis: MetadataRedisConfig,
): ConnectionOptions {
  return {
    host: redis.host,
    port: redis.port,
    password: redis.password,
    tls: redis.tls ? {} : undefined,
    connectTimeout: 2_000,
    maxRetriesPerRequest: null,
    enableOfflineQueue: true,
    retryStrategy,
  };
}

async function withDeadline<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error('Metadata queue operation timed out')),
          ms,
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Idempotent metadata job producer. Upload callers treat a `false` result as a
 * warning, never as an upload failure; the pending sweep recovers the row.
 */
export class MetadataQueue implements OnModuleDestroy {
  private queue?: Queue;
  private readonly mode: 'producer' | 'worker';
  private readonly attempts: number;
  private readonly backoffMs: number;
  private readonly queueName: string;

  constructor(
    private readonly redis: MetadataRedisConfig,
    options: MetadataQueueOptions = {},
  ) {
    this.mode = options.mode ?? 'producer';
    this.attempts = options.attempts ?? 3;
    this.backoffMs = options.backoffMs ?? 5_000;
    this.queueName = options.queueName ?? METADATA_QUEUE_NAME;
  }

  private createQueue(): Queue {
    return new Queue(this.queueName, {
      connection:
        this.mode === 'producer'
          ? metadataProducerConnection(this.redis)
          : metadataConsumerConnection(this.redis),
      prefix: this.redis.prefix,
      defaultJobOptions: {
        attempts: this.attempts,
        backoff: { type: 'exponential', delay: this.backoffMs },
        removeOnComplete: { count: 500 },
        removeOnFail: { count: 500 },
      },
    });
  }

  private connection(): Queue {
    this.queue ??= this.createQueue();
    return this.queue;
  }

  async waitUntilReady(ms = 5_000): Promise<void> {
    await withDeadline(this.connection().waitUntilReady(), ms);
  }

  async enqueue(
    assetId: string,
    options: MetadataEnqueueOptions = {},
  ): Promise<boolean> {
    const jobId = metadataJobId(assetId);
    let queue: Queue;
    try {
      queue = this.connection();
    } catch {
      return false;
    }

    try {
      const operation = (async () => {
        if (options.replaceTerminal) {
          const existing = await queue.getJob(jobId);
          if (existing) {
            const state = await existing.getState();
            if (state !== 'completed' && state !== 'failed') return true;
            try {
              await existing.remove();
            } catch {
              return false;
            }
          }
        }
        await queue.add(METADATA_JOB_NAME, metadataJob(assetId), {
          jobId,
        });
        return true;
      })();

      if (this.mode === 'producer') {
        return await withDeadline(operation, PRODUCER_TIMEOUT_MS);
      }
      return await operation;
    } catch {
      if (this.mode === 'producer') await this.reset();
      return false;
    }
  }

  /** Retained terminal jobs can block a same-ID add; expose bounded removal. */
  async removeTerminal(assetId: string): Promise<boolean> {
    try {
      const queue = this.connection();
      const job: Job | undefined = await queue.getJob(metadataJobId(assetId));
      if (!job) return true;
      const state = await job.getState();
      if (state !== 'completed' && state !== 'failed') return false;
      await job.remove();
      return true;
    } catch {
      return false;
    }
  }

  async close(): Promise<void> {
    const queue = this.queue;
    this.queue = undefined;
    if (!queue) return;
    if (this.mode === 'producer') {
      await withDeadline(queue.close(), PRODUCER_CLOSE_MS).catch(
        () => undefined,
      );
      return;
    }
    await queue.close();
  }

  async onModuleDestroy(): Promise<void> {
    await this.close();
  }

  private async reset(): Promise<void> {
    const queue = this.queue;
    this.queue = undefined;
    if (!queue) return;
    await withDeadline(queue.close(), PRODUCER_CLOSE_MS).catch(
      () => undefined,
    );
  }
}
