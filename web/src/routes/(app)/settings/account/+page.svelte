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

	let showConfirm = $state(false);
	let signingOut = $state(false);
	let error = $state('');
	let signOutButton = $state<HTMLElement | null>(null);

	const user = $derived(session.user);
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

	<div class="settings-section">
		<div class="flex items-center gap-3">
			<Avatar class="size-10">
				<AvatarFallback class="bg-muted text-foreground">
					{#if user?.role === 'admin'}
						<IconUserShield size={20} stroke={1.75} aria-hidden="true" />
					{:else}
						<IconUser size={20} stroke={1.75} aria-hidden="true" />
					{/if}
				</AvatarFallback>
			</Avatar>
			<div class="grid min-w-0 gap-0.5">
				<strong class="text-sm font-semibold text-foreground">{user?.username ?? 'Signed in'}</strong>
				<span class="text-xs text-muted-foreground">{roleLabel}</span>
			</div>
		</div>
	</div>

	<section class="settings-section">
		<h2>Session</h2>
		<Separator />
		<dl class="m-0">
			<div class="flex min-h-11 items-center justify-between gap-4 py-2.5">
				<dt class="text-sm text-muted-foreground">Signed in on</dt>
				<dd class="m-0 text-right text-sm font-medium text-foreground">This device</dd>
			</div>
			<Separator />
			<div class="flex min-h-11 items-center justify-between gap-4 py-2.5">
				<dt class="text-sm text-muted-foreground">Expires</dt>
				<dd class="m-0 text-right text-sm font-medium text-foreground">{expiryLabel ?? 'Not reported'}</dd>
			</div>
		</dl>
		<Separator />

		<div class="mt-5">
			<Button
				bind:ref={signOutButton}
				type="button"
				variant="outline"
				class="btn-secondary gap-2"
				onclick={() => (showConfirm = true)}
			>
				<IconLogout size={16} stroke={1.75} aria-hidden="true" />
				<span>Sign out</span>
			</Button>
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
