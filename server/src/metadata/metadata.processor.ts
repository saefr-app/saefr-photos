import type { ExifMetadataExtractor } from './exif-metadata.extractor.js';
import type { MetadataRepository } from './metadata.repository.js';

export type MetadataPermanentCode =
  | 'MALFORMED_METADATA'
  | 'UNSUPPORTED_FORMAT'
  | 'FILE_READ_ERROR';

export type MetadataProcessOutcome =
  | { kind: 'noop'; reason: 'missing' | 'terminal' | 'schema' }
  | { kind: 'completed' }
  | { kind: 'failed'; errorCode: MetadataPermanentCode };

export type MetadataTransientCode = 'FILE_READ_ERROR' | 'STORAGE_UNAVAILABLE';

export class MetadataTransientError extends Error {
  constructor(readonly code: MetadataTransientCode) {
    super('Metadata extraction temporarily unavailable');
    this.name = 'MetadataTransientError';
  }
}

export interface MetadataAttempt {
  /** BullMQ's zero-based attemptsMade before the current processor runs. */
  attemptsMade: number;
  attempts: number;
}

export interface MetadataPathResolver {
  resolve(asset: {
    id: string;
    mime_type: string;
    storage_path: string;
  }): Promise<string>;
}

/**
 * Single-job processor. Storage and I/O failures are thrown for bounded BullMQ
 * retries; permanent parser failures are recorded once and acknowledged.
 */
export class MetadataProcessor {
  constructor(
    private readonly repository: Pick<
      MetadataRepository,
      | 'schemaPresent'
      | 'findTarget'
      | 'ensurePending'
      | 'complete'
      | 'fail'
    >,
    private readonly extractor: Pick<
      ExifMetadataExtractor,
      'extractFromFile'
    >,
    private readonly resolver: MetadataPathResolver,
  ) {}

  async process(
    assetId: string,
    attempt: MetadataAttempt,
  ): Promise<MetadataProcessOutcome> {
    // Jobs can outlive a schema downgrade or arrive before M14 is applied.
    if (!(await this.repository.schemaPresent()))
      return { kind: 'noop', reason: 'schema' };

    const target = await this.repository.findTarget(assetId);
    if (!target) return { kind: 'noop', reason: 'missing' };
    if (target.metadata !== null && target.metadata.status !== 'pending')
      return { kind: 'noop', reason: 'terminal' };

    if (target.metadata === null) await this.repository.ensurePending(assetId);

    const finalAttempt = attempt.attemptsMade + 1 >= attempt.attempts;

    let filePath: string;
    try {
      filePath = await this.resolver.resolve(target.asset);
    } catch {
      if (finalAttempt) {
        // Storage stayed unavailable through bounded retries. Record a closed
        // read-failure code instead of leaving an infinitely swept pending row.
        await this.repository.fail(assetId, 'FILE_READ_ERROR');
        return { kind: 'failed', errorCode: 'FILE_READ_ERROR' };
      }
      throw new MetadataTransientError('STORAGE_UNAVAILABLE');
    }

    const result = await this.extractor.extractFromFile(filePath);
    if (result.ok) {
      await this.repository.complete(assetId, result.metadata);
      return { kind: 'completed' };
    }

    if (result.errorCode === 'FILE_READ_ERROR') {
      if (finalAttempt) {
        await this.repository.fail(assetId, 'FILE_READ_ERROR');
        return { kind: 'failed', errorCode: 'FILE_READ_ERROR' };
      }
      throw new MetadataTransientError('FILE_READ_ERROR');
    }

    await this.repository.fail(assetId, result.errorCode);
    return { kind: 'failed', errorCode: result.errorCode };
  }
}
