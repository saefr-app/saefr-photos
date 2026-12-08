<script lang="ts">
	import IconChevronLeft from '@tabler/icons-svelte/icons/chevron-left';
	import IconChevronRight from '@tabler/icons-svelte/icons/chevron-right';
	import IconDotsVertical from '@tabler/icons-svelte/icons/dots-vertical';
	import IconX from '@tabler/icons-svelte/icons/x';
	import { tick } from 'svelte';
	import { Button } from '#lib/components/ui/button';
	import * as Popover from '#lib/components/ui/popover';
	import { Separator } from '#lib/components/ui/separator';
	import * as ToggleGroup from '#lib/components/ui/toggle-group';
	import * as Tooltip from '#lib/components/ui/tooltip';
	import { cn, trapTab } from '#lib/utils';
	import { gridDensity } from '#lib/gallery/grid-density.svelte';
	import type { GalleryLayout } from '#lib/gallery/layout';
	import { layout } from '#lib/gallery/layout.svelte';
	import {
		TIMELINE_GROUPING_OPTIONS,
		type TimelineGrouping
	} from '#lib/gallery/timeline-grouping';
	import { timelineGrouping } from '#lib/gallery/timeline-grouping.svelte';

	type ViewOptionsMenuProps = {
		showGroupBy?: boolean;
	};

	let { showGroupBy = false }: ViewOptionsMenuProps = $props();

	let open = $state(false);
	let triggerEl = $state<HTMLElement | null>(null);
	let popoverEl = $state<HTMLElement | null>(null);
	let closeButtonEl = $state<HTMLElement | null>(null);

	const isMosaic = $derived(layout.preference === 'justified');
	const isMinDensity = $derived(gridDensity.photosPerRow <= gridDensity.min);
	const isMaxDensity = $derived(gridDensity.photosPerRow >= gridDensity.max);

	function openPopover(): void {
		open = true;
		void tick().then(() => {
			closeButtonEl?.focus({ preventScroll: true });
		});
	}

	function closePopover(restoreFocus = false): void {
		if (!open) return;
		open = false;
		if (restoreFocus) {
			void tick().then(() => {
				triggerEl?.focus({ preventScroll: true });
			});
		}
	}

	function togglePopover(): void {
		if (open) {
			closePopover(false);
		} else {
			openPopover();
		}
	}

	function selectLayout(next: GalleryLayout): void {
		layout.set(next);
	}

	function selectGrouping(next: string): void {
		if (!next) return;
		timelineGrouping.set(next as TimelineGrouping);
	}

	function onWindowClick(event: MouseEvent): void {
		if (!open) return;
		const target = event.target;
		if (!(target instanceof Node)) return;
		if (popoverEl?.contains(target) || triggerEl?.contains(target)) return;
		closePopover(false);
	}

	function onWindowKeydown(event: KeyboardEvent): void {
		if (!open) return;
		if (event.key === 'Escape') {
			event.preventDefault();
			event.stopPropagation();
			closePopover(true);
			return;
		}
		trapTab(event, popoverEl);
	}
</script>

<svelte:window onclick={onWindowClick} onkeydown={onWindowKeydown} />

