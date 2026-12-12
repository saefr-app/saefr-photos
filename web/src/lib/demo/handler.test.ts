// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type {
	Asset,
	AssetDetail,
	AssetPage,
	DeletionReceipt,
	LifecycleTransition,
	MeResponse,
	TrashPage
} from '#lib/api/types';
import { ApiRequestError } from '#lib/api/errors';
import {
	handleRequestBlob,
	handleRequestDetailed,
	handleRequestForm
} from './handler';
import { ensureDemoReady, resetDemoStore } from './store';
import { getDemoMediaUrl } from './media-registry';

const UUID_V4 =
	/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function etag(id: string, version: string): string {
	return `"asset-lifecycle:${id}:${version}"`;
}

async function statusOf(promise: Promise<unknown>): Promise<number> {
	try {
		await promise;
		return 200;
	} catch (error) {
		if (error instanceof ApiRequestError) return error.status;
		throw error;
	}
}

/** Minimal PNG header carrying real IHDR dimensions (640x480). */
function pngFile(name = 'upload-test.png'): File {
	const bytes = new Uint8Array(33);
	bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
	const view = new DataView(bytes.buffer);
	view.setUint32(8, 13);
	bytes.set([0x49, 0x48, 0x44, 0x52], 12); // IHDR
	view.setUint32(16, 640);
	view.setUint32(20, 480);
	bytes[24] = 8;
	bytes[25] = 2;
	return new File([bytes], name, { type: 'image/png' });
}

