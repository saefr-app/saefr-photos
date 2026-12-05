/** Convert stored pixel dimensions to the orientation used for display. */
export function resolveDisplayDimensions(
  width: number | null,
  height: number | null,
  orientation: number | null,
): { width: number; height: number } | null {
  if (
    width === null ||
    !Number.isInteger(width) ||
    width <= 0 ||
    height === null ||
    !Number.isInteger(height) ||
    height <= 0
  ) {
    return null;
  }

  switch (orientation) {
    case 5:
    case 6:
    case 7:
    case 8:
      return { width: height, height: width };
    default:
      return { width, height };
  }
}
