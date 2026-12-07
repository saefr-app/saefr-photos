<script lang="ts">
	import { onMount } from 'svelte';
	import {
		Eye,
		EyeOff,
		LogOut,
		MonitorSmartphone,
		RefreshCw
	} from '@lucide/svelte';
	import type { ApiError, SessionInfo } from '#lib/api';
	import { validateNewPassword } from '#lib/auth/policy';
	import { session } from '#lib/session';
	import { trapTab } from '#lib/utils';
	import '../settings.css';

	type Field = 'current' | 'next' | 'confirm';
	type FieldErrors = Record<Field, string>;
	type TouchedFields = Record<Field, boolean>;

	const EMPTY_ERRORS: FieldErrors = { current: '', next: '', confirm: '' };
	const EMPTY_TOUCHED: TouchedFields = {
		current: false,
		next: false,
		confirm: false
	};

	let currentPassword = $state('');
	let newPassword = $state('');
	let confirmPassword = $state('');
	let showCurrent = $state(false);
	let showNew = $state(false);
	let showConfirm = $state(false);
	let touched = $state<TouchedFields>({ ...EMPTY_TOUCHED });
	let serverErrors = $state<FieldErrors>({ ...EMPTY_ERRORS });
	let formError = $state('');
	let changing = $state(false);

	let sessions = $state<SessionInfo[]>([]);
	let sessionsState = $state<'loading' | 'ready' | 'error'>('loading');
	let sessionsError = $state('');
	let pendingSessionId = $state<string | null>(null);
	let sessionNotice = $state('');
	let sessionNoticeIsError = $state(false);

	let logoutOpen = $state(false);
	let loggingOut = $state(false);
	let logoutError = $state('');
	let logoutButton = $state<HTMLButtonElement | null>(null);
	let cancelLogoutButton = $state<HTMLButtonElement | null>(null);
	let dialogEl = $state<HTMLDivElement | null>(null);

	const newPasswordPolicyError = $derived(
		newPassword ? validateNewPassword(newPassword) : null
	);
	const canSubmitPassword = $derived(
		currentPassword.length > 0 &&
			newPassword.length > 0 &&
			newPasswordPolicyError === null &&
			confirmPassword.length > 0 &&
			confirmPassword === newPassword &&
			!changing
	);

	const inlineErrors = $derived.by<FieldErrors>(() => ({
		current:
			serverErrors.current ||
			(touched.current && !currentPassword ? 'Enter your current password.' : ''),
		next:
			serverErrors.next ||
			(touched.next
				? !newPassword
					? 'Enter a new password.'
					: (newPasswordPolicyError ?? '')
				: ''),
		confirm:
			serverErrors.confirm ||
			(touched.confirm
				? !confirmPassword
					? 'Confirm your new password.'
					: confirmPassword !== newPassword
						? 'Passwords do not match.'
						: ''
				: '')
	}));

	const formatter = new Intl.DateTimeFormat(undefined, {
		dateStyle: 'medium',
		timeStyle: 'short'
	});

	function formatDate(value: string): string {
		const date = new Date(value);
		return Number.isNaN(date.getTime()) ? 'Not reported' : formatter.format(date);
	}

	$effect(() => {
		if (logoutOpen) cancelLogoutButton?.focus();
	});

	function clearServerError(field: Field) {
		if (serverErrors[field]) serverErrors = { ...serverErrors, [field]: '' };
		if (formError) formError = '';
	}

	function passwordFailure(error: ApiError): string {
		if (error.status === 401) {
			return 'Your current password is not correct, or your session has ended.';
		}
		if (error.status === 400) return 'Choose a different, stronger password.';
		if (error.status === 403) {
			return 'You do not have permission to change this password.';
		}
		return error.message;
	}

	async function changePassword() {
		formError = '';
		serverErrors = { ...EMPTY_ERRORS };
		touched = { current: true, next: true, confirm: true };
		if (!canSubmitPassword) return;

		changing = true;
		const result = await session.changePassword(currentPassword, newPassword);
		changing = false;
		if (result.ok) return;

		const message = passwordFailure(result.error);
		if (result.error.status === 401) {
			serverErrors = { ...serverErrors, current: message };
		} else if (result.error.status === 400) {
			serverErrors = { ...serverErrors, next: message };
		} else {
			formError = message;
		}
	}

	async function loadSessions() {
		sessionsState = 'loading';
		sessionsError = '';
		const result = await session.loadSessions();
		if (result.ok) {
			sessions = result.sessions;
			sessionsState = 'ready';
		} else {
			sessionsError = result.error.message;
			sessionsState = 'error';
		}
	}

	async function revokeDevice(item: SessionInfo) {
		pendingSessionId = item.id;
		sessionNotice = '';
		sessionNoticeIsError = false;
		const result = await session.revokeSession(item.id);
		pendingSessionId = null;
		if (!result.ok) {
			sessionNotice = result.error.message;
			sessionNoticeIsError = true;
			return;
		}
		if (result.wasCurrent) return;
		sessionNotice = 'Device signed out.';
		await loadSessions();
	}

	function closeLogout() {
		if (loggingOut) return;
		logoutOpen = false;
		logoutError = '';
		logoutButton?.focus();
	}

	function onKeydown(event: KeyboardEvent) {
		if (!logoutOpen) return;
		if (event.key === 'Escape') {
			event.preventDefault();
			closeLogout();
			return;
		}
		trapTab(event, dialogEl);
	}

	async function confirmLogoutAll() {
		loggingOut = true;
		logoutError = '';
		const result = await session.signOutAll();
		loggingOut = false;
		if (result.ok) logoutOpen = false;
		else logoutError = result.error.message;
	}

	onMount(() => {
		void loadSessions();
	});
