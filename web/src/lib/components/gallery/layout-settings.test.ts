// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, tick, unmount } from 'svelte';

const themeMock = vi.hoisted(() => ({
	initialize: vi.fn(),
	set: vi.fn(),
	preference: 'auto' as 'auto' | 'light' | 'dark',
	resolved: 'dark' as 'light' | 'dark',
	systemPrefersDark: true
}));

vi.mock('#lib/theme', () => ({
	theme: themeMock
}));

import AppearancePage from '../../../routes/(app)/settings/appearance/+page.svelte';

let component: ReturnType<typeof mount> | null = null;

beforeEach(() => {
	themeMock.preference = 'auto';
	themeMock.resolved = 'dark';
	themeMock.set.mockClear();
});

afterEach(() => {
	if (component) unmount(component);
	component = null;
	document.body.innerHTML = '';
});

describe('Appearance theme switcher', () => {
	it('renders Auto, Light, and Dark preview tiles without a Gallery layout section', async () => {
		component = mount(AppearancePage, { target: document.body });
		await tick();

		const radios = Array.from(
			document.querySelectorAll<HTMLInputElement>('input[name="theme"]')
		);
		expect(radios.map((radio) => radio.value)).toEqual(['auto', 'light', 'dark']);
		expect(radios[0].checked).toBe(true);

		expect(document.body.textContent).toContain(
			'Choose how Saefr looks on this device.'
		);
		expect(document.body.textContent).toContain('(currently Dark)');
		expect(document.body.textContent).toContain('Saved on this device.');
		expect(document.querySelector('input[name="gallery-layout"]')).toBeNull();
		expect(document.body.textContent).not.toContain('Gallery layout');
	});

	it('updates theme preference when selecting a theme tile', async () => {
		component = mount(AppearancePage, { target: document.body });
		await tick();

		const light = document.querySelector<HTMLInputElement>(
			'input[name="theme"][value="light"]'
		)!;
		light.click();
		await tick();

		expect(themeMock.set).toHaveBeenCalledWith('light');
	});
});
