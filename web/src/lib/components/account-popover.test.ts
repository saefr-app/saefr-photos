// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, tick, unmount } from 'svelte';
import AccountPopover from './AccountPopover.svelte';

let component: ReturnType<typeof mount> | null = null;

beforeEach(() => {
	document.body.innerHTML = '';
});

afterEach(() => {
	if (component) unmount(component);
	component = null;
	document.body.innerHTML = '';
});

describe('AccountPopover', () => {
	it('renders profile card without Administration for ordinary users and neutral Sign out', async () => {
		const anchor = document.createElement('button');
		document.body.appendChild(anchor);
		const onsignout = vi.fn();
		const onclose = vi.fn();

		component = mount(AccountPopover, {
			target: document.body,
			props: {
				open: true,
				anchorEl: anchor,
				user: { username: 'alice', role: 'user' },
				isAdmin: false,
				signingOut: false,
				signOutError: '',
				onsignout,
				onclose
			}
		});
		await tick();

		const menu = document.querySelector('#account-menu');
		expect(menu).not.toBeNull();
		expect(menu?.querySelector('.avatar')?.textContent?.trim()).toBe('A');
		expect(menu?.querySelector('.username')?.textContent?.trim()).toBe('alice');
		expect(menu?.querySelector('.role')?.textContent?.trim()).toBe('User');
		expect(menu?.querySelector('a[href="/settings/account"]')?.textContent).toContain(
			'Account settings'
		);
		expect(menu?.querySelector('a[href="/settings/users"]')).toBeNull();

		const signOutBtn = menu?.querySelector<HTMLButtonElement>('button.sign-out');
		expect(signOutBtn).not.toBeNull();
		expect(signOutBtn?.classList.contains('danger')).toBe(false);
		signOutBtn!.click();
		expect(onsignout).toHaveBeenCalledTimes(1);
	});

	it('shows Administration link for admins and closes on Escape or outside click', async () => {
		const anchor = document.createElement('button');
		const outside = document.createElement('div');
		document.body.append(anchor, outside);
		const onclose = vi.fn();

		component = mount(AccountPopover, {
			target: document.body,
			props: {
				open: true,
				anchorEl: anchor,
				user: { username: 'admin', role: 'admin' },
				isAdmin: true,
				signingOut: false,
				signOutError: '',
				onsignout: vi.fn(),
				onclose
			}
		});
		await tick();

		const menu = document.querySelector('#account-menu');
		expect(menu?.querySelector('a[href="/settings/users"]')?.textContent).toContain(
			'Administration'
		);

		window.dispatchEvent(
			new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
		);
		expect(onclose).toHaveBeenCalledWith(true);

		outside.click();
		expect(onclose).toHaveBeenCalledWith(false);
	});
});
