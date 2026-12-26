import { describe, expect, it } from 'vitest';

import { createAssetSelection, photosSelection } from './selection.svelte';

const order = ['a', 'b', 'c', 'd', 'e'];

describe('createAssetSelection', () => {
	it('toggles a single tile and tracks the selected count', () => {
		const selection = createAssetSelection();
		selection.toggle('b', false, order);
		expect(selection.count).toBe(1);
		expect(selection.has('b')).toBe(true);
		selection.toggle('b', false, order);
		expect(selection.count).toBe(0);
		expect(selection.has('b')).toBe(false);
	});

	it('extends a contiguous range from the last anchor', () => {
		const selection = createAssetSelection();
		selection.toggle('b', false, order);
		selection.toggle('d', true, order);
		expect([...selection.ids]).toEqual(['b', 'c', 'd']);
	});

	it('selects a backward range when Shift clicking above the anchor', () => {
		const selection = createAssetSelection();
		selection.toggle('d', false, order);
		selection.toggle('b', true, order);
		expect([...selection.ids].sort()).toEqual(['b', 'c', 'd']);
	});

	it('selects every loaded item and follows the supplied order', () => {
		const selection = createAssetSelection();
		selection.selectAll(order);
		expect(selection.count).toBe(order.length);
		expect([...selection.ids]).toEqual(order);
	});

	it('selects a whole group and reports when every member is selected', () => {
		const selection = createAssetSelection();
		expect(selection.hasAll(['a', 'b'])).toBe(false);
		selection.toggleGroup(['a', 'b']);
		expect(selection.hasAll(['a', 'b'])).toBe(true);
		expect(selection.count).toBe(2);
		// A second activation deselects the whole group instead of merging.
		selection.toggleGroup(['a', 'b']);
		expect(selection.count).toBe(0);
		expect(selection.hasAll(['a', 'b'])).toBe(false);
	});

	it('keeps other selections when toggling a group off', () => {
		const selection = createAssetSelection();
		selection.toggle('e', false, order);
		selection.toggleGroup(['a', 'b']);
		selection.toggleGroup(['a', 'b']);
		expect([...selection.ids]).toEqual(['e']);
	});

	it('treats an empty group as not selected and ignores it', () => {
		const selection = createAssetSelection();
		expect(selection.hasAll([])).toBe(false);
		selection.toggleGroup([]);
		expect(selection.count).toBe(0);
	});

	it('retains only IDs still present after a mutation', () => {
		const selection = createAssetSelection();
		selection.selectAll(order);
		selection.retain(['b', 'd', 'z']);
		expect([...selection.ids]).toEqual(['b', 'd']);
	});

	it('photosSelection singleton keeps state across remounts until cleared', () => {
		photosSelection.clear();
		photosSelection.toggle('b', false, order);
		photosSelection.toggle('c', true, order);
		// Simulates the grid remounting on viewer return: the same
		// module-scoped instance still holds the selection.
		expect([...photosSelection.ids]).toEqual(['b', 'c']);
		photosSelection.clear();
		expect(photosSelection.count).toBe(0);
	});

	it('clears the selection and its anchor', () => {
		const selection = createAssetSelection();
		selection.toggle('a', false, order);
		selection.toggle('c', true, order);
		selection.clear();
		expect(selection.count).toBe(0);
		selection.toggle('e', true, order);
		expect([...selection.ids]).toEqual(['e']);
	});

	describe('groupState', () => {
		it('returns none for empty and unselected groups', () => {
			const selection = createAssetSelection();
			expect(selection.groupState([])).toBe('none');
			expect(selection.groupState(['a', 'b'])).toBe('none');
		});

		it('returns all when every ID in the group is selected', () => {
			const selection = createAssetSelection();
			selection.selectAll(order);
			expect(selection.groupState(['a', 'c', 'e'])).toBe('all');
			expect(selection.groupState(order)).toBe('all');
		});

		it('returns some when only part of the group is selected', () => {
			const selection = createAssetSelection();
			selection.toggle('b', false, order);
			expect(selection.groupState(['a', 'b'])).toBe('some');
			expect(selection.groupState(['b'])).toBe('all');
			expect(selection.groupState(['a'])).toBe('none');
		});

		it('treats duplicate IDs in the group as a single membership check', () => {
			const selection = createAssetSelection();
			selection.toggle('b', false, order);
			expect(selection.groupState(['b', 'b'])).toBe('all');
			expect(selection.groupState(['a', 'b', 'a'])).toBe('some');
			expect(selection.groupState(['a', 'a'])).toBe('none');
		});

		it('follows toggles, group toggles and clears', () => {
			const selection = createAssetSelection();
			selection.toggleGroup(['a', 'b']);
			expect(selection.groupState(['a', 'b'])).toBe('all');
			selection.toggle('a', false, order);
			expect(selection.groupState(['a', 'b'])).toBe('some');
			selection.toggleGroup(['a', 'b']);
			expect(selection.groupState(['a', 'b'])).toBe('all');
			selection.toggleGroup(['a', 'b']);
			expect(selection.groupState(['a', 'b'])).toBe('none');
			selection.toggleGroup(['c']);
			selection.clear();
			expect(selection.groupState(['c'])).toBe('none');
		});
	});

	describe('toggleGroup edge cases', () => {
		it('deduplicates IDs in the supplied group', () => {
			const selection = createAssetSelection();
			selection.toggleGroup(['a', 'a', 'b', 'b', 'a']);
			expect([...selection.ids]).toEqual(['a', 'b']);
			selection.toggleGroup(['a', 'b', 'a']);
			expect(selection.count).toBe(0);
		});

		it('selects the missing members of a partially selected group', () => {
			const selection = createAssetSelection();
			selection.toggle('a', false, order);
			selection.toggleGroup(['a', 'b']);
			expect([...selection.ids]).toEqual(['a', 'b']);
			selection.toggleGroup(['a', 'b']);
			expect(selection.count).toBe(0);
		});

		it('anchors on the first selected group member for a later Shift click', () => {
			const selection = createAssetSelection();
			selection.toggleGroup(['b', 'c']);
			selection.toggle('e', true, order);
			expect([...selection.ids].sort()).toEqual(['b', 'c', 'd', 'e']);
		});

		it('clears a stale anchor when the group is deselected but others remain', () => {
			const selection = createAssetSelection();
			selection.toggle('e', false, order);
			selection.toggle('a', false, order);
			selection.toggleGroup(['a', 'b']);
			selection.toggleGroup(['a', 'b']);
			expect([...selection.ids]).toEqual(['e']);
			selection.toggle('c', true, order);
			expect([...selection.ids].sort()).toEqual(['c', 'e']);
		});
	});

	describe('Shift+Click range edge cases', () => {
		it('falls back to a single toggle when the anchor is not in the current order', () => {
			const selection = createAssetSelection();
			selection.toggle('a', false, order);
			selection.toggle('c', true, ['c', 'x', 'y']);
			expect([...selection.ids]).toEqual(['a', 'c']);
			selection.toggle('y', true, ['c', 'x', 'y']);
			expect([...selection.ids]).toEqual(['a', 'c', 'x', 'y']);
		});

		it('falls back to a single toggle when retain removed the anchor', () => {
			const selection = createAssetSelection();
			selection.toggle('b', false, order);
			selection.toggle('d', true, order);
			selection.retain(['a', 'b', 'c']);
			selection.toggle('e', true, order);
			expect([...selection.ids].sort()).toEqual(['b', 'c', 'e']);
		});

		it('keeps extending from the anchor when retain preserved it', () => {
			const selection = createAssetSelection();
			selection.toggle('b', false, order);
			selection.toggle('d', true, order);
			selection.retain(order);
			selection.toggle('a', true, order);
			expect([...selection.ids].sort()).toEqual(['a', 'b', 'c', 'd']);
		});

		it('toggles the anchor off when Shift clicking the anchor itself', () => {
			const selection = createAssetSelection();
			selection.toggle('b', false, order);
			selection.toggle('b', true, order);
			expect(selection.count).toBe(0);
			selection.toggle('d', true, order);
			expect([...selection.ids]).toEqual(['d']);
		});

		it('moves the anchor to the end of an extended range', () => {
			const selection = createAssetSelection();
			selection.toggle('b', false, order);
			selection.toggle('d', true, order);
			selection.toggle('a', true, order);
			expect([...selection.ids].sort()).toEqual(['a', 'b', 'c', 'd']);
		});

		it('falls back to a single toggle when the clicked tile is not in the order', () => {
			const selection = createAssetSelection();
			selection.toggle('b', false, order);
			selection.toggle('z', true, order);
			expect([...selection.ids]).toEqual(['b', 'z']);
			selection.toggle('d', true, order);
			expect([...selection.ids]).toEqual(['b', 'z', 'd']);
		});

		it('falls back to a single toggle when the order is empty', () => {
			const selection = createAssetSelection();
			selection.toggle('a', false, []);
			selection.toggle('b', true, []);
			expect([...selection.ids]).toEqual(['a', 'b']);
		});

		it('keeps selections outside the extended range', () => {
			const selection = createAssetSelection();
			selection.toggle('e', false, order);
			selection.toggle('b', false, order);
			selection.toggle('d', true, order);
			expect([...selection.ids].sort()).toEqual(['b', 'c', 'd', 'e']);
		});
	});
});
