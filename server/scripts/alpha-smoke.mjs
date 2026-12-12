#!/usr/bin/env node
/**
 * Repeatable W2-W6 backend alpha smoke test.
 *
 * This script talks to an already-running API. It never starts services, mounts
 * disks, runs migrations, or reads `.env`. Configuration comes from environment
 * variables only:
 *
 *   SAEFR_API_URL          API origin (default http://127.0.0.1:3000)
 *   SAEFR_ORIGIN           Exact Origin header (default http://localhost:5173)
 *   SAEFR_ADMIN_USERNAME   Administrator username (required)
 *   SAEFR_ADMIN_PASSWORD   Administrator password (required)
 *   SAEFR_SMOKE_TIMEOUT_MS Per-request timeout (optional, default 30000)
 *
 * Usage:
 *   node scripts/alpha-smoke.mjs [--skip-w6]
 *
 * The script creates one 1x1 PNG asset, exercises upload/list/thumbnail/original,
 * the Trash lifecycle, and permanent deletion. Unless --skip-w6 is passed it also
 * creates a timestamped ordinary user and disables it. Passwords, cookies and
 * CSRF tokens are never printed; failures print only a step name, HTTP status and
 * a sanitized server message.
 */

import { randomBytes } from 'node:crypto';

// A minimal, valid 1x1 PNG. The server preserves original bytes exactly.
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

const UUID_SOURCE =
  '[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';
const UUID_PATTERN = new RegExp(`^${UUID_SOURCE}$`);
const ETAG_PATTERN = new RegExp(
  `^"asset-lifecycle:(${UUID_SOURCE}):(0|[1-9][0-9]*)"$`,
);
const CSRF_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]{2,63}$/;

class StepFailure extends Error {
  constructor(label, detail) {
    const safeDetail = redact(detail)
      .replace(/[\u0000-\u001f\u007f]/g, ' ')
      .slice(0, 200);
    super(`${label}: ${safeDetail}`);
    this.name = 'StepFailure';
    this.label = label;
    this.detail = safeDetail;
  }
}

const steps = [];
const secrets = new Set();

const session = {
  cookies: new Map(),
  sessionCookieName: null,
  csrfToken: null,
  assetId: null,
  assetDeleted: false,
};

let apiBase;
let origin;
let adminUsername;
let adminCanonicalUsername;
let adminPassword;
let timeoutMs;
let skipW6;

function printUsage() {
  console.log(`Usage: node scripts/alpha-smoke.mjs [--skip-w6]

Environment:
  SAEFR_API_URL           API origin (default: http://127.0.0.1:3000)
  SAEFR_ORIGIN            Exact Origin header (default: http://localhost:5173)
  SAEFR_ADMIN_USERNAME    Administrator username (required)
  SAEFR_ADMIN_PASSWORD    Administrator password (required)
  SAEFR_SMOKE_TIMEOUT_MS  Per-request timeout in ms (default: 30000)

The script creates and permanently deletes one 1x1 PNG asset. By default it
also creates a timestamped ordinary user and disables it; --skip-w6 omits
those W6 checks. It prints no passwords, cookie values or CSRF tokens.

Run it only against a disposable alpha database with the API already running.
It does not load .env, start services, mount disks or run migrations.`);
}

function configError(message) {
  console.error(`Configuration error: ${message}`);
  console.error('Run with --help for usage.');
  process.exit(1);
}

function addSecret(value) {
  if (typeof value === 'string' && value.length > 0) secrets.add(value);
}

function redact(value) {
  let text = String(value);
  for (const secret of [...secrets].sort((a, b) => b.length - a.length)) {
    text = text.split(secret).join('[redacted]');
  }
  return text;
}

function fail(label, detail) {
  throw new StepFailure(label, detail);
}

function assert(label, condition, detail) {
  if (!condition) fail(label, detail);
}

function parseOrigin(name, raw) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    configError(`${name} must be a valid http(s) origin`);
  }
  if (!['http:', 'https:'].includes(url.protocol)) {
    configError(`${name} must use http or https`);
  }
  if (url.username || url.password) {
    configError(`${name} must not contain credentials`);
  }
  if (url.pathname !== '/' || url.search || url.hash) {
    configError(`${name} must be an exact origin with no path or query`);
  }
  return url.origin;
}

function parseArgs(argv) {
  if (argv.includes('--help') || argv.includes('-h')) {
    printUsage();
    process.exit(0);
  }
  const unknown = argv.filter((arg) => arg !== '--skip-w6');
  if (unknown.length > 0) {
    console.error(`Unknown argument: ${unknown[0]}`);
    console.error('Run with --help for usage.');
    process.exit(1);
  }
  return { skipW6: argv.includes('--skip-w6') };
}

