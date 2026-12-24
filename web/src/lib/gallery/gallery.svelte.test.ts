import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AssetPage, AssetPageItem } from '#lib/api';

const mocks = vi.hoisted(() => ({
	listAssets: vi.fn(),
	expire: vi.fn(),
	session: { user: null as { id: string } | null }
}));

vi.mock('#lib/session', () => ({
	session: {
		get user() {
			return mocks.session.user;
		},
		expire: (...args: unknown[]) => mocks.expire(...args)
	}
}));

vi.mock('#lib/api', async (importOriginal) => {
	const actual = await importOriginal<typeof import('#lib/api')>();
	return {
		...actual,
		listAssets: (...args: unknown[]) => mocks.listAssets(...args)
	};
});

import { gallery } from './gallery.svelte';

function pageItem(id: string): AssetPageItem {
	return {
		id,
		filename: `${id}.jpg`,
		mime_type: 'image/jpeg',
		size: 1024,
		created_at: '2026-10-01T10:00:00.000Z',
		takenAt: '2026-10-01T10:00:00.000Z',
		width: 4000,
		height: 3000,
		lifecycle_version: '1'
	};
}

function page(
	items: AssetPageItem[],
	total: number,
	next: string | null = null
): AssetPage {
	return { items, total, next_cursor: next };
}

let ownerSequence = 0;

beforeEach(() => {
	ownerSequence += 1;
	// A fresh owner id forces the module-level cache to reset between tests.
	mocks.session.user = { id: `owner-${ownerSequence}` };
	mocks.listAssets.mockReset();
	mocks.expire.mockReset();
	// The gallery only schedules or runs background refreshes on /photos.
	gallery.enterPhotosRoute();
});

afterEach(() => {
	gallery.leavePhotosRoute();
	vi.useRealTimers();
	vi.restoreAllMocks();
});

async function firstPage(items: AssetPageItem[], total: number): Promise<void> {
	mocks.listAssets.mockResolvedValueOnce(page(items, total));
	await gallery.loadFirstPage();
}

describe('gallery upload refresh', () => {
	it('keeps the visible page mounted while refreshing and updates the total', async () => {
		await firstPage([pageItem('a'), pageItem('b')], 2);
		expect(gallery.status).toBe('ready');
		expect(gallery.total).toBe(2);

		mocks.listAssets.mockResolvedValueOnce(
			page([pageItem('a'), pageItem('b'), pageItem('c')], 3)
		);
		const refresh = gallery.refreshAfterUpload();

		// The quiet refresh must not flip back to the loading skeleton.
		expect(gallery.status).toBe('ready');
		expect(gallery.items.map((item) => item.id)).toEqual(['a', 'b']);

		await refresh;

		expect(gallery.status).toBe('ready');
		expect(gallery.items.map((item) => item.id)).toEqual(['a', 'b', 'c']);
		expect(gallery.total).toBe(3);
	});

	it('keeps the honest pages on screen when the refresh request fails', async () => {
		await firstPage([pageItem('a')], 1);
		mocks.listAssets.mockRejectedValueOnce(new Error('network down'));

		await gallery.refreshAfterUpload();

		expect(gallery.status).toBe('ready');
		expect(gallery.items.map((item) => item.id)).toEqual(['a']);
		expect(gallery.total).toBe(1);
		expect(mocks.expire).not.toHaveBeenCalled();
	});

	it('runs one queued refresh when an upload lands during the first page load', async () => {
		let resolveFirstPage!: (value: AssetPage) => void;
		mocks.listAssets.mockImplementationOnce(
			() =>
				new Promise<AssetPage>((resolve) => {
					resolveFirstPage = resolve;
				})
		);

		const loading = gallery.loadFirstPage();
		expect(gallery.status).toBe('loading');

		// This request is queued rather than dropped or started concurrently.
		await gallery.refreshAfterUpload();
		expect(mocks.listAssets).toHaveBeenCalledTimes(1);

		mocks.listAssets.mockResolvedValueOnce(
			page([pageItem('a'), pageItem('b')], 2)
		);
		resolveFirstPage(page([pageItem('a')], 1));
		await loading;

		await vi.waitFor(() => {
			expect(mocks.listAssets).toHaveBeenCalledTimes(2);
			expect(gallery.items.map((item) => item.id)).toEqual(['a', 'b']);
			expect(gallery.total).toBe(2);
		});
	});

	it('keeps the server total after loading another page', async () => {
		mocks.listAssets.mockResolvedValueOnce(
			page([pageItem('a')], 120, 'p2')
		);
		await gallery.loadFirstPage();
		mocks.listAssets.mockResolvedValueOnce(
			page([pageItem('b')], 120, null)
		);

		await gallery.loadMore();

		expect(gallery.items.map((item) => item.id)).toEqual(['a', 'b']);
		expect(gallery.total).toBe(120);
	});
});

