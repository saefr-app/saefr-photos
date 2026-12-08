/**
 * Pure grid-density preference helpers. Nothing here touches `window` at
 * import time, so the static build and jsdom tests stay safe.
 */

export const GRID_DENSITY_STORAGE_KEY = 'saefr-grid-photos-per-row';
export const MIN_PHOTOS_PER_ROW = 5;
export const MAX_PHOTOS_PER_ROW = 10;
export const DEFAULT_PHOTOS_PER_ROW = 7;

export function clampPhotosPerRow(value: number): number {
	if (!Number.isFinite(value)) return DEFAULT_PHOTOS_PER_ROW;
	const rounded = Math.round(value);
	return Math.min(MAX_PHOTOS_PER_ROW, Math.max(MIN_PHOTOS_PER_ROW, rounded));
}

export function parseStoredPhotosPerRow(value: string | null): number {
	if (value === null) return DEFAULT_PHOTOS_PER_ROW;
	const trimmed = value.trim();
	if (!/^-?\d+$/.test(trimmed)) return DEFAULT_PHOTOS_PER_ROW;
	const parsed = Number(trimmed);
	return clampPhotosPerRow(parsed);
}

/** Storage access can throw in private or locked-down browser contexts. */
export function readStoredPhotosPerRow(
	storage: Pick<Storage, 'getItem'> | null | undefined
): number {
	if (!storage) return DEFAULT_PHOTOS_PER_ROW;
	try {
		return parseStoredPhotosPerRow(storage.getItem(GRID_DENSITY_STORAGE_KEY));
	} catch {
		return DEFAULT_PHOTOS_PER_ROW;
	}
}

export function writeStoredPhotosPerRow(
	storage: Pick<Storage, 'setItem'> | null | undefined,
	photosPerRow: number
): void {
	if (!storage) return;
	const clamped = clampPhotosPerRow(photosPerRow);
	try {
		storage.setItem(GRID_DENSITY_STORAGE_KEY, String(clamped));
	} catch {
		// The current page still uses the choice; only persistence is lost.
	}
}
