/**
 * Pure gallery-layout preference helpers. Nothing here touches `window` at
 * import time, so the static build and jsdom tests stay safe.
 */

export type GalleryLayout = 'justified' | 'square';

export const GALLERY_LAYOUT_STORAGE_KEY = 'saefr-gallery-layout';
export const DEFAULT_GALLERY_LAYOUT: GalleryLayout = 'justified';

const LAYOUTS: ReadonlySet<string> = new Set(['justified', 'square']);

export function isGalleryLayout(value: unknown): value is GalleryLayout {
	return typeof value === 'string' && LAYOUTS.has(value);
}

export function parseStoredLayout(value: string | null): GalleryLayout {
	return isGalleryLayout(value) ? value : DEFAULT_GALLERY_LAYOUT;
}

/** Storage access can throw in private or locked-down browser contexts. */
export function readStoredLayout(
	storage: Pick<Storage, 'getItem'> | null | undefined
): GalleryLayout {
	if (!storage) return DEFAULT_GALLERY_LAYOUT;
	try {
		return parseStoredLayout(storage.getItem(GALLERY_LAYOUT_STORAGE_KEY));
	} catch {
		return DEFAULT_GALLERY_LAYOUT;
	}
}

export function writeStoredLayout(
	storage: Pick<Storage, 'setItem'> | null | undefined,
	layout: GalleryLayout
): void {
	if (!storage) return;
	try {
		storage.setItem(GALLERY_LAYOUT_STORAGE_KEY, layout);
	} catch {
		// The current page still uses the choice; only persistence is lost.
	}
}
