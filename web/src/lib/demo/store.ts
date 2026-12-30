import type {
	AdminUser,
	AssetMetadata,
	AssetMimeType,
	DeletionReceipt,
	SessionInfo
} from '#lib/api/types';
import {
	fetchDemoSeedPhotos,
	SEED_SESSIONS,
	SEED_USERS,
	type SeedPhoto
} from './seed';
import {
	clearDemoMedia,
	registerDemoMedia,
	unregisterDemoMedia
} from './media-registry';

/**
 * Pure in-memory demo store. All demo state (assets, uploaded blobs,
 * deletion receipts, mock users/sessions, and sign-in status) lives only
 * in module memory for the current page session: a full browser reload
 * re-seeds the initial signed-in state, while SPA navigation preserves
 * mutations. Nothing is written to IndexedDB or Web Storage.
 */
export const DEMO_OWNER_ID = '00000000-0000-4000-8000-000000000001';
export const DEMO_CSRF_TOKEN = 'demo-csrf-token';
export const DEMO_SESSION_ID = 'demo-session-current';
export const DEMO_TRASH_RETENTION_DEFAULT_DAYS = 30;

export interface DemoAssetRecord {
	id: string;
	filename: string;
	mime_type: AssetMimeType;
	size: number;
	created_at: string;
	takenAt: string | null;
	width: number | null;
	height: number | null;
	trashed_at: string | null;
	lifecycle_version: string;
	isSeeded: boolean;
	seedKey?: string;
	metadata: AssetMetadata | null;
}

export interface DemoBlobRecord {
	id: string;
	thumbBlob: Blob;
	originalBlob: Blob;
}

const seedByKey = new Map<string, SeedPhoto>();
let seedPhotosCache: SeedPhoto[] | null = null;
let seedingPromise: Promise<SeedPhoto[]> | null = null;

const assets = new Map<string, DemoAssetRecord>();
const blobs = new Map<string, DemoBlobRecord>();
const deletions = new Map<string, DeletionReceipt>();
const users = new Map<string, AdminUser>();
let sessions: SessionInfo[] = [];
let signedIn = true;
let seeded = false;
let trashRetentionOverrideDays: number | null = null;

export function getDemoSeedPhoto(seedKey: string): SeedPhoto | undefined {
	return seedByKey.get(seedKey);
}

export function listDemoSeedPhotos(): SeedPhoto[] {
	return seedPhotosCache ?? [];
}

export function isDemoSignedIn(): boolean {
	return signedIn;
}

export function setDemoSignedIn(value: boolean): void {
	signedIn = value;
}

export function getDemoTrashRetentionOverrideDays(): number | null {
	return trashRetentionOverrideDays;
}

export function setDemoTrashRetentionOverrideDays(value: number | null): void {
	trashRetentionOverrideDays = value;
}

function seedRecord(photo: SeedPhoto): DemoAssetRecord {
	return {
		id: photo.id,
		filename: photo.filename,
		mime_type: photo.mime_type,
		size: photo.size,
		created_at: photo.created_at,
		takenAt: photo.takenAt,
		width: photo.width,
		height: photo.height,
		trashed_at: photo.trashed_at,
		lifecycle_version: '1',
		isSeeded: true,
		seedKey: photo.seedKey,
		metadata: { ...photo.metadata }
	};
}

function blobUrl(blob: Blob): string {
	try {
		if (typeof URL.createObjectURL === 'function')
			return URL.createObjectURL(blob);
	} catch {
		// jsdom without an object-URL implementation; registry stays empty.
	}
	return '';
}

function registerRecord(record: DemoAssetRecord): void {
	if (record.isSeeded && record.seedKey) {
		const seed = seedByKey.get(record.seedKey);
		if (seed) {
			registerDemoMedia(record.id, {
				thumbUrl: seed.thumbUrl,
				originalUrl: seed.url
			});
			return;
		}
	}
	const blob = blobs.get(record.id);
	if (blob) {
		registerDemoMedia(record.id, {
			thumbUrl: blobUrl(blob.thumbBlob),
			originalUrl: blobUrl(blob.originalBlob)
		});
	}
}

