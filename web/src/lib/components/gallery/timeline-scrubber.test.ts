// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, tick, unmount } from 'svelte';

import type { AssetPageItem, TrashPageItem } from '#lib/api';
import { gridDensity } from '#lib/gallery/grid-density.svelte';
import { layout } from '#lib/gallery/layout.svelte';
import { timelineGrouping } from '#lib/gallery/timeline-grouping.svelte';

const mocks = vi.hoisted(() => ({
	pathname: '/photos',
	items: [] as AssetPageItem[],
	trashItems: [] as TrashPageItem[],
	isDesktop: true
}));

vi.mock('$app/state', () => ({
	page: {
		get url() {
			return new URL(`http://localhost${mocks.pathname}`);
		}
	}
}));

vi.mock('$app/navigation', () => ({
	goto: vi.fn()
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
		reload: vi.fn().mockResolvedValue(undefined),
		loadMore: vi.fn().mockResolvedValue(undefined),
		refreshAfterUpload: vi.fn().mockResolvedValue(undefined),
		removeItem: vi.fn(),
		recordScroll: vi.fn(),
		markOpenedFromGallery: vi.fn(),
		consumeReturnedFromGallery: () => null,
		enterPhotosRoute: vi.fn(),
		leavePhotosRoute: vi.fn(),
		resumeDeferredRefreshes: vi.fn()
	}
}));

vi.mock('#lib/api', async (importOriginal) => {
	const actual = await importOriginal<typeof import('#lib/api')>();
	return {
		...actual,
		listTrash: vi.fn().mockImplementation(async () => ({
			items: mocks.trashItems,
			total: 3,
			next_cursor: null
		}))
	};
});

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
import TrashPage from '../../../routes/(app)/trash/+page.svelte';

function makePhoto(id: string, takenAt: string): AssetPageItem {
	return {
		id,
		filename: `${id}.jpg`,
		mime_type: 'image/jpeg',
		size: 1024,
		created_at: takenAt,
		takenAt,
		width: 4000,
		height: 3000,
		lifecycle_version: '0'
	};
}

function makeTrash(id: string): TrashPageItem {
	return {
		id,
		filename: `${id}.jpg`,
		mime_type: 'image/jpeg',
		size: 1024,
		created_at: '2026-10-01T10:00:00.000Z',
		takenAt: null,
		width: 4000,
		height: 3000,
		trashed_at: '2026-10-02T10:00:00.000Z',
		lifecycle_version: '1'
	};
}

async function settle(): Promise<void> {
	await tick();
	await Promise.resolve();
	await Promise.resolve();
	await tick();
}

function installScrollGeometry(options: {
	scrollHeight: number;
	clientHeight: number;
	trackHeight?: number;
}) {
	const trackHeight = options.trackHeight ?? Math.max(100, options.clientHeight - 68);
	const scrollHeightProp = vi
		.spyOn(HTMLElement.prototype, 'scrollHeight', 'get')
		.mockImplementation(function (this: HTMLElement) {
			return this.tagName === 'MAIN' ? options.scrollHeight : 0;
		});
	const clientHeightProp = vi
		.spyOn(HTMLElement.prototype, 'clientHeight', 'get')
		.mockImplementation(function (this: HTMLElement) {
			if (this.tagName === 'MAIN') return options.clientHeight;
			if (this.classList.contains('timeline-scrubber')) return trackHeight;
			return 0;
		});
	const rectSpy = vi
		.spyOn(HTMLElement.prototype, 'getBoundingClientRect')
		.mockImplementation(function (this: HTMLElement) {
			if (this.tagName === 'MAIN') {
				return {
					top: 0,
					bottom: options.clientHeight,
					left: 0,
					right: 1200,
					width: 1200,
					height: options.clientHeight,
					x: 0,
					y: 0,
					toJSON: () => ({})
				};
			}
			if (this.classList.contains('timeline-scrubber')) {
				return {
					top: 71,
					bottom: 71 + trackHeight,
					left: 1133,
					right: 1185,
					width: 52,
					height: trackHeight,
					x: 1133,
					y: 71,
					toJSON: () => ({})
				};
			}
			if (this.classList.contains('panel-strip')) {
				return {
					top: 0,
					bottom: 44,
					left: 0,
					right: 1200,
					width: 1200,
					height: 44,
					x: 0,
					y: 0,
					toJSON: () => ({})
				};
			}
			if (this.classList.contains('photo-group')) {
				const siblings = Array.from(
					this.parentElement?.querySelectorAll('section.photo-group') ?? []
				);
				const index = siblings.indexOf(this);
				const step = Math.max(
					200,
					Math.floor((options.scrollHeight - 44) / Math.max(1, siblings.length))
				);
				const scrollTop = this.closest('main')?.scrollTop ?? 0;
				const top = 44 + Math.max(0, index) * step - scrollTop;
				return {
					top,
					bottom: top + step - 12,
					left: 0,
					right: 1120,
					width: 1120,
					height: step - 12,
					x: 0,
					y: top,
					toJSON: () => ({})
				};
			}
			return {
				top: 0,
				bottom: 0,
				left: 0,
				right: 0,
				width: 0,
				height: 0,
				x: 0,
				y: 0,
				toJSON: () => ({})
			};
		});

	return () => {
		scrollHeightProp.mockRestore();
		clientHeightProp.mockRestore();
		rectSpy.mockRestore();
	};
}

