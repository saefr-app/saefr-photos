<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { Button } from '#lib/components/ui/button';
	import '../settings.css';

	onMount(() => {
		void goto('/settings/security#devices', { replaceState: true });
	});
</script>

<svelte:head><title>Security · Saefr</title></svelte:head>

<section class="settings-page">
	<div class="page-heading">
		<h1>Signed-in devices</h1>
		<p>Signed-in devices are now managed in Security settings.</p>
	</div>

	<div class="settings-section">
		<Button variant="outline" href="/settings/security#devices">
			Open Security settings
		</Button>
	</div>
</section>
