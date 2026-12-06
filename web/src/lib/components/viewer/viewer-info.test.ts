// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, tick, unmount } from 'svelte';

import type { Asset, AssetDetail, AssetMetadata } from '#lib/api';
import { clearAssetDetailCache } from '#lib/gallery/detail-cache';
import ViewerInfoHarness from './ViewerInfo.harness.svelte';

const mocks = vi.hoisted(() => ({
	getAssetDetail: vi.fn(),
	expire: vi.fn()
}));

vi.mock('#lib/api', async (importOriginal) => {
	const actual = await importOriginal<typeof import('#lib/api')>();
	return {
		...actual,
		getAssetDetail: (...args: unknown[]) => mocks.getAssetDetail(...args)
	};
});

vi.mock('#lib/session', () => ({
	session: {
		user: { id: 'user-1', username: 'alice', role: 'user', passwordChangeRequired: false },
		expire: (...args: unknown[]) => mocks.expire(...args)
	}
}));

const ASSET_A = '11111111-1111-4111-8111-111111111111';
const ASSET_B = '22222222-2222-4222-8222-222222222222';

function makeAsset(id: string, filename = `${id}.jpg`): Asset {
	return {
		id,
		filename,
		mime_type: 'image/jpeg',
		size: 1536,
		created_at: '2026-10-01T10:00:00.000Z',
		takenAt: '2026-09-14T10:00:00.000Z',
		width: 4032,
		height: 3024
	};
}

function metadata(overrides: Partial<AssetMetadata> = {}): AssetMetadata {
	return {
		status: 'completed',
		timezoneOffset: '+02:00',
		orientation: 6,
		cameraMake: 'Canon',
		cameraModel: 'Canon EOS R6',
		lensModel: 'RF24-105mm',
		fNumber: 2.8,
		exposureTime: '1/250',
		iso: 400,
		focalLength: 35,
		flash: false,
		latitude: 19.3919,
		longitude: 72.8397,
		altitude: 87,
		extractedAt: '2026-12-05T08:30:00.000000Z',
		...overrides
	};
}

function detail(
	asset: Asset,
	overrides: Partial<AssetDetail> = {}
): AssetDetail {
	return {
		...asset,
		trashed_at: null,
		metadata: metadata(),
		...overrides
	};
}

async function settle(): Promise<void> {
	await tick();
	await Promise.resolve();
	await Promise.resolve();
	await tick();
}

let component: ReturnType<typeof mount> | null = null;

beforeEach(() => {
	document.body.innerHTML = '';
	mocks.getAssetDetail.mockReset();
	mocks.expire.mockReset();
	clearAssetDetailCache();
});

afterEach(() => {
	if (component) unmount(component);
	component = null;
	document.body.innerHTML = '';
});

