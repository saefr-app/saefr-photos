<script lang="ts">
	import '@fontsource/poppins/400.css';
	import '@fontsource/poppins/500.css';
	import '@fontsource/poppins/600.css';
	import '@fontsource/poppins/700.css';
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
