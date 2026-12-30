import { ApiRequestError, statusMessage } from '#lib/api/errors';
import type { FormRequestOptions, RequestOptions } from '#lib/api/transport';
import type {
	AdminUser,
	Asset,
	AssetDetail,
	AssetMetadata,
	AssetMimeType,
	AssetPage,
	AssetPageItem,
	BulkAssetResult,
	DeletionPage,
	DeletionReceipt,
	DetailedResponse,
	LifecycleTransition,
	LoginResponse,
	MeResponse,
	SessionInfo,
	TrashPage,
	TrashPageItem
} from '#lib/api/types';
import { getDemoMediaEntry } from './media-registry';
import {
	DEMO_CSRF_TOKEN,
	DEMO_OWNER_ID,
	DEMO_SESSION_ID,
	DEMO_TRASH_RETENTION_DEFAULT_DAYS,
	type DemoAssetRecord,
	deleteDemoAsset,
	ensureDemoReady,
	getDemoAsset,
	getDemoBlob,
	getDemoDeletion,
	getDemoTrashRetentionOverrideDays,
	isDemoSignedIn,
	listDemoAssets,
	listDemoDeletions,
	listDemoSessions,
	listDemoUsers,
	putDemoAsset,
	putDemoBlob,
	putDemoDeletion,
	putDemoUser,
	removeDemoSession,
	setDemoSignedIn,
	setDemoTrashRetentionOverrideDays
} from './store';

const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
const ACCEPTED: readonly AssetMimeType[] = [
	'image/jpeg',
	'image/png',
	'image/webp'
];
const UUID_RE =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const LIFECYCLE_RE = /^"asset-lifecycle:([^"]+):(0|[1-9][0-9]*)"$/;

let fallbackIdCounter = 900;

function fail(status: number): never {
	throw new ApiRequestError({
		status,
		message: statusMessage(status),
		kind: status === 503 ? 'unavailable' : 'http'
	});
}

function newId(): string {
	const cryptoObj = globalThis.crypto as Crypto | undefined;
	if (cryptoObj && typeof cryptoObj.randomUUID === 'function') {
		try {
			return cryptoObj.randomUUID();
		} catch {
			// fall through to the deterministic counter
		}
	}
	fallbackIdCounter += 1;
	return `00000000-0000-4000-8000-${String(fallbackIdCounter).padStart(12, '0')}`;
}

function lifecycleEtag(id: string, version: string): string {
	return `"asset-lifecycle:${id}:${version}"`;
}

function nowIso(): string {
	return new Date().toISOString();
}

function requireSignedIn(): void {
	if (!isDemoSignedIn()) fail(401);
}

function retentionSettings() {
	const override = getDemoTrashRetentionOverrideDays();
	return {
		trashRetentionDays: override ?? DEMO_TRASH_RETENTION_DEFAULT_DAYS,
		trashRetentionDefaultDays: DEMO_TRASH_RETENTION_DEFAULT_DAYS,
		trashRetentionOverrideDays: override
	};
}

function userPayload() {
	return {
		id: DEMO_OWNER_ID,
		username: 'demo',
		role: 'admin' as const,
		passwordChangeRequired: false,
		...retentionSettings()
	};
}

function sessionPayload() {
	return {
		id: DEMO_SESSION_ID,
		expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
	};
}

function toAsset(record: DemoAssetRecord): Asset {
	return {
		id: record.id,
		filename: record.filename,
		mime_type: record.mime_type,
		size: record.size,
		created_at: record.created_at,
		takenAt: record.takenAt,
		width: record.width,
		height: record.height
	};
}

function toPageItem(record: DemoAssetRecord): AssetPageItem {
	return { ...toAsset(record), lifecycle_version: record.lifecycle_version };
}

function toTrashItem(record: DemoAssetRecord): TrashPageItem {
	return {
		...toPageItem(record),
		trashed_at: record.trashed_at ?? nowIso()
	};
}

