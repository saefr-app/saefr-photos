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
		class="mt-1.5 inline-block text-[12.5px] font-semibold text-foreground no-underline hover:underline"
		href="https://docs.saefr.app/02-install/docker-compose/"
		target="_blank"
		rel="noopener noreferrer"
	>
		Quick install →
	</a>
</div>

<style>
	.demo-sidebar-card {
		/* Soft tint of the Upload primary blue (~10% light / ~13% dark) with a
		   crisp ~20% border so the card reads distinctly against the sidebar
		   in both themes, while Upload stays the only solid blue element. */
		border: 1px solid color-mix(in oklab, var(--upload-bg) 20%, transparent);
		background: color-mix(in oklab, var(--upload-bg) 10%, transparent);
	}

	:global(.dark) .demo-sidebar-card {
		border-color: color-mix(in oklab, var(--upload-bg) 22%, transparent);
		background: color-mix(in oklab, var(--upload-bg) 13%, transparent);
	}
</style>
