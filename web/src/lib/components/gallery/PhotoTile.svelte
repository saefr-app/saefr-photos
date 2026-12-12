<script lang="ts">
	import IconExternalLink from '@tabler/icons-svelte/icons/external-link';
	import IconLink from '@tabler/icons-svelte/icons/link';
	import IconMaximize from '@tabler/icons-svelte/icons/maximize';
	import IconPhotoOff from '@tabler/icons-svelte/icons/photo-off';
	import { goto } from '$app/navigation';
	import * as ContextMenu from '#lib/components/ui/context-menu';
	import { assetThumbnailPath, type AssetPageItem } from '#lib/api';
	import { toast } from '#lib/feedback/toast.svelte';
	import { gallery } from '#lib/gallery/gallery.svelte';

	let { item }: { item: AssetPageItem } = $props();

	let failed = $state(false);

	const href = $derived(`/photos/${encodeURIComponent(item.id)}`);

	function open(event: MouseEvent) {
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
		<a
			class="tile relative block size-full overflow-hidden rounded-sm bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
			{href}
			data-asset-id={item.id}
			aria-label={`Open ${item.filename}`}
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

<style>
	.tile::after {
		content: '';
		position: absolute;
		inset: 0;
		background: var(--tile-hover-scrim);
		opacity: 0;
		pointer-events: none;
		transition: opacity var(--duration-fast) var(--ease-out);
	}

	.tile:hover::after,
	.tile:focus-visible::after {
		opacity: 1;
	}

	@media (prefers-reduced-motion: reduce) {
		.tile::after {
			transition: none;
		}
	}
</style>
