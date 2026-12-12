import { describe, expect, it } from 'vitest';

import type { AssetPageItem } from '../api/types';
import {
	assetTimelineDate,
	assetTimelineTimestamp,
	formatTimelineDay,
	formatTimelineMonth,
	formatTimelineWeek,
	formatTimelineYear,
	groupAssetsByDay,
	groupAssetsByTimeline,
	localDayKey
} from './timeline-groups';

function localIso(
	year: number,
	monthIndex: number,
	day: number,
	hour = 12
): string {
	return new Date(year, monthIndex, day, hour).toISOString();
}

function item(
	id: string,
	createdAt: string,
	takenAt: string | null = null
): AssetPageItem {
	return {
		id,
		filename: `${id}.jpg`,
		mime_type: 'image/jpeg',
		size: 1024,
		created_at: createdAt,
		takenAt,
		width: 4000,
		height: 3000,
		lifecycle_version: '0'
	};
}

describe('assetTimelineTimestamp', () => {
	it('prefers takenAt and falls back to created_at only when it is null', () => {
		const captured = localIso(2024, 5, 1);
		const uploaded = localIso(2026, 9, 20);

		expect(assetTimelineTimestamp(item('a', uploaded, captured))).toBe(captured);
		expect(assetTimelineTimestamp(item('b', uploaded, null))).toBe(uploaded);
	});

	it('returns null for dates that cannot be parsed', () => {
		expect(assetTimelineDate(item('bad', 'not-a-date'))).toBeNull();
		expect(assetTimelineDate(item('empty', ''))).toBeNull();
	});
});

describe('formatTimelineDay', () => {
	const now = new Date(2026, 8, 14, 12);

	it('uses Today and Yesterday for the local calendar day', () => {
		expect(formatTimelineDay(new Date(2026, 8, 14, 1), now)).toBe('Today');
		expect(formatTimelineDay(new Date(2026, 8, 13, 23), now)).toBe('Yesterday');
	});

	it('omits the year inside the current year and includes it before that', () => {
		expect(formatTimelineDay(new Date(2026, 8, 10, 9), now)).toBe('Thu, 10 Sep');
		expect(formatTimelineDay(new Date(2024, 8, 14, 9), now)).toBe(
			'Sat, 14 Sep 2024'
		);
	});
});

describe('groupAssetsByDay', () => {
	const now = new Date(2026, 8, 14, 12);

	it('groups consecutive local days while preserving backend order', () => {
		const groups = groupAssetsByDay(
			[
				item('a', localIso(2026, 8, 14, 18)),
				item('b', localIso(2026, 8, 14, 9)),
				item('c', localIso(2026, 8, 13, 23))
			],
			now
		);

		expect(groups.map((group) => group.day)).toEqual([
			localDayKey(new Date(2026, 8, 14)),
			localDayKey(new Date(2026, 8, 13))
		]);
		expect(groups.map((group) => group.label)).toEqual([
			'Today',
			'Yesterday'
		]);
		expect(groups[0].items.map((entry) => entry.id)).toEqual(['a', 'b']);
		expect(groups[1].items.map((entry) => entry.id)).toEqual(['c']);
	});

	it('uses local day boundaries, not UTC calendar days', () => {
		// 00:30 local is the previous UTC day in positive offset zones; the
		// grouping must follow the viewer's local calendar.
		const localLate = new Date(2026, 8, 14, 0, 30);
		const localEarlier = new Date(2026, 8, 13, 23, 30);

		const groups = groupAssetsByDay(
			[
				item('late', localLate.toISOString()),
				item('earlier', localEarlier.toISOString())
			],
			now
		);

		expect(groups).toHaveLength(2);
		expect(groups[0].day).toBe(localDayKey(localLate));
		expect(groups[1].day).toBe(localDayKey(localEarlier));
	});

	it('merges a next page into the previous page’s boundary day', () => {
		const firstPage = [
			item('newer', localIso(2026, 8, 14, 20)),
			item('boundary-a', localIso(2026, 8, 13, 20))
		];
		const secondPage = [
			item('boundary-b', localIso(2026, 8, 13, 8)),
			item('older', localIso(2026, 8, 12, 8))
		];

		const before = groupAssetsByDay(firstPage, now);
		const after = groupAssetsByDay([...firstPage, ...secondPage], now);

		expect(before).toHaveLength(2);
		expect(after).toHaveLength(3);
		expect(after[1].items.map((entry) => entry.id)).toEqual([
			'boundary-a',
			'boundary-b'
		]);
		expect(after.filter((group) => group.label === 'Yesterday')).toHaveLength(1);
		expect(new Set(after.map((group) => group.key)).size).toBe(after.length);
	});

	it('keeps unparseable timestamps in a safe Unknown group', () => {
		const groups = groupAssetsByDay(
			[
				item('bad-1', 'not-a-date'),
				item('bad-2', ''),
				item('good', localIso(2026, 8, 14))
			],
			now
		);

		expect(groups.map((group) => group.label)).toEqual([
			'Unknown date',
			'Today'
		]);
		expect(groups[0].day).toBeNull();
		expect(groups[0].items.map((entry) => entry.id)).toEqual([
			'bad-1',
			'bad-2'
		]);
	});

	it('returns no groups for an empty page', () => {
		expect(groupAssetsByDay([], now)).toEqual([]);
	});
});

