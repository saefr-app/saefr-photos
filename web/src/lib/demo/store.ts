import type {
	AdminUser,
	AssetMetadata,
	AssetMimeType,
	DeletionReceipt,
	SessionInfo
} from '#lib/api/types';
import { SEED_PHOTOS, SEED_SESSIONS, SEED_USERS, type SeedPhoto } from './seed';
import {
	clearDemoMedia,
	registerDemoMedia,
	unregisterDemoMedia
} from './media-registry';

/**
 * IndexedDB-backed demo store. The in-memory maps are the runtime mirror;
 * IndexedDB is the durable backing when available. When IndexedDB is
 * blocked (private browsing, jsdom tests), the store transparently falls
 * back to memory only.
 */
export const DEMO_DB_NAME = 'saefr-demo-v1';
const DB_VERSION = 1;
const SIGNED_IN_KEY = 'saefr-demo-signed-in';

export const DEMO_OWNER_ID = '00000000-0000-4000-8000-000000000001';
export const DEMO_CSRF_TOKEN = 'demo-csrf-token';
export const DEMO_SESSION_ID = 'demo-session-current';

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

const seedByKey = new Map(SEED_PHOTOS.map((p) => [p.seedKey, p]));

const memoryAssets = new Map<string, DemoAssetRecord>();
const memoryBlobs = new Map<string, DemoBlobRecord>();
const memoryDeletions = new Map<string, DeletionReceipt>();
const memoryUsers = new Map<string, AdminUser>();
let memorySessions: SessionInfo[] = [];

let db: IDBDatabase | null = null;
let dbFailed = false;
let readyPromise: Promise<void> | null = null;
let signedInFallback = true;

function storage(): Storage | null {
	try {
		return globalThis.sessionStorage ?? null;
	} catch {
		return null;
	}
}

export function isDemoSignedIn(): boolean {
	const store = storage();
	if (!store) return signedInFallback;
	try {
		const value = store.getItem(SIGNED_IN_KEY);
		return value !== '0';
	} catch {
		return signedInFallback;
	}
}

export function setDemoSignedIn(value: boolean): void {
	signedInFallback = value;
	const store = storage();
	if (!store) return;
	try {
		store.setItem(SIGNED_IN_KEY, value ? '1' : '0');
	} catch {
		// Memory fallback above still tracks the state for this page load.
	}
}

function openDb(): Promise<IDBDatabase | null> {
	if (db) return Promise.resolve(db);
	if (dbFailed || typeof indexedDB === 'undefined') {
		dbFailed = true;
		return Promise.resolve(null);
	}
	return new Promise((resolve) => {
		let request: IDBOpenDBRequest;
		try {
			request = indexedDB.open(DEMO_DB_NAME, DB_VERSION);
		} catch {
			dbFailed = true;
			resolve(null);
			return;
		}
		request.onupgradeneeded = () => {
			const upgradeDb = request.result;
			if (!upgradeDb.objectStoreNames.contains('assets'))
				upgradeDb.createObjectStore('assets', { keyPath: 'id' });
			if (!upgradeDb.objectStoreNames.contains('blobs'))
				upgradeDb.createObjectStore('blobs', { keyPath: 'id' });
			if (!upgradeDb.objectStoreNames.contains('deletions'))
				upgradeDb.createObjectStore('deletions', { keyPath: 'asset_id' });
			if (!upgradeDb.objectStoreNames.contains('users'))
				upgradeDb.createObjectStore('users', { keyPath: 'id' });
		};
		request.onsuccess = () => {
			db = request.result;
			resolve(db);
		};
		request.onerror = () => {
			dbFailed = true;
			resolve(null);
		};
	});
}

function idbAll<T>(store: string): Promise<T[]> {
	return new Promise((resolve) => {
		if (!db) return resolve([]);
		try {
			const tx = db.transaction(store, 'readonly');
			const req = tx.objectStore(store).getAll();
			req.onsuccess = () => resolve(req.result as T[]);
			req.onerror = () => resolve([]);
		} catch {
			resolve([]);
		}
	});
}

function idbPut(store: string, value: unknown): Promise<void> {
	return new Promise((resolve) => {
		if (!db) return resolve();
		try {
			const tx = db.transaction(store, 'readwrite');
			tx.objectStore(store).put(value);
			tx.oncomplete = () => resolve();
			tx.onerror = () => resolve();
			tx.onabort = () => resolve();
		} catch {
			resolve();
		}
	});
}

function idbDelete(store: string, key: string): Promise<void> {
	return new Promise((resolve) => {
		if (!db) return resolve();
		try {
			const tx = db.transaction(store, 'readwrite');
			tx.objectStore(store).delete(key);
			tx.oncomplete = () => resolve();
			tx.onerror = () => resolve();
			tx.onabort = () => resolve();
		} catch {
			resolve();
		}
	});
}

function idbClear(store: string): Promise<void> {
	return new Promise((resolve) => {
		if (!db) return resolve();
		try {
			const tx = db.transaction(store, 'readwrite');
			tx.objectStore(store).clear();
			tx.oncomplete = () => resolve();
			tx.onerror = () => resolve();
			tx.onabort = () => resolve();
		} catch {
			resolve();
		}
	});
}

