<script lang="ts">
	import IconMaximize from '@tabler/icons-svelte/icons/maximize';
	import IconPhotoOff from '@tabler/icons-svelte/icons/photo-off';
	import * as ContextMenu from '#lib/components/ui/context-menu';
	import { assetTrashThumbnailPath, type TrashPageItem } from '#lib/api';

	let {
		item,
		onopen
	}: {
		item: TrashPageItem;
		onopen: (item: TrashPageItem) => void;
	} = $props();

	let failed = $state(false);
</script>

<ContextMenu.Root>
	<ContextMenu.Trigger class="block size-full">
		<button
			type="button"
			class="tile relative block size-full cursor-pointer overflow-hidden rounded-sm border-0 bg-muted p-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
			data-trash-item={item.id}
			aria-label={`Open ${item.filename}`}
			onclick={() => onopen(item)}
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
		<ContextMenu.Item onclick={() => onopen(item)}>
			<IconMaximize class="size-4" stroke={2} aria-hidden="true" />
			<span>Open photo</span>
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

	img {
		filter: saturate(0.72);
		transition: filter var(--duration-fast) var(--ease-out);
	}

	.tile:hover img,
	.tile:focus-visible img {
		filter: saturate(0.9);
	}

	.tile:hover::after,
	.tile:focus-visible::after {
		opacity: 1;
	}

	@media (prefers-reduced-motion: reduce) {
		img,
		.tile::after {
			transition: none;
		}
	}
</style>
