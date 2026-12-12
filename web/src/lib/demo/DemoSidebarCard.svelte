<script lang="ts">
	import IconExternalLink from '@lucide/svelte/icons/external-link';
</script>

<div
	class="demo-sidebar-card mb-2 w-full rounded-[10px] px-3 py-2.5"
	role="region"
	aria-label="Demo mode"
>
	<div class="mb-1.5 flex items-center justify-between gap-2">
		<p
			class="m-0 text-[11px] font-semibold tracking-wider text-foreground uppercase"
		>
			Demo Mode
		</p>
		<a
			class="shrink-0 text-xs font-medium text-foreground/80 no-underline transition-colors hover:text-foreground hover:underline"
			href="https://saefr.app"
		>
			Exit demo
		</a>
	</div>
	<p class="m-0 text-[12.5px] leading-snug text-foreground/85">
		Runs in your browser.<br />
		Changes reset on reload.
	</p>
	<a
		class="mt-1.5 inline-flex items-center gap-1 text-[12.5px] font-semibold text-foreground no-underline hover:underline"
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
		/* Solid surfaces matching the account card below: pure white in
		   light mode, #38393a in dark mode. No border in either theme. */
		border: 0;
		background: #ffffff;
	}

	:global(.dark) .demo-sidebar-card {
		background: #38393a;
	}
</style>
