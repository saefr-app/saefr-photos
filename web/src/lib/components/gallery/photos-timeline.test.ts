// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, tick, unmount } from 'svelte';

import type { AssetPageItem } from '#lib/api';
import { layout } from '#lib/gallery/layout.svelte';

const mocks = vi.hoisted(() => ({
	items: [] as AssetPageItem[],
	markOpened: vi.fn()
}));

vi.mock('#lib/gallery/gallery.svelte', () => ({
	gallery: {
		get items() {
			return mocks.items;
		},
		get status() {
			return 'ready';
		},
		get error() {
			return null;
		},
		get nextCursor() {
			return null;
		},
		get hasLoaded() {
			return true;
		},
		get belongsToCurrentUser() {
			return true;
		},
		get loadingMore() {
			return false;
		},
		get loadMoreError() {
			return null;
		},
		get scrollY() {
			return 0;
		},
		get fromGallery() {
			return false;
		},
		reload: vi.fn().mockResolvedValue(undefined),
		loadMore: vi.fn().mockResolvedValue(undefined),
		refreshAfterUpload: vi.fn().mockResolvedValue(undefined),
		removeItem: vi.fn(),
		recordScroll: vi.fn(),
		markOpenedFromGallery: (...args: unknown[]) => mocks.markOpened(...args),
		consumeReturnedFromGallery: () => null
	}
}));

vi.mock('#lib/session', () => ({
	session: {
		user: {
			id: 'user-1',
			username: 'alice',
			role: 'user',
			passwordChangeRequired: false
		},
		state: { status: 'authenticated', assetsAvailable: true },
		isAdmin: false,
		expire: vi.fn(),
		signOut: vi.fn()
	}
}));

vi.mock('#lib/upload/upload.svelte', () => ({
	upload: {
		addFiles: vi.fn(),
		ensureOwner: vi.fn(),
		items: [],
		total: 0,
		completed: 0,
		failed: 0,
		active: false,
		blocked: null,
		duplicateCount: 0,
		canClose: true,
		dismissAll: vi.fn(),
		dismissSettled: vi.fn(),
		clearDuplicateNotice: vi.fn(),
		retry: vi.fn(),
		dismiss: vi.fn()
	}
}));

import PhotosPage from '../../../routes/(app)/photos/+page.svelte';

function item(
	id: string,
	takenAt: string | null,
	createdAt = '2026-10-01T10:00:00.000Z'
): AssetPageItem {
	return {
		id,
		filename: `${id}.jpg`,
		mime_type: 'image/jpeg',
		size: 1024,
		created_at: createdAt,
		takenAt,
		width: 4000,
		height: 3000,
		lifecycle_version: '0'
	};
}

async function settle(): Promise<void> {
	await tick();
	await Promise.resolve();
	await Promise.resolve();
	await tick();
}

let component: ReturnType<typeof mount> | null = null;

beforeEach(() => {
	document.body.innerHTML = '';
	window.localStorage.clear();
	layout.set('justified');
	mocks.markOpened.mockReset();
	mocks.items = [
		item('sep-2024-a', '2024-09-14T10:00:00.000Z'),
		item('sep-2024-b', '2024-09-14T08:00:00.000Z'),
		item('jan-2023', '2023-01-02T10:00:00.000Z')
	];

	Object.defineProperty(window, 'matchMedia', {
		writable: true,
		value: vi.fn().mockImplementation((query: string) => ({
			matches: false,
			media: query,
			onchange: null,
			addEventListener: vi.fn(),
			removeEventListener: vi.fn(),
			addListener: vi.fn(),
			removeListener: vi.fn(),
			dispatchEvent: vi.fn()
		}))
	});

	globalThis.IntersectionObserver = class {
		observe() {}
		unobserve() {}
		disconnect() {}
	} as unknown as typeof IntersectionObserver;

	globalThis.ResizeObserver = class {
		observe() {}
		unobserve() {}
		disconnect() {}
	} as unknown as typeof ResizeObserver;
});

afterEach(() => {
	if (component) unmount(component);
	component = null;
	document.body.innerHTML = '';
});

describe('Photos timeline layout', () => {
	it('renders day headers with the justified row engine', async () => {
		component = mount(PhotosPage, { target: document.body });
		await settle();

		const headings = Array.from(document.querySelectorAll('section.photo-group h2')).map(
			(node) => node.textContent?.trim()
		);
		expect(headings).toEqual(['Sat, 14 Sep 2024', 'Mon, 2 Jan 2023']);
		expect(document.querySelectorAll('a.tile')).toHaveLength(3);
		expect(
			document.querySelector('[data-gallery-layout="justified"]')
		).not.toBeNull();
		expect(document.querySelectorAll('.row').length).toBeGreaterThan(0);
	});

	it('keeps the same day headers when switching to the square grid', async () => {
		component = mount(PhotosPage, { target: document.body });
		await settle();

		layout.set('square');
		await settle();

		const headings = Array.from(document.querySelectorAll('section.photo-group h2')).map(
			(node) => node.textContent?.trim()
		);
		expect(headings).toEqual(['Sat, 14 Sep 2024', 'Mon, 2 Jan 2023']);
		expect(document.querySelector('[data-gallery-layout="justified"]')).toBeNull();
		expect(document.querySelectorAll('.grid.square a.tile')).toHaveLength(3);
	});
});
