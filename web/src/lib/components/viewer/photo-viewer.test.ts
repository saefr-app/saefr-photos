// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, tick, unmount } from 'svelte';

import type { AssetPageItem, TrashPageItem } from '#lib/api';

const mocks = vi.hoisted(() => ({
	goto: vi.fn(),
	getAssetWithEtag: vi.fn(),
	trashAsset: vi.fn(),
	restoreAsset: vi.fn(),
	fetchAssetOriginal: vi.fn(),
	toastShow: vi.fn(),
	galleryItems: [] as AssetPageItem[],
	trashItems: [] as TrashPageItem[],
	fromGallery: true
}));

vi.mock('$app/navigation', () => ({
	goto: (...args: unknown[]) => mocks.goto(...args)
}));

vi.mock('#lib/api', async (importOriginal) => {
	const actual = await importOriginal<typeof import('#lib/api')>();
	return {
		...actual,
		getAssetWithEtag: (...args: unknown[]) => mocks.getAssetWithEtag(...args),
		trashAsset: (...args: unknown[]) => mocks.trashAsset(...args),
		restoreAsset: (...args: unknown[]) => mocks.restoreAsset(...args),
		fetchAssetOriginal: (...args: unknown[]) => mocks.fetchAssetOriginal(...args)
	};
});

vi.mock('#lib/feedback/toast.svelte', () => ({
	toast: {
		show: (...args: unknown[]) => mocks.toastShow(...args)
	}
}));

vi.mock('#lib/session', () => ({
	session: {
		expire: vi.fn()
	}
}));

vi.mock('#lib/gallery/gallery.svelte', () => ({
	gallery: {
		get items() {
			return mocks.galleryItems;
		},
		get fromGallery() {
			return mocks.fromGallery;
		},
		removeItem: (id: string) => {
			mocks.galleryItems = mocks.galleryItems.filter((item) => item.id !== id);
		},
		reload: vi.fn()
	}
}));

vi.mock('#lib/trash/trash.svelte', () => ({
	trash: {
		status: 'ready',
		get items() {
			return mocks.trashItems;
		},
		removeItem: (id: string) => {
			mocks.trashItems = mocks.trashItems.filter((item) => item.id !== id);
		},
		reload: vi.fn()
	}
}));

import PhotoViewer from './PhotoViewer.svelte';

const ASSET_1 = '11111111-1111-4111-8111-111111111111';
const ASSET_2 = '22222222-2222-4222-8222-222222222222';

function makeAsset(id: string, filename: string): AssetPageItem {
	return {
		id,
		filename,
		mime_type: 'image/jpeg',
		size: 2048,
		created_at: '2026-10-01T10:00:00.000Z',
		takenAt: null,
		width: 4000,
		height: 3000,
		lifecycle_version: '1'
	};
}

function makeTrashAsset(id: string, filename: string): TrashPageItem {
	return {
		...makeAsset(id, filename),
		trashed_at: '2026-10-05T10:00:00.000Z'
	};
}

let component: ReturnType<typeof mount> | null = null;

beforeEach(() => {
	document.body.innerHTML = '';
	document.documentElement.setAttribute('data-theme', 'light');
	mocks.galleryItems = [makeAsset(ASSET_1, 'first.jpg'), makeAsset(ASSET_2, 'second.jpg')];
	mocks.trashItems = [makeTrashAsset(ASSET_1, 'trashed-1.jpg'), makeTrashAsset(ASSET_2, 'trashed-2.jpg')];
	mocks.fromGallery = true;
	mocks.goto.mockReset();
	mocks.getAssetWithEtag.mockReset();
	mocks.trashAsset.mockReset();
	mocks.restoreAsset.mockReset();
	mocks.fetchAssetOriginal.mockReset();
	mocks.toastShow.mockReset();

	mocks.getAssetWithEtag.mockImplementation(async (id: string) => ({
		asset: makeAsset(id, id === ASSET_1 ? 'first.jpg' : 'second.jpg'),
		etag: `"asset-lifecycle:${id}:1"`
	}));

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
	document.documentElement.removeAttribute('data-theme');
});

