<script lang="ts">
	import IconArrowRight from '@tabler/icons-svelte/icons/arrow-right';
	import IconEye from '@tabler/icons-svelte/icons/eye';
	import IconEyeOff from '@tabler/icons-svelte/icons/eye-off';
	import IconKey from '@tabler/icons-svelte/icons/key';
	import IconLoader from '@tabler/icons-svelte/icons/loader';
	import { goto } from '$app/navigation';
	import { Button } from '#lib/components/ui/button';
	import { Input } from '#lib/components/ui/input';
	import saefrLogo from '#lib/assets/saefr-logo.png';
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
	const errors = $derived(
		formState === 'invalid'
			? {
					current: currentPassword ? '' : 'Enter your current password.',
					next: validateNewPassword(nextPassword) ?? '',
					confirm:
						confirmPassword && confirmPassword === nextPassword ? '' : 'Passwords do not match.'
				}
			: { current: '', next: '', confirm: '' }
	);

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
		message = 'Password changed. Sign in again to continue.';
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

<svelte:head><title>Change password · Saefr Photos</title></svelte:head>

<main class="grid min-h-svh place-items-center bg-sidebar px-4 py-8">
	<section
		class="w-full max-w-[380px] rounded-2xl bg-background p-7 shadow-sm"
		aria-labelledby="change-title"
	>
		<div class="mb-7 flex items-center gap-2.5 text-foreground select-none">
			<img
				class="block h-5 w-[26px] object-contain"
				src={saefrLogo}
				alt=""
				width="26"
				height="20"
			/>
			<span class="text-base tracking-tight">
				<strong class="font-bold">Saefr</strong>
				<span class="font-normal">Photos</span>
			</span>
		</div>

		<header class="mb-6">
			<h1 id="change-title" class="m-0 text-xl font-semibold tracking-tight text-foreground">
				Change password
			</h1>
			<p class="mt-1 mb-0 text-sm text-muted-foreground">
				{forced
					? 'Set a new password before continuing.'
					: 'Enter your current password and choose a new one.'}
			</p>
		</header>

		<form
			class="grid gap-4"
			onsubmit={(event) => {
				event.preventDefault();
				changePassword();
			}}
			novalidate
		>
			{#each fields as { field, label, inputName } (field)}
				<div class="grid gap-1.5">
					<label for={field} class="text-[13px] font-medium text-foreground">{label}</label>
					<div class="relative">
						<Input
							id={field}
							name={inputName}
							type={show[field] ? 'text' : 'password'}
							autocomplete={field === 'current' ? 'current-password' : 'new-password'}
							class="h-10 rounded-lg bg-muted/40 pr-10 dark:bg-card"
							value={valueFor(field)}
							oninput={(event) => updateValue(field, (event.currentTarget as HTMLInputElement).value)}
							aria-invalid={Boolean(errors[field])}
							aria-describedby={errors[field] ? `${field}-error` : undefined}
						/>
						<button
							class="absolute top-1/2 right-1.5 grid size-7 -translate-y-1/2 cursor-pointer place-items-center rounded-md border-0 bg-transparent text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
							type="button"
							aria-label={show[field]
								? `Hide ${label.toLowerCase()}`
								: `Show ${label.toLowerCase()}`}
							aria-pressed={show[field]}
							onclick={() => toggle(field)}
						>
							{#if show[field]}
								<IconEyeOff size={16} stroke={1.75} />
							{:else}
								<IconEye size={16} stroke={1.75} />
							{/if}
						</button>
					</div>
					{#if errors[field]}
						<p class="m-0 text-xs text-destructive" id={`${field}-error`}>{errors[field]}</p>
					{/if}
				</div>
			{/each}

			<p class="m-0 flex items-center gap-1.5 text-xs text-muted-foreground">
				<IconKey size={14} stroke={1.75} class="shrink-0" aria-hidden="true" />
				<span>Use {PASSWORD_MIN_LENGTH}–{PASSWORD_MAX_LENGTH} characters.</span>
			</p>

			{#if message}
				<p
					class="m-0 text-xs leading-relaxed"
					class:text-destructive={formState === 'invalid' || formState === 'failure'}
					class:text-muted-foreground={formState === 'success'}
					role={formState === 'failure' ? 'alert' : 'status'}
					aria-live="polite"
				>
					{message}
				</p>
			{/if}

			<Button
				class="mt-1 h-10 w-full gap-2 rounded-lg font-medium disabled:opacity-100"
				type="submit"
				disabled={signingOut || formState === 'loading' || formState === 'success'}
			>
				{#if formState === 'loading'}
					<IconLoader class="size-4 animate-spin" stroke={1.75} aria-hidden="true" />
					<span>Saving…</span>
				{:else}
					<span>Change password</span>
					<IconArrowRight size={16} stroke={1.75} aria-hidden="true" />
				{/if}
			</Button>
		</form>

		{#if forced}
			<div class="mt-4 grid gap-2">
				<Button
					type="button"
					variant="ghost"
					size="sm"
					class="w-full text-muted-foreground hover:text-foreground"
					onclick={signOut}
					disabled={signingOut || formState === 'loading'}
				>
					{signingOut ? 'Signing out…' : 'Sign out'}
				</Button>
				{#if signOutError}
					<p class="m-0 text-center text-xs text-destructive" role="alert">{signOutError}</p>
				{/if}
			</div>
		{/if}
	</section>
</main>