function toDetail(record: DemoAssetRecord): AssetDetail {
	return {
		...toAsset(record),
		trashed_at: record.trashed_at,
		metadata: record.metadata
	};
}

function sortKey(record: DemoAssetRecord): string {
	return record.takenAt ?? record.created_at;
}

function sortDesc(records: DemoAssetRecord[]): DemoAssetRecord[] {
	return [...records].sort((a, b) => {
		const byTime = sortKey(b).localeCompare(sortKey(a));
		if (byTime !== 0) return byTime;
		const byCreated = b.created_at.localeCompare(a.created_at);
		if (byCreated !== 0) return byCreated;
		return b.id.localeCompare(a.id);
	});
}

function parsePaging(url: URL): { limit: number; offset: number } {
	const rawLimit = Number(url.searchParams.get('limit') ?? '50');
	const limit = Number.isFinite(rawLimit)
		? Math.min(100, Math.max(1, Math.trunc(rawLimit)))
		: 50;
	const cursor = url.searchParams.get('cursor');
	let offset = 0;
	if (cursor) {
		const match = /^demo:(\d+)$/.exec(cursor);
		if (match) offset = Number(match[1]);
	}
	return { limit, offset };
}

function page<T>(
	items: T[],
	limit: number,
	offset: number
): { pageItems: T[]; next_cursor: string | null } {
	const pageItems = items.slice(offset, offset + limit);
	const nextOffset = offset + pageItems.length;
	return {
		pageItems,
		next_cursor: nextOffset < items.length ? `demo:${nextOffset}` : null
	};
}

function headerValue(
	headers: Record<string, string> | undefined,
	name: string
): string | undefined {
	if (!headers) return undefined;
	const wanted = name.toLowerCase();
	for (const key of Object.keys(headers)) {
		if (key.toLowerCase() === wanted) return headers[key];
	}
	return undefined;
}

function verifyIfMatch(
	record: DemoAssetRecord,
	headers: Record<string, string> | undefined
): void {
	const ifMatch = headerValue(headers, 'if-match');
	if (ifMatch === undefined || ifMatch.trim() === '') fail(428);
	const match = LIFECYCLE_RE.exec(ifMatch.trim());
	if (!match) fail(412);
	if (match[1] !== record.id || match[2] !== record.lifecycle_version)
		fail(412);
}

function bump(record: DemoAssetRecord): void {
	const current = Number(record.lifecycle_version);
	record.lifecycle_version = Number.isFinite(current)
		? String(current + 1)
		: '2';
}

function bodyRecord(body: unknown): Record<string, unknown> {
	if (body && typeof body === 'object')
		return body as Record<string, unknown>;
	return {};
}

function stringField(body: Record<string, unknown>, key: string): string {
	const value = body[key];
	return typeof value === 'string' ? value : '';
}

