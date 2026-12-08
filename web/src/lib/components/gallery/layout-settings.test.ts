// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, tick, unmount } from 'svelte';
import { GRID_DENSITY_STORAGE_KEY } from '#lib/gallery/grid-density';
import { gridDensity } from '#lib/gallery/grid-density.svelte';
import { GALLERY_LAYOUT_STORAGE_KEY } from '#lib/gallery/layout';
import { layout } from '#lib/gallery/layout.svelte';
import { TIMELINE_GROUPING_STORAGE_KEY } from '#lib/gallery/timeline-grouping';
import { timelineGrouping } from '#lib/gallery/timeline-grouping.svelte';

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
	window.localStorage.clear();
	themeMock.preference = 'auto';
	themeMock.resolved = 'dark';
	themeMock.set.mockClear();
	layout.set('justified');
	gridDensity.set(7);
	timelineGrouping.set('day');
});

afterEach(() => {
	if (component) unmount(component);
	component = null;
	document.body.innerHTML = '';
});

describe('Appearance theme and gallery settings', () => {
	it('renders Auto, Light, and Dark preview tiles alongside synced gallery controls', async () => {
		component = mount(AppearancePage, { target: document.body });
		await tick();

		const themeRadios = Array.from(
			document.querySelectorAll<HTMLInputElement>('input[name="theme"]')
		);
		expect(themeRadios.map((radio) => radio.value)).toEqual([
			'auto',
			'light',
			'dark'
		]);
		expect(themeRadios[0].checked).toBe(true);

		expect(document.body.textContent).toContain(
			'Choose how Saefr Photos looks on this device.'
		);
		expect(document.body.textContent).toContain('(currently Dark)');
		expect(document.body.textContent).toContain('Saved on this device.');

		const layoutRadios = Array.from(
			document.querySelectorAll<HTMLInputElement>('input[name="gallery-layout"]')
		);
		expect(layoutRadios.map((radio) => radio.value)).toEqual([
			'square',
			'justified'
		]);
		expect(layoutRadios[1].checked).toBe(true);

		const densityRow = document.querySelector<HTMLElement>(
			'[data-settings-density]'
		)!;
		expect(densityRow.textContent).toContain('Applies to Grid layout');
		expect(
			document.querySelector<HTMLButtonElement>(
				'button[aria-label="Decrease photos per row"]'
			)!.disabled
		).toBe(true);
		expect(
			document.querySelector<HTMLButtonElement>(
				'button[aria-label="Increase photos per row"]'
			)!.disabled
		).toBe(true);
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

	it('syncs layout, photos per row, and group by with the shared gallery stores', async () => {
		component = mount(AppearancePage, { target: document.body });
		await tick();

		const squareRadio = document.querySelector<HTMLInputElement>(
			'input[name="gallery-layout"][value="square"]'
		)!;
		squareRadio.click();
		await tick();

		expect(layout.preference).toBe('square');
		expect(window.localStorage.getItem(GALLERY_LAYOUT_STORAGE_KEY)).toBe(
			'square'
		);

		const incBtn = document.querySelector<HTMLButtonElement>(
			'button[aria-label="Increase photos per row"]'
		)!;
		expect(incBtn.disabled).toBe(false);
		incBtn.click();
		await tick();
		expect(gridDensity.photosPerRow).toBe(8);
		expect(window.localStorage.getItem(GRID_DENSITY_STORAGE_KEY)).toBe('8');

		const groupButtons = Array.from(
			document.querySelectorAll<HTMLButtonElement>(
				'[aria-labelledby="settings-group-by-label"] [role="radio"]'
			)
		);
		expect(groupButtons.map((btn) => btn.textContent?.trim())).toEqual([
			'Day',
			'Week',
			'Month',
			'Year'
		]);

		groupButtons[1].click();
		await tick();
		expect(timelineGrouping.preference).toBe('week');
		expect(window.localStorage.getItem(TIMELINE_GROUPING_STORAGE_KEY)).toBe(
			'week'
		);

		// External store updates immediately reflect back in Appearance controls.
		gridDensity.set(5);
		timelineGrouping.set('year');
		layout.set('justified');
		await tick();

		expect(
			document.querySelector('.stepper-value')?.textContent?.trim()
		).toBe('5');
		expect(groupButtons[3].getAttribute('aria-checked')).toBe('true');
		expect(incBtn.disabled).toBe(true);
	});
});
