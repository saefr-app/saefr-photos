<script lang="ts">
	import { onMount } from 'svelte';
	import IconDeviceDesktop from '@tabler/icons-svelte/icons/device-desktop';
	import IconEye from '@tabler/icons-svelte/icons/eye';
	import IconEyeOff from '@tabler/icons-svelte/icons/eye-off';
	import IconLogout from '@tabler/icons-svelte/icons/logout';
	import IconRefresh from '@tabler/icons-svelte/icons/refresh';
	import { Badge } from '#lib/components/ui/badge';
	import { Button } from '#lib/components/ui/button';
	import * as Dialog from '#lib/components/ui/dialog';
	import { Separator } from '#lib/components/ui/separator';
	import type { ApiError, SessionInfo } from '#lib/api';
	import { validateNewPassword } from '#lib/auth/policy';
	import { session } from '#lib/session';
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
	let logoutButton = $state<HTMLElement | null>(null);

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

<svelte:head><title>Security · Saefr</title></svelte:head>

<section class="settings-page">
	<div class="page-heading">
		<h1>Security</h1>
		<p>Update your password and manage your signed-in devices.</p>
	</div>

	<section class="settings-section !mt-6">
		<h2>Password</h2>
		<p class="section-helper">
			Changing your password signs you out on all devices.
		</p>
		<div class="rounded-xl bg-muted/45 p-4 dark:bg-card">
			<form
				class="settings-form !gap-3.5"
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
							<IconEyeOff size={16} stroke={1.75} aria-hidden="true" />
						{:else}
							<IconEye size={16} stroke={1.75} aria-hidden="true" />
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
							<IconEyeOff size={16} stroke={1.75} aria-hidden="true" />
						{:else}
							<IconEye size={16} stroke={1.75} aria-hidden="true" />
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
							<IconEyeOff size={16} stroke={1.75} aria-hidden="true" />
						{:else}
							<IconEye size={16} stroke={1.75} aria-hidden="true" />
						{/if}
					</button>
				</div>
				{#if inlineErrors.confirm}
					<p class="field-error" id="security-confirm-error">{inlineErrors.confirm}</p>
				{/if}
			</div>

			{#if formError}<p class="form-error" role="alert">{formError}</p>{/if}

			<div>
				<Button
					class="btn-primary disabled:opacity-100"
					type="submit"
					disabled={!canSubmitPassword}
				>
					{changing ? 'Changing password…' : 'Change password'}
				</Button>
			</div>
			</form>
		</div>
	</section>

	<section class="settings-section !mt-7" id="devices">
		<div class="mb-3 flex flex-wrap items-center justify-between gap-3">
			<h2 class="!m-0">Signed-in devices</h2>
			<Button
				bind:ref={logoutButton}
				type="button"
				variant="outline"
				size="sm"
				class="btn-secondary gap-1.5 hover:border-destructive/75 hover:bg-transparent hover:text-destructive dark:hover:border-destructive/75 dark:hover:bg-input/30 dark:hover:text-destructive"
				onclick={() => (logoutOpen = true)}
			>
				<IconLogout size={15} stroke={1.75} aria-hidden="true" />
				<span>Log out all devices</span>
			</Button>
		</div>

		{#if sessionsState === 'loading'}
			<div class="flex items-center gap-2.5 text-sm text-muted-foreground" role="status" aria-live="polite">
				<IconRefresh class="size-4 animate-spin" stroke={1.75} aria-hidden="true" />
				<span>Loading devices…</span>
			</div>
		{:else if sessionsState === 'error'}
			<div class="grid justify-items-start gap-3 text-sm text-destructive" role="alert">
				<p class="m-0">{sessionsError}</p>
				<Button
					type="button"
					variant="outline"
					size="sm"
					class="gap-2"
					onclick={loadSessions}
				>
					<IconRefresh size={16} stroke={1.75} aria-hidden="true" />
					<span>Try again</span>
				</Button>
			</div>
		{:else}
			<div class="overflow-hidden rounded-xl bg-muted/45 dark:bg-card">
				<ul class="m-0 list-none p-0" aria-live="polite">
					{#each sessions as item, i (item.id)}
						{#if i > 0}
							<div class="px-4">
								<Separator class="bg-(--hairline)" />
							</div>
						{/if}
						<li class="device-row">
							<span class="inline-flex items-center justify-center text-muted-foreground" aria-hidden="true">
								<IconDeviceDesktop size={20} stroke={1.75} />
							</span>
							<div class="grid min-w-0 gap-0.5">
								<div class="flex min-w-0 items-center gap-2">
									<strong class="text-sm font-medium text-foreground">
										{item.current ? 'Current browser' : 'Other device'}
									</strong>
									{#if item.current}
										<Badge
											variant="secondary"
											class="border-0 bg-primary/14 text-primary dark:bg-primary/22 dark:text-[#7da7de]"
										>
											This device
										</Badge>
									{/if}
								</div>
								<p class="m-0 text-xs text-muted-foreground">
									Created {formatDate(item.createdAt)} · Expires {formatDate(item.expiresAt)}
								</p>
							</div>
							{#if !item.current}
								<Button
									type="button"
									variant="outline"
									size="sm"
									onclick={() => revokeDevice(item)}
									disabled={pendingSessionId === item.id}
								>
									{pendingSessionId === item.id ? 'Revoking…' : 'Revoke'}
								</Button>
							{/if}
						</li>
					{:else}
						<li class="px-4 py-4 text-sm text-muted-foreground">No active devices to show.</li>
					{/each}
				</ul>
			</div>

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
	</section>
</section>

<Dialog.Root
	bind:open={logoutOpen}
	onOpenChange={(next) => {
		if (!next) closeLogout();
	}}
>
	<Dialog.Content class="max-w-md" showCloseButton={false}>
		<Dialog.Header>
			<Dialog.Title>Log out all devices?</Dialog.Title>
			<Dialog.Description>
				Every signed-in browser and device will be signed out immediately. You will need
				to sign in again.
			</Dialog.Description>
		</Dialog.Header>

		{#if logoutError}
			<p class="text-sm text-destructive" role="alert">{logoutError}</p>
		{/if}

		<Dialog.Footer>
			<Button
				type="button"
				variant="outline"
				onclick={closeLogout}
				disabled={loggingOut}
			>
				Cancel
			</Button>
			<Button
				type="button"
				variant="destructive"
				class="btn-danger"
				onclick={confirmLogoutAll}
				disabled={loggingOut}
			>
				{loggingOut ? 'Logging out…' : 'Log out all devices'}
			</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>

<style>
	.device-row {
		display: grid;
		grid-template-columns: 20px minmax(0, 1fr) auto;
		align-items: center;
		gap: 12px;
		min-height: 56px;
		padding: 10px 16px;
	}

	@media (max-width: 599px) {
		.device-row {
			grid-template-columns: 20px minmax(0, 1fr);
		}

		.device-row :global(button) {
			grid-column: 2;
			justify-self: start;
		}
	}
</style>
