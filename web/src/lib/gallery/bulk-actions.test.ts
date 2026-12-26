import { describe, expect, it, vi } from 'vitest';

import type { BulkAssetResult } from '#lib/api';
import {
	BulkChunkError,
	MAX_BULK_IDS,
	chunkIds,
	isBulkChunkError,
	runBulkInChunks
} from './bulk-actions';

function makeIds(count: number): string[] {
	return Array.from({ length: count }, (_, index) => `id-${index}`);
}

function echoResult(chunk: string[]): BulkAssetResult {
	return {
		affectedIds: chunk,
		requestedCount: chunk.length,
		affectedCount: chunk.length
	};
}

describe('chunkIds', () => {
	it('uses the server bulk limit by default', () => {
		expect(MAX_BULK_IDS).toBe(200);
	});

	it('returns no chunks for an empty list', () => {
		expect(chunkIds([])).toEqual([]);
		expect(chunkIds([], 5)).toEqual([]);
	});

	it('deduplicates IDs while preserving first-seen order', () => {
		expect(chunkIds(['b', 'a', 'b', 'c', 'a', 'd'])).toEqual([['b', 'a', 'c', 'd']]);
	});

	it('splits into contiguous chunks of at most the requested size', () => {
		expect(chunkIds(['a', 'b', 'c', 'd', 'e'], 2)).toEqual([['a', 'b'], ['c', 'd'], ['e']]);
		expect(chunkIds(['a', 'b', 'c'], 1)).toEqual([['a'], ['b'], ['c']]);
		expect(chunkIds(['a', 'b', 'c'], 10)).toEqual([['a', 'b', 'c']]);
	});

	it('keeps an exact limit in a single chunk', () => {
		const ids = makeIds(MAX_BULK_IDS);
		const chunks = chunkIds(ids);
		expect(chunks).toHaveLength(1);
		expect(chunks[0]).toEqual(ids);
	});

	it('splits 450 IDs into 200, 200 and 50', () => {
		const ids = makeIds(450);
		const chunks = chunkIds(ids);
		expect(chunks.map((chunk) => chunk.length)).toEqual([200, 200, 50]);
		expect(chunks.flat()).toEqual(ids);
	});

	const invalidSizes: Array<[label: string, size: number]> = [
		['zero', 0],
		['negative', -1],
		['fractional', 1.5],
		['NaN', Number.NaN],
		['Infinity', Number.POSITIVE_INFINITY]
	];

	it.each(invalidSizes)('throws RangeError for a %s chunk size', (_label, size) => {
		expect(() => chunkIds(['a', 'b'], size)).toThrow(RangeError);
	});
});

