// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRawSnippet, mount, tick, unmount } from 'svelte';

const state = vi.hoisted(() => ({
	pathname: '/photos',
	addFiles: vi.fn(),
	ensureOwner: vi.fn(),
	signOut: vi.fn()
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
		total: 0,
		completed: 0,
		failed: 0,
		active: false,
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

function mountShell(props: { title?: string; active?: 'photos' | 'trash' | 'settings' } = {}) {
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
	state.addFiles.mockReset();
	state.ensureOwner.mockReset();
	state.signOut.mockReset();
	installMatchMedia();
});

afterEach(() => {
	if (component) unmount(component);
	component = null;
	document.body.innerHTML = '';
});

describe('GalleryShell sticky topbar and sidebar navigation', () => {
	it('places Saefr branding, Upload button, and Account button in the topbar without a body Upload duplicate', async () => {
		mountShell({ title: 'Photos', active: 'photos' });
		await tick();

		const header = document.querySelector('header.topbar');
		const shellBody = document.querySelector('.shell-body');
		const sidebar = shellBody?.querySelector('aside.sidebar');
		const main = shellBody?.querySelector('main');
		expect(header).not.toBeNull();
		expect(shellBody).not.toBeNull();
		expect(sidebar).not.toBeNull();
		expect(main).not.toBeNull();
		expect(header?.querySelector('a.wordmark')?.getAttribute('href')).toBe('/photos');
		expect(header?.querySelector('a.wordmark img.brand-logo')).not.toBeNull();
		expect(header?.querySelector('a.wordmark')?.textContent).toContain('Saefr');

		const uploadBtn = header?.querySelector<HTMLButtonElement>('button[aria-label="Upload"]');
		const accountBtn = header?.querySelector<HTMLButtonElement>('button[aria-label="Account"]');
		expect(uploadBtn).not.toBeNull();
		expect(accountBtn).not.toBeNull();

		// No duplicate Upload button in the main body heading.
		const mainButtons = document.querySelectorAll('main button');
		expect(mainButtons.length).toBe(0);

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

		// Account menu still toggles open and shows Sign out.
		accountBtn!.click();
		await tick();
		const accountMenu = document.querySelector('#account-menu');
		expect(accountMenu?.textContent).toContain('alice');
		expect(accountMenu?.textContent).toContain('Sign out');
	});

	it('marks the active sidebar link with aria-current="page" and a bolder icon stroke for the current route', async () => {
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
		expect(photosLink.querySelector('svg')?.getAttribute('stroke-width')).toBe('1.75');

		expect(trashLink.getAttribute('aria-current')).toBe('page');
		expect(trashLink.classList.contains('active')).toBe(true);
		expect(trashLink.querySelector('svg')?.getAttribute('stroke-width')).toBe('2.4');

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
	});
});
