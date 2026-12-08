import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
	return twMerge(clsx(inputs));
}

export type WithoutChild<T> = T extends { child?: any } ? Omit<T, 'child'> : T;
export type WithoutChildren<T> = T extends { children?: any } ? Omit<T, 'children'> : T;
export type WithoutChildrenOrChild<T> = WithoutChildren<WithoutChild<T>>;
export type WithElementRef<T, U extends HTMLElement = HTMLElement> = T & {
	ref?: U | null;
};

const focusableSelector = [
	'a[href]',
	'button:not([disabled])',
	'input:not([disabled])',
	'select:not([disabled])',
	'textarea:not([disabled])',
	'[tabindex]:not([tabindex="-1"])'
].join(',');

/**
 * Keep `Tab` / `Shift+Tab` inside an open modal so focus cannot reach the page
 * behind it. Call from a window `keydown` handler while the modal is open.
 */
export function trapTab(event: KeyboardEvent, container: HTMLElement | null): void {
	if (event.key !== 'Tab' || !container) return;

	const focusable = Array.from(
		container.querySelectorAll<HTMLElement>(focusableSelector)
	).filter(
		(element) =>
			element.getClientRects().length > 0 || element === document.activeElement
	);
	if (focusable.length === 0) return;

	const first = focusable[0];
	const last = focusable[focusable.length - 1];
	const active = document.activeElement;

	if (event.shiftKey) {
		if (active === first || !container.contains(active)) {
			event.preventDefault();
			last.focus();
		}
	} else if (active === last || !container.contains(active)) {
		event.preventDefault();
		first.focus();
	}
}
