import { describe, expect, it } from 'vitest';

import { createHttpAdapter } from './http-adapter.js';

async function observedIp(trustProxy?: false | string[]): Promise<string> {
  const adapter = createHttpAdapter(trustProxy);
  const instance = adapter.getInstance();
  instance.get('/', async (request) => ({ ip: request.ip }));

  const response = await instance.inject({
    method: 'GET',
    url: '/',
    remoteAddress: '127.0.0.1',
    headers: { 'x-forwarded-for': '203.0.113.9' },
  });

  return (response.json() as { ip: string }).ip;
}

describe('createHttpAdapter proxy trust', () => {
  it('ignores forwarded headers when proxy trust is disabled', async () => {
    await expect(observedIp()).resolves.toBe('127.0.0.1');
    await expect(observedIp(false)).resolves.toBe('127.0.0.1');
  });

  it('honours forwarded headers only for a validated proxy list', async () => {
    await expect(observedIp(['127.0.0.1'])).resolves.toBe('203.0.113.9');
    await expect(observedIp(['loopback'])).resolves.toBe('203.0.113.9');
  });
});
