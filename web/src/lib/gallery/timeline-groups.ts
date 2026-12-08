import type { AssetPageItem } from '../api/types';
import type { TimelineGrouping } from './timeline-grouping';

export interface AssetTimelineGroup {
	/** Unique key for the rendered section; duplicate runs get an `#n` suffix. */
	key: string;
	/** Local calendar bucket key (`YYYY-MM-DD` / `YYYY-MM` / `YYYY`), or `null` for unparseable dates. */
	day: string | null;
	label: string;
	items: AssetPageItem[];
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const MONTHS = [
	'Jan',
	'Feb',
	'Mar',
	'Apr',
	'May',
	'Jun',
	'Jul',
	'Aug',
	'Sep',
	'Oct',
	'Nov',
	'Dec'
] as const;
const FULL_MONTHS = [
	'January',
	'February',
	'March',
	'April',
	'May',
	'June',
	'July',
	'August',
	'September',
	'October',
	'November',
	'December'
] as const;

interface TimelineAsset {
	takenAt: string | null;
	created_at: string;
}

/**
 * The timeline date contract: extracted capture time when present, otherwise
 * the upload time. Both are backend ISO-8601 strings.
 */
export function assetTimelineTimestamp(asset: TimelineAsset): string {
	return asset.takenAt ?? asset.created_at;
}

/** Parses the effective timestamp; invalid input returns `null` instead of throwing. */
export function assetTimelineDate(asset: TimelineAsset): Date | null {
	const date = new Date(assetTimelineTimestamp(asset));
	return Number.isNaN(date.getTime()) ? null : date;
}

function pad(value: number): string {
	return String(value).padStart(2, '0');
}

/** Local calendar day, deliberately independent of UTC and DST. */
export function localDayKey(date: Date): string {
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function sameLocalDay(a: Date, b: Date): boolean {
	return (
		a.getFullYear() === b.getFullYear() &&
		a.getMonth() === b.getMonth() &&
		a.getDate() === b.getDate()
	);
}

function previousLocalDay(date: Date): Date {
	// Building a new local date avoids 24-hour arithmetic across DST changes.
	return new Date(date.getFullYear(), date.getMonth(), date.getDate() - 1);
}

/**
 * `Today`, `Yesterday`, `Mon, 14 Sep` for the current year, and
 * `Mon, 14 Sep 2024` for an earlier year. Uses fixed English short names so the
 * header is stable regardless of the host locale.
 */
export function formatTimelineDay(date: Date, now: Date = new Date()): string {
	if (sameLocalDay(date, now)) return 'Today';
	if (sameLocalDay(date, previousLocalDay(now))) return 'Yesterday';

	const base = `${WEEKDAYS[date.getDay()]}, ${date.getDate()} ${MONTHS[date.getMonth()]}`;
	return date.getFullYear() === now.getFullYear()
		? base
		: `${base} ${date.getFullYear()}`;
}

/** Local Monday for the week containing `date`. */
export function localWeekStart(date: Date): Date {
	const offsetFromMonday = (date.getDay() + 6) % 7;
	return new Date(
		date.getFullYear(),
		date.getMonth(),
		date.getDate() - offsetFromMonday
	);
}

export function localWeekKey(date: Date): string {
	return localDayKey(localWeekStart(date));
}

export function localMonthKey(date: Date): string {
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
}

export function localYearKey(date: Date): string {
	return `${date.getFullYear()}`;
}

/**
 * Formats a Monday–Sunday local week range:
 * - Same month, current year: `Sep 14 – 20`
 * - Cross-month, current year: `Aug 31 – Sep 6`
 * - Same year, prior year: `Sep 14 – 20, 2024` / `Aug 31 – Sep 6, 2024`
 * - Cross-year: `Dec 29, 2025 – Jan 4, 2026`
 */
export function formatTimelineWeek(
	date: Date,
	now: Date = new Date()
): string {
	const start = localWeekStart(date);
	const end = new Date(
		start.getFullYear(),
		start.getMonth(),
		start.getDate() + 6
	);
	const startMonth = MONTHS[start.getMonth()];
	const endMonth = MONTHS[end.getMonth()];
	const startYear = start.getFullYear();
	const endYear = end.getFullYear();

	if (startYear !== endYear) {
		return `${startMonth} ${start.getDate()}, ${startYear} – ${endMonth} ${end.getDate()}, ${endYear}`;
	}

	const range =
		start.getMonth() === end.getMonth()
			? `${startMonth} ${start.getDate()} – ${end.getDate()}`
			: `${startMonth} ${start.getDate()} – ${endMonth} ${end.getDate()}`;

	return startYear === now.getFullYear() ? range : `${range}, ${startYear}`;
}

export function formatTimelineMonth(date: Date): string {
	return `${FULL_MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

export function formatTimelineShortMonth(date: Date): string {
	return `${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

export function formatTimelineYear(date: Date): string {
	return `${date.getFullYear()}`;
}

function groupByBucket(
	items: readonly AssetPageItem[],
	bucketForDate: (date: Date) => { bucket: string; label: string }
): AssetTimelineGroup[] {
	const groups: AssetTimelineGroup[] = [];
	const keyCounts = new Map<string, number>();
	let current: AssetTimelineGroup | null = null;

	for (const item of items) {
		const date = assetTimelineDate(item);
		const resolved = date ? bucketForDate(date) : null;
		const bucket = resolved ? resolved.bucket : null;
		const baseKey = bucket ?? 'unknown';

		if (!current || current.day !== bucket) {
			const seen = keyCounts.get(baseKey) ?? 0;
			keyCounts.set(baseKey, seen + 1);
			current = {
				key: seen === 0 ? baseKey : `${baseKey}#${seen + 1}`,
				day: bucket,
				label: resolved ? resolved.label : 'Unknown date',
				items: []
			};
			groups.push(current);
		}

		current.items.push(item);
	}

	return groups;
}

/**
 * Groups consecutive assets by local calendar day, preserving backend order
 * inside each group. Re-running this over a page that was appended later makes
 * a shared boundary day merge into the existing section automatically.
 */
export function groupAssetsByDay(
	items: readonly AssetPageItem[],
	now: Date = new Date()
): AssetTimelineGroup[] {
	return groupByBucket(items, (date) => ({
		bucket: localDayKey(date),
		label: formatTimelineDay(date, now)
	}));
}

/**
 * Groups consecutive assets by the selected local timeline granularity while
 * preserving backend descending order and seamless cross-page merging.
 */
export function groupAssetsByTimeline(
	items: readonly AssetPageItem[],
	grouping: TimelineGrouping = 'day',
	now: Date = new Date()
): AssetTimelineGroup[] {
	switch (grouping) {
		case 'day':
			return groupAssetsByDay(items, now);
		case 'week':
			return groupByBucket(items, (date) => ({
				bucket: localWeekKey(date),
				label: formatTimelineWeek(date, now)
			}));
		case 'month':
			return groupByBucket(items, (date) => ({
				bucket: localMonthKey(date),
				label: formatTimelineMonth(date)
			}));
		case 'year':
			return groupByBucket(items, (date) => ({
				bucket: localYearKey(date),
				label: formatTimelineYear(date)
			}));
	}
}