function loadConfiguration() {
  apiBase = parseOrigin(
    'SAEFR_API_URL',
    process.env.SAEFR_API_URL || 'http://127.0.0.1:3000',
  );
  origin = parseOrigin(
    'SAEFR_ORIGIN',
    process.env.SAEFR_ORIGIN || 'http://localhost:5173',
  );

  adminUsername = process.env.SAEFR_ADMIN_USERNAME;
  if (!adminUsername || adminUsername.trim() === '') {
    configError('SAEFR_ADMIN_USERNAME is required');
  }
  adminCanonicalUsername = adminUsername.trim().toLowerCase();
  if (!USERNAME_PATTERN.test(adminCanonicalUsername)) {
    configError('SAEFR_ADMIN_USERNAME is not a valid username');
  }

  adminPassword = process.env.SAEFR_ADMIN_PASSWORD;
  if (typeof adminPassword !== 'string' || adminPassword.length === 0) {
    configError('SAEFR_ADMIN_PASSWORD is required');
  }
  addSecret(adminPassword);

  const rawTimeout = process.env.SAEFR_SMOKE_TIMEOUT_MS;
  timeoutMs = 30_000;
  if (rawTimeout !== undefined) {
    if (!/^[1-9][0-9]*$/.test(rawTimeout)) {
      configError('SAEFR_SMOKE_TIMEOUT_MS must be a positive integer');
    }
    timeoutMs = Number(rawTimeout);
    if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1000) {
      configError('SAEFR_SMOKE_TIMEOUT_MS must be at least 1000');
    }
  }
}

function setCookieHeaders(response) {
  if (typeof response.headers.getSetCookie === 'function') {
    return response.headers.getSetCookie();
  }
  const single = response.headers.get('set-cookie');
  return single ? [single] : [];
}

function captureCookies(response) {
  for (const raw of setCookieHeaders(response)) {
    const parts = raw.split(';');
    const pair = parts[0];
    const separator = pair.indexOf('=');
    if (separator <= 0) continue;
    const name = pair.slice(0, separator).trim();
    const value = pair.slice(separator + 1).trim();
    if (!name) continue;

    let expired = false;
    for (const attribute of parts.slice(1)) {
      const trimmed = attribute.trim();
      const equals = trimmed.indexOf('=');
      if (equals <= 0) continue;
      if (trimmed.slice(0, equals).trim().toLowerCase() === 'max-age') {
        const maxAge = Number(trimmed.slice(equals + 1).trim());
        if (Number.isFinite(maxAge) && maxAge <= 0) expired = true;
      }
    }

    if (expired || value === '') {
      session.cookies.delete(name);
    } else {
      session.cookies.set(name, value);
      addSecret(value);
    }
  }
}

function cookieHeader() {
  return [...session.cookies]
    .map(([name, value]) => `${name}=${value}`)
    .join('; ');
}

function safeNetworkReason(error) {
  if (error && typeof error === 'object') {
    if (error.name === 'TimeoutError' || error.name === 'AbortError') {
      return 'request timed out';
    }
    const cause = error.cause;
    if (cause && typeof cause === 'object' && typeof cause.code === 'string') {
      if (/^[A-Z0-9_]+$/.test(cause.code)) {
        return `connection failed (${cause.code})`;
      }
    }
  }
  return 'connection failed';
}

function responseMessage(response) {
  if (!response.text) return '';
  let message = '';
  try {
    const body = JSON.parse(response.text);
    if (body && typeof body === 'object' && !Array.isArray(body)) {
      if (typeof body.message === 'string') {
        message = body.message;
      } else if (Array.isArray(body.message)) {
        message = body.message
          .filter((part) => typeof part === 'string')
          .join('; ');
      } else if (typeof body.error === 'string') {
        message = body.error;
      }
    }
  } catch {
    // Non-JSON error bodies are intentionally reduced to the HTTP status.
  }
  return redact(message)
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .slice(0, 200);
}

