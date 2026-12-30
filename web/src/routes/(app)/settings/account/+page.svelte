<script lang="ts">
	import IconLogout from '@tabler/icons-svelte/icons/logout';
	import IconUser from '@tabler/icons-svelte/icons/user';
	import IconUserShield from '@tabler/icons-svelte/icons/user-shield';
	import { Avatar, AvatarFallback } from '#lib/components/ui/avatar';
	import { Button } from '#lib/components/ui/button';
	import * as Dialog from '#lib/components/ui/dialog';
	import { Separator } from '#lib/components/ui/separator';
	import { session } from '#lib/session';
	import '../settings.css';

	type RetentionMode = 'default' | 'disabled' | 'custom';

	function retentionModeOf(override: number | null): RetentionMode {
		if (override === null) return 'default';
		return override === 0 ? 'disabled' : 'custom';
	}

	let showConfirm = $state(false);
	let signingOut = $state(false);
	let error = $state('');
	let signOutButton = $state<HTMLElement | null>(null);

	const initialOverride = session.user?.trashRetentionOverrideDays ?? null;
	let retentionMode = $state<RetentionMode>(retentionModeOf(initialOverride));
	let customDays = $state(
		initialOverride !== null && initialOverride > 0
			? String(initialOverride)
			: '14'
	);
	let retentionCustomTouched = $state(false);
	let retentionBusy = $state(false);
	let retentionNotice = $state('');
	let retentionError = $state('');

	const user = $derived(session.user);
	const roleLabel = $derived(user?.role === 'admin' ? 'Administrator' : 'User');
	const defaultRetentionDays = $derived(user?.trashRetentionDefaultDays ?? 30);
	const effectiveRetentionDays = $derived(
		user?.trashRetentionDays ?? defaultRetentionDays
	);
	const retentionSummary = $derived(
		effectiveRetentionDays === 0
			? 'Currently, photos in Trash are kept until you delete them permanently.'
			: `Currently, photos are permanently deleted ${effectiveRetentionDays} ${effectiveRetentionDays === 1 ? 'day' : 'days'} after moving to Trash.`
	);
	const customDaysNumber = $derived(Number(customDays));
	const customDaysValid = $derived(
		/^[0-9]+$/.test(customDays) &&
			Number.isInteger(customDaysNumber) &&
			customDaysNumber >= 1 &&
			customDaysNumber <= 3650
	);
	const customDaysError = $derived(
		retentionCustomTouched && !customDaysValid
			? 'Enter a whole number of days between 1 and 3650.'
			: ''
	);
	const canSaveRetention = $derived(
		user !== null &&
			!retentionBusy &&
			(retentionMode !== 'custom' || customDaysValid)
	);
	const expiryLabel = $derived.by(() => {
		if (session.state.status !== 'authenticated') return null;
		const date = new Date(session.state.session.expiresAt);
		if (Number.isNaN(date.getTime())) return null;
		return new Intl.DateTimeFormat(undefined, {
			dateStyle: 'medium',
			timeStyle: 'short'
		}).format(date);
	});

	async function saveRetention() {
		if (!canSaveRetention) return;
		const value =
			retentionMode === 'default'
				? null
				: retentionMode === 'disabled'
					? 0
					: customDaysNumber;
		retentionBusy = true;
		retentionNotice = '';
		retentionError = '';
		const result = await session.updateTrashRetention(value);
		retentionBusy = false;
		if (!result.ok) {
			retentionError = result.error.message;
			return;
		}
		const savedOverride = result.settings.trashRetentionOverrideDays;
		retentionMode = retentionModeOf(savedOverride);
		if (savedOverride !== null && savedOverride > 0)
			customDays = String(savedOverride);
		retentionCustomTouched = false;
		retentionNotice =
			result.settings.trashRetentionDays === 0
				? 'Automatic Trash deletion is off.'
				: `Trash retention saved: ${result.settings.trashRetentionDays} ${result.settings.trashRetentionDays === 1 ? 'day' : 'days'}.`;
	}

	function closeDialog() {
		if (signingOut) return;
		showConfirm = false;
		error = '';
		signOutButton?.focus();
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

<svelte:head><title>Account · Saefr</title></svelte:head>

<section class="settings-page">
	<div class="page-heading">
		<h1>Account</h1>
		<p>View your account details and current sign-in information.</p>
	</div>

	<div class="mt-6 rounded-xl bg-muted/45 dark:bg-card">
		<div class="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5">
			<div class="flex min-w-0 items-center gap-3">
				<Avatar class="size-9">
					<AvatarFallback class="bg-muted text-foreground">
						{#if user?.role === 'admin'}
							<IconUserShield size={18} stroke={1.75} aria-hidden="true" />
						{:else}
							<IconUser size={18} stroke={1.75} aria-hidden="true" />
						{/if}
					</AvatarFallback>
				</Avatar>
				<div class="grid min-w-0 gap-0.5">
					<strong class="text-sm font-medium text-foreground">{user?.username ?? 'Signed in'}</strong>
					<span class="text-xs text-muted-foreground">{roleLabel}</span>
				</div>
			</div>

			<Button
				bind:ref={signOutButton}
				type="button"
				variant="outline"
				size="sm"
				class="btn-secondary gap-1.5 hover:border-destructive/75 hover:bg-transparent hover:text-destructive dark:hover:border-destructive/75 dark:hover:bg-input/30 dark:hover:text-destructive"
				onclick={() => (showConfirm = true)}
			>
				<IconLogout size={15} stroke={1.75} aria-hidden="true" />
				<span>Sign out</span>
			</Button>
		</div>

		<div class="px-4">
			<Separator class="bg-(--hairline)" />
		</div>

		<dl class="m-0">
			<div class="flex items-center justify-between gap-4 px-4 py-3">
				<dt class="text-sm text-muted-foreground">Signed in on</dt>
				<dd class="m-0 text-right text-sm font-medium text-foreground">This device</dd>
			</div>
			<div class="px-4">
				<Separator class="bg-(--hairline)" />
			</div>
			<div class="flex items-center justify-between gap-4 px-4 py-3">
				<dt class="text-sm text-muted-foreground">Expires</dt>
				<dd class="m-0 text-right text-sm font-medium text-foreground">{expiryLabel ?? 'Not reported'}</dd>
			</div>
		</dl>
	</div>

	<section class="settings-section">
		<h2>Trash retention</h2>
		<p class="section-helper">
			Choose how long photos stay in Trash before they are permanently deleted.
			{retentionSummary}
		</p>
		<div class="rounded-xl bg-muted/45 p-4 dark:bg-card">
			<form
				class="settings-form !gap-3.5"
				onsubmit={(event) => {
					event.preventDefault();
					void saveRetention();
				}}
				novalidate
			>
				<fieldset class="m-0 grid gap-2.5 border-0 p-0">
					<legend class="sr-only">Automatic Trash deletion</legend>
					<label class="flex cursor-pointer items-start gap-2.5 text-sm text-foreground">
						<input
							class="mt-0.5"
							type="radio"
							name="trash-retention-mode"
							value="default"
							bind:group={retentionMode}
							onchange={() => {
								retentionNotice = '';
								retentionError = '';
							}}
						/>
						<span>
							Use deployment default
							<span class="text-muted-foreground">({defaultRetentionDays} {defaultRetentionDays === 1 ? 'day' : 'days'})</span>
						</span>
					</label>
					<label class="flex cursor-pointer items-start gap-2.5 text-sm text-foreground">
						<input
							class="mt-0.5"
							type="radio"
							name="trash-retention-mode"
							value="disabled"
							bind:group={retentionMode}
							onchange={() => {
								retentionNotice = '';
								retentionError = '';
							}}
						/>
						<span>Never auto-delete</span>
					</label>
					<label class="flex cursor-pointer items-start gap-2.5 text-sm text-foreground">
						<input
							class="mt-0.5"
							type="radio"
							name="trash-retention-mode"
							value="custom"
							bind:group={retentionMode}
							onchange={() => {
								retentionNotice = '';
								retentionError = '';
							}}
						/>
						<span>Delete after a custom number of days</span>
					</label>
				</fieldset>

				{#if retentionMode === 'custom'}
					<div class="field">
						<label for="account-trash-retention-days">Days before permanent deletion</label>
						<input
							id="account-trash-retention-days"
							type="text"
							inputmode="numeric"
							bind:value={customDays}
							aria-invalid={Boolean(customDaysError)}
							aria-describedby={customDaysError ? 'account-trash-retention-error' : undefined}
							oninput={() => {
								retentionNotice = '';
								retentionError = '';
							}}
							onblur={() => (retentionCustomTouched = true)}
						/>
						{#if customDaysError}
							<p class="field-error" id="account-trash-retention-error">{customDaysError}</p>
						{/if}
						<p class="hint">Enter a whole number from 1 to 3650.</p>
					</div>
				{/if}

				<div class="flex flex-wrap items-center gap-3">
					<Button type="submit" size="sm" disabled={!canSaveRetention}>
						{retentionBusy ? 'Saving…' : 'Save retention'}
					</Button>
					{#if retentionNotice}
						<p class="m-0 text-[13px] text-muted-foreground" role="status">{retentionNotice}</p>
					{/if}
				</div>
				{#if retentionError}
					<p class="m-0 text-[13px] text-destructive" role="alert">{retentionError}</p>
				{/if}
			</form>
		</div>
	</section>
</section>

<Dialog.Root
	bind:open={showConfirm}
	onOpenChange={(next) => {
		if (!next) closeDialog();
	}}
>
	<Dialog.Content class="max-w-md" showCloseButton={false}>
		<Dialog.Header>
			<Dialog.Title>Sign out?</Dialog.Title>
			<Dialog.Description>
				This ends your session on this device. You will need to sign in again.
			</Dialog.Description>
		</Dialog.Header>

		{#if error}
			<p class="text-sm text-destructive" role="alert">{error}</p>
		{/if}

		<Dialog.Footer>
			<Button
				type="button"
				variant="outline"
				onclick={closeDialog}
				disabled={signingOut}
			>
				Cancel
			</Button>
			<Button
				type="button"
				variant="secondary"
				onclick={confirmSignOut}
				disabled={signingOut}
			>
				{signingOut ? 'Signing out…' : 'Sign out'}
			</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
