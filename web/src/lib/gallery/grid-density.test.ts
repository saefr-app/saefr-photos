// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
	clampPhotosPerRow,
	DEFAULT_PHOTOS_PER_ROW,
	GRID_DENSITY_STORAGE_KEY,
	MAX_PHOTOS_PER_ROW,
	MIN_PHOTOS_PER_ROW,
	parseStoredPhotosPerRow,
	readStoredPhotosPerRow,
	writeStoredPhotosPerRow
} from './grid-density';

describe('clampPhotosPerRow', () => {
	it('clamps values below 5 to 5 and above 10 to 10', () => {
		expect(clampPhotosPerRow(1)).toBe(MIN_PHOTOS_PER_ROW);
		expect(clampPhotosPerRow(4)).toBe(5);
		expect(clampPhotosPerRow(5)).toBe(5);
		expect(clampPhotosPerRow(7)).toBe(7);
		expect(clampPhotosPerRow(10)).toBe(10);
		expect(clampPhotosPerRow(12)).toBe(MAX_PHOTOS_PER_ROW);
		expect(clampPhotosPerRow(Number.NaN)).toBe(DEFAULT_PHOTOS_PER_ROW);
	});
});

describe('stored photosPerRow preference', () => {
	function storage(value: string | null): Pick<Storage, 'getItem'> {
		return { getItem: () => value };
	}

	it('defaults to 7 when missing or invalid', () => {
		expect(DEFAULT_PHOTOS_PER_ROW).toBe(7);
		expect(parseStoredPhotosPerRow(null)).toBe(7);
		expect(parseStoredPhotosPerRow('')).toBe(7);
		expect(parseStoredPhotosPerRow('abc')).toBe(7);
		expect(parseStoredPhotosPerRow('7.5')).toBe(7);
		expect(readStoredPhotosPerRow(null)).toBe(7);
	});

	it('clamps stored integers outside [5, 10]', () => {
		expect(parseStoredPhotosPerRow('2')).toBe(5);
		expect(parseStoredPhotosPerRow('-3')).toBe(5);
		expect(parseStoredPhotosPerRow('14')).toBe(10);
		expect(readStoredPhotosPerRow(storage('8'))).toBe(8);
	});

	it('falls back to 7 if storage access throws', () => {
		const throwing: Pick<Storage, 'getItem'> = {
			getItem: () => {
				throw new Error('blocked');
			}
		};
		expect(readStoredPhotosPerRow(throwing)).toBe(7);
	});

	it('writes clamped value and ignores write errors', () => {
		const writes: Array<[string, string]> = [];
		writeStoredPhotosPerRow(
			{ setItem: (key, value) => writes.push([key, value]) },
			12
		);
		expect(writes).toEqual([[GRID_DENSITY_STORAGE_KEY, '10']]);

		expect(() =>
			writeStoredPhotosPerRow(
				{
					setItem: () => {
						throw new Error('blocked');
					}
				},
				6
			)
		).not.toThrow();
	});
});

describe('gridDensity store', () => {
	beforeEach(() => {
		window.localStorage.clear();
		vi.resetModules();
	});

	it('starts at 7, increments/decrements within [5, 10], and persists', async () => {
		const { gridDensity } = await import('./grid-density.svelte');

		expect(gridDensity.photosPerRow).toBe(7);

		gridDensity.increment();
		expect(gridDensity.photosPerRow).toBe(8);
		expect(window.localStorage.getItem(GRID_DENSITY_STORAGE_KEY)).toBe('8');

		gridDensity.set(20);
		expect(gridDensity.photosPerRow).toBe(10);
		gridDensity.increment();
		expect(gridDensity.photosPerRow).toBe(10);

		gridDensity.set(2);
		expect(gridDensity.photosPerRow).toBe(5);
		gridDensity.decrement();
		expect(gridDensity.photosPerRow).toBe(5);
		expect(window.localStorage.getItem(GRID_DENSITY_STORAGE_KEY)).toBe('5');
	});

	it('hydrates clamped value on fresh module load and syncs across storage events', async () => {
		window.localStorage.setItem(GRID_DENSITY_STORAGE_KEY, '99');
		vi.resetModules();

		const { gridDensity } = await import('./grid-density.svelte');
		expect(gridDensity.photosPerRow).toBe(10);

		window.localStorage.setItem(GRID_DENSITY_STORAGE_KEY, '6');
		window.dispatchEvent(
			new StorageEvent('storage', {
				key: GRID_DENSITY_STORAGE_KEY,
				newValue: '6'
			})
		);
		expect(gridDensity.photosPerRow).toBe(6);
	});
});
