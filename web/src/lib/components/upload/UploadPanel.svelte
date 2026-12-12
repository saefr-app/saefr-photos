<script lang="ts">
	import IconChevronDown from '@tabler/icons-svelte/icons/chevron-down';
	import IconChevronUp from '@tabler/icons-svelte/icons/chevron-up';
	import IconMinus from '@tabler/icons-svelte/icons/minus';
	import IconRefresh from '@tabler/icons-svelte/icons/refresh';
	import IconUpload from '@tabler/icons-svelte/icons/upload';
	import IconX from '@tabler/icons-svelte/icons/x';
	import { onMount, untrack } from 'svelte';
	import { upload } from '#lib/upload/upload.svelte';
	import type { UploadItem } from '#lib/upload/queue';

	const AUTO_DISMISS_MS = 4500;

	let expanded = $state(false);
	let minimized = $state(false);
	let hovered = $state(false);
	let focused = $state(false);
	let tabHidden = $state(false);

	const total = $derived(upload.total);
	const completed = $derived(upload.completed);
	const failed = $derived(upload.failed);
	const active = $derived(upload.active);
	const hasErrors = $derived(failed > 0 || upload.blocked !== null);
	const percent = $derived(
		total === 0 ? 0 : Math.round((completed / total) * 100)
	);
	const allSuccess = $derived(total > 0 && completed === total);
	const isCleanComplete = $derived(
		total > 0 && allSuccess && !active && !hasErrors && upload.duplicateCount === 0
	);
	const canDismiss = $derived(!active);

	const summary = $derived(
		active
			? `Uploading · ${completed} of ${total} completed`
			: allSuccess && !hasErrors
				? `${total} ${total === 1 ? 'photo' : 'photos'} uploaded`
				: `Uploads · ${completed} of ${total} completed`
	);

	const miniSummary = $derived(
		failed > 0 && !active
			? `Uploads · ${failed} ${failed === 1 ? 'file needs' : 'files need'} attention`
			: summary
	);

	const paused = $derived(hovered || focused || tabHidden);
	let dismissTimer: ReturnType<typeof setTimeout> | undefined;
	let remainingMs = AUTO_DISMISS_MS;
	let timerStartedAt = 0;

	function clearAutoDismiss() {
		clearTimeout(dismissTimer);
		dismissTimer = undefined;
	}

	function dismissNotification() {
		clearAutoDismiss();
		remainingMs = AUTO_DISMISS_MS;
		if (upload.canClose) upload.dismissAll();
		else upload.dismissSettled();
	}

	onMount(() => {
		const onVisibility = () => {
			tabHidden = document.visibilityState === 'hidden';
		};
		document.addEventListener('visibilitychange', onVisibility);
		return () => {
			document.removeEventListener('visibilitychange', onVisibility);
			clearAutoDismiss();
		};
	});

	$effect(() => {
		if (!isCleanComplete) {
			clearAutoDismiss();
			remainingMs = AUTO_DISMISS_MS;
			return;
		}
		if (paused) {
			if (dismissTimer !== undefined) {
				remainingMs = Math.max(0, remainingMs - (Date.now() - timerStartedAt));
				clearAutoDismiss();
			}
			return;
		}
		if (dismissTimer !== undefined) return;
		const waitMs = Math.max(0, remainingMs);
		untrack(() => {
			timerStartedAt = Date.now();
			dismissTimer = setTimeout(() => {
				dismissTimer = undefined;
				remainingMs = AUTO_DISMISS_MS;
				upload.dismissAll();
			}, waitMs);
		});
	});

	function onPointerEnter(event: PointerEvent) {
		if (event.pointerType !== 'touch') hovered = true;
	}

	function onPointerLeave(event: PointerEvent) {
		if (event.pointerType !== 'touch') hovered = false;
	}

	function onFocusIn() {
		focused = true;
	}

	function onFocusOut(event: FocusEvent & { currentTarget: HTMLElement }) {
		if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
			focused = false;
		}
	}

	const blockedMessage = $derived.by(() => {
		switch (upload.blocked) {
			case 'uncertain':
				return 'An upload outcome is unclear. Check the gallery before retrying.';
			case 'unauthorized':
				return 'Your session ended. Sign in again to continue.';
			case 'forbidden':
				return 'This account cannot upload photos right now.';
			case 'rate-limited':
				return 'Uploads are paused after too many attempts. Retry when ready.';
			case 'unavailable':
				return 'Saefr is temporarily unavailable. Retry when ready.';
			default:
				return '';
		}
	});

	function itemLabel(item: UploadItem): string {
		switch (item.status) {
			case 'pending':
				return 'Waiting';
			case 'uploading':
				return 'Uploading…';
			case 'success':
				return 'Uploaded';
			case 'uncertain':
				return 'Check gallery before retry.';
			case 'error':
				return item.error?.message ?? 'Upload failed.';
		}
	}
