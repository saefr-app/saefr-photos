<script lang="ts">
	import IconChevronRight from '@tabler/icons-svelte/icons/chevron-right';
	import IconRefresh from '@tabler/icons-svelte/icons/refresh';
	import { onMount, tick } from 'svelte';
	import { Button } from '#lib/components/ui/button';
	import {
		ApiRequestError,
		retryDeletion,
		type ApiError,
		type DeletionReceipt
	} from '#lib/api';
	import GalleryShell from '#lib/components/GalleryShell.svelte';
	import {
		formatDeletionReason,
		isCompleted
	} from '#lib/deletions/format';
	import { deletions } from '#lib/deletions/deletions.svelte';
	import { toast } from '#lib/feedback/toast.svelte';
	import { formatDateAdded } from '#lib/gallery/format';
	import { session } from '#lib/session';

	const assetsAvailable = $derived.by(() => {
		const state = session.state;
		return state.status !== 'authenticated' || state.assetsAvailable;
	});
	const canLoadMore = $derived(
		deletions.status === 'ready' && deletions.nextCursor !== null
	);

	let busyId = $state<string | null>(null);
	let itemErrors = $state<Record<string, string>>({});

	let sentinel = $state<HTMLDivElement | null>(null);
	let observer: IntersectionObserver | null = null;
	let list = $state<HTMLUListElement | null>(null);
	let stateHeading = $state<HTMLHeadingElement | null>(null);

	function errorOf(caught: unknown): ApiError {
		if (caught instanceof ApiRequestError) return caught.api;
		return {
			status: 0,
			message: 'Something went wrong. Try again in a moment.',
			kind: 'network'
		};
	}

	function setItemError(id: string, message: string): void {
		itemErrors = { ...itemErrors, [id]: message };
	}

	function receiptIndex(id: string): number {
		return deletions.items.findIndex((receipt) => receipt.asset_id === id);
	}

	function rowControl(row: HTMLElement): HTMLElement | null {
		return (
			row.querySelector<HTMLElement>('[data-receipt-retry]') ??
			row.querySelector<HTMLElement>('[data-receipt-link]')
		);
	}

	/**
	 * The pressed Retry is disabled while the request runs, so the browser drops
	 * focus to <body>. Once busy clears, put focus back on a visible control:
	 * the same row when it survives, otherwise the row that took its place.
	 */
	async function focusAfterRetry(id: string, removedIndex: number): Promise<void> {
		await tick();
		const sameRow = list?.querySelector<HTMLElement>(`[data-receipt-id="${id}"]`);
		if (sameRow) {
			rowControl(sameRow)?.focus();
			return;
		}
		const rows = list
			? Array.from(list.querySelectorAll<HTMLElement>('[data-receipt-id]'))
			: [];
		if (rows.length > 0) {
			const target = rows[Math.min(Math.max(removedIndex, 0), rows.length - 1)];
			rowControl(target)?.focus();
			return;
		}
		stateHeading?.focus();
	}

	async function retryReceipt(receipt: DeletionReceipt): Promise<void> {
		if (busyId || isCompleted(receipt)) return;
		busyId = receipt.asset_id;
		setItemError(receipt.asset_id, '');

		const removedIndex = receiptIndex(receipt.asset_id);

		try {
			const result = await retryDeletion(receipt.asset_id);
			const updated = result.receipt ?? receipt;

			deletions.applyRetry(updated, result.status);

			if (result.status === 200 || isCompleted(updated)) {
				toast.show({
					title: 'Deletion completed',
					description: 'Storage confirmed the deletion.',
					variant: 'success',
					duration: 4500
				});
			} else {
				toast.show({
					title: 'Still pending',
					description:
						'Storage has not completed this deletion. Saefr will not retry automatically.',
					variant: 'error',
					duration: 0
				});
			}
		} catch (caught) {
			const api = errorOf(caught);
			if (api.status === 401) {
				session.expire();
				return;
			}
			if (api.status === 404) {
				deletions.removeItem(receipt.asset_id);
				toast.show({
					title: 'Receipt not found',
					description: 'That deletion receipt is no longer available.',
					variant: 'info',
					duration: 4500
				});
			} else if (api.status === 0) {
				setItemError(
					receipt.asset_id,
					'Could not reach Saefr to retry. The receipt status is unchanged.'
				);
			} else {
				setItemError(receipt.asset_id, api.message);
			}
		} finally {
			if (busyId === receipt.asset_id) busyId = null;
		}

		await focusAfterRetry(receipt.asset_id, removedIndex);
	}

	onMount(() => {
		if (!assetsAvailable) return;

		let disposed = false;
		void deletions.reload();

		if (sentinel) {
			observer = new IntersectionObserver(
				(entries) => {
					if (disposed) return;
					if (entries.some((entry) => entry.isIntersecting))
						void deletions.loadMore();
				},
				{ rootMargin: '900px 0px' }
			);
			observer.observe(sentinel);
		}

		return () => {
			disposed = true;
			observer?.disconnect();
			observer = null;
		};
	});

	$effect(() => {
		if (deletions.status !== 'ready') return;
		if (deletions.nextCursor === null) return;
		if (deletions.loadingMore || deletions.loadMoreError !== null) return;
		void deletions.items.length;
		if (!observer || !sentinel) return;
		observer.unobserve(sentinel);
		observer.observe(sentinel);
	});
