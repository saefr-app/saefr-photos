<script lang="ts">
	import IconArrowRight from '@tabler/icons-svelte/icons/arrow-right';
	import IconEye from '@tabler/icons-svelte/icons/eye';
	import IconEyeOff from '@tabler/icons-svelte/icons/eye-off';
	import IconKey from '@tabler/icons-svelte/icons/key';
	import IconLoader from '@tabler/icons-svelte/icons/loader';
	import { goto } from '$app/navigation';
	import type { ApiError } from '#lib/api';
	import {
		PASSWORD_MAX_LENGTH,
		PASSWORD_MIN_LENGTH,
		validateNewPassword
	} from '#lib/auth/policy';
	import { session } from '#lib/session';

	type FormState = 'idle' | 'invalid' | 'loading' | 'failure' | 'success';
	type Field = 'current' | 'next' | 'confirm';

	let currentPassword = $state('');
	let nextPassword = $state('');
	let confirmPassword = $state('');
	let show = $state({ current: false, next: false, confirm: false });
	let formState = $state<FormState>('idle');
	let message = $state('');
	let signingOut = $state(false);
	let signOutError = $state('');

	const fields: Array<{ field: Field; label: string; inputName: string }> = [
		{ field: 'current', label: 'Current password', inputName: 'current' },
		{ field: 'next', label: 'New password', inputName: 'new' },
		{ field: 'confirm', label: 'Confirm new password', inputName: 'confirm' }
	];

	const forced = $derived(session.user?.passwordChangeRequired === true);
	const errors = $derived(formState === 'invalid' ? {
		current: currentPassword ? '' : 'Enter your current password.',
		next: validateNewPassword(nextPassword) ?? '',
		confirm: confirmPassword && confirmPassword === nextPassword ? '' : 'Passwords do not match.'
	} : { current: '', next: '', confirm: '' });

	function failureFor(error: ApiError): string {
		if (error.status === 400) return 'Choose a different, stronger password.';
		if (error.status === 401)
			return 'Your current password is not correct, or your session has ended. Sign in again.';
		if (error.status === 403)
			return 'You do not have permission to change this password from this address.';
		return error.message;
	}

	function toggle(field: Field) {
		show[field] = !show[field];
	}

	function valueFor(field: Field): string {
		if (field === 'current') return currentPassword;
		if (field === 'next') return nextPassword;
		return confirmPassword;
	}

	function updateValue(field: Field, value: string) {
		if (field === 'current') currentPassword = value;
		if (field === 'next') nextPassword = value;
		if (field === 'confirm') confirmPassword = value;
	}

	async function changePassword() {
		if (signingOut) return;
		formState = 'idle';
		message = '';
		if (
			!currentPassword ||
			validateNewPassword(nextPassword) !== null ||
			!confirmPassword ||
			confirmPassword !== nextPassword
		) {
			formState = 'invalid';
			message = 'Check the highlighted fields and try again.';
			return;
		}
		formState = 'loading';
		const result = await session.changePassword(currentPassword, nextPassword);
		if (!result.ok) {
			formState = 'failure';
			message = failureFor(result.error);
			return;
		}
		// The store clears the session; SessionGate then sends this browser to
		// /login?changed=1, which explains why another sign-in is needed.
		formState = 'success';
		message = 'Password changed. Your session has been cleared; sign in again to continue.';
	}

	async function signOut() {
		signingOut = true;
		signOutError = '';
		const result = await session.signOut();
		signingOut = false;
		if (!result.ok) {
			signOutError = result.error.message;
			return;
		}
		// The guard would otherwise send an anonymous visitor on this route to
		// /login with this path as `next`; go straight to a clean login instead.
		await goto('/login', { replaceState: true });
	}
</script>

<svelte:head><title>Change password · Saefr</title></svelte:head>

