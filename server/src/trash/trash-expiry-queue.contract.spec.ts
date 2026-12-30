import { describe, expect, it } from 'vitest';

import {
  parseTrashExpiryJob,
  TRASH_EXPIRY_JOB_NAME,
  TRASH_EXPIRY_QUEUE_NAME,
  TRASH_EXPIRY_SCHEDULER_ID,
  trashExpiryJob,
} from './trash-expiry-queue.contract.js';

describe('trash expiry queue contract', () => {
  it('uses stable versioned queue and scheduler names', () => {
    expect(TRASH_EXPIRY_QUEUE_NAME).toBe('trash-expiry');
    expect(TRASH_EXPIRY_JOB_NAME).toBe('trash.expiry.v1');
    expect(TRASH_EXPIRY_SCHEDULER_ID).toBe('trash-expiry-v1');
    expect(trashExpiryJob()).toEqual({ version: 1 });
  });

  it.each([
    null,
    [],
    {},
    { version: 2 },
    { version: 1, extra: true },
    { version: '1' },
  ])('rejects malformed payload %j', (payload) => {
    expect(() => parseTrashExpiryJob(payload)).toThrow(
      'Invalid trash expiry job',
    );
  });
});
