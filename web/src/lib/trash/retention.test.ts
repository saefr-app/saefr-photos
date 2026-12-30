import { describe, expect, it } from 'vitest';

import { DAY_MS, trashRetentionDisplay } from './retention';

const NOW = Date.parse('2026-12-30T12:00:00.000Z');

describe('Trash retention display', () => {
	it('rounds remaining days up and reports the expiry date', () => {
		const trashedAt = new Date(NOW - 5 * DAY_MS).toISOString();
		const display = trashRetentionDisplay(trashedAt, 30, NOW);
		expect(display.disabled).toBe(false);
		expect(display.remainingDays).toBe(25);
		expect(display.label).toBe('25 days left');
		expect(display.expiresAt).toBe(
			new Date(NOW + 25 * DAY_MS).toISOString()
		);
		expect(display.detail).toContain('Automatically deletes on');
	});

	it('uses singular and due-today labels', () => {
		const oneDay = new Date(NOW - 29 * DAY_MS).toISOString();
		expect(trashRetentionDisplay(oneDay, 30, NOW).label).toBe('1 day left');
		const due = new Date(NOW - 30 * DAY_MS - 1).toISOString();
		const overdue = trashRetentionDisplay(due, 30, NOW);
		expect(overdue.remainingDays).toBe(0);
		expect(overdue.label).toBe('Deletes today');
		expect(overdue.detail).toBe('Scheduled for automatic deletion today.');
	});

	it('reports disabled retention without a countdown', () => {
		const display = trashRetentionDisplay(
			new Date(NOW - 100 * DAY_MS).toISOString(),
			0,
			NOW
		);
		expect(display).toMatchObject({
			disabled: true,
			remainingDays: null,
			expiresAt: null,
			label: 'Auto-delete off'
		});
	});

	it('degrades safely for invalid Trash timestamps', () => {
		expect(trashRetentionDisplay('not-a-date', 30, NOW)).toMatchObject({
			disabled: true,
			remainingDays: null,
			label: 'Auto-delete off'
		});
	});
});
