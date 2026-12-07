<script lang="ts">
	import { Loader } from '@lucide/svelte';
	import { onMount, tick } from 'svelte';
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

	let dialog = $state<HTMLDivElement | null>(null);
	let cancelButton = $state<HTMLButtonElement | null>(null);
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

	function onBackdropClick(event: MouseEvent) {
		if (event.target !== event.currentTarget || busy) return;
		onCancel();
	}

	onMount(() => {
		previouslyFocused =
			document.activeElement instanceof HTMLElement
				? document.activeElement
				: null;
		cancelButton?.focus({ preventScroll: true });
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

<div class="backdrop" role="presentation" onclick={onBackdropClick}>
	<div
		bind:this={dialog}
		class="dialog"
		role="alertdialog"
		tabindex="-1"
		aria-modal="true"
		aria-labelledby="delete-permanent-title"
		aria-describedby="delete-permanent-description"
		aria-busy={busy}
	>
		<h2 id="delete-permanent-title">Delete permanently?</h2>
		<p id="delete-permanent-description">
			This removes <strong>{filename}</strong> from Trash and cannot be undone.
			If storage cannot finish now, the deletion stays visible in Pending
			deletions and Saefr will not retry it automatically.
		</p>

		{#if error}
			<p class="error" role="alert">{error}</p>
		{/if}

		<div class="dialog-actions">
			<button
				bind:this={cancelButton}
				type="button"
				class="text-action"
				disabled={busy}
				onclick={onCancel}
			>
				Cancel
			</button>
			<button
				type="button"
				class="text-action delete"
				disabled={busy}
				aria-busy={busy}
				onclick={onConfirm}
			>
				{#if busy}
					<span class="spin" aria-hidden="true"><Loader size={16} /></span>
					<span>Deleting…</span>
				{:else}
					<span>Delete permanently</span>
				{/if}
			</button>
		</div>
	</div>
</div>

<style>
	.backdrop {
		position: fixed;
		z-index: 45;
		inset: 0;
		display: grid;
		place-items: center;
		padding: 20px;
		background: var(--scrim);
	}

	.dialog {
		width: min(420px, 100%);
		padding: 24px;
		border: 1px solid var(--border);
		border-radius: var(--r-xl);
		background: var(--bg-popover);
		box-shadow: var(--shadow-dialog);
		color: var(--text);
	}

	h2 {
		margin: 0;
		font-family: var(--font-family);
		font-size: var(--text-card-title);
		font-weight: var(--font-semibold);
		line-height: 23px;
		letter-spacing: -0.2px;
	}

	p {
		margin: 10px 0 0;
		color: var(--text-2);
		font-size: var(--text-supporting);
		font-weight: var(--font-regular);
		line-height: 20px;
		letter-spacing: 0;
	}

	p strong {
		color: var(--text);
		font-weight: 500;
		overflow-wrap: anywhere;
	}

	.error {
		color: var(--danger);
	}

	.dialog-actions {
		display: flex;
		justify-content: flex-end;
		gap: 12px;
		margin-top: 24px;
	}

	.text-action {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		min-height: 44px;
		padding: 0 8px;
		border: 0;
		color: var(--text);
		background: none;
		cursor: pointer;
	}

	.text-action:hover:not(:disabled) {
		opacity: 0.8;
	}

	.text-action:disabled {
		opacity: 0.5;
		cursor: default;
	}

	.delete {
		color: var(--danger);
	}

	.spin {
		display: grid;
		place-items: center;
		animation: spin 900ms linear infinite;
	}

	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.spin {
			animation: none;
		}
	}

	@supports (corner-shape: squircle) {
		.dialog,
		.text-action {
			corner-shape: squircle;
		}
	}
</style>