<main class="auth-page">
	<section class="auth-content" aria-labelledby="change-title">
		<div class="brand" aria-label="Saefr"><span class="brand-mark" aria-hidden="true">S</span><span>Saefr</span></div>
		<header class="intro">
			<p class="eyebrow">{forced ? 'Action required' : 'Account security'}</p>
			<h1 id="change-title">Choose a new password</h1>
			<p>{forced ? 'Your account requires a password change before you can open the library.' : 'Keep your private library protected with a fresh password.'}</p>
		</header>

		<form class="auth-form" onsubmit={(event) => { event.preventDefault(); changePassword(); }} novalidate>
			{#each fields as { field, label, inputName }}
				<div class="field">
					<label for={field}>{label}</label>
					<div class="password-wrap">
						<input
							id={field}
							name={inputName}
							type={show[field] ? 'text' : 'password'}
							autocomplete={field === 'current' ? 'current-password' : 'new-password'}
							value={valueFor(field)}
							oninput={(event) => updateValue(field, (event.currentTarget as HTMLInputElement).value)}
							aria-invalid={Boolean(errors[field])}
							aria-describedby={errors[field] ? `${field}-error` : undefined}
						/>
						<button class="icon-button" type="button" aria-label={show[field] ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`} aria-pressed={show[field]} onclick={() => toggle(field)}>
							{#if show[field]}<IconEyeOff size={18} stroke={1.75} />{:else}<IconEye size={18} stroke={1.75} />{/if}
						</button>
					</div>
					{#if errors[field]}<p class="field-error" id={`${field}-error`}>{errors[field]}</p>{/if}
				</div>
			{/each}

			<p class="requirements"><IconKey size={14} stroke={1.75} aria-hidden="true" /> Use {PASSWORD_MIN_LENGTH}–{PASSWORD_MAX_LENGTH} characters. A successful change signs you out on this device.</p>
			{#if message}<p class:success={formState === 'success'} class="form-message" role={formState === 'failure' ? 'alert' : 'status'} aria-live="polite">{message}</p>{/if}
			<button class="submit-button" type="submit" disabled={signingOut || formState === 'loading' || formState === 'success'}>
				{#if formState === 'loading'}<IconLoader class="spin" size={18} stroke={1.75} aria-hidden="true" /><span>Saving…</span>{:else}<span>Change password</span><IconArrowRight size={18} stroke={1.75} aria-hidden="true" />{/if}
			</button>
		</form>

		{#if forced}
			<div class="switch-account">
				<button type="button" class="signout-button" onclick={signOut} disabled={signingOut || formState === 'loading'}>
					{signingOut ? 'Signing out…' : 'Sign out'}
				</button>
				{#if signOutError}<p class="form-message" role="alert">{signOutError}</p>{/if}
			</div>
		{/if}
	</section>
</main>

<style>
	.auth-page { min-height: 100svh; display: grid; place-items: center; padding: 32px 20px; background: var(--background); }
	.auth-content { width: min(100%, 380px); }
	.brand { display: flex; align-items: center; gap: 10px; color: var(--foreground); font-family: var(--font-family); font-size: 18px; font-weight: var(--font-semibold); letter-spacing: -0.3px; }
	.brand-mark { display: grid; place-items: center; width: 28px; height: 28px; border-radius: var(--radius-md); background: var(--primary); color: var(--primary-foreground); font-size: 16px; }
	.intro { margin: 52px 0 28px; }
	.eyebrow { margin: 0 0 12px; color: var(--primary); font-family: var(--font-family); font-size: var(--text-eyebrow); font-weight: var(--font-semibold); line-height: 16px; letter-spacing: 1.5px; text-transform: uppercase; }
	h1 { margin: 0 0 8px; font-family: var(--font-family); font-size: var(--text-page-title); font-weight: var(--font-semibold); line-height: 36px; letter-spacing: -0.8px; color: var(--foreground); }
	.intro > p:last-child { margin: 0; color: var(--muted-foreground); font-size: var(--text-body); font-weight: var(--font-regular); line-height: 25px; letter-spacing: 0; }
	.auth-form { display: grid; gap: 20px; }
	.field { display: grid; gap: 8px; }
	label { color: var(--foreground); font-size: 13px; font-weight: 500; }
	input { width: 100%; height: 46px; border: 1px solid var(--input); border-radius: var(--radius-md); padding: 0 50px 0 14px; color: var(--foreground); background: var(--card); outline: none; transition: background 160ms ease, box-shadow 160ms ease; }
	input:focus { background: var(--card); box-shadow: 0 0 0 2px var(--ring); }
	input[aria-invalid='true'] { box-shadow: 0 0 0 1px var(--destructive); }
	.password-wrap { position: relative; }
	.icon-button { position: absolute; top: 1px; right: 1px; display: grid; place-items: center; width: 44px; height: 44px; border: 0; color: var(--muted-foreground); background: transparent; cursor: pointer; }
	.icon-button:hover { color: var(--foreground); }
	.field-error, .form-message, .requirements { margin: 0; font-size: 12px; line-height: 1.45; }
	.field-error, .form-message { color: var(--destructive); }
	.form-message.success { color: var(--muted-foreground); }
	.requirements { display: flex; gap: 6px; color: var(--muted-foreground); }
	.submit-button { display: flex; align-items: center; justify-content: center; gap: 9px; min-height: 46px; margin-top: 4px; border: 0; border-radius: var(--radius-md); color: var(--primary-foreground); background: var(--primary); font-family: var(--font-family); font-size: var(--text-button); font-weight: var(--font-semibold); line-height: 20px; letter-spacing: 0; cursor: pointer; transition: opacity 160ms ease; }
	.submit-button:hover:not(:disabled) { opacity: 0.92; }
	.submit-button:disabled { color: var(--muted-foreground); background: var(--muted); cursor: wait; }
	.switch-account { display: grid; justify-items: start; gap: 8px; margin-top: 28px; padding-top: 22px; border-top: 1px solid var(--border); }
	.switch-account p { margin: 0; color: var(--muted-foreground); font-size: 13px; line-height: 1.5; }
	.signout-button { display: inline-flex; align-items: center; min-height: 44px; border: 0; background: transparent; padding: 8px 0; color: var(--foreground); font: inherit; font-weight: 600; cursor: pointer; }
	.signout-button:hover:not(:disabled) { opacity: .72; }
	.signout-button:disabled { color: var(--muted-foreground); cursor: default; }
	:global(.spin) { animation: spin 900ms linear infinite; }
	@keyframes spin { to { transform: rotate(360deg); } }
	@media (max-width: 480px) { .auth-page { padding: 24px 16px; } .intro { margin-top: 44px; } }
</style>
