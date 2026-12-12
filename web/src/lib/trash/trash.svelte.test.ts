import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { TrashPage, TrashPageItem } from '#lib/api';

const mocks = vi.hoisted(() => ({
	listTrash: vi.fn(),
	expire: vi.fn(),
	session: { user: null as { id: string } | null }
}));

vi.mock('#lib/session', () => ({
	session: {
		get user() {
			return mocks.session.user;
		},
		expire: (...args: unknown[]) => mocks.expire(...args)
	}
}));

vi.mock('#lib/api', async (importOriginal) => {
	const actual = await importOriginal<typeof import('#lib/api')>();
	return {
		...actual,
		listTrash: (...args: unknown[]) => mocks.listTrash(...args)
	};
});

import { trash } from './trash.svelte';

function trashItem(id: string): TrashPageItem {
	return {
		id,
		filename: `${id}.jpg`,
		mime_type: 'image/jpeg',
		size: 1024,
		created_at: '2026-10-01T10:00:00.000Z',
		takenAt: null,
		width: 4000,
		height: 3000,
		lifecycle_version: '1',
		trashed_at: '2026-10-02T10:00:00.000Z'
	};
}

function page(
	items: TrashPageItem[],
	total: number,
	next: string | null = null
): TrashPage {
	return { items, total, next_cursor: next };
}

let ownerSequence = 0;

beforeEach(() => {
	ownerSequence += 1;
	// A fresh owner id forces the module-level cache to reset between tests.
	mocks.session.user = { id: `owner-${ownerSequence}` };
	mocks.listTrash.mockReset();
	mocks.expire.mockReset();
});

afterEach(() => {
	vi.restoreAllMocks();
});

describe('Trash item removal', () => {
	it('drops a restored or deleted row and decrements the server total', async () => {
		mocks.listTrash.mockResolvedValueOnce(
			page([trashItem('a'), trashItem('b')], 2)
		);
		await trash.loadFirstPage();

		trash.removeItem('a');

		expect(trash.items.map((item) => item.id)).toEqual(['b']);
		expect(trash.total).toBe(1);
	});

	it('is idempotent when the same row is removed twice', async () => {
		mocks.listTrash.mockResolvedValueOnce(page([trashItem('a')], 1));
		await trash.loadFirstPage();

		trash.removeItem('a');
		trash.removeItem('a');

		expect(trash.items).toEqual([]);
		expect(trash.total).toBe(0);
	});

	it('never reports a negative total', async () => {
		mocks.listTrash.mockResolvedValueOnce(page([trashItem('a')], 0));
		await trash.loadFirstPage();

		trash.removeItem('a');

		expect(trash.total).toBe(0);
	});
});
