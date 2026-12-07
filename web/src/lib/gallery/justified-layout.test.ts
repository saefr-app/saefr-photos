import { describe, expect, it } from 'vitest';

import {
	clampAspectRatio,
	defaultTargetRowHeight,
	justifiedLayout,
	type JustifiedDimensions
} from './justified-layout';

function photo(
	width: number | null,
	height: number | null
): JustifiedDimensions {
	return { width, height };
}

describe('clampAspectRatio', () => {
	it('keeps ordinary aspect ratios unchanged', () => {
		expect(clampAspectRatio(3000, 2000)).toBe(1.5);
		expect(clampAspectRatio(2000, 3000)).toBeCloseTo(0.6667, 4);
	});

	it('clamps extreme panoramas and tall screenshots', () => {
		expect(clampAspectRatio(10000, 100)).toBe(2.75);
		expect(clampAspectRatio(100, 10000)).toBe(0.45);
	});

	it('falls back to a square ratio for missing or invalid dimensions', () => {
		expect(clampAspectRatio(null, 3000)).toBe(1);
		expect(clampAspectRatio(3000, null)).toBe(1);
		expect(clampAspectRatio(null, null)).toBe(1);
		expect(clampAspectRatio(0, 3000)).toBe(1);
		expect(clampAspectRatio(Number.NaN, 3000)).toBe(1);
	});
});

describe('defaultTargetRowHeight', () => {
	it('uses the shorter mobile row and the desktop row otherwise', () => {
		expect(defaultTargetRowHeight(390)).toBe(195);
		expect(defaultTargetRowHeight(900)).toBe(280);
		expect(defaultTargetRowHeight(0)).toBe(280);
	});
});

describe('justifiedLayout', () => {
	it('packs mixed landscape, portrait, and panorama items into balanced rows', () => {
		const rows = justifiedLayout(
			[
				photo(3000, 2000),
				photo(2000, 3000),
				photo(9000, 1000),
				photo(4000, 3000),
				photo(1000, 4000)
			],
			{ containerWidth: 1000, targetRowHeight: 200, gap: 4 }
		);

		expect(rows.length).toBeGreaterThan(1);
		for (const row of rows.filter((entry) => entry.justified)) {
			const width =
				row.items.reduce((sum, tile) => sum + tile.width, 0) +
				4 * (row.items.length - 1);
			expect(width).toBeCloseTo(1000, 1);
			expect(row.height).toBeLessThanOrEqual(200);
			expect(row.height).toBeGreaterThan(0);
			expect(row.width).toBe(1000);
		}
	});

	it('uses square tiles when dimensions are null', () => {
		const rows = justifiedLayout(
			[photo(null, null), photo(null, null), photo(null, null)],
			{ containerWidth: 620, targetRowHeight: 200, gap: 4 }
		);

		const tiles = rows.flatMap((row) => row.items);
		expect(tiles).toHaveLength(3);
		for (const tile of tiles) {
			expect(Number.isFinite(tile.width)).toBe(true);
			expect(Number.isFinite(tile.height)).toBe(true);
			expect(tile.width).toBeGreaterThan(0);
			expect(tile.width).toBeCloseTo(tile.height, 1);
		}
	});

	it('caps an incomplete last row instead of stretching it', () => {
		const rows = justifiedLayout(
			Array.from({ length: 6 }, () => photo(2000, 2000)),
			{ containerWidth: 1000, targetRowHeight: 200, gap: 4 }
		);

		const last = rows[rows.length - 1];
		expect(last.justified).toBe(false);
		expect(last.items).toHaveLength(1);
		expect(last.height).toBe(200);
		expect(last.width).toBe(200);
		expect(last.width).toBeLessThan(1000);
	});

	it('returns no rows for a zero, negative, or non-finite container width', () => {
		const items = [photo(3000, 2000), photo(2000, 3000)];

		expect(justifiedLayout(items, { containerWidth: 0 })).toEqual([]);
		expect(justifiedLayout(items, { containerWidth: -50 })).toEqual([]);
		expect(justifiedLayout(items, { containerWidth: Number.NaN })).toEqual([]);
		expect(justifiedLayout([], { containerWidth: 800 })).toEqual([]);
	});

	it('stays finite and non-overflowing at narrow mobile widths', () => {
		const rows = justifiedLayout(
			Array.from({ length: 8 }, () => photo(3000, 2000)),
			{ containerWidth: 8, targetRowHeight: 160, gap: 4 }
		);

		expect(rows.length).toBe(8);
		for (const row of rows) {
			expect(row.items).toHaveLength(1);
			expect(row.width).toBeLessThanOrEqual(8);
			expect(row.height).toBeGreaterThan(0);
			for (const tile of row.items) {
				expect(Number.isFinite(tile.width)).toBe(true);
				expect(tile.width).toBeGreaterThan(0);
				expect(tile.width).toBeLessThanOrEqual(8);
			}
		}
	});

	it('preserves input order and indexes across rows', () => {
		const items = [
			photo(3000, 2000),
			photo(2000, 3000),
			photo(4000, 3000),
			photo(1000, 4000)
		];
		const rows = justifiedLayout(items, {
			containerWidth: 500,
			targetRowHeight: 180
		});

		const indexes = rows.flatMap((row) =>
			row.items.map((tile) => tile.index)
		);
		expect(indexes).toEqual([0, 1, 2, 3]);
	});
});
