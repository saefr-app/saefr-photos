<script lang="ts">
	import IconCheck from '@tabler/icons-svelte/icons/check';
	import IconDotsVertical from '@tabler/icons-svelte/icons/dots-vertical';
	import IconMinus from '@tabler/icons-svelte/icons/minus';
	import IconPlus from '@tabler/icons-svelte/icons/plus';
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
							variant="outline"
							size="icon"
							class={cn(
								'size-8 rounded-[9px] border-border bg-background text-muted-foreground hover:bg-accent hover:text-foreground',
								open && 'bg-accent text-foreground'
							)}
							aria-label="View options"
							aria-haspopup="dialog"
							aria-expanded={open}
							aria-controls="view-options-popover"
							onclick={togglePopover}
						>
							<IconDotsVertical size={16} stroke={1.75} aria-hidden="true" />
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
					class="w-72 gap-0 rounded-xl border border-border bg-popover p-3 text-popover-foreground shadow-lg"
					role="dialog"
					aria-modal="false"
					aria-label="Layout"
				>
					<div class="flex items-center justify-between gap-2">
						<h2 class="text-sm font-semibold text-foreground">Layout</h2>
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

					<div class="mt-2.5 grid grid-cols-2 gap-2" role="radiogroup" aria-label="Layout mode">
						<button
							type="button"
							class={cn(
								'relative flex flex-col items-center justify-center gap-1 rounded-lg border p-2.5 text-center transition-colors focus-visible:outline-2 focus-visible:outline-ring',
								layout.preference === 'square'
									? 'border-primary bg-primary/5 text-foreground ring-1 ring-primary'
									: 'border-border bg-background text-muted-foreground hover:bg-accent hover:text-foreground'
							)}
							role="radio"
							aria-checked={layout.preference === 'square'}
							aria-label="Grid"
							onclick={() => selectLayout('square')}
						>
							{#if layout.preference === 'square'}
								<span class="absolute top-1.5 right-1.5 inline-flex text-primary" aria-hidden="true">
									<IconCheck size={14} stroke={2.25} />
								</span>
							{/if}
							<svg
								width="28"
								height="28"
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
							<span class="text-xs font-medium">Grid</span>
						</button>

						<button
							type="button"
							class={cn(
								'relative flex flex-col items-center justify-center gap-1 rounded-lg border p-2.5 text-center transition-colors focus-visible:outline-2 focus-visible:outline-ring',
								layout.preference === 'justified'
									? 'border-primary bg-primary/5 text-foreground ring-1 ring-primary'
									: 'border-border bg-background text-muted-foreground hover:bg-accent hover:text-foreground'
							)}
							role="radio"
							aria-checked={layout.preference === 'justified'}
							aria-label="Mosaic"
							onclick={() => selectLayout('justified')}
						>
							{#if layout.preference === 'justified'}
								<span class="absolute top-1.5 right-1.5 inline-flex text-primary" aria-hidden="true">
									<IconCheck size={14} stroke={2.25} />
								</span>
							{/if}
							<svg
								width="28"
								height="28"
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
							<span class="text-xs font-medium">Mosaic</span>
						</button>
					</div>

					<Separator class="my-2.5" />

					<div
						class={cn(
							'flex items-center justify-between gap-2 transition-opacity',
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

						<div class="inline-flex shrink-0 items-center gap-1" role="group" aria-label="Photos per row">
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
							<span class="stepper-value min-w-5 text-center text-sm font-semibold tabular-nums" aria-live="polite">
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

					{#if showGroupBy}
						<Separator class="my-2.5" />

						<div class="flex items-center justify-between gap-2" data-group-by-card>
							<span class="text-sm font-medium text-foreground" id="view-options-group-label">
								Group by
							</span>

							<ToggleGroup.Root
								type="single"
								variant="outline"
								size="sm"
								value={timelineGrouping.preference}
								onValueChange={selectGrouping}
								aria-labelledby="view-options-group-label"
								id="view-options-group-list"
							>
								{#each TIMELINE_GROUPING_OPTIONS as option (option.value)}
									<ToggleGroup.Item
										value={option.value}
										class="h-7 px-2 text-xs data-[state=on]:bg-accent data-[state=on]:font-medium data-[state=on]:text-accent-foreground"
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
