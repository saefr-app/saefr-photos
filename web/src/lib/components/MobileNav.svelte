<script lang="ts">
	import IconPhoto from '@tabler/icons-svelte/icons/photo';
	import IconSettings from '@tabler/icons-svelte/icons/settings';
	import IconTrash from '@tabler/icons-svelte/icons/trash';
	import IconUpload from '@tabler/icons-svelte/icons/upload';
	import { Avatar, AvatarFallback } from '#lib/components/ui/avatar';
	import { cn } from '#lib/utils';
	import AccountPopover from './AccountPopover.svelte';

	type MobileNavProps = {
		active: 'photos' | 'trash' | 'settings';
		assetsAvailable?: boolean;
		user?: { username: string; role: string } | null;
		isAdmin?: boolean;
		signingOut?: boolean;
		signOutError?: string;
		onupload?: () => void;
		onsignout?: () => void;
	};

	let {
		active,
		assetsAvailable = true,
		user = null,
		isAdmin = false,
		signingOut = false,
		signOutError = '',
		onupload,
		onsignout
	}: MobileNavProps = $props();

	let accountOpen = $state(false);
	let accountButton = $state<HTMLButtonElement | null>(null);

	const initial = $derived(
		(user?.username?.trim().slice(0, 1) || 'A').toUpperCase()
	);

	function closeAccount(restoreFocus = false) {
		accountOpen = false;
		if (restoreFocus) accountButton?.focus({ preventScroll: true });
	}
</script>

<nav
	class="mobile-nav hidden border-t border-border bg-card"
	aria-label="Primary navigation"
>
	<a
		href="/photos"
		class={cn(
			'mobile-nav-item',
			active === 'photos' && 'active bg-accent font-medium text-accent-foreground'
		)}
		aria-current={active === 'photos' ? 'page' : undefined}
	>
		<IconPhoto size={18} stroke={1.75} aria-hidden="true" />
		<span>Photos</span>
	</a>
	<a
		href="/trash"
		class={cn(
			'mobile-nav-item',
			active === 'trash' && 'active bg-accent font-medium text-accent-foreground'
		)}
		aria-current={active === 'trash' ? 'page' : undefined}
	>
		<IconTrash size={18} stroke={1.75} aria-hidden="true" />
		<span>Trash</span>
	</a>
	<button
		type="button"
		class="mobile-nav-item text-primary"
		disabled={!assetsAvailable}
		aria-label="Upload"
		onclick={() => onupload?.()}
	>
		<IconUpload size={18} stroke={1.75} aria-hidden="true" />
		<span>Upload</span>
	</button>
	<a
		href="/settings/account"
		class={cn(
			'mobile-nav-item',
			active === 'settings' && 'active bg-accent font-medium text-accent-foreground'
		)}
		aria-current={active === 'settings' ? 'page' : undefined}
	>
		<IconSettings size={18} stroke={1.75} aria-hidden="true" />
		<span>Settings</span>
	</a>
	<div class="mobile-account-wrap relative">
		<button
			bind:this={accountButton}
			type="button"
			class={cn('mobile-nav-item', accountOpen && 'active bg-accent text-accent-foreground')}
			aria-label="Account"
			aria-expanded={accountOpen}
			aria-controls="account-menu"
			onclick={() => (accountOpen = !accountOpen)}
		>
			<Avatar class="size-5">
				<AvatarFallback class="bg-primary/10 text-[10px] font-semibold text-primary">
					{initial}
				</AvatarFallback>
			</Avatar>
			<span>Account</span>
		</button>
		<AccountPopover
			open={accountOpen}
			anchorEl={accountButton}
			{user}
			{isAdmin}
			{signingOut}
			{signOutError}
			placement="mobile"
			onsignout={() => onsignout?.()}
			onclose={closeAccount}
		/>
	</div>
</nav>

<style>
	@media (max-width: 599px) {
		.mobile-nav {
			position: fixed;
			z-index: 30;
			right: 0;
			bottom: 0;
			left: 0;
			display: grid;
			grid-template-columns: repeat(5, minmax(0, 1fr));
			padding: 4px 8px calc(4px + env(safe-area-inset-bottom));
		}

		.mobile-nav-item {
			display: flex;
			flex-direction: column;
			align-items: center;
			justify-content: center;
			gap: 3px;
			width: 100%;
			min-height: 52px;
			padding: 4px 2px;
			border: 0;
			border-radius: var(--radius-md);
			color: var(--muted-foreground);
			background: transparent;
			font-size: 11px;
			font-weight: 500;
			line-height: 15px;
			text-decoration: none;
			cursor: pointer;
			transition:
				background-color 100ms var(--ease-out),
				color 100ms var(--ease-out);
		}

		.mobile-nav-item:hover:not(:disabled) {
			color: var(--foreground);
		}

		.mobile-nav-item:disabled {
			opacity: 0.45;
			cursor: default;
		}
	}
</style>