describe('ViewerInfo', () => {
	it('fetches active detail on open and renders capture, file, camera, and location sections', async () => {
		const asset = makeAsset(ASSET_A, 'holiday.jpg');
		mocks.getAssetDetail.mockResolvedValue(detail(asset));

		component = mount(ViewerInfoHarness, {
			target: document.body,
			props: { controller: {}, initial: asset }
		});
		await settle();

		expect(mocks.getAssetDetail).toHaveBeenCalledTimes(1);
		const [id, signal] = mocks.getAssetDetail.mock.calls[0] as [
			string,
			AbortSignal
		];
		expect(id).toBe(ASSET_A);
		expect(signal).toBeInstanceOf(AbortSignal);

		const text = document.body.textContent ?? '';
		expect(text).toContain('Captured');
		expect(text).toContain('(UTC+02:00)');
		expect(text).toContain('4032 × 3024');
		expect(text).toContain('12.2 MP');
		expect(text).toContain('1.5 KB');
		expect(text).toContain('Canon EOS R6');
		expect(text).not.toContain('Canon Canon');
		expect(text).toContain('RF24-105mm');
		expect(text).toContain('f/2.8');
		expect(text).toContain('1/250 s');
		expect(text).toContain('ISO 400');
		expect(text).toContain('35 mm');
		expect(text).toContain('No flash');
		expect(text).toContain('19.3919° N, 72.8397° E');
		expect(text).toContain('87 m');
		expect(text).not.toContain('Moved to Trash');
	});

	it('fetches detail for a trashed asset and shows the Trash timestamp', async () => {
		const asset = makeAsset(ASSET_A, 'trashed.jpg');
		mocks.getAssetDetail.mockResolvedValue(
			detail(asset, { trashed_at: '2026-10-05T10:00:00.000Z' })
		);

		component = mount(ViewerInfoHarness, {
			target: document.body,
			props: { controller: {}, initial: asset, mode: 'trash' }
		});
		await settle();

		expect(mocks.getAssetDetail).toHaveBeenCalledWith(
			ASSET_A,
			expect.any(AbortSignal)
		);
		const text = document.body.textContent ?? '';
		expect(text).toContain('Moved to Trash');
		expect(text).toContain('Canon EOS R6');
	});

	it('shows a subtle pending note and never pins a pending detail in the cache', async () => {
		const asset = makeAsset(ASSET_A);
		mocks.getAssetDetail.mockResolvedValue(
			detail(asset, { metadata: metadata({ status: 'pending' }) })
		);

		component = mount(ViewerInfoHarness, {
			target: document.body,
			props: { controller: {}, initial: asset }
		});
		await settle();
		expect(document.body.textContent).toContain('still being extracted');

		unmount(component);
		component = mount(ViewerInfoHarness, {
			target: document.body,
			props: { controller: {}, initial: asset }
		});
		await settle();

		expect(mocks.getAssetDetail).toHaveBeenCalledTimes(2);
	});

	it('reuses a completed detail for the rest of the viewer session', async () => {
		const asset = makeAsset(ASSET_A);
		mocks.getAssetDetail.mockResolvedValue(detail(asset));

		component = mount(ViewerInfoHarness, {
			target: document.body,
			props: { controller: {}, initial: asset }
		});
		await settle();
		unmount(component);
		component = mount(ViewerInfoHarness, {
			target: document.body,
			props: { controller: {}, initial: asset }
		});
		await settle();

		expect(mocks.getAssetDetail).toHaveBeenCalledTimes(1);
		expect(document.body.textContent).toContain('Canon EOS R6');
	});

	it('falls back cleanly for failed, null, and rejected details without raw errors', async () => {
		const asset = makeAsset(ASSET_A);

		mocks.getAssetDetail.mockResolvedValueOnce(
			detail(asset, {
				metadata: metadata({ status: 'failed', cameraMake: null, cameraModel: null })
			})
		);
		component = mount(ViewerInfoHarness, {
			target: document.body,
			props: { controller: {}, initial: asset }
		});
		await settle();
		expect(document.body.textContent).toContain('could not be extracted');
		unmount(component);
		clearAssetDetailCache();

		mocks.getAssetDetail.mockResolvedValueOnce(
			detail(asset, { metadata: null })
		);
		component = mount(ViewerInfoHarness, {
			target: document.body,
			props: { controller: {}, initial: asset }
		});
		await settle();
		expect(document.body.textContent).toContain(
			'No camera or location details were found'
		);
		unmount(component);
		clearAssetDetailCache();

		mocks.getAssetDetail.mockRejectedValueOnce(
			new Error('internal_error_code_500')
		);
		component = mount(ViewerInfoHarness, {
			target: document.body,
			props: { controller: {}, initial: asset }
		});
		await settle();
		const text = document.body.textContent ?? '';
		expect(text).toContain('Photo details could not be loaded.');
		expect(text).not.toContain('internal_error_code_500');
	});

	it('does not let a superseded response overwrite the current asset panel', async () => {
		const assetA = makeAsset(ASSET_A, 'slow.jpg');
		const assetB = makeAsset(ASSET_B, 'fast.jpg');
		const deferredA: { resolve?: (value: AssetDetail) => void } = {};

		mocks.getAssetDetail.mockImplementation((id: string) => {
			if (id === ASSET_A) {
				return new Promise((resolve) => {
					deferredA.resolve = resolve;
				});
			}
			return Promise.resolve(
				detail(assetB, {
					metadata: metadata({
						cameraMake: 'Apple',
						cameraModel: 'iPhone 17',
						lensModel: 'Main Camera'
					})
				})
			);
		});

		const controller: { setAsset?: (next: Asset) => void } = {};
		component = mount(ViewerInfoHarness, {
			target: document.body,
			props: { controller, initial: assetA }
		});
		await settle();
		expect(mocks.getAssetDetail).toHaveBeenCalledTimes(1);

		controller.setAsset?.(assetB);
		await settle();
		expect(document.body.textContent).toContain('Apple iPhone 17');
		expect(document.body.textContent).not.toContain('Canon EOS R6');

		const firstSignal = mocks.getAssetDetail.mock.calls[0][1] as AbortSignal;
		expect(firstSignal.aborted).toBe(true);

		deferredA.resolve?.(detail(assetA));
		await settle();

		expect(document.body.textContent).toContain('Apple iPhone 17');
		expect(document.body.textContent).not.toContain('Canon EOS R6');
	});

	it('copies the formatted coordinates without any network request', async () => {
		const asset = makeAsset(ASSET_A);
		mocks.getAssetDetail.mockResolvedValue(detail(asset));
		const writeText = vi.fn().mockResolvedValue(undefined);
		Object.defineProperty(navigator, 'clipboard', {
			configurable: true,
			value: { writeText }
		});

		component = mount(ViewerInfoHarness, {
			target: document.body,
			props: { controller: {}, initial: asset }
		});
		await settle();

		document
			.querySelector<HTMLButtonElement>('button[aria-label="Copy coordinates"]')!
			.click();
		await settle();

		expect(writeText).toHaveBeenCalledWith('19.3919° N, 72.8397° E');
		expect(document.body.textContent).toContain('Copied');
	});
});
