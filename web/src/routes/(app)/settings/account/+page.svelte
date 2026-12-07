<script lang="ts">
	import { LogOut } from '@lucide/svelte';
	import { session } from '#lib/session';
	import { trapTab } from '#lib/utils';
	import '../settings.css';

	let showConfirm = $state(false);
	let signingOut = $state(false);
	let error = $state('');
	let signOutButton = $state<HTMLButtonElement | null>(null);
	let cancelButton = $state<HTMLButtonElement | null>(null);
	let dialogEl = $state<HTMLDivElement | null>(null);

	const user = $derived(session.user);
	const initial = $derived(
		(user?.username?.trim().slice(0, 1) || 'A').toUpperCase()
	);
	const roleLabel = $derived(user?.role === 'admin' ? 'Administrator' : 'User');
	const expiryLabel = $derived.by(() => {
		if (session.state.status !== 'authenticated') return null;
		const date = new Date(session.state.session.expiresAt);
		if (Number.isNaN(date.getTime())) return null;
		return new Intl.DateTimeFormat(undefined, {
			dateStyle: 'medium',
			timeStyle: 'short'
		}).format(date);
	});

	$effect(() => {
		if (showConfirm) cancelButton?.focus();
	});

	function closeDialog() {
		if (signingOut) return;
		showConfirm = false;
		error = '';
		signOutButton?.focus();
	}

	function onKeydown(event: KeyboardEvent) {
		if (!showConfirm) return;
		if (event.key === 'Escape') {
			event.preventDefault();
			closeDialog();
			return;
		}
		trapTab(event, dialogEl);
	}

	async function confirmSignOut() {
		signingOut = true;
		error = '';
		const result = await session.signOut();
		signingOut = false;
		if (result.ok) showConfirm = false;
		else error = result.error.message;
	}
</script>

<svelte:window onkeydown={onKeydown} />

<svelte:head><title>Account · Saefr</title></svelte:head>

<section class="settings-page">
	<div class="page-heading">
		<h1>Account</h1>
		<p>View your account details and current sign-in information.</p>
	</div>

	<div class="settings-section">
		<div class="identity">
			<div class="avatar" aria-hidden="true">{initial}</div>
			<div class="identity-copy">
				<strong>{user?.username ?? 'Signed in'}</strong>
				<span>{roleLabel}</span>
			</div>
		</div>
	</div>

	<section class="settings-section">
		<h2>Session</h2>
		<dl class="kv-list">
			<div class="kv-row">
				<dt>Signed in on</dt>
				<dd>This device</dd>
			</div>
			<div class="kv-row">
				<dt>Expires</dt>
				<dd>{expiryLabel ?? 'Not reported'}</dd>
			</div>
		</dl>

		<div class="action-area">
			<button
				bind:this={signOutButton}
				type="button"
				class="btn btn-secondary"
				onclick={() => (showConfirm = true)}
			>
				<LogOut size={16} strokeWidth={1.5} aria-hidden="true" />
				<span>Sign out</span>
			</button>
		</div>
	</section>
</section>

{#if showConfirm}
	<div
		class="settings-dialog-backdrop"
		role="presentation"
		onclick={(event) => event.target === event.currentTarget && closeDialog()}
	>
		<div
			bind:this={dialogEl}
			class="settings-dialog"
			role="dialog"
			aria-modal="true"
			aria-labelledby="signout-title"
		>
			<h2 id="signout-title">Sign out?</h2>
			<p>This ends your session on this device. You will need to sign in again.</p>
			{#if error}<p class="status-copy error" role="alert">{error}</p>{/if}
			<div class="settings-dialog-actions">
				<button
					bind:this={cancelButton}
					type="button"
					class="btn btn-secondary"
					onclick={closeDialog}
					disabled={signingOut}
				>
					Cancel
				</button>
				<button
					type="button"
					class="btn btn-secondary"
					onclick={confirmSignOut}
					disabled={signingOut}
				>
					{signingOut ? 'Signing out…' : 'Sign out'}
				</button>
			</div>
		</div>
	</div>
{/if}

<style>
	.identity {
		display: flex;
		align-items: center;
		gap: 12px;
	}

	.avatar {
		display: grid;
		place-items: center;
		flex: 0 0 40px;
		width: 40px;
		height: 40px;
		border-radius: var(--r-full);
		background: var(--accent-subtle);
		color: var(--accent-fg);
		font-family: var(--font-family);
		font-size: 16px;
		font-weight: var(--font-semibold);
	}

	.identity-copy {
		display: grid;
		gap: 2px;
		min-width: 0;
	}

	.identity-copy strong {
		font-family: var(--font-family);
		font-size: 14px;
		font-weight: var(--font-semibold);
		line-height: 20px;
		color: var(--text);
	}

	.identity-copy span {
		color: var(--text-3);
		font-size: 13px;
		line-height: 18px;
	}

	.kv-list {
		margin: 0;
		border-top: 1px solid var(--border);
	}

	.kv-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		min-height: 44px;
		padding: 10px 0;
		border-bottom: 1px solid var(--border);
	}

	dt {
		color: var(--text-2);
		font-size: 14px;
		line-height: 20px;
	}

	dd {
		margin: 0;
		color: var(--text);
		font-size: 14px;
		font-weight: var(--font-medium);
		line-height: 20px;
		text-align: right;
	}

	.action-area {
		margin-top: 20px;
	}
</style>
