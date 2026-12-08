<script lang="ts">
	import IconChevronLeft from '@tabler/icons-svelte/icons/chevron-left';
	import IconChevronRight from '@tabler/icons-svelte/icons/chevron-right';
	import IconDeviceDesktop from '@tabler/icons-svelte/icons/device-desktop';
	import IconMoon from '@tabler/icons-svelte/icons/moon';
	import IconSun from '@tabler/icons-svelte/icons/sun';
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
		icon: typeof IconDeviceDesktop;
	};

	const options: ThemeOption[] = [
		{ value: 'auto', label: 'Auto', icon: IconDeviceDesktop },
		{ value: 'light', label: 'Light', icon: IconSun },
		{ value: 'dark', label: 'Dark', icon: IconMoon }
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

<section class="settings-page">
	<div class="page-heading">
		<h1>Appearance</h1>
		<p>Choose how Saefr Photos looks on this device.</p>
	</div>

	<div class="mt-6 rounded-xl bg-muted/45 dark:bg-card">
		<div class="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5">
			<div class="grid min-w-0 gap-0.5">
				<span class="text-sm font-medium text-foreground">Theme</span>
				<span class="text-xs text-muted-foreground">
					{theme.preference === 'auto' ? `Auto (currently ${resolvedLabel}) · ` : ''}Saved on this device.
				</span>
			</div>

			<fieldset
				class="inline-flex shrink-0 items-center gap-0.5 rounded-[10px] border-0 bg-muted p-[3px] dark:bg-background"
			>
				<legend class="sr-only">Theme</legend>
				{#each options as option (option.value)}
					{@const Icon = option.icon}
					{@const selected = theme.preference === option.value}
					<label
						class={cn(
							'appearance-option relative inline-flex size-7 cursor-pointer items-center justify-center rounded-[7px] border-0 transition-colors',
							selected
								? 'bg-background text-foreground shadow-2xs dark:bg-[#3a3c3f]'
								: 'text-muted-foreground hover:text-foreground'
						)}
						title={option.label}
					>
						<input
							type="radio"
							name="theme"
							value={option.value}
							checked={selected}
							aria-label={option.label}
							onchange={() => theme.set(option.value)}
						/>
						<Icon size={15} stroke={1.75} aria-hidden="true" />
					</label>
				{/each}
			</fieldset>
		</div>

		<div class="px-4">
			<Separator class="bg-(--hairline)" />
		</div>

		<div class="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5">
			<div class="grid min-w-0 gap-0.5">
				<span class="text-sm font-medium text-foreground">Gallery layout</span>
				<span class="text-xs text-muted-foreground">
					Choose how photos and Trash items are arranged on this device.
				</span>
			</div>

			<fieldset
				class="inline-flex shrink-0 items-center gap-0.5 rounded-[10px] border-0 bg-muted p-[3px] dark:bg-background"
			>
				<legend class="sr-only">Gallery layout</legend>
				{#each layoutOptions as option (option.value)}
					{@const selected = layout.preference === option.value}
					<label
						class={cn(
							'appearance-option relative inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[7px] border-0 px-2.5 text-xs transition-colors',
							selected
								? 'bg-background font-medium text-foreground shadow-2xs dark:bg-[#3a3c3f]'
								: 'text-muted-foreground hover:text-foreground'
						)}
					>
						<input
							type="radio"
							name="gallery-layout"
							value={option.value}
							checked={selected}
							onchange={() => layout.set(option.value)}
						/>
						{#if option.value === 'square'}
							<svg
								width="14"
								height="14"
								viewBox="0 0 36 36"
								fill="none"
								stroke="currentColor"
								stroke-width="2.2"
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
								width="14"
								height="14"
								viewBox="0 0 36 36"
								fill="none"
								stroke="currentColor"
								stroke-width="2.2"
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
						<span>{option.label}</span>
					</label>
				{/each}
			</fieldset>
		</div>

		<div class="px-4">
			<Separator class="bg-(--hairline)" />
		</div>

		<div
			class={cn(
				'flex flex-wrap items-center justify-between gap-4 px-4 py-3.5 transition-opacity',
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

			<div
				class="inline-flex h-8 shrink-0 items-center rounded-[10px] border-0 bg-muted p-[3px] dark:bg-background"
				role="group"
				aria-label="Photos per row"
			>
				<Button
					type="button"
					variant="ghost"
					size="icon"
					class="size-[26px] rounded-[7px] border-0 bg-transparent text-foreground shadow-none hover:bg-background/60 disabled:opacity-30 dark:bg-transparent dark:hover:bg-white/10"
					aria-label="Decrease photos per row"
					disabled={isMosaic || isMinDensity}
					onclick={() => gridDensity.decrement()}
				>
					<IconChevronLeft size={14} stroke={2.2} aria-hidden="true" />
				</Button>
				<span
					class="stepper-value min-w-8 text-center text-xs font-medium tabular-nums text-foreground"
					aria-live="polite"
				>
					{gridDensity.photosPerRow}
				</span>
				<Button
					type="button"
					variant="ghost"
					size="icon"
					class="size-[26px] rounded-[7px] border-0 bg-transparent text-foreground shadow-none hover:bg-background/60 disabled:opacity-30 dark:bg-transparent dark:hover:bg-white/10"
					aria-label="Increase photos per row"
					disabled={isMosaic || isMaxDensity}
					onclick={() => gridDensity.increment()}
				>
					<IconChevronRight size={14} stroke={2.2} aria-hidden="true" />
				</Button>
			</div>
		</div>

		<div class="px-4">
			<Separator class="bg-(--hairline)" />
		</div>

		<div class="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5">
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
				spacing={1}
				value={timelineGrouping.preference}
				onValueChange={selectGrouping}
				aria-labelledby="settings-group-by-label"
				class="gap-0.5 rounded-[10px] border-0 bg-muted p-[3px] dark:bg-background"
			>
				{#each TIMELINE_GROUPING_OPTIONS as option (option.value)}
					<ToggleGroup.Item
						value={option.value}
						class="h-7 rounded-[7px] border-0 px-2.5 text-xs text-muted-foreground hover:text-foreground data-[state=on]:bg-background data-[state=on]:font-medium data-[state=on]:text-foreground data-[state=on]:shadow-2xs dark:data-[state=on]:bg-[#3a3c3f]"
					>
						{option.label}
					</ToggleGroup.Item>
				{/each}
			</ToggleGroup.Root>
		</div>
	</div>
</section>

<style>
	.appearance-option input {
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

	.appearance-option:has(input:focus-visible) {
		outline: 2px solid var(--ring);
		outline-offset: 2px;
	}
</style>
