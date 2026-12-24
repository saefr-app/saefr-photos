import { Queue } from 'bullmq';
import { execFile as callback, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  SYNTHETIC_JOB,
  SYNTHETIC_SCHEDULER,
  syntheticJob,
} from '../src/worker/job-contract.js';
import { workerConfig } from '../src/worker/worker-config.js';
import { WorkerRuntime } from '../src/worker/worker-runtime.js';

const port = process.env.SAEFR_REDIS_PORT;
const password = process.env.SAEFR_REDIS_PASSWORD;
const prefix = process.env.SAEFR_REDIS_PREFIX;
if (
  !process.env.SAEFR_REDIS_TEST_CONTAINER_ID ||
  !port ||
  !password ||
  !prefix
) {
  throw new Error('Disposable Redis runner required');
}

const connection = {
  host: '127.0.0.1',
  port: Number(port),
  password,
  maxRetriesPerRequest: 1,
};
const queue = new Queue('synthetic-verification', { connection, prefix });
const runtimes: WorkerRuntime[] = [];
const execFile = promisify(callback);

// Bounded polling used for every integration assertion. Tests never rely on a
// one-shot sleep to decide a condition has been reached; each waitFor call
// provides a failure label and uses an explicit budget or DEFAULT_WAIT_MS.
// Test timeouts are explicit so load spikes fail with a useful timeout instead
// of a generic 5s vitest cancellation.
const POLL_INTERVAL_MS = 50;
const DEFAULT_WAIT_MS = 10_000;
// Runtime shutdown budgets: WorkerRuntime waits up to 5s to drain and 2s to
// close resources; src/worker/main.ts arms a 15s shutdown watchdog. Tests add
// explicit load slack on top of those production bounds.
const WORKER_SHUTDOWN_GRACE_MS = 5_000;
const WORKER_CLOSE_MS = 2_000;
const WORKER_WATCHDOG_MS = 15_000;
const LOAD_SLACK_MS = 5_000;

async function docker(...args: string[]) {
  return execFile('docker', args, { timeout: 15_000 });
}

async function waitFor(
  description: string,
  check: () => boolean | Promise<boolean>,
  timeoutMs = DEFAULT_WAIT_MS,
) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }
  throw new Error(`Timed out after ${timeoutMs}ms waiting for ${description}`);
}

beforeAll(async () => {
  await queue.waitUntilReady();
});
afterAll(async () => {
  for (const runtime of runtimes.reverse()) await runtime.stop();
  await queue.close();
});

