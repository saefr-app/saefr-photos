<script lang="ts">
	import IconCheck from '@tabler/icons-svelte/icons/check';
	import IconRefresh from '@tabler/icons-svelte/icons/refresh';
	import { onMount, tick } from 'svelte';
	import {
		ApiRequestError,
		bulkDeleteAssets,
		bulkRestoreAssets,
		lifecycleEtag,
		permanentlyDeleteAsset,
		type ApiError,
		type TrashPageItem
	} from '#lib/api';
	import BulkActionBar from '#lib/components/bulk/BulkActionBar.svelte';
	import BulkConfirmDialog from '#lib/components/bulk/BulkConfirmDialog.svelte';
	import GalleryShell from '#lib/components/GalleryShell.svelte';
	import GalleryGrid from '#lib/components/gallery/GalleryGrid.svelte';
	import DeletePermanentlyDialog from '#lib/components/trash/DeletePermanentlyDialog.svelte';
	import TrashTile from '#lib/components/trash/TrashTile.svelte';
	import PhotoViewer from '#lib/components/viewer/PhotoViewer.svelte';
	import { toast } from '#lib/feedback/toast.svelte';
	import { isBulkChunkError, runBulkInChunks } from '#lib/gallery/bulk-actions';
	import { layout } from '#lib/gallery/layout.svelte';
	import { neighborAssets } from '#lib/gallery/navigation';
	import { createAssetSelection } from '#lib/gallery/selection.svelte';
	import { session } from '#lib/session';
	import { trash } from '#lib/trash/trash.svelte';

	const assetsAvailable = $derived.by(() => {
		const state = session.state;
		return state.status !== 'authenticated' || state.assetsAvailable;
	});
	const retentionDays = $derived(session.user?.trashRetentionDays ?? 30);
	const retentionNote = $derived(
		retentionDays === 0
			? 'Automatic deletion is off. Items stay in Trash until you delete them permanently.'
			: `Items are permanently deleted ${retentionDays} ${retentionDays === 1 ? 'day' : 'days'} after moving to Trash.`
	);
	const selection = createAssetSelection();
	const orderedIds = $derived(trash.items.map((item) => item.id));
	const selectionActive = $derived(selection.count > 0);
	const allSelected = $derived(
		orderedIds.length > 0 && selection.hasAll(orderedIds)
	);
	const canLoadMore = $derived(
		trash.status === 'ready' && trash.nextCursor !== null
	);
	const showLayoutToggle = $derived(
		assetsAvailable && trash.status === 'ready' && trash.items.length > 0
	);
	const pageSubtitle = $derived.by(() => {
		if (!assetsAvailable) return 'Trash access restricted';
		if (trash.status === 'error') return 'Could not load Trash';
		if (!trash.hasLoaded) return 'Loading Trash…';
		const count = trash.total;
		return count === 0
			? 'No items in Trash'
			: `${count} ${count === 1 ? 'item' : 'items'} in Trash`;
	});

	let viewerAssetId = $state<string | null>(null);
	let deleteTarget = $state<TrashPageItem | null>(null);
	let deleteBusy = $state(false);
	let deleteError = $state('');
	let pendingNotice = $state(false);
	let bulkDeleteOpen = $state(false);
	let bulkBusy = $state(false);
	let bulkBusyAction = $state<'restore' | 'delete' | null>(null);
	let bulkError = $state('');
	const showSelectionBar = $derived(
		selectionActive && assetsAvailable && viewerAssetId === null
	);

	// Selection must stay honest when pagination, refreshes, or removals change
	// the loaded Trash rows.
	$effect(() => {
		selection.retain(trash.items.map((item) => item.id));
	});

	let sentinel = $state<HTMLDivElement | null>(null);
	let observer: IntersectionObserver | null = null;
	let grid = $state<HTMLDivElement | null>(null);
	let stateHeading = $state<HTMLHeadingElement | null>(null);
	let trashHeaderEl = $state<HTMLElement | null>(null);
	let headerScrolledOut = $state(false);

	const stripTitle = $derived(headerScrolledOut ? 'Trash' : '');

	function updateTrashHeaderScroll(container?: HTMLElement): void {
		const main = container ?? document.querySelector<HTMLElement>('main');
		if (!main || !trashHeaderEl) {
			headerScrolledOut = false;
			return;
		}
		const stripHeight =
			main.querySelector<HTMLElement>('.panel-strip')?.getBoundingClientRect().height || 42;
		const mainTop = main.getBoundingClientRect().top;
		const headerBottom = trashHeaderEl.getBoundingClientRect().bottom;
		if (mainTop === 0 && headerBottom === 0) {
			headerScrolledOut = main.scrollTop > 40;
			return;
		}
		headerScrolledOut = headerBottom <= mainTop + stripHeight;
	}

	function tileNodes(): HTMLElement[] {
		if (!grid) return [];
		return Array.from(grid.querySelectorAll<HTMLElement>('[data-trash-item]'));
	}

	/** Fallback for an empty or failed list: its visible state heading. */
	async function focusStateHeading(): Promise<void> {
		await tick();
		stateHeading?.focus();
	}

	/** A refresh can replace the whole list; resume at its first tile. */
	async function focusAfterRefresh(): Promise<void> {
		await tick();
		const first = tileNodes()[0];
		if (first) first.focus();
		else await focusStateHeading();
	}

	async function focusAfterViewerClose(targetId: string | null): Promise<void> {
		await tick();
		if (targetId && grid) {
			const tile = grid.querySelector<HTMLElement>(
				`[data-trash-item="${CSS.escape(targetId)}"]`
			);
			if (tile) {
				tile.focus({ preventScroll: true });
				return;
			}
		}
		const first = tileNodes()[0];
		if (first) first.focus({ preventScroll: true });
		else await focusStateHeading();
	}

	function errorOf(caught: unknown): ApiError {
		if (caught instanceof ApiRequestError) return caught.api;
		return {
			status: 0,
			message: 'Something went wrong. Try again in a moment.',
			kind: 'network'
		};
	}

	function openViewer(item: TrashPageItem): void {
		viewerAssetId = item.id;
	}

	async function closeViewer(): Promise<void> {
		const closingId = viewerAssetId;
		viewerAssetId = null;
		await focusAfterViewerClose(closingId);
	}

	function openDelete(item: TrashPageItem): void {
		deleteError = '';
		deleteTarget = item;
	}

	function cancelDelete(): void {
		if (deleteBusy) return;
		deleteTarget = null;
		deleteError = '';
	}

	async function confirmDelete(): Promise<void> {
		const item = deleteTarget;
		if (!item || deleteBusy) return;
		deleteBusy = true;
		deleteError = '';

		const neighbors = neighborAssets(trash.items, item.id);
		const nextViewerId =
			neighbors?.next?.id ?? neighbors?.previous?.id ?? null;

		try {
			const result = await permanentlyDeleteAsset(
				item.id,
				lifecycleEtag(item.id, item.lifecycle_version)
			);
			const pending =
				result.status === 202 || result.receipt?.status === 'pending';

			trash.removeItem(item.id);
			deleteTarget = null;

			if (pending) {
				// 202 is accepted-but-unfinished. It is not a completed deletion and
				// it does not schedule an automatic retry.
				pendingNotice = true;
				toast.show({
					title: 'Deletion accepted',
					description:
						'Storage has not confirmed completion. Track it in Pending deletions.',
					variant: 'error',
					duration: 0
				});
			} else {
				toast.show({
					title: 'Photo deleted permanently',
					description: `${item.filename} was deleted.`,
					variant: 'success',
					duration: 4500
				});
			}

			if (viewerAssetId === item.id) {
				viewerAssetId = nextViewerId;
				if (nextViewerId === null) await focusStateHeading();
			} else if (trash.items.length === 0) {
				await focusStateHeading();
			}
		} catch (caught) {
			const api = errorOf(caught);
			if (api.status === 401) {
				session.expire();
				return;
			}
			if (api.status === 412) {
				deleteTarget = null;
				await trash.reload();
				// A failed reload leaves the error screen visible; do not announce a
				// refresh that did not happen.
				if (trash.status === 'ready') {
					toast.show({
						title: 'Photo changed',
						description: 'Trash was refreshed. Review it and try again.',
						variant: 'error',
						duration: 0
					});
					if (
						viewerAssetId &&
						!trash.items.some((entry) => entry.id === viewerAssetId)
					) {
						viewerAssetId = null;
						await focusAfterRefresh();
					}
				} else {
					viewerAssetId = null;
					await focusStateHeading();
				}
				return;
			}
			if (api.status === 409) {
				deleteTarget = null;
				await trash.reload();
				if (trash.status === 'ready') {
					toast.show({
						title: 'Not in Trash',
						description:
							'That photo is no longer in Trash, so it cannot be permanently deleted from here.',
						variant: 'error',
						duration: 0
					});
					if (
						viewerAssetId &&
						!trash.items.some((entry) => entry.id === viewerAssetId)
					) {
						viewerAssetId = null;
						await focusAfterRefresh();
					}
				} else {
					viewerAssetId = null;
					await focusStateHeading();
				}
				return;
			}
			if (api.status === 404) {
				deleteTarget = null;
				trash.removeItem(item.id);
				toast.show({
					title: 'Photo not found',
					description: 'That photo is no longer in your Trash.',
					variant: 'info',
					duration: 4500
				});
				if (viewerAssetId === item.id) {
					viewerAssetId = nextViewerId;
					if (nextViewerId === null) await focusStateHeading();
				} else if (trash.items.length === 0) {
					await focusStateHeading();
				}
				return;
			}
			if (api.status === 0) {
				// Network failure is not proof either way. Do not claim success and
				// tell the owner to check the authoritative receipt first.
				deleteError =
					'We could not confirm whether the deletion was accepted. Check Pending deletions before retrying.';
				return;
			}
			// The dialog stays open with this message; its own focus handling puts
			// the keyboard user back on a dialog control once busy clears.
			deleteError = api.message;
		} finally {
			deleteBusy = false;
		}
	}

	function apiErrorOf(caught: unknown): ApiError | null {
		return caught instanceof ApiRequestError ? caught.api : null;
	}

	async function confirmBulkRestore(): Promise<void> {
		if (bulkBusy || selection.count === 0) return;
		const requestedIds = [...selection.ids];
		bulkBusy = true;
		bulkBusyAction = 'restore';
		bulkError = '';

		try {
			const result = await runBulkInChunks(requestedIds, (chunk) =>
				bulkRestoreAssets(chunk)
			);
			trash.removeItems(result.affectedIds);
			selection.clear();

			if (result.affectedCount === 0) {
				toast.show({
					title: 'No photos restored',
					description: 'Refresh and try again.',
					variant: 'info'
				});
				await trash.reload();
				return;
			}

			toast.show({
				title:
					result.affectedCount === result.requestedCount
						? `${result.affectedCount} restored`
						: `Restored ${result.affectedCount} of ${result.requestedCount}`,
				variant: 'success'
			});
			if (trash.items.length === 0) await focusStateHeading();
		} catch (caught) {
			if (isBulkChunkError(caught)) {
				// Remove IDs that really were restored, and keep the remaining
				// selection so the owner can retry just those.
				trash.removeItems(caught.partial.affectedIds);
				selection.retain(caught.remainingIds);
				const api = apiErrorOf(caught.cause);
				if (api?.status === 401) {
					session.expire();
					return;
				}
				toast.show({
					title: 'Could not restore photos',
					description:
						api?.message ?? 'Some photos could not be restored. Try again in a moment.',
					variant: 'error'
				});
				if (trash.items.length === 0) await focusStateHeading();
				return;
			}
			const api = apiErrorOf(caught);
			if (api?.status === 401) {
				session.expire();
				return;
			}
			toast.show({
				title: 'Could not restore photos',
				description: api?.message ?? 'Something went wrong. Try again in a moment.',
				variant: 'error'
			});
		} finally {
			bulkBusy = false;
			bulkBusyAction = null;
		}
	}

	function openBulkDelete(): void {
		if (bulkBusy || selection.count === 0) return;
		bulkError = '';
		bulkDeleteOpen = true;
	}

	function cancelBulkDelete(): void {
		if (bulkBusy) return;
		bulkDeleteOpen = false;
		bulkError = '';
	}

	async function confirmBulkDelete(): Promise<void> {
		if (bulkBusy || selection.count === 0) return;
		const requestedIds = [...selection.ids];
		bulkBusy = true;
		bulkBusyAction = 'delete';
		bulkError = '';

		try {
			const result = await runBulkInChunks(requestedIds, (chunk) =>
				bulkDeleteAssets(chunk)
			);
			trash.removeItems(result.affectedIds);
			selection.clear();
			bulkDeleteOpen = false;

			if (result.affectedCount === 0) {
				toast.show({
					title: 'No photos deleted',
					description: 'Refresh and try again.',
					variant: 'info'
				});
				void trash.reload();
				return;
			}

			toast.show({
				title:
					result.affectedCount === result.requestedCount
						? `${result.affectedCount} deleted permanently`
						: `Deleted ${result.affectedCount} of ${result.requestedCount} permanently`,
				variant: 'success'
			});
			if (trash.items.length === 0) await focusStateHeading();
		} catch (caught) {
			if (isBulkChunkError(caught)) {
				// Permanent deletion cannot be undone; reflect the IDs the server
				// already deleted and keep the rest selected for a retry.
				trash.removeItems(caught.partial.affectedIds);
				selection.retain(caught.remainingIds);
				const api = apiErrorOf(caught.cause);
				if (api?.status === 401) {
					session.expire();
					return;
				}
				bulkError =
					api?.message ?? 'Some photos could not be deleted. Try again in a moment.';
				return;
			}
			const api = apiErrorOf(caught);
			if (api?.status === 401) {
				session.expire();
				return;
			}
			bulkError = api?.message ?? 'Something went wrong. Try again in a moment.';
		} finally {
			bulkBusy = false;
			bulkBusyAction = null;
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
			// Dialogs and the photo viewer handle Escape first. Only when they are
			// all closed may Escape leave multi-selection.
			if (deleteTarget || bulkDeleteOpen || viewerAssetId !== null) return;
			if (selectionActive && !bulkBusy) {
				event.preventDefault();
				selection.clear();
			}
			return;
		}

		if (
			(event.metaKey || event.ctrlKey) &&
			event.key.toLowerCase() === 'a' &&
			!deleteTarget &&
			!bulkDeleteOpen &&
			viewerAssetId === null &&
			assetsAvailable &&
			orderedIds.length > 0
		) {
			event.preventDefault();
			selection.selectAll(orderedIds);
		}
	}

	function onGridBackgroundClick(event: MouseEvent): void {
		if (
			!selectionActive ||
			bulkBusy ||
			bulkDeleteOpen ||
			deleteTarget !== null ||
			viewerAssetId !== null
		) {
			return;
		}
		const target = event.target as HTMLElement | null;
		if (!target) return;
		if (
			target.closest(
				'.tile-frame, button, a, input, [role="checkbox"], [role="menu"], [role="dialog"]'
			)
		) {
			return;
		}
		selection.clear();
	}

	onMount(() => {
		if (!assetsAvailable) return;

		let disposed = false;
		void trash.reload();

		const main = document.querySelector<HTMLElement>('main');
		const mainStyle = main ? getComputedStyle(main) : null;
		const scrollRoot =
			main &&
			mainStyle &&
			(mainStyle.overflowY === 'auto' || mainStyle.overflowY === 'scroll')
				? main
				: null;

		if (sentinel) {
			observer = new IntersectionObserver(
				(entries) => {
					if (disposed) return;
					if (entries.some((entry) => entry.isIntersecting))
						void trash.loadMore();
				},
				{ root: scrollRoot, rootMargin: '900px 0px' }
			);
			observer.observe(sentinel);
		}

		return () => {
			disposed = true;
			observer?.disconnect();
			observer = null;
		};
	});

	// Re-arm the observer after each appended page so a sentinel that never left
	// the generous margin keeps loading. A pagination error waits for Retry.
	$effect(() => {
		if (trash.status !== 'ready') return;
		if (trash.nextCursor === null) return;
		if (trash.loadingMore || trash.loadMoreError !== null) return;
		void trash.items.length;
		if (!observer || !sentinel) return;
		observer.unobserve(sentinel);
		observer.observe(sentinel);
	});
