<script lang="ts">
	import { Check, Minus, Plus } from '@lucide/svelte';
	import { gridDensity } from '#lib/gallery/grid-density.svelte';
	import type { GalleryLayout } from '#lib/gallery/layout';
	import { layout } from '#lib/gallery/layout.svelte';
	import { TIMELINE_GROUPING_OPTIONS } from '#lib/gallery/timeline-grouping';
	import { timelineGrouping } from '#lib/gallery/timeline-grouping.svelte';
	import { theme, type ThemePreference } from '#lib/theme';
	import '../settings.css';

	type ThemeOption = {
		value: ThemePreference;
		label: string;
	};

	const options: ThemeOption[] = [
		{ value: 'auto', label: 'Auto' },
		{ value: 'light', label: 'Light' },
		{ value: 'dark', label: 'Dark' }
	];

	const layoutOptions: { value: GalleryLayout; label: string }[] = [
		{ value: 'square', label: 'Grid' },
		{ value: 'justified', label: 'Mosaic' }
	];

	const resolvedLabel = $derived(theme.resolved === 'dark' ? 'Dark' : 'Light');
	const isMosaic = $derived(layout.preference === 'justified');
	const isMinDensity = $derived(gridDensity.photosPerRow <= gridDensity.min);
	const isMaxDensity = $derived(gridDensity.photosPerRow >= gridDensity.max);
</script>

<svelte:head><title>Appearance · Saefr</title></svelte:head>

