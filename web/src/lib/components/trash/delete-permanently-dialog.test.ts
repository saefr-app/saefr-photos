// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mount, tick, unmount } from 'svelte';

import Harness from './DeletePermanentlyDialog.harness.svelte';

type HarnessController = {
	open: () => void;
	confirm: () => void;
	resolve: (ok: boolean) => void;
};

let component: ReturnType<typeof mount> | null = null;
let controller: HarnessController;

beforeEach(() => {
	document.body.innerHTML = '';
	controller = {
		open: () => undefined,
		confirm: () => undefined,
		resolve: () => undefined
	};
	component = mount(Harness, {
		target: document.body,
		props: { controller }
	});
});

afterEach(() => {
	if (component) unmount(component);
	component = null;
	document.body.innerHTML = '';
});

function queryDialog(): HTMLElement | null {
	return document.querySelector<HTMLElement>('.dialog');
}

function requiredDialog(): HTMLElement {
	const dialog = queryDialog();
	if (!dialog) throw new Error('Expected the delete dialog to be open');
	return dialog;
}

function trigger(): HTMLButtonElement {
	return document.querySelector<HTMLButtonElement>('.trigger')!;
}

function actionButton(label: string): HTMLButtonElement {
	const button = Array.from(
		requiredDialog().querySelectorAll<HTMLButtonElement>('button')
	).find((candidate) => candidate.textContent?.includes(label));
	if (!button) throw new Error(`Expected a "${label}" button`);
	return button;
}

function press(key: string, shiftKey = false): KeyboardEvent {
	const event = new KeyboardEvent('keydown', {
		key,
		shiftKey,
		bubbles: true,
		cancelable: true
	});
	window.dispatchEvent(event);
	return event;
}

async function settle(): Promise<void> {
	await tick();
	await Promise.resolve();
	await tick();
}

async function openDialog(): Promise<void> {
	const opener = trigger();
	opener.focus();
	opener.click();
	await tick();
}

async function startFailedDelete(): Promise<void> {
	await openDialog();
	actionButton('Delete permanently').click();
	await tick();
	// A browser moves focus to <body> when the focused control is disabled.
	(document.activeElement as HTMLElement | null)?.blur();
	expect(document.activeElement).toBe(document.body);
	controller.resolve(false);
	await settle();
}

describe('DeletePermanentlyDialog focus and keyboard handling', () => {
	it('restores focus inside the dialog after a failed permanent delete', async () => {
		await startFailedDelete();

		expect(requiredDialog().textContent).toContain(
			'Deletion could not be confirmed'
		);
		expect(actionButton('Cancel').disabled).toBe(false);
		expect(document.activeElement).not.toBe(document.body);
		expect(requiredDialog().contains(document.activeElement)).toBe(true);
	});

	it('closes with Escape after a failed delete and returns focus to the trigger', async () => {
		await startFailedDelete();

		const event = press('Escape');
		expect(event.defaultPrevented).toBe(true);
		await tick();

		expect(queryDialog()).toBeNull();
		expect(document.activeElement).toBe(trigger());
	});

	it('traps Tab and Shift+Tab inside the dialog when focus dropped to body', async () => {
		await startFailedDelete();
		const cancel = actionButton('Cancel');
		const remove = actionButton('Delete permanently');

		(document.activeElement as HTMLElement | null)?.blur();
		expect(document.activeElement).toBe(document.body);

		const forward = press('Tab');
		expect(forward.defaultPrevented).toBe(true);
		expect(document.activeElement).toBe(cancel);
		expect(requiredDialog().contains(document.activeElement)).toBe(true);

		const backward = press('Tab', true);
		expect(backward.defaultPrevented).toBe(true);
		expect(document.activeElement).toBe(remove);

		const wrapped = press('Tab');
		expect(wrapped.defaultPrevented).toBe(true);
		expect(document.activeElement).toBe(cancel);
	});

	it('keeps Escape from dismissing the dialog while a delete is in flight', async () => {
		await openDialog();
		actionButton('Delete permanently').click();
		await tick();

		expect(actionButton('Cancel').disabled).toBe(true);
		press('Escape');
		await tick();

		expect(queryDialog()).not.toBeNull();
		expect(requiredDialog().textContent).not.toContain(
			'Deletion could not be confirmed'
		);

		controller.resolve(false);
		await settle();
	});
});
