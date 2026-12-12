import {
	ApiRequestError,
	listAssets,
	type ApiError,
	type AssetPageItem
} from '#lib/api';
import { session } from '#lib/session';
import { nextCursorAfterPage } from './cursor';
import { mergeAssetPage } from './groups';

const PAGE_SIZE = 50;
const GENERIC_MESSAGE = 'Something went wrong. Try again in a moment.';

export type GalleryStatus = 'idle' | 'loading' | 'ready' | 'error';

// Module-level cache shared by the gallery and the viewer. Everything below is
// owner-scoped: a different signed-in user never sees the previous cache.
let ownerId = $state<string | null>(null);
let items = $state<AssetPageItem[]>([]);
let nextCursor = $state<string | null>(null);
let total = $state(0);
let status = $state<GalleryStatus>('idle');
let error = $state<ApiError | null>(null);
let loadingMore = $state(false);
let loadMoreError = $state<ApiError | null>(null);
let hasLoadedPages = $state(false);
let scrollY = $state(0);
// A pending viewer return keeps the click-time scroll snapshot and tile ID.
let openedId = $state<string | null>(null);
// A confirmed upload may land while the first page is already loading; queue
// one more honest reload instead of silently dropping the new asset.
let refreshQueued = false;
// A quiet refresh never clears visible pages, so an upload cannot flash the
// loading skeleton over a library the user is already reading.
let refreshing = false;
// Bounded post-upload refreshes catch EXIF dimensions that the worker writes
// after the upload response (a photo must not stay stuck at a 1:1 tile).
let settledTimers: ReturnType<typeof setTimeout>[] = [];

// Invalidates in-flight responses after a reset or a fresh reload.
let epoch = 0;

function errorOf(caught: unknown): ApiError {
	if (caught instanceof ApiRequestError) return caught.api;
	return { status: 0, message: GENERIC_MESSAGE, kind: 'network' };
}

function owned(): boolean {
	return ownerId !== null && ownerId === (session.user?.id ?? null);
}

function clearState(): void {
	epoch += 1;
	items = [];
	nextCursor = null;
	total = 0;
	status = 'idle';
	error = null;
	loadingMore = false;
	loadMoreError = null;
	hasLoadedPages = false;
	scrollY = 0;
	openedId = null;
	refreshQueued = false;
	refreshing = false;
	for (const timer of settledTimers) clearTimeout(timer);
	settledTimers = [];
}

/** Clears every cached page when the signed-in owner changes. */
function ensureOwner(): void {
	const current = session.user?.id ?? null;
	if (current !== ownerId) {
		ownerId = current;
		clearState();
	}
}

/** A protected request returned 401: drop the cache and end local session state. */
function expire(): void {
	clearState();
	ownerId = null;
	session.expire();
}

async function loadFirstPage(): Promise<void> {
	if (status === 'loading') return;
	ensureOwner();

	status = 'loading';
	error = null;
	loadMoreError = null;
	const requestEpoch = epoch;

	try {
		const page = await listAssets({ limit: PAGE_SIZE });
		if (epoch !== requestEpoch) return;
		items = page.items;
		nextCursor = nextCursorAfterPage(null, page.next_cursor);
		total = page.total;
		hasLoadedPages = true;
		status = 'ready';
		if (refreshQueued) {
			refreshQueued = false;
			void refreshQuietly();
		}
	} catch (caught) {
		if (epoch !== requestEpoch) return;
		const api = errorOf(caught);
		if (api.status === 401) {
			expire();
			return;
		}
		error = api;
		status = 'error';
	}
}

async function loadMore(): Promise<void> {
	ensureOwner();
	if (status !== 'ready' || nextCursor === null || loadingMore) return;

	const requestCursor = nextCursor;
	const requestEpoch = epoch;
	loadingMore = true;
	loadMoreError = null;

	try {
		const page = await listAssets({
			limit: PAGE_SIZE,
			cursor: requestCursor
		});
		if (epoch !== requestEpoch) return;
		items = mergeAssetPage(items, page.items);
		total = page.total;
		// Appending is still useful, but a repeated cursor means we cannot ask
		// this server for another page; stop rather than loop.
		nextCursor = nextCursorAfterPage(requestCursor, page.next_cursor);
	} catch (caught) {
		if (epoch !== requestEpoch) return;
		const api = errorOf(caught);
		if (api.status === 401) {
			expire();
			return;
		}
		// Keep the pages already on screen; only the next page failed.
		loadMoreError = api;
	} finally {
		if (epoch === requestEpoch) loadingMore = false;
	}
}

/** Fresh, non-return mount: forget cached pages and load from the top. */
async function reload(): Promise<void> {
	ensureOwner();
	if (status === 'loading') return;

	refreshQueued = false;

	// Invalidate any in-flight pagination so its result cannot append to the
	// clean state we are about to request.
	epoch += 1;
	items = [];
	nextCursor = null;
	total = 0;
	error = null;
	loadMoreError = null;
	loadingMore = false;
	hasLoadedPages = false;
	status = 'idle';
	openedId = null;
	// An abandoned quiet refresh must not leave its guard set forever.
	refreshing = false;

	await loadFirstPage();
}

/**
 * Quietly re-read every page that is currently visible. It never clears the
 * loaded items or flips the gallery to `loading`, so uploads refresh the grid
 * in place instead of flashing the skeleton. Any failure keeps the honest
 * pages that are already on screen.
 */