let component: ReturnType<typeof mount> | null = null;
let cleanupGeometry: (() => void) | null = null;

beforeEach(() => {
	document.body.innerHTML = '';
	window.localStorage.clear();
	mocks.pathname = '/photos';
	mocks.isDesktop = true;
	layout.set('square');
	gridDensity.set(7);
	timelineGrouping.set('day');

	mocks.items = [
		makePhoto('nov-26', '2026-11-15T12:00:00.000Z'),
		makePhoto('oct-26', '2026-10-10T12:00:00.000Z'),
		makePhoto('aug-25', '2025-08-04T12:00:00.000Z'),
		makePhoto('mar-24', '2024-03-20T12:00:00.000Z')
	];
	mocks.trashItems = [
		makeTrash('11111111-1111-4111-8111-111111111111'),
		makeTrash('22222222-2222-4222-8222-222222222222')
	];

	Object.defineProperty(window, 'matchMedia', {
		writable: true,
		value: vi.fn().mockImplementation((query: string) => ({
			matches: query === '(min-width: 768px)' ? mocks.isDesktop : false,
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
	cleanupGeometry?.();
	cleanupGeometry = null;
	document.body.innerHTML = '';
});

describe('TimelineScrubber component', () => {
	it('stays hidden when gallery content does not overflow meaningfully', async () => {
		cleanupGeometry = installScrollGeometry({
			scrollHeight: 1000,
			clientHeight: 800
		});
		component = mount(PhotosPage, { target: document.body });
		await settle();

		expect(
			document.querySelector('[role="slider"][aria-label="Timeline scrollbar"]')
		).toBeNull();
		expect(
			document.querySelector('main')?.classList.contains('scrubber-active')
		).toBe(false);
	});

	it('stays hidden on mobile viewports (< 768px) even when overflowing', async () => {
		mocks.isDesktop = false;
		cleanupGeometry = installScrollGeometry({
			scrollHeight: 3600,
			clientHeight: 800
		});
		component = mount(PhotosPage, { target: document.body });
		await settle();

		expect(
			document.querySelector('[role="slider"][aria-label="Timeline scrollbar"]')
		).toBeNull();
		expect(
			document.querySelector('main')?.classList.contains('scrubber-active')
		).toBe(false);
	});

	it('renders on /photos when overflowing on desktop and is absent on /trash', async () => {
		cleanupGeometry = installScrollGeometry({
			scrollHeight: 3600,
			clientHeight: 800,
			trackHeight: 700
		});

		component = mount(PhotosPage, { target: document.body });
		await settle();

		const slider = document.querySelector<HTMLElement>(
			'[role="slider"][aria-label="Timeline scrollbar"]'
		);
		expect(slider).not.toBeNull();
		expect(
			document.querySelector('main')?.classList.contains('scrubber-active')
		).toBe(true);

		const yearLabels = Array.from(
			document.querySelectorAll('.timeline-scrubber .year-label')
		).map((el) => el.textContent?.trim());
		expect(yearLabels).toEqual(['2026', '2025', '2024']);
		expect(
			document.querySelectorAll('.timeline-scrubber .month-dot').length
		).toBe(1);

		// Unmount /photos and mount /trash with same overflowing viewport -> no scrubber.
		unmount(component);
		component = null;
		mocks.pathname = '/trash';
		component = mount(TrashPage, { target: document.body });
		await settle();

		expect(
			document.querySelector('[role="slider"][aria-label="Timeline scrollbar"]')
		).toBeNull();
		expect(
			document.querySelector('main')?.classList.contains('scrubber-active')
		).toBe(false);
	});

	it('updates floating date pill and scrollTop on hover, pointerdown, and drag', async () => {
		cleanupGeometry = installScrollGeometry({
			scrollHeight: 3600,
			clientHeight: 800,
			trackHeight: 700
		});
		const rafCallbacks: FrameRequestCallback[] = [];
		const rafSpy = vi
			.spyOn(window, 'requestAnimationFrame')
			.mockImplementation((cb: FrameRequestCallback) => {
				rafCallbacks.push(cb);
				return rafCallbacks.length;
			});

		try {
			component = mount(PhotosPage, { target: document.body });
			await settle();

			const main = document.querySelector<HTMLElement>('main')!;
			const slider = document.querySelector<HTMLElement>(
				'[role="slider"][aria-label="Timeline scrollbar"]'
			)!;
			// Track top is 71, height is 700.
			// Hover halfway down (clientY = 71 + 350 = 421 -> ratio 0.5 -> Aug 2025).
			slider.dispatchEvent(
				new PointerEvent('pointerenter', {
					clientY: 71 + 350,
					bubbles: true
				})
			);
			await settle();

			const pill = slider.querySelector<HTMLElement>('.date-pill')!;
			const tickLine = slider.querySelector<HTMLElement>('.scroll-tick')!;
			expect(pill).not.toBeNull();
			expect(tickLine).not.toBeNull();

			// Hover halfway down (clientY = 71 + 350 = 421 -> ratio 0.5 -> Aug 2025)
			// without clicking: badge previews Aug 2025 while scrollTop and Indicator 1 stay parked at 0.
			slider.dispatchEvent(
				new PointerEvent('pointerenter', {
					clientY: 71 + 350,
					bubbles: true
				})
			);
			await settle();

			expect(pill.classList.contains('visible')).toBe(true);
			expect(pill.textContent?.trim()).toBe('Aug 2025');
			expect(main.scrollTop).toBe(0);
			expect(tickLine.style.top).toContain('0%');
			expect(pill.style.top).toContain('50%');

			// Click / pointerdown at 50% scrolls immediately to 0.5 * (3600 - 800) = 1400
			// and moves Indicator 1 to 50%.
			slider.dispatchEvent(
				new PointerEvent('pointerdown', {
					button: 0,
					pointerType: 'mouse',
					pointerId: 1,
					clientY: 71 + 350,
					bubbles: true
				})
			);
			await settle();
			expect(main.scrollTop).toBe(1400);
			expect(tickLine.style.top).toContain('50%');

			// Drag to bottom (ratio 1 -> clientY = 71 + 700 = 771) and flush rAF.
			slider.dispatchEvent(
				new PointerEvent('pointermove', {
					pointerId: 1,
					clientY: 71 + 700,
					bubbles: true
				})
			);
			while (rafCallbacks.length > 0) {
				rafCallbacks.shift()?.(16);
			}
			await settle();

			expect(main.scrollTop).toBe(2800);
			expect(pill.textContent?.trim()).toBe('Mar 2024');
			expect(tickLine.style.top).toContain('100%');

			slider.dispatchEvent(
				new PointerEvent('pointerup', {
					pointerId: 1,
					clientY: 71 + 700,
					bubbles: true
				})
			);
			await settle();
		} finally {
			rafSpy.mockRestore();
		}
	});

	it('shows the date badge while wheel-scrolling and fades it out ~800ms after scroll stops', async () => {
		vi.useFakeTimers();
		try {
			cleanupGeometry = installScrollGeometry({
				scrollHeight: 3600,
				clientHeight: 800,
				trackHeight: 700
			});
			component = mount(PhotosPage, { target: document.body });
			await settle();

			const main = document.querySelector<HTMLElement>('main')!;
			const slider = document.querySelector<HTMLElement>(
				'[role="slider"][aria-label="Timeline scrollbar"]'
			)!;
			const pill = slider.querySelector<HTMLElement>('.date-pill')!;
			const tickLine = slider.querySelector<HTMLElement>('.scroll-tick')!;

			expect(pill.classList.contains('visible')).toBe(false);

			main.scrollTop = 1400;
			main.dispatchEvent(new Event('scroll'));
			await settle();

			expect(pill.classList.contains('visible')).toBe(true);
			expect(pill.textContent?.trim()).toBe('Aug 2025');
			expect(tickLine.style.top).toContain('50%');

			vi.advanceTimersByTime(850);
			await settle();

			expect(pill.classList.contains('visible')).toBe(false);
		} finally {
			vi.useRealTimers();
		}
	});

	it('supports keyboard navigation (ArrowDown, Home, End) and updates aria values', async () => {
		cleanupGeometry = installScrollGeometry({
			scrollHeight: 3600,
			clientHeight: 800,
			trackHeight: 700
		});
		component = mount(PhotosPage, { target: document.body });
		await settle();

		const main = document.querySelector<HTMLElement>('main')!;
		const slider = document.querySelector<HTMLElement>(
			'[role="slider"][aria-label="Timeline scrollbar"]'
		)!;

		expect(slider.getAttribute('aria-valuenow')).toBe('0');
		expect(slider.getAttribute('aria-valuetext')).toBe('Nov 2026');

		slider.dispatchEvent(
			new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true })
		);
		await settle();
		expect(main.scrollTop).toBe(2800);
		expect(slider.getAttribute('aria-valuenow')).toBe('100');
		expect(slider.getAttribute('aria-valuetext')).toBe('Mar 2024');

		slider.dispatchEvent(
			new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true })
		);
		await settle();
		expect(main.scrollTop).toBe(0);
		expect(slider.getAttribute('aria-valuenow')).toBe('0');

		slider.dispatchEvent(
			new KeyboardEvent('keydown', {
				key: 'ArrowDown',
				bubbles: true,
				cancelable: true
			})
		);
		await settle();
		expect(main.scrollTop).toBe(140);
		expect(slider.getAttribute('aria-valuenow')).toBe('5');
	});
});
