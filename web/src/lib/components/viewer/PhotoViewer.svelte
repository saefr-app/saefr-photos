<script lang="ts">
	import IconChevronLeft from '@tabler/icons-svelte/icons/chevron-left';
	import IconChevronRight from '@tabler/icons-svelte/icons/chevron-right';
	import IconDownload from '@tabler/icons-svelte/icons/download';
	import IconInfoCircle from '@tabler/icons-svelte/icons/info-circle';
	import IconLoader from '@tabler/icons-svelte/icons/loader';
	import IconPhotoOff from '@tabler/icons-svelte/icons/photo-off';
	import IconRefresh from '@tabler/icons-svelte/icons/refresh';
	import IconRestore from '@tabler/icons-svelte/icons/restore';
	import IconTrash from '@tabler/icons-svelte/icons/trash';
	import IconTrashX from '@tabler/icons-svelte/icons/trash-x';
	import IconX from '@tabler/icons-svelte/icons/x';
	import { goto } from '$app/navigation';
	import { onMount, untrack } from 'svelte';
	import {
		ApiRequestError,
		assetOriginalPath,
		assetThumbnailPath,
		assetTrashOriginalPath,
		assetTrashThumbnailPath,
		fetchAssetOriginal,
		getAssetWithEtag,
		lifecycleEtag,
		parseLifecycleEtag,
		restoreAsset,
		trashAsset,
		type ApiError,
		type Asset,
		type AssetPageItem,
		type TrashPageItem
	} from '#lib/api';
	import { toast } from '#lib/feedback/toast.svelte';
	import { gallery } from '#lib/gallery/gallery.svelte';
	import { neighborAssets } from '#lib/gallery/navigation';
	import { ZOOM_MIN, zoomIn, zoomOut } from '#lib/gallery/zoom';
	import { session } from '#lib/session';
	import { trash } from '#lib/trash/trash.svelte';
	import ViewerInfo from './ViewerInfo.svelte';
	import ZoomableImage from './ZoomableImage.svelte';

	type ViewerMode = 'library' | 'trash';
	type LoadStatus = 'loading' | 'ready' | 'error' | 'not-found';
	type ViewerAsset = Asset & { lifecycle_version?: string; trashed_at?: string };

	let {
		id,
		mode = 'library',
		modalOpen = false,
		onclose,
		onselect,
		onpermanentdelete
	}: {
		id: string;
		mode?: ViewerMode;
		modalOpen?: boolean;
		onclose?: () => void;
		onselect?: (nextId: string) => void;
		onpermanentdelete?: (item: TrashPageItem) => void;
	} = $props();

	let fetchedId = $state<string | null>(null);
	let fetchedAsset = $state<Asset | null>(null);
	let fetchedVersion = $state<string | null>(null);
	let loadStatus = $state<LoadStatus>('loading');
	let loadError = $state<ApiError | null>(null);
	let infoOpen = $state(false);
	let infoButton = $state<HTMLButtonElement | null>(null);
	let closeButton = $state<HTMLButtonElement | null>(null);
	let zoomLevel = $state(ZOOM_MIN);
	let downloadBusy = $state(false);
	let downloadError = $state('');
	let originalFailed = $state(false);
	let originalNonce = $state(0);
	let actionBusy = $state(false);
	let actionError = $state('');
	let hoverZone = $state<'left' | 'right' | 'none'>('none');

	let requestEpoch = 0;
	let previousId: string | undefined;
	const objectUrls = new Set<string>();
	const revokeTimers = new Set<ReturnType<typeof setTimeout>>();

	const items = $derived<readonly AssetPageItem[]>(
		mode === 'trash' ? trash.items : gallery.items
	);
	const listAsset = $derived<ViewerAsset | null>(
		items.find((item) => item.id === id) ?? null
	);
	const asset = $derived<ViewerAsset | null>(
		mode === 'trash'
			? listAsset
			: fetchedId === id && fetchedAsset
				? fetchedAsset
				: listAsset
	);
	const lifecycleVersion = $derived<string | null>(
		mode === 'trash'
			? (listAsset?.lifecycle_version ?? null)
			: fetchedId === id && fetchedVersion !== null
				? fetchedVersion
				: (listAsset?.lifecycle_version ?? null)
	);

	const neighbors = $derived(neighborAssets(items, id));
	const previous = $derived(neighbors?.previous ?? null);
	const next = $derived(neighbors?.next ?? null);

	const thumbnailSrc = $derived(
		asset
			? mode === 'trash'
				? assetTrashThumbnailPath(asset.id)
				: assetThumbnailPath(asset.id)
			: ''
	);
	const stageSrc = $derived.by(() => {
		if (!asset) return '';
		const base =
			mode === 'trash'
				? assetTrashOriginalPath(asset.id)
				: assetOriginalPath(asset.id);
		const retrySuffix =
			originalNonce > 0 &&
			!base.startsWith('blob:') &&
			!base.startsWith('data:')
				? `?retry=${originalNonce}`
				: '';
		return `${base}${retrySuffix}`;
	});

	function errorOf(caught: unknown): ApiError {
		if (caught instanceof ApiRequestError) return caught.api;
		return {
			status: 0,
			message: 'Something went wrong. Try again in a moment.',
			kind: 'network'
		};
	}

	async function loadMetadata(targetId = id) {
		if (mode === 'trash') {
			loadError = null;
			actionError = '';
			loadStatus = listAsset ? 'ready' : 'not-found';
			return;
		}

		const epoch = ++requestEpoch;
		if (!listAsset) loadStatus = 'loading';
		loadError = null;
		actionError = '';

		try {
			const fresh = await getAssetWithEtag(targetId);
			if (epoch !== requestEpoch || id !== targetId) return;
			fetchedId = targetId;
			fetchedAsset = fresh.asset;
			// The body has no lifecycle version. The strong ETag on this response
			// is the honest current version for a direct-link viewer.
			const fromHeader = parseLifecycleEtag(fresh.etag);
			if (fromHeader !== null) fetchedVersion = fromHeader;
			loadStatus = 'ready';
		} catch (caught) {
			if (epoch !== requestEpoch || id !== targetId) return;
			const api = errorOf(caught);
			if (api.status === 401) {
				session.expire();
				return;
			}
			// Invalid UUID (`400`) and owner-scoped missing/trashed (`404`) both
			// mean there is no photo to show. Never fall back to a fixture.
			if (api.status === 400 || api.status === 404) {
				gallery.removeItem(targetId);
				fetchedId = targetId;
				fetchedAsset = null;
				fetchedVersion = null;
				loadStatus = 'not-found';
				return;
			}
			loadError = api;
			// A cached gallery item remains honest evidence of the photo; keep
			// showing it when only freshness failed.
			loadStatus = listAsset ? 'ready' : 'error';
		}
	}

	$effect(() => {
		const targetId = id;
		const cachedItem = untrack(() => items.find((item) => item.id === targetId) ?? null);
		if (previousId !== targetId) {
			previousId = targetId;
			zoomLevel = ZOOM_MIN;
			originalFailed = false;
			originalNonce = 0;
			downloadError = '';
			actionError = '';
			if (fetchedId !== targetId) {
				fetchedId = null;
				fetchedAsset = null;
				fetchedVersion = null;
			}
			if (mode === 'trash') {
				loadStatus = cachedItem ? 'ready' : 'not-found';
				loadError = null;
			} else {
				loadStatus = cachedItem ? 'ready' : 'loading';
				void untrack(() => loadMetadata(targetId));
			}
		} else if (mode === 'trash') {
			loadStatus = listAsset ? 'ready' : 'not-found';
		}
	});

	onMount(() => {
		closeButton?.focus({ preventScroll: true });

		const previousOverflow = document.body.style.overflow;
		document.body.style.overflow = 'hidden';

		return () => {
			requestEpoch += 1;
			document.body.style.overflow = previousOverflow;
			for (const timer of revokeTimers) clearTimeout(timer);
			revokeTimers.clear();
			for (const url of objectUrls) URL.revokeObjectURL(url);
			objectUrls.clear();
		};
	});

	function closeViewer() {
		if (onclose) {
			onclose();
			return;
		}
		if (mode === 'trash') {
			void goto('/trash');
			return;
		}
		if (
			gallery.fromGallery &&
			typeof window !== 'undefined' &&
			window.history.length > 1
		) {
			history.back();
			return;
		}
		void goto('/photos');
	}

	function goTo(target: AssetPageItem | null): void {
		if (!target) return;
		if (onselect) {
			onselect(target.id);
			return;
		}
		// SvelteKit 3 replaced `noScroll`/`keepFocus` with `reset: false` and
		// `replaceState` with `replace`; together they keep the viewer URL as one
		// replaced history entry, without scrolling or dropping focus.
		void goto(`/photos/${encodeURIComponent(target.id)}`, {
			replace: true,
			reset: false
		});
	}

	function onStagePointerMove(event: PointerEvent): void {
		if (event.pointerType === 'touch') return;
		const target = event.currentTarget as HTMLElement;
		const rect = target.getBoundingClientRect();
		if (rect.width <= 0) return;
		const ratio = (event.clientX - rect.left) / rect.width;
		if (ratio <= 0.28) hoverZone = 'left';
		else if (ratio >= 0.72) hoverZone = 'right';
		else hoverZone = 'none';
	}

	function onStagePointerLeave(): void {
		hoverZone = 'none';
	}

	function openInfo() {
		if (!asset) return;
		infoOpen = true;
	}

	function closeInfo() {
		infoOpen = false;
		infoButton?.focus({ preventScroll: true });
	}

	function toggleInfo() {
		if (infoOpen) closeInfo();
		else openInfo();
	}

	async function moveToTrash(): Promise<void> {
		if (mode !== 'library' || !asset || actionBusy) return;
		actionError = '';

		if (!lifecycleVersion) {
			await loadMetadata(asset.id);
			if (!lifecycleVersion) {
				actionError =
					'Could not confirm the current photo version. Refresh and try again.';
				return;
			}
		}

		actionBusy = true;
		const currentId = asset.id;
		const currentVersion = lifecycleVersion;
		const filename = asset.filename;
		const fallbackTarget = next ?? previous;

		try {
			const result = await trashAsset(
				currentId,
				lifecycleEtag(currentId, currentVersion)
			);
			const returned =
				result.transition.lifecycle_version ||
				parseLifecycleEtag(result.etag) ||
				null;

			// Only a confirmed 200 transition removes the photo and offers Undo.
			gallery.removeItem(currentId);
			infoOpen = false;
			toast.show({
				title: 'Moved to Trash',
				description: filename,
				actionLabel: returned ? 'Undo' : '',
				onAction: returned
					? () => void undoTrash(currentId, returned, filename)
					: undefined,
				variant: 'success',
				duration: 6500
			});
			if (fallbackTarget) {
				goTo(fallbackTarget);
			} else {
				closeViewer();
			}
		} catch (caught) {
			const api = errorOf(caught);
			if (api.status === 401) {
				session.expire();
				return;
			}
			if (api.status === 412) {
				// Stale validator: refresh metadata and require a renewed action.
				await loadMetadata(currentId);
				actionError =
					'This photo changed since you opened it. Review it and try again.';
				return;
			}
			if (api.status === 428) {
				actionError =
					'Could not confirm the photo version. Refresh this photo and try again.';
				return;
			}
			if (api.status === 503) {
				actionError =
					'Saefr is temporarily unavailable. The photo was not moved to Trash.';
				return;
			}
			if (api.status === 0) {
				// The request may or may not have reached the server. Do not claim
				// success; refresh the authoritative metadata before retrying.
				await loadMetadata(currentId);
				actionError =
					'Could not confirm whether the photo moved. Refresh this photo before trying again.';
				return;
			}
			actionError = api.message;
		} finally {
			actionBusy = false;
		}
	}

	async function restoreFromTrash(): Promise<void> {
		if (mode !== 'trash' || !asset || actionBusy) return;
		const version = lifecycleVersion;
		if (!version) {
			actionError =
				'Could not confirm the current photo version. Refresh and try again.';
			return;
		}

		actionBusy = true;
		actionError = '';
		const currentId = asset.id;
		const filename = asset.filename;
		const fallbackTarget = next ?? previous;

		try {
			await restoreAsset(currentId, lifecycleEtag(currentId, version));
			trash.removeItem(currentId);
			infoOpen = false;
			toast.show({
				title: 'Photo restored',
				description: `${filename} is back in Photos.`,
				variant: 'success',
				duration: 4500
			});
			if (fallbackTarget) {
				goTo(fallbackTarget);
			} else {
				closeViewer();
			}
		} catch (caught) {
			const api = errorOf(caught);
			if (api.status === 401) {
				session.expire();
				return;
			}
			if (api.status === 412) {
				await trash.reload();
				if (trash.status === 'ready') {
					toast.show({
						title: 'Trash refreshed',
						description:
							'That photo changed since it was listed. Review it and try again.',
						variant: 'error',
						duration: 0
					});
					if (!trash.items.some((item) => item.id === currentId)) {
						closeViewer();
					}
				} else {
					actionError = 'Trash could not be refreshed. Try again in a moment.';
				}
				return;
			}
			if (api.status === 404) {
				trash.removeItem(currentId);
				infoOpen = false;
				toast.show({
					title: 'Photo not found',
					description: 'That photo is no longer in your Trash.',
					variant: 'info',
					duration: 4500
				});
				if (fallbackTarget) goTo(fallbackTarget);
				else closeViewer();
				return;
			}
			actionError = api.message;
		} finally {
			actionBusy = false;
		}
	}

	function requestPermanentDelete(): void {
		if (mode !== 'trash' || !asset || actionBusy) return;
		const trashItem = trash.items.find((item) => item.id === asset.id);
		if (!trashItem) return;
		actionError = '';
		onpermanentdelete?.(trashItem);
	}

	async function undoTrash(
		assetId: string,
		version: string,
		filename: string
	): Promise<void> {
		try {
			await restoreAsset(assetId, lifecycleEtag(assetId, version));
			toast.show({
				title: 'Photo restored',
				description: `${filename} is back in Photos.`,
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
			const message =
				api.status === 412
					? 'That photo changed since it was moved. Open Trash to restore it.'
					: api.status === 0
						? 'Could not confirm the restore. Check Trash before trying again.'
						: api.message;
			toast.show({
				title: 'Could not restore',
				description: message,
				variant: 'error',
				duration: 0
			});
		}
	}

	function isTypingTarget(target: EventTarget | null): boolean {
		if (!(target instanceof HTMLElement)) return false;
		const tag = target.tagName;
		return (
			tag === 'INPUT' ||
			tag === 'TEXTAREA' ||
			tag === 'SELECT' ||
			target.isContentEditable
		);
	}

	function handleKeydown(event: KeyboardEvent) {
		if (modalOpen) return;
		if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey)
			return;
		if (isTypingTarget(event.target)) return;

		if (event.key === 'Escape') {
			event.preventDefault();
			if (infoOpen) closeInfo();
			else closeViewer();
			return;
		}

		if (event.key.toLowerCase() === 'i') {
			event.preventDefault();
			toggleInfo();
			return;
		}

		// `+` usually arrives with Shift; the "ignore modified keys" rule is
		// about browser/OS accelerators, not the Shift needed to type a plus.
		if (event.key === '+' || event.key === '=') {
			event.preventDefault();
			zoomLevel = zoomIn(zoomLevel);
			return;
		}
		if (event.key === '-' || event.key === '_') {
			event.preventDefault();
			zoomLevel = zoomOut(zoomLevel);
			return;
		}

		if (event.shiftKey) return;
		if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
		const target = event.key === 'ArrowLeft' ? previous : next;
		if (!target) return;
		event.preventDefault();
		goTo(target);
	}

	function revokeObjectUrl(url: string) {
		URL.revokeObjectURL(url);
		objectUrls.delete(url);
	}

	async function downloadOriginal() {
		if (mode !== 'library' || !asset || downloadBusy) return;
		downloadBusy = true;
		downloadError = '';
		const current = asset;

		try {
			const blob = await fetchAssetOriginal(current.id);
			const url = URL.createObjectURL(blob);
			objectUrls.add(url);

			const anchor = document.createElement('a');
			anchor.href = url;
			anchor.download = current.filename;
			anchor.rel = 'noopener';
			anchor.style.display = 'none';
			document.body.appendChild(anchor);
			anchor.click();
			anchor.remove();

			// Give the browser a moment to hand the blob to its download flow,
			// then release it. Every URL is also revoked on unmount.
			const timer = setTimeout(() => {
				revokeTimers.delete(timer);
				revokeObjectUrl(url);
			}, 1500);
			revokeTimers.add(timer);
		} catch (caught) {
			const api = errorOf(caught);
			if (api.status === 401) {
				session.expire();
				return;
			}
			downloadError = api.message;
		} finally {
			downloadBusy = false;
		}
	}

	function retryImage() {
		originalFailed = false;
		originalNonce += 1;
	}
</script>

<svelte:window onkeydown={handleKeydown} />

<svelte:head>
	<title>{mode === 'trash' ? 'Trash · Saefr' : 'Photos · Saefr'}</title>
</svelte:head>

<div
	class="viewer dark"
	role="dialog"
	aria-modal={!modalOpen}
	aria-label={mode === 'trash' ? 'Trash photo viewer' : 'Photo viewer'}
>
	<header class="toolbar">
		<button
			bind:this={closeButton}
			type="button"
			class="icon-action"
			aria-label="Close viewer"
			onclick={closeViewer}
		>
			<IconX size={22} stroke={2} aria-hidden="true" />
		</button>

		{#if asset}
			<div class="toolbar-actions">
				<button
					bind:this={infoButton}
					type="button"
					class="icon-action"
					aria-label="Photo information"
					aria-controls="photo-information"
					aria-expanded={infoOpen}
					onclick={toggleInfo}
				>
					<IconInfoCircle size={22} stroke={2} aria-hidden="true" />
				</button>

				{#if mode === 'library'}
					<button
						type="button"
						class="icon-action"
						aria-label={downloadBusy
							? 'Preparing download'
							: 'Download original'}
						aria-busy={downloadBusy}
						disabled={downloadBusy}
						onclick={() => void downloadOriginal()}
					>
						{#if downloadBusy}
							<span class="spin" aria-hidden="true">
								<IconLoader size={22} stroke={2} />
							</span>
						{:else}
							<IconDownload size={22} stroke={2} aria-hidden="true" />
						{/if}
					</button>
					<button
						type="button"
						class="icon-action"
						aria-label="Move to Trash"
						aria-busy={actionBusy}
						disabled={actionBusy}
						onclick={() => void moveToTrash()}
					>
						{#if actionBusy}
							<span class="spin" aria-hidden="true">
								<IconLoader size={22} stroke={2} />
							</span>
						{:else}
							<IconTrash size={22} stroke={2} aria-hidden="true" />
						{/if}
					</button>
				{:else}
					<button
						type="button"
						class="icon-action"
						aria-label="Restore photo"
						aria-busy={actionBusy}
						disabled={actionBusy}
						onclick={() => void restoreFromTrash()}
					>
						{#if actionBusy}
							<span class="spin" aria-hidden="true">
								<IconLoader size={22} stroke={2} />
							</span>
						{:else}
							<IconRestore size={22} stroke={2} aria-hidden="true" />
						{/if}
					</button>
					<button
						type="button"
						class="icon-action"
						aria-label="Delete permanently"
						disabled={actionBusy}
						onclick={requestPermanentDelete}
					>
						<IconTrashX size={22} stroke={2} aria-hidden="true" />
					</button>
				{/if}
			</div>
		{/if}
	</header>

	{#if loadStatus === 'not-found'}
		<div class="state" role="status">
			<IconPhotoOff size={28} stroke={1.75} aria-hidden="true" />
			<h1>Photo unavailable</h1>
			<p>
				{mode === 'trash'
					? 'This photo is no longer in your Trash.'
					: 'This photo is not available in your library.'}
			</p>
			<div class="state-actions">
				<button type="button" class="text-action" onclick={closeViewer}>
					{mode === 'trash' ? 'Back to Trash' : 'Back to photos'}
				</button>
			</div>
		</div>
	{:else if loadStatus === 'error'}
		<div class="state" role="alert">
			<IconPhotoOff size={28} stroke={1.75} aria-hidden="true" />
			<h1>Photo could not be loaded</h1>
			<p>{loadError?.message ?? 'Try again in a moment.'}</p>
			<div class="state-actions">
				<button
					type="button"
					class="text-action"
					onclick={() => void loadMetadata()}
				>
					<IconRefresh size={16} stroke={2} aria-hidden="true" />
					<span>Retry</span>
				</button>
				<button type="button" class="text-action" onclick={closeViewer}>
					{mode === 'trash' ? 'Back to Trash' : 'Back to photos'}
				</button>
			</div>
		</div>
	{:else if !asset}
		<div class="state" role="status">
			<p>Loading photo…</p>
		</div>
	{:else}
		<div
			class="stage-wrap"
			role="presentation"
			onpointermove={onStagePointerMove}
			onpointerleave={onStagePointerLeave}
		>
			{#if previous && !infoOpen}
				<button
					type="button"
					class="nav-arrow previous"
					class:visible={hoverZone === 'left'}
					aria-label="Previous photo"
					onclick={() => goTo(previous)}
				>
					<IconChevronLeft size={24} stroke={2} aria-hidden="true" />
				</button>
			{/if}

			<ZoomableImage
				src={stageSrc}
				{thumbnailSrc}
				alt={asset.filename}
				bind:zoom={zoomLevel}
				wheelDisabled={modalOpen}
				onprevious={() => goTo(previous)}
				onnext={() => goTo(next)}
				onloaderror={() => (originalFailed = true)}
			/>

			{#if next && !infoOpen}
				<button
					type="button"
					class="nav-arrow next"
					class:visible={hoverZone === 'right'}
					aria-label="Next photo"
					onclick={() => goTo(next)}
				>
					<IconChevronRight size={24} stroke={2} aria-hidden="true" />
				</button>
			{/if}

			{#if originalFailed || downloadError || actionError}
				<div class="notices">
					{#if actionError}
						<div class="notice" role="alert">
							<span>{actionError}</span>
							{#if mode === 'library'}
								<button
									type="button"
									class="text-action"
									onclick={() => void loadMetadata()}
								>
									<IconRefresh size={16} stroke={2} aria-hidden="true" />
									<span>Refresh</span>
								</button>
							{/if}
						</div>
					{/if}
					{#if originalFailed}
						<div class="notice" role="alert">
							<span>
								{mode === 'trash'
									? 'The photo preview could not be loaded.'
									: 'The original photo could not be loaded.'}
							</span>
							<button
								type="button"
								class="text-action"
								onclick={retryImage}
							>
								<IconRefresh size={16} stroke={2} aria-hidden="true" />
								<span>Retry</span>
							</button>
						</div>
					{/if}
					{#if downloadError}
						<div class="notice" role="alert">
							<span>{downloadError}</span>
							<button
								type="button"
								class="text-action"
								onclick={() => void downloadOriginal()}
							>
								Retry
							</button>
						</div>
					{/if}
				</div>
			{/if}
		</div>
	{/if}

	{#if downloadBusy}
		<span class="sr-only" role="status">Preparing download…</span>
	{/if}
	{#if actionBusy}
		<span class="sr-only" role="status">
			{mode === 'trash' ? 'Restoring photo…' : 'Moving photo to Trash…'}
		</span>
	{/if}

	{#if infoOpen && asset}
		<ViewerInfo {asset} {mode} onclose={closeInfo} />
	{/if}
</div>

<style>
	.viewer {
		position: fixed;
		inset: 0;
		z-index: 42;
		display: flex;
		flex-direction: column;
		overflow: hidden;
		background: var(--bg-viewer);
		color: var(--viewer-text);
	}

	.toolbar {
		position: absolute;
		top: 0;
		right: 0;
		left: 0;
		z-index: 6;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		min-height: calc(76px + env(safe-area-inset-top));
		padding: env(safe-area-inset-top) 16px 16px 16px;
		background: linear-gradient(
			to bottom,
			rgba(0, 0, 0, 0.34) 0%,
			rgba(0, 0, 0, 0.12) 55%,
			rgba(0, 0, 0, 0) 100%
		);
		pointer-events: none;
	}

	.toolbar button,
	.toolbar-actions {
		pointer-events: auto;
	}

	.icon-action {
		display: grid;
		place-items: center;
		width: 40px;
		height: 40px;
		padding: 0;
		border: 0;
		background: transparent;
		color: #ffffff;
		opacity: 0.9;
		filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.55));
		cursor: pointer;
		transition: opacity var(--duration-fast) var(--ease-out);
	}

	.icon-action:hover:not(:disabled) {
		color: #ffffff;
		opacity: 1;
	}

	.icon-action:disabled {
		opacity: 0.45;
		cursor: default;
	}

	.toolbar-actions {
		display: flex;
		align-items: center;
		gap: 6px;
		margin-left: auto;
	}

	.stage-wrap {
		position: relative;
		flex: 1 1 auto;
		min-height: 0;
	}

	.nav-arrow {
		position: absolute;
		z-index: 4;
		top: 50%;
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
		padding: 0;
		border: 0;
		border-radius: 9999px;
		background: rgba(20, 20, 22, 0.6);
		color: #ffffff;
		backdrop-filter: blur(6px);
		opacity: 0;
		pointer-events: none;
		cursor: pointer;
		transform: translateY(-50%);
		transition:
			opacity 160ms var(--ease-out),
			background-color 140ms var(--ease-out);
	}

	.nav-arrow.visible,
	.nav-arrow:focus-visible {
		opacity: 1;
		pointer-events: auto;
	}

	.nav-arrow:hover {
		background: rgba(20, 20, 22, 0.82);
		color: #ffffff;
	}

	.previous {
		left: 16px;
	}

	.next {
		right: 16px;
	}

	.notices {
		position: absolute;
		z-index: 6;
		bottom: calc(28px + env(safe-area-inset-bottom));
		left: 50%;
		display: grid;
		gap: 8px;
		width: min(520px, calc(100vw - 32px));
		transform: translateX(-50%);
	}

	.notice {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 14px;
		padding: 10px 14px;
		border: 1px solid var(--border);
		border-radius: var(--radius-lg);
		background: var(--popover);
		box-shadow: var(--shadow-popover);
		color: var(--muted-foreground);
		font-size: 13px;
		line-height: 1.4;
	}

	.notice .text-action {
		flex: 0 0 auto;
		min-height: 44px;
		color: var(--foreground);
	}

	.state {
		display: grid;
		flex: 1 1 auto;
		justify-items: center;
		align-content: center;
		gap: 10px;
		padding: 32px 20px calc(32px + env(safe-area-inset-bottom));
		color: var(--viewer-text-2);
		text-align: center;
	}

	.state h1 {
		margin: 2px 0 0;
		color: var(--viewer-text);
		font-size: 19px;
		font-weight: 600;
		letter-spacing: -0.02em;
	}

	.state p {
		max-width: 42ch;
		margin: 0;
		font-size: 13px;
		line-height: 1.5;
	}

	.state-actions {
		display: flex;
		align-items: center;
		gap: 8px;
		margin-top: 4px;
	}

	.text-action {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		min-height: 44px;
		padding: 0 8px;
		border: 0;
		background: none;
		color: var(--viewer-text);
		cursor: pointer;
	}

	.text-action:hover {
		opacity: 0.8;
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

	.spin {
		display: grid;
		place-items: center;
		animation: spin 900ms linear infinite;
	}

	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}

	@media (max-width: 599px) {
		.toolbar {
			min-height: calc(64px + env(safe-area-inset-top));
			padding: env(safe-area-inset-top) 8px 12px 4px;
		}

		.previous {
			left: 4px;
		}

		.next {
			right: 4px;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.spin {
			animation: none;
		}
	}

	@supports (corner-shape: squircle) {
		.icon-action,
		.notice {
			corner-shape: squircle;
		}
	}
</style>
