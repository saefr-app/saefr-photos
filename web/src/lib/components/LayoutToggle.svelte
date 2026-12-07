<script lang="ts">
	import { tick } from 'svelte';
	import { layout } from '#lib/gallery/layout.svelte';
	import type { GalleryLayout } from '#lib/gallery/layout';
	import WarmTooltip from './svelte-bits/WarmTooltip.svelte';

	const segments: { value: GalleryLayout; label: string }[] = [
		{ value: 'square', label: 'Grid layout' },
		{ value: 'justified', label: 'Mosaic layout' }
	];

	let buttonRefs = $state<Record<GalleryLayout, HTMLButtonElement | null>>({
		square: null,
		justified: null
	});

	function select(next: GalleryLayout) {
		layout.set(next);
	}

	function onKeydown(event: KeyboardEvent, index: number) {
		if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
		event.preventDefault();
		const delta = event.key === 'ArrowRight' ? 1 : -1;
		const nextIndex = (index + delta + segments.length) % segments.length;
		const nextValue = segments[nextIndex].value;
		select(nextValue);
		void tick().then(() => {
			buttonRefs[nextValue]?.focus();
		});
	}
</script>

<div class="layout-toggle" role="radiogroup" aria-label="Layout">
	{#each segments as segment, index (segment.value)}
		{@const selected = layout.preference === segment.value}
		{#if index > 0}
			<span class="divider" aria-hidden="true"></span>
		{/if}
		<WarmTooltip content={segment.label} side="bottom">
			<button
				bind:this={buttonRefs[segment.value]}
				type="button"
				class="segment"
				class:selected
				role="radio"
				aria-checked={selected}
				aria-label={segment.label}
				tabindex={selected ? 0 : -1}
				onclick={() => select(segment.value)}
				onkeydown={(event) => onKeydown(event, index)}
			>
				<span class="icon-wrap" aria-hidden="true">
					{#if segment.value === 'square'}
						<svg
							width="18"
							height="18"
							viewBox="0 0 18 18"
							fill="none"
							stroke="currentColor"
							stroke-width="1.25"
							stroke-linecap="round"
							stroke-linejoin="round"
							aria-hidden="true"
						>
							<rect x="2" y="2" width="6" height="6" rx="1.35" />
							<rect x="10" y="2" width="6" height="6" rx="1.35" />
							<rect x="2" y="10" width="6" height="6" rx="1.35" />
							<rect x="10" y="10" width="6" height="6" rx="1.35" />
						</svg>
					{:else}
						<svg
							width="18"
							height="18"
							viewBox="0 0 18 18"
							fill="none"
							stroke="currentColor"
							stroke-width="1.25"
							stroke-linecap="round"
							stroke-linejoin="round"
							aria-hidden="true"
						>
							<rect x="1.5" y="2" width="9.5" height="6" rx="1.35" />
							<rect x="13" y="2" width="3.5" height="6" rx="1.35" />
							<rect x="1.5" y="10" width="3.5" height="6" rx="1.35" />
							<rect x="7" y="10" width="9.5" height="6" rx="1.35" />
						</svg>
					{/if}
				</span>
			</button>
		</WarmTooltip>
	{/each}
</div>

<style>
	.layout-toggle {
		display: inline-flex;
		align-items: center;
		padding: 0;
		border: 0;
		background: transparent;
	}

	.divider {
		flex: 0 0 auto;
		width: 1px;
		height: 15px;
		background: var(--border-strong);
	}

	.segment {
		display: grid;
		place-items: center;
		width: 28px;
		height: 32px;
		padding: 0;
		border: 0;
		color: var(--toggle-icon);
		background: transparent;
		cursor: pointer;
		transition: color 100ms var(--ease-out);
	}

	.segment:hover:not(.selected) {
		color: var(--toggle-icon-hover);
		background: transparent;
	}

	.segment.selected {
		color: var(--toggle-icon-active);
		background: transparent;
	}

	.segment:focus-visible {
		outline: none;
	}

	.icon-wrap {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 18px;
		height: 18px;
		border-radius: var(--r-xs);
	}

	.segment:focus-visible .icon-wrap {
		outline: 2px solid var(--accent-fg);
		outline-offset: 2px;
	}
</style>
