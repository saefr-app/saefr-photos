<script lang="ts">
	import IconLoader from '@tabler/icons-svelte/icons/loader';
	import IconRotateClockwise from '@tabler/icons-svelte/icons/rotate-clockwise';
	import IconTrash from '@tabler/icons-svelte/icons/trash';
	import IconTrashX from '@tabler/icons-svelte/icons/trash-x';
	import IconX from '@tabler/icons-svelte/icons/x';
	import { Button } from '#lib/components/ui/button';

	let {
		mode,
		count,
		totalLoaded,
		allSelected,
		busy = false,
		busyAction = null,
		onClear,
		onToggleSelectAll,
		onTrash,
		onRestore,
		onDelete
	}: {
		mode: 'photos' | 'trash';
		count: number;
		totalLoaded: number;
		allSelected: boolean;
		busy?: boolean;
		busyAction?: 'trash' | 'restore' | 'delete' | null;
		onClear: () => void;
		onToggleSelectAll: () => void;
		onTrash?: () => void;
		onRestore?: () => void;
		onDelete?: () => void;
	} = $props();

	const trashing = $derived(busy && busyAction === 'trash');
	const restoring = $derived(busy && busyAction === 'restore');
	const deleting = $derived(busy && busyAction === 'delete');
</script>

<div
	data-bulk-action-bar
	data-mode={mode}
	role="toolbar"
	aria-label="Bulk actions"
	aria-busy={busy}
	class="bulk-controls pointer-events-auto flex shrink-0 items-center gap-1.5"
>
	<span
		data-bulk-count
		class="shrink-0 pr-0.5 text-[13px] leading-none font-medium tabular-nums text-foreground"
		aria-live="polite"
	>{count} selected</span>

	<span class="mx-0.5 h-3.5 w-px shrink-0 bg-border" aria-hidden="true"></span>

	<Button
		type="button"
		variant="ghost"
		size="xs"
		class="h-7 shrink-0 cursor-pointer rounded-lg px-2 text-[13px] font-medium text-muted-foreground hover:bg-accent hover:text-foreground disabled:cursor-not-allowed"
		aria-label={allSelected ? 'Deselect all' : 'Select all'}
		disabled={busy || totalLoaded === 0}
		onclick={onToggleSelectAll}
	>
		<span class="sm:hidden">{allSelected ? 'None' : 'All'}</span>
		<span class="hidden sm:inline">{allSelected ? 'Deselect all' : 'Select all'}</span>
	</Button>

	{#if mode === 'photos'}
		<Button
			type="button"
			variant="outline"
			size="xs"
			data-bulk-trash
			class="h-7 shrink-0 cursor-pointer gap-1.5 rounded-lg border-border bg-card px-2.5 text-[13px] font-medium text-foreground shadow-none hover:border-destructive/40 hover:bg-destructive/10 hover:text-destructive disabled:cursor-not-allowed dark:bg-card dark:hover:border-destructive/40 dark:hover:bg-destructive/10 dark:hover:text-destructive"
			aria-label="Move to Trash"
			aria-busy={trashing}
			disabled={busy}
			onclick={() => onTrash?.()}
		>
			{#if trashing}
				<IconLoader class="size-3.5 animate-spin" stroke={2} aria-hidden="true" />
				<span>Moving…</span>
			{:else}
				<IconTrash class="size-3.5 text-destructive" stroke={2} aria-hidden="true" />
				<span class="sm:hidden">Trash</span>
				<span class="hidden sm:inline">Move to Trash</span>
			{/if}
		</Button>
	{:else}
		<Button
			type="button"
			variant="outline"
			size="xs"
			data-bulk-restore
			class="h-7 shrink-0 cursor-pointer gap-1.5 rounded-lg border-border bg-card px-2.5 text-[13px] font-medium text-foreground shadow-none hover:bg-accent disabled:cursor-not-allowed dark:bg-card"
			aria-label="Restore"
			aria-busy={restoring}
			disabled={busy}
			onclick={() => onRestore?.()}
		>
			{#if restoring}
				<IconLoader class="size-3.5 animate-spin" stroke={2} aria-hidden="true" />
				<span>Restoring…</span>
			{:else}
				<IconRotateClockwise class="size-3.5" stroke={2} aria-hidden="true" />
				<span class="hidden sm:inline">Restore</span>
			{/if}
		</Button>

		<Button
			type="button"
			variant="destructive"
			size="xs"
			data-bulk-delete
			class="h-7 shrink-0 cursor-pointer gap-1.5 rounded-lg border-0 bg-destructive px-2.5 text-[13px] font-medium text-destructive-foreground shadow-none hover:bg-destructive/90 disabled:cursor-not-allowed dark:bg-destructive dark:text-destructive-foreground dark:hover:bg-destructive/90"
			aria-label="Delete permanently"
			aria-busy={deleting}
			disabled={busy}
			onclick={() => onDelete?.()}
		>
			{#if deleting}
				<IconLoader class="size-3.5 animate-spin" stroke={2} aria-hidden="true" />
				<span>Deleting…</span>
			{:else}
				<IconTrashX class="size-3.5" stroke={2} aria-hidden="true" />
				<span class="hidden sm:inline">Delete permanently</span>
			{/if}
		</Button>
	{/if}

	<Button
		type="button"
		variant="ghost"
		size="icon-xs"
		class="size-7 shrink-0 cursor-pointer rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground disabled:cursor-not-allowed"
		aria-label="Clear selection"
		disabled={busy}
		onclick={onClear}
	>
		<IconX class="size-4" stroke={1.85} aria-hidden="true" />
	</Button>
</div>

<style>
	.bulk-controls {
		animation: bulk-controls-in 160ms var(--ease-out) both;
	}

	@keyframes bulk-controls-in {
		from {
			opacity: 0;
			transform: translateX(6px);
		}
		to {
			opacity: 1;
			transform: translateX(0);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.bulk-controls {
			animation: none;
		}

		.bulk-controls :global(.animate-spin) {
			animation: none;
		}

		.bulk-controls :global(button) {
			transition-duration: 0.01ms !important;
		}
	}
</style>