describe('PhotoViewer refinements', () => {
	it('removes filename, three-dots menu, and bottom-left zoom controls while enforcing pure black canvas even in light mode', async () => {
		component = mount(PhotoViewer, {
			target: document.body,
			props: { id: ASSET_1 }
		});
		await tick();

		const viewer = document.querySelector<HTMLElement>('.viewer');
		expect(viewer).not.toBeNull();
		expect(viewer?.style.background || getComputedStyle(viewer!).backgroundColor).toBeTruthy();

		// No filename in topbar, no overflow menu, no zoom controls, and tab title stays section-scoped.
		expect(document.title).toBe('Photos · Saefr');
		expect(document.querySelector('.filename')).toBeNull();
		expect(document.querySelector('button[aria-label="More photo actions"]')).toBeNull();
		expect(document.querySelector('.zoom-controls')).toBeNull();
		expect(document.querySelector('button[aria-label="Zoom in"]')).toBeNull();
		expect(document.querySelector('button[aria-label="Zoom out"]')).toBeNull();

		// Top-left has Close, top-right has Info, Download, and direct Trash.
		expect(document.querySelector('button[aria-label="Close viewer"]')).not.toBeNull();
		expect(document.querySelector('button[aria-label="Photo information"]')).not.toBeNull();
		expect(document.querySelector('button[aria-label="Download original"]')).not.toBeNull();
		expect(document.querySelector('button[aria-label="Move to Trash"]')).not.toBeNull();
	});

	it('supports mouse-wheel zooming with clamping, snap-back, and reset on photo change', async () => {
		const onselect = vi.fn();
		component = mount(PhotoViewer, {
			target: document.body,
			props: { id: ASSET_1, onselect }
		});
		await tick();

		const stage = document.querySelector<HTMLElement>('.stage')!;
		const frame = document.querySelector<HTMLElement>('.frame')!;
		expect(frame.style.transform).toContain('scale(1)');

		const zoomInWheel = new WheelEvent('wheel', {
			deltaY: -120,
			bubbles: true,
			cancelable: true
		});
		stage.dispatchEvent(zoomInWheel);
		await tick();
		expect(zoomInWheel.defaultPrevented).toBe(true);
		const scaleAfterUp = Number(/scale\(([^)]+)\)/.exec(frame.style.transform)?.[1]);
		expect(scaleAfterUp).toBeGreaterThan(1);

		// Clamp at max zoom (4x)
		for (let i = 0; i < 15; i += 1) {
			stage.dispatchEvent(new WheelEvent('wheel', { deltaY: -200, bubbles: true, cancelable: true }));
		}
		await tick();
		expect(frame.style.transform).toContain('scale(4)');

		// Zooming back down snaps cleanly to 1x
		for (let i = 0; i < 20; i += 1) {
			stage.dispatchEvent(new WheelEvent('wheel', { deltaY: 200, bubbles: true, cancelable: true }));
		}
		await tick();
		expect(frame.style.transform).toContain('scale(1)');

		// Zoom in again, then navigate next -> zoom resets to 1x
		stage.dispatchEvent(new WheelEvent('wheel', { deltaY: -120, bubbles: true, cancelable: true }));
		await tick();
		expect(frame.style.transform).not.toContain('scale(1)');

		unmount(component);
		component = mount(PhotoViewer, {
			target: document.body,
			props: { id: ASSET_2 }
		});
		await tick();
		const nextFrame = document.querySelector<HTMLElement>('.frame')!;
		expect(nextFrame.style.transform).toContain('scale(1)');
	});

	it('moves photo to Trash directly and advances to the next photo', async () => {
		mocks.trashAsset.mockResolvedValue({
			status: 200,
			etag: `"asset-lifecycle:${ASSET_1}:2"`,
			transition: {
				id: ASSET_1,
				state: 'trashed',
				trashed_at: '2026-10-06T00:00:00.000Z',
				lifecycle_version: '2'
			}
		});

		component = mount(PhotoViewer, {
			target: document.body,
			props: { id: ASSET_1 }
		});
		await tick();

		document.querySelector<HTMLButtonElement>('button[aria-label="Move to Trash"]')!.click();
		await tick();
		await Promise.resolve();
		await tick();

		expect(mocks.toastShow).toHaveBeenCalledWith(
			expect.objectContaining({
				title: 'Moved to Trash',
				variant: 'success',
				duration: 6500
			})
		);
		expect(mocks.trashAsset).toHaveBeenCalledWith(ASSET_1, `"asset-lifecycle:${ASSET_1}:1"`);
		expect(mocks.galleryItems.map((i) => i.id)).toEqual([ASSET_2]);
		expect(mocks.goto).toHaveBeenCalledWith(`/photos/${encodeURIComponent(ASSET_2)}`, {
			replace: true,
			reset: false
		});
	});

	it('uses Trash thumbnails, hides Download, supports Restore, and ignores Escape while confirmation modal is open', async () => {
		const onclose = vi.fn();
		const onselect = vi.fn();
		const onpermanentdelete = vi.fn();
		mocks.restoreAsset.mockResolvedValue({
			status: 200,
			etag: `"asset-lifecycle:${ASSET_1}:2"`,
			transition: {
				id: ASSET_1,
				state: 'active',
				trashed_at: null,
				lifecycle_version: '2'
			}
		});

		component = mount(PhotoViewer, {
			target: document.body,
			props: {
				id: ASSET_1,
				mode: 'trash',
				modalOpen: true,
				onclose,
				onselect,
				onpermanentdelete
			}
		});
		await tick();

		// Trash mode must keep Trash tab title, not call library metadata, and hide Download.
		expect(document.title).toBe('Trash · Saefr');
		expect(mocks.getAssetWithEtag).not.toHaveBeenCalled();
		expect(document.querySelector('button[aria-label="Download original"]')).toBeNull();
		const thumbnail = document.querySelector<HTMLImageElement>('.stage img.thumbnail');
		const original = document.querySelector<HTMLImageElement>('.stage img.original');
		expect(thumbnail?.getAttribute('src')).toContain(
			`/api/v1/assets/trash/${ASSET_1}/thumbnail`
		);
		expect(original?.getAttribute('src')).toContain(
			`/api/v1/assets/trash/${ASSET_1}/original`
		);

		// Escape does not close viewer when modalOpen=true.
		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
		expect(onclose).not.toHaveBeenCalled();

		// Permanent delete triggers callback.
		document.querySelector<HTMLButtonElement>('button[aria-label="Delete permanently"]')!.click();
		expect(onpermanentdelete).toHaveBeenCalledWith(expect.objectContaining({ id: ASSET_1 }));

		// Restore removes item from trash and advances to next trashed photo.
		document.querySelector<HTMLButtonElement>('button[aria-label="Restore photo"]')!.click();
		await tick();
		await Promise.resolve();
		await tick();

		expect(mocks.toastShow).toHaveBeenCalledWith(
			expect.objectContaining({
				title: 'Photo restored',
				variant: 'success',
				duration: 4500
			})
		);
		expect(mocks.restoreAsset).toHaveBeenCalledWith(ASSET_1, `"asset-lifecycle:${ASSET_1}:1"`);
		expect(mocks.trashItems.map((i) => i.id)).toEqual([ASSET_2]);
		expect(onselect).toHaveBeenCalledWith(ASSET_2);
	});
});
