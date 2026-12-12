import { describe, expect, it } from 'vitest';

import type { AssetPageItem } from '../api/types';
import { groupAssetsByTimeline } from './timeline-groups';
import {
	buildTimelineScrubberModel,
	extractGroupDate,
	formatScrubberDateLabel,
	ratioToScrollTop,
	resolveScrubberPosition,
	scrollTopToRatio,
	type MeasuredTimelineGroup
} from './timeline-scrubber';

function localIso(year: number, monthIndex: number, day: number): string {
	return new Date(year, monthIndex, day, 12).toISOString();
}

function item(id: string, takenAt: string | null): AssetPageItem {
	return {
		id,
		filename: `${id}.jpg`,
		mime_type: 'image/jpeg',
		size: 1024,
		created_at: takenAt ?? 'invalid-date',
		takenAt,
		width: 4000,
		height: 3000,
		lifecycle_version: '0'
	};
}

function measuredGroup(
	key: string,
	year: number | null,
	monthIndex: number | null,
	top: number,
	height = 200
): MeasuredTimelineGroup {
	const date =
		year !== null && monthIndex !== null
			? new Date(year, monthIndex, 10, 12)
			: null;
	return {
		key,
		label: date ? `${year}-${monthIndex! + 1}` : 'Unknown date',
		day: date ? `${year}-${String(monthIndex! + 1).padStart(2, '0')}` : null,
		date,
		top,
		height
	};
}

