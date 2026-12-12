import { browser } from '$app/env';
import { DEMO_MODE } from '#lib/demo/flag';
import {
	DEFAULT_GALLERY_LAYOUT,
	GALLERY_LAYOUT_STORAGE_KEY,
	isGalleryLayout,
	readStoredLayout,
	writeStoredLayout,
	type GalleryLayout
} from './layout';

let preference = $state<GalleryLayout>(DEFAULT_GALLERY_LAYOUT);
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
	if (event.key !== null && event.key !== GALLERY_LAYOUT_STORAGE_KEY) return;
	preference = readStoredLayout(storage());
}

/**
 * Adopts the saved preference and starts cross-tab sync. Safe to call more than
 * once; component code can also rely on the module-level initialization below.
 */
function initialize(): void {
	if (!browser || started) return;
	started = true;
	preference = readStoredLayout(storage());
	// Demo hero capture: `?layout=square|justified` applies in memory only.
	if (DEMO_MODE) {
		try {
			const params = new URLSearchParams(window.location.search);
			if (params.get('heroCapture') === '1') {
				const requested = params.get('layout');
				if (isGalleryLayout(requested)) preference = requested;
			}
		} catch {
			// Keep the stored layout.
		}
	}
	window.addEventListener('storage', onStorage);
}

function set(next: GalleryLayout): void {
	if (!isGalleryLayout(next)) return;
	preference = next;
	writeStoredLayout(storage(), next);
}

export const layout = {
	initialize,
	set,
	get preference(): GalleryLayout {
		return preference;
	}
};

// The gallery is client-rendered (`ssr = false`), so adopting the saved layout
// at import time gives the first painted grid the correct mode.
if (browser) initialize();
