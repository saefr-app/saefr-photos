import type { AdminUser, AssetMetadata, AssetMimeType, SessionInfo } from '#lib/api/types';
import { DEMO_MEDIA_BASE_URL } from './config';

export interface SeedPhoto {
	seedKey: string;
	id: string;
	filename: string;
	mime_type: AssetMimeType;
	url: string;
	thumbUrl: string;
	width: number | null;
	height: number | null;
	size: number;
	takenAt: string | null;
	created_at: string;
	trashed_at: string | null;
	metadata: AssetMetadata;
}

export interface ManifestPhotoMetadata {
	cameraMake?: string | null;
	cameraModel?: string | null;
	lensModel?: string | null;
	fNumber?: number | null;
	exposureTime?: string | null;
	iso?: number | null;
	focalLength?: number | null;
	latitude?: number | null;
	longitude?: number | null;
	[key: string]: unknown;
}

export interface ManifestPhoto {
	id: string;
	original_filename: string;
	mime_type: string;
	size_bytes: number;
	created_at: string;
	takenAt: string | null;
	width: number | null;
	height: number | null;
	trashed_at: string | null;
	thumbUrl: string;
	displayUrl: string;
	metadata?: ManifestPhotoMetadata | null;
	[key: string]: unknown;
}

export interface DemoManifest {
	version?: number;
	generatedAt: string;
	counts?: { photos?: number; trash?: number };
	photos: ManifestPhoto[];
	trash: ManifestPhoto[];
	[key: string]: unknown;
}

/**
 * Expand a 16-char hex id into a deterministic RFC 4122 v4 UUID preserving
 * all 16 hex chars: e.g. `eea52919b7bf40fc` ->
 * `eea52919-b7bf-4000-8000-0000000040fc`.
 */
export function hexToDemoUuid(hex: string): string {
	const clean = hex.trim().toLowerCase();
	return `${clean.slice(0, 8)}-${clean.slice(8, 12)}-4000-8000-00000000${clean.slice(12, 16)}`;
}

export function normalizeExposureTime(value: unknown): string | null {
	if (typeof value !== 'string') return null;
	const trimmed = value.trim();
	if (!trimmed) return null;
	// Invalid raw fractions such as "0/0", "0/1000", "0/10000".
	if (/^0(?:\.0+)?\s*\//.test(trimmed)) return null;
	const slash = trimmed.indexOf('/');
	if (slash > 0) {
		const numerator = Number(trimmed.slice(0, slash));
		if (Number.isFinite(numerator) && numerator === 0) return null;
	}
	return trimmed;
}

export function normalizeFocalLength(value: unknown): number | null {
	const num = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
	if (!Number.isFinite(num)) return null;
	return Math.round(num * 100) / 100;
}

function nullableNumber(value: unknown): number | null {
	return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function nullableString(value: unknown): string | null {
	return typeof value === 'string' && value.length > 0 ? value : null;
}

function mediaUrl(baseUrl: string, path: string): string {
	if (/^https?:\/\//i.test(path)) return path;
	return `${baseUrl.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`;
}

function normalizeMime(value: unknown): AssetMimeType {
	return value === 'image/jpeg' || value === 'image/png' || value === 'image/webp'
		? value
		: 'image/webp';
}

export function normalizeManifestMetadata(
	raw: ManifestPhotoMetadata | null | undefined,
	generatedAt: string
): AssetMetadata {
	const meta = raw ?? {};
	return {
		status: 'completed',
		timezoneOffset: null,
		orientation: null,
		cameraMake: nullableString(meta.cameraMake),
		cameraModel: nullableString(meta.cameraModel),
		lensModel: nullableString(meta.lensModel),
		fNumber: nullableNumber(meta.fNumber),
		exposureTime: normalizeExposureTime(meta.exposureTime),
		iso: nullableNumber(meta.iso),
		focalLength: normalizeFocalLength(meta.focalLength),
		flash: null,
		latitude: nullableNumber(meta.latitude),
		longitude: nullableNumber(meta.longitude),
		altitude: null,
		extractedAt: generatedAt
	};
}

export function manifestPhotoToSeed(
	item: ManifestPhoto,
	generatedAt: string,
	baseUrl: string = DEMO_MEDIA_BASE_URL
): SeedPhoto {
	const hex = String(item.id);
	return {
		seedKey: hex,
		id: hexToDemoUuid(hex),
		filename: item.original_filename,
		mime_type: normalizeMime(item.mime_type),
		url: mediaUrl(baseUrl, item.displayUrl),
		thumbUrl: mediaUrl(baseUrl, item.thumbUrl),
		width: nullableNumber(item.width),
		height: nullableNumber(item.height),
		size: typeof item.size_bytes === 'number' && Number.isFinite(item.size_bytes) ? item.size_bytes : 0,
		takenAt: item.takenAt ?? null,
		created_at: item.created_at,
		trashed_at: item.trashed_at ?? null,
		metadata: normalizeManifestMetadata(item.metadata, generatedAt)
	};
}

export function normalizeManifest(
	manifest: DemoManifest,
	baseUrl: string = DEMO_MEDIA_BASE_URL
): SeedPhoto[] {
	const generatedAt = manifest.generatedAt;
	const photos = Array.isArray(manifest.photos) ? manifest.photos : [];
	const trash = Array.isArray(manifest.trash) ? manifest.trash : [];
	return [
		...photos.map((item) => manifestPhotoToSeed(item, generatedAt, baseUrl)),
		...trash.map((item) => manifestPhotoToSeed(item, generatedAt, baseUrl))
	];
}

/** Fetch and normalize Poorva's R2 manifest. Called lazily, once per page session. */
export async function fetchDemoSeedPhotos(
	baseUrl: string = DEMO_MEDIA_BASE_URL
): Promise<SeedPhoto[]> {
	const base = baseUrl.replace(/\/+$/, '');
	const response = await fetch(`${base}/manifest.json`);
	if (!response.ok) {
		throw new Error(`Failed to load demo manifest: HTTP ${response.status}`);
	}
	const manifest = (await response.json()) as DemoManifest;
	return normalizeManifest(manifest, base);
}

export const SEED_USERS: AdminUser[] = [
	{
		id: '00000000-0000-4000-8000-000000000001', username: 'demo', role: 'admin',
		status: 'active', passwordChangeRequired: false,
		createdAt: '2026-01-04T09:00:00.000Z', updatedAt: '2026-01-04T09:00:00.000Z'
	},
	{
		id: '00000000-0000-4000-8000-000000000002', username: 'alex', role: 'user',
		status: 'active', passwordChangeRequired: false,
		createdAt: '2026-02-11T09:00:00.000Z', updatedAt: '2026-02-11T09:00:00.000Z'
	}
];

export const SEED_SESSIONS: SessionInfo[] = [
	{
		id: 'demo-session-current', createdAt: '2026-12-12T08:00:00.000Z',
		expiresAt: '2027-01-11T08:00:00.000Z', current: true
	},
	{
		id: 'demo-session-phone', createdAt: '2026-12-10T19:24:00.000Z',
		expiresAt: '2027-01-09T19:24:00.000Z', current: false
	}
];