describe('gallery photos route refresh timers', () => {
	it('refreshes again at 1200, 3500 and 8000 ms while /photos is active', async () => {
		vi.useFakeTimers();
		await firstPage([pageItem('a')], 1);
		mocks.listAssets.mockReset();
		mocks.listAssets.mockResolvedValue(
			page([pageItem('a'), pageItem('b')], 2)
		);

		gallery.refreshAfterUploadsSettled();

		await vi.advanceTimersByTimeAsync(1199);
		expect(mocks.listAssets).not.toHaveBeenCalled();
		expect(gallery.total).toBe(1);

		await vi.advanceTimersByTimeAsync(1);
		expect(mocks.listAssets).toHaveBeenCalledTimes(1);
		await Promise.resolve();
		expect(gallery.items.map((item) => item.id)).toEqual(['a', 'b']);
		expect(gallery.total).toBe(2);

		await vi.advanceTimersByTimeAsync(2299);
		expect(mocks.listAssets).toHaveBeenCalledTimes(1);

		await vi.advanceTimersByTimeAsync(1);
		expect(mocks.listAssets).toHaveBeenCalledTimes(2);

		await vi.advanceTimersByTimeAsync(4499);
		expect(mocks.listAssets).toHaveBeenCalledTimes(2);

		await vi.advanceTimersByTimeAsync(1);
		expect(mocks.listAssets).toHaveBeenCalledTimes(3);

		await vi.advanceTimersByTimeAsync(20000);
		expect(mocks.listAssets).toHaveBeenCalledTimes(3);
	});

	it('cancels pending follow-up refreshes when leaving /photos', async () => {
		vi.useFakeTimers();
		await firstPage([pageItem('a')], 1);
		mocks.listAssets.mockReset();
		mocks.listAssets.mockResolvedValue(page([pageItem('a')], 1));

		const baselineTimers = vi.getTimerCount();
		gallery.refreshAfterUploadsSettled();
		expect(vi.getTimerCount()).toBe(baselineTimers + 3);

		gallery.leavePhotosRoute();
		expect(vi.getTimerCount()).toBe(baselineTimers);

		await vi.advanceTimersByTimeAsync(20000);
		expect(mocks.listAssets).not.toHaveBeenCalled();
	});

	it('keeps cancelled follow-up timers from firing after re-entering /photos', async () => {
		vi.useFakeTimers();
		await firstPage([pageItem('a')], 1);
		mocks.listAssets.mockReset();
		mocks.listAssets.mockResolvedValue(page([pageItem('b')], 1));

		gallery.refreshAfterUploadsSettled();
		gallery.leavePhotosRoute();
		gallery.enterPhotosRoute();

		await vi.advanceTimersByTimeAsync(20000);
		expect(mocks.listAssets).not.toHaveBeenCalled();
	});

	it('does not schedule follow-up refreshes when uploads settle while /photos is inactive', async () => {
		vi.useFakeTimers();
		await firstPage([pageItem('a')], 1);
		mocks.listAssets.mockReset();
		mocks.listAssets.mockResolvedValue(page([pageItem('a')], 1));

		gallery.leavePhotosRoute();
		const baselineTimers = vi.getTimerCount();
		gallery.refreshAfterUploadsSettled();

		expect(vi.getTimerCount()).toBe(baselineTimers);
		await vi.advanceTimersByTimeAsync(20000);
		expect(mocks.listAssets).not.toHaveBeenCalled();
	});

	it('does not issue a background refresh for uploads while /photos is inactive', async () => {
		vi.useFakeTimers();
		await firstPage([pageItem('a')], 1);
		mocks.listAssets.mockReset();
		mocks.listAssets.mockResolvedValue(page([pageItem('a')], 1));

		gallery.leavePhotosRoute();
		await gallery.refreshAfterUpload();

		expect(mocks.listAssets).not.toHaveBeenCalled();
		expect(gallery.items.map((item) => item.id)).toEqual(['a']);
		expect(gallery.total).toBe(1);
	});

	it('aborts an in-flight multi-page refresh after leaving /photos', async () => {
		const firstItems = Array.from({ length: 50 }, (_, index) =>
			pageItem(`a-${index}`)
		);
		mocks.listAssets.mockResolvedValueOnce(page(firstItems, 51, 'p2'));
		await gallery.loadFirstPage();
		mocks.listAssets.mockResolvedValueOnce(page([pageItem('z')], 51, null));
		await gallery.loadMore();
		expect(gallery.items).toHaveLength(51);

		let resolvePage!: (value: AssetPage) => void;
		mocks.listAssets.mockImplementationOnce(
			() =>
				new Promise<AssetPage>((resolve) => {
					resolvePage = resolve;
				})
		);
		const refresh = gallery.refreshAfterUpload();
		expect(mocks.listAssets).toHaveBeenCalledTimes(3);

		gallery.leavePhotosRoute();
		resolvePage(page([pageItem('fresh')], 1, null));
		await refresh;

		expect(mocks.listAssets).toHaveBeenCalledTimes(3);
		expect(gallery.items).toHaveLength(51);
	});

	it('cancels a queued refresh when leaving /photos during the first page load', async () => {
		let resolveFirstPage!: (value: AssetPage) => void;
		mocks.listAssets.mockImplementationOnce(
			() =>
				new Promise<AssetPage>((resolve) => {
					resolveFirstPage = resolve;
				})
		);
		const loading = gallery.loadFirstPage();
		expect(gallery.status).toBe('loading');

		await gallery.refreshAfterUpload();
		expect(mocks.listAssets).toHaveBeenCalledTimes(1);

		gallery.leavePhotosRoute();
		resolveFirstPage(page([pageItem('a')], 1));
		await loading;
		await Promise.resolve();

		expect(mocks.listAssets).toHaveBeenCalledTimes(1);
		expect(gallery.items.map((item) => item.id)).toEqual(['a']);
		expect(gallery.total).toBe(1);
	});

	it('resumes deferred upload refreshes after returning to /photos', async () => {
		await firstPage([pageItem('a')], 1);
		mocks.listAssets.mockReset();
		mocks.listAssets.mockResolvedValue(
			page([pageItem('a'), pageItem('b')], 2)
		);

		gallery.leavePhotosRoute();
		await gallery.refreshAfterUpload();
		expect(mocks.listAssets).not.toHaveBeenCalled();

		gallery.enterPhotosRoute();
		gallery.resumeDeferredRefreshes();

		await vi.waitFor(() => {
			expect(mocks.listAssets).toHaveBeenCalledTimes(1);
			expect(gallery.items.map((item) => item.id)).toEqual(['a', 'b']);
			expect(gallery.total).toBe(2);
		});
	});

	it('reschedules deferred follow-up refreshes after returning to /photos', async () => {
		vi.useFakeTimers();
		await firstPage([pageItem('a')], 1);
		mocks.listAssets.mockReset();
		mocks.listAssets.mockResolvedValue(
			page([pageItem('a'), pageItem('b')], 2)
		);

		gallery.refreshAfterUploadsSettled();
		gallery.leavePhotosRoute();
		gallery.enterPhotosRoute();
		gallery.resumeDeferredRefreshes();

		await vi.advanceTimersByTimeAsync(1199);
		expect(mocks.listAssets).not.toHaveBeenCalled();

		await vi.advanceTimersByTimeAsync(1);
		expect(mocks.listAssets).toHaveBeenCalledTimes(1);
		expect(gallery.items.map((item) => item.id)).toEqual(['a', 'b']);
	});

	it('replays only the remaining follow-up window on viewer return', async () => {
		vi.useFakeTimers();
		await firstPage([pageItem('a')], 1);
		mocks.listAssets.mockReset();
		mocks.listAssets.mockResolvedValue(
			page([pageItem('a'), pageItem('b')], 2)
		);

		gallery.refreshAfterUploadsSettled();
		await vi.advanceTimersByTimeAsync(1200);
		expect(mocks.listAssets).toHaveBeenCalledTimes(1);

		gallery.leavePhotosRoute();
		await vi.advanceTimersByTimeAsync(1000);
		expect(mocks.listAssets).toHaveBeenCalledTimes(1);

		gallery.enterPhotosRoute();
		gallery.resumeDeferredRefreshes();

		await vi.advanceTimersByTimeAsync(1299);
		expect(mocks.listAssets).toHaveBeenCalledTimes(1);

		await vi.advanceTimersByTimeAsync(1);
		expect(mocks.listAssets).toHaveBeenCalledTimes(2);

		await vi.advanceTimersByTimeAsync(4499);
		expect(mocks.listAssets).toHaveBeenCalledTimes(2);

		await vi.advanceTimersByTimeAsync(1);
		expect(mocks.listAssets).toHaveBeenCalledTimes(3);

		await vi.advanceTimersByTimeAsync(20000);
		expect(mocks.listAssets).toHaveBeenCalledTimes(3);
	});

	it('runs one catch-up refresh when deferred follow-ups elapsed while away', async () => {
		vi.useFakeTimers();
		await firstPage([pageItem('a')], 1);
		mocks.listAssets.mockReset();
		mocks.listAssets.mockResolvedValue(
			page([pageItem('a'), pageItem('b')], 2)
		);

		gallery.refreshAfterUploadsSettled();
		gallery.leavePhotosRoute();
		await vi.advanceTimersByTimeAsync(10000);
		expect(mocks.listAssets).not.toHaveBeenCalled();

		gallery.enterPhotosRoute();
		gallery.resumeDeferredRefreshes();
		await Promise.resolve();

		await vi.waitFor(() => {
			expect(mocks.listAssets).toHaveBeenCalledTimes(1);
			expect(gallery.items.map((item) => item.id)).toEqual(['a', 'b']);
		});

		await vi.advanceTimersByTimeAsync(20000);
		expect(mocks.listAssets).toHaveBeenCalledTimes(1);
	});

	it('preserves remaining follow-up deadlines across a fresh reload', async () => {
		vi.useFakeTimers();
		await firstPage([pageItem('a')], 1);
		mocks.listAssets.mockReset();
		mocks.listAssets.mockResolvedValue(
			page([pageItem('a'), pageItem('b')], 2)
		);

		gallery.refreshAfterUploadsSettled();
		await vi.advanceTimersByTimeAsync(2000);
		expect(mocks.listAssets).toHaveBeenCalledTimes(1);

		gallery.leavePhotosRoute();
		await vi.advanceTimersByTimeAsync(1000);
		expect(mocks.listAssets).toHaveBeenCalledTimes(1);

		gallery.enterPhotosRoute();
		await gallery.reload();
		expect(mocks.listAssets).toHaveBeenCalledTimes(2);

		await vi.advanceTimersByTimeAsync(499);
		expect(mocks.listAssets).toHaveBeenCalledTimes(2);

		await vi.advanceTimersByTimeAsync(1);
		expect(mocks.listAssets).toHaveBeenCalledTimes(3);

		await vi.advanceTimersByTimeAsync(4500);
		expect(mocks.listAssets).toHaveBeenCalledTimes(4);

		await vi.advanceTimersByTimeAsync(20000);
		expect(mocks.listAssets).toHaveBeenCalledTimes(4);
	});

	it('restarts a fresh reload while the previous first page is still loading', async () => {
		let resolveOld!: (value: AssetPage) => void;
		mocks.listAssets.mockImplementationOnce(
			() =>
				new Promise<AssetPage>((resolve) => {
					resolveOld = resolve;
				})
		);
		const oldLoad = gallery.loadFirstPage();
		expect(gallery.status).toBe('loading');

		gallery.leavePhotosRoute();
		await gallery.refreshAfterUpload();
		expect(mocks.listAssets).toHaveBeenCalledTimes(1);

		gallery.enterPhotosRoute();
		mocks.listAssets.mockResolvedValueOnce(page([pageItem('fresh')], 1));
		await gallery.reload();
		expect(mocks.listAssets).toHaveBeenCalledTimes(2);
		expect(gallery.items.map((item) => item.id)).toEqual(['fresh']);

		resolveOld(page([pageItem('stale')], 1));
		await oldLoad;

		expect(gallery.status).toBe('ready');
		expect(gallery.items.map((item) => item.id)).toEqual(['fresh']);
		expect(gallery.total).toBe(1);
	});

	it('drains an upload refresh queued while loading more', async () => {
		mocks.listAssets.mockResolvedValueOnce(page([pageItem('a')], 2, 'p2'));
		await gallery.loadFirstPage();

		let resolveMore!: (value: AssetPage) => void;
		mocks.listAssets.mockImplementationOnce(
			() =>
				new Promise<AssetPage>((resolve) => {
					resolveMore = resolve;
				})
		);
		const loadingMore = gallery.loadMore();
		expect(gallery.loadingMore).toBe(true);

		await gallery.refreshAfterUpload();
		expect(mocks.listAssets).toHaveBeenCalledTimes(2);

		mocks.listAssets.mockResolvedValueOnce(
			page([pageItem('b'), pageItem('c')], 2)
		);
		resolveMore(page([pageItem('b')], 2, null));
		await loadingMore;

		await vi.waitFor(() => {
			expect(mocks.listAssets).toHaveBeenCalledTimes(3);
			expect(gallery.items.map((item) => item.id)).toEqual(['b', 'c']);
			expect(gallery.total).toBe(2);
		});
	});

	it('does not let an abandoned refresh clear the guard for a newer refresh', async () => {
		await firstPage([pageItem('a')], 1);

		let resolveOld!: (value: AssetPage) => void;
		mocks.listAssets.mockImplementationOnce(
			() =>
				new Promise<AssetPage>((resolve) => {
					resolveOld = resolve;
				})
		);
		const oldRefresh = gallery.refreshAfterUpload();

		mocks.listAssets.mockResolvedValueOnce(page([pageItem('a')], 1));
		await gallery.reload();

		let resolveNew!: (value: AssetPage) => void;
		mocks.listAssets.mockImplementationOnce(
			() =>
				new Promise<AssetPage>((resolve) => {
					resolveNew = resolve;
				})
		);
		const newRefresh = gallery.refreshAfterUpload();
		expect(mocks.listAssets).toHaveBeenCalledTimes(4);

		resolveOld(page([pageItem('stale')], 1));
		await oldRefresh;

		mocks.listAssets.mockResolvedValueOnce(
			page([pageItem('a'), pageItem('b')], 2)
		);
		await gallery.refreshAfterUpload();
		expect(mocks.listAssets).toHaveBeenCalledTimes(4);

		resolveNew(page([pageItem('a'), pageItem('c')], 2));
		await newRefresh;

		await vi.waitFor(() => {
			expect(mocks.listAssets).toHaveBeenCalledTimes(5);
			expect(gallery.items.map((item) => item.id)).toEqual(['a', 'b']);
		});
	});
});

describe('gallery item removal', () => {
	it('drops a removed photo and decrements the server total', async () => {
		await firstPage([pageItem('a'), pageItem('b')], 2);

		gallery.removeItem('a');

		expect(gallery.items.map((item) => item.id)).toEqual(['b']);
		expect(gallery.total).toBe(1);
	});

	it('is idempotent when the same photo is removed twice', async () => {
		await firstPage([pageItem('a')], 1);

		gallery.removeItem('a');
		gallery.removeItem('a');

		expect(gallery.items).toEqual([]);
		expect(gallery.total).toBe(0);
	});

	it('never reports a negative total', async () => {
		await firstPage([pageItem('a')], 0);

		gallery.removeItem('a');

		expect(gallery.total).toBe(0);
	});
});
