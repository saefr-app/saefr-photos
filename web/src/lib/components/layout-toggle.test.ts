// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, tick, unmount } from 'svelte';
import { GALLERY_LAYOUT_STORAGE_KEY } from '#lib/gallery/layout';
import { layout } from '#lib/gallery/layout.svelte';
import LayoutToggle from './LayoutToggle.svelte';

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
	installMatchMedia();
});

afterEach(() => {
	if (component) unmount(component);
	component = null;
	document.body.innerHTML = '';
});

describe('LayoutToggle', () => {
	it('renders an accessible radiogroup with Grid and Mosaic icon segments synced with layout store', async () => {
		component = mount(LayoutToggle, { target: document.body });
		await tick();

		const group = document.querySelector<HTMLElement>('[role="radiogroup"][aria-label="Layout"]');
		expect(group).not.toBeNull();

		const radios = Array.from(group!.querySelectorAll<HTMLButtonElement>('[role="radio"]'));
		expect(radios.map((r) => r.getAttribute('aria-label'))).toEqual([
			'Grid layout',
			'Mosaic layout'
		]);
		expect(group!.querySelectorAll('.divider')).toHaveLength(1);
		expect(radios[0].querySelectorAll('svg rect')).toHaveLength(4);
		expect(radios[1].querySelectorAll('svg rect')).toHaveLength(4);
		expect(radios[0].getAttribute('aria-checked')).toBe('false');
		expect(radios[0].getAttribute('tabindex')).toBe('-1');
		expect(radios[1].getAttribute('aria-checked')).toBe('true');
		expect(radios[1].getAttribute('tabindex')).toBe('0');

		radios[0].click();
		await tick();

		expect(layout.preference).toBe('square');
		expect(window.localStorage.getItem(GALLERY_LAYOUT_STORAGE_KEY)).toBe('square');
		expect(radios[0].getAttribute('aria-checked')).toBe('true');
		expect(radios[0].getAttribute('tabindex')).toBe('0');
		expect(radios[1].getAttribute('aria-checked')).toBe('false');
		expect(radios[1].getAttribute('tabindex')).toBe('-1');
	});

	it('changes selection and moves focus with Left/Right arrow keys', async () => {
		component = mount(LayoutToggle, { target: document.body });
		await tick();

		const radios = Array.from(
			document.querySelectorAll<HTMLButtonElement>('[role="radiogroup"] [role="radio"]')
		);
		radios[1].focus();

		radios[1].dispatchEvent(
			new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true })
		);
		await tick();

		expect(layout.preference).toBe('square');
		expect(document.activeElement).toBe(radios[0]);
		expect(radios[0].getAttribute('aria-checked')).toBe('true');

		radios[0].dispatchEvent(
			new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true })
		);
		await tick();

		expect(layout.preference).toBe('justified');
		expect(document.activeElement).toBe(radios[1]);
		expect(radios[1].getAttribute('aria-checked')).toBe('true');
	});
});
