<script lang="ts">
	import '@fontsource-variable/figtree';
	import '@fontsource/zen-maru-gothic/400.css';
	import '@fontsource/zen-maru-gothic/500.css';
	import '@fontsource/zen-maru-gothic/700.css';
	import './layout.css';
	import { onMount } from 'svelte';
	import SessionGate from '#lib/components/SessionGate.svelte';
	import ToastHost from '#lib/components/ToastHost.svelte';
	import { session } from '#lib/session';
	import { theme } from '#lib/theme';

	let { children } = $props();

	onMount(() => {
		theme.initialize();
		void session.bootstrap();
	});
</script>

<SessionGate>{@render children()}</SessionGate>
<ToastHost />