</script>

{#if total > 0}
	{#if minimized}
		<button
			type="button"
			class="mini"
			aria-label={`${miniSummary}. Show uploads.`}
			onclick={() => (minimized = false)}
			onpointerenter={onPointerEnter}
			onpointerleave={onPointerLeave}
			onfocusin={onFocusIn}
			onfocusout={onFocusOut}
		>
			<span class="mini-label">{miniSummary}</span>
			<span class="mini-progress" aria-hidden="true">
				<span style:width={`${percent}%`}></span>
			</span>
		</button>
	{:else}
		<section
			class="panel"
			aria-label="Uploads"
			onpointerenter={onPointerEnter}
			onpointerleave={onPointerLeave}
			onfocusin={onFocusIn}
			onfocusout={onFocusOut}
		>
			<div class="head">
				<div class="head-copy">
					<strong
						class="summary"
						role={hasErrors && !active ? 'alert' : 'status'}
						aria-live={hasErrors && !active ? 'assertive' : 'polite'}
					>
						{summary}
					</strong>
					{#if failed > 0 && !active}
						<span class="sub error"
							>{failed} {failed === 1 ? 'file needs' : 'files need'} attention</span
						>
					{:else if active}
						<span class="sub">{percent}%</span>
					{/if}
				</div>
				<div class="head-actions">
					<button
						type="button"
						class="icon"
						aria-label={expanded ? 'Hide file list' : 'Show file list'}
						aria-expanded={expanded}
						onclick={() => (expanded = !expanded)}
					>
						{#if expanded}<IconChevronUp size={17} stroke={1.75} />{:else}<IconChevronDown size={17} stroke={1.75} />{/if}
					</button>
					<button
						type="button"
						class="icon"
						aria-label="Minimize uploads"
						onclick={() => (minimized = true)}
					>
						<IconMinus size={17} stroke={1.75} />
					</button>
					{#if canDismiss}
						<button
							type="button"
							class="icon"
							aria-label="Dismiss notification"
							onclick={dismissNotification}
						>
							<IconX size={17} stroke={1.75} />
						</button>
					{/if}
				</div>
			</div>

			<div
				class="progress"
				role="progressbar"
				aria-label="Upload progress"
				aria-valuemin={0}
				aria-valuemax={total}
				aria-valuenow={completed}
			>
				<span style:width={`${percent}%`}></span>
			</div>

			{#if blockedMessage}
				<p class="halt" role="alert">{blockedMessage}</p>
			{/if}

			{#if upload.duplicateCount > 0}
				<p class="note">
					Skipped {upload.duplicateCount}
					{upload.duplicateCount === 1 ? 'duplicate file' : 'duplicate files'}.
					<button
						type="button"
						class="inline"
						onclick={() => upload.clearDuplicateNotice()}
					>
						Dismiss
					</button>
				</p>
			{/if}

			{#if expanded}
				<ul class="files">
					{#each upload.items as item (item.id)}
						<li class="file">
							<span class="file-copy">
								<span class="name" title={item.name}>{item.name}</span>
								<span
									class="status"
									class:error={item.status === 'error'}
									class:warning={item.status === 'uncertain'}
									class:done={item.status === 'success'}
								>
									{itemLabel(item)}
								</span>
							</span>
							<span class="file-actions">
								{#if item.status === 'error' || item.status === 'uncertain'}
									<button
										type="button"
										class="inline"
										aria-label={`Retry ${item.name}`}
										onclick={() => upload.retry(item.id)}
									>
										<IconRefresh size={14} stroke={1.75} aria-hidden="true" />
										Retry
									</button>
								{/if}
								{#if item.status === 'success' || item.status === 'error' || item.status === 'uncertain'}
									<button
										type="button"
										class="icon small"
										aria-label={`Dismiss ${item.name}`}
										onclick={() => upload.dismiss(item.id)}
									>
										<IconX size={15} stroke={1.75} />
									</button>
								{/if}
							</span>
						</li>
					{/each}
				</ul>
				<p class="hint">
					<IconUpload size={14} stroke={1.75} aria-hidden="true" />
					Uploads continue while this tab stays open.
				</p>
			{/if}
		</section>
	{/if}
{/if}

<style>
	.panel {
		position: fixed;
		z-index: 35;
		right: 24px;
		bottom: 24px;
		width: min(352px, calc(100vw - 32px));
		padding: 14px 16px 16px;
		border: 0;
		border-radius: 14px;
		background: var(--popover);
		color: var(--popover-foreground);
		box-shadow: var(--shadow-popover);
		animation: panel-in var(--duration-panel) var(--ease-out) both;
	}

	.mini {
		position: fixed;
		z-index: 35;
		right: 24px;
		bottom: 24px;
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 42px;
		max-width: min(352px, calc(100vw - 32px));
		padding: 0 14px;
		border: 0;
		border-radius: 12px;
		color: var(--popover-foreground);
		background: var(--popover);
		box-shadow: var(--shadow-popover);
		cursor: pointer;
	}

	.mini-label {
		overflow: hidden;
		font-size: 13px;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.mini-progress {
		flex: 0 0 64px;
		height: 3px;
		overflow: hidden;
		border-radius: var(--radius-sm);
		background: var(--muted);
	}

	.mini-progress span {
		display: block;
		height: 100%;
		background: var(--primary);
	}

	.head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 8px;
	}

	.head-copy {
		display: grid;
		gap: 2px;
		min-width: 0;
		padding-top: 3px;
	}

	.summary {
		font-size: 13px;
		font-weight: 600;
		line-height: 1.3;
	}

	.sub {
		color: var(--muted-foreground);
		font-size: 12px;
	}

	.sub.error {
		color: var(--destructive);
	}

	.head-actions {
		display: flex;
		flex: 0 0 auto;
		gap: 2px;
		margin: -2px -4px 0 0;
	}

	.icon {
		display: grid;
		place-items: center;
		width: 28px;
		height: 28px;
		padding: 0;
		border: 0;
		border-radius: 7px;
		color: var(--muted-foreground);
		background: none;
		cursor: pointer;
		transition: background-color 120ms var(--ease-out), color 120ms var(--ease-out);
	}

	.icon:hover {
		background: var(--accent);
		color: var(--foreground);
	}

	.inline:hover {
		color: var(--foreground);
	}

	.icon.small {
		width: 28px;
		height: 28px;
	}

	.progress {
		height: 2px;
		margin-top: 10px;
		overflow: hidden;
		border-radius: 999px;
		background: var(--hairline);
	}

	.progress > span {
		display: block;
		height: 100%;
		border-radius: inherit;
		background: var(--primary);
		transition: width var(--duration-ui) var(--ease-out);
	}

	.halt {
		margin: 10px 0 0;
		color: var(--destructive);
		font-size: 12px;
		line-height: 1.45;
	}

	.note {
		margin: 10px 0 0;
		color: var(--muted-foreground);
		font-size: 12px;
		line-height: 1.45;
	}

	.inline {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		min-height: 44px;
		padding: 0 8px;
		border: 0;
		color: var(--foreground);
		background: none;
		font-size: 12px;
		cursor: pointer;
	}

	.files {
		max-height: 220px;
		margin: 10px 0 0;
		padding: 0;
		overflow-y: auto;
		list-style: none;
	}

	.file {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 4px 0;
	}

	.file-copy {
		display: grid;
		flex: 1;
		gap: 1px;
		min-width: 0;
	}

	.name {
		overflow: hidden;
		font-size: 12.5px;
		line-height: 1.35;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.status {
		color: var(--muted-foreground);
		font-size: 11.5px;
		line-height: 1.4;
		overflow-wrap: anywhere;
	}

	.status.done {
		color: var(--foreground);
	}

	.status.warning {
		color: var(--foreground);
	}

	.status.error {
		color: var(--destructive);
	}

	.file-actions {
		display: flex;
		flex: 0 0 auto;
		align-items: center;
		gap: 2px;
	}

	.hint {
		display: flex;
		align-items: center;
		gap: 6px;
		margin: 10px 0 0;
		color: var(--muted-foreground);
		font-size: 11px;
		line-height: 1.4;
	}

	.hint :global(svg) {
		flex: 0 0 auto;
	}

	@keyframes panel-in {
		from {
			opacity: 0;
			transform: translateY(8px) scale(0.98);
		}
		to {
			opacity: 1;
			transform: translateY(0) scale(1);
		}
	}

	@media (max-width: 599px) {
		.panel,
		.mini {
			right: 10px;
			bottom: calc(78px + env(safe-area-inset-bottom));
		}
	}

	@keyframes panel-fade {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.panel {
			animation: panel-fade 180ms ease both;
		}

		.progress > span {
			transition: none;
		}
	}

	@supports (corner-shape: squircle) {
		.panel,
		.mini,
		.icon {
			corner-shape: squircle;
		}
	}
</style>
