import { describe, expect, it } from 'vitest';

import type { AssetPageItem } from '../api/types';
import { mergeAssetPage } from './groups';

function localIso(
	year: number,
	monthIndex: number,
	day: number,
	hour = 12
): string {
	return new Date(year, monthIndex, day, hour).toISOString();
}

function item(id: string, createdAt: string): AssetPageItem {
	return {
		id,
		filename: `${id}.jpg`,
		mime_type: 'image/jpeg',
		size: 1024,
		created_at: createdAt,
		takenAt: null,
		width: 4000,
		height: 3000,
		lifecycle_version: '0'
	};
}

describe('mergeAssetPage', () => {
	it('appends in server order and drops duplicate ids', () => {
		const existing = [item('a', localIso(2026, 9, 3)), item('b', localIso(2026, 9, 2))];
		const incoming = [
			item('b', localIso(2026, 9, 2)),
			item('c', localIso(2026, 9, 1)),
			item('a', localIso(2026, 9, 3)),
			item('d', localIso(2026, 8, 30)),
			item('d', localIso(2026, 8, 30))
		];

		const merged = mergeAssetPage(existing, incoming);

		expect(merged.map((entry) => entry.id)).toEqual(['a', 'b', 'c', 'd']);
	});

	it('does not mutate either input page', () => {
		const existing = [item('a', localIso(2026, 9, 3))];
		const incoming = [item('b', localIso(2026, 9, 2))];

		mergeAssetPage(existing, incoming);

		expect(existing.map((entry) => entry.id)).toEqual(['a']);
		expect(incoming.map((entry) => entry.id)).toEqual(['b']);
	});

	it('returns a copy when either side is empty', () => {
		const existing = [item('a', localIso(2026, 9, 3))];

		expect(mergeAssetPage(existing, []).map((entry) => entry.id)).toEqual([
			'a'
		]);
		expect(mergeAssetPage([], existing).map((entry) => entry.id)).toEqual([
			'a'
		]);
	});
});
