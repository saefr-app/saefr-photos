import type { TimelineGrouping } from './timeline-grouping';
import {
	assetTimelineDate,
	formatTimelineShortMonth,
	formatTimelineYear,
	type AssetTimelineGroup
} from './timeline-groups';

export const MIN_YEAR_LABEL_GAP_PX = 28;
export const MIN_MONTH_DOT_GAP_PX = 12;

export interface MeasuredTimelineGroup {
	key: string;
	label: string;
	day: string | null;
	date: Date | null;
	top: number;
	height: number;
}

export interface TimelineYearMarker {
	year: number;
	label: string;
	/** Normalized vertical position along the scrubber track (`0..1`). */
	ratio: number;
	/** Pixel offset along the scrubber track (`0..trackHeight`). */
	y: number;
	groupKey: string;
}

export interface TimelineMonthMarker {
	year: number;
	month: number;
	key: string;
	/** Normalized vertical position along the scrubber track (`0..1`). */
	ratio: number;
	/** Pixel offset along the scrubber track (`0..trackHeight`). */
	y: number;
	groupKey: string;
}

export interface TimelineScrubberGroupSpan {
	key: string;
	label: string;
	date: Date | null;
	year: number | null;
	startRatio: number;
	endRatio: number;
	top: number;
	height: number;
}

export interface TimelineScrubberModel {
	years: TimelineYearMarker[];
	months: TimelineMonthMarker[];
	spans: TimelineScrubberGroupSpan[];
	baseTop: number;
	totalSpan: number;
}

export interface BuildScrubberModelOptions {
	trackHeight: number;
	scrollHeight: number;
	minYearGapPx?: number;
	minMonthGapPx?: number;
}

export interface ResolvedScrubberPosition {
	ratio: number;
	label: string;
	year: number | null;
	groupKey: string | null;
}

export function clampRatio(value: number): number {
	if (!Number.isFinite(value)) return 0;
	if (value <= 0) return 0;
	if (value >= 1) return 1;
	return value;
}

/**
 * Resolves a representative local `Date` for a timeline group from its items.
 * Returns `null` for `Unknown date` groups or when no item timestamp parses.
 */
export function extractGroupDate(group: AssetTimelineGroup): Date | null {
	if (group.day === null) return null;
	for (const item of group.items) {
		const parsed = assetTimelineDate(item);
		if (parsed) return parsed;
	}
	return null;
}

/**
 * Formats the floating preview pill text for a group date and grouping mode.
 */
export function formatScrubberDateLabel(
	date: Date | null,
	grouping: TimelineGrouping
): string {
	if (!date) return 'Unknown date';
	return grouping === 'year'
		? formatTimelineYear(date)
		: formatTimelineShortMonth(date);
}

/**
 * Builds normalized (`0..1`) year and month rail markers from measured group
 * positions, applying pixel collision avoidance (`>= 28px` between year labels
 * and `>= 12px` between month dots).
 */
