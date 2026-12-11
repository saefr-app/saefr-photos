import { describe, expect, it } from 'vitest';

import { createAssetSelection } from './selection.svelte';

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

	it('retains only IDs still present after a mutation', () => {
		const selection = createAssetSelection();
		selection.selectAll(order);
		selection.retain(['b', 'd', 'z']);
		expect([...selection.ids]).toEqual(['b', 'd']);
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
});