function seedRecord(photo: SeedPhoto): DemoAssetRecord {
	return {
		id: photo.id,
		filename: photo.filename,
		mime_type: 'image/jpeg',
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
	const blob = memoryBlobs.get(record.id);
	if (blob) {
		registerDemoMedia(record.id, {
			thumbUrl: blobUrl(blob.thumbBlob),
			originalUrl: blobUrl(blob.originalBlob)
		});
	}
}

function populateRegistry(): void {
	for (const record of memoryAssets.values()) registerRecord(record);
}

async function seedIfEmpty(): Promise<void> {
	if (memoryAssets.size === 0) {
		for (const photo of SEED_PHOTOS) {
			const record = seedRecord(photo);
			memoryAssets.set(record.id, record);
			await idbPut('assets', record);
		}
	}
	if (memoryUsers.size === 0) {
		for (const user of SEED_USERS) {
			memoryUsers.set(user.id, { ...user });
			await idbPut('users', user);
		}
	}
	if (memorySessions.length === 0) {
		memorySessions = SEED_SESSIONS.map((s) => ({ ...s }));
	}
}

/**
 * Loads (or seeds) the demo data and populates the synchronous media
 * registry. Safe to call repeatedly and concurrently.
 */
export function ensureDemoReady(): Promise<void> {
	if (readyPromise) return readyPromise;
	readyPromise = (async () => {
		db = await openDb();
		if (db) {
			const [assets, blobs, deletions, users] = await Promise.all([
				idbAll<DemoAssetRecord>('assets'),
				idbAll<DemoBlobRecord>('blobs'),
				idbAll<DeletionReceipt>('deletions'),
				idbAll<AdminUser>('users')
			]);
			for (const record of assets) memoryAssets.set(record.id, record);
			for (const blob of blobs) memoryBlobs.set(blob.id, blob);
			for (const receipt of deletions)
				memoryDeletions.set(receipt.asset_id, receipt);
			for (const user of users) memoryUsers.set(user.id, user);
		}
		await seedIfEmpty();
		populateRegistry();
	})().catch(() => {
		// Never let storage failures break the demo; memory seed below runs.
	});
	return readyPromise;
}

export function listDemoAssets(): DemoAssetRecord[] {
	return [...memoryAssets.values()];
}

export function getDemoAsset(id: string): DemoAssetRecord | undefined {
	return memoryAssets.get(id);
}

export async function putDemoAsset(record: DemoAssetRecord): Promise<void> {
	memoryAssets.set(record.id, record);
	await idbPut('assets', record);
	registerRecord(record);
}

export async function deleteDemoAsset(id: string): Promise<void> {
	memoryAssets.delete(id);
	memoryBlobs.delete(id);
	unregisterDemoMedia(id);
	await idbDelete('assets', id);
	await idbDelete('blobs', id);
}

export function getDemoBlob(id: string): DemoBlobRecord | undefined {
	return memoryBlobs.get(id);
}

export async function putDemoBlob(record: DemoBlobRecord): Promise<void> {
	memoryBlobs.set(record.id, record);
	await idbPut('blobs', record);
}

export function listDemoDeletions(): DeletionReceipt[] {
	return [...memoryDeletions.values()];
}

export function getDemoDeletion(assetId: string): DeletionReceipt | undefined {
	return memoryDeletions.get(assetId);
}

export async function putDemoDeletion(
	receipt: DeletionReceipt
): Promise<void> {
	memoryDeletions.set(receipt.asset_id, receipt);
	await idbPut('deletions', receipt);
}

export function listDemoUsers(): AdminUser[] {
	return [...memoryUsers.values()];
}

export async function putDemoUser(user: AdminUser): Promise<void> {
	memoryUsers.set(user.id, user);
	await idbPut('users', user);
}

export function listDemoSessions(): SessionInfo[] {
	return memorySessions.map((s) => ({ ...s }));
}

export function removeDemoSession(id: string): void {
	memorySessions = memorySessions.filter((s) => s.id !== id);
}

export function resetDemoSessions(): void {
	memorySessions = SEED_SESSIONS.map((s) => ({ ...s }));
}

/** Wipes durable + in-memory state, revokes blob URLs, and re-seeds. */
export async function resetDemoData(): Promise<void> {
	clearDemoMedia();
	readyPromise = null;
	memoryAssets.clear();
	memoryBlobs.clear();
	memoryDeletions.clear();
	memoryUsers.clear();
	resetDemoSessions();
	setDemoSignedIn(true);
	const store = storage();
	try {
		store?.removeItem(SIGNED_IN_KEY);
	} catch {
		// Memory fallback already reset above.
	}
	signedInFallback = true;
	if (db) {
		await Promise.all([
			idbClear('assets'),
			idbClear('blobs'),
			idbClear('deletions'),
			idbClear('users')
		]);
	} else if (typeof indexedDB !== 'undefined' && !dbFailed) {
		await new Promise<void>((resolve) => {
			try {
				const req = indexedDB.deleteDatabase(DEMO_DB_NAME);
				req.onsuccess = () => resolve();
				req.onerror = () => resolve();
				req.onblocked = () => resolve();
			} catch {
				resolve();
			}
		});
	}
	await ensureDemoReady();
}
