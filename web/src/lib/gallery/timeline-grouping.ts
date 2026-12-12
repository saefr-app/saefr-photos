/**
 * Pure timeline-grouping preference helpers. Nothing here touches `window` at
 * import time, so the static build and jsdom tests stay safe.
 */

export type TimelineGrouping = 'day' | 'week' | 'month' | 'year';

export const TIMELINE_GROUPING_STORAGE_KEY = 'saefr-timeline-grouping';
export const DEFAULT_TIMELINE_GROUPING: TimelineGrouping = 'day';

export const TIMELINE_GROUPING_OPTIONS: readonly {
	value: TimelineGrouping;
	label: string;
}[] = [
	{ value: 'day', label: 'Day' },
	{ value: 'week', label: 'Week' },
	{ value: 'month', label: 'Month' },
	{ value: 'year', label: 'Year' }
];

const GROUPINGS: ReadonlySet<string> = new Set(['day', 'week', 'month', 'year']);

export function isTimelineGrouping(value: unknown): value is TimelineGrouping {
	return typeof value === 'string' && GROUPINGS.has(value);
}

export function formatTimelineGroupingLabel(grouping: TimelineGrouping): string {
	switch (grouping) {
		case 'day':
			return 'Day';
		case 'week':
			return 'Week';
		case 'month':
			return 'Month';
		case 'year':
			return 'Year';
	}
}

export function parseStoredTimelineGrouping(
	value: string | null
): TimelineGrouping {
	return isTimelineGrouping(value) ? value : DEFAULT_TIMELINE_GROUPING;
}

/** Storage access can throw in private or locked-down browser contexts. */
export function readStoredTimelineGrouping(
	storage: Pick<Storage, 'getItem'> | null | undefined
): TimelineGrouping {
	if (!storage) return DEFAULT_TIMELINE_GROUPING;
	try {
		return parseStoredTimelineGrouping(
			storage.getItem(TIMELINE_GROUPING_STORAGE_KEY)
		);
	} catch {
		return DEFAULT_TIMELINE_GROUPING;
	}
}

export function writeStoredTimelineGrouping(
	storage: Pick<Storage, 'setItem'> | null | undefined,
	grouping: TimelineGrouping
): void {
	if (!storage) return;
	try {
		storage.setItem(TIMELINE_GROUPING_STORAGE_KEY, grouping);
	} catch {
		// The current page still uses the choice; only persistence is lost.
	}
}
