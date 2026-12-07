<script lang="ts">
	import {
		Check,
		ChevronRight,
		EllipsisVertical,
		Minus,
		Plus,
		X
	} from '@lucide/svelte';
	import { tick } from 'svelte';
	import { gridDensity } from '#lib/gallery/grid-density.svelte';
	import type { GalleryLayout } from '#lib/gallery/layout';
	import { layout } from '#lib/gallery/layout.svelte';
	import {
		formatTimelineGroupingLabel,
		TIMELINE_GROUPING_OPTIONS,
		type TimelineGrouping
	} from '#lib/gallery/timeline-grouping';
	import { timelineGrouping } from '#lib/gallery/timeline-grouping.svelte';
	import { trapTab } from '#lib/utils';
	import WarmTooltip from './svelte-bits/WarmTooltip.svelte';

	type ViewOptionsMenuProps = {
		showGroupBy?: boolean;
	};

	let { showGroupBy = false }: ViewOptionsMenuProps = $props();

	let open = $state(false);
	let groupMenuOpen = $state(false);
	let triggerEl = $state<HTMLButtonElement | null>(null);
	let popoverEl = $state<HTMLDivElement | null>(null);
	let closeButtonEl = $state<HTMLButtonElement | null>(null);

	const isMosaic = $derived(layout.preference === 'justified');
	const isMinDensity = $derived(gridDensity.photosPerRow <= gridDensity.min);
	const isMaxDensity = $derived(gridDensity.photosPerRow >= gridDensity.max);
	const activeGroupLabel = $derived(
		formatTimelineGroupingLabel(timelineGrouping.preference)
	);

	function openPopover(): void {
		open = true;
		groupMenuOpen = false;
		void tick().then(() => {
			closeButtonEl?.focus();
		});
	}

	function closePopover(restoreFocus = false): void {
		if (!open) return;
		open = false;
		groupMenuOpen = false;
		if (restoreFocus) {
			void tick().then(() => {
				triggerEl?.focus();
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

	function selectGrouping(next: TimelineGrouping): void {
		timelineGrouping.set(next);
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

<div class="view-options">
	<WarmTooltip content="View options" side="bottom" disabled={open}>
		<button
			bind:this={triggerEl}
			type="button"
			class="trigger-btn"
			class:open
			aria-label="View options"
			aria-haspopup="dialog"
			aria-expanded={open}
			aria-controls="view-options-popover"
			onclick={togglePopover}
		>
			<EllipsisVertical size={18} strokeWidth={2} aria-hidden="true" />
		</button>
	</WarmTooltip>

	{#if open}
		<div
			bind:this={popoverEl}
			id="view-options-popover"
			class="view-options-popover"
			role="dialog"
			aria-modal="false"
			aria-label="Layout"
		>
			<div class="card-header">
				<h2 class="card-title">Layout</h2>
				<button
					bind:this={closeButtonEl}
					type="button"
					class="close-btn"
					aria-label="Close"
					onclick={() => closePopover(true)}
				>
					<X size={16} strokeWidth={2} aria-hidden="true" />
				</button>
			</div>

			<div class="mode-tiles" role="radiogroup" aria-label="Layout mode">
				<button
					type="button"
					class="mode-tile"
					class:active={layout.preference === 'square'}
					role="radio"
					aria-checked={layout.preference === 'square'}
					aria-label="Grid"
					onclick={() => selectLayout('square')}
				>
					{#if layout.preference === 'square'}
						<span class="tile-check" aria-hidden="true">
							<Check size={15} strokeWidth={2.25} />
						</span>
					{/if}
					<svg
						class="mode-icon"
						width="36"
						height="36"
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
					<span class="mode-caption">Grid</span>
				</button>

				<button
					type="button"
					class="mode-tile"
					class:active={layout.preference === 'justified'}
					role="radio"
					aria-checked={layout.preference === 'justified'}
					aria-label="Mosaic"
					onclick={() => selectLayout('justified')}
				>
					{#if layout.preference === 'justified'}
						<span class="tile-check" aria-hidden="true">
							<Check size={15} strokeWidth={2.25} />
						</span>
					{/if}
					<svg
						class="mode-icon"
						width="36"
						height="36"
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
					<span class="mode-caption">Mosaic</span>
				</button>
			</div>

			<div class="row-card" class:disabled={isMosaic} data-density-row>
				<div class="row-copy">
					<span class="row-label">Photos per row</span>
					{#if isMosaic}
						<span class="row-hint">Grid only</span>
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

			{#if showGroupBy}
				<div class="group-card" data-group-by-card>
					<button
						type="button"
						class="group-trigger"
						aria-expanded={groupMenuOpen}
						aria-controls="view-options-group-list"
						onclick={() => (groupMenuOpen = !groupMenuOpen)}
					>
						<span class="row-label">Group by</span>
						<span class="group-current">
							<span>{activeGroupLabel}</span>
							<ChevronRight
								class={`group-chevron ${groupMenuOpen ? 'rotated' : ''}`}
								size={16}
								strokeWidth={2}
								aria-hidden="true"
							/>
						</span>
					</button>

					{#if groupMenuOpen}
						<div
							id="view-options-group-list"
							class="group-options"
							role="radiogroup"
							aria-label="Group by"
						>
							{#each TIMELINE_GROUPING_OPTIONS as option (option.value)}
								{@const selected = timelineGrouping.preference === option.value}
								<button
									type="button"
									class="group-option"
									class:selected
									role="radio"
									aria-checked={selected}
									onclick={() => selectGrouping(option.value)}
								>
									<span>{option.label}</span>
									{#if selected}
										<Check size={15} strokeWidth={2.25} aria-hidden="true" />
									{/if}
								</button>
							{/each}
						</div>
					{/if}
				</div>
			{/if}
		</div>
	{/if}
</div>

<style>
	.view-options {
		position: relative;
		display: inline-flex;
		align-items: center;
	}

	.trigger-btn {
		display: grid;
		place-items: center;
		width: 32px;
		height: 32px;
		padding: 0;
		border: 0;
		border-radius: var(--r-md);
		color: var(--text-2);
		background: transparent;
		cursor: pointer;
		transition:
			color 100ms var(--ease-out),
			background-color 100ms var(--ease-out);
	}

	.trigger-btn:hover,
	.trigger-btn.open {
		color: var(--text);
		background: var(--hover);
	}

	.trigger-btn:focus-visible {
		outline: 2px solid var(--accent-fg);
		outline-offset: 2px;
	}

	.view-options-popover {
		position: absolute;
		top: calc(100% + 8px);
		right: 0;
		z-index: 40;
		width: min(320px, calc(100vw - 24px));
		display: grid;
		gap: 10px;
		padding: 14px;
		border: 1px solid var(--border);
		border-radius: 16px;
		background: var(--bg-popover);
		box-shadow: 0 12px 32px rgba(0, 0, 0, 0.14), 0 2px 6px rgba(0, 0, 0, 0.06);
	}

	.card-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding: 0 2px;
	}

	.card-title {
		margin: 0;
		color: var(--text);
		font-family: var(--font-family);
		font-size: 17px;
		font-weight: var(--font-semibold);
		line-height: 22px;
		letter-spacing: -0.01em;
	}

	.close-btn {
		display: grid;
		place-items: center;
		width: 32px;
		height: 32px;
		padding: 0;
		border: 1px solid var(--border);
		border-radius: var(--r-full);
		color: var(--text-2);
		background: var(--bg-raised);
		cursor: pointer;
		transition:
			color 100ms var(--ease-out),
			background-color 100ms var(--ease-out),
			border-color 100ms var(--ease-out);
	}

	.close-btn:hover {
		color: var(--text);
		background: var(--hover);
		border-color: var(--border-strong);
	}

	.close-btn:focus-visible {
		outline: 2px solid var(--accent-fg);
		outline-offset: 2px;
	}

	.mode-tiles {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 8px;
	}

	.mode-tile {
		position: relative;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 6px;
		min-height: 88px;
		padding: 12px 10px 10px;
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

	.mode-tile:hover:not(.active) {
		color: var(--text);
		border-color: var(--border-strong);
	}

	.mode-tile.active {
		color: var(--text);
		border-color: var(--accent-fg);
		background: var(--accent-subtle);
	}

	.mode-tile:focus-visible {
		outline: 2px solid var(--accent-fg);
		outline-offset: 2px;
	}

	.tile-check {
		position: absolute;
		top: 8px;
		right: 9px;
		display: inline-flex;
		color: var(--accent-fg);
	}

	.mode-icon {
		color: currentColor;
		opacity: 0.88;
	}

	.mode-caption {
		font-size: 12.5px;
		font-weight: var(--font-medium);
		line-height: 16px;
	}

	.row-card,
	.group-card {
		border: 1px solid var(--border);
		border-radius: 14px;
		background: var(--bg-raised);
	}

	.row-card {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		min-height: 54px;
		padding: 8px 10px 8px 14px;
		transition: opacity 120ms var(--ease-out);
	}

	.row-card.disabled {
		opacity: 0.56;
	}

	.row-copy {
		display: grid;
		gap: 1px;
		min-width: 0;
	}

	.row-label {
		color: var(--text);
		font-size: 14px;
		font-weight: var(--font-medium);
		line-height: 20px;
	}

	.row-hint {
		color: var(--text-3);
		font-size: 11.5px;
		font-weight: var(--font-regular);
		line-height: 14px;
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

	.stepper-btn:focus-visible {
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

	.group-card {
		overflow: hidden;
	}

	.group-trigger {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		width: 100%;
		min-height: 50px;
		padding: 8px 12px 8px 14px;
		border: 0;
		border-radius: 13px;
		background: transparent;
		text-align: left;
		cursor: pointer;
		transition: background-color 100ms var(--ease-out);
	}

	.group-trigger:hover {
		background: var(--hover);
	}

	.group-trigger:focus-visible {
		outline: 2px solid var(--accent-fg);
		outline-offset: -2px;
	}

	.group-current {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		color: var(--text-2);
		font-size: 14px;
		font-weight: var(--font-regular);
		line-height: 20px;
	}

	.group-current :global(.group-chevron) {
		color: var(--text-3);
		transition: transform 140ms var(--ease-out);
	}

	.group-current :global(.group-chevron.rotated) {
		transform: rotate(90deg);
	}

	.group-options {
		display: grid;
		gap: 2px;
		padding: 4px 6px 6px;
		border-top: 1px solid var(--border);
	}

	.group-option {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		width: 100%;
		height: 36px;
		padding: 0 10px;
		border: 0;
		border-radius: 9px;
		color: var(--text-2);
		background: transparent;
		font-size: 13.5px;
		font-weight: var(--font-medium);
		text-align: left;
		cursor: pointer;
		transition:
			background-color 100ms var(--ease-out),
			color 100ms var(--ease-out);
	}

	.group-option:hover {
		color: var(--text);
		background: var(--hover);
	}

	.group-option.selected {
		color: var(--accent-fg);
		background: var(--accent-subtle);
	}

	.group-option:focus-visible {
		outline: 2px solid var(--accent-fg);
		outline-offset: -2px;
	}

	@supports (corner-shape: squircle) {
		.view-options-popover,
		.mode-tile,
		.row-card,
		.group-card,
		.stepper {
			corner-shape: squircle;
		}
	}
</style>
