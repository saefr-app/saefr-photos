<script lang="ts">
	import { KeyRound, LogOut } from '@lucide/svelte';
	import type { ApiError } from '#lib/api';
	import { validateNewPassword } from '#lib/auth/policy';
	import { session } from '#lib/session';
	import { trapTab } from '#lib/utils';

	type Field = 'current' | 'next' | 'confirm';
	type FieldErrors = Record<Field, string>;

	const EMPTY_ERRORS: FieldErrors = { current: '', next: '', confirm: '' };

	let currentPassword = $state('');
	let newPassword = $state('');
	let confirmPassword = $state('');
	let fieldErrors = $state<FieldErrors>({ ...EMPTY_ERRORS });
	let formError = $state('');
	let changing = $state(false);

	let logoutOpen = $state(false);
	let loggingOut = $state(false);
	let logoutError = $state('');
	let logoutButton = $state<HTMLButtonElement | null>(null);
	let cancelLogoutButton = $state<HTMLButtonElement | null>(null);
	let dialogEl = $state<HTMLDivElement | null>(null);

	$effect(() => {
		if (logoutOpen) cancelLogoutButton?.focus();
	});

	function passwordFailure(error: ApiError): string {
		if (error.status === 401)
			return 'Your current password is not correct, or your session has ended. Sign in again.';
		if (error.status === 400) return 'Choose a different, stronger password.';
		if (error.status === 403) return 'You do not have permission to change this password.';
		return error.message;
	}

	async function changePassword() {
		formError = '';
		fieldErrors = { ...EMPTY_ERRORS };

		if (!currentPassword) fieldErrors.current = 'Enter your current password.';
		if (!newPassword) {
			fieldErrors.next = 'Enter a new password.';
		} else {
			const policyError = validateNewPassword(newPassword);
			if (policyError) fieldErrors.next = policyError;
		}
		if (!confirmPassword) {
			fieldErrors.confirm = 'Confirm your new password.';
		} else if (newPassword !== confirmPassword) {
			fieldErrors.confirm = 'New password and confirmation must match.';
		}

		if (fieldErrors.current || fieldErrors.next || fieldErrors.confirm) return;

		changing = true;
		const result = await session.changePassword(currentPassword, newPassword);
		changing = false;
		// On success the store clears and the session guard routes to login.
		if (result.ok) return;

		const message = passwordFailure(result.error);
		if (result.error.status === 401) fieldErrors.current = message;
		else if (result.error.status === 400) fieldErrors.next = message;
		else formError = message;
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
</script>

<svelte:window onkeydown={onKeydown} />

<section class="page">
	<div class="page-heading"><p class="eyebrow">Access</p><h2>Security</h2><p>Keep this account protected. Changes take effect immediately.</p></div>
	<section class="setting-section">
		<div class="section-title"><KeyRound size={19} /><div><h3>Change password</h3><p>A successful change ends this session and requires sign-in again.</p></div></div>
		<form onsubmit={(event) => { event.preventDefault(); changePassword(); }} class="form" novalidate>
			<div class="field">
				<label for="security-current-password">Current password</label>
				<input
					id="security-current-password"
					type="password"
					bind:value={currentPassword}
					autocomplete="current-password"
					aria-invalid={Boolean(fieldErrors.current)}
					aria-describedby={fieldErrors.current ? 'security-current-error' : undefined}
				/>
				{#if fieldErrors.current}<p class="field-error" id="security-current-error">{fieldErrors.current}</p>{/if}
			</div>
			<div class="field">
				<label for="security-new-password">New password</label>
				<input
					id="security-new-password"
					type="password"
					bind:value={newPassword}
					autocomplete="new-password"
					aria-invalid={Boolean(fieldErrors.next)}
					aria-describedby={fieldErrors.next ? 'security-new-error security-password-policy' : 'security-password-policy'}
				/>
				{#if fieldErrors.next}<p class="field-error" id="security-new-error">{fieldErrors.next}</p>{/if}
				<p id="security-password-policy" class="hint">Use 15–128 characters (up to 512 bytes).</p>
			</div>
			<div class="field">
				<label for="security-confirm-password">Confirm new password</label>
				<input
					id="security-confirm-password"
					type="password"
					bind:value={confirmPassword}
					autocomplete="new-password"
					aria-invalid={Boolean(fieldErrors.confirm)}
					aria-describedby={fieldErrors.confirm ? 'security-confirm-error' : undefined}
				/>
				{#if fieldErrors.confirm}<p class="field-error" id="security-confirm-error">{fieldErrors.confirm}</p>{/if}
			</div>
			{#if formError}<p class="error" role="alert">{formError}</p>{/if}
			<button class="text-action primary" type="submit" disabled={changing}>{changing ? 'Changing password…' : 'Change password'}</button>
		</form>
	</section>
	<section class="setting-section">
		<div class="section-title"><LogOut size={19} /><div><h3>Log out all devices</h3><p>End every active session, including this one.</p></div></div>
		<button bind:this={logoutButton} class="text-action danger" onclick={() => (logoutOpen = true)}>Log out all devices</button>
	</section>
</section>

{#if logoutOpen}
	<div class="dialog-backdrop" role="presentation" onclick={(event) => event.target === event.currentTarget && closeLogout()}>
		<div bind:this={dialogEl} class="dialog" role="dialog" aria-modal="true" aria-labelledby="logout-title">
			<h3 id="logout-title">Log out all devices?</h3>
			<p>All active sessions will need to sign in again. This cannot be undone.</p>
			{#if logoutError}<p class="error" role="alert">{logoutError}</p>{/if}
			<div class="dialog-actions">
				<button bind:this={cancelLogoutButton} class="text-action" onclick={closeLogout} disabled={loggingOut}>Cancel</button>
				<button class="text-action danger" onclick={confirmLogoutAll} disabled={loggingOut}>{loggingOut ? 'Logging out…' : 'Log out all'}</button>
			</div>
		</div>
	</div>
{/if}

<style>
	.page { max-width: 620px; } .page-heading h2 { margin: 0; font-family: var(--font-family); font-size: var(--text-section-title); font-weight: var(--font-semibold); line-height: 30px; letter-spacing: -0.5px; } .page-heading p:last-child, .section-title p { color: var(--color-text-secondary); font-weight: var(--font-regular); letter-spacing: 0; } .page-heading p:last-child { margin: 8px 0 0; font-size: var(--text-body); line-height: 25px; } .eyebrow { margin: 0 0 10px; color: var(--color-text-muted); font-family: var(--font-family); font-size: var(--text-eyebrow); font-weight: var(--font-semibold); line-height: 16px; letter-spacing: 1.5px; text-transform: uppercase; }
	.setting-section { margin-top: 42px; } .setting-section + .setting-section { margin-top: 52px; } .section-title { display: flex; gap: 13px; } .section-title :global(svg) { flex: 0 0 auto; margin-top: 2px; color: var(--color-text-secondary); } h3 { margin: 0; font-family: var(--font-family); font-size: var(--text-subsection-title); font-weight: var(--font-semibold); line-height: 27px; letter-spacing: -0.3px; } .section-title p { margin: 6px 0 0; font-size: var(--text-supporting); line-height: 20px; }
	.form { display: grid; gap: 16px; margin: 26px 0 0 32px; } .field { display: grid; gap: 7px; } label { color: var(--color-text-secondary); font-size: var(--text-button); font-weight: var(--font-medium); line-height: 20px; } input { min-height: 44px; border: 0; border-radius: 9px; background: var(--color-input); padding: 10px 12px; color: var(--color-text-primary); } input:focus { outline: 2px solid var(--color-focus); outline-offset: 2px; } input[aria-invalid='true'] { outline: 1px solid var(--color-danger); outline-offset: 0; } input[aria-invalid='true']:focus { outline: 2px solid var(--color-focus); outline-offset: 2px; } .hint { margin: 0; color: var(--color-text-muted); font-size: var(--text-metadata); font-weight: var(--font-regular); line-height: 18px; letter-spacing: 0.1px; } .text-action { display: inline-flex; min-height: 44px; align-items: center; gap: 8px; border: 0; background: transparent; padding: 8px 0; color: var(--color-text-primary); font-family: var(--font-family); font-size: var(--text-button); font-weight: var(--font-medium); line-height: 20px; letter-spacing: 0; cursor: pointer; } .text-action:hover { opacity: .72; } .text-action:disabled { opacity: .5; cursor: default; } .primary { margin-top: 4px; font-weight: var(--font-semibold); } .danger { color: var(--color-danger); } .field-error, .error { margin: 0; color: var(--color-danger); font-size: var(--text-supporting); line-height: 20px; }
	.setting-section > .text-action { margin-top: 18px; margin-left: 32px; }
	.dialog-backdrop { position: fixed; inset: 0; z-index: 50; display: grid; place-items: center; padding: 20px; background: var(--color-scrim); } .dialog { width: min(100%, 400px); border-radius: 16px; background: var(--color-elevated); padding: 24px; box-shadow: var(--shadow-dialog); } .dialog h3 { margin: 0; font-size: var(--text-card-title); line-height: 23px; letter-spacing: -0.2px; } .dialog p { color: var(--color-text-secondary); font-size: var(--text-supporting); font-weight: var(--font-regular); line-height: 20px; letter-spacing: 0; } .dialog-actions { display: flex; justify-content: flex-end; gap: 20px; margin-top: 24px; }
	@media (max-width: 599px) { .form, .setting-section > .text-action { margin-left: 0; } }
</style>
