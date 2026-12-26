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
	import BulkConfirmDialog from '#lib/components/bulk/BulkConfirmDialog.svelte';
	import GalleryShell from '#lib/components/GalleryShell.svelte';
	import GalleryGrid from '#lib/components/gallery/GalleryGrid.svelte';
	import PhotoTile from '#lib/components/gallery/PhotoTile.svelte';
	import TimelineScrubber from '#lib/components/gallery/TimelineScrubber.svelte';
	import SelectionCheckbox from '#lib/components/selection/SelectionCheckbox.svelte';
	import { toast } from '#lib/feedback/toast.svelte';
	import { isBulkChunkError, runBulkInChunks } from '#lib/gallery/bulk-actions';
	import { gallery } from '#lib/gallery/gallery.svelte';
	import { gridDensity } from '#lib/gallery/grid-density.svelte';
	import { layout } from '#lib/gallery/layout.svelte';
	import { photosSelection } from '#lib/gallery/selection.svelte';
	import { timelineGrouping } from '#lib/gallery/timeline-grouping.svelte';
	import { groupAssetsByTimeline } from '#lib/gallery/timeline-groups';
	import { session } from '#lib/session';
	import { upload } from '#lib/upload/upload.svelte';

	const groups = $derived(
		groupAssetsByTimeline(gallery.items, timelineGrouping.preference)
	);
	// Module-scoped so the selection survives opening a photo in the
	// viewer route and coming back; cleared on fresh mounts in onMount.
	const selection = photosSelection;
	const orderedIds = $derived(
		groups.flatMap((group) => group.items.map((item) => item.id))
	);
	const selectionActive = $derived(selection.count > 0);
	const allSelected = $derived(
		orderedIds.length > 0 && selection.hasAll(orderedIds)
	);
	const assetsAvailable = $derived.by(() => {
		const state = session.state;
		return state.status !== 'authenticated' || state.assetsAvailable;
	});
	const showSelectionBar = $derived(selectionActive && assetsAvailable);
	let pinnedLabel = $state<string | null>(null);
	let pinnedGroupKey = $state<string | null>(null);
	const pinnedGroup = $derived(
		pinnedGroupKey ? (groups.find((group) => group.key === pinnedGroupKey) ?? null) : null
	);
	let trashConfirmOpen = $state(false);
	let bulkBusy = $state(false);
	let bulkError = $state('');
	let shownShiftHint = false;
	let prevSelectionCount = 0;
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

	// Selection must stay honest when pagination, refreshes, or removals change
	// the loaded items on screen.
	$effect(() => {
		selection.retain(gallery.items.map((item) => item.id));
	});

	// Teach the Shift-click range gesture once, on the first tile selection.
	$effect(() => {
		const count = selection.count;
		if (count === 1 && prevSelectionCount === 0 && !shownShiftHint) {
			shownShiftHint = true;
			toast.show({
				title: 'Hold Shift and click to select many items at once',
				variant: 'info',
				duration: 3200
			});
		}
		prevSelectionCount = count;
	});

	function apiErrorOf(caught: unknown): ApiError | null {
		return caught instanceof ApiRequestError ? caught.api : null;
	}

	function openBulkTrash(): void {
		if (bulkBusy || selection.count === 0) return;
		bulkError = '';
		trashConfirmOpen = true;
	}

	function cancelBulkTrash(): void {
		if (bulkBusy) return;
		trashConfirmOpen = false;
		bulkError = '';
	}

	async function confirmBulkTrash(): Promise<void> {
		if (bulkBusy || selection.count === 0) return;
		const requestedIds = [...selection.ids];
		bulkBusy = true;
		bulkError = '';

		try {
			const result = await runBulkInChunks(requestedIds, (chunk) =>
				bulkTrashAssets(chunk)
			);
			gallery.removeItems(result.affectedIds);
			selection.clear();
			trashConfirmOpen = false;

			if (result.affectedCount === 0) {
				toast.show({
					title: 'No photos moved to Trash',
					description: 'Refresh and try again.',
					variant: 'info'
				});
				void gallery.reload();
				return;
			}

			const affectedIds = result.affectedIds;
			const count = result.affectedCount;
			toast.show({
				title:
					count === result.requestedCount
						? `${count} moved to Trash`
						: `Moved ${count} of ${result.requestedCount} to Trash`,
				description:
					count === 1
						? 'You can restore it from Trash if you change your mind.'
						: 'You can restore them from Trash if you change your mind.',
				actionLabel: 'Undo',
				variant: 'success',
				onAction: () => undoBulkTrash(affectedIds)
			});
		} catch (caught) {
			if (isBulkChunkError(caught)) {
				// Keep the UI honest about the IDs the server already moved, and
				// leave the remaining selection ready for a retry.
				gallery.removeItems(caught.partial.affectedIds);
				selection.retain(caught.remainingIds);
				const api = apiErrorOf(caught.cause);
				if (api?.status === 401) {
					session.expire();
					return;
				}
				const message =
					api?.message ??
					'Some photos could not be moved to Trash. Try again in a moment.';
				if (trashConfirmOpen) bulkError = message;
				else
					toast.show({
						title: 'Could not move photos to Trash',
						description: message,
						variant: 'error'
					});
				return;
			}
			const api = apiErrorOf(caught);
			if (api?.status === 401) {
				session.expire();
				return;
			}
			const message =
				api?.message ?? 'Something went wrong. Try again in a moment.';
			if (trashConfirmOpen) bulkError = message;
			else
				toast.show({
					title: 'Could not move photos to Trash',
					description: message,
					variant: 'error'
				});
		} finally {
			bulkBusy = false;
		}
	}

	async function undoBulkTrash(ids: readonly string[]): Promise<void> {
		try {
			const result = await runBulkInChunks(ids, (chunk) =>
				bulkRestoreAssets(chunk)
			);
			await gallery.reload();
			if (result.affectedCount === 0) {
				toast.show({
					title: 'No photos restored',
					description: 'Refresh and try again.',
					variant: 'info'
				});
				return;
			}
			toast.show({
				title:
					result.affectedCount === result.requestedCount
						? `${result.affectedCount} restored`
						: `Restored ${result.affectedCount} of ${result.requestedCount}`,
				variant: 'success'
			});
		} catch (caught) {
			const partial = isBulkChunkError(caught) ? caught.partial : null;
			if (partial && partial.affectedCount > 0) void gallery.reload();
			const api = apiErrorOf(isBulkChunkError(caught) ? caught.cause : caught);
			if (api?.status === 401) {
				session.expire();
				return;
			}
			toast.show({
				title: 'Could not undo',
				description:
					api?.message ??
					'Some photos may still be in Trash. Refresh to check.',
				variant: 'error'
			});
		}
	}

	function isEditableTarget(target: EventTarget | null): boolean {
		if (!(target instanceof HTMLElement)) return false;
		const tag = target.tagName;
		if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
		return target.isContentEditable;
	}

	function onWindowKeydown(event: KeyboardEvent): void {
		if (isEditableTarget(event.target)) return;
		if (event.defaultPrevented) return;

		if (event.key === 'Escape') {
			// The Trash confirmation dialog handles its own Escape first. If it is
			// open, Escape must never clear the selection underneath it.
			if (trashConfirmOpen) return;
			if (selectionActive && !bulkBusy) {
				event.preventDefault();
				selection.clear();
			}
			return;
		}

		if (
			(event.metaKey || event.ctrlKey) &&
			event.key.toLowerCase() === 'a' &&
			!trashConfirmOpen &&
			assetsAvailable &&
			orderedIds.length > 0
		) {
			event.preventDefault();
			selection.selectAll(orderedIds);
		}
	}

	function onGridBackgroundClick(event: MouseEvent): void {
		if (!selectionActive || bulkBusy || trashConfirmOpen) return;
		const target = event.target as HTMLElement | null;
		if (!target) return;
		if (
			target.closest(
				'.tile-frame, .group-header, button, a, input, [role="checkbox"], [role="menu"], [role="dialog"]'
			)
		) {
			return;
		}
		selection.clear();
	}

	function nextFrame(): Promise<void> {
		return new Promise((resolve) => requestAnimationFrame(() => resolve()));
	}

	/**
	 * Keeps the sticky strip title in sync with the timeline section currently
	 * passing under it, so the pinned group label survives long scrolls.
	 */
	function updatePinnedGroup(mainEl?: HTMLElement): void {
		const container = mainEl ?? document.querySelector<HTMLElement>('main');
		if (!container || groups.length === 0) {
			pinnedLabel = null;
			pinnedGroupKey = null;
			return;
		}
		const sections = container.querySelectorAll<HTMLElement>('section.photo-group');
		if (sections.length === 0) {
			pinnedLabel = null;
			pinnedGroupKey = null;
			return;
		}
		const stripHeight =
			container.querySelector<HTMLElement>('.panel-strip')?.getBoundingClientRect().height || 42;
		const stripBottom = container.getBoundingClientRect().top + stripHeight;
		let current: string | null = null;
		let currentKey: string | null = null;
		for (const section of sections) {
			const headingRect = section.querySelector('h2')?.getBoundingClientRect();
			const triggerY =
				headingRect && headingRect.height > 0
					? headingRect.bottom
					: section.getBoundingClientRect().top;
			if (triggerY <= stripBottom + 4) {
				current = section.dataset.groupLabel ?? current;
				currentKey = section.dataset.groupKey ?? currentKey;
			} else {
				break;
			}
		}
		pinnedLabel = current;
		pinnedGroupKey = currentKey;
	}

	function focusOpenedTile(assetId: string | null): void {
		if (!assetId) return;
		const tile = document.querySelector<HTMLElement>(
			`a.tile[data-asset-id="${CSS.escape(assetId)}"]`
		);
		tile?.focus({ preventScroll: true });
	}

	onMount(() => {
		gallery.enterPhotosRoute();
		if (!assetsAvailable) {
			return () => gallery.leavePhotosRoute();
		}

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

		// A fresh mount is a new visit: drop any selection left over from a
		// previous one. A viewer return (restoring) keeps it intact.
		if (!restoring) selection.clear();

		if (!restoring) void gallery.reload();
		else gallery.resumeDeferredRefreshes();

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
			gallery.leavePhotosRoute();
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
	onkeydown={onWindowKeydown}
	ondragstart={onDragStart}
	ondragend={onDragEnd}
	ondragenter={onDragEnter}
	ondragover={onDragOver}
	ondragleave={onDragLeave}
	ondrop={onDrop}
/>

{#snippet selectionBar()}
	{#if showSelectionBar}
		<BulkActionBar
			mode="photos"
			count={selection.count}
			totalLoaded={orderedIds.length}
			{allSelected}
			busy={bulkBusy}
			busyAction={bulkBusy ? 'trash' : null}
			onClear={() => {
				if (!bulkBusy) selection.clear();
			}}
			onToggleSelectAll={() => {
				if (allSelected) selection.clear();
				else selection.selectAll(orderedIds);
			}}
			onTrash={openBulkTrash}
		/>
	{/if}
{/snippet}

{#snippet stripTitlePrefix()}
	{#if pinnedGroup}
		{@const pinnedIds = pinnedGroup.items.map((item) => item.id)}
		{@const pinnedState = selection.groupState(pinnedIds)}
		{@const pinnedAll = pinnedState === 'all'}
		<div
			class="group-header strip-group-header"
			class:all-selected={pinnedAll}
			class:some-selected={pinnedState === 'some'}
		>
			<span class="group-check">
				<SelectionCheckbox
					tone="heading"
					size="md"
					checked={pinnedAll}
					indeterminate={pinnedState === 'some'}
					label={pinnedAll
						? `Deselect all in ${pinnedGroup.label}`
						: `Select all in ${pinnedGroup.label}`}
					onclick={() => selection.toggleGroup(pinnedIds)}
				/>
			</span>
			<span class="strip-title min-w-0 truncate text-[15px] font-medium text-foreground">
				{stripTitle}
			</span>
		</div>
	{:else}
		<span class="strip-title min-w-0 truncate text-[15px] font-medium text-foreground">
			{stripTitle}
		</span>
	{/if}
{/snippet}

<GalleryShell
	title="Photos"
	{stripTitle}
	active="photos"
	showLayoutToggle={true}
	showGroupBy={true}
	{scrubberActive}
	bind:mainEl
	onscroll={updatePinnedGroup}
	{stripTitlePrefix}
	selectionBar={showSelectionBar ? selectionBar : undefined}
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
		<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
		<div class="gallery-grid-region" onclick={onGridBackgroundClick}>
			{#each groups as group (`${timelineGrouping.preference}:${group.key}`)}
				{@const groupIds = group.items.map((item) => item.id)}
				{@const groupState = selection.groupState(groupIds)}
				<section
					class="photo-group"
					data-group-key={group.key}
					data-group-label={group.label}
					aria-labelledby={`group-${group.key}`}
				>
					<div
						class="group-header"
						class:all-selected={groupState === 'all'}
						class:some-selected={groupState === 'some'}
					>
						<span class="group-check">
							<SelectionCheckbox
								tone="heading"
								size="md"
								checked={groupState === 'all'}
								indeterminate={groupState === 'some'}
								label={groupState === 'all'
									? `Deselect all in ${group.label}`
									: `Select all in ${group.label}`}
								onclick={() => selection.toggleGroup(groupIds)}
							/>
						</span>
						<h2 id={`group-${group.key}`}>{group.label}</h2>
					</div>
					<GalleryGrid items={group.items} mode={layout.preference}>
						{#snippet children(item: AssetPageItem)}
							<PhotoTile
								{item}
								{selectionActive}
								selected={selection.has(item.id)}
								onToggleSelect={(id, shiftKey) =>
									selection.toggle(id, shiftKey, orderedIds)}
							/>
						{/snippet}
					</GalleryGrid>
				</section>
			{/each}
		</div>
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

{#if trashConfirmOpen}
	<BulkConfirmDialog
		mode="trash"
		count={selection.count}
		busy={bulkBusy}
		error={bulkError}
		onCancel={cancelBulkTrash}
		onConfirm={() => void confirmBulkTrash()}
	/>
{/if}

<style>
	.skeleton-grid {
		display: grid;
		grid-template-columns: repeat(5, minmax(0, 1fr));
		gap: 4px;
	}

	.photo-group {
		margin: 0;
	}

	.group-header {
		position: relative;
		display: inline-flex;
		width: fit-content;
		max-width: 100%;
		height: 40px;
		align-items: center;
		padding-right: 12px;
	}

	/* Align the 22px group circle on the exact same vertical X-axis (left: 10px)
	   as the 22px photo tile checkbox directly beneath it (top-2.5 left-2.5). */
	.group-check {
		position: absolute;
		top: 50%;
		left: 10px;
		z-index: 2;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		opacity: 0;
		pointer-events: none;
		transform: translateY(-50%);
		/* Fade in sync with the title slide (same duration/easing below),
		   so the tick is fully appeared exactly as the text shift ends. */
		transition: opacity 180ms var(--ease-out);
	}

	.group-header:hover .group-check,
	.group-header:has(:focus-visible) .group-check,
	.photo-group:hover .group-check,
	.group-header.all-selected .group-check,
	.group-header.some-selected .group-check {
		opacity: 1;
		pointer-events: auto;
		transform: translateY(-50%);
	}

	/* When the heading tick appears, the date title slides right to make
	   room for it (and slides back when the tick hides) — like Google
	   Photos. The tick itself still appears instantly; only the title
	   text animates. */
	.group-header h2,
	.strip-group-header .strip-title {
		transition: transform 180ms var(--ease-out);
	}

	.group-header:hover h2,
	.group-header:has(:focus-visible) h2,
	.photo-group:hover h2,
	.group-header.all-selected h2,
	.group-header.some-selected h2,
	.strip-group-header:hover .strip-title,
	.strip-group-header:has(:focus-visible) .strip-title,
	.strip-group-header.all-selected .strip-title,
	.strip-group-header.some-selected .strip-title {
		transform: translateX(40px);
	}

	.strip-group-header {
		height: 36px;
		padding-right: 12px;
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

	@media (prefers-reduced-motion: reduce) {
		.group-check,
		.group-header h2 {
			transition: none;
		}
	}
</style>