</script>

<svelte:head><title>Pending deletions · Saefr</title></svelte:head>

<GalleryShell
	title="Pending deletions"
	pageTitle="Pending deletions"
	pageSubtitle="Deletions accepted by the server awaiting storage confirmation."
	breadcrumbTrail={['Trash', 'Pending deletions']}
	active="trash"
>
	{#snippet pageActions()}
		<Button
			href="/trash"
			variant="outline"
			size="sm"
			class="h-8 rounded-[9px] border-border bg-background text-[13px] font-medium text-foreground hover:bg-accent"
		>
			Back to Trash
		</Button>
	{/snippet}

	<div class="intro">
		<p>
			These permanent deletions were accepted but storage has not confirmed
			completion. Saefr does not retry them automatically.
		</p>
	</div>

	{#if !assetsAvailable}
		<div class="state" role="status">
			<h2 tabindex="-1" bind:this={stateHeading} data-receipt-state-heading>Pending deletions unavailable</h2>
			<p>This account does not have access to the photo library.</p>
		</div>
	{:else if !deletions.hasLoaded && (deletions.status === 'idle' || deletions.status === 'loading')}
		<div class="skeleton-list" aria-busy="true" role="status">
			<span class="sr-only">Loading pending deletions…</span>
			{#each Array(4) as _, index (index)}
				<div class="skeleton-row" aria-hidden="true"></div>
			{/each}
		</div>
	{:else if deletions.status === 'error'}
		<div class="state" role="alert">
			<h2 tabindex="-1" bind:this={stateHeading} data-receipt-state-heading>Pending deletions could not be loaded</h2>
			<p>{deletions.error?.message ?? 'Try again in a moment.'}</p>
			<button
				type="button"
				class="retry-button"
				onclick={() => void deletions.reload()}
			>
				<IconRefresh size={15} stroke={1.75} aria-hidden="true" />
				<span>Retry</span>
			</button>
		</div>
	{:else if deletions.status === 'ready' && deletions.items.length === 0}
		<div class="state">
			<h2 tabindex="-1" bind:this={stateHeading} data-receipt-state-heading>No pending deletions</h2>
			<p>Accepted deletions that still need storage will appear here.</p>
		</div>
	{:else}
		<ul class="receipt-list" bind:this={list}>
			{#each deletions.items as receipt (receipt.asset_id)}
				<li class="receipt" data-receipt-id={receipt.asset_id}>
					<div class="receipt-main">
						<p class="receipt-id" title={receipt.asset_id}>
							{receipt.asset_id}
						</p>
						<p class="meta">
							Requested {formatDateAdded(receipt.requested_at)}
						</p>
						<p class="meta">{formatDeletionReason(receipt.last_error_code)}</p>
						<p class="status" data-status={receipt.status}>
							{isCompleted(receipt) ? 'Completed' : 'Pending'}
						</p>
						{#if itemErrors[receipt.asset_id]}
							<p class="item-error" role="alert">
								{itemErrors[receipt.asset_id]}
							</p>
						{/if}
					</div>
					<div class="receipt-actions">
						<a
							href={`/trash/pending/${encodeURIComponent(receipt.asset_id)}`}
							data-receipt-link
							aria-label={`View receipt ${receipt.asset_id}`}
						>
							<IconChevronRight size={20} stroke={1.75} aria-hidden="true" />
						</a>
						{#if !isCompleted(receipt)}
							<button
								type="button"
								class="text-action"
								data-receipt-retry
								disabled={busyId === receipt.asset_id}
								aria-busy={busyId === receipt.asset_id}
								aria-label={`Retry deletion ${receipt.asset_id}`}
								onclick={() => void retryReceipt(receipt)}
							>
								<IconRefresh size={16} stroke={1.75} aria-hidden="true" />
								<span>
									{busyId === receipt.asset_id ? 'Retrying…' : 'Retry'}
								</span>
							</button>
						{/if}
					</div>
				</li>
			{/each}
		</ul>
	{/if}

	<div bind:this={sentinel} class="sentinel" aria-hidden="true"></div>

	{#if canLoadMore}
		<div class="pagination">
			{#if deletions.loadingMore}
				<p role="status">Loading more…</p>
			{:else if deletions.loadMoreError}
				<div class="notice" role="alert">
					<span>{deletions.loadMoreError.message}</span>
					<button
						type="button"
						class="retry-button"
						onclick={() => void deletions.loadMore()}
					>
						<IconRefresh size={15} stroke={1.75} aria-hidden="true" />
						<span>Retry</span>
					</button>
				</div>
			{:else}
				<button
					type="button"
					class="text-action"
					onclick={() => void deletions.loadMore()}
				>
					Load more
				</button>
			{/if}
		</div>
	{/if}
</GalleryShell>

<style>
	.intro {
		margin: -4px 0 24px;
		color: var(--muted-foreground);
		font-size: 13px;
		line-height: 1.5;
	}

	.intro p {
		max-width: 60ch;
		margin: 0;
	}

	.receipt-list {
		display: grid;
		gap: 2px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.receipt {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 20px;
		padding: 16px 4px;
		border-bottom: 1px solid var(--border);
	}

	.receipt-main {
		min-width: 0;
	}

	.receipt-id {
		margin: 0 0 6px;
		font-size: 14px;
		overflow-wrap: anywhere;
	}

	.meta {
		margin: 3px 0;
		color: var(--muted-foreground);
		font-size: var(--text-metadata);
		font-weight: var(--font-regular);
		line-height: 18px;
		letter-spacing: 0.1px;
	}

	.status {
		margin: 8px 0 0;
		font-size: 12px;
		font-weight: 500;
		color: var(--destructive);
	}

	.status[data-status='completed'] {
		color: var(--muted-foreground);
	}

	.item-error {
		margin: 8px 0 0;
		color: var(--destructive);
		font-size: 12px;
		line-height: 1.45;
	}

	.receipt-actions {
		display: flex;
		flex: 0 0 auto;
		align-items: center;
		gap: 8px;
	}

	.receipt-actions a {
		display: grid;
		place-items: center;
		min-width: 44px;
		min-height: 44px;
		color: var(--muted-foreground);
	}

	.receipt-actions a:hover {
		color: var(--foreground);
	}

	.skeleton-list {
		display: grid;
		gap: 10px;
	}

	.skeleton-row {
		height: 88px;
		border-radius: var(--radius-lg);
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
		max-width: 42ch;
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
		padding: 12px 0 4px;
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

	.text-action:hover:not(:disabled) {
		opacity: 0.8;
	}

	.text-action:disabled {
		opacity: 0.5;
		cursor: default;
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

	@media (max-width: 599px) {
		.receipt {
			align-items: flex-start;
			gap: 10px;
			padding: 14px 0;
		}

		.receipt-actions {
			flex-direction: column;
			gap: 0;
		}

		.state {
			padding: 64px 16px;
		}
	}
</style>