<Tooltip.Provider delayDuration={300}>
	<div class="relative inline-flex items-center">
		<Popover.Root
			{open}
			onOpenChange={(next) => {
				if (!next) closePopover(false);
			}}
		>
			<Tooltip.Root disabled={open}>
				<Tooltip.Trigger>
					{#snippet child({ props: tooltipProps })}
						<Button
							{...tooltipProps}
							bind:ref={triggerEl}
							type="button"
							variant="ghost"
							size="icon"
							class={cn(
								'size-8 text-muted-foreground hover:text-foreground',
								open && 'bg-accent text-foreground'
							)}
							aria-label="View options"
							aria-haspopup="dialog"
							aria-expanded={open}
							aria-controls="view-options-popover"
							onclick={togglePopover}
						>
							<IconDotsVertical size={18} stroke={2} aria-hidden="true" />
						</Button>
					{/snippet}
				</Tooltip.Trigger>
				<Tooltip.Content side="bottom">View options</Tooltip.Content>
			</Tooltip.Root>

			{#if open}
				<Popover.Content
					forceMount
					bind:ref={popoverEl}
					id="view-options-popover"
					customAnchor={triggerEl}
					align="end"
					side="bottom"
					sideOffset={8}
					onOpenAutoFocus={(event) => {
						event.preventDefault();
						closeButtonEl?.focus({ preventScroll: true });
					}}
					onCloseAutoFocus={(event) => {
						event.preventDefault();
					}}
					onInteractOutside={(event) => {
						const target = event.target;
						if (target instanceof Node && triggerEl?.contains(target)) {
							event.preventDefault();
							return;
						}
						closePopover(false);
					}}
					onEscapeKeydown={(event) => {
						event.preventDefault();
						closePopover(true);
					}}
					class="w-76 gap-0 rounded-xl border border-border/70 bg-popover p-3 text-popover-foreground shadow-lg"
					role="dialog"
					aria-modal="false"
					aria-label="Layout"
				>
					<div class="mb-1 flex items-center justify-between gap-2">
						<h2 class="text-sm font-semibold text-foreground">View options</h2>
						<Button
							bind:ref={closeButtonEl}
							type="button"
							variant="ghost"
							size="icon"
							class="size-6 text-muted-foreground hover:text-foreground"
							aria-label="Close"
							onclick={() => closePopover(true)}
						>
							<IconX size={15} stroke={2} aria-hidden="true" />
						</Button>
					</div>

					<div class="flex items-center justify-between gap-3 py-2">
						<span class="text-sm font-medium text-foreground">Layout</span>

						<div
							class="inline-flex shrink-0 items-center gap-0.5 rounded-[10px] bg-muted p-[3px] dark:bg-background"
							role="radiogroup"
							aria-label="Layout mode"
						>
							<button
								type="button"
								class={cn(
									'inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[7px] px-2.5 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-ring',
									layout.preference === 'square'
										? 'bg-background font-medium text-foreground shadow-2xs dark:bg-[#3a3c3f]'
										: 'text-muted-foreground hover:text-foreground'
								)}
								role="radio"
								aria-checked={layout.preference === 'square'}
								aria-label="Grid"
								onclick={() => selectLayout('square')}
							>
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
								<span>Grid</span>
							</button>

							<button
								type="button"
								class={cn(
									'inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[7px] px-2.5 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-ring',
									layout.preference === 'justified'
										? 'bg-background font-medium text-foreground shadow-2xs dark:bg-[#3a3c3f]'
										: 'text-muted-foreground hover:text-foreground'
								)}
								role="radio"
								aria-checked={layout.preference === 'justified'}
								aria-label="Mosaic"
								onclick={() => selectLayout('justified')}
							>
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
								<span>Mosaic</span>
							</button>
						</div>
					</div>

					<Separator class="bg-(--hairline)" />

					<div
						class={cn(
							'flex items-center justify-between gap-3 py-2 transition-opacity',
							isMosaic && 'opacity-55'
						)}
						data-density-row
					>
						<div class="grid min-w-0 gap-0.5">
							<span class="text-sm font-medium text-foreground">Photos per row</span>
							{#if isMosaic}
								<span class="text-xs text-muted-foreground">Grid only</span>
							{/if}
						</div>

						<div
							class="inline-flex h-8 shrink-0 items-center rounded-[10px] bg-muted p-[3px] dark:bg-background"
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
							<span class="stepper-value min-w-7 text-center text-xs font-medium tabular-nums text-foreground" aria-live="polite">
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

					{#if showGroupBy}
						<Separator class="bg-(--hairline)" />

						<div class="flex items-center justify-between gap-2 pt-2 pb-0.5" data-group-by-card>
							<span class="text-sm font-medium text-foreground" id="view-options-group-label">
								Group by
							</span>

							<ToggleGroup.Root
								type="single"
								size="sm"
								spacing={1}
								value={timelineGrouping.preference}
								onValueChange={selectGrouping}
								aria-labelledby="view-options-group-label"
								id="view-options-group-list"
								class="gap-0.5 rounded-[10px] border-0 bg-muted p-[3px] dark:bg-background"
							>
								{#each TIMELINE_GROUPING_OPTIONS as option (option.value)}
									<ToggleGroup.Item
										value={option.value}
										class="h-7 rounded-[7px] border-0 px-2 text-xs text-muted-foreground hover:text-foreground data-[state=on]:bg-background data-[state=on]:font-medium data-[state=on]:text-foreground data-[state=on]:shadow-2xs dark:data-[state=on]:bg-[#3a3c3f]"
									>
										{option.label}
									</ToggleGroup.Item>
								{/each}
							</ToggleGroup.Root>
						</div>
					{/if}
				</Popover.Content>
			{/if}
		</Popover.Root>
	</div>
</Tooltip.Provider>
