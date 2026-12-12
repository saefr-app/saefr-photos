<script lang="ts">
	import IconArrowRight from '@tabler/icons-svelte/icons/arrow-right';
	import IconEye from '@tabler/icons-svelte/icons/eye';
	import IconEyeOff from '@tabler/icons-svelte/icons/eye-off';
	import IconLoader from '@tabler/icons-svelte/icons/loader';
	import { page } from '$app/state';
	import { Button } from '#lib/components/ui/button';
	import { Input } from '#lib/components/ui/input';
	import { Separator } from '#lib/components/ui/separator';
	import type { ApiError } from '#lib/api';
	import { DEMO_MODE } from '#lib/demo/flag';
	import { session } from '#lib/session';

	type FormState = 'idle' | 'invalid' | 'loading' | 'failure' | 'limited' | 'unavailable' | 'success';

	let username = $state('');
	let password = $state('');
	let showPassword = $state(false);
	let formState = $state<FormState>('idle');
	let message = $state('');
	let demoSigningIn = $state(false);

	const changed = $derived(page.url.searchParams.get('changed') === '1');

	// Kept as plain strings (not static template text) so production
	// minification folds them away entirely when DEMO_MODE is false.
	const demoDividerLabel = DEMO_MODE ? 'or' : '';
	const demoButtonLabel = DEMO_MODE ? 'Sign in as Demo User' : '';

	const fieldError = $derived(
		formState === 'invalid'
			? {
					username: username.trim() ? '' : 'Enter your username.',
					password: password ? '' : 'Enter your password.'
				}
			: { username: '', password: '' }
	);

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
			? 'Choose a new password to continue.'
			: 'Signing in…';
	}

	async function signInAsDemo() {
		if (demoSigningIn || formState === 'loading' || formState === 'success')
			return;
		demoSigningIn = true;
		formState = 'loading';
		message = '';
		const result = await session.signIn('demo', 'demo');
		demoSigningIn = false;
		if (!result.ok) {
			const failure = failureFor(result.error);
			formState = failure.state;
			message = failure.message;
			return;
		}
		// SessionGate owns the post-login destination (`next` or `/photos`).
		formState = 'success';
		message = result.user.passwordChangeRequired
			? 'Choose a new password to continue.'
			: 'Signing in…';
	}
</script>

<svelte:head>
	<title>Sign in · Saefr Photos</title>
	<meta name="description" content="Sign in to Saefr Photos." />
</svelte:head>

<main class="grid min-h-svh place-items-center bg-sidebar px-4 py-8">
	<section
		class="w-full max-w-[380px] rounded-2xl bg-background p-7 shadow-sm"
		aria-labelledby="login-title"
	>
		<div class="mb-4 flex items-center text-foreground select-none">
			<span class="text-lg tracking-tight">
				<strong class="font-semibold">Saefr</strong>
				<span class="font-normal">Photos</span>
			</span>
		</div>

		<Separator class="mb-5 bg-border" />

		<header class="mb-6">
			<h1 id="login-title" class="m-0 text-xl font-semibold tracking-tight text-foreground">
				Sign in
			</h1>
			<p class="mt-1 mb-0 text-sm text-muted-foreground">
				Enter your account details to continue.
			</p>
		</header>

		<form
			class="grid gap-4"
			onsubmit={(event) => {
				event.preventDefault();
				signIn();
			}}
			novalidate
		>
			{#if changed}
				<p class="m-0 text-xs text-muted-foreground" role="status">
					Password changed. Sign in again.
				</p>
			{/if}

			<div class="grid gap-1.5">
				<label for="username" class="text-[13px] font-medium text-foreground">Username</label>
				<Input
					id="username"
					name="username"
					type="text"
					autocomplete="username"
					class="h-10 rounded-lg bg-muted/40 dark:bg-card"
					bind:value={username}
					aria-invalid={Boolean(fieldError.username)}
					aria-describedby={fieldError.username ? 'username-error' : undefined}
					placeholder="Username"
				/>
				{#if fieldError.username}
					<p class="m-0 text-xs text-destructive" id="username-error">{fieldError.username}</p>
				{/if}
			</div>

			<div class="grid gap-1.5">
				<label for="password" class="text-[13px] font-medium text-foreground">Password</label>
				<div class="relative">
					<Input
						id="password"
						name="password"
						type={showPassword ? 'text' : 'password'}
						autocomplete="current-password"
						class="h-10 rounded-lg bg-muted/40 pr-10 dark:bg-card"
						bind:value={password}
						aria-invalid={Boolean(fieldError.password)}
						aria-describedby={fieldError.password ? 'password-error' : undefined}
						placeholder="Password"
					/>
					<button
						class="absolute top-1/2 right-1.5 grid size-7 -translate-y-1/2 cursor-pointer place-items-center rounded-md border-0 bg-transparent text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
						type="button"
						aria-label={showPassword ? 'Hide password' : 'Show password'}
						aria-pressed={showPassword}
						onclick={() => (showPassword = !showPassword)}
					>
						{#if showPassword}
							<IconEyeOff size={16} stroke={1.75} />
						{:else}
							<IconEye size={16} stroke={1.75} />
						{/if}
					</button>
				</div>
				{#if fieldError.password}
					<p class="m-0 text-xs text-destructive" id="password-error">{fieldError.password}</p>
				{/if}
			</div>

			{#if message}
				<p
					class="m-0 text-xs leading-relaxed"
					class:text-destructive={formState === 'invalid' || formState === 'failure' || formState === 'unavailable'}
					class:text-muted-foreground={formState === 'success'}
					class:text-primary={formState === 'limited'}
					role={formState === 'failure' || formState === 'unavailable' || formState === 'limited'
						? 'alert'
						: 'status'}
					aria-live="polite"
				>
					{message}
				</p>
			{/if}

			<Button
				class="mt-1 h-10 w-full gap-2 rounded-lg font-medium disabled:opacity-100"
				type="submit"
				disabled={formState === 'loading' || formState === 'success'}
			>
				{#if formState === 'loading' && !demoSigningIn}
					<IconLoader class="size-4 animate-spin" stroke={1.75} aria-hidden="true" />
					<span>Checking…</span>
				{:else}
					<span>Sign in</span>
					<IconArrowRight size={16} stroke={1.75} aria-hidden="true" />
				{/if}
			</Button>

			{#if demoButtonLabel}
				<div class="grid gap-3">
					<div class="flex items-center gap-3" aria-hidden="true">
						<span class="h-px flex-1 bg-border"></span>
						<span class="text-xs text-muted-foreground">{demoDividerLabel}</span>
						<span class="h-px flex-1 bg-border"></span>
					</div>
					<Button
						type="button"
						class="mt-1 h-10 w-full gap-2 rounded-lg font-medium disabled:opacity-100"
						disabled={demoSigningIn || formState === 'loading' || formState === 'success'}
						onclick={() => void signInAsDemo()}
					>
						{#if demoSigningIn}
							<IconLoader class="size-4 animate-spin" stroke={1.75} aria-hidden="true" />
							<span>Signing in…</span>
						{:else}
							<span>{demoButtonLabel}</span>
						{/if}
					</Button>
				</div>
			{/if}
		</form>
	</section>
</main>