describe('timeline-scrubber pure model', () => {
	it('generates year markers and deduplicated month dots across day groups', () => {
		const now = new Date(2026, 10, 20, 12);
		const groups = groupAssetsByTimeline(
			[
				item('nov-20', localIso(2026, 10, 20)),
				item('nov-05', localIso(2026, 10, 5)),
				item('oct-14', localIso(2026, 9, 14)),
				item('aug-02', localIso(2026, 7, 2)),
				item('dec-25', localIso(2025, 11, 25)),
				item('jun-25', localIso(2025, 5, 10)),
				item('mar-24', localIso(2024, 2, 1))
			],
			'day',
			now
		);

		const measured: MeasuredTimelineGroup[] = groups.map((group, index) => ({
			key: group.key,
			label: group.label,
			day: group.day,
			date: extractGroupDate(group),
			top: 44 + index * 300,
			height: 280
		}));

		const model = buildTimelineScrubberModel(measured, {
			trackHeight: 700,
			scrollHeight: 2200
		});

		expect(model.years.map((y) => y.label)).toEqual(['2026', '2025', '2024']);
		// November 2026 has two day groups (nov-20, nov-05) and owns the 2026 year
		// tick, so only Oct 2026, Aug 2026, and Jun 2025 become distinct month dots.
		expect(model.months.map((m) => m.key)).toEqual([
			'2026-10',
			'2026-8',
			'2025-6'
		]);
		expect(model.years[0].ratio).toBe(0);
		expect(model.years[1].ratio).toBeGreaterThan(model.months[1].ratio);
		expect(model.years[2].ratio).toBeGreaterThan(model.months[2].ratio);
	});

	it('handles single-year libraries with month dots below the year marker', () => {
		const measured = [
			measuredGroup('2026-11', 2026, 10, 44),
			measuredGroup('2026-09', 2026, 8, 444),
			measuredGroup('2026-06', 2026, 5, 844),
			measuredGroup('2026-02', 2026, 1, 1244)
		];

		const model = buildTimelineScrubberModel(measured, {
			trackHeight: 600,
			scrollHeight: 1600
		});

		expect(model.years.map((y) => y.label)).toEqual(['2026']);
		expect(model.months.map((m) => m.key)).toEqual([
			'2026-9',
			'2026-6',
			'2026-2'
		]);
	});

	it('skips numeric markers for Unknown date groups while resolving Unknown date labels', () => {
		const measured = [
			measuredGroup('2026-11', 2026, 10, 44, 300),
			measuredGroup('2025-05', 2025, 4, 444, 300),
			measuredGroup('unknown', null, null, 844, 300)
		];

		const model = buildTimelineScrubberModel(measured, {
			trackHeight: 600,
			scrollHeight: 1200
		});

		expect(model.years.map((y) => y.label)).toEqual(['2026', '2025']);
		expect(model.months).toEqual([]);

		expect(resolveScrubberPosition(model, 0, 'day').label).toBe('Nov 2026');
		expect(resolveScrubberPosition(model, 0.4, 'week').label).toBe('May 2025');
		expect(resolveScrubberPosition(model, 0.85, 'month').label).toBe(
			'Unknown date'
		);
		expect(resolveScrubberPosition(model, 0.85, 'year').label).toBe(
			'Unknown date'
		);
	});

	it('enforces minimum vertical spacing (>= 28px years, >= 12px months)', () => {
		const measured = [
			measuredGroup('2026-11', 2026, 10, 0, 50),
			measuredGroup('2026-10', 2026, 9, 60, 50),
			measuredGroup('2026-09', 2026, 8, 90, 50),
			measuredGroup('2026-08', 2026, 7, 150, 50),
			measuredGroup('2025-12', 2025, 11, 200, 50),
			measuredGroup('2024-12', 2024, 11, 500, 100)
		];

		// Total span = 1000, trackHeight = 100 -> 100px = 10px on track.
		// 2026 is at y=0, 2025 is at y=20 (< 28px from 2026 -> skipped), 2024 is at y=50 (>= 28px -> kept).
		// Month 2026-10 is at y=6 (< 12px from 2026 -> skipped), 2026-09 is at y=9 (< 12px -> skipped),
		// 2026-08 is at y=15 (>= 12px from 2026 -> kept), 2025-12 is at y=20 (< 12px from 2026-08 -> skipped).
		const model = buildTimelineScrubberModel(measured, {
			trackHeight: 100,
			scrollHeight: 1000
		});

		expect(model.years.map((y) => y.label)).toEqual(['2026', '2024']);
		for (let i = 1; i < model.years.length; i++) {
			expect(Math.abs(model.years[i].y - model.years[i - 1].y)).toBeGreaterThanOrEqual(
				28
			);
		}

		expect(model.months.map((m) => m.key)).toEqual(['2026-8']);
		for (const month of model.months) {
			for (const year of model.years) {
				expect(Math.abs(month.y - year.y)).toBeGreaterThanOrEqual(12);
			}
		}
	});

	it('resolves MMM YYYY in day/week/month modes and Year in year mode', () => {
		const date = new Date(2026, 10, 15);
		expect(formatScrubberDateLabel(date, 'day')).toBe('Nov 2026');
		expect(formatScrubberDateLabel(date, 'week')).toBe('Nov 2026');
		expect(formatScrubberDateLabel(date, 'month')).toBe('Nov 2026');
		expect(formatScrubberDateLabel(date, 'year')).toBe('2026');
		expect(formatScrubberDateLabel(null, 'day')).toBe('Unknown date');

		const model = buildTimelineScrubberModel(
			[
				measuredGroup('2026', 2026, 10, 44, 400),
				measuredGroup('2025', 2025, 3, 444, 400)
			],
			{ trackHeight: 500, scrollHeight: 1000 }
		);

		expect(resolveScrubberPosition(model, 0.1, 'month')).toMatchObject({
			label: 'Nov 2026',
			year: 2026
		});
		expect(resolveScrubberPosition(model, 0.7, 'year')).toMatchObject({
			label: '2025',
			year: 2025
		});
	});

	it('handles zero-height containers, empty inputs, and non-monotonic group offsets safely', () => {
		expect(
			buildTimelineScrubberModel([], { trackHeight: 500, scrollHeight: 1000 })
		).toEqual({
			years: [],
			months: [],
			spans: [],
			baseTop: 0,
			totalSpan: 0
		});

		expect(
			buildTimelineScrubberModel([measuredGroup('a', 2026, 1, 0, 200)], {
				trackHeight: 0,
				scrollHeight: 1000
			}).years
		).toEqual([]);

		expect(
			buildTimelineScrubberModel([measuredGroup('a', 2026, 1, 0, 200)], {
				trackHeight: 400,
				scrollHeight: 0
			}).years
		).toEqual([]);

		// Non-monotonic top values are sorted before building spans.
		const nonMonotonic = buildTimelineScrubberModel(
			[
				measuredGroup('older-lower', 2024, 1, 600, 200),
				measuredGroup('newer-higher', 2026, 5, 44, 200)
			],
			{ trackHeight: 500, scrollHeight: 1000 }
		);
		expect(nonMonotonic.years.map((y) => y.label)).toEqual(['2026', '2024']);
		expect(resolveScrubberPosition(nonMonotonic, 0, 'day').label).toBe(
			'Jun 2026'
		);

		expect(ratioToScrollTop(0.5, 500, 800)).toBe(0);
		expect(ratioToScrollTop(Number.NaN, 2000, 800)).toBe(0);
		expect(ratioToScrollTop(0.5, 2000, 800)).toBe(600);
		expect(scrollTopToRatio(600, 2000, 800)).toBe(0.5);
		expect(scrollTopToRatio(500, 500, 800)).toBe(0);
	});
});