/** Pure byte-level dimension sniffing (PNG/JPEG/WebP); works without canvas. */
export function parseImageDimensions(
	bytes: Uint8Array
): { width: number; height: number } | null {
	// PNG: IHDR width/height are big-endian uint32 at offsets 16/20.
	if (
		bytes.length >= 24 &&
		bytes[0] === 0x89 &&
		bytes[1] === 0x50 &&
		bytes[2] === 0x4e &&
		bytes[3] === 0x47
	) {
		const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
		return { width: view.getUint32(16), height: view.getUint32(20) };
	}
	// JPEG: scan segments for a Start-Of-Frame marker.
	if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
		let i = 2;
		while (i + 9 < bytes.length) {
			if (bytes[i] !== 0xff) break;
			const marker = bytes[i + 1];
			if (marker === 0xd9 || marker === 0xda) break;
			const length = (bytes[i + 2] << 8) | bytes[i + 3];
			const isSof =
				marker >= 0xc0 &&
				marker <= 0xcf &&
				marker !== 0xc4 &&
				marker !== 0xc8 &&
				marker !== 0xcc;
			if (isSof && length >= 7) {
				const height = (bytes[i + 5] << 8) | bytes[i + 6];
				const width = (bytes[i + 7] << 8) | bytes[i + 8];
				return { width, height };
			}
			if (length < 2) break;
			i += 2 + length;
		}
		return null;
	}
	// WebP: RIFF/WEBP with VP8, VP8L or VP8X chunks.
	if (
		bytes.length >= 30 &&
		bytes[0] === 0x52 &&
		bytes[1] === 0x49 &&
		bytes[2] === 0x46 &&
		bytes[3] === 0x46 &&
		bytes[8] === 0x57 &&
		bytes[9] === 0x45 &&
		bytes[10] === 0x42 &&
		bytes[11] === 0x50
	) {
		const chunk = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
		const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
		if (chunk === 'VP8X' && bytes.length >= 30) {
			return {
				width: view.getUint32(24, true) & 0xffffff,
				height: view.getUint32(27, true) & 0xffffff
			};
		}
		if (chunk === 'VP8 ' && bytes.length >= 30) {
			return {
				width: view.getUint16(26, true) & 0x3fff,
				height: view.getUint16(28, true) & 0x3fff
			};
		}
		if (chunk === 'VP8L' && bytes.length >= 25) {
			const bits = view.getUint32(21, true);
			return {
				width: (bits & 0x3fff) + 1,
				height: ((bits >> 14) & 0x3fff) + 1
			};
		}
	}
	return null;
}

async function decodeImageDimensions(
	file: File
): Promise<{ width: number; height: number } | null> {
	const bitmapFn = (
		globalThis as { createImageBitmap?: typeof createImageBitmap }
	).createImageBitmap;
	if (typeof bitmapFn === 'function') {
		try {
			const bitmap = await bitmapFn(file);
			const dims = { width: bitmap.width, height: bitmap.height };
			if (typeof bitmap.close === 'function') bitmap.close();
			if (dims.width > 0 && dims.height > 0) return dims;
		} catch {
			// fall through to byte parsing
		}
	}
	try {
		const bytes = new Uint8Array(await file.arrayBuffer());
		return parseImageDimensions(bytes);
	} catch {
		return null;
	}
}

async function makeThumbnail(file: File): Promise<Blob> {
	try {
		if (typeof document === 'undefined') throw new Error('no dom');
		const bitmapFn = (
			globalThis as { createImageBitmap?: typeof createImageBitmap }
		).createImageBitmap;
		if (typeof bitmapFn !== 'function') throw new Error('no bitmap');
		const bitmap = await bitmapFn(file);
		const scale = Math.min(1, 300 / Math.max(bitmap.width, bitmap.height));
		const width = Math.max(1, Math.round(bitmap.width * scale));
		const height = Math.max(1, Math.round(bitmap.height * scale));
		const canvas = document.createElement('canvas');
		canvas.width = width;
		canvas.height = height;
		const ctx = canvas.getContext('2d');
		if (!ctx) throw new Error('no 2d context');
		ctx.drawImage(bitmap, 0, 0, width, height);
		if (typeof bitmap.close === 'function') bitmap.close();
		const blob = await new Promise<Blob | null>((resolve) =>
			canvas.toBlob(resolve, 'image/jpeg', 0.82)
		);
		if (blob) return blob;
	} catch {
		// jsdom and locked-down contexts: the original doubles as thumbnail.
	}
	return file.slice(0, file.size, file.type || 'image/jpeg');
}

function mimeFromName(name: string): AssetMimeType | null {
	const lower = name.toLowerCase();
	if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
	if (lower.endsWith('.png')) return 'image/png';
	if (lower.endsWith('.webp')) return 'image/webp';
	return null;
}

