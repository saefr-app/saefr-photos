// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, tick, unmount } from 'svelte';

import ToastHost from './ToastHost.svelte';
import UploadPanel from './upload/UploadPanel.svelte';
import { toast } from '#lib/feedback/toast.svelte';

const uploadMock = vi.hoisted(() => ({
	state: {
		items: [] as Array<{
			id: string;
			name: string;
			status: 'pending' | 'uploading' | 'success' | 'error' | 'uncertain';
			error: { status: number; message: string; kind: 'http' | 'network' | 'unavailable' } | null;
		}>,
		active: false,
		blocked: null as 'uncertain' | 'unauthorized' | 'forbidden' | 'rate-limited' | 'unavailable' | null,
		duplicateCount: 0
	},
	dismissAll: vi.fn(),
	dismissSettled: vi.fn()
}));

vi.mock('#lib/upload/upload.svelte', () => ({
	upload: {
		get items() {
			return uploadMock.state.items;
		},
		get total() {
			return uploadMock.state.items.length;
		},
		get completed() {
			return uploadMock.state.items.filter((i) => i.status === 'success').length;
		},
		get failed() {
			return uploadMock.state.items.filter(
				(i) => i.status === 'error' || i.status === 'uncertain'
			).length;
		},
		get active() {
			return uploadMock.state.active;
		},
		get blocked() {
			return uploadMock.state.blocked;
		},
		get duplicateCount() {
			return uploadMock.state.duplicateCount;
		},
		get canClose() {
			return uploadMock.state.items.every((i) => i.status === 'success');
		},
		dismissAll: () => {
			uploadMock.dismissAll();
			uploadMock.state.items = [];
			uploadMock.state.blocked = null;
			uploadMock.state.duplicateCount = 0;
			return true;
		},
		dismissSettled: () => {
			uploadMock.dismissSettled();
			if (uploadMock.state.active) return false;
			uploadMock.state.items = [];
			uploadMock.state.blocked = null;
			uploadMock.state.duplicateCount = 0;
			return true;
		},
		retry: vi.fn(),
		dismiss: vi.fn(),
		clearDuplicateNotice: vi.fn()
	}
}));

let mounted: ReturnType<typeof mount> | null = null;

function installMatchMedia() {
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
}

beforeEach(() => {
	vi.useFakeTimers();
	document.body.innerHTML = '';
	toast.dismiss();
	uploadMock.state = {
		items: [],
		active: false,
		blocked: null,
		duplicateCount: 0
	};
	uploadMock.dismissAll.mockReset();
	uploadMock.dismissSettled.mockReset();
	installMatchMedia();
});

afterEach(() => {
	if (mounted) unmount(mounted);
	mounted = null;
	toast.dismiss();
	vi.useRealTimers();
	document.body.innerHTML = '';
});

describe('ToastHost hybrid auto-dismiss and persistence', () => {
	it('auto-dismisses routine success toasts after 4.5s and pauses on hover/focus', async () => {
		mounted = mount(ToastHost, { target: document.body });

		toast.show({
			title: 'Photo restored',
			description: 'beach.jpg is back in Photos.',
			variant: 'success'
		});
		await tick();

		const card = document.querySelector<HTMLElement>('[role="status"]');
		expect(card).not.toBeNull();
		expect(card?.getAttribute('aria-live')).toBe('polite');
		expect(card?.querySelector('button[aria-label="Dismiss notification"]')).not.toBeNull();

		// Hover after 2s -> pauses countdown.
		await vi.advanceTimersByTimeAsync(2000);
		card!.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse', bubbles: true }));
		await vi.advanceTimersByTimeAsync(10000);
		expect(toast.current).not.toBeNull();

		// Leave hover -> resumes remaining ~2.5s.
		card!.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse', bubbles: true }));
		await vi.advanceTimersByTimeAsync(2400);
		expect(toast.current).not.toBeNull();

		await vi.advanceTimersByTimeAsync(500);
		expect(toast.current).toBeNull();
	});

	it('uses 6.5s for actionable Undo toasts and replaces rather than stacking', async () => {
		mounted = mount(ToastHost, { target: document.body });

		toast.show({
			title: 'Moved to Trash',
			description: 'one.jpg',
			actionLabel: 'Undo',
			onAction: vi.fn(),
			variant: 'success'
		});
		await tick();

		toast.show({
			title: 'Moved to Trash',
			description: 'two.jpg',
			actionLabel: 'Undo',
			onAction: vi.fn(),
			variant: 'success'
		});
		await tick();

		const cards = document.querySelectorAll('[role="status"]');
		expect(cards.length).toBe(1);
		expect(cards[0]?.textContent).toContain('two.jpg');

		await vi.advanceTimersByTimeAsync(5000);
		expect(toast.current).not.toBeNull();

		await vi.advanceTimersByTimeAsync(2000);
		expect(toast.current).toBeNull();
	});

	it('keeps error toasts persistent until the user clicks Dismiss notification', async () => {
		mounted = mount(ToastHost, { target: document.body });

		toast.show({
			title: 'Could not restore',
			description: 'Server unavailable.',
			variant: 'error'
		});
		await tick();

		const alertCard = document.querySelector<HTMLElement>('[role="alert"]');
		expect(alertCard).not.toBeNull();
		expect(alertCard?.getAttribute('aria-live')).toBe('assertive');

		await vi.advanceTimersByTimeAsync(60000);
		expect(toast.current).not.toBeNull();

		const closeBtn = alertCard!.querySelector<HTMLButtonElement>(
			'button[aria-label="Dismiss notification"]'
		)!;
		closeBtn.click();
		await vi.advanceTimersByTimeAsync(500);
		expect(toast.current).toBeNull();
	});
});

