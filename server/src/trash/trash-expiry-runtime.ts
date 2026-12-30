import { Queue, Worker, type Job } from 'bullmq';

import { safeErrorCode } from '../errors/safe-error-code.js';
import { metadataConsumerConnection } from '../metadata/metadata-queue.js';
import type { TrashExpiryConfig } from './trash-expiry-config.js';
import {
  parseTrashExpiryJob,
  TRASH_EXPIRY_JOB_NAME,
  TRASH_EXPIRY_QUEUE_NAME,
  TRASH_EXPIRY_SCHEDULER_ID,
  trashExpiryJob,
} from './trash-expiry-queue.contract.js';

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
          () => reject(new Error('Trash expiry worker operation timed out')),
          ms,
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Owns the BullMQ repeatable scheduler, consumer, startup sweep and shutdown. */
export class TrashExpiryRuntime {
  private queue?: Queue;
  private worker?: Worker;
  private runTask?: Promise<void>;
  private sweepTask?: Promise<void>;
  private initialTimer?: NodeJS.Timeout;
  private heartbeatTimer?: NodeJS.Timeout;
  private stopTask?: Promise<boolean>;
  private abort = new AbortController();
  private started = false;
  private closing = false;
  private complete = true;

  constructor(
    private readonly config: TrashExpiryConfig,
    private readonly sweeper: { sweep(signal?: AbortSignal): Promise<unknown> },
    private readonly closeResources: () => Promise<void> = async () =>
      undefined,
  ) {}

  async start(): Promise<void> {
    if (this.started || this.closing)
      throw new Error('Trash expiry worker already started or closing');
    this.started = true;
    const connection = () => metadataConsumerConnection(this.config.redis);
    this.queue = new Queue(TRASH_EXPIRY_QUEUE_NAME, {
      connection: connection(),
      prefix: this.config.redis.prefix,
    });
    try {
      await withDeadline(this.queue.waitUntilReady(), WORKER_READY_MS);
      if (this.closing) throw new Error('Trash expiry startup cancelled');
      await withDeadline(
        this.queue.upsertJobScheduler(
          TRASH_EXPIRY_SCHEDULER_ID,
          { every: this.config.intervalMs },
          {
            name: TRASH_EXPIRY_JOB_NAME,
            data: trashExpiryJob(),
            opts: {
              removeOnComplete: { count: 50 },
              removeOnFail: { count: 50 },
            },
          },
        ),
        WORKER_READY_MS,
      );

      this.worker = new Worker(
        TRASH_EXPIRY_QUEUE_NAME,
        async (job: Job) => {
          if (job.name !== TRASH_EXPIRY_JOB_NAME)
            throw new Error('Unsupported trash expiry job');
          parseTrashExpiryJob(job.data);
          return this.sweep(this.abort.signal);
        },
        {
          connection: connection(),
          prefix: this.config.redis.prefix,
          concurrency: 1,
          autorun: false,
          lockDuration: 30_000,
        },
      );
      this.worker.on('error', (error: unknown) => {
        console.error(`Trash expiry worker degraded; ${safeErrorCode(error)}`);
      });
      this.worker.on('failed', (job: Job | undefined, error: unknown) => {
        console.error(
          `Trash expiry job failed${job ? ` (${job.name})` : ''}; ${safeErrorCode(error)}`,
        );
      });
      this.worker.on('ready', () => {
        void this.heartbeat();
      });
      await withDeadline(this.worker.waitUntilReady(), WORKER_READY_MS);
      if (this.closing) throw new Error('Trash expiry startup cancelled');
      this.runTask = this.worker.run().catch((error: unknown) => {
        if (!this.closing) {
          this.complete = false;
          console.error(
            `Trash expiry worker consumer exited; ${safeErrorCode(error)}`,
          );
        }
      });
      await this.heartbeat();
      this.initialTimer = setTimeout(
        () => void this.sweep(this.abort.signal),
        INITIAL_SWEEP_DELAY_MS,
      );
      this.initialTimer.unref();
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

  sweep(signal?: AbortSignal): Promise<void> {
    if (this.closing || this.sweepTask)
      return this.sweepTask ?? Promise.resolve();
    this.sweepTask = this.sweeper
      .sweep(signal ?? this.abort.signal)
      .then(() => this.heartbeat())
      .catch((error: unknown) => {
        console.error(
          `Trash expiry sweep failed; ${safeErrorCode(error)}`,
        );
      })
      .finally(() => {
        this.sweepTask = undefined;
      });
    return this.sweepTask;
  }

  requestStop(): void {
    this.closing = true;
    this.abort.abort();
  }

  stop(): Promise<boolean> {
    if (this.stopTask) return this.stopTask;
    this.requestStop();
    if (this.initialTimer) clearTimeout(this.initialTimer);
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    this.initialTimer = undefined;
    this.heartbeatTimer = undefined;
    this.stopTask = (async () => {
      await this.sweepTask?.catch(() => undefined);
      if (this.worker) {
        try {
          await withDeadline(this.worker.close(), this.config.shutdownMs);
        } catch {
          this.complete = false;
          console.error('Trash expiry worker shutdown incomplete');
        }
      }
      await this.runTask?.catch(() => undefined);
      if (this.queue) {
        try {
          await withDeadline(this.queue.close(), this.config.shutdownMs);
        } catch {
          this.complete = false;
          console.error('Trash expiry queue shutdown incomplete');
        }
      }
      try {
        await this.closeResources();
      } catch {
        this.complete = false;
        console.error('Trash expiry resource cleanup incomplete');
      }
      if (!this.complete)
        console.error('Trash expiry worker stopped incompletely');
      return this.complete;
    })();
    return this.stopTask;
  }

  async onApplicationShutdown(): Promise<void> {
    if (!(await this.stop()))
      throw new Error('Trash expiry shutdown incomplete');
  }

  private async heartbeat(): Promise<void> {
    if (!this.config.heartbeatPath || this.closing) return;
    try {
      const { writeFile } = await import('node:fs/promises');
      await writeFile(this.config.heartbeatPath, `${new Date().toISOString()}\n`, {
        mode: 0o600,
      });
    } catch {
      // Liveness writes are best effort.
    }
  }
}
