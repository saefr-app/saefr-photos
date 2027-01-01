import { spawn, execFile as execFileCallback } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFile = promisify(execFileCallback);

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const webRoot = resolve(scriptDirectory, '..');
const serverRoot = resolve(webRoot, '../server');

const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
const containerName = `saefr-e2e-${suffix}`;
const database = `saefr_e2e_${suffix}`;
const databaseUser = 'saefr_e2e';
const databasePassword = randomBytes(24).toString('hex');
const ownerUsername = `e2e_owner_${suffix}`;
const ownerPassword = `E2e-owner-${randomBytes(18).toString('hex')}`;
const foreignUsername = `e2e_foreign_${suffix}`;
const foreignPassword = `E2e-foreign-${randomBytes(18).toString('hex')}`;

let containerId;
let storageRoot;
let apiChild;
let webChild;
let playwrightChild;
let interrupted = false;
let apiReady;

const children = new Set();

function delay(ms) {
  return new Promise((done) => setTimeout(done, ms));
}

function requireFile(path, hint) {
  if (!existsSync(path)) throw new Error(hint);
}

async function docker(...args) {
  return execFile('docker', args, { timeout: 120_000 });
}

function isOwnedContainer(container) {
  return (
    container?.Name === `/${containerName}` &&
    container.Config.Image === 'postgres:18' &&
    container.Config.Labels['dev.saefr.purpose'] === 'playwright-e2e' &&
    container.Config.Env.includes(`POSTGRES_DB=${database}`) &&
    container.Config.Env.includes(`POSTGRES_USER=${databaseUser}`) &&
    container.Config.Env.includes(`POSTGRES_PASSWORD=${databasePassword}`) &&
    container.HostConfig.AutoRemove &&
    container.HostConfig.Tmpfs?.['/var/lib/postgresql'] &&
    container.Mounts.every((mount) => mount.Type === 'tmpfs')
  );
}

async function reservePort() {
  const server = createServer();
  await new Promise((done, fail) => {
    server.once('error', fail);
    server.listen(0, '127.0.0.1', done);
  });
  const address = server.address();
  if (!address || typeof address === 'string')
    throw new Error('Could not reserve a loopback port');
  await new Promise((done) => server.close(() => done()));
  return address.port;
}

async function terminate(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  children.delete(child);
  const closed = new Promise((done) => child.once('close', done));
  if (process.platform === 'win32') {
    await new Promise((done) => {
      const killer = spawn(
        'taskkill',
        ['/pid', String(child.pid), '/T', '/F'],
        { stdio: 'ignore' },
      );
      killer.once('error', done);
      killer.once('close', done);
    });
    await Promise.race([closed, delay(5000)]);
    return;
  }
  child.kill('SIGTERM');
  await Promise.race([closed, delay(5000)]);
  if (child.exitCode === null && child.signalCode === null) {
    child.kill('SIGKILL');
    await Promise.race([closed, delay(2000)]);
  }
}

async function terminateChildren() {
  for (const child of [...children]) await terminate(child);
}

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(signal, () => {
    interrupted = true;
    process.exitCode = 1;
    void terminateChildren();
  });
}

async function waitForDatabase() {
  for (let attempt = 0; attempt < 60; attempt++) {
    if (interrupted) throw new Error('E2E run interrupted');
    try {
      await docker(
        'exec',
        containerId,
        'pg_isready',
        '-U',
        databaseUser,
        '-d',
        database,
      );
      return;
    } catch {
      await delay(1000);
    }
  }
  throw new Error(
    'Disposable PostgreSQL did not become ready within 60 seconds',
  );
}

function forwardLines(stream, label, onLine) {
  let buffer = '';
  stream.setEncoding('utf8');
  stream.on('data', (chunk) => {
    buffer += chunk;
    let index = buffer.indexOf('\n');
    while (index !== -1) {
      const line = buffer.slice(0, index).replace(/\r$/, '');
      buffer = buffer.slice(index + 1);
      onLine(line);
      index = buffer.indexOf('\n');
    }
  });
  stream.on('end', () => {
    if (buffer) onLine(buffer.replace(/\r$/, ''));
  });
}

