<script lang="ts">
	import { onDestroy, onMount, tick } from 'svelte';
	import type { GalleryLayout } from '#lib/gallery/layout';
	import type { TimelineGrouping } from '#lib/gallery/timeline-grouping';
	import type { AssetTimelineGroup } from '#lib/gallery/timeline-groups';
	import {
		buildTimelineScrubberModel,
		clampRatio,
		extractGroupDate,
		ratioToScrollTop,
		resolveScrubberPosition,
		scrollTopToRatio,
		type MeasuredTimelineGroup,
		type TimelineScrubberModel
	} from '#lib/gallery/timeline-scrubber';

	type TimelineScrubberProps = {
		scrollContainer: HTMLElement | null;
		groups: readonly AssetTimelineGroup[];
		grouping: TimelineGrouping;
		layoutMode: GalleryLayout;
		photosPerRow: number;
		onActiveChange?: (active: boolean) => void;
	};

	const OVERFLOW_RATIO_THRESHOLD = 1.5;
	const DEFAULT_STRIP_HEIGHT = 44;
	const TRACK_VERTICAL_PADDING = 24;
	const HOVER_PILL_HIDE_DELAY_MS = 180;
	const SCROLL_PILL_HIDE_DELAY_MS = 800;

	let {
		scrollContainer,
		groups,
		grouping,
		layoutMode,
		photosPerRow,
		onActiveChange
	}: TimelineScrubberProps = $props();

	let trackEl = $state<HTMLDivElement | null>(null);
	let isDesktop = $state(false);
	let scrollHeight = $state(0);
	let clientHeight = $state(0);
	let trackHeight = $state(0);
	let scrollRatio = $state(0);
	let hoverRatio = $state<number | null>(null);
	let dragging = $state(false);
	let hovering = $state(false);
	let pillVisible = $state(false);
	let model = $state<TimelineScrubberModel>({
		years: [],
		months: [],
		spans: [],
		baseTop: 0,
		totalSpan: 0
	});

	let rafId: number | null = null;
	let pendingScrollRatio: number | null = null;
	let hidePillTimer: ReturnType<typeof setTimeout> | null = null;
	let savedScrollBehavior = '';
	let savedUserSelect = '';
	let savedBodyCursor = '';
	let lastMeasuredScrollHeight = 0;

	const isActive = $derived(
		isDesktop &&
			scrollContainer !== null &&
			groups.length >= 2 &&
			clientHeight > 0 &&
			scrollHeight > clientHeight * OVERFLOW_RATIO_THRESHOLD
	);

	// Indicator 2 tracks the pointer while hovering (without moving Indicator 1
	// or scrolling the gallery), and locks to scrollRatio during drag/scroll.
	const activeRatio = $derived(
		dragging
			? scrollRatio
			: hovering && hoverRatio !== null
				? clampRatio(hoverRatio)
				: scrollRatio
	);

	const currentPosition = $derived(
		resolveScrubberPosition(model, scrollRatio, grouping)
	);

	const previewPosition = $derived(
		resolveScrubberPosition(model, activeRatio, grouping)
	);

	const highlightedYear = $derived(
		hovering || dragging ? previewPosition.year : currentPosition.year
	);

	function clearHideTimer(): void {
		if (hidePillTimer !== null) {
			clearTimeout(hidePillTimer);
			hidePillTimer = null;
		}
	}

	function schedulePillHide(delayMs = HOVER_PILL_HIDE_DELAY_MS): void {
		clearHideTimer();
		hidePillTimer = setTimeout(() => {
			hidePillTimer = null;
			if (!dragging && !hovering) {
				pillVisible = false;
				hoverRatio = null;
			}
		}, delayMs);
	}

	function measureContainerAndGroups(): void {
		const container = scrollContainer;
		if (!container) {
			scrollHeight = 0;
			clientHeight = 0;
			trackHeight = 0;
			scrollRatio = 0;
			lastMeasuredScrollHeight = 0;
			model = buildTimelineScrubberModel([], { trackHeight: 0, scrollHeight: 0 });
			return;
		}

		const nextScrollHeight = container.scrollHeight;
		const nextClientHeight = container.clientHeight;
		const nextScrollTop = container.scrollTop;

		scrollHeight = nextScrollHeight;
		clientHeight = nextClientHeight;
		lastMeasuredScrollHeight = nextScrollHeight;

		if (!dragging) {
			scrollRatio = scrollTopToRatio(
				nextScrollTop,
				nextScrollHeight,
				nextClientHeight
			);
		}

		const stripEl = container.querySelector<HTMLElement>('.panel-strip');
		const stripHeight =
			stripEl?.getBoundingClientRect().height || DEFAULT_STRIP_HEIGHT;
		const measuredTrack = trackEl
			? trackEl.getBoundingClientRect().height || trackEl.clientHeight
			: 0;
		const nextTrackHeight =
			measuredTrack > 0
				? measuredTrack
				: Math.max(0, nextClientHeight - stripHeight - TRACK_VERTICAL_PADDING);
		trackHeight = nextTrackHeight;

		if (!isDesktop || groups.length < 2 || nextClientHeight <= 0) {
			model = buildTimelineScrubberModel([], {
				trackHeight: nextTrackHeight,
				scrollHeight: nextScrollHeight
			});
			return;
		}

		const containerRect = container.getBoundingClientRect();
		const sections = Array.from(
			container.querySelectorAll<HTMLElement>('section.photo-group')
		);
		const sectionByKey = new Map<string, HTMLElement>();
		for (const section of sections) {
			const key = section.dataset.groupKey;
			if (key) sectionByKey.set(key, section);
		}

		const measured: MeasuredTimelineGroup[] = [];
		for (let i = 0; i < groups.length; i++) {
			const group = groups[i];
			const section = sectionByKey.get(group.key) ?? sections[i];
			if (!section) continue;
			const rect = section.getBoundingClientRect();
			const top = rect.top - containerRect.top + nextScrollTop;
			const height = rect.height || section.offsetHeight || 0;
			measured.push({
				key: group.key,
				label: group.label,
				day: group.day,
				date: extractGroupDate(group),
				top,
				height
			});
		}

		model = buildTimelineScrubberModel(measured, {
			trackHeight: nextTrackHeight,
			scrollHeight: nextScrollHeight
		});
	}

	function ratioFromClientY(clientY: number): number {
		const el = trackEl;
		if (!el) return 0;
		const rect = el.getBoundingClientRect();
		if (rect.height <= 0) return 0;
		return clampRatio((clientY - rect.top) / rect.height);
	}

	function applyScrollRatio(ratio: number): void {
		const container = scrollContainer;
		if (!container) return;
		const clamped = clampRatio(ratio);
		scrollRatio = clamped;
		container.scrollTop = ratioToScrollTop(
			clamped,
			container.scrollHeight,
			container.clientHeight
		);
	}

	function scheduleDragScroll(ratio: number): void {
		pendingScrollRatio = clampRatio(ratio);
		scrollRatio = pendingScrollRatio;
		hoverRatio = pendingScrollRatio;
		if (rafId !== null) return;
		rafId = requestAnimationFrame(() => {
			rafId = null;
			if (pendingScrollRatio !== null) {
				applyScrollRatio(pendingScrollRatio);
				pendingScrollRatio = null;
			}
		});
	}

	function flushPendingScroll(): void {
		if (rafId !== null) {
			cancelAnimationFrame(rafId);
			rafId = null;
		}
		if (pendingScrollRatio !== null) {
			applyScrollRatio(pendingScrollRatio);
			pendingScrollRatio = null;
		}
	}

	function restoreDragStyles(): void {
		if (scrollContainer) {
			scrollContainer.style.scrollBehavior = savedScrollBehavior;
		}
		if (typeof document !== 'undefined') {
			document.body.style.userSelect = savedUserSelect;
			document.body.style.cursor = savedBodyCursor;
		}
	}

	function onPointerEnter(event: PointerEvent): void {
		clearHideTimer();
		hovering = true;
		hoverRatio = ratioFromClientY(event.clientY);
		if (previewPosition.label) {
			pillVisible = true;
		}
	}

	function onPointerMove(event: PointerEvent): void {
		const nextRatio = ratioFromClientY(event.clientY);
		hoverRatio = nextRatio;
		if (dragging) {
			scheduleDragScroll(nextRatio);
			pillVisible = true;
			return;
		}
		hovering = true;
		clearHideTimer();
		if (previewPosition.label) {
			pillVisible = true;
		}
	}

	function onPointerLeave(): void {
		hovering = false;
		if (!dragging) {
			schedulePillHide(HOVER_PILL_HIDE_DELAY_MS);
		}
	}

	function onPointerDown(event: PointerEvent): void {
		if (event.pointerType === 'mouse' && event.button !== 0) return;
		if (!scrollContainer || !trackEl) return;

		event.preventDefault();
		clearHideTimer();
		dragging = true;
		pillVisible = true;

		savedScrollBehavior = scrollContainer.style.scrollBehavior;
		scrollContainer.style.scrollBehavior = 'auto';
		if (typeof document !== 'undefined') {
			savedUserSelect = document.body.style.userSelect;
			savedBodyCursor = document.body.style.cursor;
			document.body.style.userSelect = 'none';
			document.body.style.cursor = 'grabbing';
		}

		try {
			trackEl.setPointerCapture(event.pointerId);
		} catch {
			// Synthetic pointer events in tests may not register an active pointer id.
		}

		const ratio = ratioFromClientY(event.clientY);
		hoverRatio = ratio;
		applyScrollRatio(ratio);
	}

	function endDrag(event: PointerEvent): void {
		if (!dragging) return;
		flushPendingScroll();
		dragging = false;
		restoreDragStyles();

		if (trackEl) {
			try {
				if (trackEl.hasPointerCapture?.(event.pointerId)) {
					trackEl.releasePointerCapture(event.pointerId);
				}
			} catch {
				// Ignore synthetic event cleanup errors.
			}
		}

		if (!hovering) {
			schedulePillHide(HOVER_PILL_HIDE_DELAY_MS);
		}
	}

	function onKeyDown(event: KeyboardEvent): void {
		if (!scrollContainer || !isActive) return;

		const pageStep = Math.max(
			0.1,
			clientHeight / Math.max(1, scrollHeight)
		);
		let nextRatio: number | null = null;

		switch (event.key) {
			case 'ArrowUp':
				nextRatio = scrollRatio - 0.05;
				break;
			case 'ArrowDown':
				nextRatio = scrollRatio + 0.05;
				break;
			case 'PageUp':
				nextRatio = scrollRatio - pageStep;
				break;
			case 'PageDown':
				nextRatio = scrollRatio + pageStep;
				break;
			case 'Home':
				nextRatio = 0;
				break;
			case 'End':
				nextRatio = 1;
				break;
			default:
				return;
		}

		event.preventDefault();
		clearHideTimer();
		const clamped = clampRatio(nextRatio);
		hoverRatio = null;
		applyScrollRatio(clamped);
		pillVisible = true;
		schedulePillHide(SCROLL_PILL_HIDE_DELAY_MS);
	}

	onMount(() => {
		const media = window.matchMedia('(min-width: 768px)');
		isDesktop = media.matches;
		const onMediaChange = () => {
			isDesktop = media.matches;
		};
		media.addEventListener('change', onMediaChange);

		return () => {
			media.removeEventListener('change', onMediaChange);
		};
	});

	$effect(() => {
		onActiveChange?.(isActive);
	});

	$effect(() => {
		const container = scrollContainer;
		if (!container) return;

		function onContainerScroll(): void {
			if (!container) return;
			const nextRatio = scrollTopToRatio(
				container.scrollTop,
				container.scrollHeight,
				container.clientHeight
			);
			const ratioChanged = Math.abs(nextRatio - scrollRatio) > 1e-4;

			if (!dragging) {
				scrollRatio = nextRatio;
				if (!hovering && ratioChanged && isActive) {
					pillVisible = true;
					schedulePillHide(SCROLL_PILL_HIDE_DELAY_MS);
				}
			}
			if (container.scrollHeight !== lastMeasuredScrollHeight) {
				measureContainerAndGroups();
			}
		}

		function onResize(): void {
			measureContainerAndGroups();
		}

		container.addEventListener('scroll', onContainerScroll, { passive: true });
		window.addEventListener('resize', onResize);

		const resizeObserver =
			typeof ResizeObserver === 'function'
				? new ResizeObserver(() => measureContainerAndGroups())
				: null;
		resizeObserver?.observe(container);
		const bodyEl = container.querySelector<HTMLElement>('.panel-body');
		if (bodyEl) resizeObserver?.observe(bodyEl);

		return () => {
			container.removeEventListener('scroll', onContainerScroll);
			window.removeEventListener('resize', onResize);
			resizeObserver?.disconnect();
		};
	});

	$effect(() => {
		const currentTrack = trackEl;
		if (!currentTrack || typeof ResizeObserver !== 'function') return;
		const observer = new ResizeObserver(() => measureContainerAndGroups());
		observer.observe(currentTrack);
		return () => observer.disconnect();
	});

	$effect(() => {
		void scrollContainer;
		void isDesktop;
		void groups;
		void grouping;
		void layoutMode;
		void photosPerRow;

		let cancelled = false;
		measureContainerAndGroups();
		void tick().then(() => {
			if (!cancelled) measureContainerAndGroups();
		});

		return () => {
			cancelled = true;
		};
	});

	onDestroy(() => {
		clearHideTimer();
		if (rafId !== null) cancelAnimationFrame(rafId);
		if (dragging) restoreDragStyles();
		onActiveChange?.(false);
	});
