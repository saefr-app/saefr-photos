<script lang="ts">
	import '@fontsource-variable/plus-jakarta-sans';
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