export async function handleUpload(form: FormData): Promise<Asset> {
	await ensureDemoReady();
	requireSignedIn();
	const entry = form.get('file');
	if (!(entry instanceof File)) fail(400);
	const file: File = entry;
	if (file.size === 0) fail(400);
	if (file.size > MAX_UPLOAD_BYTES) fail(413);
	const mime: AssetMimeType | null = (ACCEPTED as readonly string[]).includes(
		file.type
	)
		? (file.type as AssetMimeType)
		: mimeFromName(file.name);
	if (!mime) fail(415);
	const dims = await decodeImageDimensions(file);
	if (!dims) fail(400);
	const thumbBlob = await makeThumbnail(file);
	const id = newId();
	const stamp = nowIso();
	const metadata: AssetMetadata = {
		status: 'completed',
		timezoneOffset: null,
		orientation: 1,
		cameraMake: null,
		cameraModel: null,
		lensModel: null,
		fNumber: null,
		exposureTime: null,
		iso: null,
		focalLength: null,
		flash: null,
		latitude: null,
		longitude: null,
		altitude: null,
		extractedAt: stamp
	};
	const record: DemoAssetRecord = {
		id,
		filename: file.name || 'upload.jpg',
		mime_type: mime,
		size: file.size,
		created_at: stamp,
		takenAt: stamp,
		width: dims.width,
		height: dims.height,
		trashed_at: null,
		lifecycle_version: '1',
		isSeeded: false,
		metadata
	};
	await putDemoBlob({ id, thumbBlob, originalBlob: file });
	await putDemoAsset(record);
	return toAsset(record);
}

async function transition(
	id: string,
	action: 'trash' | 'restore',
	headers: Record<string, string> | undefined
): Promise<DetailedResponse<LifecycleTransition>> {
	await ensureDemoReady();
	requireSignedIn();
	const record = getDemoAsset(id);
	if (!record) fail(404);
	verifyIfMatch(record, headers);
	if (action === 'trash') {
		if (record.trashed_at !== null) fail(409);
		record.trashed_at = nowIso();
	} else {
		if (record.trashed_at === null) fail(409);
		record.trashed_at = null;
	}
	bump(record);
	await putDemoAsset(record);
	const data: LifecycleTransition = {
		id: record.id,
		state: record.trashed_at ? 'trashed' : 'active',
		trashed_at: record.trashed_at,
		lifecycle_version: record.lifecycle_version
	};
	return {
		data,
		status: 200,
		etag: lifecycleEtag(record.id, record.lifecycle_version),
		location: null
	};
}

async function permanentDelete(
	id: string,
	headers: Record<string, string> | undefined
): Promise<DetailedResponse<DeletionReceipt>> {
	await ensureDemoReady();
	requireSignedIn();
	const record = getDemoAsset(id);
	if (!record) fail(404);
	verifyIfMatch(record, headers);
	if (record.trashed_at === null) fail(409);
	const stamp = nowIso();
	const receipt: DeletionReceipt = {
		asset_id: id,
		status: 'completed',
		requested_at: stamp,
		completed_at: stamp,
		last_error_code: null
	};
	await putDemoDeletion(receipt);
	await deleteDemoAsset(id);
	return { data: receipt, status: 200, etag: null, location: null };
}

function bulkChange(
	ids: string[],
	action: 'trash' | 'restore' | 'delete'
): BulkAssetResult {
	const affectedIds: string[] = [];
	const stamp = nowIso();
	for (const id of ids) {
		const record = getDemoAsset(id);
		if (!record) continue;
		if (action === 'trash' && record.trashed_at === null) {
			record.trashed_at = stamp;
			bump(record);
			affectedIds.push(id);
			void putDemoAsset(record);
		} else if (action === 'restore' && record.trashed_at !== null) {
			record.trashed_at = null;
			bump(record);
			affectedIds.push(id);
			void putDemoAsset(record);
		} else if (action === 'delete' && record.trashed_at !== null) {
			const receipt: DeletionReceipt = {
				asset_id: id,
				status: 'completed',
				requested_at: stamp,
				completed_at: stamp,
				last_error_code: null
			};
			void putDemoDeletion(receipt);
			void deleteDemoAsset(id);
			affectedIds.push(id);
		}
	}
	return {
		affectedIds,
		requestedCount: ids.length,
		affectedCount: affectedIds.length
	};
}