async function call(label, path, options = {}) {
  const {
    method = 'GET',
    authenticated = true,
    csrf = false,
    json,
    form,
    headers: extraHeaders = {},
  } = options;

  const headers = { ...extraHeaders };
  if (authenticated) {
    const cookies = cookieHeader();
    if (cookies) headers.Cookie = cookies;
  }
  if (method !== 'GET' && method !== 'HEAD') {
    headers.Origin = origin;
    if (csrf) {
      if (!session.csrfToken) {
        fail(label, 'no CSRF token is available for a state-changing request');
      }
      headers['X-CSRF-Token'] = session.csrfToken;
    }
  }

  let body;
  if (json !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(json);
  } else if (form !== undefined) {
    // Let fetch set the multipart Content-Type and boundary.
    body = form;
  }

  let response;
  try {
    response = await fetch(`${apiBase}${path}`, {
      method,
      headers,
      body,
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    fail(label, `no HTTP response (${safeNetworkReason(error)})`);
  }

  captureCookies(response);

  let bytes;
  try {
    bytes = Buffer.from(await response.arrayBuffer());
  } catch (error) {
    fail(label, `no complete HTTP response (${safeNetworkReason(error)})`);
  }

  return {
    status: response.status,
    headers: response.headers,
    bytes,
    text: bytes.toString('utf8'),
  };
}

function ensureStatus(label, response, allowed) {
  if (!allowed.includes(response.status)) {
    const message = responseMessage(response);
    fail(label, `HTTP ${response.status}${message ? ` — ${message}` : ''}`);
  }
}

function requireJson(label, response) {
  try {
    const value = JSON.parse(response.text);
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return value;
    }
  } catch {
    // Fall through to the safe failure below.
  }
  return fail(label, 'response was not a JSON object');
}

function record(step, label, detail) {
  step.checks.push({ label, result: 'PASS', detail: redact(detail) });
}

function lifecycleEtag(label, response, assetId) {
  const header = response.headers.get('etag');
  if (!header) fail(label, 'response did not include a lifecycle ETag');
  const match = ETAG_PATTERN.exec(header);
  if (!match || match[1] !== assetId) {
    fail(label, 'lifecycle ETag is missing, weak or malformed');
  }
  return { etag: header, version: match[2] };
}

function requireAssetId(label, value) {
  assert(
    label,
    typeof value === 'string' && UUID_PATTERN.test(value),
    'missing or invalid asset id',
  );
  return value;
}

function requireUserId(label, value) {
  assert(
    label,
    typeof value === 'string' && UUID_PATTERN.test(value),
    'missing or invalid user id',
  );
  return value;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function findAssetInCollection(label, collectionPath, assetId) {
  let cursor = null;
  for (let page = 1; page <= 20; page += 1) {
    const query = new URLSearchParams({ limit: '100' });
    if (cursor !== null) query.set('cursor', cursor);
    const response = await call(label, `${collectionPath}?${query}`);
    ensureStatus(label, response, [200]);
    const body = requireJson(label, response);
    assert(label, Array.isArray(body.items), 'unexpected asset list shape');
    const match = body.items.find((item) => item && item.id === assetId);
    if (match) return { match, pages: page };
    if (body.next_cursor === null) return null;
    assert(
      label,
      typeof body.next_cursor === 'string' && body.next_cursor.length > 0,
      'invalid pagination cursor',
    );
    cursor = body.next_cursor;
  }
  return fail(label, 'asset not found within 20 pages');
}

async function assertAssetAbsentFromFirstPage(label, collectionPath, assetId) {
  const response = await call(label, `${collectionPath}?limit=100`);
  ensureStatus(label, response, [200]);
  const body = requireJson(label, response);
  assert(label, Array.isArray(body.items), 'unexpected asset list shape');
  assert(
    label,
    !body.items.some((item) => item && item.id === assetId),
    'permanently deleted asset is still listed',
  );
}

async function findUserInList(label, username) {
  let offset = 0;
  for (let page = 1; page <= 20; page += 1) {
    const response = await call(
      label,
      `/api/v1/users?limit=100&offset=${offset}`,
    );
    ensureStatus(label, response, [200]);
    const body = requireJson(label, response);
    assert(label, Array.isArray(body.items), 'unexpected users list shape');
    const match = body.items.find((item) => item && item.username === username);
    if (match) return { match, pages: page };
    if (body.items.length < 100) return null;
    offset += body.items.length;
  }
  return fail(label, 'user not found within 20 pages');
}

async function healthStep(step) {
  const response = await call('GET /health/ready', '/health/ready', {
    authenticated: false,
  });
  ensureStatus('GET /health/ready', response, [200]);
  const body = requireJson('GET /health/ready', response);
  assert(
    'GET /health/ready',
    body.status === 'ok',
    'readiness status is not ok',
  );
  assert(
    'GET /health/ready',
    body.database === 'connected',
    'database is not reported as connected',
  );
  record(step, 'GET /health/ready', 'HTTP 200 · database=connected');
}

async function authStep(step) {
  const login = await call('POST /api/v1/auth/login', '/api/v1/auth/login', {
    method: 'POST',
    authenticated: false,
    headers: { 'X-Saefr-Login': '1' },
    json: { username: adminUsername, password: adminPassword },
  });

  if (login.status !== 200) {
    let hint = '';
    if (login.status === 403) {
      hint = ' — check SAEFR_ORIGIN matches the server APP_ORIGIN';
    } else if (login.status === 401) {
      hint = ' — check SAEFR_ADMIN_USERNAME and SAEFR_ADMIN_PASSWORD';
    }
    fail('POST /api/v1/auth/login', `HTTP ${login.status}${hint}`);
  }

  const loginBody = requireJson('POST /api/v1/auth/login', login);
  assert(
    'POST /api/v1/auth/login',
    typeof loginBody.csrfToken === 'string' &&
      CSRF_PATTERN.test(loginBody.csrfToken),
    'login response did not include a valid CSRF token',
  );
  assert(
    'POST /api/v1/auth/login',
    loginBody.user && typeof loginBody.user === 'object',
    'login response did not include a user',
  );
  const userId = requireUserId('POST /api/v1/auth/login', loginBody.user.id);
  assert(
    'POST /api/v1/auth/login',
    loginBody.user.role === 'admin',
    'the configured account is not an administrator',
  );
  assert(
    'POST /api/v1/auth/login',
    loginBody.user.username === adminCanonicalUsername,
    'the canonical administrator username did not match',
  );
  assert(
    'POST /api/v1/auth/login',
    loginBody.user.passwordChangeRequired === false,
    'the administrator must change its password before running smoke checks',
  );
  assert(
    'POST /api/v1/auth/login',
    session.cookies.size > 0,
    'login did not set a session cookie',
  );

  session.sessionCookieName = [...session.cookies.keys()][0] || null;
  session.csrfToken = loginBody.csrfToken;
  addSecret(loginBody.csrfToken);
  record(
    step,
    'POST /api/v1/auth/login',
    'HTTP 200 · admin session + CSRF token',
  );

  const me = await call('GET /api/v1/me', '/api/v1/me');
  ensureStatus('GET /api/v1/me', me, [200]);
  const meBody = requireJson('GET /api/v1/me', me);
  assert('GET /api/v1/me', meBody.id === userId, 'session user id changed');
  assert(
    'GET /api/v1/me',
    meBody.role === 'admin',
    'session role is not admin',
  );
  assert(
    'GET /api/v1/me',
    meBody.username === adminCanonicalUsername,
    'session username did not match',
  );
  assert(
    'GET /api/v1/me',
    typeof meBody.csrfToken === 'string' && CSRF_PATTERN.test(meBody.csrfToken),
    'session response did not include a valid CSRF token',
  );
  assert(
    'GET /api/v1/me',
    meBody.assetsAvailable === true,
    'assets are not available for this administrator',
  );
  session.csrfToken = meBody.csrfToken;
  addSecret(meBody.csrfToken);
  record(step, 'GET /api/v1/me', 'HTTP 200 · authenticated admin');

  const anonymous = await call(
    'GET /api/v1/me without a session',
    '/api/v1/me',
    {
      authenticated: false,
    },
  );
  ensureStatus('GET /api/v1/me without a session', anonymous, [401]);
  record(step, 'GET /api/v1/me without a session', 'HTTP 401');

  const noCsrf = await call(
    'POST /api/v1/auth/logout without X-CSRF-Token',
    '/api/v1/auth/logout',
    { method: 'POST' },
  );
  ensureStatus('POST /api/v1/auth/logout without X-CSRF-Token', noCsrf, [403]);
  record(
    step,
    'POST /api/v1/auth/logout without X-CSRF-Token',
    'HTTP 403 · rejected before handler',
  );

  const stillValid = await call(
    'GET /api/v1/me after rejected mutation',
    '/api/v1/me',
  );
  ensureStatus('GET /api/v1/me after rejected mutation', stillValid, [200]);
  record(
    step,
    'GET /api/v1/me after rejected mutation',
    'HTTP 200 · session not revoked',
  );
}

async function uploadAndMediaStep(step) {
  const filename = `alpha-smoke-${Date.now()}.png`;
  const form = new FormData();
  form.append('file', new Blob([PNG_1X1], { type: 'image/png' }), filename);

  const upload = await call(
    'POST /api/v1/assets/upload (multipart field `file`)',
    '/api/v1/assets/upload',
    { method: 'POST', csrf: true, form },
  );
  ensureStatus(
    'POST /api/v1/assets/upload (multipart field `file`)',
    upload,
    [201],
  );
  const uploadBody = requireJson(
    'POST /api/v1/assets/upload (multipart field `file`)',
    upload,
  );
  const assetId = requireAssetId(
    'POST /api/v1/assets/upload (multipart field `file`)',
    uploadBody.id,
  );
  assert(
    'POST /api/v1/assets/upload (multipart field `file`)',
    uploadBody.filename === filename,
    'uploaded filename did not match',
  );
  assert(
    'POST /api/v1/assets/upload (multipart field `file`)',
    uploadBody.mime_type === 'image/png',
    'uploaded MIME type did not match',
  );
  assert(
    'POST /api/v1/assets/upload (multipart field `file`)',
    uploadBody.size === PNG_1X1.length,
    'uploaded size did not match the source bytes',
  );

  const uploadEtag = lifecycleEtag(
    'POST /api/v1/assets/upload (multipart field `file`)',
    upload,
    assetId,
  );
  assert(
    'POST /api/v1/assets/upload (multipart field `file`)',
    uploadEtag.version === '0',
    'expected lifecycle version 0 after upload',
  );
  session.assetId = assetId;
  record(
    step,
    'POST /api/v1/assets/upload (multipart field `file`)',
    `HTTP 201 · ${PNG_1X1.length} bytes · ETag v0`,
  );

  const listed = await findAssetInCollection(
    'GET /api/v1/assets (paginated list)',
    '/api/v1/assets',
    assetId,
  );
  assert(
    'GET /api/v1/assets (paginated list)',
    listed,
    'uploaded asset is missing from the active list',
  );
  assert(
    'GET /api/v1/assets (paginated list)',
    listed.match.filename === filename,
    'listed filename did not match',
  );
  assert(
    'GET /api/v1/assets (paginated list)',
    listed.match.mime_type === 'image/png',
    'listed MIME type did not match',
  );
  assert(
    'GET /api/v1/assets (paginated list)',
    listed.match.lifecycle_version === '0',
    'listed lifecycle version did not match',
  );
  record(
    step,
    'GET /api/v1/assets (paginated list)',
    `HTTP 200 · present after ${listed.pages} page(s)`,
  );

  const thumbnail = await call(
    'GET /api/v1/assets/:id/thumbnail',
    `/api/v1/assets/${assetId}/thumbnail`,
  );
  ensureStatus('GET /api/v1/assets/:id/thumbnail', thumbnail, [200]);
  assert(
    'GET /api/v1/assets/:id/thumbnail',
    thumbnail.bytes.length > 0,
    'thumbnail response was empty',
  );
  assert(
    'GET /api/v1/assets/:id/thumbnail',
    (thumbnail.headers.get('content-type') || '').startsWith('image/jpeg'),
    'thumbnail response was not JPEG',
  );
  assert(
    'GET /api/v1/assets/:id/thumbnail',
    thumbnail.bytes[0] === 0xff && thumbnail.bytes[1] === 0xd8,
    'thumbnail bytes are not a JPEG stream',
  );
  record(
    step,
    'GET /api/v1/assets/:id/thumbnail',
    `HTTP 200 · ${thumbnail.bytes.length} JPEG bytes`,
  );

  const original = await call(
    'GET /api/v1/assets/:id/original',
    `/api/v1/assets/${assetId}/original`,
  );
  ensureStatus('GET /api/v1/assets/:id/original', original, [200]);
  assert(
    'GET /api/v1/assets/:id/original',
    (original.headers.get('content-type') || '').startsWith('image/png'),
    'original response was not PNG',
  );
  assert(
    'GET /api/v1/assets/:id/original',
    original.bytes.length === PNG_1X1.length &&
      Buffer.compare(original.bytes, PNG_1X1) === 0,
    'original bytes differ from the uploaded PNG',
  );
  record(
    step,
    'GET /api/v1/assets/:id/original',
    `HTTP 200 · ${original.bytes.length} bytes · exact match`,
  );
}

async function trashLifecycleStep(step) {
  const assetId = session.assetId;
  assert(
    'Trash lifecycle',
    typeof assetId === 'string',
    'no uploaded asset to exercise',
  );

  const metadata = await call(
    'GET /api/v1/assets/:id (lifecycle ETag)',
    `/api/v1/assets/${assetId}`,
  );
  ensureStatus('GET /api/v1/assets/:id (lifecycle ETag)', metadata, [200]);
  const metadataBody = requireJson(
    'GET /api/v1/assets/:id (lifecycle ETag)',
    metadata,
  );
  assert(
    'GET /api/v1/assets/:id (lifecycle ETag)',
    metadataBody.id === assetId,
    'asset metadata id did not match',
  );
  let etag = lifecycleEtag(
    'GET /api/v1/assets/:id (lifecycle ETag)',
    metadata,
    assetId,
  );
  assert(
    'GET /api/v1/assets/:id (lifecycle ETag)',
    etag.version === '0',
    'unexpected ETag version before Trash',
  );
  record(
    step,
    'GET /api/v1/assets/:id (lifecycle ETag)',
    'HTTP 200 · strong ETag v0',
  );

  const trashed = await call(
    'POST /api/v1/assets/:id/trash (If-Match)',
    `/api/v1/assets/${assetId}/trash`,
    { method: 'POST', csrf: true, headers: { 'If-Match': etag.etag } },
  );
  ensureStatus('POST /api/v1/assets/:id/trash (If-Match)', trashed, [200]);
  const trashedBody = requireJson(
    'POST /api/v1/assets/:id/trash (If-Match)',
    trashed,
  );
  assert(
    'POST /api/v1/assets/:id/trash (If-Match)',
    trashedBody.id === assetId &&
      trashedBody.state === 'trashed' &&
      trashedBody.lifecycle_version === '1' &&
      typeof trashedBody.trashed_at === 'string',
    'unexpected soft-delete response',
  );
  etag = lifecycleEtag(
    'POST /api/v1/assets/:id/trash (If-Match)',
    trashed,
    assetId,
  );
  assert(
    'POST /api/v1/assets/:id/trash (If-Match)',
    etag.version === '1',
    'unexpected ETag version after soft delete',
  );
  record(
    step,
    'POST /api/v1/assets/:id/trash (If-Match)',
    'HTTP 200 · v0 → v1 · state=trashed',
  );

  const inTrash = await findAssetInCollection(
    'GET /api/v1/assets/trash (paginated list)',
    '/api/v1/assets/trash',
    assetId,
  );
  assert(
    'GET /api/v1/assets/trash (paginated list)',
    inTrash,
    'soft-deleted asset is missing from Trash',
  );
  assert(
    'GET /api/v1/assets/trash (paginated list)',
    inTrash.match.lifecycle_version === '1' &&
      typeof inTrash.match.trashed_at === 'string',
    'Trash list item did not include the expected lifecycle fields',
  );
  record(
    step,
    'GET /api/v1/assets/trash (paginated list)',
    `HTTP 200 · present after ${inTrash.pages} page(s)`,
  );

  const restored = await call(
    'POST /api/v1/assets/:id/restore (If-Match)',
    `/api/v1/assets/${assetId}/restore`,
    { method: 'POST', csrf: true, headers: { 'If-Match': etag.etag } },
  );
  ensureStatus('POST /api/v1/assets/:id/restore (If-Match)', restored, [200]);
  const restoredBody = requireJson(
    'POST /api/v1/assets/:id/restore (If-Match)',
    restored,
  );
  assert(
    'POST /api/v1/assets/:id/restore (If-Match)',
    restoredBody.id === assetId &&
      restoredBody.state === 'active' &&
      restoredBody.lifecycle_version === '2' &&
      restoredBody.trashed_at === null,
    'unexpected restore response',
  );
  etag = lifecycleEtag(
    'POST /api/v1/assets/:id/restore (If-Match)',
    restored,
    assetId,
  );
  assert(
    'POST /api/v1/assets/:id/restore (If-Match)',
    etag.version === '2',
    'unexpected ETag version after restore',
  );
  record(
    step,
    'POST /api/v1/assets/:id/restore (If-Match)',
    'HTTP 200 · v1 → v2 · state=active',
  );

  const trashedAgain = await call(
    'POST /api/v1/assets/:id/trash (second, If-Match)',
    `/api/v1/assets/${assetId}/trash`,
    { method: 'POST', csrf: true, headers: { 'If-Match': etag.etag } },
  );
  ensureStatus(
    'POST /api/v1/assets/:id/trash (second, If-Match)',
    trashedAgain,
    [200],
  );
  const trashedAgainBody = requireJson(
    'POST /api/v1/assets/:id/trash (second, If-Match)',
    trashedAgain,
  );
  assert(
    'POST /api/v1/assets/:id/trash (second, If-Match)',
    trashedAgainBody.state === 'trashed' &&
      trashedAgainBody.lifecycle_version === '3',
    'unexpected second soft-delete response',
  );
  etag = lifecycleEtag(
    'POST /api/v1/assets/:id/trash (second, If-Match)',
    trashedAgain,
    assetId,
  );
  assert(
    'POST /api/v1/assets/:id/trash (second, If-Match)',
    etag.version === '3',
    'unexpected ETag version after second soft delete',
  );
  record(
    step,
    'POST /api/v1/assets/:id/trash (second, If-Match)',
    'HTTP 200 · v2 → v3 · state=trashed',
  );

  const deleted = await call(
    'DELETE /api/v1/assets/:id (If-Match)',
    `/api/v1/assets/${assetId}`,
    { method: 'DELETE', csrf: true, headers: { 'If-Match': etag.etag } },
  );
  ensureStatus('DELETE /api/v1/assets/:id (If-Match)', deleted, [200, 202]);
  const receipt = requireJson('DELETE /api/v1/assets/:id (If-Match)', deleted);
  assert(
    'DELETE /api/v1/assets/:id (If-Match)',
    receipt.asset_id === assetId,
    'deletion receipt asset id did not match',
  );
  assert(
    'DELETE /api/v1/assets/:id (If-Match)',
    receipt.status === 'pending' || receipt.status === 'completed',
    'deletion receipt status was not recognized',
  );
  assert(
    'DELETE /api/v1/assets/:id (If-Match)',
    deleted.headers.get('location') === `/api/v1/assets/deletions/${assetId}`,
    'deletion response did not include the expected Location header',
  );
  session.assetDeleted = true;
  record(
    step,
    'DELETE /api/v1/assets/:id (If-Match)',
    `HTTP ${deleted.status} · receipt=${receipt.status}`,
  );

  const receiptLabel = 'GET /api/v1/assets/deletions/:assetId';
  const readReceipt = async () => {
    const response = await call(
      receiptLabel,
      `/api/v1/assets/deletions/${assetId}`,
    );
    ensureStatus(receiptLabel, response, [200]);
    const body = requireJson(receiptLabel, response);
    assert(
      receiptLabel,
      body.asset_id === assetId &&
        (body.status === 'pending' || body.status === 'completed'),
      'deletion receipt response was not recognized',
    );
    return body;
  };

  let latest = await readReceipt();
  for (
    let attempt = 0;
    attempt < 10 && latest.status === 'pending';
    attempt += 1
  ) {
    await sleep(300);
    latest = await readReceipt();
  }

  if (latest.status === 'pending') {
    const retry = await call(
      'POST /api/v1/assets/deletions/:id/retry',
      `/api/v1/assets/deletions/${assetId}/retry`,
      { method: 'POST', csrf: true },
    );
    ensureStatus('POST /api/v1/assets/deletions/:id/retry', retry, [200, 202]);
    const retryBody = requireJson(
      'POST /api/v1/assets/deletions/:id/retry',
      retry,
    );
    assert(
      'POST /api/v1/assets/deletions/:id/retry',
      retryBody.asset_id === assetId &&
        (retryBody.status === 'pending' || retryBody.status === 'completed'),
      'retry response was not a valid deletion receipt',
    );
    record(
      step,
      'POST /api/v1/assets/deletions/:id/retry',
      `HTTP ${retry.status} · receipt=${retryBody.status}`,
    );
    latest = await readReceipt();
  }

  if (latest.status === 'completed') {
    assert(
      receiptLabel,
      typeof latest.completed_at === 'string',
      'completed receipt did not include completed_at',
    );
  } else {
    assert(
      receiptLabel,
      latest.completed_at === null,
      'pending receipt unexpectedly included completed_at',
    );
  }
  record(step, receiptLabel, `HTTP 200 · status=${latest.status}`);

  const gone = await call(
    'test asset removed from metadata',
    `/api/v1/assets/${assetId}`,
  );
  ensureStatus('test asset removed from metadata', gone, [404]);

  await assertAssetAbsentFromFirstPage(
    'test asset removed from active list',
    '/api/v1/assets',
    assetId,
  );
  await assertAssetAbsentFromFirstPage(
    'test asset removed from Trash list',
    '/api/v1/assets/trash',
    assetId,
  );
  record(
    step,
    'test asset removed from active and Trash lists',
    'HTTP 404 · absent from first page of both lists',
  );
}

async function adminUsersStep(step) {
  if (skipW6) {
    step.checks.push({
      label: 'W6 admin user checks',
      result: 'SKIP',
      detail: '--skip-w6',
    });
    return;
  }

  const username = `smoke_${Date.now()}_${randomBytes(2).toString('hex')}`;
  const temporaryPassword = randomBytes(24).toString('base64url');
  addSecret(temporaryPassword);

  let createdId = null;
  let disabled = false;

  try {
    const created = await call(
      'POST /api/v1/users (currentPassword)',
      '/api/v1/users',
      {
        method: 'POST',
        csrf: true,
        json: {
          username,
          initialPassword: temporaryPassword,
          currentPassword: adminPassword,
        },
      },
    );
    ensureStatus('POST /api/v1/users (currentPassword)', created, [201]);
    const createdBody = requireJson(
      'POST /api/v1/users (currentPassword)',
      created,
    );
    createdId = requireUserId(
      'POST /api/v1/users (currentPassword)',
      createdBody.id,
    );
    assert(
      'POST /api/v1/users (currentPassword)',
      createdBody.username === username &&
        createdBody.role === 'user' &&
        createdBody.status === 'active' &&
        createdBody.passwordChangeRequired === true,
      'created account did not have the expected restricted shape',
    );
    assert(
      'POST /api/v1/users (currentPassword)',
      !('password_hash' in createdBody) && !('passwordHash' in createdBody),
      'created account response exposed a password hash field',
    );
    record(
      step,
      'POST /api/v1/users (currentPassword)',
      'HTTP 201 · restricted user created',
    );

    const listed = await findUserInList(
      'GET /api/v1/users (offset pagination)',
      username,
    );
    assert(
      'GET /api/v1/users (offset pagination)',
      listed,
      'created user is missing from the users list',
    );
    assert(
      'GET /api/v1/users (offset pagination)',
      listed.match.id === createdId && listed.match.status === 'active',
      'listed user did not match the created active account',
    );
    record(
      step,
      'GET /api/v1/users (offset pagination)',
      `HTTP 200 · present after ${listed.pages} page(s)`,
    );

    const disable = await call(
      'POST /api/v1/users/:id/disable (currentPassword)',
      `/api/v1/users/${createdId}/disable`,
      {
        method: 'POST',
        csrf: true,
        json: { currentPassword: adminPassword },
      },
    );
    ensureStatus(
      'POST /api/v1/users/:id/disable (currentPassword)',
      disable,
      [204],
    );
    disabled = true;
    record(
      step,
      'POST /api/v1/users/:id/disable (currentPassword)',
      'HTTP 204',
    );

    const disabledList = await findUserInList(
      'GET /api/v1/users after disable',
      username,
    );
    assert(
      'GET /api/v1/users after disable',
      disabledList && disabledList.match.status === 'disabled',
      'disabled user did not show status=disabled',
    );
    record(
      step,
      'GET /api/v1/users after disable',
      'HTTP 200 · status=disabled',
    );

    const disabledLogin = await call(
      'POST /api/v1/auth/login as disabled user',
      '/api/v1/auth/login',
      {
        method: 'POST',
        authenticated: false,
        headers: { 'X-Saefr-Login': '1' },
        json: { username, password: temporaryPassword },
      },
    );
    assert(
      'POST /api/v1/auth/login as disabled user',
      disabledLogin.status === 401 || disabledLogin.status === 403,
      `HTTP ${disabledLogin.status} — disabled account was not rejected`,
    );
    record(
      step,
      'POST /api/v1/auth/login as disabled user',
      `HTTP ${disabledLogin.status} · rejected`,
    );
  } finally {
    if (createdId && !disabled) {
      try {
        const cleanup = await call(
          'temporary user cleanup',
          `/api/v1/users/${createdId}/disable`,
          {
            method: 'POST',
            csrf: true,
            json: { currentPassword: adminPassword },
          },
        );
        if (cleanup.status === 204) {
          step.checks.push({
            label: 'temporary user cleanup',
            result: 'PASS',
            detail: 'HTTP 204 · disabled',
          });
        } else {
          step.checks.push({
            label: 'temporary user cleanup',
            result: 'FAIL',
            detail: `HTTP ${cleanup.status} — temporary user may remain active`,
          });
        }
      } catch {
        step.checks.push({
          label: 'temporary user cleanup',
          result: 'FAIL',
          detail: 'disable failed — temporary user may remain active',
        });
      }
    }
  }
}

async function logoutStep(step) {
  const revokedCookie = cookieHeader();
  assert(
    'POST /api/v1/auth/logout',
    revokedCookie !== '',
    'no session cookie to revoke',
  );

  const logout = await call('POST /api/v1/auth/logout', '/api/v1/auth/logout', {
    method: 'POST',
    csrf: true,
  });
  ensureStatus('POST /api/v1/auth/logout', logout, [204]);
  assert(
    'POST /api/v1/auth/logout',
    session.sessionCookieName !== null &&
      !session.cookies.has(session.sessionCookieName),
    'logout did not clear the session cookie',
  );
  session.csrfToken = null;
  record(step, 'POST /api/v1/auth/logout', 'HTTP 204 · cookie cleared');

  const revoked = await call(
    'GET /api/v1/me with revoked cookie',
    '/api/v1/me',
    { authenticated: false, headers: { Cookie: revokedCookie } },
  );
  ensureStatus('GET /api/v1/me with revoked cookie', revoked, [401]);
  record(step, 'GET /api/v1/me with revoked cookie', 'HTTP 401');
}

async function runStep(name, fn) {
  const step = { name, checks: [] };
  steps.push(step);
  try {
    await fn(step);
  } catch (error) {
    const failure =
      error instanceof StepFailure
        ? error
        : new StepFailure(
            'unexpected error',
            error instanceof Error
              ? `${error.name}: ${error.message}`
              : 'unexpected failure',
          );
    step.checks.push({
      label: failure.label,
      result: 'FAIL',
      detail: failure.detail,
    });
    throw { step, failure };
  }
  return step;
}

function printSummary() {
  const rows = [];
  for (const step of steps) {
    for (const check of step.checks) {
      rows.push({ step: step.name, ...check });
    }
  }

  const stepWidth = Math.max(4, ...rows.map((row) => row.step.length));
  const checkWidth = Math.max(5, ...rows.map((row) => row.label.length));
  const resultWidth = 6;

  console.log('\nAlpha smoke summary');
  console.log(
    `${'Step'.padEnd(stepWidth)}  ${'Check'.padEnd(checkWidth)}  ${'Result'.padEnd(resultWidth)}  Detail`,
  );
  console.log(
    `${'-'.repeat(stepWidth)}  ${'-'.repeat(checkWidth)}  ${'-'.repeat(resultWidth)}  ${'-'.repeat(6)}`,
  );
  for (const row of rows) {
    console.log(
      `${row.step.padEnd(stepWidth)}  ${row.label.padEnd(checkWidth)}  ${row.result.padEnd(resultWidth)}  ${row.detail}`,
    );
  }

  const passed = rows.filter((row) => row.result === 'PASS').length;
  const failed = rows.filter((row) => row.result === 'FAIL').length;
  const skipped = rows.filter((row) => row.result === 'SKIP').length;
  console.log(
    `\nResult: ${failed === 0 ? 'PASS' : 'FAIL'} — ${passed} passed, ${failed} failed, ${skipped} skipped`,
  );
}

async function main() {
  skipW6 = parseArgs(process.argv.slice(2)).skipW6;
  loadConfiguration();

  try {
    await runStep('Health readiness', healthStep);
    await runStep('W2 Auth session', authStep);
    await runStep('W3/W4 Upload and media', uploadAndMediaStep);
    await runStep('W5 Trash lifecycle', trashLifecycleStep);
    await runStep('W6 Admin users', adminUsersStep);
    await runStep('Logout', logoutStep);
  } catch (outcome) {
    console.error(`\nFAIL — ${outcome.step.name}`);
    console.error(`  ${outcome.failure.label}: ${outcome.failure.detail}`);
    if (session.assetId && !session.assetDeleted) {
      console.error(
        '  Note: the smoke asset may remain in the target database because the run stopped before permanent deletion.',
      );
    }
    printSummary();
    process.exitCode = 1;
    return;
  }

  printSummary();
}

await main();
