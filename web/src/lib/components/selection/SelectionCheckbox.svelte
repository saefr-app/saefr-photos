<script lang="ts">
	import IconCheck from '@tabler/icons-svelte/icons/check';
	import { cn } from '#lib/utils';

	let {
		checked = false,
		label,
		tone = 'overlay',
		class: className,
		onclick
	}: {
		checked?: boolean;
		label: string;
		/**
		 * `overlay` sits on a photo, `heading` sits beside a date and inherits
		 * the date text color, and `surface` sits on a neutral page surface.
		 */
		tone?: 'overlay' | 'heading' | 'surface';
		class?: string;
		onclick?: (event: MouseEvent) => void;
	} = $props();

	const base =
		'relative grid size-6 shrink-0 cursor-pointer place-items-center rounded-full border-2 outline-none transition-[background-color,border-color,color,box-shadow,transform] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-95';

	const passiveClass = $derived(
		tone === 'overlay'
			? 'border-white/50 bg-white/40 text-black/60 shadow-[0_1px_3px_rgb(0_0_0/0.28)] hover:bg-white/60'
			: tone === 'heading'
				? 'border-current bg-transparent text-foreground hover:bg-muted/70'
				: 'border-muted-foreground/50 bg-background text-muted-foreground hover:border-muted-foreground hover:bg-muted hover:text-foreground'
	);

	const activeClass = $derived(
		tone === 'overlay'
			? 'border-primary bg-primary text-primary-foreground shadow-[0_1px_4px_rgb(0_0_0/0.32)] hover:border-primary hover:bg-primary'
			: tone === 'heading'
				? 'border-foreground bg-foreground text-background hover:border-foreground hover:bg-foreground'
				: 'border-primary bg-primary text-primary-foreground hover:border-primary hover:bg-primary'
	);
</script>

<button
	type="button"
	role="checkbox"
	aria-checked={checked}
	aria-label={label}
	class={cn(base, checked ? activeClass : passiveClass, className)}
	{onclick}
>
	<IconCheck
		size={15}
		stroke={checked ? 3.25 : 2.5}
		class={cn('transition-opacity duration-150', checked ? 'opacity-100' : 'opacity-80')}
		aria-hidden="true"
	/>
</button>
