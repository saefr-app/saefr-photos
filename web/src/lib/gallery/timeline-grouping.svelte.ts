import { browser } from '$app/env';
import {
	DEFAULT_TIMELINE_GROUPING,
	isTimelineGrouping,
	readStoredTimelineGrouping,
	TIMELINE_GROUPING_STORAGE_KEY,
	writeStoredTimelineGrouping,
	type TimelineGrouping
} from './timeline-grouping';

let preference = $state<TimelineGrouping>(DEFAULT_TIMELINE_GROUPING);
let started = false;

function storage(): Storage | null {
	if (!browser) return null;
	try {
		return window.localStorage;
	} catch {
		// Access itself can throw in private or locked-down contexts.
		return null;
	}
}

function onStorage(event: StorageEvent): void {
	if (event.key !== null && event.key !== TIMELINE_GROUPING_STORAGE_KEY) return;
	preference = readStoredTimelineGrouping(storage());
}

/**
 * Adopts the saved preference and starts cross-tab sync. Safe to call more than
 * once; component code can also rely on the module-level initialization below.
 */
function initialize(): void {
	if (!browser || started) return;
	started = true;
	preference = readStoredTimelineGrouping(storage());
	window.addEventListener('storage', onStorage);
}

function set(next: TimelineGrouping): void {
	if (!isTimelineGrouping(next)) return;
	preference = next;
	writeStoredTimelineGrouping(storage(), next);
}

export const timelineGrouping = {
	initialize,
	set,
	get preference(): TimelineGrouping {
		return preference;
	}
};

// The gallery is client-rendered (`ssr = false`), so adopting the saved
// grouping at import time gives the first painted timeline the right sections.
if (browser) initialize();
