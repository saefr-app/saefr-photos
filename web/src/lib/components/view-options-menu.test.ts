// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, tick, unmount } from 'svelte';
import { GRID_DENSITY_STORAGE_KEY } from '#lib/gallery/grid-density';
import { gridDensity } from '#lib/gallery/grid-density.svelte';
import { GALLERY_LAYOUT_STORAGE_KEY } from '#lib/gallery/layout';
import { layout } from '#lib/gallery/layout.svelte';
import { TIMELINE_GROUPING_STORAGE_KEY } from '#lib/gallery/timeline-grouping';
import { timelineGrouping } from '#lib/gallery/timeline-grouping.svelte';
import ViewOptionsMenu from './ViewOptionsMenu.svelte';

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

beforeEach(() => {
	document.body.innerHTML = '';
	window.localStorage.clear();
	layout.set('justified');
	gridDensity.set(7);
	timelineGrouping.set('day');
	installMatchMedia();
});

afterEach(() => {
	if (component) unmount(component);
	component = null;
	document.body.innerHTML = '';
});

describe('ViewOptionsMenu', () => {
	it('opens via the 3-dot trigger, closes on close button, outside click, and Escape, and restores focus', async () => {
		component = mount(ViewOptionsMenu, {
			target: document.body,
			props: { showGroupBy: true }
		});
		await tick();

		const trigger = document.querySelector<HTMLButtonElement>(
			'button[aria-label="View options"]'
		)!;
		expect(trigger).not.toBeNull();
		expect(trigger.getAttribute('aria-haspopup')).toBe('dialog');
		expect(trigger.getAttribute('aria-expanded')).toBe('false');
		expect(document.querySelector('#view-options-popover')).toBeNull();

		trigger.click();
		await tick();
		expect(trigger.getAttribute('aria-expanded')).toBe('true');
		const popover = document.querySelector<HTMLElement>('#view-options-popover');
		expect(popover).not.toBeNull();
		expect(popover?.textContent).toContain('Layout');

		// Escape closes and returns focus to the trigger.
		window.dispatchEvent(
			new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
		);
		await tick();
		expect(document.querySelector('#view-options-popover')).toBeNull();
		expect(document.activeElement).toBe(trigger);

		// Re-open and close via close button -> restores focus.
		trigger.click();
		await tick();
		document.querySelector<HTMLButtonElement>('button[aria-label="Close"]')!.click();
		await tick();
		expect(document.querySelector('#view-options-popover')).toBeNull();
		expect(document.activeElement).toBe(trigger);

		// Re-open and close via outside click.
		trigger.click();
		await tick();
		document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }));
		await tick();
		expect(document.querySelector('#view-options-popover')).toBeNull();
	});

	it('toggles Grid/Mosaic while keeping popover open and disables stepper in Mosaic mode', async () => {
		component = mount(ViewOptionsMenu, {
			target: document.body,
			props: { showGroupBy: true }
		});
		await tick();

		document
			.querySelector<HTMLButtonElement>('button[aria-label="View options"]')!
			.click();
		await tick();

		const decBtn = document.querySelector<HTMLButtonElement>(
			'button[aria-label="Decrease photos per row"]'
		)!;
		const incBtn = document.querySelector<HTMLButtonElement>(
			'button[aria-label="Increase photos per row"]'
		)!;
		const densityRow = document.querySelector<HTMLElement>('[data-density-row]')!;

		// Default is Mosaic ('justified') -> stepper disabled with 'Grid only' hint.
		expect(decBtn.disabled).toBe(true);
		expect(incBtn.disabled).toBe(true);
		expect(densityRow.textContent).toContain('Grid only');

		// Switch to Grid -> popover remains open and stepper activates.
		document
			.querySelector<HTMLButtonElement>('[role="radio"][aria-label="Grid"]')!
			.click();
		await tick();

		expect(layout.preference).toBe('square');
		expect(window.localStorage.getItem(GALLERY_LAYOUT_STORAGE_KEY)).toBe('square');
		expect(document.querySelector('#view-options-popover')).not.toBeNull();
		expect(decBtn.disabled).toBe(false);
		expect(incBtn.disabled).toBe(false);
		expect(densityRow.textContent).not.toContain('Grid only');

		// Stepper respects [5, 10] bounds.
		for (let i = 0; i < 5; i += 1) {
			incBtn.click();
			await tick();
		}
		expect(gridDensity.photosPerRow).toBe(10);
		expect(incBtn.disabled).toBe(true);
		expect(window.localStorage.getItem(GRID_DENSITY_STORAGE_KEY)).toBe('10');

		for (let i = 0; i < 6; i += 1) {
			decBtn.click();
			await tick();
		}
		expect(gridDensity.photosPerRow).toBe(5);
		expect(decBtn.disabled).toBe(true);
		expect(window.localStorage.getItem(GRID_DENSITY_STORAGE_KEY)).toBe('5');
	});

	it('shows Group by only when showGroupBy is true and updates grouping inline', async () => {
		component = mount(ViewOptionsMenu, {
			target: document.body,
			props: { showGroupBy: false }
		});
		await tick();

		document
			.querySelector<HTMLButtonElement>('button[aria-label="View options"]')!
			.click();
		await tick();

		expect(document.querySelector('[data-group-by-card]')).toBeNull();

		unmount(component);
		component = mount(ViewOptionsMenu, {
			target: document.body,
			props: { showGroupBy: true }
		});
		await tick();

		document
			.querySelector<HTMLButtonElement>('button[aria-label="View options"]')!
			.click();
		await tick();

		const groupTrigger = document.querySelector<HTMLButtonElement>(
			'[data-group-by-card] .group-trigger'
		)!;
		expect(groupTrigger.textContent).toContain('Day');

		groupTrigger.click();
		await tick();

		const options = Array.from(
			document.querySelectorAll<HTMLButtonElement>(
				'#view-options-group-list [role="radio"]'
			)
		);
		expect(options.map((el) => el.textContent?.trim())).toEqual([
			'Day',
			'Week',
			'Month',
			'Year'
		]);

		options[2].click();
		await tick();

		expect(timelineGrouping.preference).toBe('month');
		expect(window.localStorage.getItem(TIMELINE_GROUPING_STORAGE_KEY)).toBe(
			'month'
		);
		expect(groupTrigger.textContent).toContain('Month');
		expect(document.querySelector('#view-options-popover')).not.toBeNull();
	});
});
