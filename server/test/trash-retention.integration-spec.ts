import { randomUUID } from 'node:crypto';

import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { type NestFastifyApplication } from '@nestjs/platform-fastify';
import { sql } from 'kysely';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { AttemptLimiter } from '../src/auth/attempt-limiter.js';
import { AuthSessionService } from '../src/auth/auth-session.service.js';
import { PasswordService } from '../src/auth/password.service.js';
import { createHttpAdapter } from '../src/http-adapter.js';
import { DatabaseService } from '../src/database/database.service.js';
import { migrateToLatest } from '../src/database/migrations/migration-runner.js';
import { testConfig } from './helpers/integration-database.js';

const origin = 'http://127.0.0.1:3000';
const password = 'isolated retention test phrase';

describe('M15 per-account Trash retention settings over localhost HTTP', () => {
  let admin: DatabaseService;
  let database: DatabaseService;
  let app: NestFastifyApplication;
  let baseUrl: string;
  let databaseName: string;
  let passwordHash: string;
  const envKeys = [
    'POSTGRES_HOST',
    'POSTGRES_PORT',
    'POSTGRES_DB',
    'POSTGRES_USER',
    'POSTGRES_PASSWORD',
    'APP_ORIGIN',
    'NODE_ENV',
    'SAEFR_TRASH_RETENTION_DAYS',
  ];
  const originalEnv = Object.fromEntries(
    envKeys.map((key) => [key, process.env[key]]),
  );

  const retentionPayload = (body: unknown) =>
    JSON.stringify(body);

  beforeAll(async () => {
    const config = testConfig();
    admin = new DatabaseService(config);
    databaseName = `saefr_m15_retention_${randomUUID().replaceAll('-', '')}`;
    await sql`create database ${sql.id(databaseName)}`.execute(admin.db);
    const isolated = new ConfigService({
      POSTGRES_HOST: '127.0.0.1',
      POSTGRES_PORT: config.getOrThrow<number>('POSTGRES_PORT'),
      POSTGRES_DB: databaseName,
      POSTGRES_USER: config.getOrThrow<string>('POSTGRES_USER'),
      POSTGRES_PASSWORD: config.getOrThrow<string>('POSTGRES_PASSWORD'),
    });
    database = new DatabaseService(isolated);
    await migrateToLatest(database.db);
    passwordHash = await new PasswordService().hash(password);
    process.env.POSTGRES_HOST = '127.0.0.1';
    process.env.POSTGRES_PORT = String(
      config.getOrThrow<number>('POSTGRES_PORT'),
    );
    process.env.POSTGRES_DB = databaseName;
    process.env.POSTGRES_USER = config.getOrThrow<string>('POSTGRES_USER');
    process.env.POSTGRES_PASSWORD =
      config.getOrThrow<string>('POSTGRES_PASSWORD');
    process.env.APP_ORIGIN = origin;
    process.env.NODE_ENV = 'test';
    delete process.env.SAEFR_TRASH_RETENTION_DAYS;

    const { AppModule } = await import('../src/app.module.js');
    const fixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app =
      fixture.createNestApplication<NestFastifyApplication>(
        createHttpAdapter(),
      );
    await app.init();
    await app.listen({ host: '127.0.0.1', port: 0 });
    const address = app.getHttpServer().address();
    if (!address || typeof address === 'string')
      throw new Error('No localhost listener');
    baseUrl = `http://127.0.0.1:${address.port}`;
  }, 30_000);

  beforeEach(async () => {
    vi.restoreAllMocks();
    vi.spyOn(app.get(AttemptLimiter), 'take').mockImplementation(() => {});
    await sql`delete from public.auth_session`.execute(database.db);
    await sql`delete from public.app_user`.execute(database.db);
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await app?.close();
    await database?.onModuleDestroy();
    if (databaseName)
      await sql`drop database ${sql.id(databaseName)}`.execute(admin.db);
    await admin?.onModuleDestroy();
    for (const [key, value] of Object.entries(originalEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  async function request(path: string, init: RequestInit = {}) {
    return fetch(`${baseUrl}${path}`, { redirect: 'manual', ...init });
  }

  async function insertUser(restricted = false) {
    const id = randomUUID();
    const username = `user${randomUUID().replaceAll('-', '').slice(0, 12)}`;
    await database.db
      .insertInto('app_user')
      .values({
        id,
        username,
        password_hash: passwordHash,
        role: 'user',
        status: 'active',
        password_change_required: restricted,
        created_at: new Date(),
        updated_at: new Date(),
      })
      .execute();
    return { id, username };
  }

  async function login(username: string) {
    const response = await request('/api/v1/auth/login', {
      method: 'POST',
      headers: {
        Origin: origin,
        'Content-Type': 'application/json',
        'X-Saefr-Login': '1',
      },
      body: JSON.stringify({ username, password }),
    });
    const body = (await response.json()) as {
      csrfToken: string;
      user: Record<string, unknown>;
    };
    return {
      response,
      body,
      cookie: response.headers.get('set-cookie')?.split(';', 1)[0] ?? '',
    };
  }

  function patch(
    cookie: string,
    csrf: string,
    body: unknown,
    headers: Record<string, string> = {},
  ): RequestInit {
    return {
      method: 'PATCH',
      headers: {
        Cookie: cookie,
        Origin: origin,
        'X-CSRF-Token': csrf,
        'Content-Type': 'application/json',
        ...headers,
      },
      body: retentionPayload(body),
    };
  }

  it('projects default retention on login and /me, persists updates, and supports disabling', async () => {
    const user = await insertUser();
    const first = await login(user.username);
    expect(first.response.status).toBe(200);
    expect(first.body.user).toMatchObject({
      id: user.id,
      trashRetentionDays: 30,
      trashRetentionDefaultDays: 30,
      trashRetentionOverrideDays: null,
    });
    const me = await request('/api/v1/me', {
      headers: { Cookie: first.cookie },
    });
    expect(me.status).toBe(200);
    expect(await me.json()).toMatchObject({
      id: user.id,
      trashRetentionDays: 30,
      trashRetentionDefaultDays: 30,
      trashRetentionOverrideDays: null,
    });

    for (const [value, expected] of [
      [7, { days: 7, override: 7 }],
      [0, { days: 0, override: 0 }],
      [3650, { days: 3650, override: 3650 }],
      [null, { days: 30, override: null }],
    ] as const) {
      const updated = await request(
        '/api/v1/me',
        patch(first.cookie, first.body.csrfToken, {
          trashRetentionDays: value,
        }),
      );
      expect(updated.status).toBe(200);
      expect(updated.headers.get('cache-control')).toBe('no-store');
      expect(await updated.json()).toEqual({
        trashRetentionDays: expected.days,
        trashRetentionDefaultDays: 30,
        trashRetentionOverrideDays: expected.override,
      });
    }

    const saved = await request(
      '/api/v1/me',
      patch(first.cookie, first.body.csrfToken, { trashRetentionDays: 14 }),
    );
    expect(saved.status).toBe(200);
    const relogin = await login(user.username);
    expect(relogin.body.user).toMatchObject({
      trashRetentionDays: 14,
      trashRetentionDefaultDays: 30,
      trashRetentionOverrideDays: 14,
    });
    const reread = await request('/api/v1/me', {
      headers: { Cookie: first.cookie },
    });
    expect(await reread.json()).toMatchObject({
      trashRetentionDays: 14,
      trashRetentionOverrideDays: 14,
    });
  });

  it('validates the exact patch body and requires Origin and CSRF', async () => {
    const user = await insertUser();
    const session = await login(user.username);
    const send = (body: unknown, headers: Record<string, string> = {}) =>
      request(
        '/api/v1/me',
        patch(session.cookie, session.body.csrfToken, body, headers),
      );

    for (const body of [
      {},
      { trashRetentionDays: 1, extra: true },
      { retentionDays: 1 },
      { trashRetentionDays: -1 },
      { trashRetentionDays: 3651 },
      { trashRetentionDays: 1.5 },
      { trashRetentionDays: '30' },
      { trashRetentionDays: true },
      [],
      null,
    ]) {
      expect((await send(body)).status).toBe(400);
    }
    expect(
      (
        await request('/api/v1/me', {
          method: 'PATCH',
          headers: {
            Cookie: session.cookie,
            Origin: origin,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ trashRetentionDays: 5 }),
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await request('/api/v1/me', {
          method: 'PATCH',
          headers: {
            Cookie: session.cookie,
            Origin: 'https://elsewhere.test',
            'X-CSRF-Token': session.body.csrfToken,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ trashRetentionDays: 5 }),
        })
      ).status,
    ).toBe(403);
    const unchanged = await request('/api/v1/me', {
      headers: { Cookie: session.cookie },
    });
    expect(await unchanged.json()).toMatchObject({
      trashRetentionOverrideDays: null,
    });
  });

  it('isolates accounts and rejects updates while a password change is required', async () => {
    const firstUser = await insertUser();
    const secondUser = await insertUser();
    const restrictedUser = await insertUser(true);
    const first = await login(firstUser.username);
    const second = await login(secondUser.username);
    const restricted = await login(restrictedUser.username);
    expect(restricted.response.status).toBe(200);
    expect(restricted.body.user).toMatchObject({
      passwordChangeRequired: true,
      trashRetentionDays: 30,
      trashRetentionOverrideDays: null,
    });

    expect(
      (
        await request(
          '/api/v1/me',
          patch(first.cookie, first.body.csrfToken, {
            trashRetentionDays: 3,
          }),
        )
      ).status,
    ).toBe(200);
    const secondMe = await request('/api/v1/me', {
      headers: { Cookie: second.cookie },
    });
    expect(await secondMe.json()).toMatchObject({
      trashRetentionDays: 30,
      trashRetentionOverrideDays: null,
    });

    const restrictedRead = await request('/api/v1/me', {
      headers: { Cookie: restricted.cookie },
    });
    expect(restrictedRead.status).toBe(200);
    expect(await restrictedRead.json()).toMatchObject({
      passwordChangeRequired: true,
      assetsAvailable: false,
      trashRetentionDays: 30,
      trashRetentionOverrideDays: null,
    });
    const rejected = await request(
      '/api/v1/me',
      patch(restricted.cookie, restricted.body.csrfToken, {
        trashRetentionDays: 5,
      }),
    );
    expect(rejected.status).toBe(403);
    const stored = await database.db
      .selectFrom('app_user')
      .select('trash_retention_days')
      .where('id', '=', restrictedUser.id)
      .executeTakeFirstOrThrow();
    expect(stored.trash_retention_days).toBeNull();

    const sessions = app.get(AuthSessionService);
    expect(
      await sessions.getTrashRetention({
        userId: firstUser.id,
        username: firstUser.username,
        role: 'user',
        sessionId: randomUUID(),
        expiresAt: new Date(Date.now() + 60_000),
        passwordChangeRequired: false,
        csrfToken: Buffer.alloc(32),
      }),
    ).toEqual({
      trashRetentionDays: 3,
      trashRetentionDefaultDays: 30,
      trashRetentionOverrideDays: 3,
    });
  });
});