describe('disposable Redis and BullMQ foundation', () => {
  it('refuses unavailable Redis on startup without an HTTP or database dependency', async () => {
    const original = process.env.SAEFR_REDIS_PORT;
    process.env.SAEFR_REDIS_PORT = '1';
    const runtime = new WorkerRuntime();
    process.env.SAEFR_REDIS_PORT = original;
    await expect(runtime.start()).rejects.toThrow();
    expect(runtime.diagnostics().state).toBe('stopped');
  }, 15_000);

  it('processes synthetic work, handles duplicates, and rejects malformed jobs', async () => {
    const handled: string[] = [];
    const runtime = new WorkerRuntime(
      workerConfig(process.env),
      async (job) => {
        handled.push(job.nonce);
      },
    );
    runtimes.push(runtime);
    await runtime.start();
    await runtime.enqueueSynthetic('duplicate-one');
    const first = await queue.getJob('duplicate-one');
    expect(first).toBeDefined();
    await runtime.enqueueSynthetic('duplicate-one');
    await waitFor(
      'duplicate synthetic job completion',
      async () => (await first?.getState()) === 'completed',
    );
    const duplicate = await queue.getJob('duplicate-one');
    expect(duplicate).toBeDefined();
    expect(duplicate?.data).toEqual(first?.data);
    expect(handled.filter((nonce) => nonce === first?.data.nonce)).toHaveLength(
      1,
    );
    await queue.add(
      SYNTHETIC_JOB,
      { version: 1, nonce: 'bad', path: '/private/photo' },
      { jobId: 'invalid-payload', attempts: 1 },
    );
    await waitFor(
      'malformed synthetic job rejection',
      () => runtime.diagnostics().failed >= 1,
    );
    const failed = await queue.getJob('invalid-payload');
    expect(failed?.failedReason).toBe('Invalid synthetic job');
    expect(failed?.failedReason).not.toContain('/private/photo');
    const stale = await queue.add(
      SYNTHETIC_JOB,
      { version: 0, nonce: first?.data.nonce },
      { jobId: 'stale-delayed', delay: 750, attempts: 1 },
    );
    expect(await stale.getState()).toBe('delayed');
    await waitFor(
      'delayed stale synthetic job failure',
      async () => (await stale.getState()) === 'failed',
      12_000,
    );
    expect((await queue.getJob('stale-delayed'))?.failedReason).toBe(
      'Invalid synthetic job',
    );
  }, 25_000);

  it('repairs a missing scheduler while running and on restart', async () => {
    const runtime = runtimes[0];
    expect(await queue.getJobScheduler(SYNTHETIC_SCHEDULER)).toBeDefined();
    const repairsBeforeRemoval = runtime.diagnostics().schedulerRepairs;
    await queue.removeJobScheduler(SYNTHETIC_SCHEDULER);
    expect(await queue.getJobScheduler(SYNTHETIC_SCHEDULER)).toBeUndefined();
    // Other Redis specs share the queue prefix, so a scheduler may already
    // exist before this runtime starts. Assert the removal causes a new repair
    // rather than assuming the repair counter starts at a fixed value.
    await waitFor(
      'missing scheduler repair while running',
      async () =>
        runtime.diagnostics().schedulerRepairs > repairsBeforeRemoval &&
        (await queue.getJobScheduler(SYNTHETIC_SCHEDULER)) !== undefined,
      15_000,
    );
    expect(runtime.diagnostics().schedulerRepairs).toBeGreaterThan(
      repairsBeforeRemoval,
    );
    await runtime.stop();
    const restarted = new WorkerRuntime();
    runtimes.push(restarted);
    await restarted.start();
    await restarted.enqueueSynthetic('after-restart');
    await waitFor(
      'restarted worker synthetic processing',
      () => restarted.diagnostics().processed >= 1,
      15_000,
    );
    expect(await restarted.stop()).toBe(true);
  }, 30_000);

  it('degrades during a verified Redis pause and repairs after resumption', async () => {
    const id = process.env.SAEFR_REDIS_TEST_CONTAINER_ID!;
    const info = JSON.parse((await docker('inspect', id)).stdout)[0];
    expect(info.Id).toBe(id);
    expect(info.Config.Labels['dev.saefr.purpose']).toBe(
      'm13a-disposable-redis',
    );
    const runtime = new WorkerRuntime();
    runtimes.push(runtime);
    await runtime.start();
    await docker('pause', id);
    try {
      await runtime.controlTick();
      await waitFor(
        'worker degradation during Redis pause',
        () => runtime.diagnostics().state === 'degraded',
        12_000,
      );
    } finally {
      await docker('unpause', id);
    }
    await waitFor(
      'worker recovery after Redis resume',
      () => runtime.diagnostics().state === 'ready',
      15_000,
    );
    expect(await runtime.stop()).toBe(true);
  }, 45_000);

  it('bounds silent Redis commands and repeated enqueues through producer settlement', async () => {
    const id = process.env.SAEFR_REDIS_TEST_CONTAINER_ID!;
    const runtime = new WorkerRuntime();
    runtimes.push(runtime);
    await runtime.start();
    const oldQueue = (runtime as unknown as { queue: Queue }).queue;
    const producer = await oldQueue.client;
    await docker('pause', id);
    try {
      const check = runtime.controlTick();
      await waitFor(
        'silent producer operation tracking during Redis pause',
        () => runtime.diagnostics().pendingProducerOperations > 0,
        5_000,
      );
      const pending = Array.from({ length: 12 }, (_, index) =>
        runtime.enqueueSynthetic(`silent-${index}`).then(
          () => 'accepted',
          () => 'rejected',
        ),
      );
      let settled = false;
      const allPending = Promise.all(pending).then(() => {
        settled = true;
      });
      let maxPendingProducerOperations = 0;
      let maxProducerCommandQueue = 0;
      await waitFor(
        'silent producer enqueue settlement within producer bounds',
        () => {
          const pendingOperations =
            runtime.diagnostics().pendingProducerOperations;
          const commandQueueLength = (
            producer as unknown as { commandQueue: { length: number } }
          ).commandQueue.length;
          maxPendingProducerOperations = Math.max(
            maxPendingProducerOperations,
            pendingOperations,
          );
          maxProducerCommandQueue = Math.max(
            maxProducerCommandQueue,
            commandQueueLength,
          );
          expect(pendingOperations).toBeLessThanOrEqual(4);
          expect(commandQueueLength).toBeLessThanOrEqual(4);
          return settled;
        },
        15_000,
      );
      await allPending;
      expect(maxPendingProducerOperations).toBeGreaterThan(0);
      expect(maxProducerCommandQueue).toBeGreaterThan(0);
      await check;
      await waitFor(
        'silent producer operations to settle',
        () => runtime.diagnostics().pendingProducerOperations === 0,
        10_000,
      );
      await waitFor(
        'silent producer command queue to drain',
        () =>
          (producer as unknown as { commandQueue: { length: number } })
            .commandQueue.length === 0,
        5_000,
      );
      expect(runtime.diagnostics().state).toBe('degraded');
    } finally {
      await docker('unpause', id);
    }
    await waitFor(
      'worker recovery after Redis resume',
      () => runtime.diagnostics().state === 'ready',
      15_000,
    );
    expect(await runtime.stop()).toBe(true);
  }, 45_000);

  it('closes silent Redis producer commands and reports unsettled consumer shutdown', async () => {
    const id = process.env.SAEFR_REDIS_TEST_CONTAINER_ID!;
    const runtime = new WorkerRuntime({
      ...workerConfig(process.env),
      prefix: `${prefix}_silent_stop`,
    });
    runtimes.push(runtime);
    await runtime.start();
    const producer = await (runtime as unknown as { queue: Queue }).queue
      .client;
    await docker('pause', id);
    const pending = Array.from({ length: 3 }, (_, index) =>
      runtime.enqueueSynthetic(`stop-silent-${index}`).catch(() => undefined),
    );
    try {
      await waitFor(
        'silent producer operations before shutdown',
        () => runtime.diagnostics().pendingProducerOperations > 0,
        5_000,
      );
      expect(await runtime.stop()).toBe(false);
      expect(runtime.diagnostics().state).toBe('incomplete');
      expect(runtime.diagnostics().pendingProducerOperations).toBe(0);
      await waitFor(
        'silent producer command queue drain after shutdown',
        () =>
          (producer as unknown as { commandQueue: { length: number } })
            .commandQueue.length === 0,
        5_000,
      );
    } finally {
      await docker('unpause', id);
      await Promise.all(pending);
    }
  }, 35_000);

  it('cancels startup before readiness without installing a control timer', async () => {
    const runtime = new WorkerRuntime();
    const starting = runtime.start();
    runtime.requestStop();
    await expect(starting).rejects.toThrow('startup cancelled');
    expect(runtime.diagnostics().state).toBe('stopped');
    expect(runtime.diagnostics().consumerRunning).toBe(false);
  }, 10_000);

  it('keeps degraded status when the consumer is stopped but Redis scheduler queries work', async () => {
    const runtime = new WorkerRuntime();
    runtimes.push(runtime);
    await runtime.start();
    const consumer = (
      runtime as unknown as {
        worker: {
          close: (force: boolean) => Promise<void>;
          isRunning: () => boolean;
        };
      }
    ).worker;
    // This fixture models an externally stopped consumer, not unsafe forced
    // closure underneath a pending BullMQ scheduler/fetch continuation.
    await consumer.close(false);
    await waitFor(
      'consumer process to stop running',
      () => !consumer.isRunning(),
      5_000,
    );
    await runtime.controlTick();
    expect(runtime.diagnostics().state).toBe('degraded');
    expect(runtime.diagnostics().consumerRunning).toBe(false);
    await runtime.stop();
  }, 15_000);

  it('reports incomplete shutdown after a processor exceeds the grace deadline', async () => {
    let release!: () => void;
    let entered!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const processing = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const runtime = new WorkerRuntime(
      { ...workerConfig(process.env), prefix: `${prefix}_held` },
      async () => {
        entered();
        await held;
      },
    );
    runtimes.push(runtime);
    await runtime.start();
    await runtime.enqueueSynthetic('shutdown-over-grace');
    await processing;
    try {
      expect(await runtime.stop()).toBe(false);
      expect(runtime.diagnostics().state).toBe('incomplete');
    } finally {
      release();
    }
  }, 25_000);

  it('bounds shutdown with Redis unavailable and outstanding synthetic work', async () => {
    const id = process.env.SAEFR_REDIS_TEST_CONTAINER_ID!;
    let release!: () => void;
    let entered!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const processing = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const runtime = new WorkerRuntime(
      { ...workerConfig(process.env), prefix: `${prefix}_outage` },
      async () => {
        entered();
        await held;
      },
    );
    runtimes.push(runtime);
    await runtime.start();
    await runtime.enqueueSynthetic('shutdown-redis-unavailable');
    await processing;
    await docker('pause', id);
    try {
      expect(await runtime.stop()).toBe(false);
      expect(runtime.diagnostics().state).toBe('incomplete');
    } finally {
      await docker('unpause', id);
      release();
    }
  }, 35_000);

  it('bounds concurrent synthetic work and waits for it during graceful stop', async () => {
    await runtimes.at(-1)!.stop();
    let active = 0;
    let maximum = 0;
    let release!: () => void;
    const releaseAll = new Promise<void>((resolve) => {
      release = resolve;
    });
    const runtime = new WorkerRuntime(
      { ...workerConfig(process.env), concurrency: 2 },
      async () => {
        active++;
        maximum = Math.max(maximum, active);
        try {
          await releaseAll;
        } finally {
          active--;
        }
      },
    );
    runtimes.push(runtime);
    try {
      // Enqueue before start so BullMQ's initial fetch fills both concurrency
      // slots deterministically instead of waking from an idle blocking read
      // with a single job.
      for (let index = 0; index < 6; index++)
        await queue.add(SYNTHETIC_JOB, syntheticJob(), {
          jobId: `bounded-${index}`,
        });
      await runtime.start();
      await waitFor(
        'two concurrent synthetic processors',
        () => active >= 2,
        10_000,
      );
      expect(maximum).toBeLessThanOrEqual(2);
      expect(maximum).toBe(2);
      release();
      await waitFor(
        'all concurrent synthetic work to complete',
        () => runtime.diagnostics().processed >= 6,
        15_000,
      );
      await runtime.stop();
      expect(active).toBe(0);
      expect(runtime.diagnostics().state).toBe('stopped');
    } finally {
      release();
    }
  }, 25_000);

  it('waits for an in-flight synthetic processor during graceful shutdown', async () => {
    let release!: () => void;
    let entered!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const processing = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const runtime = new WorkerRuntime(workerConfig(process.env), async () => {
      entered();
      await held;
    });
    runtimes.push(runtime);
    await runtime.start();
    await runtime.enqueueSynthetic('shutdown-held');
    await processing;
    let closed = false;
    let released = false;
    let settledBeforeRelease = false;
    const stopping = runtime.stop().then(() => {
      closed = true;
      if (!released) settledBeforeRelease = true;
    });
    let closedBeforeRelease = false;
    try {
      await waitFor(
        'worker shutdown to enter stopping state',
        () => runtime.diagnostics().state === 'stopping',
        5_000,
      );
      closedBeforeRelease = closed;
    } finally {
      released = true;
      release();
    }
    await stopping;
    expect(closedBeforeRelease).toBe(false);
    expect(settledBeforeRelease).toBe(false);
    expect(closed).toBe(true);
  }, 20_000);

  it('retains at most 100 completed synthetic jobs in an isolated queue', async () => {
    const isolatedPrefix = `${prefix}_retention`;
    const isolatedQueue = new Queue('synthetic-verification', {
      connection,
      prefix: isolatedPrefix,
    });
    const runtime = new WorkerRuntime({
      ...workerConfig(process.env),
      prefix: isolatedPrefix,
    });
    runtimes.push(runtime);
    try {
      await runtime.start();
      for (let index = 0; index < 110; index++)
        await runtime.enqueueSynthetic(`retained-${index}`);
      await waitFor(
        'retained isolated queue completion',
        async () =>
          (await (await isolatedQueue.getJob('retained-109'))?.getState()) ===
          'completed',
        15_000,
      );
      expect(await isolatedQueue.getCompletedCount()).toBeLessThanOrEqual(100);
      expect(await isolatedQueue.getJob('retained-0')).toBeUndefined();
    } finally {
      await runtime.stop();
      await isolatedQueue.close();
    }
  }, 30_000);

  it('starts a separate worker process without HTTP or database config and exits on SIGTERM', async () => {
    const child = spawn(process.execPath, ['dist/worker/main.js'], {
      cwd: process.cwd(),
      env: {
        PATH: process.env.PATH,
        SAEFR_REDIS_HOST: '127.0.0.1',
        SAEFR_REDIS_PORT: port,
        SAEFR_REDIS_PASSWORD: password,
        SAEFR_REDIS_PREFIX: `${prefix}_process`,
        SAEFR_WORKER_CONTROL_INTERVAL_MS: '1000',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    child.stdout.on('data', (chunk: Buffer) => {
      output += chunk.toString();
    });
    child.stderr.on('data', (chunk: Buffer) => {
      output += chunk.toString();
    });
    const exited = new Promise<number>((resolve, reject) => {
      child.once('error', reject);
      child.once('close', (code) => resolve(code ?? 1));
    });
    try {
      await waitFor(
        'worker process readiness output',
        () => output.includes('Synthetic worker ready'),
        15_000,
      );
      child.kill('SIGTERM');
      expect(await exited).toBe(0);
      expect(output).not.toContain(password);
      expect(output).not.toContain('POSTGRES_');
    } finally {
      if (child.exitCode === null) child.kill('SIGKILL');
    }
  }, 25_000);

  it('keeps the real process shutdown deadline through a late handle and repeated signals', async () => {
    const child = spawn(process.execPath, ['dist/worker/main.js'], {
      cwd: process.cwd(),
      env: {
        PATH: process.env.PATH,
        NODE_OPTIONS: `--require=${process.cwd()}/test/helpers/worker-late-handle.cjs`,
        SAEFR_REDIS_HOST: '127.0.0.1',
        SAEFR_REDIS_PORT: port,
        SAEFR_REDIS_PASSWORD: password,
        SAEFR_REDIS_PREFIX: `${prefix}_late_handle`,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    for (const stream of [child.stdout, child.stderr])
      stream.on('data', (chunk: Buffer) => {
        output += chunk.toString();
      });
    const exited = new Promise<number>((resolve, reject) => {
      child.once('error', reject);
      child.once('close', (code) => resolve(code ?? 1));
    });
    let hardKill: NodeJS.Timeout | undefined;
    try {
      await waitFor(
        'late-handle worker readiness output',
        () => output.includes('Synthetic worker ready'),
        15_000,
      );
      const signaledAt = Date.now();
      const exitBudgetMs = WORKER_WATCHDOG_MS + LOAD_SLACK_MS;
      hardKill = setTimeout(() => child.kill('SIGKILL'), exitBudgetMs + 2_000);
      child.kill('SIGTERM');
      await waitFor(
        'late-handle fixture arming',
        () => output.includes('Synthetic test late handle armed'),
        10_000,
      );
      child.kill('SIGINT');
      expect(await exited).toBe(1);
      expect(Date.now() - signaledAt).toBeLessThanOrEqual(exitBudgetMs);
      expect(output).toContain('Synthetic worker shutdown deadline exceeded');
      expect(output.match(/shutdown deadline exceeded/g)).toHaveLength(1);
      expect(output).not.toContain(password);
    } finally {
      if (hardKill) clearTimeout(hardKill);
      if (child.exitCode === null) child.kill('SIGKILL');
      await exited.catch(() => undefined);
    }
  }, 40_000);

  it('exits nonzero when an unresolved synthetic processor exceeds shutdown grace', async () => {
    const child = spawn(
      process.execPath,
      ['test/helpers/worker-held-processor.mjs'],
      {
        cwd: process.cwd(),
        env: {
          PATH: process.env.PATH,
          SAEFR_REDIS_HOST: '127.0.0.1',
          SAEFR_REDIS_PORT: port,
          SAEFR_REDIS_PASSWORD: password,
          SAEFR_REDIS_PREFIX: `${prefix}_held_process`,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );
    let output = '';
    for (const stream of [child.stdout, child.stderr])
      stream.on('data', (chunk: Buffer) => {
        output += chunk.toString();
      });
    const exited = new Promise<number>((resolve, reject) => {
      child.once('error', reject);
      child.once('close', (code) => resolve(code ?? 1));
    });
    let hardKill: NodeJS.Timeout | undefined;
    try {
      await waitFor(
        'held processor fixture startup',
        () => output.includes('Synthetic test processor held'),
        15_000,
      );
      const signaledAt = Date.now();
      const exitBudgetMs =
        WORKER_SHUTDOWN_GRACE_MS + WORKER_CLOSE_MS + LOAD_SLACK_MS;
      hardKill = setTimeout(() => child.kill('SIGKILL'), exitBudgetMs + 2_000);
      child.kill('SIGTERM');
      expect(await exited).toBe(1);
      expect(Date.now() - signaledAt).toBeLessThanOrEqual(exitBudgetMs);
      expect(output).toContain('Synthetic worker shutdown incomplete');
      expect(output).not.toContain(password);
    } finally {
      if (hardKill) clearTimeout(hardKill);
      if (child.exitCode === null) child.kill('SIGKILL');
      await exited.catch(() => undefined);
    }
  }, 35_000);

  it('terminates a real worker process signaled before Redis startup finishes', async () => {
    const child = spawn(process.execPath, ['dist/worker/main.js'], {
      cwd: process.cwd(),
      env: {
        PATH: process.env.PATH,
        SAEFR_REDIS_HOST: '127.0.0.1',
        SAEFR_REDIS_PORT: '1',
        SAEFR_REDIS_PREFIX: `${prefix}_starting`,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    child.stdout.on('data', (chunk: Buffer) => {
      output += chunk.toString();
    });
    child.stderr.on('data', (chunk: Buffer) => {
      output += chunk.toString();
    });
    const exited = new Promise<number>((resolve, reject) => {
      child.once('error', reject);
      child.once('close', (code) => resolve(code ?? 1));
    });
    try {
      await waitFor(
        'pre-startup signal worker starting output',
        () => output.includes('Synthetic worker starting'),
        10_000,
      );
      child.kill('SIGTERM');
      expect(await exited).toBe(0);
      expect(output).not.toContain('Synthetic worker ready');
    } finally {
      if (child.exitCode === null) child.kill('SIGKILL');
    }
  }, 20_000);
});