</script>

<svelte:head><title>Trash · Saefr</title></svelte:head>

<svelte:window onkeydown={onWindowKeydown} />

{#snippet selectionBar()}
	{#if showSelectionBar}
		<BulkActionBar
			mode="trash"
			count={selection.count}
			totalLoaded={orderedIds.length}
			{allSelected}
			busy={bulkBusy}
			busyAction={bulkBusyAction}
			onClear={() => {
				if (!bulkBusy) selection.clear();
			}}
			onToggleSelectAll={() => {
				if (allSelected) selection.clear();
				else selection.selectAll(orderedIds);
			}}
			onRestore={() => void confirmBulkRestore()}
			onDelete={openBulkDelete}
		/>
	{/if}
{/snippet}

<div inert={viewerAssetId !== null}>
	<GalleryShell
		title="Trash"
		{stripTitle}
		active="trash"
		{showLayoutToggle}
		onscroll={updateTrashHeaderScroll}
		selectionBar={showSelectionBar ? selectionBar : undefined}
	>
		<div bind:this={trashHeaderEl} class="pb-3 pr-10 lg:-mt-7">
			<h1 class="m-0 text-2xl leading-tight font-medium tracking-[-0.02em] text-foreground">
				Trash
			</h1>
			<p class="mt-0.5 mb-0 text-[13.5px] text-muted-foreground">{pageSubtitle}</p>
			{#if assetsAvailable}
				<p class="mt-0.5 mb-0 text-[12.5px] text-muted-foreground" data-trash-retention-note>
					{retentionNote}
				</p>
			{/if}
		</div>

		<h2 class="sr-only">Trash items</h2>

		{#if pendingNotice}
			<div class="pending-notice" role="status">
				<span>
					A permanent deletion is waiting for storage. Saefr will not retry it
					automatically.
				</span>
				<a href="/trash/pending">View Pending deletions</a>
			</div>
		{/if}

		{#if !assetsAvailable}
			<div class="state" role="status">
				<h2 tabindex="-1" bind:this={stateHeading} data-trash-state-heading>Trash unavailable</h2>
				<p>This account does not have access to the photo library.</p>
			</div>
		{:else if !trash.hasLoaded && (trash.status === 'idle' || trash.status === 'loading')}
			<div class="skeleton-grid skeleton" aria-busy="true" role="status">
				<span class="sr-only">Loading Trash…</span>
				{#each Array(10) as _, index (index)}
					<div class="skeleton-tile" aria-hidden="true"></div>
				{/each}
			</div>
		{:else if trash.status === 'error'}
			<div class="state" role="alert">
				<h2 tabindex="-1" bind:this={stateHeading} data-trash-state-heading>Trash could not be loaded</h2>
				<p>{trash.error?.message ?? 'Try again in a moment.'}</p>
				<button
					type="button"
					class="retry-button"
					onclick={() => void trash.reload()}
				>
					<IconRefresh size={15} stroke={1.75} aria-hidden="true" />
					<span>Retry</span>
				</button>
			</div>
		{:else if trash.status === 'ready' && trash.items.length === 0}
			<div class="state">
				<IconCheck size={26} stroke={1.75} aria-hidden="true" />
				<h2 tabindex="-1" bind:this={stateHeading} data-trash-state-heading>Trash is empty</h2>
				<p>Photos you move to Trash will appear here.</p>
			</div>
		{:else}
			<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
			<div class="trash-grid-region" bind:this={grid} onclick={onGridBackgroundClick}>
				<GalleryGrid items={trash.items} mode={layout.preference}>
					{#snippet children(item: TrashPageItem)}
						<TrashTile
							{item}
							onopen={openViewer}
							{retentionDays}
							{selectionActive}
							selected={selection.has(item.id)}
							onToggleSelect={(id, shiftKey) =>
								selection.toggle(id, shiftKey, orderedIds)}
						/>
					{/snippet}
				</GalleryGrid>
			</div>
		{/if}

		<div bind:this={sentinel} class="sentinel" aria-hidden="true"></div>

		{#if canLoadMore}
			<div class="pagination">
				{#if trash.loadingMore}
					<p role="status">Loading more…</p>
				{:else if trash.loadMoreError}
					<div class="notice" role="alert">
						<span>{trash.loadMoreError.message}</span>
						<button
							type="button"
							class="retry-button"
							onclick={() => void trash.loadMore()}
						>
							<IconRefresh size={15} stroke={1.75} aria-hidden="true" />
							<span>Retry</span>
						</button>
					</div>
				{:else}
					<button
						type="button"
						class="text-action"
						onclick={() => void trash.loadMore()}
					>
						Load more
					</button>
				{/if}
			</div>
		{/if}
	</GalleryShell>
</div>

{#if viewerAssetId}
	<PhotoViewer
		id={viewerAssetId}
		mode="trash"
		modalOpen={deleteTarget !== null}
		onclose={() => void closeViewer()}
		onselect={(nextId) => (viewerAssetId = nextId)}
		onpermanentdelete={openDelete}
	/>
{/if}

{#if deleteTarget}
	<DeletePermanentlyDialog
		filename={deleteTarget.filename}
		busy={deleteBusy}
		error={deleteError}
		onCancel={cancelDelete}
		onConfirm={() => void confirmDelete()}
	/>
{/if}

{#if bulkDeleteOpen}
	<BulkConfirmDialog
		mode="delete"
		count={selection.count}
		busy={bulkBusy && bulkBusyAction === 'delete'}
		error={bulkError}
		onCancel={cancelBulkDelete}
		onConfirm={() => void confirmBulkDelete()}
	/>
{/if}

<style>
	.pending-notice a {
		/* Inline links keep a full 44px touch height without changing the
		   surrounding copy rhythm. */
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		color: var(--primary);
		text-underline-offset: 3px;
	}

	.pending-notice {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 8px 16px;
		margin: 0 0 20px;
		padding: 12px 14px;
		border: 1px solid var(--border);
		border-radius: var(--radius-lg);
		background: var(--card);
		color: var(--muted-foreground);
		font-size: 13px;
		line-height: 1.45;
	}

	.skeleton-grid {
		display: grid;
		grid-template-columns: repeat(5, minmax(0, 1fr));
		gap: 4px;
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

	.state h2:focus {
		outline: 2px solid var(--ring);
		outline-offset: 3px;
		border-radius: var(--radius-sm);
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