function startApi(env) {
  const child = spawn(
    process.execPath,
    [join(serverRoot, 'test/e2e/server-harness.mjs')],
    {
      cwd: serverRoot,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  apiChild = child;
  children.add(child);
  const ready = new Promise((resolveReady, rejectReady) => {
    let settled = false;
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) rejectReady(error);
      else resolveReady(value);
    };
    const timer = setTimeout(
      () => finish(new Error('API harness startup timed out')),
      120_000,
    );
    const handleLine = (line) => {
      if (line.startsWith('SAEFR_E2E_READY ')) {
        try {
          finish(null, JSON.parse(line.slice('SAEFR_E2E_READY '.length)));
        } catch {
          finish(new Error('API harness emitted invalid readiness data'));
        }
        return;
      }
      process.stdout.write(`[api] ${line}\n`);
    };
    forwardLines(child.stdout, 'api', handleLine);
    forwardLines(child.stderr, 'api', (line) => {
      process.stderr.write(`[api:err] ${line}\n`);
    });
    child.once('error', (error) =>
      finish(new Error(`Could not start API harness: ${error.message}`)),
    );
    child.once('close', (code) => {
      children.delete(child);
      finish(
        new Error(
          `API harness exited before becoming ready (code ${code ?? 'unknown'})`,
        ),
      );
    });
  });
  apiReady = ready;
  return ready;
}

