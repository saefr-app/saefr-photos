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
		/** `overlay` sits on a photo; `surface` sits on the page background. */
		tone?: 'overlay' | 'surface';
		class?: string;
		onclick?: (event: MouseEvent) => void;
	} = $props();

	const base =
		'relative grid size-6 shrink-0 cursor-pointer place-items-center rounded-full border-2 outline-none transition-[background-color,border-color,color,box-shadow,transform] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-95';

	const passiveClass = $derived(
		tone === 'overlay'
			? 'border-white/95 bg-black/35 text-white shadow-[0_1px_4px_rgb(0_0_0/0.4)] hover:border-white hover:bg-black/55'
			: 'border-muted-foreground/50 bg-background text-muted-foreground hover:border-muted-foreground hover:bg-muted hover:text-foreground'
	);

	// The white halo keeps the active fill legible on dark and bright photos.
	const activeClass = $derived(
		tone === 'overlay'
			? 'border-primary bg-primary text-primary-foreground shadow-[0_0_0_2px_rgb(255_255_255/0.9),0_1px_6px_rgb(0_0_0/0.35)] hover:border-primary hover:bg-primary'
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
