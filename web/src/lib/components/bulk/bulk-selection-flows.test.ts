// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, tick, unmount } from 'svelte';

import type { AssetPageItem, TrashPageItem } from '#lib/api';
import { timelineGrouping } from '#lib/gallery/timeline-grouping.svelte';

const mocks = vi.hoisted(() => ({
	goto: vi.fn(),
	listAssets: vi.fn(),
	listTrash: vi.fn(),
	bulkTrashAssets: vi.fn(),
	bulkRestoreAssets: vi.fn(),
	bulkDeleteAssets: vi.fn(),
	toastShow: vi.fn()
}));

vi.mock('$app/state', () => ({
	page: {
		url: new URL('http://localhost/photos')
	}
}));

vi.mock('$app/navigation', () => ({
	goto: (...args: unknown[]) => mocks.goto(...args)
}));

vi.mock('#lib/api', async (importOriginal) => {
	const actual = await importOriginal<typeof import('#lib/api')>();
	return {
		...actual,
		listAssets: (...args: unknown[]) => mocks.listAssets(...args),
		listTrash: (...args: unknown[]) => mocks.listTrash(...args),
		bulkTrashAssets: (...args: unknown[]) => mocks.bulkTrashAssets(...args),
		bulkRestoreAssets: (...args: unknown[]) => mocks.bulkRestoreAssets(...args),
		bulkDeleteAssets: (...args: unknown[]) => mocks.bulkDeleteAssets(...args)
	};
});

vi.mock('#lib/session', () => ({
	session: {
		user: { id: 'user-1', username: 'alice', role: 'user', passwordChangeRequired: false },
		state: { status: 'authenticated', assetsAvailable: true },
		isAdmin: false,
		signOut: vi.fn(),
		expire: vi.fn()
	}
}));

