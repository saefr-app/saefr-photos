<script lang="ts">
	import { LogOut, Settings, Wrench } from '@lucide/svelte';
	import { tick } from 'svelte';
	import { trapTab } from '#lib/utils';

	type AccountPopoverProps = {
		open: boolean;
		anchorEl: HTMLElement | null;
		user: { username: string; role: string } | null;
		isAdmin: boolean;
		signingOut: boolean;
		signOutError: string;
		placement?: 'sidebar' | 'mobile';
		onsignout: () => void;
		onclose: (restoreFocus?: boolean) => void;
	};

	let {
		open,
		anchorEl,
		user,
		isAdmin,
		signingOut,
		signOutError,
		placement = 'sidebar',
		onsignout,
		onclose
	}: AccountPopoverProps = $props();

	let popoverEl = $state<HTMLDivElement | null>(null);
	let firstActionEl = $state<HTMLAnchorElement | null>(null);

	const initial = $derived(
		(user?.username?.trim().slice(0, 1) || 'A').toUpperCase()
	);
	const roleLabel = $derived(user?.role === 'admin' ? 'Administrator' : 'User');

	$effect(() => {
		if (!open) return;
		void tick().then(() => {
			firstActionEl?.focus();
		});
	});

	function onWindowClick(event: MouseEvent) {
		if (!open) return;
		const target = event.target;
		if (!(target instanceof Node)) return;
		if (popoverEl?.contains(target) || anchorEl?.contains(target)) return;
		onclose(false);
	}

	function onWindowKeydown(event: KeyboardEvent) {
		if (!open) return;
		if (event.key === 'Escape') {
			event.preventDefault();
			event.stopPropagation();
			onclose(true);
			return;
		}
		trapTab(event, popoverEl);
	}
</script>

<svelte:window onclick={onWindowClick} onkeydown={onWindowKeydown} />

{#if open}
	<div
		bind:this={popoverEl}
		id="account-menu"
		class="account-popover"
		class:mobile={placement === 'mobile'}
		role="dialog"
		aria-modal="false"
		aria-label="Account"
	>
		<div class="profile">
			<div class="avatar" aria-hidden="true">{initial}</div>
			<strong class="username">{user?.username ?? 'Account'}</strong>
			<span class="role">{roleLabel}</span>
		</div>

		<div class="pill-actions">
			<a
				bind:this={firstActionEl}
				href="/settings/account"
				class="pill-button"
				onclick={() => onclose(false)}
			>
				<Settings size={16} strokeWidth={1.5} aria-hidden="true" />
				<span>Account settings</span>
			</a>
			{#if isAdmin}
				<a
					href="/settings/users"
					class="pill-button"
					onclick={() => onclose(false)}
				>
					<Wrench size={16} strokeWidth={1.5} aria-hidden="true" />
					<span>Administration</span>
				</a>
			{/if}
		</div>

		<div class="divider" role="separator"></div>

		<button
			type="button"
			class="sign-out"
			onclick={onsignout}
			disabled={signingOut}
		>
			<LogOut size={16} strokeWidth={1.5} aria-hidden="true" />
			<span>{signingOut ? 'Signing out…' : 'Sign out'}</span>
		</button>

		{#if signOutError}
			<p class="account-error" role="alert">{signOutError}</p>
		{/if}
	</div>
{/if}

<style>
	.account-popover {
		position: absolute;
		z-index: 40;
		bottom: calc(100% + 8px);
		left: 0;
		width: min(280px, calc(100vw - 24px));
		padding: 20px 16px 8px;
		border: 1px solid var(--border);
		border-radius: var(--r-lg);
		background: var(--bg-popover);
		box-shadow: var(--shadow-popover);
	}

	.account-popover.mobile {
		right: 0;
		left: auto;
	}

	.profile {
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
	}

	.avatar {
		display: grid;
		place-items: center;
		width: 64px;
		height: 64px;
		border-radius: var(--r-full);
		background: var(--accent-subtle);
		color: var(--accent-fg);
		font-family: var(--font-family);
		font-size: 24px;
		font-weight: var(--font-semibold);
		line-height: 1;
	}

	.username {
		max-width: 100%;
		margin-top: 12px;
		color: var(--text);
		font-family: var(--font-family);
		font-size: 16px;
		font-weight: var(--font-semibold);
		line-height: 22px;
		overflow-wrap: anywhere;
	}

	.role {
		margin-top: 2px;
		color: var(--text-2);
		font-size: 13px;
		font-weight: var(--font-regular);
		line-height: 18px;
	}

	.pill-actions {
		display: grid;
		gap: 8px;
		margin-top: 16px;
	}

	.pill-button {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
		height: 36px;
		padding: 0 14px;
		border: 1px solid var(--border);
		border-radius: var(--r-md);
		color: var(--text);
		background: var(--bg-raised);
		font-family: var(--font-family);
		font-size: var(--text-button);
		font-weight: var(--font-medium);
		line-height: 20px;
		text-decoration: none;
		transition: background-color 100ms var(--ease-out), border-color 100ms var(--ease-out);
	}

	.pill-button:hover {
		background: var(--active);
		border-color: var(--border-strong);
	}

	.pill-button:focus-visible {
		outline: 2px solid var(--accent-fg);
		outline-offset: 2px;
	}

	.divider {
		height: 1px;
		margin: 14px -16px 4px;
		background: var(--border);
	}

	.sign-out {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
		width: 100%;
		height: 44px;
		padding: 0 12px;
		border: 0;
		border-radius: var(--r-md);
		color: var(--text-2);
		background: transparent;
		font-family: var(--font-family);
		font-size: var(--text-button);
		font-weight: var(--font-medium);
		line-height: 20px;
		cursor: pointer;
		transition:
			background-color 100ms var(--ease-out),
			color 100ms var(--ease-out);
	}

	.sign-out:hover:not(:disabled) {
		color: var(--text);
		background: var(--hover);
	}

	.sign-out:disabled {
		opacity: 0.55;
		cursor: default;
	}

	.sign-out:focus-visible {
		outline: 2px solid var(--accent-fg);
		outline-offset: 2px;
	}

	.account-error {
		margin: 4px 0 6px;
		color: var(--danger);
		font-size: 12px;
		line-height: 1.45;
		text-align: center;
	}

	@supports (corner-shape: squircle) {
		.account-popover,
		.pill-button,
		.sign-out {
			corner-shape: squircle;
		}
	}
</style>
