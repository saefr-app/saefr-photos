/**
 * Page-local multi-selection state. Create one instance per route component:
 * the instance and its selection disappear when the page unmounts, so a
 * navigation can never carry a selection into another collection.
 */
export interface AssetSelection {
	/** Currently selected asset IDs. */
	get ids(): ReadonlySet<string>;
	get count(): number;
	has(id: string): boolean;
	/** True when the list is non-empty and every supplied ID is selected. */
	hasAll(ids: readonly string[]): boolean;
	/**
	 * Tri-state summary of a group: `'none'` when empty or nothing in it is
	 * selected, `'all'` when every ID is selected, `'some'` otherwise.
	 */
	groupState(ids: readonly string[]): 'none' | 'some' | 'all';
	/** Toggle one tile; Shift extends from the last anchor over `order`. */
	toggle(id: string, shiftKey: boolean, order: readonly string[]): void;
	/** Select a whole group, or deselect it when every ID is already selected. */
	toggleGroup(ids: readonly string[]): void;
	/** Select every currently loaded item. */
	selectAll(order: readonly string[]): void;
	/** Forget IDs that no longer exist after a mutation or refresh. */
	retain(existing: readonly string[]): void;
	clear(): void;
}

export function createAssetSelection(): AssetSelection {
	let selected = $state<ReadonlySet<string>>(new Set());
	let anchorId = $state<string | null>(null);

	function commit(next: Set<string>): void {
		selected = next;
	}

	return {
		get ids(): ReadonlySet<string> {
			return selected;
		},
		get count(): number {
			return selected.size;
		},
		has(id: string): boolean {
			return selected.has(id);
		},
		hasAll(ids: readonly string[]): boolean {
			if (ids.length === 0) return false;
			for (const id of ids) if (!selected.has(id)) return false;
			return true;
		},
		groupState(ids: readonly string[]): 'none' | 'some' | 'all' {
			if (ids.length === 0) return 'none';
			let matches = 0;
			for (const id of ids) if (selected.has(id)) matches += 1;
			if (matches === 0) return 'none';
			return matches === ids.length ? 'all' : 'some';
		},
		toggleGroup(ids: readonly string[]): void {
			const unique = [...new Set(ids)];
			if (unique.length === 0) return;
			const next = new Set(selected);
			const all = unique.every((id) => next.has(id));
			for (const id of unique) {
				if (all) next.delete(id);
				else next.add(id);
			}
			commit(next);
			if (next.size === 0) anchorId = null;
			else if (anchorId === null || !next.has(anchorId))
				anchorId = unique.find((id) => next.has(id)) ?? null;
		},
		toggle(id: string, shiftKey: boolean, order: readonly string[]): void {
			const next = new Set(selected);

			if (shiftKey && anchorId !== null && anchorId !== id) {
				const anchorIndex = order.indexOf(anchorId);
				const targetIndex = order.indexOf(id);
				if (anchorIndex >= 0 && targetIndex >= 0) {
					const start = Math.min(anchorIndex, targetIndex);
					const end = Math.max(anchorIndex, targetIndex);
					for (let index = start; index <= end; index += 1)
						next.add(order[index]);
					anchorId = id;
					commit(next);
					return;
				}
				// The anchor is no longer part of the current order (for example
				// after a refresh replaced the list): fall back to a single toggle
				// and re-anchor on the clicked tile.
			}

			if (next.has(id)) next.delete(id);
			else next.add(id);
			anchorId = next.size === 0 ? null : id;
			commit(next);
		},
		selectAll(order: readonly string[]): void {
			const next = new Set(order);
			commit(next);
			anchorId = order[0] ?? null;
		},
		retain(existing: readonly string[]): void {
			const keep = new Set(existing);
			const next = new Set([...selected].filter((id) => keep.has(id)));
			if (next.size === selected.size) return;
			commit(next);
			if (anchorId !== null && !next.has(anchorId)) anchorId = null;
		},
		clear(): void {
			if (selected.size === 0) return;
			commit(new Set());
			anchorId = null;
		}
	};
}

/**
 * Photos grid selection lives at module scope so it survives the
 * `/photos` <-> `/photos/[id]` viewer round-trip: opening a photo
 * unmounts the grid page while the viewer route is active, and a
 * page-local instance would silently drop the user's selection.
 * The photos page clears this on every fresh (non-viewer-return)
 * mount, so it can never leak into a later visit or collection.
 * Trash keeps its own page-local instance because its viewer is an
 * in-page overlay that never unmounts the grid.
 */
export const photosSelection = createAssetSelection();
