// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type {
	Asset,
	AssetDetail,
	AssetPage,
	DeletionReceipt,
	LifecycleTransition,
	MeResponse,
	TrashPage,
	TrashRetentionSettings
} from '#lib/api/types';
import { ApiRequestError } from '#lib/api/errors';
import {
	handleRequestBlob,
	handleRequestDetailed,
	handleRequestForm
} from './handler';
import { ensureDemoReady, resetDemoStore } from './store';
import { getDemoMediaUrl } from './media-registry';
import { hexToDemoUuid, normalizeManifest } from './seed';
import { DEMO_MEDIA_BASE_URL } from './config';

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

const GENERATED_AT = '2026-12-08T07:23:12.713Z';

/** Small offline fixture mirroring Poorva's R2 manifest schema. */
const MANIFEST_FIXTURE = {
	version: 1,
	generatedAt: GENERATED_AT,
	counts: { photos: 4, trash: 2 },
	photos: [
		{
			id: 'eea52919b7bf40fc',
			original_filename: 'IMG_20261204_131126133.jpg',
			mime_type: 'image/webp',
			size_bytes: 3401800,
			created_at: '2026-12-04T07:41:26.000Z',
			takenAt: '2026-12-04T07:41:26.000Z',
			width: 1350,
			height: 1800,
			trashed_at: null,
			thumbUrl: 'thumbs/eea52919b7bf40fc.webp',
			displayUrl: 'display/eea52919b7bf40fc.webp',
			metadata: {
				cameraMake: 'Nothing',
				cameraModel: 'CMF by Nothing Phone 2 Pro',
				lensModel: null,
				fNumber: 1.85,
				exposureTime: '1/200',
				iso: 100,
				focalLength: 5.960000038146973,
				latitude: null,
				longitude: null
			}
		},
		{
			id: '0123456789abcdef',
			original_filename: 'IMG_zero.jpg',
			mime_type: 'image/webp',
			size_bytes: 1111,
			created_at: '2026-12-03T07:41:26.000Z',
			takenAt: '2026-12-03T07:41:26.000Z',
			width: 100,
			height: 100,
			trashed_at: null,
			thumbUrl: 'thumbs/0123456789abcdef.webp',
			displayUrl: 'display/0123456789abcdef.webp',
			metadata: {
				cameraMake: 'Nothing',
				cameraModel: 'A063',
				lensModel: null,
				fNumber: 1.88,
				exposureTime: '0/0',
				iso: 100,
				focalLength: 5.59,
				latitude: null,
				longitude: null
			}
		},
		{
			id: 'fedcba9876543210',
			original_filename: 'IMG_zero1000.jpg',
			mime_type: 'image/webp',
			size_bytes: 2222,
			created_at: '2026-12-02T07:41:26.000Z',
			takenAt: '2026-12-02T07:41:26.000Z',
			width: 200,
			height: 150,
			trashed_at: null,
			thumbUrl: 'thumbs/fedcba9876543210.webp',
			displayUrl: 'display/fedcba9876543210.webp',
			metadata: {
				cameraMake: 'Nothing',
				cameraModel: 'A063',
				lensModel: null,
				fNumber: 1.88,
				exposureTime: '0/1000',
				iso: 100,
				focalLength: 5.59,
				latitude: null,
				longitude: null
			}
		},
		{
			id: '1111222233334444',
			original_filename: 'IMG_zero10000.jpg',
			mime_type: 'image/webp',
			size_bytes: 3333,
			created_at: '2026-12-01T07:41:26.000Z',
			takenAt: '2026-12-01T07:41:26.000Z',
			width: 300,
			height: 200,
			trashed_at: null,
			thumbUrl: 'thumbs/1111222233334444.webp',
			displayUrl: 'display/1111222233334444.webp',
			metadata: {
				cameraMake: null,
				cameraModel: null,
				lensModel: null,
				fNumber: null,
				exposureTime: '0/10000',
				iso: null,
				focalLength: null,
				latitude: null,
				longitude: null
			}
		}
	],
	trash: [
		{
			id: 'aaaaaaaabbbbbbbb',
			original_filename: 'trashed-a.jpg',
			mime_type: 'image/webp',
			size_bytes: 4444,
			created_at: '2026-11-01T07:41:26.000Z',
			takenAt: '2026-11-01T07:41:26.000Z',
			width: 400,
			height: 300,
			trashed_at: '2026-12-08T03:22:43.015Z',
			thumbUrl: 'thumbs/aaaaaaaabbbbbbbb.webp',
			displayUrl: 'display/aaaaaaaabbbbbbbb.webp',
			metadata: {
				cameraMake: 'Nothing',
				cameraModel: 'A001',
				lensModel: null,
				fNumber: null,
				exposureTime: '1/100',
				iso: 50,
				focalLength: 3.5,
				latitude: null,
				longitude: null
			}
		},
		{
			id: 'cccccccddddddddd',
			original_filename: 'trashed-b.jpg',
			mime_type: 'image/webp',
			size_bytes: 5555,
			created_at: '2026-10-01T07:41:26.000Z',
			takenAt: '2026-10-01T07:41:26.000Z',
			width: 500,
			height: 400,
			trashed_at: '2026-12-07T03:22:43.015Z',
			thumbUrl: 'thumbs/cccccccddddddddd.webp',
			displayUrl: 'display/cccccccddddddddd.webp',
			metadata: {
				cameraMake: 'Samsung',
				cameraModel: 'Galaxy',
				lensModel: null,
				fNumber: 2.0,
				exposureTime: '1/50',
				iso: 200,
				focalLength: 4.2,
				latitude: null,
				longitude: null
			}
		}
	]
};