</script>

{#if isActive}
	<div
		bind:this={trackEl}
		class="timeline-scrubber"
		class:dragging
		class:hovering
		role="slider"
		tabindex="0"
		aria-label="Timeline scrollbar"
		aria-orientation="vertical"
		aria-valuemin={0}
		aria-valuemax={100}
		aria-valuenow={Math.round(scrollRatio * 100)}
		aria-valuetext={currentPosition.label || 'Timeline'}
		onpointerenter={onPointerEnter}
		onpointermove={onPointerMove}
		onpointerleave={onPointerLeave}
		onpointerdown={onPointerDown}
		onpointerup={endDrag}
		onpointercancel={endDrag}
		onkeydown={onKeyDown}
	>
		<div class="markers" aria-hidden="true">
			{#each model.months as month (month.key)}
				<span
					class="month-dot"
					style:top={`clamp(8px, ${month.ratio * 100}%, calc(100% - 8px))`}
				></span>
			{/each}

			{#each model.years as year (year.year)}
				{@const yearActive = highlightedYear === year.year}
				{@const occludedByPill =
					pillVisible &&
					trackHeight > 0 &&
					Math.abs(year.ratio - activeRatio) * trackHeight < 20}
				<div
					class="year-marker"
					class:active={yearActive}
					class:occluded={occludedByPill}
					style:top={`clamp(10px, ${year.ratio * 100}%, calc(100% - 10px))`}
				>
					<span class="year-label">{year.label}</span>
				</div>
			{/each}
		</div>

		<!-- Indicator 1: thin neutral horizontal tick anchored at the actual scroll position -->
		<div
			class="scroll-tick"
			aria-hidden="true"
			style:top={`clamp(1px, ${scrollRatio * 100}%, calc(100% - 1px))`}
		></div>

		<!-- Indicator 2: compact MMM YYYY badge + 2px accent underline -->
		{#if previewPosition.label}
			<div
				class="date-pill"
				class:visible={pillVisible}
				aria-hidden="true"
				style:top={`clamp(28px, ${activeRatio * 100}%, 100%)`}
			>
				{previewPosition.label}
			</div>
		{/if}
	</div>
{/if}

<style>
	.timeline-scrubber {
		position: absolute;
		top: 12px;
		right: 0;
		bottom: 12px;
		width: 52px;
		pointer-events: auto;
		cursor: pointer;
		touch-action: pan-x;
		user-select: none;
		outline: none;
	}

	.timeline-scrubber.dragging {
		cursor: grabbing;
	}

	.timeline-scrubber:focus-visible {
		outline: 2px solid var(--accent-fg);
		outline-offset: -2px;
		border-radius: var(--r-md);
	}

	.markers {
		position: absolute;
		inset: 0;
		pointer-events: none;
	}

	.month-dot {
		position: absolute;
		right: 12px;
		width: 3px;
		height: 3px;
		border-radius: var(--r-full);
		background: var(--text-3);
		opacity: 0.72;
		transform: translate(50%, -50%);
	}

	.year-marker {
		position: absolute;
		right: 6px;
		display: flex;
		align-items: center;
		justify-content: flex-end;
		transform: translateY(-50%);
		transition: opacity var(--duration-fast) var(--ease-out);
	}

	.year-marker.occluded {
		opacity: 0;
	}

	.year-label {
		padding: 2px 5px;
		border-radius: var(--r-xs);
		background: var(--bg-panel);
		color: var(--text-3);
		font-family: var(--font-family);
		font-size: 11px;
		font-weight: var(--font-medium);
		font-variant-numeric: tabular-nums;
		line-height: 14px;
		letter-spacing: 0.01em;
		transition:
			color var(--duration-fast) var(--ease-out),
			background-color var(--duration-fast) var(--ease-out);
	}

	.year-marker.active .year-label {
		color: var(--text);
		background: var(--bg-popover);
	}

	.scroll-tick {
		position: absolute;
		right: 0;
		z-index: 1;
		width: 24px;
		height: 1.5px;
		border-radius: var(--r-full) 0 0 var(--r-full);
		background: color-mix(in oklab, var(--text) 58%, transparent);
		pointer-events: none;
		transform: translateY(-50%);
	}

	.date-pill {
		position: absolute;
		right: 0;
		z-index: 2;
		padding: 4px 10px 4px 12px;
		border-top: 1px solid var(--border);
		border-right: 0;
		border-bottom: 2px solid var(--accent);
		border-left: 1px solid var(--border);
		border-radius: var(--r-xs) var(--r-xs) 0 0;
		background: var(--bg-popover);
		color: var(--text);
		box-shadow: 0 4px 14px rgba(0, 0, 0, 0.2);
		font-family: var(--font-family);
		font-size: 12.5px;
		font-weight: var(--font-medium);
		font-variant-numeric: tabular-nums;
		line-height: 18px;
		white-space: nowrap;
		pointer-events: none;
		opacity: 0;
		transform: translateY(-100%) translateX(4px);
		transition:
			opacity var(--duration-fast) var(--ease-out),
			transform var(--duration-fast) var(--ease-out);
	}

	.date-pill.visible {
		opacity: 1;
		transform: translateY(-100%) translateX(0);
	}

	@media (max-width: 767px) {
		.timeline-scrubber {
			display: none;
		}
	}

	@media (prefers-contrast: more) {
		.month-dot {
			opacity: 1;
		}

		.year-label {
			color: var(--text-2);
		}

		.scroll-tick {
			background: var(--text);
		}

		.date-pill {
			border-color: var(--border-strong);
			border-bottom-color: var(--accent-fg);
		}
	}

	@media (forced-colors: active) {
		.timeline-scrubber:focus-visible {
			outline: 2px solid Highlight;
		}

		.scroll-tick {
			background: CanvasText;
		}

		.date-pill {
			border-color: CanvasText;
			border-bottom-color: Highlight;
		}
	}
</style>