describe('runBulkInChunks', () => {
	it('returns an empty result for empty input without calling the executor', async () => {
		const executor = vi.fn(async (chunk: string[]) => echoResult(chunk));
		const result = await runBulkInChunks([], executor);
		expect(result).toEqual({ affectedIds: [], requestedCount: 0, affectedCount: 0 });
		expect(executor).not.toHaveBeenCalled();
	});

	it('runs a single chunk under the limit and returns its result', async () => {
		const executor = vi.fn(async (chunk: string[]) => echoResult(chunk));
		const result = await runBulkInChunks(['a', 'b', 'c'], executor);
		expect(executor).toHaveBeenCalledTimes(1);
		expect(executor).toHaveBeenCalledWith(['a', 'b', 'c']);
		expect(result).toEqual({ affectedIds: ['a', 'b', 'c'], requestedCount: 3, affectedCount: 3 });
	});

	it('deduplicates the input before dispatching chunks', async () => {
		const executor = vi.fn(async (chunk: string[]) => echoResult(chunk));
		const result = await runBulkInChunks(['b', 'a', 'b', 'c', 'a'], executor);
		expect(executor).toHaveBeenCalledTimes(1);
		expect(executor).toHaveBeenCalledWith(['b', 'a', 'c']);
		expect(result).toEqual({ affectedIds: ['b', 'a', 'c'], requestedCount: 3, affectedCount: 3 });
	});

	it('runs exactly 200 IDs as one chunk', async () => {
		const ids = makeIds(200);
		const executor = vi.fn(async (chunk: string[]) => echoResult(chunk));
		const result = await runBulkInChunks(ids, executor);
		expect(executor).toHaveBeenCalledTimes(1);
		expect(executor.mock.calls[0][0]).toEqual(ids);
		expect(result.affectedIds).toEqual(ids);
		expect(result.requestedCount).toBe(200);
		expect(result.affectedCount).toBe(200);
	});

	it('chunks 450 IDs into 200, 200 and 50 sequentially and accumulates results', async () => {
		const ids = makeIds(450);
		const seen: number[] = [];
		let active = 0;
		const executor = vi.fn(async (chunk: string[]) => {
			active += 1;
			expect(active).toBe(1);
			seen.push(chunk.length);
			await Promise.resolve();
			active -= 1;
			return echoResult(chunk);
		});

		const result = await runBulkInChunks(ids, executor);

		expect(seen).toEqual([200, 200, 50]);
		expect(executor).toHaveBeenCalledTimes(3);
		expect(executor.mock.calls.map(([chunk]) => chunk)).toEqual([
			ids.slice(0, 200),
			ids.slice(200, 400),
			ids.slice(400)
		]);
		expect(result).toEqual({
			affectedIds: ids,
			requestedCount: 450,
			affectedCount: 450
		});
	});

	it('accumulates the fields reported by each chunk rather than chunk sizes', async () => {
		const ids = makeIds(450);
		let call = 0;
		const executor = vi.fn(async (chunk: string[]): Promise<BulkAssetResult> => {
			call += 1;
			// First two chunks only affect part of their request; last chunk none.
			const affected = call === 1 ? chunk.slice(0, 10) : call === 2 ? chunk.slice(0, 5) : [];
			return { affectedIds: affected, requestedCount: chunk.length, affectedCount: affected.length };
		});

		const result = await runBulkInChunks(ids, executor);

		expect(result.affectedIds).toEqual([...ids.slice(0, 10), ...ids.slice(200, 205)]);
		expect(result.requestedCount).toBe(450);
		expect(result.affectedCount).toBe(15);
	});

	it('wraps a failure on chunk 2 with the prior partial result and remaining IDs', async () => {
		const ids = makeIds(450);
		const failure = new Error('chunk two failed');
		let call = 0;
		const executor = vi.fn(async (chunk: string[]): Promise<BulkAssetResult> => {
			call += 1;
			if (call === 2) throw failure;
			return echoResult(chunk);
		});

		let caught: unknown;
		try {
			await runBulkInChunks(ids, executor);
		} catch (error) {
			caught = error;
		}

		expect(caught).toBeInstanceOf(BulkChunkError);
		expect(isBulkChunkError(caught)).toBe(true);
		if (!isBulkChunkError(caught)) throw new Error('Expected a BulkChunkError');

		expect(caught.name).toBe('BulkChunkError');
		expect(caught.cause).toBe(failure);
		expect(caught.partial).toEqual({
			affectedIds: ids.slice(0, 200),
			requestedCount: 200,
			affectedCount: 200
		});
		expect(caught.remainingIds).toEqual(ids.slice(200));
		expect(caught.remainingIds).toHaveLength(250);
		// The failed chunk is not retried and later chunks are not started.
		expect(executor).toHaveBeenCalledTimes(2);
	});

	it('reports an empty partial result when the first chunk fails', async () => {
		const ids = makeIds(250);
		const failure = 'network down';
		const executor = vi.fn(async (_chunk: string[]): Promise<BulkAssetResult> => {
			throw failure;
		});

		let caught: unknown;
		try {
			await runBulkInChunks(ids, executor);
		} catch (error) {
			caught = error;
		}

		expect(isBulkChunkError(caught)).toBe(true);
		if (!isBulkChunkError(caught)) throw new Error('Expected a BulkChunkError');

		expect(caught.partial).toEqual({ affectedIds: [], requestedCount: 0, affectedCount: 0 });
		expect(caught.remainingIds).toEqual(ids);
		expect(caught.cause).toBe(failure);
	});
});

describe('isBulkChunkError', () => {
	const partial: BulkAssetResult = { affectedIds: [], requestedCount: 0, affectedCount: 0 };

	it('recognizes BulkChunkError instances', () => {
		expect(isBulkChunkError(new BulkChunkError(partial, ['a'], new Error('boom')))).toBe(true);
	});

	it('rejects other errors and arbitrary values', () => {
		expect(isBulkChunkError(new Error('boom'))).toBe(false);
		expect(isBulkChunkError({ partial, remainingIds: ['a'], cause: 'boom' })).toBe(false);
		expect(isBulkChunkError(null)).toBe(false);
		expect(isBulkChunkError(undefined)).toBe(false);
		expect(isBulkChunkError('BulkChunkError')).toBe(false);
	});
});