function populateRegistry(): void {
	for (const record of assets.values()) registerRecord(record);
}

/**
 * Fetches the R2 manifest once lazily (shared promise for concurrent
 * callers), then seeds assets/users/sessions into pure in-memory state.
 * A full browser reload re-runs this from scratch.
 */
function seedIfNeeded(): Promise<SeedPhoto[]> {
	if (seeded && seedPhotosCache) return Promise.resolve(seedPhotosCache);
	if (seedingPromise) return seedingPromise;
	seedingPromise = (async () => {
		const photos = await fetchDemoSeedPhotos();
		seedPhotosCache = photos;
		seedByKey.clear();
		for (const photo of photos) seedByKey.set(photo.seedKey, photo);
		for (const photo of photos) {
			const record = seedRecord(photo);
			assets.set(record.id, record);
		}
		for (const user of SEED_USERS) users.set(user.id, { ...user });
		sessions = SEED_SESSIONS.map((s) => ({ ...s }));
		seeded = true;
		return photos;
	})();
	// Allow a retry after a transient manifest failure.
	seedingPromise.catch(() => {
		seedingPromise = null;
	});
	return seedingPromise;
}

/**
 * Seeds the in-memory state (once per page session) and populates the
 * synchronous media registry. Safe to call repeatedly and concurrently.
 */
export async function ensureDemoReady(): Promise<void> {
	await seedIfNeeded();
	populateRegistry();
}

export function listDemoAssets(): DemoAssetRecord[] {
	return [...assets.values()];
}

export function getDemoAsset(id: string): DemoAssetRecord | undefined {
	return assets.get(id);
}

export function putDemoAsset(record: DemoAssetRecord): Promise<void> {
	assets.set(record.id, record);
	registerRecord(record);
	return Promise.resolve();
}

export function deleteDemoAsset(id: string): Promise<void> {
	assets.delete(id);
	blobs.delete(id);
	unregisterDemoMedia(id);
	return Promise.resolve();
}

export function getDemoBlob(id: string): DemoBlobRecord | undefined {
	return blobs.get(id);
}

export function putDemoBlob(record: DemoBlobRecord): Promise<void> {
	blobs.set(record.id, record);
	return Promise.resolve();
}

export function listDemoDeletions(): DeletionReceipt[] {
	return [...deletions.values()];
}

export function getDemoDeletion(assetId: string): DeletionReceipt | undefined {
	return deletions.get(assetId);
}

export function putDemoDeletion(receipt: DeletionReceipt): Promise<void> {
	deletions.set(receipt.asset_id, receipt);
	return Promise.resolve();
}

export function listDemoUsers(): AdminUser[] {
	return [...users.values()];
}

export function putDemoUser(user: AdminUser): Promise<void> {
	users.set(user.id, user);
	return Promise.resolve();
}

export function listDemoSessions(): SessionInfo[] {
	return sessions.map((s) => ({ ...s }));
}

export function removeDemoSession(id: string): void {
	sessions = sessions.filter((s) => s.id !== id);
}

export function resetDemoSessions(): void {
	sessions = SEED_SESSIONS.map((s) => ({ ...s }));
}

/**
 * Test-isolation reset only: restores the initial seeded in-memory state
 * and revokes created blob URLs. Never exposed in the UI; real visitors
 * get the same effect by reloading the page.
 */
export async function resetDemoStore(): Promise<void> {
	clearDemoMedia();
	assets.clear();
	blobs.clear();
	deletions.clear();
	users.clear();
	seedByKey.clear();
	seedPhotosCache = null;
	seedingPromise = null;
	resetDemoSessions();
	signedIn = true;
	trashRetentionOverrideDays = null;
	seeded = false;
	await seedIfNeeded();
	populateRegistry();
}
