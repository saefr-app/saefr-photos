// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
	DEFAULT_TIMELINE_GROUPING,
	isTimelineGrouping,
	parseStoredTimelineGrouping,
	readStoredTimelineGrouping,
	TIMELINE_GROUPING_STORAGE_KEY,
	writeStoredTimelineGrouping
} from './timeline-grouping';

describe('isTimelineGrouping', () => {
	it('accepts only day, week, month, and year', () => {
		expect(isTimelineGrouping('day')).toBe(true);
		expect(isTimelineGrouping('week')).toBe(true);
		expect(isTimelineGrouping('month')).toBe(true);
		expect(isTimelineGrouping('year')).toBe(true);
		expect(isTimelineGrouping('decade')).toBe(false);
		expect(isTimelineGrouping('DAY')).toBe(false);
		expect(isTimelineGrouping(null)).toBe(false);
	});
});

describe('stored timeline grouping preference', () => {
	it('defaults to day on missing or invalid values', () => {
		expect(DEFAULT_TIMELINE_GROUPING).toBe('day');
		expect(parseStoredTimelineGrouping(null)).toBe('day');
		expect(parseStoredTimelineGrouping('quarter')).toBe('day');
		expect(readStoredTimelineGrouping(null)).toBe('day');
	});

	it('reads and writes valid groupings safely', () => {
		expect(readStoredTimelineGrouping({ getItem: () => 'month' })).toBe('month');
		const writes: Array<[string, string]> = [];
		writeStoredTimelineGrouping(
			{ setItem: (key, value) => writes.push([key, value]) },
			'week'
		);
		expect(writes).toEqual([[TIMELINE_GROUPING_STORAGE_KEY, 'week']]);
	});
});

describe('timelineGrouping store', () => {
	beforeEach(() => {
		window.localStorage.clear();
		vi.resetModules();
	});

	it('persists grouping changes and hydrates across loads', async () => {
		const { timelineGrouping } = await import('./timeline-grouping.svelte');
		expect(timelineGrouping.preference).toBe('day');

		timelineGrouping.set('year');
		expect(timelineGrouping.preference).toBe('year');
		expect(window.localStorage.getItem(TIMELINE_GROUPING_STORAGE_KEY)).toBe(
			'year'
		);

		vi.resetModules();
		const { timelineGrouping: reloaded } = await import(
			'./timeline-grouping.svelte'
		);
		expect(reloaded.preference).toBe('year');
	});
});
