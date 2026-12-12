<script lang="ts">
	import IconExternalLink from '@lucide/svelte/icons/external-link';
</script>

<div
	class="demo-sidebar-card mb-2 w-full rounded-[10px] px-3 py-2.5"
	role="region"
	aria-label="Demo mode"
>
	<div class="mb-1.5 flex items-center justify-between gap-2">
		<p class="m-0 text-[11px] font-semibold tracking-wider uppercase">Demo Mode</p>
		<a
			class="shrink-0 text-xs font-medium opacity-90 transition-opacity no-underline hover:opacity-100 hover:underline"
			href="https://saefr.app"
		>
			Exit demo
		</a>
	</div>
	<p class="m-0 text-[12.5px] leading-snug">
		Runs in your browser.<br />
		Changes reset on reload.
	</p>
	<a
		class="mt-1.5 inline-flex items-center gap-1 text-[12.5px] font-semibold no-underline hover:underline"
		href="https://docs.saefr.app/02-install/docker-compose/"
		target="_blank"
		rel="noopener noreferrer"
	>
		<span>Quick install</span>
		<IconExternalLink size={13} strokeWidth={2.25} aria-hidden="true" />
	</a>
</div>

<style>
	.demo-sidebar-card {
		/* Same solid blues as the Upload button (--upload-bg per theme) with
		   its paired foregrounds: white on #5b8fdf in light mode, pale
		   #c2e7ff on #174f68 in dark mode. Text/icons inherit `color`. */
		border: 0;
		background: #5b8fdf;
		color: #ffffff;
	}

	:global(.dark) .demo-sidebar-card {
		background: #174f68;
		color: #c2e7ff;
	}
</style>
