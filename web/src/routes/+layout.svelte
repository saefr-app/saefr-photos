<script lang="ts">
	import '@fontsource-variable/figtree';
	import './layout.css';
	import { onMount } from 'svelte';
	import { Toaster } from '#lib/components/ui/sonner';
	import SessionGate from '#lib/components/SessionGate.svelte';
	import { session } from '#lib/session';
	import { theme } from '#lib/theme';

	let { children } = $props();

	onMount(() => {
		theme.initialize();
		void session.bootstrap();
	});
</script>

<SessionGate>{@render children()}</SessionGate>
<Toaster />
