<script lang="ts">
	import IconMaximize from '@tabler/icons-svelte/icons/maximize';
	import IconPhotoOff from '@tabler/icons-svelte/icons/photo-off';
	import IconSquare from '@tabler/icons-svelte/icons/square';
	import IconSquareCheck from '@tabler/icons-svelte/icons/square-check';
	import SelectionCheckbox from '#lib/components/selection/SelectionCheckbox.svelte';
	import * as ContextMenu from '#lib/components/ui/context-menu';
	import { assetTrashThumbnailPath, type TrashPageItem } from '#lib/api';
	import { trashRetentionDisplay } from '#lib/trash/retention';

	let {
		item,
		onopen,
		retentionDays = 30,
		selectionActive = false,
		selected = false,
		onToggleSelect
	}: {
		item: TrashPageItem;
		onopen: (item: TrashPageItem) => void;
		retentionDays?: number;
		selectionActive?: boolean;
		selected?: boolean;
		onToggleSelect?: (id: string, shiftKey: boolean) => void;
	} = $props();

	let failed = $state(false);

	const selectable = $derived(typeof onToggleSelect === 'function');
	const retention = $derived(
		trashRetentionDisplay(item.trashed_at, retentionDays)
	);
	const tileLabel = $derived(
		selectionActive
			? selected
				? `Deselect ${item.filename}`
				: `Select ${item.filename}`
			: `Open ${item.filename}, ${retention.label}`
	);
	const checkboxLabel = $derived(
		selected ? `Deselect ${item.filename}` : `Select ${item.filename}`
	);

	function activate(event: MouseEvent) {
		if (selectable && (selectionActive || event.shiftKey)) {
			event.preventDefault();
			onToggleSelect?.(item.id, event.shiftKey);
			return;
		}
		onopen(item);
	}

	function toggleFromCheckbox(event: MouseEvent) {
		event.preventDefault();
		event.stopPropagation();
		onToggleSelect?.(item.id, event.shiftKey);
	}

	function openFromSelection(event: MouseEvent) {
		event.preventDefault();
		event.stopPropagation();
		onopen(item);
	}
</script>

<div
	class="tile-frame group relative size-full overflow-hidden rounded-sm bg-muted"
	class:selected
	class:selection-active={selectionActive}
	data-selected={selected ? 'true' : undefined}
