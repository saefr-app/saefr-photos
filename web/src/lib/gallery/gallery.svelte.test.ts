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
});

afterEach(() => {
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
