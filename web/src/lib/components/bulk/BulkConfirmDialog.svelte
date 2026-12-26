<script lang="ts">
	import IconAlertTriangleFilled from '@tabler/icons-svelte/icons/alert-triangle-filled';
	import IconLoader from '@tabler/icons-svelte/icons/loader';
	import IconTrash from '@tabler/icons-svelte/icons/trash';
	import IconTrashX from '@tabler/icons-svelte/icons/trash-x';
	import { onMount, tick } from 'svelte';
	import * as AlertDialog from '#lib/components/ui/alert-dialog';
	import { Button } from '#lib/components/ui/button';
	import { trapTab } from '#lib/a11y/focus';

	let {
		mode,
		count,
		busy = false,
		error = '',
		onCancel,
		onConfirm
	}: {
		mode: 'trash' | 'delete';
		count: number;
		busy?: boolean;
		error?: string;
		onCancel: () => void;
		onConfirm: () => void;
	} = $props();

	let dialog = $state<HTMLElement | null>(null);
	let cancelButton = $state<HTMLElement | null>(null);
	let previouslyFocused: HTMLElement | null = null;

	const isTrash = $derived(mode === 'trash');
	const singular = $derived(count === 1);

	const title = $derived(
		isTrash
			? singular
				? 'Move 1 photo to Trash?'
				: `Move ${count} photos to Trash?`
			: singular
				? 'Delete 1 photo permanently?'
				: `Delete ${count} photos permanently?`
	);

	const description = $derived(
		isTrash
			? singular
				? 'Moves to Trash. Restore it anytime or undo right away.'
				: `Moves ${count} photos to Trash. Restore anytime or undo right away.`
			: singular
				? 'Permanently removes this photo. This cannot be undone.'
				: `Permanently removes ${count} photos. This cannot be undone.`
	);

	const confirmLabel = $derived(isTrash ? 'Move to Trash' : 'Delete permanently');
	const busyLabel = $derived(isTrash ? 'Moving…' : 'Deleting…');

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
			// The trigger may have been removed after a successful bulk action.
			if (previouslyFocused?.isConnected)
				previouslyFocused.focus({ preventScroll: true });
		};
	});

	// Disabling the focused action during an in-flight request drops focus to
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
		data-bulk-confirm-dialog={mode}
		class="bulk-modal dialog gap-0 rounded-2xl border border-border bg-background text-foreground shadow-2xl dark:bg-card"
		aria-busy={busy}
		onEscapeKeydown={(event) => {
			event.preventDefault();
			if (!busy) onCancel();
		}}
	>
		<!-- Hero Dustbin + subtle ground shadow ellipse + bottom-right red alert badge -->
		<div class="hero-stage relative mb-5 flex flex-col items-center select-none" aria-hidden="true">
			<div class="relative grid size-[76px] place-items-center">
				{#if isTrash}
					<IconTrash
						size={56}
						stroke={1.35}
						class="hero-bin text-foreground/90"
						aria-hidden="true"
					/>
				{:else}
					<IconTrashX
						size={56}
						stroke={1.35}
						class="hero-bin text-foreground/90"
						aria-hidden="true"
					/>
				{/if}
				<span
					class="alert-badge absolute right-1 bottom-1.5 grid size-[26px] place-items-center rounded-full bg-background ring-2 ring-background dark:bg-card dark:ring-card"
				>
					<IconAlertTriangleFilled
						size={20}
						class="text-destructive"
						aria-hidden="true"
					/>
				</span>
			</div>
			<span class="hero-shadow -mt-1 block h-2.5 w-14 rounded-full"></span>
		</div>

		<AlertDialog.Header class="bulk-modal-header">
			<AlertDialog.Title class="bulk-modal-title">
				{title}
			</AlertDialog.Title>
			<AlertDialog.Description class="bulk-modal-desc">
				{description}
			</AlertDialog.Description>
		</AlertDialog.Header>

		{#if error}
			<p
				class="mt-4 mb-0 w-full rounded-lg border border-destructive/25 bg-destructive/10 px-3 py-2 text-center text-[13px] leading-snug text-destructive"
				role="alert"
			>{error}</p>
		{/if}

		<AlertDialog.Footer class="bulk-modal-footer">
			<Button
				bind:ref={cancelButton}
				type="button"
				variant="outline"
				class="h-9 shrink-0 cursor-pointer rounded-lg border-border bg-background px-4 text-[13.5px] font-medium text-foreground shadow-none hover:bg-accent disabled:cursor-not-allowed dark:bg-card"
				disabled={busy}
				onclick={onCancel}
			>
				Cancel
			</Button>
			<Button
				type="button"
				variant="destructive"
				class="h-9 shrink-0 cursor-pointer rounded-lg border-0 bg-destructive px-4 text-[13.5px] font-medium text-destructive-foreground shadow-none hover:bg-destructive/90 disabled:cursor-not-allowed dark:bg-destructive dark:text-destructive-foreground dark:hover:bg-destructive/90"
				disabled={busy}
				aria-busy={busy}
				onclick={onConfirm}
			>
				{#if busy}
					<IconLoader class="size-4 animate-spin" stroke={2} aria-hidden="true" />
					<span>{busyLabel}</span>
				{:else}
					<span>{confirmLabel}</span>
				{/if}
			</Button>
		</AlertDialog.Footer>
	</AlertDialog.Content>
</AlertDialog.Root>

<style>
	/* Delicate radial shadow ellipse anchoring the dustbin — zero harsh circle edges. */
	.hero-shadow {
		background: radial-gradient(
			ellipse at center,
			oklch(0 0 0 / 0.16) 0%,
			oklch(0 0 0 / 0.06) 45%,
			transparent 74%
		);
		filter: blur(2px);
	}

	:global(.dark) .hero-shadow {
		background: radial-gradient(
			ellipse at center,
			oklch(0 0 0 / 0.5) 0%,
			oklch(0 0 0 / 0.2) 48%,
			transparent 76%
		);
	}

	.hero-stage {
		flex-shrink: 0;
	}

	.alert-badge {
		box-shadow: 0 2px 6px oklch(0 0 0 / 0.18);
	}

	:global([data-slot='alert-dialog-overlay']) {
		will-change: opacity;
		animation: -global-bulk-overlay-in 160ms var(--ease-out) both;
		backdrop-filter: blur(10px);
		-webkit-backdrop-filter: blur(10px);
	}

	/* Explicit unified geometry & true mathematical centering, overriding
	   shadcn AlertDialog's sm:max-w-lg / sm:text-left / sm:justify-end defaults.
	   Both Trash and Delete dialogs share identical width & height. */
	:global([data-bulk-confirm-dialog]) {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		width: min(calc(100% - 2rem), 336px);
		max-width: 336px;
		min-height: 296px;
		padding: 28px 24px 24px;
		text-align: center;
		will-change: opacity, transform;
		backface-visibility: hidden;
		animation: -global-bulk-modal-in 180ms cubic-bezier(0.16, 1, 0.3, 1) both;
		transform-origin: center;
	}

	:global([data-bulk-confirm-dialog] [data-slot='alert-dialog-header']) {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 8px;
		width: 100%;
		text-align: center;
	}

	:global([data-bulk-confirm-dialog] [data-slot='alert-dialog-title']) {
		margin: 0;
		width: 100%;
		text-align: center;
		font-size: 17px;
		line-height: 1.3;
		font-weight: 600;
		letter-spacing: -0.015em;
		color: var(--foreground);
	}

	:global([data-bulk-confirm-dialog] [data-slot='alert-dialog-description']) {
		margin: 0;
		width: 100%;
		max-width: 280px;
		min-height: 40px;
		text-align: center;
		font-size: 13.5px;
		line-height: 1.48;
		text-wrap: balance;
		color: var(--muted-foreground);
	}

	:global([data-bulk-confirm-dialog] [data-slot='alert-dialog-footer']) {
		display: flex;
		flex-direction: row;
		align-items: center;
		justify-content: center;
		gap: 10px;
		width: 100%;
		margin-top: 22px;
	}

	@keyframes -global-bulk-overlay-in {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}

	@keyframes -global-bulk-modal-in {
		from {
			opacity: 0;
			transform: scale(0.96);
		}
		to {
			opacity: 1;
			transform: scale(1);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.hero-stage,
		.alert-badge,
		:global([data-slot='alert-dialog-overlay']),
		:global([data-bulk-confirm-dialog]),
		:global([data-bulk-confirm-dialog] *) {
			animation: none !important;
			transition: none !important;
		}
	}
</style>
