<script lang="ts" generics="T extends AssetPageItem">
	import type { Snippet } from 'svelte';
	import type { AssetPageItem } from '#lib/api';
	import { gridDensity } from '#lib/gallery/grid-density.svelte';
	import {
		defaultTargetRowHeight,
		justifiedLayout
	} from '#lib/gallery/justified-layout';
	import type { GalleryLayout } from '#lib/gallery/layout';

	let {
		items,
		mode,
		children
	}: {
		items: readonly T[];
		mode: GalleryLayout;
		children: Snippet<[T]>;
	} = $props();

	const GAP = 4;

	let container = $state<HTMLDivElement | null>(null);
	let containerWidth = $state(0);

	const targetRowHeight = $derived(defaultTargetRowHeight(containerWidth));
	const rows = $derived(
		mode === 'justified'
			? justifiedLayout(items, {
					containerWidth,
					targetRowHeight,
					gap: GAP
				})
			: []
	);

	/** Best-effort width before the first ResizeObserver callback (or in jsdom). */
	function fallbackWidth(): number {
		if (typeof window === 'undefined') return 1024;
		const viewport = window.innerWidth;
		if (!Number.isFinite(viewport) || viewport <= 0) return 1024;
		// Leave room for the shell sidebar/padding on wide viewports.
		return Math.max(320, Math.min(viewport, 1440) - 80);
	}

	$effect(() => {
		if (mode !== 'justified') {
			containerWidth = 0;
			return;
		}

		const element = container;
		if (!element) return;

		function measure(): void {
			const measured =
				element!.clientWidth || element!.getBoundingClientRect().width;
			containerWidth = measured > 0 ? measured : fallbackWidth();
		}

		measure();
		const observer =
			typeof ResizeObserver === 'function'
				? new ResizeObserver(() => measure())
				: null;
		observer?.observe(element);
		window.addEventListener('resize', measure);

		return () => {
			observer?.disconnect();
			window.removeEventListener('resize', measure);
		};
	});
</script>

{#if mode === 'square'}
	<div
		class="grid square"
		data-gallery-layout="square"
		style:--saefr-grid-cols={gridDensity.photosPerRow}
	>
		{#each items as item (item.id)}
			<div class="cell square-cell">{@render children(item)}</div>
		{/each}
	</div>
{:else}
	<div bind:this={container} class="justified" data-gallery-layout="justified">
		{#if containerWidth > 0 && rows.length > 0}
			{#each rows as row, rowIndex (rowIndex)}
				<div
					class="row"
					class:incomplete={!row.justified}
					style:height={`${row.height}px`}
				>
					{#each row.items as tile (tile.item.id)}
						<div
							class="cell"
							style:width={`${tile.width}px`}
							style:height={`${tile.height}px`}
						>
							{@render children(tile.item)}
						</div>
					{/each}
				</div>
			{/each}
		{:else}
			<!-- Before the first measurement, keep every photo visible in a
			     simple uniform fallback rather than collapsing the page. -->
			<div class="grid square fallback">
				{#each items as item (item.id)}
					<div class="cell square-cell">{@render children(item)}</div>
				{/each}
			</div>
		{/if}
	</div>
{/if}

<style>
	.grid {
		display: grid;
		grid-template-columns: repeat(var(--saefr-grid-cols, 7), minmax(0, 1fr));
		gap: 4px;
	}

	.cell {
		position: relative;
		min-width: 0;
	}

	.square-cell {
		aspect-ratio: 1;
		overflow: hidden;
		border-radius: var(--r-xs);
	}

	.justified {
		display: grid;
		gap: 4px;
		width: 100%;
		max-width: 100%;
	}

	.row {
		display: flex;
		align-items: flex-start;
		justify-content: flex-start;
		gap: 4px;
		width: 100%;
	}

	.row.incomplete {
		justify-content: flex-start;
	}

	.row .cell {
		flex: 0 0 auto;
	}

	@media (max-width: 960px) {
		.grid {
			grid-template-columns: repeat(
				min(var(--saefr-grid-cols, 7), 6),
				minmax(0, 1fr)
			);
		}
	}

	@media (max-width: 767px) {
		.grid {
			grid-template-columns: repeat(4, minmax(0, 1fr));
		}
	}

	@media (max-width: 599px) {
		.grid {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
	}

	@media (max-width: 360px) {
		.grid {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}
</style>
