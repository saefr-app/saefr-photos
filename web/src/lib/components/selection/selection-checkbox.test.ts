// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount, unmount } from 'svelte';
import SelectionCheckbox from './SelectionCheckbox.svelte';

interface CheckboxProps {
	label: string;
	checked?: boolean;
	indeterminate?: boolean;
	tone?: 'overlay' | 'heading' | 'surface';
	size?: 'sm' | 'md';
	selectionActive?: boolean;
	disabled?: boolean;
	onclick?: (event: MouseEvent) => void;
}

let component: ReturnType<typeof mount> | null = null;

function render(props: CheckboxProps): HTMLButtonElement {
	component = mount(SelectionCheckbox, { target: document.body, props });
	const button = document.querySelector<HTMLButtonElement>('[data-selection-checkbox]');
	expect(button).not.toBeNull();
	return button!;
}

afterEach(() => {
	if (component) unmount(component);
	component = null;
	document.body.innerHTML = '';
});

describe('SelectionCheckbox state affordances', () => {
	it('normal browsing overlay check is semi-transparent until the check itself is hovered', () => {
		const onclick = vi.fn();
		const button = render({ label: 'Select photo', onclick });

		expect(button.dataset.state).toBe('unchecked');
		expect(button.getAttribute('aria-checked')).toBe('false');
		for (const cls of [
			'border-transparent',
			'bg-white/45',
			'text-black/55',
			'hover:border-transparent',
			'hover:bg-white',
			'hover:text-black'
		]) {
			expect(button.classList.contains(cls)).toBe(true);
		}
		expect(button.classList.contains('border-white/45')).toBe(false);
		expect(button.classList.contains('bg-white/55')).toBe(false);

		button.click();
		expect(onclick).toHaveBeenCalledTimes(1);
	});

	it('selection-mode unselected ring is quiet at rest and previews a filled white check on tile hover', () => {
		const button = render({ label: 'Select photo', selectionActive: true });

		expect(button.dataset.state).toBe('unchecked');
		expect(button.getAttribute('aria-checked')).toBe('false');
		for (const cls of [
			'border-white/70',
			'bg-transparent',
			'text-transparent',
			'group-hover:border-white',
			'group-hover:bg-white',
			'group-hover:text-black'
		]) {
			expect(button.classList.contains(cls)).toBe(true);
		}
		expect(button.classList.contains('bg-white')).toBe(false);
		expect(button.classList.contains('bg-black/25')).toBe(false);
		expect(button.classList.contains('border-white/90')).toBe(false);

		const wrap = button.querySelector<HTMLElement>('.check-icon-wrap')!;
		expect(wrap.classList.contains('opacity-0')).toBe(true);
		expect(wrap.classList.contains('group-hover:opacity-100')).toBe(true);
	});

	it('selected overlay check keeps the primary fill', () => {
		const button = render({ label: 'Deselect photo', checked: true });

		expect(button.dataset.state).toBe('checked');
		expect(button.getAttribute('aria-checked')).toBe('true');
		expect(button.classList.contains('border-primary')).toBe(true);
		expect(button.classList.contains('bg-primary')).toBe(true);
		expect(button.classList.contains('text-primary-foreground')).toBe(true);
	});

	it('checked heading uses the primary blue fill like selected tiles', () => {
		const button = render({ label: 'Deselect all', tone: 'heading', checked: true });

		expect(button.dataset.state).toBe('checked');
		expect(button.getAttribute('aria-checked')).toBe('true');
		for (const cls of ['border-primary', 'bg-primary', 'text-primary-foreground']) {
			expect(button.classList.contains(cls)).toBe(true);
		}
		expect(button.classList.contains('bg-foreground')).toBe(false);
		expect(button.querySelector('.check-path')).not.toBeNull();
	});

	it('indeterminate heading shows the normal tick disc (not blue, no dash)', () => {
		const button = render({ label: 'Select all', tone: 'heading', indeterminate: true });

		expect(button.dataset.state).toBe('indeterminate');
		expect(button.getAttribute('aria-checked')).toBe('mixed');
		expect(button.querySelector('.check-path')).not.toBeNull();
		expect(button.querySelector('.check-dash')).toBeNull();
		for (const cls of ['border-foreground', 'bg-foreground', 'text-background']) {
			expect(button.classList.contains(cls)).toBe(true);
		}
		expect(button.classList.contains('bg-primary')).toBe(false);
	});

	it('unchecked heading is a filled disc with a background-colored tick cutout', () => {
		const button = render({ label: 'Select all', tone: 'heading' });

		expect(button.dataset.state).toBe('unchecked');
		expect(button.getAttribute('aria-checked')).toBe('false');
		for (const cls of ['border-foreground', 'bg-foreground', 'text-background']) {
			expect(button.classList.contains(cls)).toBe(true);
		}
		expect(button.classList.contains('bg-neutral-700')).toBe(false);
		expect(button.classList.contains('bg-transparent')).toBe(false);
		expect(button.classList.contains('bg-primary')).toBe(false);
		expect(button.querySelector('.check-path')).not.toBeNull();
	});
});
