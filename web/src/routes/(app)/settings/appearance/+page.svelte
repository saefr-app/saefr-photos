<script lang="ts">
	import IconCheck from '@tabler/icons-svelte/icons/check';
	import IconMinus from '@tabler/icons-svelte/icons/minus';
	import IconPlus from '@tabler/icons-svelte/icons/plus';
	import { Button } from '#lib/components/ui/button';
	import { Separator } from '#lib/components/ui/separator';
	import * as ToggleGroup from '#lib/components/ui/toggle-group';
	import { cn } from '#lib/utils';
	import { gridDensity } from '#lib/gallery/grid-density.svelte';
	import type { GalleryLayout } from '#lib/gallery/layout';
	import { layout } from '#lib/gallery/layout.svelte';
	import {
		TIMELINE_GROUPING_OPTIONS,
		type TimelineGrouping
	} from '#lib/gallery/timeline-grouping';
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

	function selectGrouping(next: string): void {
		if (!next) return;
		timelineGrouping.set(next as TimelineGrouping);
	}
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
				<label
					class={cn(
						'theme-tile group relative flex cursor-pointer flex-col items-start gap-2 rounded-lg border p-2.5 transition-colors',
						selected
							? 'selected border-primary bg-primary/5 ring-1 ring-primary'
							: 'border-border bg-card hover:bg-accent/50'
					)}
				>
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
					<span class="inline-flex items-baseline gap-1.5 px-0.5">
						<strong class="text-sm font-medium text-foreground">{option.label}</strong>
						{#if option.value === 'auto'}
							<span class="text-xs text-muted-foreground">(currently {resolvedLabel})</span>
						{/if}
					</span>
				</label>
			{/each}
		</fieldset>

		<p class="hint mt-3">Saved on this device.</p>
	</section>

	<Separator class="my-7" />

	<section class="settings-section !mt-0">
		<h2>Gallery layout</h2>
		<p class="section-helper">
			Choose how photos and Trash items are arranged on this device.
		</p>

		<div class="max-w-lg">
			<fieldset class="grid grid-cols-2 gap-3 border-0 p-0">
				<legend class="sr-only">Gallery layout</legend>
				{#each layoutOptions as option (option.value)}
					{@const selected = layout.preference === option.value}
					<label
						class={cn(
							'layout-tile relative flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border p-3 transition-colors',
							selected
								? 'selected border-primary bg-primary/5 text-foreground ring-1 ring-primary'
								: 'border-border bg-card text-muted-foreground hover:bg-accent/50 hover:text-foreground'
						)}
					>
						<input
							type="radio"
							name="gallery-layout"
							value={option.value}
							checked={selected}
							onchange={() => layout.set(option.value)}
						/>
						{#if selected}
							<span class="absolute top-2.5 right-2.5 inline-flex text-primary" aria-hidden="true">
								<IconCheck size={15} stroke={2.25} />
							</span>
						{/if}
						{#if option.value === 'square'}
							<svg
								width="32"
								height="32"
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
								width="32"
								height="32"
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
						<span class="text-sm font-medium">{option.label}</span>
					</label>
				{/each}
			</fieldset>

			<Separator class="mt-5" />

			<div
				class={cn(
					'flex flex-wrap items-center justify-between gap-4 py-3.5 transition-opacity',
					isMosaic && 'opacity-55'
				)}
				data-settings-density
			>
				<div class="grid min-w-0 gap-0.5">
					<span class="text-sm font-medium text-foreground">Photos per row</span>
					<span class="text-xs text-muted-foreground">
						{isMosaic ? 'Applies to Grid layout' : '5 to 10 columns on desktop'}
					</span>
				</div>

				<div class="inline-flex shrink-0 items-center gap-1.5" role="group" aria-label="Photos per row">
					<Button
						type="button"
						variant="outline"
						size="icon"
						class="size-7"
						aria-label="Decrease photos per row"
						disabled={isMosaic || isMinDensity}
						onclick={() => gridDensity.decrement()}
					>
						<IconMinus size={14} stroke={2} aria-hidden="true" />
					</Button>
					<span class="stepper-value min-w-6 text-center text-sm font-semibold tabular-nums" aria-live="polite">
						{gridDensity.photosPerRow}
					</span>
					<Button
						type="button"
						variant="outline"
						size="icon"
						class="size-7"
						aria-label="Increase photos per row"
						disabled={isMosaic || isMaxDensity}
						onclick={() => gridDensity.increment()}
					>
						<IconPlus size={14} stroke={2} aria-hidden="true" />
					</Button>
				</div>
			</div>

			<Separator />

			<div class="flex flex-wrap items-center justify-between gap-4 py-3.5">
				<div class="grid min-w-0 gap-0.5">
					<span class="text-sm font-medium text-foreground" id="settings-group-by-label">
						Group photos by
					</span>
					<span class="text-xs text-muted-foreground">
						Timeline section headers in Photos
					</span>
				</div>

				<ToggleGroup.Root
					type="single"
					size="sm"
					value={timelineGrouping.preference}
					onValueChange={selectGrouping}
					aria-labelledby="settings-group-by-label"
					class="rounded-[10px] border border-border bg-muted p-[3px]"
				>
					{#each TIMELINE_GROUPING_OPTIONS as option (option.value)}
						<ToggleGroup.Item
							value={option.value}
							class="h-7 rounded-[7px] border border-transparent px-2.5 text-xs text-muted-foreground hover:text-foreground data-[state=on]:border-border data-[state=on]:bg-background data-[state=on]:font-medium data-[state=on]:text-foreground data-[state=on]:shadow-2xs"
						>
							{option.label}
						</ToggleGroup.Item>
					{/each}
				</ToggleGroup.Root>
			</div>
		</div>
	</section>
</section>

<style>
	.theme-grid {
		display: flex;
		flex-wrap: wrap;
		gap: 12px;
		margin: 0;
		padding: 0;
		border: 0;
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

	.theme-tile:has(input:focus-visible),
	.layout-tile:has(input:focus-visible) {
		outline: 2px solid var(--ring);
		outline-offset: 2px;
	}

	.preview-frame {
		display: block;
		width: 148px;
		height: 88px;
		overflow: hidden;
		border-radius: var(--radius-md);
		border: 1px solid var(--border);
	}

	.preview-canvas {
		position: relative;
		display: block;
		width: 100%;
		height: 100%;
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
		background: var(--border);
	}

	.preview-window {
		display: grid;
		grid-template-columns: 32px minmax(0, 1fr);
		gap: 5px;
		width: 100%;
		height: 100%;
		padding: 6px;
		background: var(--sidebar);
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
		border-radius: 2px;
		background: var(--muted-foreground);
	}

	.preview-nav {
		display: block;
		width: 100%;
		height: 6px;
		border-radius: 2px;
		background: var(--border);
	}

	.preview-nav.active {
		background: var(--background);
		border: 1px solid var(--border);
	}

	.preview-panel {
		display: flex;
		flex-direction: column;
		gap: 4px;
		padding: 5px;
		border: 1px solid var(--border);
		border-radius: 4px;
		background: var(--background);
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
		border-radius: 2px;
		background: var(--muted-foreground);
	}

	.preview-grid {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 3px;
		flex: 1 1 auto;
	}

	.preview-grid span {
		display: block;
		border-radius: 2px;
		background: var(--muted);
	}
</style>
