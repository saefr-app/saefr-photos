import type { AssetDetail } from '../api/types';

/**
 * Viewer-session detail cache. Keys include the owner and the viewer mode so a
 * different signed-in account (or the same asset in Trash) can never inherit a
 * stale/private panel.
 */
const cache = new Map<string, AssetDetail>();

function cacheKey(
	ownerId: string | null,
	mode: string,
	assetId: string
): string {
	return `${ownerId ?? 'anonymous'}\u0000${mode}\u0000${assetId}`;
}

export function getCachedAssetDetail(
	ownerId: string | null,
	mode: string,
	assetId: string
): AssetDetail | null {
	return cache.get(cacheKey(ownerId, mode, assetId)) ?? null;
}

/**
 * Stores an authoritative detail response unless extraction is still pending.
 * A pending row is deliberately not pinned so reopening the drawer can observe
 * the completed result later.
 */
export function cacheAssetDetail(
	ownerId: string | null,
	mode: string,
	detail: AssetDetail
): void {
	if (detail.metadata?.status === 'pending') return;
	cache.set(cacheKey(ownerId, mode, detail.id), detail);
}

/** Clears every cached panel; also used by tests and future sign-out flows. */
export function clearAssetDetailCache(): void {
	cache.clear();
}
