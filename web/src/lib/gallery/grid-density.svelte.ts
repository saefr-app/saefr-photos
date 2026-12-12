import { browser } from '$app/env';
import { DEMO_MODE } from '#lib/demo/flag';
import {
	clampPhotosPerRow,
	DEFAULT_PHOTOS_PER_ROW,
	GRID_DENSITY_STORAGE_KEY,
	MAX_PHOTOS_PER_ROW,
	MIN_PHOTOS_PER_ROW,
	readStoredPhotosPerRow,
	writeStoredPhotosPerRow
} from './grid-density';

let photosPerRow = $state<number>(DEFAULT_PHOTOS_PER_ROW);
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
	if (event.key !== null && event.key !== GRID_DENSITY_STORAGE_KEY) return;
	photosPerRow = readStoredPhotosPerRow(storage());
}

/**
 * Adopts the saved preference and starts cross-tab sync. Safe to call more than
 * once; component code can also rely on the module-level initialization below.
 */
function initialize(): void {
	if (!browser || started) return;
	started = true;
	photosPerRow = readStoredPhotosPerRow(storage());
	// Demo hero capture: `?cols=<n>` applies in memory only.
	if (DEMO_MODE) {
		try {
			const params = new URLSearchParams(window.location.search);
			if (params.get('heroCapture') === '1') {
				const cols = params.get('cols');
				if (cols !== null && /^-?\d+$/.test(cols.trim())) {
					photosPerRow = clampPhotosPerRow(Number(cols));
				}
			}
		} catch {
			// Keep the stored density.
		}
	}
	window.addEventListener('storage', onStorage);
}

function set(next: number): void {
	if (!Number.isFinite(next)) return;
	const clamped = clampPhotosPerRow(next);
	photosPerRow = clamped;
	writeStoredPhotosPerRow(storage(), clamped);
}

function increment(): void {
	set(photosPerRow + 1);
}

function decrement(): void {
	set(photosPerRow - 1);
}

export const gridDensity = {
	initialize,
	set,
	increment,
	decrement,
	min: MIN_PHOTOS_PER_ROW,
	max: MAX_PHOTOS_PER_ROW,
	get photosPerRow(): number {
		return photosPerRow;
	}
};

// The gallery is client-rendered (`ssr = false`), so adopting the saved density
// at import time gives the first painted grid the correct column count.
if (browser) initialize();
