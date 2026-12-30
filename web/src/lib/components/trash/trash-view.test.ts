// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, tick, unmount } from 'svelte';

import type { TrashPageItem } from '#lib/api';

const mocks = vi.hoisted(() => ({
	goto: vi.fn(),
	listTrash: vi.fn(),
	restoreAsset: vi.fn(),
	permanentlyDeleteAsset: vi.fn(),
	toastShow: vi.fn()
}));

vi.mock('$app/state', () => ({
	page: {
		url: new URL('http://localhost/trash')
	}
}));

vi.mock('$app/navigation', () => ({
	goto: (...args: unknown[]) => mocks.goto(...args)
}));

vi.mock('#lib/api', async (importOriginal) => {
	const actual = await importOriginal<typeof import('#lib/api')>();
	return {
		...actual,
		listTrash: (...args: unknown[]) => mocks.listTrash(...args),
		restoreAsset: (...args: unknown[]) => mocks.restoreAsset(...args),
		permanentlyDeleteAsset: (...args: unknown[]) => mocks.permanentlyDeleteAsset(...args)
	};
});

const sessionMock = vi.hoisted(() => ({
	user: {
		id: 'user-1',
		username: 'alice',
		role: 'user',
		passwordChangeRequired: false,
		trashRetentionDays: 30,
		trashRetentionDefaultDays: 30,
		trashRetentionOverrideDays: null as number | null
	}
}));

