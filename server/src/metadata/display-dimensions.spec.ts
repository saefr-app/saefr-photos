import { describe, expect, it } from 'vitest';

import { resolveDisplayDimensions } from './display-dimensions.js';

describe('resolveDisplayDimensions', () => {
  it.each([1, 2, 3, 4, null])(
    'keeps axis order for orientation %s',
    (orientation) => {
      expect(resolveDisplayDimensions(4000, 3000, orientation)).toEqual({
        width: 4000,
        height: 3000,
      });
    },
  );

  it.each([5, 6, 7, 8])('swaps axes for orientation %i', (orientation) => {
    expect(resolveDisplayDimensions(4000, 3000, orientation)).toEqual({
      width: 3000,
      height: 4000,
    });
  });

  it.each([null, 0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejects an invalid axis %s',
    (invalid) => {
      expect(resolveDisplayDimensions(invalid, 3000, 6)).toBeNull();
      expect(resolveDisplayDimensions(4000, invalid, 6)).toBeNull();
    },
  );
});
