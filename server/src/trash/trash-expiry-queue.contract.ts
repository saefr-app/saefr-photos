/** Versioned BullMQ contract for scheduled Trash expiry sweeps. */

export const TRASH_EXPIRY_QUEUE_NAME = 'trash-expiry';
export const TRASH_EXPIRY_JOB_NAME = 'trash.expiry.v1';
export const TRASH_EXPIRY_SCHEDULER_ID = 'trash-expiry-v1';

export interface TrashExpiryJob {
  version: 1;
}

export function trashExpiryJob(): TrashExpiryJob {
  return { version: 1 };
}

export function parseTrashExpiryJob(value: unknown): TrashExpiryJob {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    throw new Error('Invalid trash expiry job');
  const record = value as Record<string, unknown>;
  if (Object.keys(record).length !== 1 || record.version !== 1)
    throw new Error('Invalid trash expiry job');
  return { version: 1 };
}