vi.mock('#lib/session', () => ({
	session: {
		get user() {
			return sessionMock.user;
		},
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

import TrashPage from '../../../routes/(app)/trash/+page.svelte';

const TRASH_1 = '11111111-1111-4111-8111-111111111111';
const TRASH_2 = '22222222-2222-4222-8222-222222222222';

function makeTrashItem(id: string, filename: string): TrashPageItem {
	return {
		id,
		filename,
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

let component: ReturnType<typeof mount> | null = null;

async function settle(): Promise<void> {
	await tick();
	await Promise.resolve();
	await Promise.resolve();
	await tick();
}

beforeEach(() => {
	document.body.innerHTML = '';
	sessionMock.user = {
		id: 'user-1',
		username: 'alice',
		role: 'user',
		passwordChangeRequired: false,
		trashRetentionDays: 30,
		trashRetentionDefaultDays: 30,
		trashRetentionOverrideDays: null
	};
	mocks.goto.mockReset();
	mocks.listTrash.mockReset();
	mocks.restoreAsset.mockReset();
	mocks.permanentlyDeleteAsset.mockReset();
	mocks.toastShow.mockReset();

	mocks.listTrash.mockResolvedValue({
		items: [makeTrashItem(TRASH_1, 'one.jpg'), makeTrashItem(TRASH_2, 'two.jpg')],
		total: 2,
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

describe('Trash grid overhaul and Trash expanded Photo Viewer', () => {
	it('renders clean photo tiles without card footers and opens the expanded viewer on tile click', async () => {
		component = mount(TrashPage, { target: document.body });
		await settle();

		const tiles = document.querySelectorAll<HTMLButtonElement>('[data-trash-item]');
		expect(tiles.length).toBe(2);
		const viewOptionsBtn = document.querySelector<HTMLButtonElement>(
			'button[aria-label="View options"]'
		);
		expect(viewOptionsBtn).not.toBeNull();
		viewOptionsBtn!.click();
		await settle();
		expect(document.querySelector('#view-options-popover')).not.toBeNull();
		expect(document.querySelector('[data-group-by-card]')).toBeNull();
		viewOptionsBtn!.click();
		await settle();
		expect(document.querySelector('[data-trash-name]')).toBeNull();
		expect(document.querySelector('[data-trash-restore]')).toBeNull();
		expect(document.querySelector('[data-trash-delete]')).toBeNull();

		// Click first tile -> opens expanded Trash viewer
		tiles[0].click();
		await settle();

		const viewer = document.querySelector('.viewer');
		expect(viewer).not.toBeNull();
		expect(viewer?.querySelector('button[aria-label="Restore photo"]')).not.toBeNull();
		expect(viewer?.querySelector('button[aria-label="Delete permanently"]')).not.toBeNull();
		expect(viewer?.querySelector('button[aria-label="Download original"]')).toBeNull();
	});

	it('opens DeletePermanentlyDialog from Trash viewer, keeps viewer open on Escape, and deletes on confirm', async () => {
		mocks.permanentlyDeleteAsset.mockResolvedValue({
			status: 200,
			receipt: {
				asset_id: TRASH_1,
				status: 'completed',
				requested_at: '2026-10-03T10:00:00.000Z',
				completed_at: '2026-10-03T10:00:01.000Z',
				last_error_code: null
			},
			location: null,
			etag: null
		});

		component = mount(TrashPage, { target: document.body });
		await settle();

		document.querySelector<HTMLButtonElement>(`[data-trash-item="${TRASH_1}"]`)!.click();
		await settle();

		document.querySelector<HTMLButtonElement>('.viewer button[aria-label="Delete permanently"]')!.click();
		await settle();

		const dialog = document.querySelector('.dialog');
		expect(dialog).not.toBeNull();
		expect(dialog?.textContent).toContain('one.jpg');

		// Escape closes only the confirmation dialog, NOT the underlying viewer.
		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
		await settle();
		expect(document.querySelector('.dialog')).toBeNull();
		expect(document.querySelector('.viewer')).not.toBeNull();

		// Re-open dialog and confirm permanent deletion -> removes item and advances viewer to TRASH_2.
		document.querySelector<HTMLButtonElement>('.viewer button[aria-label="Delete permanently"]')!.click();
		await settle();
		const confirmBtn = Array.from(
			document.querySelectorAll<HTMLButtonElement>('.dialog button')
		).find((btn) => btn.textContent?.includes('Delete permanently'))!;
		confirmBtn.click();
		await settle();

		expect(mocks.permanentlyDeleteAsset).toHaveBeenCalledWith(
			TRASH_1,
			`"asset-lifecycle:${TRASH_1}:1"`
		);
		expect(document.querySelector('.dialog')).toBeNull();
		expect(document.querySelector('.viewer')).not.toBeNull();
		expect(
			document.querySelector<HTMLImageElement>('.viewer .stage img.original')?.getAttribute('src')
		).toContain(`/api/v1/assets/trash/${TRASH_2}/original`);
	});

	it('hides the Layout toggle when Trash has no grid items', async () => {
		mocks.listTrash.mockResolvedValue({ items: [], total: 0, next_cursor: null });
		component = mount(TrashPage, { target: document.body });
		await settle();

		expect(document.body.textContent).toContain('Trash is empty');
		expect(document.querySelector('button[aria-label="View options"]')).toBeNull();
	});

	it('shows remaining days on Trash tiles and the active retention policy', async () => {
		const trashedAt = new Date(Date.now() - 5 * 86_400_000).toISOString();
		mocks.listTrash.mockResolvedValue({
			items: [{ ...makeTrashItem(TRASH_1, 'one.jpg'), trashed_at: trashedAt }],
			total: 1,
			next_cursor: null
		});
		component = mount(TrashPage, { target: document.body });
		await settle();

		const badge = document.querySelector('[data-trash-retention]');
		expect(badge?.getAttribute('data-trash-retention')).toBe('25');
		expect(badge?.textContent?.trim()).toBe('25 days left');
		expect(
			document.querySelector('[data-trash-retention-note]')?.textContent
		).toContain('30 days');
	});

	it('shows the disabled auto-delete state on Trash tiles', async () => {
		sessionMock.user = {
			...sessionMock.user,
			trashRetentionDays: 0,
			trashRetentionOverrideDays: 0
		};
		component = mount(TrashPage, { target: document.body });
		await settle();

		const badge = document.querySelector('[data-trash-retention]');
		expect(badge?.getAttribute('data-trash-retention')).toBe('disabled');
		expect(badge?.textContent?.trim()).toBe('Auto-delete off');
		expect(
			document.querySelector('[data-trash-retention-note]')?.textContent
		).toContain('Automatic deletion is off');
	});
});
