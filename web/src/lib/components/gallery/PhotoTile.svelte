<script lang="ts">
	import IconExternalLink from '@tabler/icons-svelte/icons/external-link';
	import IconLink from '@tabler/icons-svelte/icons/link';
	import IconMaximize from '@tabler/icons-svelte/icons/maximize';
	import IconPhotoOff from '@tabler/icons-svelte/icons/photo-off';
	import { goto } from '$app/navigation';
	import SelectionCheckbox from '#lib/components/selection/SelectionCheckbox.svelte';
	import * as ContextMenu from '#lib/components/ui/context-menu';
	import { assetThumbnailPath, type AssetPageItem } from '#lib/api';
	import { toast } from '#lib/feedback/toast.svelte';
	import { gallery } from '#lib/gallery/gallery.svelte';
	import { cn } from '#lib/utils';

	let {
		item,
		selected = false,
		selectionActive = false,
		onselect
	}: {
		item: AssetPageItem;
		selected?: boolean;
		selectionActive?: boolean;
		onselect?: (event: { shiftKey: boolean }) => void;
	} = $props();

	let failed = $state(false);

	const href = $derived(`/photos/${encodeURIComponent(item.id)}`);
	// The checkbox and its top scrim stay visible while selection mode is on,
	// so a selected photo keeps a readable control over any thumbnail.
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
		// Modifier and alternate-button activations leave this page; remembering
		// its scroll snapshot or a viewer return would be wrong for those.
		if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
		gallery.markOpenedFromGallery(item.id);
	}

	function openPhoto() {
		gallery.markOpenedFromGallery(item.id);
		void goto(href);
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

<ContextMenu.Root>
	<ContextMenu.Trigger class="block size-full">
		<div class="group/tile relative size-full">
			<a
				class="tile relative block size-full overflow-hidden rounded-sm bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
				{href}
				data-asset-id={item.id}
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
						src={assetThumbnailPath(item.id)}
						alt=""
						draggable="false"
						loading="lazy"
						decoding="async"
						onerror={() => (failed = true)}
					/>
				{/if}
			</a>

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
	<ContextMenu.Content class="w-48">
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
		.tile {
			transition: none;
		}

		.tile::after {
			transition: none;
		}
	}
</style>
