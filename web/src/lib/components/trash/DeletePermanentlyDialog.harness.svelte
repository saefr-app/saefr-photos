<script lang="ts">
	import DeletePermanentlyDialog from './DeletePermanentlyDialog.svelte';

	type HarnessController = {
		open: () => void;
		confirm: () => void;
		resolve: (ok: boolean) => void;
	};

	let {
		controller,
		filename = 'holiday.jpg'
	}: { controller: HarnessController; filename?: string } = $props();

	let open = $state(false);
	let busy = $state(false);
	let error = $state('');
	let resolveRequest: ((ok: boolean) => void) | null = null;

	$effect(() => {
		controller.open = () => {
			error = '';
			open = true;
		};
		controller.confirm = () => void confirm();
		controller.resolve = (ok) => resolveRequest?.(ok);

		return () => {
			controller.open = () => undefined;
			controller.confirm = () => undefined;
			controller.resolve = () => undefined;
		};
	});

	async function confirm(): Promise<void> {
		if (busy) return;
		busy = true;
		error = '';
		const ok = await new Promise<boolean>((resolve) => {
			resolveRequest = resolve;
		});
		resolveRequest = null;
		busy = false;
		if (ok) open = false;
		else error = 'Deletion could not be confirmed. Check Pending deletions.';
	}

	function cancel(): void {
		if (busy) return;
		open = false;
		error = '';
	}
</script>

<button type="button" class="trigger" onclick={controller.open}>
	Open delete dialog
</button>
<button type="button" class="outside">Outside control</button>

{#if open}
	<DeletePermanentlyDialog
		{filename}
		{busy}
		{error}
		onCancel={cancel}
		onConfirm={controller.confirm}
	/>
{/if}