{#snippet previewScene(sceneTheme: 'light' | 'dark')}
	<span class="preview-window" data-theme={sceneTheme}>
		<span class="preview-sidebar">
			<span class="preview-brand"></span>
			<span class="preview-nav active"></span>
			<span class="preview-nav"></span>
			<span class="preview-nav"></span>
		</span>
		<span class="preview-panel">
			<span class="preview-strip">
				<span class="preview-strip-bar"></span>
			</span>
			<span class="preview-grid">
				<span></span><span></span><span></span>
				<span></span><span></span><span></span>
			</span>
		</span>
	</span>
{/snippet}

<section class="settings-page">
	<div class="page-heading">
		<h1>Appearance</h1>
		<p>Choose how Saefr looks on this device.</p>
	</div>

	<section class="settings-section">
		<h2>Theme</h2>
		<fieldset class="theme-grid">
			<legend class="sr-only">Theme</legend>
			{#each options as option (option.value)}
				{@const selected = theme.preference === option.value}
				<label class="theme-tile" class:selected>
					<input
						type="radio"
						name="theme"
						value={option.value}
						checked={selected}
						onchange={() => theme.set(option.value)}
					/>
					<span class="preview-frame" aria-hidden="true">
						<span class="preview-canvas">
							{#if option.value === 'auto'}
								<span class="preview-half left">{@render previewScene('light')}</span>
								<span class="preview-half right">{@render previewScene('dark')}</span>
								<span class="preview-seam"></span>
							{:else}
								{@render previewScene(option.value)}
							{/if}
						</span>
					</span>
					<span class="tile-meta">
						<strong class="tile-label">{option.label}</strong>
						{#if option.value === 'auto'}
							<span class="tile-sub">(currently {resolvedLabel})</span>
						{/if}
					</span>
				</label>
			{/each}
		</fieldset>

		<p class="hint saved-note">Saved on this device.</p>
	</section>

	<section class="settings-section">
		<h2>Gallery layout</h2>
		<p class="section-helper">
			Choose how photos and Trash items are arranged on this device.
		</p>

		<div class="gallery-controls">
			<fieldset class="layout-grid">
				<legend class="sr-only">Gallery layout</legend>
				{#each layoutOptions as option (option.value)}
					{@const selected = layout.preference === option.value}
					<label class="layout-tile" class:selected>
						<input
							type="radio"
							name="gallery-layout"
							value={option.value}
							checked={selected}
							onchange={() => layout.set(option.value)}
						/>
						{#if selected}
							<span class="layout-check" aria-hidden="true">
								<Check size={15} strokeWidth={2.25} />
							</span>
						{/if}
						{#if option.value === 'square'}
							<svg
								width="34"
								height="34"
								viewBox="0 0 36 36"
								fill="none"
								stroke="currentColor"
								stroke-width="1.5"
								stroke-linecap="round"
								stroke-linejoin="round"
								aria-hidden="true"
							>
								<rect x="4" y="4" width="28" height="28" rx="4.5" />
								<line x1="13.33" y1="4" x2="13.33" y2="32" />
								<line x1="22.67" y1="4" x2="22.67" y2="32" />
								<line x1="4" y1="13.33" x2="32" y2="13.33" />
								<line x1="4" y1="22.67" x2="32" y2="22.67" />
							</svg>
						{:else}
							<svg
								width="34"
								height="34"
								viewBox="0 0 36 36"
								fill="none"
								stroke="currentColor"
								stroke-width="1.5"
								stroke-linecap="round"
								stroke-linejoin="round"
								aria-hidden="true"
							>
								<rect x="4" y="4" width="28" height="28" rx="4.5" />
								<line x1="20" y1="4" x2="20" y2="20" />
								<line x1="4" y1="20" x2="32" y2="20" />
								<line x1="15" y1="20" x2="15" y2="32" />
							</svg>
						{/if}
						<span class="layout-label">{option.label}</span>
					</label>
				{/each}
			</fieldset>

			<div class="control-row" class:disabled={isMosaic} data-settings-density>
				<div class="control-copy">
					<span class="control-title">Photos per row</span>
					{#if isMosaic}
						<span class="control-note">Applies to Grid layout</span>
					{:else}
						<span class="control-note">5 to 10 columns on desktop</span>
					{/if}
				</div>

				<div class="stepper" role="group" aria-label="Photos per row">
					<button
						type="button"
						class="stepper-btn"
						aria-label="Decrease photos per row"
						disabled={isMosaic || isMinDensity}
						onclick={() => gridDensity.decrement()}
					>
						<Minus size={15} strokeWidth={2} aria-hidden="true" />
					</button>
					<span class="stepper-value" aria-live="polite">
						{gridDensity.photosPerRow}
					</span>
					<button
						type="button"
						class="stepper-btn"
						aria-label="Increase photos per row"
						disabled={isMosaic || isMaxDensity}
						onclick={() => gridDensity.increment()}
					>
						<Plus size={15} strokeWidth={2} aria-hidden="true" />
					</button>
				</div>
			</div>

			<div class="control-row grouping-row">
				<div class="control-copy">
					<span class="control-title" id="settings-group-by-label">
						Group photos by
					</span>
					<span class="control-note">
						Timeline section headers in Photos
					</span>
				</div>

				<div
					class="segmented"
					role="radiogroup"
					aria-labelledby="settings-group-by-label"
				>
					{#each TIMELINE_GROUPING_OPTIONS as option (option.value)}
						{@const selected = timelineGrouping.preference === option.value}
						<button
							type="button"
							class="segment-btn"
							class:selected
							role="radio"
							aria-checked={selected}
							onclick={() => timelineGrouping.set(option.value)}
						>
							{option.label}
						</button>
					{/each}
				</div>
			</div>
		</div>
	</section>
</section>

<style>
	.theme-grid {
		display: flex;
		flex-wrap: wrap;
		gap: 16px;
		margin: 0;
		padding: 0;
		border: 0;
	}

	.theme-tile {
		position: relative;
		display: inline-flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 8px;
		cursor: pointer;
	}

	.theme-tile input,
	.layout-tile input {
		position: absolute;
		width: 1px;
		height: 1px;
		margin: -1px;
		padding: 0;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
		border: 0;
	}

	.preview-frame {
		display: block;
		width: 148px;
		height: 92px;
		padding: 2px;
		border: 2px solid var(--border-strong);
		border-radius: var(--r-lg);
		background: transparent;
		transition: border-color 100ms var(--ease-out);
	}

	.theme-tile:hover .preview-frame {
		border-color: var(--text-3);
	}

	.theme-tile.selected .preview-frame {
		border-color: var(--accent);
	}

	.theme-tile:has(input:focus-visible) .preview-frame,
	.layout-tile:has(input:focus-visible) {
		outline: 2px solid var(--accent-fg);
		outline-offset: 2px;
	}

	.preview-canvas {
		position: relative;
		display: block;
		width: 100%;
		height: 100%;
		overflow: hidden;
		border-radius: var(--r-md);
		border: 1px solid var(--border);
	}

	.preview-half {
		position: absolute;
		inset: 0;
	}

	.preview-half.left {
		clip-path: inset(0 50% 0 0);
	}

	.preview-half.right {
		clip-path: inset(0 0 0 50%);
	}

	.preview-seam {
		position: absolute;
		top: 0;
		bottom: 0;
		left: 50%;
		width: 1px;
		background: var(--border-strong);
	}

	.preview-window {
		display: grid;
		grid-template-columns: 32px minmax(0, 1fr);
		gap: 5px;
		width: 100%;
		height: 100%;
		padding: 6px;
		background: var(--bg-window);
	}

	.preview-sidebar {
		display: flex;
		flex-direction: column;
		gap: 4px;
		padding-top: 2px;
	}

	.preview-brand {
		display: block;
		width: 18px;
		height: 4px;
		margin-bottom: 3px;
		border-radius: var(--r-xs);
		background: var(--text-3);
	}

	.preview-nav {
		display: block;
		width: 100%;
		height: 6px;
		border-radius: var(--r-xs);
		background: var(--border-strong);
	}

	.preview-nav.active {
		background: var(--nav-active-bg);
	}

	.preview-panel {
		display: flex;
		flex-direction: column;
		gap: 4px;
		padding: 5px;
		border: 1px solid var(--border);
		border-radius: var(--r-xs);
		background: var(--bg-panel);
		overflow: hidden;
	}

	.preview-strip {
		display: flex;
		align-items: center;
		height: 6px;
	}

	.preview-strip-bar {
		display: block;
		width: 28px;
		height: 3px;
		border-radius: var(--r-xs);
		background: var(--text-3);
	}

	.preview-grid {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 3px;
		flex: 1 1 auto;
	}

	.preview-grid span {
		display: block;
		border-radius: var(--r-xs);
		background: var(--bg-raised);
	}

	.tile-meta {
		display: inline-flex;
		align-items: baseline;
		gap: 5px;
	}

	.tile-label {
		color: var(--text);
		font-size: 14px;
		font-weight: var(--font-medium);
		line-height: 20px;
	}

	.tile-sub {
		color: var(--text-3);
		font-size: 12px;
		line-height: 16px;
	}

	.saved-note {
		margin-top: 12px;
	}

	.gallery-controls {
		display: grid;
		gap: 12px;
		max-width: 480px;
	}

	.layout-grid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 10px;
		margin: 0;
		padding: 0;
		border: 0;
	}

	.layout-tile {
		position: relative;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 6px;
		min-height: 92px;
		padding: 12px;
		border: 1px solid var(--border);
		border-radius: 14px;
		color: var(--text-2);
		background: var(--bg-raised);
		cursor: pointer;
		transition:
			color 100ms var(--ease-out),
			background-color 100ms var(--ease-out),
			border-color 100ms var(--ease-out);
	}

	.layout-tile:hover:not(.selected) {
		color: var(--text);
		border-color: var(--border-strong);
	}

	.layout-tile.selected {
		color: var(--text);
		border-color: var(--accent-fg);
		background: var(--accent-subtle);
	}

	.layout-check {
		position: absolute;
		top: 8px;
		right: 9px;
		display: inline-flex;
		color: var(--accent-fg);
	}

	.layout-label {
		font-size: 13.5px;
		font-weight: var(--font-medium);
		line-height: 18px;
	}

	.control-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding: 12px 14px;
		border: 1px solid var(--border);
		border-radius: 14px;
		background: var(--bg-raised);
		transition: opacity 120ms var(--ease-out);
	}

	.control-row.disabled {
		opacity: 0.56;
	}

	.control-copy {
		display: grid;
		gap: 2px;
		min-width: 0;
	}

	.control-title {
		color: var(--text);
		font-size: 14px;
		font-weight: var(--font-medium);
		line-height: 20px;
	}

	.control-note {
		color: var(--text-3);
		font-size: 12.5px;
		line-height: 16px;
	}

	.stepper {
		display: inline-flex;
		align-items: center;
		flex: 0 0 auto;
		height: 36px;
		padding: 2px;
		border: 1px solid var(--border);
		border-radius: 10px;
		background: var(--bg-popover);
	}

	.stepper-btn {
		display: grid;
		place-items: center;
		width: 30px;
		height: 30px;
		padding: 0;
		border: 0;
		border-radius: 8px;
		color: var(--text);
		background: transparent;
		cursor: pointer;
		transition:
			background-color 100ms var(--ease-out),
			color 100ms var(--ease-out);
	}

	.stepper-btn:hover:not(:disabled) {
		background: var(--hover);
	}

	.stepper-btn:disabled {
		color: var(--text-3);
		opacity: 0.45;
		cursor: default;
	}

	.stepper-btn:focus-visible,
	.segment-btn:focus-visible {
		outline: 2px solid var(--accent-fg);
		outline-offset: 1px;
	}

	.stepper-value {
		min-width: 26px;
		padding: 0 4px;
		color: var(--text);
		font-size: 14px;
		font-weight: var(--font-semibold);
		font-variant-numeric: tabular-nums;
		text-align: center;
		line-height: 20px;
	}

	.segmented {
		display: inline-flex;
		flex-wrap: wrap;
		gap: 2px;
		padding: 3px;
		border: 1px solid var(--border);
		border-radius: 10px;
		background: var(--bg-popover);
	}

	.segment-btn {
		height: 30px;
		padding: 0 11px;
		border: 0;
		border-radius: 7px;
		color: var(--text-2);
		background: transparent;
		font-size: 13px;
		font-weight: var(--font-medium);
		cursor: pointer;
		transition:
			background-color 100ms var(--ease-out),
			color 100ms var(--ease-out);
	}

	.segment-btn:hover:not(.selected) {
		color: var(--text);
		background: var(--hover);
	}

	.segment-btn.selected {
		color: var(--accent-fg);
		background: var(--accent-subtle);
	}

	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		margin: -1px;
		padding: 0;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
		border: 0;
	}

	@supports (corner-shape: squircle) {
		.preview-frame,
		.preview-canvas,
		.layout-tile,
		.control-row,
		.stepper,
		.segmented {
			corner-shape: squircle;
		}
	}
</style>
