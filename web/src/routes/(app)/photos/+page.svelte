<script lang="ts">
	import IconPhoto from '@tabler/icons-svelte/icons/photo';
	import IconPhotoOff from '@tabler/icons-svelte/icons/photo-off';
	import IconRefresh from '@tabler/icons-svelte/icons/refresh';
	import IconUpload from '@tabler/icons-svelte/icons/upload';
	import { onMount, tick } from 'svelte';
	import {
		ApiRequestError,
		bulkRestoreAssets,
		bulkTrashAssets,
		type ApiError,
		type AssetPageItem
	} from '#lib/api';
	import BulkActionBar from '#lib/components/bulk/BulkActionBar.svelte';
	import GalleryShell from '#lib/components/GalleryShell.svelte';
	import GalleryGrid from '#lib/components/gallery/GalleryGrid.svelte';
	import PhotoTile from '#lib/components/gallery/PhotoTile.svelte';
	import TimelineScrubber from '#lib/components/gallery/TimelineScrubber.svelte';
	import SelectionCheckbox from '#lib/components/selection/SelectionCheckbox.svelte';
	import { toast } from '#lib/feedback/toast.svelte';
	import { gallery } from '#lib/gallery/gallery.svelte';
	import { gridDensity } from '#lib/gallery/grid-density.svelte';
	import { layout } from '#lib/gallery/layout.svelte';
	import { createAssetSelection } from '#lib/gallery/selection.svelte';
	import { timelineGrouping } from '#lib/gallery/timeline-grouping.svelte';
	import { groupAssetsByTimeline } from '#lib/gallery/timeline-groups';
	import { session } from '#lib/session';
	import { upload } from '#lib/upload/upload.svelte';

	const groups = $derived(
		groupAssetsByTimeline(gallery.items, timelineGrouping.preference)
	);
	const selection = createAssetSelection();
	const orderedIds = $derived(groups.flatMap((group) => group.items.map((item) => item.id)));
	const allSelected = $derived(
		orderedIds.length > 0 && orderedIds.every((id) => selection.has(id))
	);
	let bulkBusy = $state(false);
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
			return '';
		}
		return pinnedLabel ?? '';
	});
	const memoriesSubtitle = $derived.by(() => {
		if (!assetsAvailable) return 'Library access restricted';
		if (gallery.status === 'error') return 'Could not load memories';
		if (!gallery.hasLoaded && (gallery.status === 'idle' || gallery.status === 'loading')) {
			return 'Loading memories…';
		}
		const count = gallery.total;
		return `${count} ${count === 1 ? 'memory' : 'memories'} captured`;
	});
	const canLoadMore = $derived(
		gallery.status === 'ready' && gallery.nextCursor !== null
	);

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
		let current: string | null = null;
		for (const section of sections) {
			const headingRect = section.querySelector('h2')?.getBoundingClientRect();
			const triggerY =
				headingRect && headingRect.height > 0
					? headingRect.bottom
					: section.getBoundingClientRect().top;
			if (triggerY <= stripBottom + 4) {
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

	function errorOf(caught: unknown): ApiError {
		if (caught instanceof ApiRequestError) return caught.api;
		return {
			status: 0,
			message: 'Something went wrong. Try again in a moment.',
			kind: 'network'
		};
	}

	function selectionNoun(count: number): string {
		return count === 1 ? 'photo' : 'photos';
	}

	function toggleSelection(id: string, event: { shiftKey: boolean }): void {
		selection.toggle(id, event.shiftKey, orderedIds);
	}

	function onSelectionKeydown(event: KeyboardEvent): void {
		if (event.key !== 'Escape' || event.defaultPrevented) return;
		if (event.target instanceof HTMLElement) {
			const tag = event.target.tagName;
			if (
				tag === 'INPUT' ||
				tag === 'TEXTAREA' ||
				tag === 'SELECT' ||
				event.target.isContentEditable
			)
				return;
		}
		if (selection.count === 0) return;
		event.preventDefault();
		selection.clear();
	}

	async function undoBulkTrash(ids: string[]): Promise<void> {
		try {
			const result = await bulkRestoreAssets(ids);
			toast.show({
				title: `Restored ${result.affectedCount} ${selectionNoun(result.affectedCount)}`,
				description: 'The photos are back in your library.',
				variant: 'success',
				duration: 4500
			});
			void gallery.reload();
		} catch (caught) {
			const api = errorOf(caught);
			if (api.status === 401) {
				session.expire();
				return;
			}
			toast.show({
				title: 'Could not restore photos',
				description:
					api.status === 0
						? 'Could not confirm the restore. Check Trash before trying again.'
						: api.message,
				variant: 'error',
				duration: 0
			});
		}
	}

	async function moveSelectionToTrash(): Promise<void> {
		if (bulkBusy || selection.count === 0) return;
		const ids = [...selection.ids];
		bulkBusy = true;

		try {
			const result = await bulkTrashAssets(ids);
			if (result.affectedCount > 0) {
				gallery.removeItems(result.affectedIds);
				selection.clear();
				toast.show({
					title: `Moved ${result.affectedCount} ${selectionNoun(result.affectedCount)} to Trash`,
					description: 'You can undo this from this notification.',
					actionLabel: 'Undo',
					onAction: () => void undoBulkTrash(result.affectedIds),
					variant: 'success',
					duration: 6500
				});
			} else {
				selection.retain(orderedIds);
				toast.show({
					title: 'Nothing was moved',
					description:
						'Those photos are no longer available in this view. Refresh and try again.',
					variant: 'info',
					duration: 4500
				});
				void gallery.reload();
			}
		} catch (caught) {
			const api = errorOf(caught);
			if (api.status === 401) {
				session.expire();
				return;
			}
			toast.show({
				title: 'Could not move photos to Trash',
				description:
					api.status === 0
						? 'Could not confirm the move. Refresh before trying again.'
						: api.message,
				variant: 'error',
				duration: 0
			});
		} finally {
			bulkBusy = false;
		}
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
	onkeydown={onSelectionKeydown}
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
	active="photos"
	showLayoutToggle={true}
	showGroupBy={true}
	{scrubberActive}
	bind:mainEl
	onscroll={updatePinnedGroup}
>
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

	<div class="pb-3 pr-10 lg:-mt-7">
		<h1 class="m-0 text-2xl leading-tight font-medium tracking-[-0.02em] text-foreground">
			Photos
		</h1>
		<p class="mt-0.5 mb-0 text-[13.5px] text-muted-foreground">{memoriesSubtitle}</p>
	</div>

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
		{#each groups as group (`${timelineGrouping.preference}:${group.key}`)}
			{@const groupIds = group.items.map((item) => item.id)}
			{@const groupSelected = selection.hasAll(groupIds)}
			<section
				class="photo-group"
				data-group-key={group.key}
				data-group-label={group.label}
				aria-labelledby={`group-${group.key}`}
			>
				<h2 id={`group-${group.key}`}>
					<span class="group-select">
						<SelectionCheckbox
							checked={groupSelected}
							label={groupSelected
								? `Deselect all photos from ${group.label}`
								: `Select all photos from ${group.label}`}
							tone="heading"
							class="size-6"
							onclick={() => selection.toggleGroup(groupIds)}
						/>
					</span>
					<span>{group.label}</span>
				</h2>
				<GalleryGrid items={group.items} mode={layout.preference}>
					{#snippet children(item: AssetPageItem)}
						<PhotoTile
							{item}
							selected={selection.has(item.id)}
							selectionActive={selection.count > 0}
							onselect={(event) => toggleSelection(item.id, event)}
						/>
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

	{#if selection.count > 0}
		<BulkActionBar
			mode="photos"
			count={selection.count}
			{allSelected}
			busy={bulkBusy}
			onSelectAll={() => selection.selectAll(orderedIds)}
			onClear={() => selection.clear()}
			onTrash={() => void moveSelectionToTrash()}
		/>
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
		gap: 14px;
		height: 40px;
		margin: 0;
		color: var(--foreground);
		font-family: var(--font-family);
		font-size: 14px;
		font-weight: var(--font-semibold);
		line-height: 20px;
		letter-spacing: 0;
	}

	/* The mark reserves its slot so revealing it never shifts the date label. */
	.group-select {
		display: inline-flex;
		opacity: 0;
		pointer-events: none;
		transition: opacity var(--duration-fast) var(--ease-out);
	}

	.photo-group:hover .group-select {
		opacity: 1;
		pointer-events: auto;
	}

	/* Clicking with a mouse must not pin the mark; only keyboard focus does. */
	:global(.group-select:has(button:focus-visible)) {
		opacity: 1;
		pointer-events: auto;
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

	@media (prefers-reduced-motion: reduce) {
		.group-select {
			transition: none;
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
