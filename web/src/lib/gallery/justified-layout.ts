/**
 * Pure justified-row calculator for the gallery. It never measures the DOM and
 * never throws: missing dimensions fall back to a square ratio and invalid
 * container widths produce no rows.
 */

export interface JustifiedDimensions {
	width: number | null;
	height: number | null;
}

export interface JustifiedTile<T extends JustifiedDimensions> {
	item: T;
	/** Index in the input array. */
	index: number;
	width: number;
	height: number;
}

export interface JustifiedRow<T extends JustifiedDimensions> {
	items: JustifiedTile<T>[];
	height: number;
	width: number;
	/** A completed row fills the container; the last incomplete row does not. */
	justified: boolean;
}

export interface JustifiedLayoutOptions {
	containerWidth: number;
	targetRowHeight?: number;
	gap?: number;
	minRatio?: number;
	maxRatio?: number;
}

const DEFAULT_TARGET_ROW_HEIGHT = 280;
const DEFAULT_GAP = 4;
const DEFAULT_MIN_RATIO = 0.45;
const DEFAULT_MAX_RATIO = 2.75;

/** Responsive row height used by both gallery pages. */
export function defaultTargetRowHeight(containerWidth: number): number {
	return containerWidth > 0 && containerWidth < 600 ? 195 : 280;
}

/**
 * Width / height clamped so an extreme panorama or a tall screenshot cannot
 * distort a whole row. Missing or non-positive dimensions behave as `1:1`.
 */
export function clampAspectRatio(
	width: number | null,
	height: number | null,
	minRatio = DEFAULT_MIN_RATIO,
	maxRatio = DEFAULT_MAX_RATIO
): number {
	if (
		width === null ||
		height === null ||
		!Number.isFinite(width) ||
		!Number.isFinite(height) ||
		width <= 0 ||
		height <= 0
	) {
		return 1;
	}

	const min = Number.isFinite(minRatio) && minRatio > 0 ? minRatio : 0.1;
	const max = Number.isFinite(maxRatio) && maxRatio >= min ? maxRatio : 10;
	return Math.min(max, Math.max(min, width / height));
}

function round(value: number): number {
	return Math.round(value * 100) / 100;
}

export function justifiedLayout<T extends JustifiedDimensions>(
	items: readonly T[],
	options: JustifiedLayoutOptions
): JustifiedRow<T>[] {
	const containerWidth =
		Number.isFinite(options.containerWidth) && options.containerWidth > 0
			? options.containerWidth
			: 0;
	if (containerWidth <= 0 || items.length === 0) return [];

	const targetRowHeight =
		Number.isFinite(options.targetRowHeight) &&
		(options.targetRowHeight ?? 0) > 0
			? (options.targetRowHeight as number)
			: DEFAULT_TARGET_ROW_HEIGHT;
	const gap =
		Number.isFinite(options.gap) && (options.gap ?? 0) >= 0
			? (options.gap as number)
			: DEFAULT_GAP;
	const minRatio = options.minRatio ?? DEFAULT_MIN_RATIO;
	const maxRatio = options.maxRatio ?? DEFAULT_MAX_RATIO;

	const rows: JustifiedRow<T>[] = [];
	let current: Array<{ item: T; index: number; ratio: number }> = [];
	let ratioSum = 0;

	function availableWidth(count: number): number {
		return containerWidth - gap * Math.max(0, count - 1);
	}

	function completeRow(height: number): void {
		const roundedHeight = round(height);
		const widths = current.map((entry) =>
			round(entry.ratio * roundedHeight)
		);
		const totalGaps = gap * Math.max(0, current.length - 1);
		const used = widths.reduce((sum, value) => sum + value, 0);
		// Absorb sub-pixel rounding into the final tile so a completed row ends
		// exactly at the container edge.
		widths[widths.length - 1] += round(containerWidth - totalGaps - used);

		rows.push({
			items: current.map((entry, index) => ({
				item: entry.item,
				index: entry.index,
				width: widths[index],
				height: roundedHeight
			})),
			height: roundedHeight,
			width: containerWidth,
			justified: true
		});
		current = [];
		ratioSum = 0;
	}

	function completeLastRow(): void {
		if (current.length === 0) return;
		const available = availableWidth(current.length);
		const idealHeight =
			available > 0 ? available / ratioSum : targetRowHeight;
		// An incomplete row keeps its natural height and stays left-aligned; it
		// must never stretch to fill the container.
		const height = round(Math.max(1, Math.min(targetRowHeight, idealHeight)));
		const widths = current.map((entry) => round(entry.ratio * height));

		rows.push({
			items: current.map((entry, index) => ({
				item: entry.item,
				index: entry.index,
				width: widths[index],
				height
			})),
			height,
			width: round(
				widths.reduce((sum, value) => sum + value, 0) +
					gap * Math.max(0, current.length - 1)
			),
			justified: false
		});
		current = [];
		ratioSum = 0;
	}

	for (let index = 0; index < items.length; index += 1) {
		const item = items[index];
		const ratio = clampAspectRatio(item.width, item.height, minRatio, maxRatio);

		// If the container is so narrow that another gap would consume all of
		// it, finish the current row before starting a new one.
		if (
			current.length > 0 &&
			availableWidth(current.length + 1) <= 0
		) {
			completeRow(
				Math.max(1, availableWidth(current.length) / ratioSum)
			);
		}

		current.push({ item, index, ratio });
		ratioSum += ratio;

		const idealHeight = availableWidth(current.length) / ratioSum;
		if (idealHeight > 0 && idealHeight <= targetRowHeight) {
			completeRow(idealHeight);
		}
	}

	completeLastRow();
	return rows;
}
