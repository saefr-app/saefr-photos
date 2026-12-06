// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, tick, unmount } from 'svelte';

vi.mock('#lib/theme', () => ({
	theme: {
		initialize: vi.fn(),
		set: vi.fn(),
		preference: 'auto',
		resolved: 'dark',
		systemPrefersDark: false
	}
}));

import AppearancePage from '../../../routes/(app)/settings/appearance/+page.svelte';
import {
	GALLERY_LAYOUT_STORAGE_KEY
} from '#lib/gallery/layout';
import { layout } from '#lib/gallery/layout.svelte';

let component: ReturnType<typeof mount> | null = null;

beforeEach(() => {
	window.localStorage.clear();
	layout.set('justified');
});

afterEach(() => {
	if (component) unmount(component);
	component = null;
	document.body.innerHTML = '';
});

describe('Appearance gallery layout switcher', () => {
	it('defaults to the justified layout', async () => {
		component = mount(AppearancePage, { target: document.body });
		await tick();

		const justified = document.querySelector<HTMLInputElement>(
			'input[name="gallery-layout"][value="justified"]'
		);
		const square = document.querySelector<HTMLInputElement>(
			'input[name="gallery-layout"][value="square"]'
		);

		expect(justified?.checked).toBe(true);
		expect(square?.checked).toBe(false);
		expect(document.body.textContent).toContain('Aspect Ratio (Justified)');
		expect(document.body.textContent).toContain('Square (1:1)');
	});

	it('switches to Square and persists it in localStorage', async () => {
		component = mount(AppearancePage, { target: document.body });
		await tick();

		const square = document.querySelector<HTMLInputElement>(
			'input[name="gallery-layout"][value="square"]'
		)!;
		square.click();
		await tick();

		expect(layout.preference).toBe('square');
		expect(square.checked).toBe(true);
		expect(window.localStorage.getItem(GALLERY_LAYOUT_STORAGE_KEY)).toBe(
			'square'
		);

		const justified = document.querySelector<HTMLInputElement>(
			'input[name="gallery-layout"][value="justified"]'
		)!;
		justified.click();
		await tick();

		expect(layout.preference).toBe('justified');
		expect(window.localStorage.getItem(GALLERY_LAYOUT_STORAGE_KEY)).toBe(
			'justified'
		);
	});
});
