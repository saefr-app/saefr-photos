<script lang="ts">
	import IconPhoto from '@tabler/icons-svelte/icons/photo';
	import IconPhotoOff from '@tabler/icons-svelte/icons/photo-off';
	import IconRefresh from '@tabler/icons-svelte/icons/refresh';
	import IconUpload from '@tabler/icons-svelte/icons/upload';
	import { onMount, tick } from 'svelte';
	import type { AssetPageItem } from '#lib/api';
	import GalleryShell from '#lib/components/GalleryShell.svelte';
	import GalleryGrid from '#lib/components/gallery/GalleryGrid.svelte';
	import PhotoTile from '#lib/components/gallery/PhotoTile.svelte';
	import TimelineScrubber from '#lib/components/gallery/TimelineScrubber.svelte';
	import { gallery } from '#lib/gallery/gallery.svelte';
	import { gridDensity } from '#lib/gallery/grid-density.svelte';
	import { layout } from '#lib/gallery/layout.svelte';
	import {
		TIMELINE_GROUPING_OPTIONS,
		type TimelineGrouping
	} from '#lib/gallery/timeline-grouping';
	import { timelineGrouping } from '#lib/gallery/timeline-grouping.svelte';
	import { groupAssetsByTimeline } from '#lib/gallery/timeline-groups';
	import { session } from '#lib/session';
	import { upload } from '#lib/upload/upload.svelte';
	import { cn } from '#lib/utils';

	const groups = $derived(
		groupAssetsByTimeline(gallery.items, timelineGrouping.preference)
	);
	let pinnedLabel = $state<string | null>(null);
	const assetsAvailable = $derived.by(() => {
		const state = session.state;
		return state.status !== 'authenticated' || state.assetsAvailable;
	});
	const stripTitle = $derived.by(() => {
		if (
			!assetsAvailable ||
			(!gallery.hasLoaded && (gallery.status === 'idle' || gallery.status === 'loading')) ||
			gallery.status === 'error' ||
			groups.length === 0
		) {
			return 'Photos';
		}
		return pinnedLabel ?? groups[0].label;
	});
	const canLoadMore = $derived(
		gallery.status === 'ready' && gallery.nextCursor !== null
	);
	const pageSubtitle = $derived.by(() => {
		if (!assetsAvailable) return 'Library access restricted';
		if (gallery.status === 'error') return 'Could not load photos';
		if (!gallery.hasLoaded) return 'Loading library…';
		const count = gallery.items.length;
		const noun = count === 1 ? 'photo' : 'photos';
		const viewLabel = layout.preference === 'justified' ? 'Mosaic' : 'Grid';
		return `${count} ${noun} · ${viewLabel} view`;
	});

	let mainEl = $state<HTMLElement | null>(null);
	let scrubberActive = $state(false);
	let sentinel = $state<HTMLDivElement | null>(null);
	let observer: IntersectionObserver | null = null;
	// Nested dragenter/dragleave events are balanced with a counter so the
	// overlay does not flicker as the pointer crosses gallery tiles.
	let dragDepth = $state(0);
	// Some browsers advertise `Files` while dragging an element that started in
	// this window (for example a grid thumbnail), which would upload the cached
	// thumbnail. A drag that began here is never treated as an OS file drop.
	let internalDrag = false;
	const draggingFiles = $derived(dragDepth > 0);

	function hasFilePayload(event: DragEvent): boolean {
		if (internalDrag) return false;
		return event.dataTransfer?.types.includes('Files') ?? false;
	}

	function onDragStart() {
		internalDrag = true;
		dragDepth = 0;
	}

	function onDragEnd() {
		internalDrag = false;
		dragDepth = 0;
	}

	function onDragEnter(event: DragEvent) {
		if (!assetsAvailable || !hasFilePayload(event)) return;
		event.preventDefault();
		dragDepth += 1;
	}

	function onDragOver(event: DragEvent) {
		if (!assetsAvailable || !hasFilePayload(event)) return;
		event.preventDefault();
		if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
	}

	function onDragLeave(event: DragEvent) {
		// Only count leave events that matched an accepted enter; an internal or
		// unrelated drag must not decrement the counter.
		if (!hasFilePayload(event)) return;
		event.preventDefault();
		dragDepth = Math.max(0, dragDepth - 1);
	}

	function onDrop(event: DragEvent) {
		const filePayload = hasFilePayload(event);
		// Still prevent the browser from opening a dropped file when the library
		// is unavailable; only acceptance and uploading depend on access.
		if (filePayload) event.preventDefault();
		dragDepth = 0;
		if (!filePayload || !assetsAvailable) return;
		const files = event.dataTransfer?.files;
		if (files && files.length > 0) upload.addFiles(files);
	}

	function nextFrame(): Promise<void> {
		return new Promise((resolve) => requestAnimationFrame(() => resolve()));
	}

	/**
	 * Returns keyboard focus to the tile the viewer was opened from. The scroll
	 * offset is restored first and focus never scrolls the page, so a gallery
	 * opened well below the fold keeps both its position and its focus target.
	 */
	function updatePinnedGroup(mainEl?: HTMLElement): void {
		const container = mainEl ?? document.querySelector<HTMLElement>('main');
		if (!container || groups.length === 0) {
			pinnedLabel = null;
			return;
		}
		const sections = container.querySelectorAll<HTMLElement>('section.photo-group');
		if (sections.length === 0) {
			pinnedLabel = null;
			return;
		}
		const stripHeight =
			container.querySelector<HTMLElement>('.panel-strip')?.getBoundingClientRect().height || 56;
		const stripBottom = container.getBoundingClientRect().top + stripHeight;
		let current = groups[0].label;
		for (const section of sections) {
			if (section.getBoundingClientRect().top <= stripBottom + 4) {
				current = section.dataset.groupLabel ?? current;
			} else {
				break;
			}
		}
		pinnedLabel = current;
	}

	function focusOpenedTile(assetId: string | null): void {
		if (!assetId) return;
		const tile = document.querySelector<HTMLElement>(
			`a.tile[data-asset-id="${CSS.escape(assetId)}"]`
		);
		tile?.focus({ preventScroll: true });
	}

	onMount(() => {
		if (!assetsAvailable) return;

		let disposed = false;

		// The gallery reuses its owner-scoped cache when this mount is the
		// return from the viewer; every other mount starts a fresh first page.
		const restoreFocusId = gallery.consumeReturnedFromGallery();
		const restoring =
			restoreFocusId !== null && gallery.belongsToCurrentUser && gallery.hasLoaded;
		const restoreY = gallery.scrollY;

		// SvelteKit may scroll the outgoing page to the top while mounting. Keep
		// that transient position out of the remembered gallery offset.
		let suppressScroll = restoring;

		if (!restoring) void gallery.reload();

		const main = document.querySelector<HTMLElement>('main');
		const mainStyle = main ? getComputedStyle(main) : null;
		const scrollTarget: HTMLElement | null =
			main &&
			mainStyle &&
			(mainStyle.overflowY === 'auto' || mainStyle.overflowY === 'scroll')
				? main
				: null;

		function onScroll() {
			if (suppressScroll) return;
			gallery.recordScroll(scrollTarget ? scrollTarget.scrollTop : window.scrollY);
		}
		if (scrollTarget) {
			scrollTarget.addEventListener('scroll', onScroll, { passive: true });
		} else {
			window.addEventListener('scroll', onScroll, { passive: true });
		}

		if (restoring) {
			void (async () => {
				await tick();
				await nextFrame();
				await nextFrame();
				if (disposed) return;
				if (scrollTarget) scrollTarget.scrollTo(0, restoreY);
				else window.scrollTo(0, restoreY);
				await nextFrame();
				if (disposed) return;
				suppressScroll = false;
				focusOpenedTile(restoreFocusId);
			})();
		}

		if (sentinel) {
			observer = new IntersectionObserver(
				(entries) => {
					if (disposed) return;
					if (entries.some((entry) => entry.isIntersecting))
						void gallery.loadMore();
				},
				{ root: scrollTarget, rootMargin: '900px 0px' }
			);
			observer.observe(sentinel);
		}

		return () => {
			disposed = true;
			if (scrollTarget) {
				scrollTarget.removeEventListener('scroll', onScroll);
			} else {
				window.removeEventListener('scroll', onScroll);
			}
			observer?.disconnect();
			observer = null;
		};
	});

	// An observer callback only fires when intersection changes. Re-arm it after
	// each page so a sentinel that never left the generous margin keeps loading;
	// a pagination error waits for the explicit Retry button instead.
	$effect(() => {
		if (gallery.status !== 'ready') return;
		if (gallery.nextCursor === null) return;
		if (gallery.loadingMore || gallery.loadMoreError !== null) return;
		// Depend on the appended page even if the cursor text did not change.
		void gallery.items.length;
		if (!observer || !sentinel) return;
		observer.unobserve(sentinel);
		observer.observe(sentinel);
	});

	$effect(() => {
		void groups.length;
		void layout.preference;
		void timelineGrouping.preference;
		void tick().then(() => updatePinnedGroup());
	});
