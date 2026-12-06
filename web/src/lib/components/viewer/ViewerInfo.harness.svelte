<script lang="ts">
	import { untrack } from 'svelte';
	import type { Asset } from '#lib/api';
	import ViewerInfo from './ViewerInfo.svelte';

	type ViewerAsset = Asset & { trashed_at?: string };
	type HarnessController = {
		setAsset?: (next: ViewerAsset) => void;
	};

	let {
		controller,
		initial,
		mode = 'library'
	}: {
		controller: HarnessController;
		initial: ViewerAsset;
		mode?: 'library' | 'trash';
	} = $props();

	let asset = $state<ViewerAsset>(untrack(() => initial));

	$effect(() => {
		controller.setAsset = (next: ViewerAsset) => {
			asset = next;
		};
		return () => {
			controller.setAsset = undefined;
		};
	});
</script>

<ViewerInfo {asset} {mode} onclose={() => undefined} />
