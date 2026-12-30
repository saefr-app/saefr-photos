import { sql } from 'kysely';

import type { AssetDeletionAcceptanceRepository } from '../assets/asset-deletion-acceptance.repository.js';
import type { AssetDeletionExecutor } from '../assets/asset-deletion.executor.js';
import { DatabaseService } from '../database/database.service.js';
import type { StorageBindingVerifier } from '../storage/storage-binding.service.js';

export interface TrashExpirySweepResult {
  verified: boolean;
  candidates: number;
  accepted: number;
  completed: number;
  pending: number;
  failed: number;
}

interface ExpiryCandidate {
  id: string;
  owner_id: string;
}

/**
 * Bounded, owner-derived sweep over due Trash items. Storage binding
 * verification happens before any database mutation so a failed binding
 * fails closed with zero deletions. All deletion mechanics stay in the
 * existing journal acceptance and executor.
 */
export class TrashExpiryService {
  constructor(
    private readonly database: DatabaseService,
    private readonly acceptance: Pick<
      AssetDeletionAcceptanceRepository,
      'acceptExpired'
    >,
    private readonly executor: Pick<AssetDeletionExecutor, 'execute'>,
    private readonly verifier: Pick<StorageBindingVerifier, 'assertVerified'>,
    private readonly defaultRetentionDays: number,
    private readonly batchSize: number,
  ) {}

  async sweep(signal?: AbortSignal): Promise<TrashExpirySweepResult> {
    const result: TrashExpirySweepResult = {
      verified: false,
      candidates: 0,
      accepted: 0,
      completed: 0,
      pending: 0,
      failed: 0,
    };
    if (signal?.aborted) return result;
    let verified;
    try {
      verified = await this.verifier.assertVerified();
    } catch {
      // Fail closed: no candidate query, journal insert or file removal.
      return result;
    }
    result.verified = true;
    if (signal?.aborted) return result;

    const candidates = await sql<ExpiryCandidate>`select a.id, a.owner_id
      from public.asset a
      join public.app_user u on u.id = a.owner_id
      where a.trashed_at is not null
        and coalesce(u.trash_retention_days, ${this.defaultRetentionDays}::integer) > 0
        and a.trashed_at + make_interval(days => coalesce(
          u.trash_retention_days, ${this.defaultRetentionDays}::integer
        )) <= clock_timestamp()
      order by a.trashed_at asc, a.id asc
      limit ${this.batchSize}`.execute(this.database.db);
    result.candidates = candidates.rows.length;

    for (const candidate of candidates.rows) {
      if (signal?.aborted) break;
      try {
        const accepted = await this.acceptance.acceptExpired(
          candidate.id,
          candidate.owner_id,
          this.defaultRetentionDays,
          verified,
        );
        if (accepted.status === 'failed') {
          result.failed++;
          continue;
        }
        if (accepted.status !== 'committed' && accepted.status !== 'existing')
          continue;
        result.accepted++;
        if (accepted.receipt.status === 'completed') {
          result.completed++;
          continue;
        }
        const execution = await this.executor.execute(
          candidate.id,
          candidate.owner_id,
          signal,
        );
        if (execution === 'completed') result.completed++;
        else if (execution === 'pending') result.pending++;
        else result.failed++;
      } catch {
        result.failed++;
      }
    }
    return result;
  }
}
