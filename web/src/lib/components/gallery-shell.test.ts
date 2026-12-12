// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRawSnippet, mount, tick, unmount } from 'svelte';

const state = vi.hoisted(() => ({
	pathname: '/photos',
	goto: vi.fn(),
	addFiles: vi.fn(),
	ensureOwner: vi.fn(),
	signOut: vi.fn(),
	uploadActive: false,
	uploadTotal: 0,
	uploadCompleted: 0
}));

vi.mock('$app/navigation', () => ({
	goto: (...args: unknown[]) => state.goto(...args)
}));

vi.mock('$app/state', () => ({
	page: {
		get url() {
			return new URL(`http://localhost${state.pathname}`);
		}
	}
}));

vi.mock('#lib/session', () => ({
	session: {
		user: { id: 'user-1', username: 'alice', role: 'user', passwordChangeRequired: false },
		state: { status: 'authenticated', assetsAvailable: true },
		isAdmin: false,
		signOut: (...args: unknown[]) => state.signOut(...args)
	}
}));

vi.mock('#lib/upload/upload.svelte', () => ({
	upload: {
		items: [],
		get total() {
			return state.uploadTotal;
		},
		get completed() {
			return state.uploadCompleted;
		},
		failed: 0,
		get active() {
			return state.uploadActive;
		},
		blocked: null,
		duplicateCount: 0,
		canClose: true,
		ensureOwner: (...args: unknown[]) => state.ensureOwner(...args),
		addFiles: (...args: unknown[]) => state.addFiles(...args),
		retry: vi.fn(),
		dismiss: vi.fn(),
		dismissAll: vi.fn(),
		clearDuplicateNotice: vi.fn()
	}
}));

import GalleryShell from './GalleryShell.svelte';

let component: ReturnType<typeof mount> | null = null;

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

function mountShell(
	props: {
		title?: string;
		stripTitle?: string;
		active?: 'photos' | 'trash' | 'settings';
		showLayoutToggle?: boolean;
	} = {}
) {
	const children = createRawSnippet(() => ({
		render: () => '<div data-test-body>Gallery body</div>'
	}));
	component = mount(GalleryShell, {
		target: document.body,
		props: { ...props, children }
	});
}

beforeEach(() => {
	document.body.innerHTML = '';
	state.pathname = '/photos';
	state.goto.mockReset();
	state.addFiles.mockReset();
	state.ensureOwner.mockReset();
	state.signOut.mockReset();
	state.uploadActive = false;
	state.uploadTotal = 0;
	state.uploadCompleted = 0;
	installMatchMedia();
});

afterEach(() => {
	if (component) unmount(component);
	component = null;
	document.body.innerHTML = '';
});

