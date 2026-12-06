import type { AssetPageItem } from '../api/types';

export interface AssetTimelineGroup {
	/** Unique key for the rendered section; duplicate runs get an `#n` suffix. */
	key: string;
	/** Local calendar day (`YYYY-MM-DD`), or `null` for unparseable dates. */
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

/**
 * Groups consecutive assets by local calendar day, preserving backend order
 * inside each group. Re-running this over a page that was appended later makes
 * a shared boundary day merge into the existing section automatically.
 */
export function groupAssetsByDay(
	items: readonly AssetPageItem[],
	now: Date = new Date()
): AssetTimelineGroup[] {
	const groups: AssetTimelineGroup[] = [];
	const keyCounts = new Map<string, number>();
	let current: AssetTimelineGroup | null = null;

	for (const item of items) {
		const date = assetTimelineDate(item);
		const day = date ? localDayKey(date) : null;
		const baseKey = day ?? 'unknown';

		if (!current || current.day !== day) {
			const seen = keyCounts.get(baseKey) ?? 0;
			keyCounts.set(baseKey, seen + 1);
			current = {
				key: seen === 0 ? baseKey : `${baseKey}#${seen + 1}`,
				day,
				label: date ? formatTimelineDay(date, now) : 'Unknown date',
				items: []
			};
			groups.push(current);
		}

		current.items.push(item);
	}

	return groups;
}