describe('UploadPanel hybrid auto-dismiss and persistence', () => {
	it('keeps active uploads open without a dismiss button, then auto-dismisses 4.5s after clean completion (pausing on hover/focus)', async () => {
		uploadMock.state = {
			items: [
				{ id: '1', name: 'a.jpg', status: 'uploading', error: null },
				{ id: '2', name: 'b.jpg', status: 'pending', error: null }
			],
			active: true,
			blocked: null,
			duplicateCount: 0
		};

		mounted = mount(UploadPanel, { target: document.body });
		await tick();

		expect(document.querySelector('button[aria-label="Dismiss notification"]')).toBeNull();
		await vi.advanceTimersByTimeAsync(30000);
		expect(uploadMock.dismissAll).not.toHaveBeenCalled();

		// Clean completion
		uploadMock.state = {
			items: [
				{ id: '1', name: 'a.jpg', status: 'success', error: null },
				{ id: '2', name: 'b.jpg', status: 'success', error: null }
			],
			active: false,
			blocked: null,
			duplicateCount: 0
		};
		// Remount to trigger clean reactivity on mocked getter snapshot
		unmount(mounted);
		mounted = mount(UploadPanel, { target: document.body });
		await tick();

		const panel = document.querySelector<HTMLElement>('section.panel')!;
		expect(panel.textContent).toContain('2 photos uploaded');
		expect(panel.querySelector('button[aria-label="Dismiss notification"]')).not.toBeNull();

		// Hover pauses auto-dismiss
		await vi.advanceTimersByTimeAsync(2000);
		panel.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse', bubbles: true }));
		await vi.advanceTimersByTimeAsync(10000);
		expect(uploadMock.dismissAll).not.toHaveBeenCalled();

		// Leave hover resumes remaining ~2.5s
		panel.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse', bubbles: true }));
		await vi.advanceTimersByTimeAsync(2600);
		expect(uploadMock.dismissAll).toHaveBeenCalledTimes(1);
	});

	it('keeps failed uploads persistent with role="alert" until Dismiss notification is clicked', async () => {
		uploadMock.state = {
			items: [
				{ id: '1', name: 'a.jpg', status: 'success', error: null },
				{
					id: '2',
					name: 'b.jpg',
					status: 'error',
					error: { status: 507, message: 'Storage limit reached.', kind: 'http' }
				}
			],
			active: false,
			blocked: null,
			duplicateCount: 0
		};

		mounted = mount(UploadPanel, { target: document.body });
		await tick();

		const summary = document.querySelector('section.panel [role="alert"]');
		expect(summary).not.toBeNull();

		await vi.advanceTimersByTimeAsync(60000);
		expect(uploadMock.dismissAll).not.toHaveBeenCalled();
		expect(uploadMock.dismissSettled).not.toHaveBeenCalled();

		document
			.querySelector<HTMLButtonElement>('section.panel button[aria-label="Dismiss notification"]')!
			.click();
		expect(uploadMock.dismissSettled).toHaveBeenCalledTimes(1);
	});
});
