export const ZOOM_MIN = 1;
export const ZOOM_MAX = 4;
export const ZOOM_STEP = 0.5;
export const ZOOM_SNAP_THRESHOLD = 1.02;

export interface PanOffset {
	x: number;
	y: number;
}

function clampAxis(value: number, max: number): number {
	const clamped = Math.min(max, Math.max(-max, value));
	// Avoid exposing -0 when clamping to a zero offset.
	return clamped === 0 ? 0 : clamped;
}

export function clampZoom(value: number): number {
	if (Number.isNaN(value)) return ZOOM_MIN;
	return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, value));
}

export function zoomIn(value: number): number {
	return clampZoom(value + ZOOM_STEP);
}

export function zoomOut(value: number): number {
	return clampZoom(value - ZOOM_STEP);
}

/**
 * Computes the next zoom level from a mouse-wheel delta. Negative `deltaY`
 * (scrolling up) zooms in; positive `deltaY` (scrolling down) zooms out and
 * snaps cleanly back to `ZOOM_MIN` near 1x.
 */
export function wheelZoom(
	currentZoom: number,
	deltaY: number,
	deltaMode = 0
): number {
	const current = clampZoom(currentZoom);
	if (!Number.isFinite(deltaY) || deltaY === 0) return current;
	const pixelDelta =
		deltaMode === 1 ? deltaY * 16 : deltaMode === 2 ? deltaY * 400 : deltaY;
	const next = clampZoom(current * Math.exp(-pixelDelta * 0.0025));
	if (pixelDelta > 0 && next <= ZOOM_SNAP_THRESHOLD) return ZOOM_MIN;
	return next;
}

/**
 * Adjusts pan offset while zooming so the cursor-relative stage offset stays
 * anchored in place, clamped to the scaled image bounds.
 */
export function zoomPanAroundPoint(
	currentPan: PanOffset,
	currentZoom: number,
	nextZoom: number,
	offsetX: number,
	offsetY: number,
	baseWidth: number,
	baseHeight: number
): PanOffset {
	const from = clampZoom(currentZoom);
	const to = clampZoom(nextZoom);
	if (to <= ZOOM_MIN) return { x: 0, y: 0 };
	const ratio = to / from;
	return clampPanOffset(
		offsetX - (offsetX - currentPan.x) * ratio,
		offsetY - (offsetY - currentPan.y) * ratio,
		baseWidth,
		baseHeight,
		to
	);
}

/**
 * Clamps panning so no edge of the scaled image can leave the viewport:
 * `base * (zoom - 1) / 2` per axis, which is zero at 1x.
 */
export function clampPanOffset(
	x: number,
	y: number,
	baseWidth: number,
	baseHeight: number,
	zoom: number
): PanOffset {
	const level = clampZoom(zoom);
	const maxX = (Math.max(0, baseWidth) * (level - 1)) / 2;
	const maxY = (Math.max(0, baseHeight) * (level - 1)) / 2;

	return {
		x: clampAxis(x, maxX),
		y: clampAxis(y, maxY)
	};
}
