import { Worker, type Job } from 'bullmq';

import { safeErrorCode } from '../errors/safe-error-code.js';
import type { MetadataBackfillService } from './metadata-backfill.service.js';
import type { MetadataWorkerConfig } from './metadata-config.js';
import type { MetadataProcessor } from './metadata.processor.js';
import {
  METADATA_JOB_NAME,
  METADATA_QUEUE_NAME,
  parseMetadataJob,
} from './metadata-queue.contract.js';
import { metadataConsumerConnection } from './metadata-queue.js';

const HEARTBEAT_INTERVAL_MS = 15_000;
const INITIAL_SWEEP_DELAY_MS = 1_000;
const WORKER_READY_MS = 10_000;

async function withDeadline<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error('Metadata worker operation timed out')),
          ms,
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Owns the BullMQ consumer, the bounded backfill schedule and the graceful
 * shutdown sequence. The queue producer used by the sweep is closed through
 * the injected resource cleanup together with the database pool.
 */
export class MetadataRuntime {
  private worker?: Worker;
  private runTask?: Promise<void>;
  private sweepTask?: Promise<void>;
  private initialTimer?: NodeJS.Timeout;
  private sweepTimer?: NodeJS.Timeout;
  private heartbeatTimer?: NodeJS.Timeout;
  private stopTask?: Promise<boolean>;
  private started = false;
  private closing = false;
  private complete = true;

  constructor(
    private readonly config: MetadataWorkerConfig,
    private readonly processor: Pick<MetadataProcessor, 'process'>,
    private readonly backfill: Pick<MetadataBackfillService, 'sweep'>,
    private readonly closeResources: () => Promise<void> = async () =>
      undefined,
  ) {}

  async start(): Promise<void> {
    if (this.started || this.closing)
      throw new Error('Metadata worker already started or closing');
    this.started = true;

    this.worker = new Worker(
      METADATA_QUEUE_NAME,
      async (job: Job) => {
        if (job.name !== METADATA_JOB_NAME)
          throw new Error('Unsupported metadata job');
        const data = parseMetadataJob(job.data);
        return this.processor.process(data.assetId, {
          attemptsMade: job.attemptsMade,
          attempts: job.opts.attempts ?? 1,
        });
      },
      {
        connection: metadataConsumerConnection(this.config.redis),
        prefix: this.config.redis.prefix,
        concurrency: this.config.concurrency,
        autorun: false,
        lockDuration: 30_000,
      },
    );

    this.worker.on('error', (error: unknown) => {
      console.error(`Metadata worker degraded; ${safeErrorCode(error)}`);
    });
    this.worker.on('failed', (job: Job | undefined, error: unknown) => {
      console.error(
        `Metadata job failed${job ? ` (${job.name})` : ''}; ${safeErrorCode(error)}`,
      );
    });
    this.worker.on('ready', () => {
      void this.heartbeat();
    });

    try {
      await withDeadline(this.worker.waitUntilReady(), WORKER_READY_MS);
      if (this.closing) throw new Error('Metadata worker startup cancelled');
      this.runTask = this.worker.run().catch((error: unknown) => {
        if (!this.closing) {
          this.complete = false;
          console.error(
            `Metadata worker consumer exited; ${safeErrorCode(error)}`,
          );
        }
      });
      await this.heartbeat();
      this.initialTimer = setTimeout(
        () => void this.sweep(),
        INITIAL_SWEEP_DELAY_MS,
      );
      this.initialTimer.unref();
      this.sweepTimer = setInterval(
        () => void this.sweep(),
        this.config.sweepIntervalMs,
      );
      this.sweepTimer.unref();
      this.heartbeatTimer = setInterval(
        () => void this.heartbeat(),
        HEARTBEAT_INTERVAL_MS,
      );
      this.heartbeatTimer.unref();
    } catch (error: unknown) {
      await this.stop();
      throw error;
    }
  }

  sweep(): Promise<void> {
    if (this.closing || this.sweepTask)
      return this.sweepTask ?? Promise.resolve();
    this.sweepTask = this.backfill
      .sweep()
      .then(() => this.heartbeat())
      .catch((error: unknown) => {
        console.error(
          `Metadata backfill sweep failed; ${safeErrorCode(error)}`,
        );
      })
      .finally(() => {
        this.sweepTask = undefined;
      });
    return this.sweepTask;
  }

  requestStop(): void {
    this.closing = true;
  }

  stop(): Promise<boolean> {
    if (this.stopTask) return this.stopTask;
    this.requestStop();
    if (this.initialTimer) clearTimeout(this.initialTimer);
    if (this.sweepTimer) clearInterval(this.sweepTimer);
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    this.initialTimer = undefined;
    this.sweepTimer = undefined;
    this.heartbeatTimer = undefined;

    this.stopTask = (async () => {
      await this.sweepTask?.catch(() => undefined);
      if (this.worker) {
        try {
          await withDeadline(
            this.worker.close(),
            this.config.shutdownMs,
          );
        } catch {
          this.complete = false;
          console.error('Metadata worker shutdown incomplete');
        }
      }
      await this.runTask?.catch(() => undefined);
      try {
        await this.closeResources();
      } catch (error: unknown) {
        this.complete = false;
        console.error('Metadata resource cleanup incomplete');
        void error;
      }
      if (!this.complete) console.error('Metadata worker stopped incompletely');
      return this.complete;
    })();
    return this.stopTask;
  }

  async onApplicationShutdown(): Promise<void> {
    if (!(await this.stop())) throw new Error('Metadata shutdown incomplete');
  }

  private async heartbeat(): Promise<void> {
    if (!this.config.heartbeatPath || this.closing) return;
    try {
      const { writeFile } = await import('node:fs/promises');
      await writeFile(this.config.heartbeatPath, `${new Date().toISOString()}\n`, {
        mode: 0o600,
      });
    } catch {
      // Liveness writes are best effort; the healthcheck fails closed.
    }
  }
}