describe('GalleryShell full-height sidebar and panel strip', () => {
	it('removes the global top header and places brand, nav, Upload, and Account in the sidebar', async () => {
		mountShell({ title: 'Photos', stripTitle: 'Fri, Nov 27', active: 'photos', showLayoutToggle: true });
		await tick();

		expect(document.querySelector('header.topbar')).toBeNull();
		const viewOptionsBtn = document.querySelector<HTMLButtonElement>(
			'button[aria-label="View options"]'
		);
		expect(viewOptionsBtn).not.toBeNull();

		const sidebar = document.querySelector('aside.sidebar');
		const main = document.querySelector('main');
		expect(sidebar).not.toBeNull();
		expect(main).not.toBeNull();

		const brand = sidebar?.querySelector<HTMLElement>('.brand');
		expect(brand).not.toBeNull();
		expect(brand?.tagName).toBe('DIV');
		expect(brand?.querySelector('img')).toBeNull();
		expect(brand?.textContent).toContain('Saefr');
		expect(brand?.textContent).toContain('Photos');

		const uploadBtn = sidebar?.querySelector<HTMLButtonElement>('button[aria-label="Upload"]');
		const accountBtn = sidebar?.querySelector<HTMLButtonElement>('button[aria-label="Account"]');
		expect(uploadBtn).not.toBeNull();
		expect(uploadBtn?.textContent).not.toContain('Ctrl+U');
		expect(accountBtn).not.toBeNull();
		expect(accountBtn?.textContent).toContain('alice');

		// Sticky panel strip displays the live label and the 3-dot View options trigger.
		const strip = main?.querySelector('.panel-strip');
		expect(strip?.textContent).toContain('Fri, Nov 27');
		expect(
			strip?.querySelector<HTMLButtonElement>('button[aria-label="View options"]')
		).not.toBeNull();

		// Wiring Upload button to hidden file input triggers upload.addFiles.
		const fileInput = document.querySelector<HTMLInputElement>('input[type="file"]');
		expect(fileInput).not.toBeNull();
		const clickSpy = vi.spyOn(fileInput!, 'click');
		uploadBtn!.click();
		expect(clickSpy).toHaveBeenCalledTimes(1);

		const file = new File(['abc'], 'photo.jpg', { type: 'image/jpeg' });
		Object.defineProperty(fileInput!, 'files', {
			configurable: true,
			value: [file]
		});
		fileInput!.dispatchEvent(new Event('change', { bubbles: true }));
		expect(state.addFiles).toHaveBeenCalledTimes(1);

		// Account popover toggles open and shows Sign out.
		accountBtn!.click();
		await tick();
		const accountMenu = document.querySelector('#account-menu');
		expect(accountMenu?.textContent).toContain('alice');
		expect(accountMenu?.textContent).toContain('Account settings');
		expect(accountMenu?.textContent).toContain('Sign out');
	});

	it('displays active upload progress inside the sidebar Upload button', async () => {
		state.uploadActive = true;
		state.uploadTotal = 4;
		state.uploadCompleted = 2;

		mountShell({ title: 'Photos', active: 'photos' });
		await tick();

		const uploadBtn = document.querySelector<HTMLButtonElement>(
			'aside.sidebar button.upload-btn'
		);
		expect(uploadBtn?.textContent).toContain('Uploading 2/4');
		expect(uploadBtn?.querySelector('.upload-progress')).not.toBeNull();
	});

	it('supports Ctrl/Cmd+U for upload and Ctrl/Cmd+, for Settings while ignoring inputs', async () => {
		mountShell({ title: 'Photos', active: 'photos' });
		await tick();

		const fileInput = document.querySelector<HTMLInputElement>('input[type="file"]')!;
		const clickSpy = vi.spyOn(fileInput, 'click');

		const editable = document.createElement('input');
		document.body.appendChild(editable);
		editable.dispatchEvent(
			new KeyboardEvent('keydown', { key: 'u', ctrlKey: true, bubbles: true, cancelable: true })
		);
		editable.dispatchEvent(
			new KeyboardEvent('keydown', { key: ',', ctrlKey: true, bubbles: true, cancelable: true })
		);
		expect(clickSpy).not.toHaveBeenCalled();
		expect(state.goto).not.toHaveBeenCalled();

		window.dispatchEvent(
			new KeyboardEvent('keydown', { key: 'u', ctrlKey: true, bubbles: true, cancelable: true })
		);
		expect(clickSpy).toHaveBeenCalledTimes(1);

		window.dispatchEvent(
			new KeyboardEvent('keydown', { key: ',', metaKey: true, bubbles: true, cancelable: true })
		);
		expect(state.goto).toHaveBeenCalledWith('/settings/account');
	});

	it('marks the active sidebar link with aria-current="page" and 2px outline icons', async () => {
		state.pathname = '/trash';
		mountShell({ title: 'Trash', active: 'photos' });
		await tick();

		const sidebarLinks = Array.from(
			document.querySelectorAll<HTMLAnchorElement>('aside.sidebar nav a')
		);
		expect(sidebarLinks.map((a) => a.getAttribute('aria-label'))).toEqual([
			'Photos',
			'Trash',
			'Settings'
		]);

		const photosLink = sidebarLinks[0];
		const trashLink = sidebarLinks[1];
		const settingsLink = sidebarLinks[2];

		expect(photosLink.getAttribute('aria-current')).toBeNull();
		expect(photosLink.classList.contains('active')).toBe(false);
		expect(photosLink.querySelector('svg')?.getAttribute('stroke-width')).toBe('2');

		expect(trashLink.getAttribute('aria-current')).toBe('page');
		expect(trashLink.classList.contains('active')).toBe(true);
		expect(trashLink.querySelector('svg')?.getAttribute('stroke-width')).toBe('2');

		expect(settingsLink.getAttribute('aria-current')).toBeNull();
		expect(settingsLink.classList.contains('active')).toBe(false);
	});

	it('marks Settings active for nested settings routes', async () => {
		state.pathname = '/settings/appearance';
		mountShell({ title: 'Settings', active: 'settings' });
		await tick();

		const settingsLink = document.querySelector<HTMLAnchorElement>(
			'aside.sidebar nav a[aria-label="Settings"]'
		);
		expect(settingsLink?.getAttribute('aria-current')).toBe('page');
		expect(settingsLink?.classList.contains('active')).toBe(true);
		expect(document.querySelector('button[aria-label="View options"]')).toBeNull();
	});
});