</script>

<svelte:head><title>Photos · Saefr</title></svelte:head>

<svelte:window
	ondragstart={onDragStart}
	ondragend={onDragEnd}
	ondragenter={onDragEnter}
	ondragover={onDragOver}
	ondragleave={onDragLeave}
	ondrop={onDrop}
/>

<GalleryShell
	title="Photos"
	{stripTitle}
	pageTitle="Photos"
	{pageSubtitle}
	active="photos"
	showLayoutToggle={true}
	showGroupBy={true}
	{scrubberActive}
	bind:mainEl
	onscroll={updatePinnedGroup}
>
	{#snippet pageActions()}
		{#if assetsAvailable && gallery.items.length > 0}
			<div
				role="group"
				aria-label="Layout mode"
				class="flex rounded-[10px] border border-border bg-muted p-[3px]"
			>
				<button
					type="button"
					aria-pressed={layout.preference === 'square'}
					onclick={() => layout.set('square')}
					class={cn(
						'h-7 cursor-pointer rounded-[7px] border px-2.5 text-[13px] transition-colors',
						layout.preference === 'square'
							? 'border-border bg-background font-medium text-foreground shadow-2xs'
							: 'border-transparent text-muted-foreground hover:text-foreground'
					)}
				>
					Grid
				</button>
				<button
					type="button"
					aria-pressed={layout.preference === 'justified'}
					onclick={() => layout.set('justified')}
					class={cn(
						'h-7 cursor-pointer rounded-[7px] border px-2.5 text-[13px] transition-colors',
						layout.preference === 'justified'
							? 'border-border bg-background font-medium text-foreground shadow-2xs'
							: 'border-transparent text-muted-foreground hover:text-foreground'
					)}
				>
					Mosaic
				</button>
			</div>

			<div
				role="group"
				aria-label="Group timeline by"
				class="hidden rounded-[10px] border border-border bg-muted p-[3px] sm:flex"
			>
				{#each TIMELINE_GROUPING_OPTIONS as option (option.value)}
					{@const active = timelineGrouping.preference === option.value}
					<button
						type="button"
						aria-pressed={active}
						onclick={() => timelineGrouping.set(option.value as TimelineGrouping)}
						class={cn(
							'h-7 cursor-pointer rounded-[7px] border px-2.5 text-[13px] transition-colors',
							active
								? 'border-border bg-background font-medium text-foreground shadow-2xs'
								: 'border-transparent text-muted-foreground hover:text-foreground'
						)}
					>
						{option.label}
					</button>
				{/each}
			</div>
		{/if}
	{/snippet}

	{#snippet overlay()}
		{#if assetsAvailable && gallery.status === 'ready'}
			<TimelineScrubber
				scrollContainer={mainEl}
				{groups}
				grouping={timelineGrouping.preference}
				layoutMode={layout.preference}
				photosPerRow={gridDensity.photosPerRow}
				onActiveChange={(active) => (scrubberActive = active)}
			/>
		{/if}
	{/snippet}
	{#if !assetsAvailable}
		<div class="state" role="status">
			<IconPhotoOff size={26} stroke={1.75} aria-hidden="true" />
			<h2>Photos unavailable</h2>
			<p>This account does not have access to the photo library.</p>
		</div>
	{:else if !gallery.hasLoaded && (gallery.status === 'idle' || gallery.status === 'loading')}
		<div class="skeleton-grid skeleton" aria-busy="true" role="status">
			<span class="sr-only">Loading photos…</span>
			{#each Array(15) as _, index (index)}
				<div class="skeleton-tile" aria-hidden="true"></div>
			{/each}
		</div>
	{:else if gallery.status === 'error'}
		<div class="state" role="alert">
			<IconPhotoOff size={26} stroke={1.75} aria-hidden="true" />
			<h2>Photos could not be loaded</h2>
			<p>{gallery.error?.message ?? 'Try again in a moment.'}</p>
			<button
				type="button"
				class="retry-button"
				onclick={() => void gallery.reload()}
			>
				<IconRefresh size={15} stroke={1.75} aria-hidden="true" />
				<span>Retry</span>
			</button>
		</div>
	{:else if gallery.status === 'ready' && gallery.items.length === 0}
		<div class="state">
			<IconPhoto size={26} stroke={1.75} aria-hidden="true" />
			<h2>No photos yet</h2>
			<p>Photos in this library will appear here.</p>
		</div>
	{:else}
		{#each groups as group, index (`${timelineGrouping.preference}:${group.key}`)}
			<section
				class="photo-group"
				data-group-key={group.key}
				data-group-label={group.label}
				aria-labelledby={`group-${group.key}`}
			>
				<h2 id={`group-${group.key}`} class:sr-only={index === 0}>{group.label}</h2>
				<GalleryGrid items={group.items} mode={layout.preference}>
					{#snippet children(item: AssetPageItem)}
						<PhotoTile {item} />
					{/snippet}
				</GalleryGrid>
			</section>
		{/each}
	{/if}

	<div bind:this={sentinel} class="sentinel" aria-hidden="true"></div>

	{#if canLoadMore}
		<div class="pagination">
			{#if gallery.loadingMore}
				<p role="status">Loading more photos…</p>
			{:else if gallery.loadMoreError}
				<div class="notice" role="alert">
					<span>{gallery.loadMoreError.message}</span>
					<button
						type="button"
						class="retry-button"
						onclick={() => void gallery.loadMore()}
					>
						<IconRefresh size={15} stroke={1.75} aria-hidden="true" />
						<span>Retry</span>
					</button>
				</div>
			{:else}
				<button
					type="button"
					class="text-action"
					onclick={() => void gallery.loadMore()}
				>
					Load more
				</button>
			{/if}
		</div>
	{/if}

	{#if draggingFiles}
		<div class="drop-overlay" role="status" aria-live="polite">
			<div class="drop-copy">
				<IconUpload size={28} stroke={1.75} aria-hidden="true" />
				<p>Drop photos to upload</p>
				<span>JPEG, PNG or WebP · up to 20 MiB</span>
			</div>
		</div>
	{/if}
</GalleryShell>

<style>
	.skeleton-grid {
		display: grid;
		grid-template-columns: repeat(5, minmax(0, 1fr));
		gap: 4px;
	}

	.photo-group {
		margin: 0;
	}

	h2 {
		display: flex;
		align-items: center;
		height: 40px;
		margin: 0;
		color: var(--foreground);
		font-family: var(--font-family);
		font-size: 14px;
		font-weight: var(--font-semibold);
		line-height: 20px;
		letter-spacing: 0;
	}

	.skeleton-tile {
		aspect-ratio: 1;
		border-radius: var(--radius-sm);
		background: var(--muted);
	}

	.state {
		display: grid;
		justify-items: center;
		gap: 10px;
		padding: 84px 20px;
		color: var(--muted-foreground);
		text-align: center;
	}

	.state h2 {
		margin: 0;
		color: var(--foreground);
		font-family: var(--font-family);
		font-size: var(--text-card-title);
		font-weight: var(--font-semibold);
		line-height: 23px;
		letter-spacing: -0.2px;
	}

	.state p {
		max-width: 38ch;
		margin: 0;
		font-size: var(--text-supporting);
		font-weight: var(--font-regular);
		line-height: 20px;
		letter-spacing: 0;
	}

	.sentinel {
		height: 1px;
	}

	.drop-overlay {
		position: fixed;
		z-index: 60;
		inset: 0;
		display: grid;
		place-items: center;
		background: var(--drop-overlay);
		pointer-events: none;
	}

	.drop-copy {
		display: grid;
		justify-items: center;
		gap: 8px;
		padding: 32px;
		color: var(--foreground);
		text-align: center;
	}

	.drop-copy p {
		margin: 0;
		font-family: var(--font-family);
		font-size: var(--text-card-title);
		font-weight: var(--font-semibold);
		line-height: 23px;
		letter-spacing: -0.2px;
	}

	.drop-copy span {
		color: var(--muted-foreground);
		font-size: var(--text-metadata);
		font-weight: var(--font-regular);
		line-height: 18px;
		letter-spacing: 0.1px;
	}

	.pagination {
		display: flex;
		justify-content: center;
		padding: 8px 0 4px;
	}

	.pagination p {
		margin: 0;
		color: var(--muted-foreground);
		font-size: 13px;
	}

	.notice {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		width: 100%;
		color: var(--destructive);
		font-size: 13px;
	}

	.text-action {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		min-height: 44px;
		padding: 0 4px;
		border: 0;
		color: var(--foreground);
		background: none;
		cursor: pointer;
	}

	.text-action:hover {
		opacity: 0.8;
	}

	.retry-button {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
		min-height: 38px;
		padding: 0 14px;
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		color: var(--foreground);
		background: var(--card);
		font-family: var(--font-family);
		font-size: var(--text-button);
		font-weight: var(--font-medium);
		cursor: pointer;
		transition: background-color 100ms var(--ease-out);
	}

	.retry-button:hover {
		background: var(--accent);
	}

	.retry-button:focus-visible {
		outline: 2px solid var(--ring);
		outline-offset: 2px;
	}

	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		padding: 0;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
		border: 0;
	}

	@media (max-width: 1299px) {
		.skeleton-grid {
			grid-template-columns: repeat(4, minmax(0, 1fr));
		}
	}

	@media (max-width: 599px) {
		.skeleton-grid {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}

		.state {
			padding: 64px 16px;
		}
	}

	@media (max-width: 360px) {
		.skeleton-grid {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}
</style>
