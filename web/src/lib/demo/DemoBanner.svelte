<script lang="ts">
	import { resetDemoData } from './store';

	const heroCapture =
		typeof window !== 'undefined' &&
		new URLSearchParams(window.location.search).get('heroCapture') === '1';

	async function reset() {
		await resetDemoData();
		window.location.assign('/photos');
	}
</script>

{#if !heroCapture}
	<div
		class="flex h-[34px] shrink-0 items-center justify-between gap-3 border-b border-border bg-background px-4 text-[12.5px] text-muted-foreground"
		role="region"
		aria-label="Interactive demo"
	>
		<span class="min-w-0 truncate">
			<span class="font-medium text-foreground">Interactive Demo</span>
			<span aria-hidden="true"> · </span>Stored locally in your browser
		</span>
		<span class="flex shrink-0 items-center gap-3">
			<button
				type="button"
				class="cursor-pointer rounded-md border-0 bg-transparent p-0 font-medium text-foreground hover:underline"
				onclick={() => void reset()}
			>
				Reset Demo
			</button>
			<a
				class="font-medium text-foreground no-underline hover:underline"
				href="https://docs.saefr.app/02-install/docker-compose/"
				target="_blank"
				rel="noopener noreferrer"
			>
				Self-Host →
			</a>
		</span>
	</div>
{/if}
