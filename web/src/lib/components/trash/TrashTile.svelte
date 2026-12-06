<script lang="ts">
	import { ImageOff } from '@lucide/svelte';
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

<button
	type="button"
	class="tile"
	data-trash-item={item.id}
	aria-label={`Open ${item.filename}`}
	onclick={() => onopen(item)}
>
	{#if failed}
		<span class="placeholder" aria-hidden="true">
			<ImageOff size={20} />
		</span>
	{:else}
		<img
			src={assetTrashThumbnailPath(item.id)}
			alt=""
			loading="lazy"
			decoding="async"
			draggable="false"
			onerror={() => (failed = true)}
		/>
	{/if}
</button>

<style>
	.tile {
		position: relative;
		display: block;
		width: 100%;
		padding: 0;
		border: 0;
		overflow: hidden;
		aspect-ratio: 1;
		border-radius: 3px;
		background: var(--color-input);
		cursor: pointer;
	}

	.tile::after {
		content: '';
		position: absolute;
		inset: 0;
		background: rgba(0, 0, 0, 0.28);
		opacity: 0;
		pointer-events: none;
		transition: opacity var(--duration-fast) var(--ease-out);
	}

	img,
	.placeholder {
		display: block;
		width: 100%;
		height: 100%;
	}

	img {
		object-fit: cover;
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

	.placeholder {
		display: grid;
		place-items: center;
		color: var(--color-text-disabled);
	}

	.tile:focus-visible {
		outline-offset: 2px;
	}

	@media (prefers-reduced-motion: reduce) {
		img,
		.tile::after {
			transition: none;
		}
	}
</style>