function ok<T>(
	data: T,
	status = 200,
	etag: string | null = null,
	location: string | null = null
): DetailedResponse<T> {
	return { data, status, etag, location };
}

export async function handleRequestDetailed<T>(
	path: string,
	options: RequestOptions = {}
): Promise<DetailedResponse<T>> {
	await ensureDemoReady();
	const method = options.method ?? 'GET';
	const url = new URL(path, 'http://demo.local');
	const pathname = url.pathname;
	const body = bodyRecord(options.body);

	// --- Auth -------------------------------------------------------------
	if (pathname === '/api/v1/me' && method === 'GET') {
		if (!isDemoSignedIn()) fail(401);
		const data: MeResponse = {
			...userPayload(),
			session: sessionPayload(),
			csrfToken: DEMO_CSRF_TOKEN,
			assetsAvailable: true
		};
		return ok(data) as DetailedResponse<T>;
	}

	if (pathname === '/api/v1/me' && method === 'PATCH') {
		requireSignedIn();
		const rawBody = options.body;
		if (
			!rawBody ||
			typeof rawBody !== 'object' ||
			Array.isArray(rawBody) ||
			Object.keys(rawBody).length !== 1 ||
			!Object.hasOwn(rawBody, 'trashRetentionDays')
		)
			fail(400);
		const value = bodyRecord(rawBody)['trashRetentionDays'];
		if (
			value !== null &&
			(typeof value !== 'number' ||
				!Number.isInteger(value) ||
				value < 0 ||
				value > 3650)
		)
			fail(400);
		setDemoTrashRetentionOverrideDays(value as number | null);
		return ok(retentionSettings() as T) as DetailedResponse<T>;
	}

	if (pathname === '/api/v1/auth/login' && method === 'POST') {
		const username = stringField(body, 'username').trim();
		const password = stringField(body, 'password');
		// Only the published demo credentials authenticate; everything else
		// gets the same standard 401 as the real sign-in form.
		if (username !== 'demo' || password !== 'demo') fail(401);
		setDemoSignedIn(true);
		const data: LoginResponse = {
			user: userPayload(),
			session: sessionPayload(),
			csrfToken: DEMO_CSRF_TOKEN
		};
		return ok(data) as DetailedResponse<T>;
	}

	if (
		(pathname === '/api/v1/auth/logout' ||
			pathname === '/api/v1/auth/logout-all') &&
		method === 'POST'
	) {
		setDemoSignedIn(false);
		return ok(undefined as T, 204);
	}

	if (pathname === '/api/v1/auth/password' && method === 'POST') {
		requireSignedIn();
		const current = stringField(body, 'currentPassword');
		const next = stringField(body, 'newPassword');
		if (!current || !next) fail(400);
		setDemoSignedIn(false);
		return ok(undefined as T, 204);
	}

	if (pathname === '/api/v1/auth/sessions' && method === 'GET') {
		requireSignedIn();
		return ok(listDemoSessions() as T);
	}

	const sessionRevoke = /^\/api\/v1\/auth\/sessions\/([^/]+)$/.exec(pathname);
	if (sessionRevoke && method === 'DELETE') {
		requireSignedIn();
		const id = decodeURIComponent(sessionRevoke[1]);
		removeDemoSession(id);
		if (id === DEMO_SESSION_ID) setDemoSignedIn(false);
		return ok(undefined as T, 204);
	}

	// --- Admin users --------------------------------------------------------
	if (pathname === '/api/v1/users' && method === 'GET') {
		requireSignedIn();
		const { limit, offset } = parsePaging(url);
		const sorted = [...listDemoUsers()].sort((a, b) =>
			a.username.localeCompare(b.username) || a.id.localeCompare(b.id)
		);
		const items = sorted.slice(offset, offset + limit);
		return ok({ items, limit, offset } as T);
	}

	if (pathname === '/api/v1/users' && method === 'POST') {
		requireSignedIn();
		const username = stringField(body, 'username').trim();
		const initialPassword = stringField(body, 'initialPassword');
		const currentPassword = stringField(body, 'currentPassword');
		if (!username || !initialPassword || !currentPassword) fail(400);
		if (
			listDemoUsers().some(
				(u) => u.username.toLowerCase() === username.toLowerCase()
			)
		)
			fail(409);
		const stamp = nowIso();
		const user: AdminUser = {
			id: newId(),
			username,
			role: 'user',
			status: 'active',
			passwordChangeRequired: false,
			createdAt: stamp,
			updatedAt: stamp
		};
		await putDemoUser(user);
		return ok(user as T, 201);
	}

	const userDisable = /^\/api\/v1\/users\/([^/]+)\/disable$/.exec(pathname);
	if (userDisable && method === 'POST') {
		requireSignedIn();
		const id = decodeURIComponent(userDisable[1]);
		const currentPassword = stringField(body, 'currentPassword');
		if (!currentPassword) fail(400);
		const user = listDemoUsers().find((u) => u.id === id);
		if (!user) fail(404);
		await putDemoUser({
			...user,
			status: 'disabled',
			updatedAt: nowIso()
		});
		return ok(undefined as T, 204);
	}

	// --- Assets: collections (before :id routes) ---------------------------
	if (pathname === '/api/v1/assets' && method === 'GET') {
		requireSignedIn();
		const { limit, offset } = parsePaging(url);
		const active = sortDesc(
			listDemoAssets().filter((r) => r.trashed_at === null)
		);
		const { pageItems, next_cursor } = page(
			active.map(toPageItem),
			limit,
			offset
		);
		const data: AssetPage = {
			items: pageItems,
			total: active.length,
			next_cursor
		};
		return ok(data) as DetailedResponse<T>;
	}

	if (pathname === '/api/v1/assets/trash' && method === 'GET') {
		requireSignedIn();
		const { limit, offset } = parsePaging(url);
		const trashed = listDemoAssets()
			.filter((r) => r.trashed_at !== null)
			.sort((a, b) =>
				(b.trashed_at ?? '').localeCompare(a.trashed_at ?? '') ||
				b.id.localeCompare(a.id)
			);
		const { pageItems, next_cursor } = page(
			trashed.map(toTrashItem),
			limit,
			offset
		);
		const data: TrashPage = {
			items: pageItems,
			total: trashed.length,
			next_cursor
		};
		return ok(data) as DetailedResponse<T>;
	}

	if (pathname === '/api/v1/assets/deletions' && method === 'GET') {
		requireSignedIn();
		const { limit, offset } = parsePaging(url);
		const pending = listDemoDeletions().filter((r) => r.status === 'pending');
		const { pageItems, next_cursor } = page(pending, limit, offset);
		const data: DeletionPage = { items: pageItems, next_cursor };
		return ok(data) as DetailedResponse<T>;
	}

	const deletionMatch =
		/^\/api\/v1\/assets\/deletions\/([^/]+)(\/retry)?$/.exec(pathname);
	if (deletionMatch) {
		requireSignedIn();
		const id = decodeURIComponent(deletionMatch[1]);
		const receipt = getDemoDeletion(id);
		if (!receipt) fail(404);
		if (deletionMatch[2] && method === 'POST') {
			const completed: DeletionReceipt = {
				...receipt,
				status: 'completed',
				completed_at: receipt.completed_at ?? nowIso()
			};
			await putDemoDeletion(completed);
			return ok(completed) as DetailedResponse<T>;
		}
		if (method === 'GET') return ok(receipt) as DetailedResponse<T>;
		fail(404);
	}

	if (
		(pathname === '/api/v1/assets/trash' && method === 'POST') ||
		(pathname === '/api/v1/assets/restore' && method === 'POST') ||
		(pathname === '/api/v1/assets/delete' && method === 'POST')
	) {
		requireSignedIn();
		const rawIds = body['ids'];
		const ids = Array.isArray(rawIds)
			? rawIds.filter((v): v is string => typeof v === 'string')
			: [];
		const action = pathname.endsWith('/trash')
			? 'trash'
			: pathname.endsWith('/restore')
				? 'restore'
				: 'delete';
		return ok(bulkChange(ids, action)) as DetailedResponse<T>;
	}

	// --- Assets: single item ------------------------------------------------
	const itemMatch = /^\/api\/v1\/assets\/([^/]+)(?:\/(trash|restore))?$/.exec(
		pathname
	);
	if (itemMatch) {
		const id = decodeURIComponent(itemMatch[1]);
		const action = itemMatch[2];
		if (!UUID_RE.test(id)) fail(400);
		if (action && method === 'POST') {
			return (await transition(
				id,
				action as 'trash' | 'restore',
				options.headers
			)) as DetailedResponse<T>;
		}
		if (!action && method === 'GET') {
			requireSignedIn();
			const record = getDemoAsset(id);
			if (!record) fail(404);
			return ok(
				toDetail(record) as T,
				200,
				lifecycleEtag(record.id, record.lifecycle_version)
			);
		}
		if (!action && method === 'DELETE') {
			return (await permanentDelete(
				id,
				options.headers
			)) as DetailedResponse<T>;
		}
	}

	fail(404);
}

