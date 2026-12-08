<script lang="ts">
	import IconArrowRight from '@tabler/icons-svelte/icons/arrow-right';
	import IconEye from '@tabler/icons-svelte/icons/eye';
	import IconEyeOff from '@tabler/icons-svelte/icons/eye-off';
	import IconLoader from '@tabler/icons-svelte/icons/loader';
	import { page } from '$app/state';
	import type { ApiError } from '#lib/api';
	import { session } from '#lib/session';

	type FormState = 'idle' | 'invalid' | 'loading' | 'failure' | 'limited' | 'unavailable' | 'success';

	let username = $state('');
	let password = $state('');
	let showPassword = $state(false);
	let formState = $state<FormState>('idle');
	let message = $state('');

	const changed = $derived(page.url.searchParams.get('changed') === '1');

	const fieldError = $derived(formState === 'invalid' ? {
		username: username.trim() ? '' : 'Enter your username.',
		password: password ? '' : 'Enter your password.'
	} : { username: '', password: '' });

	function failureFor(error: ApiError): { state: FormState; message: string } {
		if (error.status === 401)
			return {
				state: 'failure',
				message: 'That username and password combination was not recognised.'
			};
		if (error.status === 403)
			return {
				state: 'failure',
				message: 'Sign-in could not be completed from this address.'
			};
		if (error.status === 429)
			return { state: 'limited', message: error.message };
		if (error.status === 503 || error.status === 0)
			return { state: 'unavailable', message: error.message };
		return { state: 'failure', message: error.message };
	}

	async function signIn() {
		formState = 'idle';
		message = '';

		if (!username.trim() || !password) {
			formState = 'invalid';
			message = 'Check the highlighted fields and try again.';
			return;
		}

		formState = 'loading';
		const result = await session.signIn(username.trim(), password);
		if (!result.ok) {
			const failure = failureFor(result.error);
			formState = failure.state;
			message = failure.message;
			return;
		}

		// SessionGate owns the post-login destination (`next` or `/photos`) and
		// the forced-change route, so there is only one redirect authority.
		formState = 'success';
		message = result.user.passwordChangeRequired
			? 'Sign-in successful. Choose a new password to continue.'
			: 'Sign-in successful. Opening your library…';
	}
</script>

<svelte:head>
	<title>Sign in · Saefr</title>
	<meta name="description" content="Sign in to your private Saefr library." />
</svelte:head>

<main class="auth-page">
	<section class="auth-content" aria-labelledby="login-title">
		<div class="brand" aria-label="Saefr">
			<span class="brand-mark" aria-hidden="true">S</span>
			<span>Saefr</span>
		</div>

		<header class="intro">
			<p class="eyebrow">Private photo library</p>
			<h1 id="login-title">Welcome back</h1>
			<p>Sign in to continue to your private library.</p>
		</header>

		<form class="auth-form" onsubmit={(event) => { event.preventDefault(); signIn(); }} novalidate>
			{#if changed}
				<p class="form-message success" role="status">Password changed. Sign in again.</p>
			{/if}

			<div class="field">
				<label for="username">Username</label>
				<input
					id="username"
					name="username"
					type="text"
					autocomplete="username"
					bind:value={username}
					aria-invalid={Boolean(fieldError.username)}
					aria-describedby={fieldError.username ? 'username-error' : undefined}
					placeholder="Your username"
				/>
				{#if fieldError.username}<p class="field-error" id="username-error">{fieldError.username}</p>{/if}
			</div>

			<div class="field">
				<label for="password">Password</label>
				<div class="password-wrap">
					<input
						id="password"
						name="password"
						type={showPassword ? 'text' : 'password'}
						autocomplete="current-password"
						bind:value={password}
						aria-invalid={Boolean(fieldError.password)}
						aria-describedby={fieldError.password ? 'password-error' : undefined}
						placeholder="Your password"
					/>
					<button
						class="icon-button"
						type="button"
						aria-label={showPassword ? 'Hide password' : 'Show password'}
						aria-pressed={showPassword}
						onclick={() => (showPassword = !showPassword)}
					>
						{#if showPassword}<IconEyeOff size={18} stroke={1.75} />{:else}<IconEye size={18} stroke={1.75} />{/if}
					</button>
				</div>
				{#if fieldError.password}<p class="field-error" id="password-error">{fieldError.password}</p>{/if}
			</div>

			{#if message}
				<p class:success={formState === 'success'} class:warning={formState === 'limited'} class="form-message" role={formState === 'failure' || formState === 'unavailable' || formState === 'limited' ? 'alert' : 'status'} aria-live="polite">
					{message}
				</p>
			{/if}

			<button class="submit-button" type="submit" disabled={formState === 'loading' || formState === 'success'}>
				{#if formState === 'loading'}
					<IconLoader class="spin" size={18} stroke={1.75} aria-hidden="true" />
					<span>Checking…</span>
				{:else}
					<span>Sign in</span>
					<IconArrowRight size={18} stroke={1.75} aria-hidden="true" />
				{/if}
			</button>
		</form>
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
	input { width: 100%; height: 46px; border: 1px solid var(--input); border-radius: var(--radius-md); padding: 0 14px; color: var(--foreground); background: var(--card); outline: none; transition: background 160ms ease, box-shadow 160ms ease; }
	input::placeholder { color: var(--muted-foreground); opacity: 1; }
	input:focus { background: var(--card); box-shadow: 0 0 0 2px var(--ring); }
	input[aria-invalid='true'] { box-shadow: 0 0 0 1px var(--destructive); }
	.password-wrap { position: relative; }
	.password-wrap input { padding-right: 50px; }
	.icon-button { position: absolute; top: 1px; right: 1px; display: grid; place-items: center; width: 44px; height: 44px; border: 0; color: var(--muted-foreground); background: transparent; cursor: pointer; }
	.icon-button:hover { color: var(--foreground); }
	.field-error, .form-message { margin: 0; font-size: 12px; line-height: 1.45; }
	.field-error { color: var(--destructive); }
	.form-message { color: var(--destructive); }
	.form-message.success { color: var(--muted-foreground); }
	.form-message.warning { color: var(--primary); }
	.submit-button { display: flex; align-items: center; justify-content: center; gap: 9px; min-height: 46px; margin-top: 4px; border: 0; border-radius: var(--radius-md); color: var(--primary-foreground); background: var(--primary); font-family: var(--font-family); font-size: var(--text-button); font-weight: var(--font-semibold); line-height: 20px; letter-spacing: 0; cursor: pointer; transition: opacity 160ms ease; }
	.submit-button:hover:not(:disabled) { opacity: 0.92; }
	.submit-button:disabled { color: var(--muted-foreground); background: var(--muted); cursor: wait; }
	:global(.spin) { animation: spin 900ms linear infinite; }
	@keyframes spin { to { transform: rotate(360deg); } }
	@media (max-width: 480px) { .auth-page { padding: 24px 16px; } .intro { margin-top: 44px; } }
</style>
