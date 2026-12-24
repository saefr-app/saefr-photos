import type { BulkAssetResult } from '#lib/api';

/** Maximum number of asset IDs accepted by a single bulk endpoint request. */
export const MAX_BULK_IDS = 200;

/**
 * Deduplicate IDs while preserving first-seen order and split them into
 * contiguous chunks of at most `size` IDs.
 */
export function chunkIds(ids: readonly string[], size: number = MAX_BULK_IDS): string[][] {
	if (!Number.isInteger(size) || size < 1) {
		throw new RangeError(`Chunk size must be a positive integer; received ${String(size)}.`);
	}

	const unique: string[] = [];
	const seen = new Set<string>();
	for (const id of ids) {
		if (seen.has(id)) continue;
		seen.add(id);
		unique.push(id);
	}

	const chunks: string[][] = [];
	for (let index = 0; index < unique.length; index += size) {
		chunks.push(unique.slice(index, index + size));
	}
	return chunks;
}

/**
 * Thrown when a chunked bulk action fails after one or more chunks succeeded.
 * `partial` holds the combined result of the chunks that completed, and
 * `remainingIds` holds every ID not yet handled, including the failed chunk.
 */
export class BulkChunkError extends Error {
	readonly partial: BulkAssetResult;
	readonly remainingIds: string[];
	override readonly cause: unknown;

	constructor(partial: BulkAssetResult, remainingIds: string[], cause: unknown) {
		super('Bulk action failed before every chunk completed.');
		this.name = 'BulkChunkError';
		this.partial = partial;
		this.remainingIds = remainingIds;
		this.cause = cause;
	}
}

export function isBulkChunkError(value: unknown): value is BulkChunkError {
	return value instanceof BulkChunkError;
}

/**
 * Run a bulk endpoint executor over deduplicated chunks of at most
 * `MAX_BULK_IDS` IDs. Chunks execute sequentially so partial progress is
 * deterministic and a failure can report exactly what remains.
 */
export async function runBulkInChunks(
	ids: readonly string[],
	executor: (chunk: string[]) => Promise<BulkAssetResult>
): Promise<BulkAssetResult> {
	const chunks = chunkIds(ids, MAX_BULK_IDS);
	const affectedIds: string[] = [];
	let requestedCount = 0;
	let affectedCount = 0;

	for (let index = 0; index < chunks.length; index += 1) {
		const chunk = chunks[index];
		try {
			const result = await executor(chunk);
			affectedIds.push(...result.affectedIds);
			requestedCount += result.requestedCount;
			affectedCount += result.affectedCount;
		} catch (cause) {
			const partial: BulkAssetResult = {
				affectedIds: [...affectedIds],
				requestedCount,
				affectedCount
			};
			const remainingIds = chunks.slice(index).flat();
			throw new BulkChunkError(partial, remainingIds, cause);
		}
	}

	return { affectedIds, requestedCount, affectedCount };
}