</script>

<svelte:window onkeydown={onKeydown} />

<svelte:head><title>Security · Saefr</title></svelte:head>

<section class="settings-page">
	<div class="page-heading">
		<h1>Security</h1>
		<p>Update your password and manage your signed-in devices.</p>
	</div>

	<section class="settings-section">
		<h2>Password</h2>
		<p class="section-helper">
			Changing your password signs you out on all devices.
		</p>
		<form
			class="settings-form"
			onsubmit={(event) => {
				event.preventDefault();
				void changePassword();
			}}
			novalidate
		>
			<div class="field">
				<label for="security-current-password">Current password</label>
				<div class="input-wrap">
					<input
						id="security-current-password"
						type={showCurrent ? 'text' : 'password'}
						bind:value={currentPassword}
						autocomplete="current-password"
						aria-invalid={Boolean(inlineErrors.current)}
						aria-describedby={inlineErrors.current ? 'security-current-error' : undefined}
						oninput={() => clearServerError('current')}
						onblur={() => (touched.current = true)}
					/>
					<button
						type="button"
						class="input-toggle"
						aria-label={showCurrent ? 'Hide current password' : 'Show current password'}
						aria-pressed={showCurrent}
						onclick={() => (showCurrent = !showCurrent)}
					>
						{#if showCurrent}
							<EyeOff size={16} strokeWidth={1.5} aria-hidden="true" />
						{:else}
							<Eye size={16} strokeWidth={1.5} aria-hidden="true" />
						{/if}
					</button>
				</div>
				{#if inlineErrors.current}
					<p class="field-error" id="security-current-error">{inlineErrors.current}</p>
				{/if}
			</div>

			<div class="field">
				<label for="security-new-password">New password</label>
				<div class="input-wrap">
					<input
						id="security-new-password"
						type={showNew ? 'text' : 'password'}
						bind:value={newPassword}
						autocomplete="new-password"
						aria-invalid={Boolean(inlineErrors.next)}
						aria-describedby={inlineErrors.next
							? 'security-new-error security-password-policy'
							: 'security-password-policy'}
						oninput={() => clearServerError('next')}
						onblur={() => (touched.next = true)}
					/>
					<button
						type="button"
						class="input-toggle"
						aria-label={showNew ? 'Hide new password' : 'Show new password'}
						aria-pressed={showNew}
						onclick={() => (showNew = !showNew)}
					>
						{#if showNew}
							<EyeOff size={16} strokeWidth={1.5} aria-hidden="true" />
						{:else}
							<Eye size={16} strokeWidth={1.5} aria-hidden="true" />
						{/if}
					</button>
				</div>
				{#if inlineErrors.next}
					<p class="field-error" id="security-new-error">{inlineErrors.next}</p>
				{/if}
				<p id="security-password-policy" class="hint">
					Use 15 to 128 characters.
				</p>
			</div>

			<div class="field">
				<label for="security-confirm-password">Confirm new password</label>
				<div class="input-wrap">
					<input
						id="security-confirm-password"
						type={showConfirm ? 'text' : 'password'}
						bind:value={confirmPassword}
						autocomplete="new-password"
						aria-invalid={Boolean(inlineErrors.confirm)}
						aria-describedby={inlineErrors.confirm ? 'security-confirm-error' : undefined}
						oninput={() => clearServerError('confirm')}
						onblur={() => (touched.confirm = true)}
					/>
					<button
						type="button"
						class="input-toggle"
						aria-label={showConfirm
							? 'Hide password confirmation'
							: 'Show password confirmation'}
						aria-pressed={showConfirm}
						onclick={() => (showConfirm = !showConfirm)}
					>
						{#if showConfirm}
							<EyeOff size={16} strokeWidth={1.5} aria-hidden="true" />
						{:else}
							<Eye size={16} strokeWidth={1.5} aria-hidden="true" />
						{/if}
					</button>
				</div>
				{#if inlineErrors.confirm}
					<p class="field-error" id="security-confirm-error">{inlineErrors.confirm}</p>
				{/if}
			</div>

			{#if formError}<p class="form-error" role="alert">{formError}</p>{/if}

			<div>
				<button
					class="btn btn-primary"
					type="submit"
					disabled={!canSubmitPassword}
				>
					{changing ? 'Changing password…' : 'Change password'}
				</button>
			</div>
		</form>
	</section>

	<section class="settings-section" id="devices">
		<h2>Signed-in devices</h2>

		{#if sessionsState === 'loading'}
			<div class="device-state" role="status" aria-live="polite">
				<span class="spin" aria-hidden="true">
					<RefreshCw size={16} strokeWidth={1.5} />
				</span>
				<span>Loading devices…</span>
			</div>
		{:else if sessionsState === 'error'}
			<div class="device-state error" role="alert">
				<p>{sessionsError}</p>
				<button
					type="button"
					class="btn btn-secondary btn-compact"
					onclick={loadSessions}
				>
					<RefreshCw size={16} strokeWidth={1.5} aria-hidden="true" />
					<span>Try again</span>
				</button>
			</div>
		{:else}
			<ul class="device-list" aria-live="polite">
				{#each sessions as item (item.id)}
					<li class="device-row">
						<span class="device-icon" aria-hidden="true">
							<MonitorSmartphone size={20} strokeWidth={1.5} />
						</span>
						<div class="device-copy">
							<div class="device-title">
								<strong>{item.current ? 'Current browser' : 'Other device'}</strong>
								{#if item.current}
									<span class="settings-badge">This device</span>
								{/if}
							</div>
							<p class="device-meta">
								Created {formatDate(item.createdAt)} · Expires {formatDate(item.expiresAt)}
							</p>
						</div>
						{#if !item.current}
							<button
								type="button"
								class="btn btn-secondary btn-compact"
								onclick={() => revokeDevice(item)}
								disabled={pendingSessionId === item.id}
							>
								{pendingSessionId === item.id ? 'Revoking…' : 'Revoke'}
							</button>
						{/if}
					</li>
				{:else}
					<li class="empty">No active devices to show.</li>
				{/each}
			</ul>

			{#if sessionNotice}
				<p
					class="status-copy"
					class:error={sessionNoticeIsError}
					role={sessionNoticeIsError ? 'alert' : 'status'}
				>
					{sessionNotice}
				</p>
			{/if}
		{/if}

		<div class="logout-all-wrap">
			<button
				bind:this={logoutButton}
				type="button"
				class="btn btn-secondary"
				onclick={() => (logoutOpen = true)}
			>
				<LogOut size={16} strokeWidth={1.5} aria-hidden="true" />
				<span>Log out all devices</span>
			</button>
		</div>
	</section>
</section>

{#if logoutOpen}
	<div
		class="settings-dialog-backdrop"
		role="presentation"
		onclick={(event) => event.target === event.currentTarget && closeLogout()}
	>
		<div
			bind:this={dialogEl}
			class="settings-dialog"
			role="dialog"
			aria-modal="true"
			aria-labelledby="logout-title"
		>
			<h3 id="logout-title">Log out all devices?</h3>
			<p>
				Every signed-in browser and device will be signed out immediately. You will
				need to sign in again.
			</p>
			{#if logoutError}<p class="status-copy error" role="alert">{logoutError}</p>{/if}
			<div class="settings-dialog-actions">
				<button
					bind:this={cancelLogoutButton}
					type="button"
					class="btn btn-secondary"
					onclick={closeLogout}
					disabled={loggingOut}
				>
					Cancel
				</button>
				<button
					type="button"
					class="btn btn-danger"
					onclick={confirmLogoutAll}
					disabled={loggingOut}
				>
					{loggingOut ? 'Logging out…' : 'Log out all devices'}
				</button>
			</div>
		</div>
	</div>
{/if}

<style>
	.device-state {
		display: flex;
		align-items: center;
		gap: 10px;
		color: var(--text-2);
		font-size: 14px;
	}

	.device-state.error {
		flex-direction: column;
		align-items: flex-start;
		color: var(--danger);
	}

	.device-state p {
		margin: 0;
	}

	.spin {
		display: inline-flex;
		animation: spin 900ms linear infinite;
	}

	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}

	.device-list {
		margin: 0;
		padding: 0;
		list-style: none;
		border-top: 1px solid var(--border);
	}

	.device-row {
		display: grid;
		grid-template-columns: 20px minmax(0, 1fr) auto;
		align-items: center;
		gap: 12px;
		min-height: 56px;
		padding: 10px 0;
		border-bottom: 1px solid var(--border);
	}

	.device-icon {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		color: var(--text-2);
	}

	.device-copy {
		display: grid;
		gap: 2px;
		min-width: 0;
	}

	.device-title {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
	}

	.device-title strong {
		font-size: 14px;
		font-weight: var(--font-medium);
		line-height: 20px;
		color: var(--text);
	}

	.device-meta {
		margin: 0;
		color: var(--text-3);
		font-size: 13px;
		line-height: 18px;
	}

	.empty {
		padding: 16px 0;
		color: var(--text-2);
		font-size: 14px;
	}

	.logout-all-wrap {
		margin-top: 20px;
	}

	@media (max-width: 599px) {
		.device-row {
			grid-template-columns: 20px minmax(0, 1fr);
		}

		.device-row :global(.btn) {
			grid-column: 2;
			justify-self: start;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.spin {
			animation: none;
		}
	}
</style>
