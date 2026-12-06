// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
	DEFAULT_GALLERY_LAYOUT,
	GALLERY_LAYOUT_STORAGE_KEY,
	isGalleryLayout,
	parseStoredLayout,
	readStoredLayout,
	writeStoredLayout
} from './layout';

describe('isGalleryLayout', () => {
	it('accepts only the two supported layouts', () => {
		expect(isGalleryLayout('justified')).toBe(true);
		expect(isGalleryLayout('square')).toBe(true);
		expect(isGalleryLayout('masonry')).toBe(false);
		expect(isGalleryLayout('SQUARE')).toBe(false);
		expect(isGalleryLayout(null)).toBe(false);
	});
});

describe('stored layout preference', () => {
	function storage(value: string | null): Pick<Storage, 'getItem'> {
		return { getItem: () => value };
	}

	it('defaults to justified', () => {
		expect(DEFAULT_GALLERY_LAYOUT).toBe('justified');
		expect(parseStoredLayout(null)).toBe('justified');
		expect(readStoredLayout(null)).toBe('justified');
	});

	it('reads a valid saved layout', () => {
		expect(parseStoredLayout('square')).toBe('square');
		expect(readStoredLayout(storage('square'))).toBe('square');
	});

	it('falls back to justified for corrupt or unreadable values', () => {
		expect(parseStoredLayout('mosaic')).toBe('justified');
		expect(readStoredLayout(storage(''))).toBe('justified');
		const throwing: Pick<Storage, 'getItem'> = {
			getItem: () => {
				throw new Error('blocked');
			}
		};
		expect(readStoredLayout(throwing)).toBe('justified');
	});

	it('writes the preference and ignores write failures', () => {
		const writes: Array<[string, string]> = [];
		writeStoredLayout(
			{ setItem: (key: string, value: string) => writes.push([key, value]) },
			'square'
		);
		expect(writes).toEqual([[GALLERY_LAYOUT_STORAGE_KEY, 'square']]);

		expect(() =>
			writeStoredLayout(
				{
					setItem: () => {
						throw new Error('blocked');
					}
				},
				'justified'
			)
		).not.toThrow();
	});
});

describe('gallery layout store', () => {
	beforeEach(() => {
		window.localStorage.clear();
		vi.resetModules();
	});

	it('starts at justified, switches to square, and persists the choice', async () => {
		const { layout } = await import('./layout.svelte');

		expect(layout.preference).toBe('justified');

		layout.set('square');

		expect(layout.preference).toBe('square');
		expect(window.localStorage.getItem(GALLERY_LAYOUT_STORAGE_KEY)).toBe(
			'square'
		);
	});

	it('hydrates a saved layout on a fresh module load', async () => {
		window.localStorage.setItem(GALLERY_LAYOUT_STORAGE_KEY, 'square');
		vi.resetModules();

		const { layout } = await import('./layout.svelte');
		expect(layout.preference).toBe('square');
	});

	it('falls back to justified when localStorage holds a corrupt value', async () => {
		window.localStorage.setItem(GALLERY_LAYOUT_STORAGE_KEY, 'diagonal');
		vi.resetModules();

		const { layout } = await import('./layout.svelte');
		expect(layout.preference).toBe('justified');
	});
});
