import type { AssetPageItem } from '../api/types';

/** Appends server-ordered items and drops duplicate ids on both sides. */
export function mergeAssetPage<T extends AssetPageItem>(
	existing: readonly T[],
	incoming: readonly T[]
): T[] {
	const seen = new Set(existing.map((item) => item.id));
	const merged = [...existing];

	for (const item of incoming) {
		if (seen.has(item.id)) continue;
		seen.add(item.id);
		merged.push(item);
	}

	return merged;
}
