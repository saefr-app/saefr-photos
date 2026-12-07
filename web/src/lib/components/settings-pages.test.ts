// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, tick, unmount } from 'svelte';

const sessionMock = vi.hoisted(() => ({
	state: {
		status: 'authenticated' as const,
		session: {
			id: 'sess-1',
			expiresAt: '2026-12-31T00:00:00Z'
		}
	},
	user: { id: 'u1', username: 'alice', role: 'user' as const },
	isAdmin: false,
	changePassword: vi.fn().mockResolvedValue({ ok: true }),
	loadSessions: vi.fn().mockResolvedValue({
		ok: true,
		sessions: [
			{
				id: 'sess-1',
				createdAt: '2026-12-01T10:00:00Z',
				expiresAt: '2026-12-31T00:00:00Z',
				current: true
			},
			{
				id: 'sess-2',
				createdAt: '2026-12-02T11:00:00Z',
				expiresAt: '2026-12-31T00:00:00Z',
				current: false
			}
		]
	}),
	revokeSession: vi.fn().mockResolvedValue({ ok: true, wasCurrent: false }),
	signOut: vi.fn().mockResolvedValue({ ok: true }),
	signOutAll: vi.fn().mockResolvedValue({ ok: true })
}));

vi.mock('#lib/session', () => ({
	session: sessionMock
}));

import AccountPage from '../../routes/(app)/settings/account/+page.svelte';
import SecurityPage from '../../routes/(app)/settings/security/+page.svelte';

let component: ReturnType<typeof mount> | null = null;

beforeEach(() => {
	vi.clearAllMocks();
});

afterEach(() => {
	if (component) unmount(component);
	component = null;
	document.body.innerHTML = '';
});

describe('Settings pages', () => {
	it('renders Account key-value session rows and neutral Sign out button', async () => {
		component = mount(AccountPage, { target: document.body });
		await tick();

		expect(document.body.textContent).toContain('Signed in on');
		expect(document.body.textContent).toContain('This device');
		expect(document.body.textContent).toContain('Expires');

		const signOutBtn = Array.from(document.querySelectorAll('button')).find((btn) =>
			btn.textContent?.includes('Sign out')
		);
		expect(signOutBtn).toBeDefined();
		expect(signOutBtn?.classList.contains('btn-secondary')).toBe(true);
	});

	it('renders Security password form disabled until valid and Signed-in devices section', async () => {
		component = mount(SecurityPage, { target: document.body });
		await tick();
		await Promise.resolve();
		await tick();

		const submitBtn = document.querySelector<HTMLButtonElement>('button[type="submit"]')!;
		expect(submitBtn.disabled).toBe(true);
		expect(submitBtn.classList.contains('btn-primary')).toBe(true);

		const currentInput = document.querySelector<HTMLInputElement>('#security-current-password')!;
		const newInput = document.querySelector<HTMLInputElement>('#security-new-password')!;
		const confirmInput = document.querySelector<HTMLInputElement>('#security-confirm-password')!;

		expect(currentInput.getAttribute('autocomplete')).toBe('current-password');
		expect(newInput.getAttribute('autocomplete')).toBe('new-password');
		expect(confirmInput.getAttribute('autocomplete')).toBe('new-password');

		currentInput.value = 'old-password-value';
		currentInput.dispatchEvent(new Event('input', { bubbles: true }));
		newInput.value = 'a-very-long-valid-passphrase';
		newInput.dispatchEvent(new Event('input', { bubbles: true }));
		confirmInput.value = 'a-very-long-valid-passphrase';
		confirmInput.dispatchEvent(new Event('input', { bubbles: true }));
		await tick();

		expect(submitBtn.disabled).toBe(false);

		const toggleCurrent = document.querySelector<HTMLButtonElement>(
			'button[aria-label="Show current password"]'
		)!;
		toggleCurrent.click();
		await tick();
		expect(currentInput.type).toBe('text');

		expect(document.body.textContent).toContain('Signed-in devices');
		expect(document.body.textContent).toContain('This device');

		const logoutAllBtn = Array.from(document.querySelectorAll('button')).find((btn) =>
			btn.textContent?.includes('Log out all devices')
		)!;
		expect(logoutAllBtn.classList.contains('btn-secondary')).toBe(true);
		logoutAllBtn.click();
		await tick();

		const dialog = document.querySelector('[role="dialog"]');
		expect(dialog).not.toBeNull();
		const confirmBtn = dialog!.querySelector<HTMLButtonElement>('.btn-danger');
		expect(confirmBtn).not.toBeNull();
	});
});
