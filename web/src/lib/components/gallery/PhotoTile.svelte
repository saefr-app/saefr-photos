<script lang="ts">
	import { ImageOff } from '@lucide/svelte';
	import { assetThumbnailPath, type AssetPageItem } from '#lib/api';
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
</script>

<a
	class="tile"
	{href}
	data-asset-id={item.id}
	aria-label={`Open ${item.filename}`}
	onclick={open}
>
	{#if failed}
		<span class="placeholder" aria-hidden="true">
			<ImageOff size={20} />
		</span>
	{:else}
		<img
			src={assetThumbnailPath(item.id)}
			alt=""
			draggable="false"
			loading="lazy"
			decoding="async"
			onerror={() => (failed = true)}
		/>
	{/if}
</a>

<style>
	.tile {
		position: relative;
		display: block;
		width: 100%;
		height: 100%;
		overflow: hidden;
		border-radius: 3px;
		background: var(--color-input);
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
		transition: filter var(--duration-fast) var(--ease-out);
	}

	.placeholder {
		display: grid;
		place-items: center;
		color: var(--color-text-disabled);
	}

	.tile:hover::after,
	.tile:focus-visible::after {
		opacity: 1;
	}

	/*
	 * Draw the ring in the 4px grid gutter, not over the photo. A dark ring on a
	 * black thumbnail (Light) or a light ring on a white one (Dark) was
	 * effectively invisible; the gutter always resolves to the themed canvas,
	 * so the focus token keeps its contrast whatever the photo contains.
	 */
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
