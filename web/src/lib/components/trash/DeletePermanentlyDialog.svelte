<script lang="ts">
	import IconLoader from '@tabler/icons-svelte/icons/loader';
	import { onMount, tick } from 'svelte';
	import * as AlertDialog from '#lib/components/ui/alert-dialog';
	import { Button } from '#lib/components/ui/button';
	import { trapTab } from '#lib/a11y/focus';

	let {
		filename,
		busy = false,
		error = '',
		onCancel,
		onConfirm
	}: {
		filename: string;
		busy?: boolean;
		error?: string;
		onCancel: () => void;
		onConfirm: () => void;
	} = $props();

	let dialog = $state<HTMLElement | null>(null);
	let cancelButton = $state<HTMLElement | null>(null);
	let previouslyFocused: HTMLElement | null = null;

	function onKeydown(event: KeyboardEvent) {
		if (event.key === 'Escape') {
			event.preventDefault();
			event.stopPropagation();
			if (!busy) onCancel();
			return;
		}
		trapTab(event, dialog);
	}

	onMount(() => {
		previouslyFocused =
			document.activeElement instanceof HTMLElement
				? document.activeElement
				: null;
		void tick().then(() => {
			cancelButton?.focus({ preventScroll: true });
		});
		return () => {
			// The trigger may have been removed after a successful deletion.
			if (previouslyFocused?.isConnected)
				previouslyFocused.focus({ preventScroll: true });
		};
	});

	// Disabling the focused action during an in-flight delete drops focus to
	// <body>. Once the request settles, pull focus back into the open dialog so
	// the keyboard handler and trap keep working even after a failure.
	$effect(() => {
		if (busy || !dialog) return;

		void tick().then(() => {
			if (!dialog || busy) return;
			const active = document.activeElement;
			if (active && dialog.contains(active)) return;
			cancelButton?.focus({ preventScroll: true });
		});
	});
</script>

<svelte:window onkeydown={onKeydown} />

<AlertDialog.Root
	open={true}
	onOpenChange={(next) => {
		if (!next && !busy) onCancel();
	}}
>
	<AlertDialog.Content
		forceMount
		portalProps={{ disabled: true }}
		bind:ref={dialog}
		class="dialog max-w-md rounded-2xl border-0 bg-background p-6 shadow-xl dark:bg-card"
		aria-busy={busy}
		onEscapeKeydown={(event) => {
			event.preventDefault();
			if (!busy) onCancel();
		}}
	>
		<AlertDialog.Header>
			<AlertDialog.Title>Delete permanently?</AlertDialog.Title>
			<AlertDialog.Description>
				This removes <strong class="font-medium text-foreground break-words">{filename}</strong> from
				Trash and cannot be undone. If storage cannot finish now, the deletion stays
				visible in Pending deletions and Saefr will not retry it automatically.
			</AlertDialog.Description>
		</AlertDialog.Header>

		{#if error}
			<p class="m-0 text-sm text-destructive" role="alert">{error}</p>
		{/if}

		<AlertDialog.Footer>
			<Button
				bind:ref={cancelButton}
				type="button"
				variant="outline"
				class="rounded-lg"
				disabled={busy}
				onclick={onCancel}
			>
				Cancel
			</Button>
			<Button
				type="button"
				variant="destructive"
				class="rounded-lg border-0 bg-[#c93b3b] text-white hover:bg-[#b42c2c] dark:bg-[#c93b3b] dark:text-white dark:hover:bg-[#b42c2c]"
				disabled={busy}
				aria-busy={busy}
				onclick={onConfirm}
			>
				{#if busy}
					<IconLoader class="size-4 animate-spin" stroke={2} aria-hidden="true" />
					<span>Deleting…</span>
				{:else}
					<span>Delete permanently</span>
				{/if}
			</Button>
		</AlertDialog.Footer>
	</AlertDialog.Content>
</AlertDialog.Root>
