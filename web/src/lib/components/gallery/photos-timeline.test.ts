// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, tick, unmount } from 'svelte';

import type { AssetPageItem } from '#lib/api';
import { gridDensity } from '#lib/gallery/grid-density.svelte';
import { layout } from '#lib/gallery/layout.svelte';
import { timelineGrouping } from '#lib/gallery/timeline-grouping.svelte';

const mocks = vi.hoisted(() => ({
	items: [] as AssetPageItem[],
	markOpened: vi.fn(),
	enterPhotosRoute: vi.fn(),
	leavePhotosRoute: vi.fn(),
	resumeDeferredRefreshes: vi.fn(),
	reload: vi.fn(),
	returnedId: null as string | null,
	assetsAvailable: true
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
		get total() {
			return mocks.items.length;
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
		reload: (...args: unknown[]) => {
			mocks.reload(...args);
			return Promise.resolve();
		},
		loadMore: vi.fn().mockResolvedValue(undefined),
		refreshAfterUpload: vi.fn().mockResolvedValue(undefined),
		removeItem: vi.fn(),
		recordScroll: vi.fn(),
		markOpenedFromGallery: (...args: unknown[]) => mocks.markOpened(...args),
		consumeReturnedFromGallery: () => mocks.returnedId,
		enterPhotosRoute: (...args: unknown[]) => mocks.enterPhotosRoute(...args),
		leavePhotosRoute: (...args: unknown[]) => mocks.leavePhotosRoute(...args),
		resumeDeferredRefreshes: (...args: unknown[]) =>
			mocks.resumeDeferredRefreshes(...args)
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
		state: {
			get status() {
				return 'authenticated';
			},
			get assetsAvailable() {
				return mocks.assetsAvailable;
			}
		},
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
	gridDensity.set(7);
	timelineGrouping.set('day');
	mocks.markOpened.mockReset();
	mocks.enterPhotosRoute.mockReset();
	mocks.leavePhotosRoute.mockReset();
	mocks.resumeDeferredRefreshes.mockReset();
	mocks.reload.mockReset();
	mocks.returnedId = null;
	mocks.assetsAvailable = true;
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
		expect(document.querySelector('section.photo-group h2')?.classList.contains('sr-only')).toBe(
			false
		);
		expect(document.body.textContent).toContain('3 memories captured');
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
		const squareGrid = document.querySelector<HTMLElement>('.grid.square');
		expect(squareGrid?.style.getPropertyValue('--saefr-grid-cols')).toBe('7');
		expect(document.querySelectorAll('.grid.square a.tile')).toHaveLength(3);

		gridDensity.set(9);
		await settle();
		expect(
			document
				.querySelector<HTMLElement>('.grid.square')
				?.style.getPropertyValue('--saefr-grid-cols')
		).toBe('9');
	});

	it('updates section headers and sticky strip title when grouping mode changes', async () => {
		const rectSpy = vi
			.spyOn(HTMLElement.prototype, 'getBoundingClientRect')
			.mockImplementation(function (this: HTMLElement) {
				if (this.tagName === 'MAIN') {
					return { top: 0, bottom: 800, left: 0, right: 1000, width: 1000, height: 800, x: 0, y: 0, toJSON: () => ({}) };
				}
				if (this.classList.contains('photo-group')) {
					const siblings = Array.from(
						this.parentElement?.querySelectorAll('section.photo-group') ?? []
					);
					const index = siblings.indexOf(this);
					const top = 44 + Math.max(0, index) * 240;
					return { top, bottom: top + 200, left: 0, right: 1000, width: 1000, height: 200, x: 0, y: top, toJSON: () => ({}) };
				}
				return { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) };
			});

		try {
			component = mount(PhotosPage, { target: document.body });
			await settle();

			expect(document.querySelector('.panel-strip .strip-title')?.textContent).toBe(
				'Sat, 14 Sep 2024'
			);

			timelineGrouping.set('month');
			await settle();

			const monthHeadings = Array.from(
				document.querySelectorAll('section.photo-group h2')
			).map((node) => node.textContent?.trim());
			expect(monthHeadings).toEqual(['September 2024', 'January 2023']);
			expect(document.querySelector('.panel-strip .strip-title')?.textContent).toBe(
				'September 2024'
			);

			timelineGrouping.set('year');
			await settle();
			const yearHeadings = Array.from(
				document.querySelectorAll('section.photo-group h2')
			).map((node) => node.textContent?.trim());
			expect(yearHeadings).toEqual(['2024', '2023']);
			expect(document.querySelector('.panel-strip .strip-title')?.textContent).toBe(
				'2024'
			);
		} finally {
			rectSpy.mockRestore();
		}
	});

	it('enters the photos route on mount and leaves it on unmount', async () => {
		const mounted = mount(PhotosPage, { target: document.body });
		component = mounted;
		await settle();

		expect(mocks.enterPhotosRoute).toHaveBeenCalledTimes(1);
		expect(mocks.leavePhotosRoute).not.toHaveBeenCalled();

		unmount(mounted);
		component = null;
		await settle();

		expect(mocks.leavePhotosRoute).toHaveBeenCalledTimes(1);
	});

	it('still enters and leaves the photos route when the library is unavailable', async () => {
		mocks.assetsAvailable = false;
		const mounted = mount(PhotosPage, { target: document.body });
		component = mounted;
		await settle();

		expect(mocks.enterPhotosRoute).toHaveBeenCalledTimes(1);
		expect(document.body.textContent).toContain('Photos unavailable');

		unmount(mounted);
		component = null;
		await settle();

		expect(mocks.leavePhotosRoute).toHaveBeenCalledTimes(1);
	});

	it('resumes deferred upload refreshes when returning from the viewer', async () => {
		mocks.returnedId = 'sep-2024-a';
		component = mount(PhotosPage, { target: document.body });
		await settle();

		expect(mocks.resumeDeferredRefreshes).toHaveBeenCalledTimes(1);
		expect(mocks.reload).not.toHaveBeenCalled();
	});

	it('reloads a fresh mount without replaying deferred refreshes', async () => {
		component = mount(PhotosPage, { target: document.body });
		await settle();

		expect(mocks.reload).toHaveBeenCalledTimes(1);
		expect(mocks.resumeDeferredRefreshes).not.toHaveBeenCalled();
	});
});
