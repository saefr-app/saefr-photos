<script lang="ts">
	import { Images, Settings, Trash2, Upload } from '@lucide/svelte';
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
		if (restoreFocus) accountButton?.focus();
	}
</script>

<nav class="mobile-nav" aria-label="Primary navigation">
	<a
		href="/photos"
		class:active={active === 'photos'}
		aria-current={active === 'photos' ? 'page' : undefined}
	>
		<Images size={18} strokeWidth={1.5} aria-hidden="true" />
		<span>Photos</span>
	</a>
	<a
		href="/trash"
		class:active={active === 'trash'}
		aria-current={active === 'trash' ? 'page' : undefined}
	>
		<Trash2 size={18} strokeWidth={1.5} aria-hidden="true" />
		<span>Trash</span>
	</a>
	<button
		type="button"
		class="mobile-upload"
		disabled={!assetsAvailable}
		aria-label="Upload"
		onclick={() => onupload?.()}
	>
		<Upload size={18} strokeWidth={1.5} aria-hidden="true" />
		<span>Upload</span>
	</button>
	<a
		href="/settings/account"
		class:active={active === 'settings'}
		aria-current={active === 'settings' ? 'page' : undefined}
	>
		<Settings size={18} strokeWidth={1.5} aria-hidden="true" />
		<span>Settings</span>
	</a>
	<div class="mobile-account-wrap">
		<button
			bind:this={accountButton}
			type="button"
			class:active={accountOpen}
			aria-label="Account"
			aria-expanded={accountOpen}
			aria-controls="account-menu"
			onclick={() => (accountOpen = !accountOpen)}
		>
			<span class="mobile-avatar" aria-hidden="true">{initial}</span>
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
	.mobile-nav {
		display: none;
	}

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
			border-top: 1px solid var(--border);
			background: var(--bg-window);
		}

		.mobile-nav a,
		.mobile-nav button {
			display: flex;
			flex-direction: column;
			align-items: center;
			justify-content: center;
			gap: 3px;
			width: 100%;
			min-height: 52px;
			padding: 4px 2px;
			border: 0;
			border-radius: var(--r-md);
			color: var(--text-2);
			background: transparent;
			font-family: var(--font-family);
			font-size: 11px;
			font-weight: 500;
			line-height: 15px;
			letter-spacing: 0;
			text-decoration: none;
			cursor: pointer;
			transition:
				background-color 100ms var(--ease-out),
				color 100ms var(--ease-out);
		}

		.mobile-nav a:hover,
		.mobile-nav button:hover:not(:disabled),
		.mobile-nav button.active {
			color: var(--text);
		}

		.mobile-nav a.active {
			color: var(--nav-active-fg);
			background: var(--nav-active-bg);
			font-weight: 600;
		}

		.mobile-nav button:disabled {
			color: var(--text-3);
			opacity: 0.55;
			cursor: default;
		}

		.mobile-account-wrap {
			position: relative;
		}

		.mobile-avatar {
			display: grid;
			place-items: center;
			width: 20px;
			height: 20px;
			border-radius: var(--r-full);
			background: var(--accent-subtle);
			color: var(--accent-fg);
			font-size: 11px;
			font-weight: 600;
			line-height: 1;
		}

		.mobile-nav a:focus-visible,
		.mobile-nav button:focus-visible {
			outline: 2px solid var(--accent-fg);
			outline-offset: -2px;
		}
	}

	@supports (corner-shape: squircle) {
		.mobile-nav a,
		.mobile-nav button {
			corner-shape: squircle;
		}
	}
</style>