export function buildTimelineScrubberModel(
	groups: readonly MeasuredTimelineGroup[],
	options: BuildScrubberModelOptions
): TimelineScrubberModel {
	const trackHeight = Number.isFinite(options.trackHeight)
		? Math.max(0, options.trackHeight)
		: 0;
	const scrollHeight = Number.isFinite(options.scrollHeight)
		? Math.max(0, options.scrollHeight)
		: 0;
	const minYearGapPx = Math.max(
		0,
		options.minYearGapPx ?? MIN_YEAR_LABEL_GAP_PX
	);
	const minMonthGapPx = Math.max(
		0,
		options.minMonthGapPx ?? MIN_MONTH_DOT_GAP_PX
	);

	const sanitized = groups
		.filter(
			(group) =>
				Number.isFinite(group.top) && Number.isFinite(group.height)
		)
		.map((group) => ({
			...group,
			top: Math.max(0, group.top),
			height: Math.max(0, group.height)
		}))
		.sort((a, b) => a.top - b.top);

	if (sanitized.length === 0 || trackHeight <= 0 || scrollHeight <= 0) {
		return {
			years: [],
			months: [],
			spans: [],
			baseTop: 0,
			totalSpan: 0
		};
	}

	const baseTop = sanitized[0].top;
	const maxGroupEnd = sanitized.reduce(
		(max, group) => Math.max(max, group.top + group.height),
		baseTop
	);
	const contentEnd = Math.max(scrollHeight, maxGroupEnd);
	const totalSpan = contentEnd - baseTop;

	if (totalSpan <= 0) {
		return {
			years: [],
			months: [],
			spans: [],
			baseTop,
			totalSpan: 0
		};
	}

	const spans: TimelineScrubberGroupSpan[] = sanitized.map((group) => {
		const startRatio = clampRatio((group.top - baseTop) / totalSpan);
		const endRatio = clampRatio(
			Math.max(startRatio, (group.top + group.height - baseTop) / totalSpan)
		);
		const year = group.date ? group.date.getFullYear() : null;
		return {
			key: group.key,
			label: group.label,
			date: group.date,
			year,
			startRatio,
			endRatio,
			top: group.top,
			height: group.height
		};
	});

	const years: TimelineYearMarker[] = [];
	const seenYears = new Set<number>();
	let lastYearY: number | null = null;

	// First pass: place distinct year markers with >= 28px vertical separation.
	const yearAnchorKeys = new Set<string>();
	for (const span of spans) {
		if (span.year === null || seenYears.has(span.year)) continue;
		seenYears.add(span.year);

		const y = span.startRatio * trackHeight;
		if (lastYearY !== null && Math.abs(y - lastYearY) < minYearGapPx) {
			continue;
		}
		lastYearY = y;
		yearAnchorKeys.add(span.key);
		years.push({
			year: span.year,
			label: String(span.year),
			ratio: span.startRatio,
			y,
			groupKey: span.key
		});
	}

	// Second pass: place distinct month dots between years without colliding
	// with rendered year markers or earlier month dots (>= 12px separation).
	const months: TimelineMonthMarker[] = [];
	const seenMonths = new Set<string>();
	let lastMonthY: number | null = null;

	for (const span of spans) {
		if (!span.date || span.year === null) continue;
		const month = span.date.getMonth() + 1;
		const monthKey = `${span.year}-${month}`;
		if (seenMonths.has(monthKey)) continue;
		seenMonths.add(monthKey);

		// Skip placing a dot directly on top of a group that already owns a year tick.
		if (yearAnchorKeys.has(span.key)) continue;

		const y = span.startRatio * trackHeight;
		const collidesWithYear = years.some(
			(yearMarker) => Math.abs(y - yearMarker.y) < minMonthGapPx
		);
		if (collidesWithYear) continue;

		if (lastMonthY !== null && Math.abs(y - lastMonthY) < minMonthGapPx) {
			continue;
		}
		lastMonthY = y;
		months.push({
			year: span.year,
			month,
			key: monthKey,
			ratio: span.startRatio,
			y,
			groupKey: span.key
		});
	}

	return {
		years,
		months,
		spans,
		baseTop,
		totalSpan
	};
}

/**
 * Resolves the date label, year, and group key for a normalized pointer or
 * scroll ratio (`0..1`).
 */
export function resolveScrubberPosition(
	model: TimelineScrubberModel,
	ratio: number,
	grouping: TimelineGrouping
): ResolvedScrubberPosition {
	const clamped = clampRatio(ratio);
	if (model.spans.length === 0) {
		return {
			ratio: clamped,
			label: '',
			year: null,
			groupKey: null
		};
	}

	let matched = model.spans[0];
	for (const span of model.spans) {
		if (span.startRatio <= clamped + 1e-6) {
			matched = span;
		} else {
			break;
		}
	}

	return {
		ratio: clamped,
		label: formatScrubberDateLabel(matched.date, grouping),
		year: matched.year,
		groupKey: matched.key
	};
}

/**
 * Maps a normalized track ratio (`0..1`) to a `scrollTop` offset inside
 * `0..maxScroll`.
 */
export function ratioToScrollTop(
	ratio: number,
	scrollHeight: number,
	clientHeight: number
): number {
	const maxScroll = Math.max(0, scrollHeight - clientHeight);
	if (!Number.isFinite(maxScroll) || maxScroll <= 0) return 0;
	return clampRatio(ratio) * maxScroll;
}

/**
 * Maps a `scrollTop` offset to a normalized track ratio (`0..1`).
 */
export function scrollTopToRatio(
	scrollTop: number,
	scrollHeight: number,
	clientHeight: number
): number {
	const maxScroll = Math.max(0, scrollHeight - clientHeight);
	if (!Number.isFinite(maxScroll) || maxScroll <= 0) return 0;
	if (!Number.isFinite(scrollTop) || scrollTop <= 0) return 0;
	return clampRatio(scrollTop / maxScroll);
}
