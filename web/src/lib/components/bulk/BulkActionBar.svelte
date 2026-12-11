<script lang="ts">
	import IconRestore from '@tabler/icons-svelte/icons/restore';
	import IconTrash from '@tabler/icons-svelte/icons/trash';
	import IconX from '@tabler/icons-svelte/icons/x';
	import { Button } from '#lib/components/ui/button';

	let {
		mode,
		count,
		allSelected = false,
		busy = false,
		onSelectAll,
		onClear,
		onTrash,
		onRestore,
		onDelete
	}: {
		mode: 'photos' | 'trash';
		count: number;
		allSelected?: boolean;
		busy?: boolean;
		onSelectAll: () => void;
		onClear: () => void;
		onTrash?: () => void;
		onRestore?: () => void;
		onDelete?: () => void;
	} = $props();

	// The bar is the one surface allowed to show an off-screen action, so it
	// always reflects the exact current selection.
	let label = $derived(`${count} selected`);
</script>

<div
	class="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-4 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))]"
>
	<div
		class="bulk-bar pointer-events-auto flex max-w-[calc(100vw-2rem)] flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-border bg-popover/92 p-2 pl-3 text-popover-foreground shadow-lg backdrop-blur-md"
		role="toolbar"
		aria-label="Bulk actions"
		aria-busy={busy}
	>
		<span class="mr-1 text-sm font-medium tabular-nums" aria-live="polite">
			{label}
		</span>

		<span class="mx-1 h-5 w-px bg-border" aria-hidden="true"></span>

		<Button
			type="button"
			variant="ghost"
			size="sm"
			disabled={busy || allSelected}
			onclick={onSelectAll}
		>
			Select all
		</Button>
		<Button
			type="button"
			variant="ghost"
			size="sm"
			disabled={busy}
			aria-keyshortcuts="Escape"
			onclick={onClear}
		>
			<IconX class="size-4" stroke={2} aria-hidden="true" />
			Clear
			<kbd
				class="ml-0.5 hidden rounded border border-border bg-muted px-1 py-px font-sans text-[10px] leading-4 text-muted-foreground sm:inline"
				aria-hidden="true">Esc</kbd
			>
		</Button>

		<span class="mx-1 h-5 w-px bg-border" aria-hidden="true"></span>

		{#if mode === 'photos'}
			<Button
				type="button"
				variant="secondary"
				size="sm"
				disabled={busy}
				onclick={onTrash}
			>
				<IconTrash class="size-4" stroke={2} aria-hidden="true" />
				Move to Trash
			</Button>
		{:else}
			<Button
				type="button"
				variant="outline"
				size="sm"
				disabled={busy}
				onclick={onRestore}
			>
				<IconRestore class="size-4" stroke={2} aria-hidden="true" />
				Restore
			</Button>
			<Button
				type="button"
				variant="destructive"
				size="sm"
				disabled={busy}
				onclick={onDelete}
			>
				<IconTrash class="size-4" stroke={2} aria-hidden="true" />
				Delete permanently
			</Button>
		{/if}
	</div>
</div>

<style>
	.bulk-bar {
		animation: bulk-bar-in 140ms var(--ease-out);
	}

	@keyframes bulk-bar-in {
		from {
			transform: translateY(8px);
			opacity: 0;
		}
		to {
			transform: translateY(0);
			opacity: 1;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.bulk-bar {
			animation: none;
		}
	}
</style>