async function refreshQuietly(): Promise<void> {
	ensureOwner();
	if (ownerId === null) return;
	if (status === 'loading' || loadingMore || refreshing) {
		refreshQueued = true;
		return;
	}

	const requestEpoch = epoch;
	const pagesWanted = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
	refreshing = true;

	try {
		const collected: AssetPageItem[] = [];
		let cursor: string | null = null;
		let freshTotal: number | null = null;

		for (let index = 0; index < pagesWanted; index += 1) {
			const page = await listAssets({
				limit: PAGE_SIZE,
				...(cursor === null ? {} : { cursor })
			});
			if (epoch !== requestEpoch) return;
			if (index === 0) freshTotal = page.total;
			collected.push(...page.items);
			const next = nextCursorAfterPage(cursor, page.next_cursor);
			if (next === null) {
				cursor = null;
				break;
			}
			cursor = next;
		}

		items = mergeAssetPage([], collected);
		nextCursor = cursor;
		total = freshTotal ?? collected.length;
		hasLoadedPages = true;
		status = 'ready';
		error = null;
	} catch (caught) {
		if (epoch !== requestEpoch) return;
		const api = errorOf(caught);
		if (api.status === 401) {
			expire();
			return;
		}
	} finally {
		// Always release the guard: `reload()` and owner changes bump the epoch
		// mid-refresh, and the abandoned request must not block future ones.
		refreshing = false;
		if (epoch === requestEpoch && refreshQueued) {
			refreshQueued = false;
			void refreshQuietly();
		}
	}
}

/**
 * A confirmed `201` upload. Refresh the visible pages without clearing them;
 * if another upload lands while a refresh is running, one more quiet refresh
 * runs after it instead of dropping the confirmed asset.
 */
async function refreshAfterUpload(): Promise<void> {
	ensureOwner();
	await refreshQuietly();
}

/**
 * The upload queue just settled. EXIF dimensions are written by the worker a
 * moment after the `201`, so refresh once now and a few bounded times after,
 * letting ratio-correct tiles replace the temporary square placeholders.
 */
function refreshAfterUploadsSettled(): void {
	ensureOwner();
	for (const timer of settledTimers) clearTimeout(timer);
	settledTimers = [];
	if (ownerId === null) return;

	for (const delay of [1200, 3500, 8000]) {
		const timer = setTimeout(() => {
			settledTimers = settledTimers.filter((entry) => entry !== timer);
			void refreshQuietly();
		}, delay);
		settledTimers.push(timer);
	}
}

/** Drops a photo that the viewer learned is no longer owner-visible. */
function removeItem(id: string): void {
	ensureOwner();
	const before = items.length;
	items = items.filter((item) => item.id !== id);
	// The cached total is the owner's full collection count, so a row that is
	// genuinely gone must also lower the caption instead of staying stale until
	// the next background refresh.
	if (items.length < before) total = Math.max(0, total - 1);
}

/** Drops a confirmed bulk mutation and keeps the collection total honest. */
function removeItems(ids: readonly string[]): void {
	ensureOwner();
	const removing = new Set(ids);
	if (removing.size === 0) return;
	const before = items.length;
	items = items.filter((item) => !removing.has(item.id));
	total = Math.max(0, total - (before - items.length));
}

function recordScroll(y: number): void {
	ensureOwner();
	if (openedId !== null) return;
	if (!Number.isFinite(y)) return;
	scrollY = Math.max(0, y);
}

/**
 * Snapshot the click-time position, remember the originating tile and mark a
 * viewer return as expected. Keyboard and pointer activation both pass the id
 * so the gallery can restore focus to that exact tile.
 */
function markOpenedFromGallery(id: string): void {
	ensureOwner();
	if (typeof window !== 'undefined') {
		const main = document.querySelector<HTMLElement>('main');
		if (main) {
			const overflowY = getComputedStyle(main).overflowY;
			scrollY =
				overflowY === 'auto' || overflowY === 'scroll'
					? main.scrollTop
					: window.scrollY;
		} else {
			scrollY = window.scrollY;
		}
	}
	openedId = id;
}

/** Returns the originating tile ID once, when the gallery remounts. */
function consumeReturnedFromGallery(): string | null {
	ensureOwner();
	const id = openedId;
	openedId = null;
	return id;
}

export const gallery = {
	get items(): AssetPageItem[] {
		return owned() ? items : [];
	},
	get nextCursor(): string | null {
		return owned() ? nextCursor : null;
	},
	get total(): number {
		return owned() ? total : 0;
	},
	get status(): GalleryStatus {
		return owned() ? status : 'idle';
	},
	get error(): ApiError | null {
		return owned() ? error : null;
	},
	get loadingMore(): boolean {
		return owned() ? loadingMore : false;
	},
	get loadMoreError(): ApiError | null {
		return owned() ? loadMoreError : null;
	},
	get hasLoaded(): boolean {
		return owned() && hasLoadedPages;
	},
	get scrollY(): number {
		return owned() ? scrollY : 0;
	},
	get belongsToCurrentUser(): boolean {
		return owned();
	},
	/**
	 * True between a gallery tile activation and the return to the gallery.
	 * The viewer uses this to decide whether `history.back()` lands on `/photos`.
	 */
	get fromGallery(): boolean {
		return owned() && openedId !== null;
	},
	loadFirstPage,
	loadMore,
	reload,
	refreshAfterUpload,
	refreshAfterUploadsSettled,
	removeItem,
	removeItems,
	recordScroll,
	markOpenedFromGallery,
	consumeReturnedFromGallery
};