vi.mock('#lib/feedback/toast.svelte', () => ({
	toast: {
		show: (...args: unknown[]) => mocks.toastShow(...args)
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

const A1 = '11111111-1111-4111-8111-111111111111';
const A2 = '22222222-2222-4222-8222-222222222222';
const A3 = '33333333-3333-4333-8333-333333333333';

function makeAsset(id: string, takenAt: string): AssetPageItem {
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

function makeTrashItem(id: string): TrashPageItem {
	return {
		...makeAsset(id, '2026-10-01T10:00:00.000Z'),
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

/** Selection-mode Open affordance: clean white glyph, no circular black disc. */
function expectCleanOpenButton(button: HTMLButtonElement): void {
	expect(button.hasAttribute('data-selection-open')).toBe(true);
	expect(button.getAttribute('aria-label')).toMatch(/^Open /);
	for (const cls of ['bg-black/55', 'hover:bg-black/75', 'rounded-full']) {
		expect(button.classList.contains(cls)).toBe(false);
	}
	expect(button.classList.contains('bg-transparent')).toBe(true);
	expect(button.classList.contains('text-white')).toBe(true);
}

let component: ReturnType<typeof mount> | null = null;

beforeEach(() => {
	document.body.innerHTML = '';
	window.localStorage.clear();
	timelineGrouping.set('day');
	mocks.goto.mockReset();
	mocks.listAssets.mockReset();
	mocks.listTrash.mockReset();
	mocks.bulkTrashAssets.mockReset();
	mocks.bulkRestoreAssets.mockReset();
	mocks.bulkDeleteAssets.mockReset();
	mocks.toastShow.mockReset();

	mocks.listAssets.mockResolvedValue({
		items: [
			makeAsset(A1, '2026-12-01T10:00:00.000Z'),
			makeAsset(A2, '2026-12-01T08:00:00.000Z'),
			makeAsset(A3, '2026-11-20T10:00:00.000Z')
		],
		total: 3,
		next_cursor: null
	});

	mocks.listTrash.mockResolvedValue({
		items: [makeTrashItem(A1), makeTrashItem(A2), makeTrashItem(A3)],
		total: 3,
		next_cursor: null
	});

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

describe('Photos bulk selection, confirmation modal, and undo flow', () => {
	it('selects via checkbox, supports Shift+Click range, group toggle, confirmation modal Escape layering, and Trash with Undo', async () => {
		mocks.bulkTrashAssets.mockResolvedValue({
			affectedIds: [A1, A2],
			requestedCount: 2,
			affectedCount: 2
		});
		mocks.bulkRestoreAssets.mockResolvedValue({
			affectedIds: [A1, A2],
			requestedCount: 2,
			affectedCount: 2
		});

		component = mount(PhotosPage, { target: document.body });
		await settle();

		// Select first item via its overlay checkbox -> enters selection mode
		const checkboxes = document.querySelectorAll<HTMLButtonElement>(
			'.tile-frame [data-selection-checkbox]'
		);
		expect(checkboxes).toHaveLength(3);
		checkboxes[0].click();
		await settle();

		expect(document.querySelector('[data-bulk-action-bar]')).not.toBeNull();
		expect(document.querySelector('[data-bulk-count]')?.textContent).toBe('1 selected');

		// Tile roots carry the hover group used by the selection-mode preview.
		const tileFrames = Array.from(document.querySelectorAll<HTMLElement>('.tile-frame'));
		expect(tileFrames).toHaveLength(3);
		expect(tileFrames.every((frame) => frame.classList.contains('group'))).toBe(true);

		// Partial first-day group heading shows the filled indeterminate dash ring.
		const partialHeader = document.querySelector<HTMLElement>(
			'section.photo-group .group-header'
		)!;
		expect(partialHeader.classList.contains('some-selected')).toBe(true);
		expect(partialHeader.classList.contains('all-selected')).toBe(false);
		const partialHeadingCheck = partialHeader.querySelector<HTMLButtonElement>(
			'[data-selection-checkbox]'
		)!;
		expect(partialHeadingCheck.dataset.state).toBe('indeterminate');
		expect(partialHeadingCheck.getAttribute('aria-checked')).toBe('mixed');
		expect(partialHeadingCheck.querySelector('.check-path')).not.toBeNull();
		expect(partialHeadingCheck.querySelector('.check-dash')).toBeNull();
		expect(partialHeadingCheck.classList.contains('bg-foreground')).toBe(true);
		expect(partialHeadingCheck.classList.contains('text-background')).toBe(true);
		expect(partialHeadingCheck.classList.contains('bg-primary')).toBe(false);

		// Selection-mode Open buttons are clean glyphs with no black disc.
		const openButtons = Array.from(
			document.querySelectorAll<HTMLButtonElement>('[data-selection-open]')
		);
		expect(openButtons).toHaveLength(3);
		for (const button of openButtons) expectCleanOpenButton(button);

		// Shift+Click third tile -> selects range [A1, A2, A3]
		const tiles = document.querySelectorAll<HTMLAnchorElement>('a.tile');
		tiles[2].dispatchEvent(
			new MouseEvent('click', { bubbles: true, cancelable: true, shiftKey: true })
		);
		await settle();
		expect(document.querySelector('[data-bulk-count]')?.textContent).toBe('3 selected');

		// The first group is now fully selected: filled check, not the dash ring.
		const allHeader = document.querySelector<HTMLElement>(
			'section.photo-group .group-header'
		)!;
		expect(allHeader.classList.contains('all-selected')).toBe(true);
		expect(allHeader.classList.contains('some-selected')).toBe(false);
		const allHeadingCheck = allHeader.querySelector<HTMLButtonElement>(
			'[data-selection-checkbox]'
		)!;
		expect(allHeadingCheck.dataset.state).toBe('checked');
		expect(allHeadingCheck.getAttribute('aria-checked')).toBe('true');
		expect(allHeadingCheck.classList.contains('bg-primary')).toBe(true);
		expect(allHeadingCheck.classList.contains('bg-foreground')).toBe(false);

		// Clear selection via button
		document.querySelector<HTMLButtonElement>('button[aria-label="Clear selection"]')!.click();
		await settle();
		expect(document.querySelector('[data-bulk-action-bar]')).toBeNull();

		// Toggle entire first date group via heading checkbox -> selects [A1, A2]
		const groupChecks = document.querySelectorAll<HTMLButtonElement>(
			'section.photo-group .group-header [data-selection-checkbox]'
		);
		expect(groupChecks).toHaveLength(2);
		groupChecks[0].click();
		await settle();
		expect(document.querySelector('[data-bulk-count]')?.textContent).toBe('2 selected');

		// Clicking the heading check keeps it in the filled all-selected state.
		const selectedHeader = document.querySelector<HTMLElement>(
			'section.photo-group .group-header'
		)!;
		expect(selectedHeader.classList.contains('all-selected')).toBe(true);
		expect(selectedHeader.classList.contains('some-selected')).toBe(false);
		const selectedHeadingCheck = selectedHeader.querySelector<HTMLButtonElement>(
			'[data-selection-checkbox]'
		)!;
		expect(selectedHeadingCheck.dataset.state).toBe('checked');
		expect(selectedHeadingCheck.getAttribute('aria-checked')).toBe('true');

		// Open Move to Trash confirmation modal
		document.querySelector<HTMLButtonElement>('[data-bulk-trash]')!.click();
		await settle();
		expect(document.querySelector('[data-bulk-confirm-dialog="trash"]')).not.toBeNull();

		// Escape closes ONLY the dialog, keeping selection alive
		window.dispatchEvent(
			new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
		);
		await settle();
		expect(document.querySelector('[data-bulk-confirm-dialog="trash"]')).toBeNull();
		expect(document.querySelector('[data-bulk-count]')?.textContent).toBe('2 selected');

		// Re-open and confirm Move to Trash
		document.querySelector<HTMLButtonElement>('[data-bulk-trash]')!.click();
		await settle();
		const confirmBtn = Array.from(
			document.querySelectorAll<HTMLButtonElement>('[data-bulk-confirm-dialog="trash"] button')
		).find((btn) => btn.textContent?.includes('Move to Trash'))!;
		confirmBtn.click();
		await settle();

		expect(mocks.bulkTrashAssets).toHaveBeenCalledWith([A1, A2]);
		expect(document.querySelector('[data-bulk-action-bar]')).toBeNull();
		expect(document.querySelectorAll('a.tile')).toHaveLength(1);

		// Undo toast invokes bulkRestoreAssets with the exact affected IDs
		const undoToastCall = mocks.toastShow.mock.calls.find(
			(call) => call[0]?.actionLabel === 'Undo'
		);
		expect(undoToastCall).toBeTruthy();
		await undoToastCall![0].onAction();
		await settle();
		expect(mocks.bulkRestoreAssets).toHaveBeenCalledWith([A1, A2]);
	});
});

describe('Trash bulk selection, restore, and permanent delete flows', () => {
	it('restores selected items and deletes selected items behind BulkConfirmDialog with Escape layering', async () => {
		mocks.bulkRestoreAssets.mockResolvedValue({
			affectedIds: [A1],
			requestedCount: 1,
			affectedCount: 1
		});
		mocks.bulkDeleteAssets.mockResolvedValue({
			affectedIds: [A2, A3],
			requestedCount: 2,
			affectedCount: 2
		});

		component = mount(TrashPage, { target: document.body });
		await settle();

		// Select first item via checkbox (does NOT open viewer)
		document
			.querySelector<HTMLButtonElement>('.tile-frame [data-selection-checkbox]')!
			.click();
		await settle();
		expect(document.querySelector('.viewer')).toBeNull();
		expect(document.querySelector('[data-bulk-count]')?.textContent).toBe('1 selected');

		// Trash tiles use the same hover group and clean transparent Open glyph.
		const trashFrames = Array.from(document.querySelectorAll<HTMLElement>('.tile-frame'));
		expect(trashFrames).toHaveLength(3);
		expect(trashFrames.every((frame) => frame.classList.contains('group'))).toBe(true);
		const trashOpenButtons = Array.from(
			document.querySelectorAll<HTMLButtonElement>('[data-selection-open]')
		);
		expect(trashOpenButtons).toHaveLength(3);
		for (const button of trashOpenButtons) expectCleanOpenButton(button);

		// Restore single selected item
		document.querySelector<HTMLButtonElement>('[data-bulk-restore]')!.click();
		await settle();
		expect(mocks.bulkRestoreAssets).toHaveBeenCalledWith([A1]);
		expect(document.querySelectorAll('[data-trash-item]')).toHaveLength(2);

		// Ctrl+A selects all remaining loaded Trash items [A2, A3]
		window.dispatchEvent(
			new KeyboardEvent('keydown', { key: 'a', ctrlKey: true, bubbles: true, cancelable: true })
		);
		await settle();
		expect(document.querySelector('[data-bulk-count]')?.textContent).toBe('2 selected');

		// Open permanent delete confirmation modal
		document.querySelector<HTMLButtonElement>('[data-bulk-delete]')!.click();
		await settle();
		expect(document.querySelector('[data-bulk-confirm-dialog="delete"]')).not.toBeNull();

		// Escape closes modal first, keeping selection intact
		window.dispatchEvent(
			new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
		);
		await settle();
		expect(document.querySelector('[data-bulk-confirm-dialog="delete"]')).toBeNull();
		expect(document.querySelector('[data-bulk-count]')?.textContent).toBe('2 selected');

		// Re-open and confirm permanent delete
		document.querySelector<HTMLButtonElement>('[data-bulk-delete]')!.click();
		await settle();
		const confirmBtn = Array.from(
			document.querySelectorAll<HTMLButtonElement>('[data-bulk-confirm-dialog="delete"] button')
		).find((btn) => btn.textContent?.includes('Delete permanently'))!;
		confirmBtn.click();
		await settle();

		expect(mocks.bulkDeleteAssets).toHaveBeenCalledWith([A2, A3]);
		expect(document.querySelector('[data-bulk-action-bar]')).toBeNull();
		expect(document.body.textContent).toContain('Trash is empty');
	});
});
