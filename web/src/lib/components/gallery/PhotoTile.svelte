<script lang="ts">
	import IconExternalLink from '@tabler/icons-svelte/icons/external-link';
	import IconLink from '@tabler/icons-svelte/icons/link';
	import IconMaximize from '@tabler/icons-svelte/icons/maximize';
	import IconPhotoOff from '@tabler/icons-svelte/icons/photo-off';
	import IconSquare from '@tabler/icons-svelte/icons/square';
	import IconSquareCheck from '@tabler/icons-svelte/icons/square-check';
	import { goto } from '$app/navigation';
	import SelectionCheckbox from '#lib/components/selection/SelectionCheckbox.svelte';
	import * as ContextMenu from '#lib/components/ui/context-menu';
	import { assetThumbnailPath, type AssetPageItem } from '#lib/api';
	import { toast } from '#lib/feedback/toast.svelte';
	import { gallery } from '#lib/gallery/gallery.svelte';

	let {
		item,
		selectionActive = false,
		selected = false,
		onToggleSelect
	}: {
		item: AssetPageItem;
		selectionActive?: boolean;
		selected?: boolean;
		onToggleSelect?: (id: string, shiftKey: boolean) => void;
	} = $props();

	let failed = $state(false);

	const href = $derived(`/photos/${encodeURIComponent(item.id)}`);
	const selectable = $derived(typeof onToggleSelect === 'function');
	const tileLabel = $derived(
		selectionActive
			? selected
				? `Deselect ${item.filename}`
				: `Select ${item.filename}`
			: `Open ${item.filename}`
	);
	const checkboxLabel = $derived(
		selected ? `Deselect ${item.filename}` : `Select ${item.filename}`
	);

	function open(event: MouseEvent) {
		if (selectionActive && selectable && !event.metaKey && !event.ctrlKey && !event.altKey) {
			event.preventDefault();
			onToggleSelect?.(item.id, event.shiftKey);
			return;
		}
		// Modifier and alternate-button activations leave this page; remembering
		// its scroll snapshot or a viewer return would be wrong for those.
		if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
		gallery.markOpenedFromGallery(item.id);
	}

	function toggleFromCheckbox(event: MouseEvent) {
		event.preventDefault();
		event.stopPropagation();
		onToggleSelect?.(item.id, event.shiftKey);
	}

	function openPhoto() {
		gallery.markOpenedFromGallery(item.id);
		void goto(href);
	}

	function openFromSelection(event: MouseEvent) {
		event.preventDefault();
		event.stopPropagation();
		openPhoto();
	}

	function openInNewTab() {
		window.open(href, '_blank', 'noopener,noreferrer');
	}

	async function copyLink() {
		try {
			const url = new URL(href, window.location.origin).toString();
			await navigator.clipboard.writeText(url);
			toast.show({
				title: 'Link copied',
				description: item.filename,
				variant: 'info',
				duration: 2500
			});
		} catch {
			toast.show({
				title: 'Could not copy link',
				variant: 'error',
				duration: 3500
			});
		}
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
			<a
				class="tile relative block size-full overflow-hidden rounded-sm bg-muted focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring"
				{href}
				data-asset-id={item.id}
				aria-label={tileLabel}
				onclick={open}
			>
				{#if failed}
					<span class="placeholder grid size-full place-items-center text-muted-foreground" aria-hidden="true">
						<IconPhotoOff size={20} stroke={1.75} />
					</span>
				{:else}
					<img
						class="block size-full object-cover"
						src={assetThumbnailPath(item.id)}
						alt=""
						draggable="false"
						loading="lazy"
						decoding="async"
						onerror={() => (failed = true)}
					/>
				{/if}
			</a>
		</ContextMenu.Trigger>
		<ContextMenu.Content class="w-48">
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
			<ContextMenu.Item onclick={openPhoto}>
				<IconMaximize class="size-4" stroke={2} aria-hidden="true" />
				<span>Open photo</span>
			</ContextMenu.Item>
			<ContextMenu.Item onclick={openInNewTab}>
				<IconExternalLink class="size-4" stroke={2} aria-hidden="true" />
				<span>Open in new tab</span>
			</ContextMenu.Item>
			<ContextMenu.Separator />
			<ContextMenu.Item onclick={() => void copyLink()}>
				<IconLink class="size-4" stroke={2} aria-hidden="true" />
				<span>Copy link</span>
			</ContextMenu.Item>
		</ContextMenu.Content>
	</ContextMenu.Root>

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

	/* Bottom scrim in selection mode: the normal full-width bottom strip
	   overlay, with the bottom-right corner darkened a bit more (radial
	   layer) so the Open icon there stays clearly visible. */
	.tile::before {
		content: '';
		position: absolute;
		inset: 0;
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