export async function handleRequest<T>(
	path: string,
	options: RequestOptions = {}
): Promise<DetailedResponse<T>> {
	return handleRequestDetailed<T>(path, options);
}

export async function handleRequestForm<T>(
	path: string,
	form: FormData,
	_options: FormRequestOptions = {}
): Promise<T> {
	const url = new URL(path, 'http://demo.local');
	if (url.pathname === '/api/v1/assets/upload' ) {
		return (await handleUpload(form)) as T;
	}
	await ensureDemoReady();
	fail(404);
}

async function fetchAsBlob(url: string): Promise<Blob> {
	const response = await fetch(url);
	if (!response.ok) fail(404);
	return response.blob();
}

export async function handleRequestBlob(path: string): Promise<Blob> {
	await ensureDemoReady();
	if (path.startsWith('blob:') || path.startsWith('data:')) {
		return fetchAsBlob(path);
	}
	const url = new URL(path, 'http://demo.local');
	const pathname = url.pathname;

	const trashMedia =
		/^\/api\/v1\/assets\/trash\/([^/]+)\/(thumbnail|original)$/.exec(pathname);
	const media =
		trashMedia ??
		/^\/api\/v1\/assets\/([^/]+)\/(thumbnail|original)$/.exec(pathname);

	if (media) {
		requireSignedIn();
		const id = decodeURIComponent(media[1]);
		const kind = media[2];
		const record = getDemoAsset(id);
		if (!record) fail(404);
		if (record.isSeeded) {
			const entry = getDemoMediaEntry(id);
			if (!entry) fail(404);
			try {
				return await fetchAsBlob(kind === 'thumbnail' ? entry.thumbUrl : entry.originalUrl);
			} catch {
				return fail(404);
			}
		}
		const blob = getDemoBlob(id);
		if (!blob) fail(404);
		return kind === 'thumbnail' ? blob.thumbBlob : blob.originalBlob;
	}

	// Static Vite asset URLs (seeded originals/thumbnails in demo mode).
	try {
		return await fetchAsBlob(path);
	} catch {
		return fail(404);
	}
}
