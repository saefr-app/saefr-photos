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
		toggleGroup(ids: readonly string[]): void {
			if (ids.length === 0) return;
			const next = new Set(selected);
			const all = ids.every((id) => next.has(id));
			for (const id of ids) {
				if (all) next.delete(id);
				else next.add(id);
			}
			commit(next);
			if (next.size === 0) anchorId = null;
			else if (anchorId === null || !next.has(anchorId))
				anchorId = ids.find((id) => next.has(id)) ?? null;
		},
		toggle(id: string, shiftKey: boolean, order: readonly string[]): void {
			const next = new Set(selected);

			if (shiftKey && anchorId && anchorId !== id) {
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
			if (anchorId !== null && !keep.has(anchorId)) anchorId = null;
		},
		clear(): void {
			if (selected.size === 0) return;
			commit(new Set());
			anchorId = null;
		}
	};
}