function stubManifestFetch() {
	const fetchMock = vi.fn(async (input: unknown) => {
		const url = String(input);
		if (url.endsWith('/manifest.json')) {
			return {
				ok: true,
				status: 200,
				json: async () => MANIFEST_FIXTURE,
				blob: async () => new Blob(['manifest'], { type: 'application/json' })
			} as Response;
		}
		if (url.includes('demo-media') || url.startsWith('http')) {
			return {
				ok: true,
				status: 200,
				blob: async () => new Blob(['img'], { type: 'image/webp' }),
				json: async () => ({})
			} as Response;
		}
		throw new Error(`Unexpected fetch in demo test: ${url}`);
	});
	vi.stubGlobal('fetch', fetchMock);
	return fetchMock;
}

beforeEach(async () => {
	stubManifestFetch();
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
	it('loads 4 active + 2 trashed photos with valid UUIDs', async () => {
		await ensureDemoReady();
		const active = await handleRequestDetailed<AssetPage>(
			'/api/v1/assets?limit=50'
		);
		expect(active.status).toBe(200);
		expect(active.data.total).toBe(4);
		expect(active.data.items).toHaveLength(4);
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

	it('maps 16-char hex ids deterministically to UUID v4 and registers R2 urls', async () => {
		expect(hexToDemoUuid('eea52919b7bf40fc')).toBe(
			'eea52919-b7bf-4000-8000-0000000040fc'
		);
		await ensureDemoReady();
		const page = (
			await handleRequestDetailed<AssetPage>('/api/v1/assets?limit=50')
		).data;
		const item = page.items.find(
			(i) => i.id === 'eea52919-b7bf-4000-8000-0000000040fc'
		);
		expect(item).toBeDefined();
		expect(item!.id).toMatch(UUID_V4);
		expect(getDemoMediaUrl(item!.id, 'thumb')).toBe(
			`${DEMO_MEDIA_BASE_URL.replace(/\/+$/, '')}/thumbs/eea52919b7bf40fc.webp`
		);
		expect(getDemoMediaUrl(item!.id, 'original')).toBe(
			`${DEMO_MEDIA_BASE_URL.replace(/\/+$/, '')}/display/eea52919b7bf40fc.webp`
		);
		// Seeded download goes through the registered R2 originalUrl.
		const blob = await handleRequestBlob(
			`/api/v1/assets/${item!.id}/original`
		);
		expect(blob.size).toBeGreaterThan(0);
	});

	it('normalizes EXIF: zero-numerator exposures to null and focal noise to 2dp', async () => {
		const normalized = normalizeManifest(MANIFEST_FIXTURE);
		const byId = new Map(normalized.map((p) => [p.id, p]));
		const noisy = byId.get('eea52919-b7bf-4000-8000-0000000040fc');
		expect(noisy?.metadata.focalLength).toBe(5.96);
		expect(noisy?.metadata.exposureTime).toBe('1/200');
		expect(noisy?.metadata.status).toBe('completed');
		expect(noisy?.metadata.timezoneOffset).toBeNull();
		expect(noisy?.metadata.orientation).toBeNull();
		expect(noisy?.metadata.flash).toBeNull();
		expect(noisy?.metadata.altitude).toBeNull();
		expect(noisy?.metadata.extractedAt).toBe(GENERATED_AT);
		expect(byId.get(hexToDemoUuid('0123456789abcdef'))?.metadata.exposureTime).toBeNull();
		expect(byId.get(hexToDemoUuid('fedcba9876543210'))?.metadata.exposureTime).toBeNull();
		expect(byId.get(hexToDemoUuid('1111222233334444'))?.metadata.exposureTime).toBeNull();

		// Also surfaced verbatim through the detail wire shape.
		const detail = await handleRequestDetailed<AssetDetail>(
			`/api/v1/assets/${hexToDemoUuid('0123456789abcdef')}`
		);
		expect(detail.data.metadata?.exposureTime).toBeNull();
		expect(detail.data.metadata?.extractedAt).toBe(GENERATED_AT);
	});

	it('paginates with limit/cursor across the active library', async () => {
		const first = (
			await handleRequestDetailed<AssetPage>('/api/v1/assets?limit=2')
		).data;
		expect(first.total).toBe(4);
		expect(first.items).toHaveLength(2);
		expect(first.next_cursor).toBeTruthy();
		const second = (
			await handleRequestDetailed<AssetPage>(
				`/api/v1/assets?limit=2&cursor=${encodeURIComponent(first.next_cursor!)}`
			)
		).data;
		expect(second.items).toHaveLength(2);
		expect(second.next_cursor).toBeNull();
		const ids = [...first.items, ...second.items].map((i) => i.id);
		expect(new Set(ids).size).toBe(4);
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

	it('exposes Trash retention defaults and persists account overrides', async () => {
		const me = await handleRequestDetailed<MeResponse>('/api/v1/me');
		expect(me.data).toMatchObject({
			trashRetentionDays: 30,
			trashRetentionDefaultDays: 30,
			trashRetentionOverrideDays: null
		});

		const updated = await handleRequestDetailed<TrashRetentionSettings>(
			'/api/v1/me',
			{ method: 'PATCH', body: { trashRetentionDays: 14 } }
		);
		expect(updated.data).toEqual({
			trashRetentionDays: 14,
			trashRetentionDefaultDays: 30,
			trashRetentionOverrideDays: 14
		});
		expect(
			(await handleRequestDetailed<MeResponse>('/api/v1/me')).data
		).toMatchObject({ trashRetentionDays: 14, trashRetentionOverrideDays: 14 });

		const disabled = await handleRequestDetailed<TrashRetentionSettings>(
			'/api/v1/me',
			{ method: 'PATCH', body: { trashRetentionDays: 0 } }
		);
		expect(disabled.data.trashRetentionDays).toBe(0);

		const inherited = await handleRequestDetailed<TrashRetentionSettings>(
			'/api/v1/me',
			{ method: 'PATCH', body: { trashRetentionDays: null } }
		);
		expect(inherited.data).toEqual({
			trashRetentionDays: 30,
			trashRetentionDefaultDays: 30,
			trashRetentionOverrideDays: null
		});

		for (const body of [
			{},
			{ trashRetentionDays: 14, extra: true },
			{ trashRetentionDays: -1 },
			{ trashRetentionDays: 3651 },
			{ trashRetentionDays: 1.5 },
			{ trashRetentionDays: '30' },
			{ trashRetentionDays: true }
		]) {
			expect(
				await statusOf(
					handleRequestDetailed('/api/v1/me', {
						method: 'PATCH',
						body
					})
				)
			).toBe(400);
		}

		await handleRequestDetailed('/api/v1/auth/logout', { method: 'POST' });
		expect(
			await statusOf(
				handleRequestDetailed('/api/v1/me', {
					method: 'PATCH',
					body: { trashRetentionDays: 7 }
				})
			)
		).toBe(401);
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
		expect(page.total).toBe(5);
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
		expect(after.data.total).toBe(4);
		expect(after.data.items.every((i) => i.lifecycle_version === '1')).toBe(
			true
		);
		const trash = await handleRequestDetailed<TrashPage>(
			'/api/v1/assets/trash?limit=50'
		);
		expect(trash.data.total).toBe(2);
	});
});
