<svelte:head><title>Saefr</title></svelte:head>

<main class="opening" role="status" aria-live="polite">
	<p>Opening Photos…</p>
</main>

<style>
	.opening {
		display: grid;
		place-items: center;
		min-height: 100svh;
		background: var(--bg-window);
	}

	p {
		margin: 0;
		color: var(--text-2);
		font-size: 13px;
	}
</style>