>
	<ContextMenu.Root>
		<ContextMenu.Trigger class="block size-full">
			<button
				type="button"
				class="tile relative block size-full cursor-pointer overflow-hidden rounded-sm border-0 bg-muted p-0 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring"
				data-trash-item={item.id}
				aria-label={tileLabel}
				onclick={activate}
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
		</ContextMenu.Trigger>
		<ContextMenu.Content class="w-44">
			{#if selectable}
				<ContextMenu.Item onclick={() => onToggleSelect?.(item.id, false)}>
					{#if selected}
						<IconSquareCheck class="size-4" stroke={2} aria-hidden="true" />
					{:else}
						<IconSquare class="size-4" stroke={2} aria-hidden="true" />
					{/if}
					<span>{selected ? 'Deselect photo' : 'Select photo'}</span>
				</ContextMenu.Item>
				<ContextMenu.Separator />
			{/if}
			<ContextMenu.Item onclick={() => onopen(item)}>
				<IconMaximize class="size-4" stroke={2} aria-hidden="true" />
				<span>Open photo</span>
			</ContextMenu.Item>
		</ContextMenu.Content>
	</ContextMenu.Root>

	<span
		class="trash-retention-badge pointer-events-none absolute bottom-1.5 left-1.5 z-10 rounded bg-black/65 px-1.5 py-0.5 text-[11px] leading-4 font-medium text-white backdrop-blur-sm"
		data-trash-retention={retention.disabled
			? 'disabled'
			: String(retention.remainingDays)}
		title={retention.detail}
		aria-hidden="true"
	>
		{retention.label}
	</span>

	{#if selectable}
		<div class="selection-control absolute top-2.5 left-2.5 z-10">
			<SelectionCheckbox
				{selectionActive}
				checked={selected}
				tone="overlay"
				label={checkboxLabel}
				onclick={toggleFromCheckbox}
			/>
		</div>
	{/if}

	{#if selectionActive && selectable}
		<button
			type="button"
			class="selection-open absolute right-1.5 bottom-1.5 z-10 grid size-7 cursor-pointer place-items-center border-0 bg-transparent p-0 text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
			data-selection-open
			title="Open photo"
			aria-label={`Open ${item.filename}`}
			onclick={openFromSelection}
		>
			<IconMaximize size={17} stroke={2.25} class="relative" aria-hidden="true" />
		</button>
	{/if}
</div>

<style>
	.tile-frame {
		/* Short fixed-height scrims (like Google Photos): only the strip
		   behind the corner icons is shaded, never halfway down the photo. */
		--tile-top-scrim: linear-gradient(
			to bottom,
			oklch(0 0 0 / 0.45) 0%,
			oklch(0 0 0 / 0.16) 36px,
			transparent 72px
		);
		--tile-bottom-scrim: linear-gradient(
			to top,
			oklch(0 0 0 / 0.45) 0%,
			oklch(0 0 0 / 0.16) 36px,
			transparent 72px
		);
	}

	.tile-frame.selected {
		background: color-mix(in oklab, var(--primary) 12%, var(--muted));
	}

	.tile {
		transition:
			width 180ms var(--ease-out),
			height 180ms var(--ease-out),
			margin 180ms var(--ease-out),
			border-radius 180ms var(--ease-out);
	}

	/* Uniform fixed-width inset for the selected mat on every side,
	   regardless of tile size/orientation (unlike a scale). Width is
	   keyed to the check circle: the circle sits at top/left 10px in
	   every state (22px disc, center at 21px), and the inner photo
	   corner lands exactly under that center — the icon never moves,
	   the photo shrinks around it, like Google Photos. */
	.tile-frame.selected .tile {
		width: calc(100% - 42px);
		height: calc(100% - 42px);
		margin: 21px;
		border-radius: var(--r-sm);
	}

	.tile::after {
		content: '';
		position: absolute;
		inset: 0;
		z-index: 1;
		background: var(--tile-top-scrim);
		opacity: 0;
		pointer-events: none;
		transition: opacity var(--duration-fast) var(--ease-out);
	}

	.tile-frame:hover .tile::after,
	.tile-frame:has(:focus-visible) .tile::after {
		opacity: 1;
	}

	/* In selection mode the full hover top scrim stays present on every
	   tile — selected (with border) and unselected alike — so the check
	   circles at the top corner stay legible on bright photos. */
	.tile-frame.selection-active .tile::after {
		opacity: 1;
	}

	.tile-frame.selection-active:hover .tile::after,
	.tile-frame.selection-active:has(:focus-visible) .tile::after,
	.tile-frame.selected:hover .tile::after,
	.tile-frame.selected:has(:focus-visible) .tile::after {
		opacity: 1;
	}

	/* No img filter: Photos tiles render thumbnails unfiltered, and a
	   filter here would create a stacking context that buries the
	   bottom scrim (::before) under the image. */

	/* Bottom scrim in selection mode: the normal full-width bottom strip
	   overlay, with the bottom-right corner darkened a bit more (radial
	   layer) so the Open icon there stays clearly visible. */
	.tile::before {
		content: '';
		position: absolute;
		inset: 0;
		z-index: 1;
		background:
			radial-gradient(
				ellipse 150px 110px at bottom right,
				oklch(0 0 0 / 0.35) 0%,
				transparent 70%
			),
			var(--tile-bottom-scrim);
		opacity: 0;
		pointer-events: none;
		transition: opacity var(--duration-fast) var(--ease-out);
	}

	.tile-frame.selection-active:hover .tile::before,
	.tile-frame.selection-active:has(:focus-visible) .tile::before {
		opacity: 1;
	}

	/* Selection affordances appear instantly: no fade/scale/pop motion. */
	.selection-control {
		opacity: 0;
		pointer-events: none;
	}

	.tile-frame:hover .selection-control,
	.tile-frame:has(:focus-visible) .selection-control,
	.tile-frame.selection-active .selection-control,
	.tile-frame.selected .selection-control {
		opacity: 1;
		pointer-events: auto;
	}

	/* The check circle keeps one position in every state (hover reveal,
	   selected, unfilled ring in selection mode): the markup's
	   top-2.5/left-2.5. The selected inset above is keyed to it. */

	/* Keep the Open icon inside the photo area, clear of the selected mat
	   (21px inset + 6px margin from the frame edge). */
	.tile-frame.selected .selection-open {
		right: 27px;
		bottom: 27px;
	}

	.selection-open {
		opacity: 0;
		pointer-events: none;
	}

	.tile-frame:hover .selection-open,
	.tile-frame:has(:focus-visible) .selection-open {
		opacity: 1;
		pointer-events: auto;
	}

	@media (prefers-reduced-motion: reduce) {
		.tile,
		.tile::after,
		.tile::before,
		.selection-control,
		.selection-open {
			transition: none;
		}
	}
</style>
