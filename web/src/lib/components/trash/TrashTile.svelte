<script lang="ts">
	import IconMaximize from '@tabler/icons-svelte/icons/maximize';
	import IconPhotoOff from '@tabler/icons-svelte/icons/photo-off';
	import SelectionCheckbox from '#lib/components/selection/SelectionCheckbox.svelte';
	import * as ContextMenu from '#lib/components/ui/context-menu';
	import { assetTrashThumbnailPath, type TrashPageItem } from '#lib/api';
	import { cn } from '#lib/utils';

	let {
		item,
		onopen,
		selected = false,
		selectionActive = false,
		onselect
	}: {
		item: TrashPageItem;
		onopen: (item: TrashPageItem) => void;
		selected?: boolean;
		selectionActive?: boolean;
		onselect?: (event: { shiftKey: boolean }) => void;
	} = $props();

	let failed = $state(false);
	const selectionVisible = $derived(selectionActive || selected);
	const checkboxClass = $derived(
		cn(
			'absolute top-2 left-2 z-10 transition-opacity',
			selectionVisible
				? 'pointer-events-auto opacity-100'
				: 'pointer-events-none opacity-0 group-hover/tile:pointer-events-auto group-hover/tile:opacity-100 group-focus-within/tile:pointer-events-auto group-focus-within/tile:opacity-100'
		)
	);

	function open(event: MouseEvent) {
		if (onselect && selectionActive) {
			event.preventDefault();
			onselect(event);
			return;
		}
		onopen(item);
	}
</script>

<ContextMenu.Root>
	<ContextMenu.Trigger class="block size-full">
		<div class="group/tile relative size-full">
			<button
				type="button"
				class="tile relative block size-full cursor-pointer overflow-hidden rounded-sm border-0 bg-muted p-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
				data-trash-item={item.id}
				data-selected={selected ? '' : undefined}
				data-show-scrim={selectionVisible ? '' : undefined}
				aria-label={selectionActive
					? `${selected ? 'Deselect' : 'Select'} ${item.filename}`
					: `Open ${item.filename}`}
				onclick={open}
			>
				{#if failed}
					<span class="placeholder grid size-full place-items-center text-muted-foreground" aria-hidden="true">
						<IconPhotoOff size={20} stroke={1.75} />
					</span>
				{:else}
					<img
						class="block size-full object-cover"
						src={assetTrashThumbnailPath(item.id)}
						alt=""
						loading="lazy"
						decoding="async"
						draggable="false"
						onerror={() => (failed = true)}
					/>
				{/if}
			</button>

			{#if selected}
				<span
					class="pointer-events-none absolute inset-0 rounded-sm ring-[3px] ring-primary ring-inset"
					aria-hidden="true"
				></span>
			{/if}

			{#if onselect}
				<div class={checkboxClass}>
					<SelectionCheckbox
						checked={selected}
						label={selected
							? `Deselect ${item.filename}`
							: `Select ${item.filename}`}
						onclick={(event) => {
							event.preventDefault();
							event.stopPropagation();
							onselect(event);
						}}
					/>
				</div>
			{/if}
		</div>
	</ContextMenu.Trigger>
	<ContextMenu.Content class="w-44">
		<ContextMenu.Item onclick={() => onopen(item)}>
			<IconMaximize class="size-4" stroke={2} aria-hidden="true" />
			<span>Open photo</span>
		</ContextMenu.Item>
		{#if onselect}
			<ContextMenu.Separator />
			<ContextMenu.Item onclick={() => onselect({ shiftKey: false })}>
				<span>{selected ? 'Deselect' : 'Select'}</span>
			</ContextMenu.Item>
		{/if}
	</ContextMenu.Content>
</ContextMenu.Root>

<style>
	.tile {
		transition: transform var(--duration-fast) var(--ease-out);
	}

	/* Only the top strip darkens, keeping the photo readable underneath. */
	.tile::after {
		content: '';
		position: absolute;
		inset: 0 0 auto 0;
		height: 48%;
		background: linear-gradient(
			to bottom,
			rgb(0 0 0 / 0.5),
			rgb(0 0 0 / 0.22) 52%,
			transparent
		);
		opacity: 0;
		pointer-events: none;
		transition: opacity var(--duration-fast) var(--ease-out);
	}

	img {
		filter: saturate(0.72);
		transition: filter var(--duration-fast) var(--ease-out);
	}

	.tile:hover img,
	.tile:focus-visible img {
		filter: saturate(0.9);
	}

	.tile:hover::after,
	.tile:focus-visible::after,
	.tile[data-show-scrim]::after {
		opacity: 1;
	}

	/* The ring is a sibling overlay, so only the subtle inset scale remains here. */
	.tile[data-selected] {
		transform: scale(0.98);
	}

	@media (prefers-reduced-motion: reduce) {
		img,
		.tile,
		.tile::after {
			transition: none;
		}
	}
</style>