function startWeb(port, apiPort) {
  const child = spawn(
    process.execPath,
    [
      join(webRoot, 'node_modules/vite/bin/vite.js'),
      'preview',
      '--host',
      '127.0.0.1',
      '--port',
      String(port),
      '--strictPort',
    ],
    {
      cwd: webRoot,
      env: {
        ...process.env,
        VITE_PORT: String(port),
        VITE_API_TARGET: `http://127.0.0.1:${apiPort}`,
        VITE_DEMO_MODE: 'false',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  webChild = child;
  children.add(child);
  forwardLines(child.stdout, 'web', (line) => {
    process.stdout.write(`[web] ${line}\n`);
  });
  forwardLines(child.stderr, 'web', (line) => {
    process.stderr.write(`[web:err] ${line}\n`);
  });
  child.once('error', () => undefined);
  child.once('close', () => children.delete(child));
  return child;
}

async function waitForWeb(url, child) {
  for (let attempt = 0; attempt < 240; attempt++) {
    if (interrupted) throw new Error('E2E run interrupted');
    if (child.exitCode !== null)
      throw new Error('Web preview server exited before becoming ready');
    try {
      const response = await fetch(url, {
        redirect: 'manual',
        signal: AbortSignal.timeout(1000),
      });
      if (response.status < 500) return;
    } catch {
      // Vite is still starting.
    }
    await delay(250);
  }
  throw new Error('Web preview server did not become ready within 60 seconds');
}

async function buildServer() {
  requireFile(
    join(serverRoot, 'node_modules/@nestjs/cli/bin/nest.js'),
    'Server dependencies are missing. Run npm ci in server/.',
  );
  await rm(join(serverRoot, 'dist'), { recursive: true, force: true });
  await rm(join(serverRoot, 'tsconfig.build.tsbuildinfo'), { force: true });
  await new Promise((done, fail) => {
    const child = spawn(
      process.execPath,
      [join(serverRoot, 'node_modules/@nestjs/cli/bin/nest.js'), 'build'],
      { cwd: serverRoot, env: process.env, stdio: 'inherit' },
    );
    child.once('error', fail);
    child.once('close', (code) => {
      if (code === 0) done();
      else fail(new Error(`Server build failed with exit code ${code}`));
    });
  });
}

async function buildWeb() {
  requireFile(
    join(webRoot, 'node_modules/vite/bin/vite.js'),
    'Web dependencies are missing. Run npm ci in web/.',
  );
  await rm(join(webRoot, 'build'), { recursive: true, force: true });
  await new Promise((done, fail) => {
    const child = spawn(
      process.execPath,
      [join(webRoot, 'node_modules/vite/bin/vite.js'), 'build'],
      {
        cwd: webRoot,
        env: { ...process.env, VITE_DEMO_MODE: 'false' },
        stdio: 'inherit',
      },
    );
    child.once('error', fail);
    child.once('close', (code) => {
      if (code === 0) done();
      else fail(new Error(`Web build failed with exit code ${code}`));
    });
  });
}

async function stopOwnedContainer() {
  try {
    const inspected = JSON.parse(
      (await docker('inspect', containerName)).stdout,
    )[0];
    if (
      !isOwnedContainer(inspected) ||
      (containerId && inspected.Id !== containerId)
    ) {
      console.error(
        `Could not verify disposable container ${containerName}; inspect it before manual cleanup.`,
      );
      process.exitCode = 1;
    } else {
      await docker('stop', '--timeout', '1', inspected.Id);
      console.log(`Removed disposable container ${containerName}`);
    }
  } catch (error) {
    if (
      error &&
      typeof error === 'object' &&
      'stderr' in error &&
      typeof error.stderr === 'string' &&
      /no such object/i.test(error.stderr)
    ) {
      // Docker already removed it, or it was never created.
    } else {
      console.error(
        `Could not verify or remove disposable container ${containerName}; inspect it before manual cleanup.`,
      );
      process.exitCode = 1;
    }
  }
}

async function main() {
  requireFile(
    join(webRoot, 'node_modules/@playwright/test/cli.js'),
    'Playwright is not installed. Run npm ci in web/.',
  );
  requireFile(
    join(webRoot, 'node_modules/vite/bin/vite.js'),
    'Web dependencies are missing. Run npm ci in web/.',
  );

  await buildServer();
  if (interrupted) throw new Error('E2E run interrupted');
  await buildWeb();
  if (interrupted) throw new Error('E2E run interrupted');

  const result = await docker(
    'run',
    '--detach',
    '--rm',
    '--name',
    containerName,
    '--label',
    'dev.saefr.purpose=playwright-e2e',
    '--tmpfs',
    '/var/lib/postgresql:rw,nosuid,size=256m',
    '--publish',
    '127.0.0.1::5432',
    '--env',
    `POSTGRES_DB=${database}`,
    '--env',
    `POSTGRES_USER=${databaseUser}`,
    '--env',
    `POSTGRES_PASSWORD=${databasePassword}`,
    'postgres:18',
  );
  containerId = result.stdout.trim();

  const inspected = JSON.parse((await docker('inspect', containerName)).stdout)[0];
  const binding = inspected.NetworkSettings.Ports['5432/tcp']?.[0];
  if (
    inspected.Id !== containerId ||
    !isOwnedContainer(inspected) ||
    binding?.HostIp !== '127.0.0.1' ||
    !/^[1-9][0-9]*$/.test(binding.HostPort ?? '')
  ) {
    throw new Error('Disposable PostgreSQL isolation check failed');
  }

  await waitForDatabase();
  if (interrupted) throw new Error('E2E run interrupted');

  const databasePort = binding.HostPort;
  const apiPort = await reservePort();
  const webPort = await reservePort();
  const apiUrl = `http://127.0.0.1:${apiPort}`;
  const webUrl = `http://127.0.0.1:${webPort}`;
  storageRoot = await mkdtemp(join(tmpdir(), 'saefr-e2e-'));

  console.log(
    `Starting disposable PostgreSQL 18 in ${containerName} on localhost:${databasePort}`,
  );

  const apiEnv = {
    ...process.env,
    NODE_ENV: 'test',
    HOST: '127.0.0.1',
    PORT: String(apiPort),
    APP_ORIGIN: webUrl,
    TRUST_PROXY: 'false',
    POSTGRES_HOST: '127.0.0.1',
    POSTGRES_PORT: databasePort,
    POSTGRES_DB: database,
    POSTGRES_USER: databaseUser,
    POSTGRES_PASSWORD: databasePassword,
    MIGRATION_POSTGRES_HOST: '127.0.0.1',
    MIGRATION_POSTGRES_PORT: databasePort,
    MIGRATION_POSTGRES_DB: database,
    MIGRATION_POSTGRES_USER: databaseUser,
    MIGRATION_POSTGRES_PASSWORD: databasePassword,
    STORAGE_ROOT: storageRoot,
    STORAGE_ID: randomUUID(),
    STORAGE_ORIGINALS_BINDING_ID: randomUUID(),
    STORAGE_THUMBNAILS_BINDING_ID: randomUUID(),
    STORAGE_ORIGINALS_PROFILE: 'linux-ext4-v1',
    STORAGE_THUMBNAILS_PROFILE: 'linux-ext4-v1',
    SAEFR_E2E_FILESYSTEM_ID: randomUUID(),
    SAEFR_E2E_OWNER_USERNAME: ownerUsername,
    SAEFR_E2E_OWNER_PASSWORD: ownerPassword,
    SAEFR_E2E_FOREIGN_USERNAME: foreignUsername,
    SAEFR_E2E_FOREIGN_PASSWORD: foreignPassword,
    // No Redis is provisioned for the disposable E2E environment; disable the
    // optional metadata producer instead of waiting on connection timeouts.
    SAEFR_REDIS_PORT: 'disabled',
  };

  const readyPromise = startApi(apiEnv);
  const webServer = startWeb(webPort, apiPort);
  const [api] = await Promise.all([
    readyPromise,
    waitForWeb(webUrl, webServer),
  ]);
  if (!api?.url) throw new Error('API harness did not report its URL');
  if (interrupted) throw new Error('E2E run interrupted');

  const playwright = spawn(
    process.execPath,
    [
      join(webRoot, 'node_modules/@playwright/test/cli.js'),
      'test',
      ...process.argv.slice(2),
    ],
    {
      cwd: webRoot,
      env: {
        ...process.env,
        SAEFR_E2E_BASE_URL: webUrl,
        SAEFR_E2E_API_URL: apiUrl,
        SAEFR_E2E_OWNER_USERNAME: ownerUsername,
        SAEFR_E2E_OWNER_PASSWORD: ownerPassword,
        SAEFR_E2E_FOREIGN_USERNAME: foreignUsername,
        SAEFR_E2E_FOREIGN_PASSWORD: foreignPassword,
      },
      stdio: 'inherit',
    },
  );
  playwrightChild = playwright;
  children.add(playwright);
  const exitCode = await new Promise((done, fail) => {
    playwright.once('error', fail);
    playwright.once('close', (code) => {
      children.delete(playwright);
      done(code ?? 1);
    });
  });
  process.exitCode = interrupted ? 1 : exitCode;
}

try {
  await main();
} catch (error) {
  // execFile errors include the full docker command, including its password.
  if (error && typeof error === 'object' && 'cmd' in error) {
    console.error(
      'Docker command failed during E2E setup or execution',
    );
  } else {
    console.error(error instanceof Error ? error.message : String(error));
  }
  process.exitCode = 1;
} finally {
  // Avoid lingering promises from the startup waiters during teardown.
  void apiReady?.catch(() => undefined);
  await terminateChildren();
  await stopOwnedContainer();
  if (storageRoot) {
    try {
      await rm(storageRoot, {
        recursive: true,
        force: true,
        maxRetries: 10,
        retryDelay: 200,
      });
    } catch {
      console.error(`Could not remove temporary E2E storage ${storageRoot}`);
      process.exitCode = 1;
    }
  }
  if (interrupted) process.exitCode = 1;
}