describe('groupAssetsByTimeline', () => {
	const now = new Date(2026, 8, 20, 12);

	it('formats week labels for same-month, cross-month, prior-year, and cross-year Mon-Sun weeks', () => {
		expect(formatTimelineWeek(new Date(2026, 8, 16), now)).toBe('Sep 14 – 20');
		expect(formatTimelineWeek(new Date(2026, 8, 2), now)).toBe('Aug 31 – Sep 6');
		expect(formatTimelineWeek(new Date(2024, 8, 18), now)).toBe(
			'Sep 16 – 22, 2024'
		);
		expect(formatTimelineWeek(new Date(2025, 11, 31), now)).toBe(
			'Dec 29, 2025 – Jan 4, 2026'
		);
	});

	it('formats month and year labels', () => {
		expect(formatTimelineMonth(new Date(2026, 8, 14))).toBe('September 2026');
		expect(formatTimelineYear(new Date(2026, 8, 14))).toBe('2026');
	});

	it('groups by week across month and year boundaries and merges across pages', () => {
		const page1 = [
			item('sun', localIso(2026, 8, 6, 18)),
			item('mon', localIso(2026, 8, 1, 10)),
			item('jan-boundary', localIso(2026, 0, 2, 12))
		];
		const page2 = [
			item('dec-boundary', localIso(2025, 11, 30, 12)),
			item('prior-year', localIso(2024, 8, 15, 12))
		];

		const merged = groupAssetsByTimeline([...page1, ...page2], 'week', now);

		expect(merged.map((group) => group.label)).toEqual([
			'Aug 31 – Sep 6',
			'Dec 29, 2025 – Jan 4, 2026',
			'Sep 9 – 15, 2024'
		]);
		expect(merged[0].items.map((entry) => entry.id)).toEqual(['sun', 'mon']);
		expect(merged[1].items.map((entry) => entry.id)).toEqual([
			'jan-boundary',
			'dec-boundary'
		]);
	});

	it('groups by month and merges boundary pages', () => {
		const page1 = [
			item('sep-late', localIso(2026, 8, 20)),
			item('sep-early', localIso(2026, 8, 2))
		];
		const page2 = [
			item('sep-page2', localIso(2026, 8, 1)),
			item('aug', localIso(2026, 7, 29))
		];

		const groups = groupAssetsByTimeline([...page1, ...page2], 'month', now);

		expect(groups.map((group) => group.label)).toEqual([
			'September 2026',
			'August 2026'
		]);
		expect(groups[0].items.map((entry) => entry.id)).toEqual([
			'sep-late',
			'sep-early',
			'sep-page2'
		]);
	});

	it('groups by year and keeps invalid dates under Unknown date', () => {
		const groups = groupAssetsByTimeline(
			[
				item('y26-a', localIso(2026, 8, 14)),
				item('y26-b', localIso(2026, 0, 3)),
				item('y25', localIso(2025, 4, 1)),
				item('bad', 'invalid-date')
			],
			'year',
			now
		);

		expect(groups.map((group) => group.label)).toEqual([
			'2026',
			'2025',
			'Unknown date'
		]);
		expect(groups[0].items.map((entry) => entry.id)).toEqual([
			'y26-a',
			'y26-b'
		]);
	});
});
