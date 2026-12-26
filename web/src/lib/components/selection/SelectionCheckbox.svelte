<script lang="ts">
	import { cn } from '#lib/utils';

	let {
		checked = false,
		indeterminate = false,
		label,
		tone = 'overlay',
		size = 'md',
		selectionActive = false,
		disabled = false,
		class: className = '',
		onclick
	}: {
		checked?: boolean;
		indeterminate?: boolean;
		label: string;
		tone?: 'overlay' | 'heading' | 'surface';
		size?: 'sm' | 'md';
		selectionActive?: boolean;
		disabled?: boolean;
		class?: string;
		onclick?: (event: MouseEvent) => void;
	} = $props();

	const isActive = $derived(checked || indeterminate);

	const stateClasses = $derived.by(() => {
		if (isActive) {
			if (tone === 'heading') {
				// Date/group headings use a filled foreground disc with an inverted
				// tick, so the active mark inverts correctly in both themes.
				return [
					'border-foreground bg-foreground text-background',
					'shadow-[0_1px_4px_oklch(0_0_0/0.3)]'
				].join(' ');
			}
			if (tone === 'overlay') {
				return [
					'border-primary bg-primary text-primary-foreground',
					'shadow-[0_1px_4px_oklch(0_0_0/0.3)]'
				].join(' ');
			}
			return 'border-primary bg-primary text-primary-foreground';
		}

		if (tone === 'overlay') {
			if (selectionActive) {
				// Selection mode: a quiet, translucent hollow ring across unselected
				// photos. Hovering anywhere on the tile (the ancestor `group`) previews
				// what a click will do: a solid white disc with a dark tick.
				return [
					'border-white/55 bg-black/25 text-transparent',
					'shadow-[0_1px_4px_oklch(0_0_0/0.3)]',
					'group-hover:border-white group-hover:bg-white group-hover:text-black'
				].join(' ');
			}
			// Normal browsing: a borderless, glassy filled disc (translucent
			// white, dark tick showing as a cutout) while the tile is hovered;
			// hovering the check itself makes it completely opaque white.
			// The 2px border stays but transparent, so the disc fills edge to edge.
			return [
				'border-transparent bg-white/45 text-black/55',
				'shadow-[0_1px_4px_oklch(0_0_0/0.3)]',
				'hover:border-transparent hover:bg-white hover:text-black',
				'hover:shadow-[0_2px_8px_oklch(0_0_0/0.35)]'
			].join(' ');
		}

		if (tone === 'heading') {
			// Unchecked date/group heading: an empty hollow ring with no visible
			// tick until the check itself is hovered (then a faint preview).
			return [
				'border-muted-foreground/50 bg-transparent text-transparent',
				'hover:border-foreground hover:text-foreground/45'
			].join(' ');
		}

		// Neutral surfaces keep the calm passive ring.
		return 'border-muted-foreground/55 bg-background/80 text-muted-foreground hover:border-foreground hover:text-foreground';
	});

	function handleClick(event: MouseEvent) {
		if (disabled) return;
		onclick?.(event);
	}
</script>

<button
	type="button"
	role="checkbox"
	aria-checked={indeterminate ? 'mixed' : checked}
	aria-label={label}
	data-selection-checkbox
	data-state={indeterminate ? 'indeterminate' : checked ? 'checked' : 'unchecked'}
	data-tone={tone}
	data-size={size}
	data-selection-active={selectionActive ? 'true' : undefined}
	class:is-active={isActive}
	{disabled}
	onclick={handleClick}
	class={cn(
		'check-button group relative inline-flex shrink-0 cursor-pointer touch-manipulation items-center justify-center rounded-full border-2 p-0 align-middle select-none',
		size === 'sm' ? 'size-5' : 'size-[22px]',
		'transition-[background-color,border-color,color,box-shadow,transform] duration-[160ms] ease-(--ease-out)',
		'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
		'enabled:active:scale-90 disabled:cursor-not-allowed disabled:opacity-45',
		stateClasses,
		className
	)}
>
	<span
		class={cn(
			'check-icon-wrap pointer-events-none inline-flex items-center justify-center',
			tone === 'overlay' && !isActive && selectionActive && 'opacity-0 transition-opacity duration-100 group-hover:opacity-100'
		)}
		aria-hidden="true"
	>
		<svg
			class={size === 'sm' ? 'check-icon size-3' : 'check-icon size-3.5'}
			viewBox="0 0 24 24"
			fill="none"
			aria-hidden="true"
			focusable="false"
		>
			{#if indeterminate}
				<line class="check-mark check-dash" x1="6" y1="12" x2="18" y2="12" />
			{:else}
				<path class="check-mark check-path" d="M5 12.5l4.2 4.2L19 7" />
			{/if}
		</svg>
	</span>
</button>

<style>
	.check-button {
		-webkit-tap-highlight-color: transparent;
	}

	/* Forgiving touch/click target around the visible circle (Google Photos–style). */
	.check-button::before {
		content: '';
		position: absolute;
		inset: -8px;
		border-radius: 9999px;
	}

	.check-icon {
		display: block;
		overflow: visible;
	}

	.check-icon-wrap {
		transform-origin: center;
	}

	.check-mark {
		fill: none;
		stroke: currentColor;
		stroke-width: 2.75;
		stroke-linecap: round;
		stroke-linejoin: round;
		stroke-dasharray: 21;
		stroke-dashoffset: 0;
	}

	.check-mark.check-dash {
		stroke-dasharray: 14;
	}

	/* Draw the mark in crisply when the box becomes checked or mixed. */
	.check-button.is-active .check-mark {
		animation: check-draw 220ms var(--ease-out) both;
	}

	.check-button.is-active .check-mark.check-dash {
		animation-name: check-dash-draw;
	}

	.check-button.is-active .check-icon-wrap {
		animation: check-pop 260ms cubic-bezier(0.22, 1, 0.36, 1);
	}

	@keyframes check-draw {
		from {
			stroke-dashoffset: 21;
		}
		to {
			stroke-dashoffset: 0;
		}
	}

	@keyframes check-dash-draw {
		from {
			stroke-dashoffset: 14;
		}
		to {
			stroke-dashoffset: 0;
		}
	}

	@keyframes check-pop {
		0% {
			transform: scale(0.82);
		}
		55% {
			transform: scale(1.06);
		}
		100% {
			transform: scale(1);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.check-button {
			transition: none !important;
		}

		.check-button.is-active .check-mark,
		.check-button.is-active .check-icon-wrap {
			animation: none !important;
		}
	}
</style>