beforeEach(async () => {
	// jsdom lacks object URLs; grant the minimum the registry needs.
	try {
		if (typeof URL.createObjectURL !== 'function') {
			Object.defineProperty(URL, 'createObjectURL', {
				configurable: true,
				value: () => 'blob:demo-test-url'
			});
		}
		if (typeof URL.revokeObjectURL !== 'function') {
			Object.defineProperty(URL, 'revokeObjectURL', {
				configurable: true,
				value: () => {}
			});
		}
	} catch {
		// If the environment refuses, uploads still persist via byte parsing.
	}
	await resetDemoStore();
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('seeded demo library', () => {
	it('loads 18 active + 2 trashed photos with valid UUIDs', async () => {
		await ensureDemoReady();
		const active = await handleRequestDetailed<AssetPage>(
			'/api/v1/assets?limit=50'
		);
		expect(active.status).toBe(200);
		expect(active.data.total).toBe(18);
		expect(active.data.items).toHaveLength(18);
		for (const item of active.data.items) {
			expect(item.id).toMatch(UUID_V4);
			expect(item.lifecycle_version).toBe('1');
			expect(item.width).toBeGreaterThan(0);
			expect(item.height).toBeGreaterThan(0);
			expect(item.takenAt).not.toBeNull();
		}

		const trash = await handleRequestDetailed<TrashPage>(
			'/api/v1/assets/trash?limit=50'
		);
		expect(trash.data.total).toBe(2);
		expect(trash.data.items).toHaveLength(2);
		for (const item of trash.data.items) {
			expect(item.id).toMatch(UUID_V4);
			expect(item.trashed_at).toBeTruthy();
		}
	});

	it('returns strong ETags on asset detail and populates the media registry', async () => {
		const page = (
			await handleRequestDetailed<AssetPage>('/api/v1/assets?limit=1')
		).data;
		const first = page.items[0];
		expect(first).toBeDefined();
		const detail = await handleRequestDetailed<AssetDetail>(
			`/api/v1/assets/${first!.id}`
		);
		expect(detail.etag).toBe(etag(first!.id, '1'));
		expect(detail.data.metadata?.status).toBe('completed');
		expect(getDemoMediaUrl(first!.id, 'thumb')).toBeTruthy();
		expect(getDemoMediaUrl(first!.id, 'original')).toBeTruthy();
	});

	it('starts signed in as the demo admin and honours logout/login', async () => {
		const me = await handleRequestDetailed<MeResponse>('/api/v1/me');
		expect(me.data.username).toBe('demo');
		expect(me.data.role).toBe('admin');
		expect(me.data.assetsAvailable).toBe(true);
		expect(me.data.csrfToken).toBeTruthy();

		await handleRequestDetailed('/api/v1/auth/logout', { method: 'POST' });
		expect(
			await statusOf(handleRequestDetailed<MeResponse>('/api/v1/me'))
		).toBe(401);

		// Only demo/demo authenticates; other inputs get a standard 401 and
		// the session stays signed out.
		for (const body of [
			{ username: 'demo', password: 'wrong' },
			{ username: 'someone', password: 'demo' },
			{ username: 'someone', password: 'whatever' },
			{ username: '', password: '' }
		]) {
			expect(
				await statusOf(
					handleRequestDetailed('/api/v1/auth/login', {
						method: 'POST',
						body,
						csrf: false
					})
				)
			).toBe(401);
			expect(
				await statusOf(handleRequestDetailed<MeResponse>('/api/v1/me'))
			).toBe(401);
		}

		const login = await handleRequestDetailed('/api/v1/auth/login', {
			method: 'POST',
			body: { username: 'demo', password: 'demo' },
			csrf: false
		});
		expect(login.status).toBe(200);
		expect(
			await statusOf(handleRequestDetailed<MeResponse>('/api/v1/me'))
		).toBe(200);
	});
});

describe('trash / restore / permanent delete lifecycle', () => {
	it('verifies If-Match (428 missing, 412 stale) and bumps versions', async () => {
		const page = (
			await handleRequestDetailed<AssetPage>('/api/v1/assets?limit=1')
		).data;
		const item = page.items[0]!;
		const id = item.id;

		expect(
			await statusOf(
				handleRequestDetailed(`/api/v1/assets/${id}/trash`, {
					method: 'POST'
				})
			)
		).toBe(428);

		expect(
			await statusOf(
				handleRequestDetailed(`/api/v1/assets/${id}/trash`, {
					method: 'POST',
					headers: { 'If-Match': etag(id, '99') }
				})
			)
		).toBe(412);

		const trashed = await handleRequestDetailed<LifecycleTransition>(
			`/api/v1/assets/${id}/trash`,
			{ method: 'POST', headers: { 'If-Match': etag(id, '1') } }
		);
		expect(trashed.data.state).toBe('trashed');
		expect(trashed.data.lifecycle_version).toBe('2');
		expect(trashed.etag).toBe(etag(id, '2'));

		// Stale v1 etag can no longer restore.
		expect(
			await statusOf(
				handleRequestDetailed(`/api/v1/assets/${id}/restore`, {
					method: 'POST',
					headers: { 'If-Match': etag(id, '1') }
				})
			)
		).toBe(412);

		const restored = await handleRequestDetailed<LifecycleTransition>(
			`/api/v1/assets/${id}/restore`,
			{ method: 'POST', headers: { 'If-Match': etag(id, '2') } }
		);
		expect(restored.data.state).toBe('active');
		expect(restored.data.lifecycle_version).toBe('3');
	});

	it('permanently deletes a trashed asset and records a completed receipt', async () => {
		const trash = (
			await handleRequestDetailed<TrashPage>('/api/v1/assets/trash?limit=1')
		).data;
		const item = trash.items[0]!;
		const deleted = await handleRequestDetailed<DeletionReceipt>(
			`/api/v1/assets/${item.id}`,
			{
				method: 'DELETE',
				headers: { 'If-Match': etag(item.id, item.lifecycle_version) }
			}
		);
		expect(deleted.data.status).toBe('completed');
		expect(deleted.data.asset_id).toBe(item.id);

		expect(
			await statusOf(
				handleRequestDetailed<AssetDetail>(`/api/v1/assets/${item.id}`)
			)
		).toBe(404);

		const receipt = await handleRequestDetailed<DeletionReceipt>(
			`/api/v1/assets/deletions/${item.id}`
		);
		expect(receipt.data.status).toBe('completed');

		const retry = await handleRequestDetailed<DeletionReceipt>(
			`/api/v1/assets/deletions/${item.id}/retry`,
			{ method: 'POST' }
		);
		expect(retry.data.status).toBe('completed');
	});
});

describe('upload', () => {
	it('persists a new asset with real dimensions and serves its bytes back', async () => {
		const form = new FormData();
		form.append('file', pngFile());
		const asset = await handleRequestForm<Asset>(
			'/api/v1/assets/upload',
			form
		);
		expect(asset.id).toMatch(UUID_V4);
		expect(asset.mime_type).toBe('image/png');
		expect(asset.width).toBe(640);
		expect(asset.height).toBe(480);
		expect(asset.filename).toBe('upload-test.png');

		const page = (
			await handleRequestDetailed<AssetPage>('/api/v1/assets?limit=50')
		).data;
		expect(page.total).toBe(19);
		expect(page.items.some((i) => i.id === asset.id)).toBe(true);

		const blob = await handleRequestBlob(
			`/api/v1/assets/${asset.id}/original`
		);
		expect(blob.size).toBeGreaterThan(0);
		expect(blob.type).toBe('image/png');
	});

	it('rejects unsupported file types', async () => {
		const form = new FormData();
		form.append(
			'file',
			new File(['hello'], 'notes.txt', { type: 'text/plain' })
		);
		expect(
			await statusOf(handleRequestForm('/api/v1/assets/upload', form))
		).toBe(415);
	});
});

describe('resetDemoStore', () => {
	it('restores the initial seeded state after mutations', async () => {
		const page = (
			await handleRequestDetailed<AssetPage>('/api/v1/assets?limit=1')
		).data;
		const item = page.items[0]!;
		await handleRequestDetailed(`/api/v1/assets/${item.id}/trash`, {
			method: 'POST',
			headers: { 'If-Match': etag(item.id, '1') }
		});
		const form = new FormData();
		form.append('file', pngFile());
		await handleRequestForm('/api/v1/assets/upload', form);
		await handleRequestDetailed('/api/v1/auth/logout', { method: 'POST' });

		await resetDemoStore();

		// A fresh page session (simulated by the store reset) starts signed in.
		expect(
			await statusOf(handleRequestDetailed<MeResponse>('/api/v1/me'))
		).toBe(200);

		const after = await handleRequestDetailed<AssetPage>(
			'/api/v1/assets?limit=50'
		);
		expect(after.data.total).toBe(18);
		expect(after.data.items.every((i) => i.lifecycle_version === '1')).toBe(
			true
		);
		const trash = await handleRequestDetailed<TrashPage>(
			'/api/v1/assets/trash?limit=50'
		);
		expect(trash.data.total).toBe(2);
	});
});
