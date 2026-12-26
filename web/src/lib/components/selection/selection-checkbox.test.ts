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
			'shadow-[0_1px_4px_oklch(0_0_0/0.3)]',
			'hover:border-transparent',
			'hover:bg-white',
			'hover:text-black',
			'hover:shadow-[0_2px_8px_oklch(0_0_0/0.35)]'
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
			'border-white/55',
			'bg-black/25',
			'text-transparent',
			'group-hover:border-white',
			'group-hover:bg-white',
			'group-hover:text-black'
		]) {
			expect(button.classList.contains(cls)).toBe(true);
		}
		expect(button.classList.contains('bg-white')).toBe(false);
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

	it('checked heading uses inverted foreground/background tokens', () => {
		const button = render({ label: 'Deselect all', tone: 'heading', checked: true });

		expect(button.dataset.state).toBe('checked');
		expect(button.getAttribute('aria-checked')).toBe('true');
		for (const cls of ['border-foreground', 'bg-foreground', 'text-background']) {
			expect(button.classList.contains(cls)).toBe(true);
		}
		expect(button.classList.contains('bg-primary')).toBe(false);
		expect(button.classList.contains('text-primary-foreground')).toBe(false);
		expect(button.querySelector('.check-path')).not.toBeNull();
	});

	it('indeterminate heading shows a dash with the same inverted fill and mixed ARIA', () => {
		const button = render({ label: 'Select all', tone: 'heading', indeterminate: true });

		expect(button.dataset.state).toBe('indeterminate');
		expect(button.getAttribute('aria-checked')).toBe('mixed');
		expect(button.querySelector('.check-dash')).not.toBeNull();
		expect(button.querySelector('.check-path')).toBeNull();
		for (const cls of ['border-foreground', 'bg-foreground', 'text-background']) {
			expect(button.classList.contains(cls)).toBe(true);
		}
		expect(button.classList.contains('bg-primary')).toBe(false);
	});

	it('unchecked heading is an empty hollow ring with no resting tick', () => {
		const button = render({ label: 'Select all', tone: 'heading' });

		expect(button.dataset.state).toBe('unchecked');
		expect(button.getAttribute('aria-checked')).toBe('false');
		for (const cls of [
			'border-muted-foreground/50',
			'bg-transparent',
			'text-transparent',
			'hover:border-foreground',
			'hover:text-foreground/45'
		]) {
			expect(button.classList.contains(cls)).toBe(true);
		}
		expect(button.classList.contains('bg-background/80')).toBe(false);
		expect(button.classList.contains('text-muted-foreground')).toBe(false);
	});
});
