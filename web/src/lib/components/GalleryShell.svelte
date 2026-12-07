<script lang="ts">
	import {
		ChevronsUpDown,
		Images,
		Settings,
		Trash2,
		Upload
	} from '@lucide/svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { onMount, type Snippet } from 'svelte';
	import saefrLogo from '#lib/assets/saefr-logo.png';
	import { session } from '#lib/session';
	import { upload } from '#lib/upload/upload.svelte';
	import AccountPopover from './AccountPopover.svelte';
	import MobileNav from './MobileNav.svelte';
	import UploadPanel from './upload/UploadPanel.svelte';
	import ViewOptionsMenu from './ViewOptionsMenu.svelte';
	import WarmTooltip from './svelte-bits/WarmTooltip.svelte';

	type NavKey = 'photos' | 'trash' | 'settings';

	type ShellProps = {
		title?: string;
		stripTitle?: string;
		active?: NavKey;
		showLayoutToggle?: boolean;
		showGroupBy?: boolean;
		scrubberActive?: boolean;
		mainEl?: HTMLElement | null;
		onscroll?: (mainEl: HTMLElement) => void;
		overlay?: Snippet;
		children: Snippet;
	};

	const navItems = [
		{ key: 'photos', label: 'Photos', href: '/photos', icon: Images },
		{ key: 'trash', label: 'Trash', href: '/trash', icon: Trash2 },
		{ key: 'settings', label: 'Settings', href: '/settings/account', icon: Settings }
	] as const;

	let {
		title = 'Photos',
		stripTitle,
		active = 'photos',
		showLayoutToggle = false,
		showGroupBy = false,
		scrubberActive = false,
		mainEl = $bindable<HTMLElement | null>(null),
		onscroll,
		overlay,
		children
	}: ShellProps = $props();

	let accountOpen = $state(false);
	let railCollapsed = $state(false);

	let accountButton = $state<HTMLButtonElement | null>(null);
	let fileInput = $state<HTMLInputElement | null>(null);
	let signingOut = $state(false);
	let signOutError = $state('');

	const currentNav = $derived.by<NavKey>(() => {
		const pathname = page.url?.pathname ?? '';
		if (pathname === '/trash' || pathname.startsWith('/trash/')) return 'trash';
		if (pathname === '/settings' || pathname.startsWith('/settings/')) return 'settings';
		if (pathname === '/photos' || pathname.startsWith('/photos/')) return 'photos';
		return active;
	});

	const user = $derived(session.user);
	const initial = $derived(
		(user?.username?.trim().slice(0, 1) || 'A').toUpperCase()
	);
	const roleLabel = $derived(user?.role === 'admin' ? 'Administrator' : 'User');
	const assetsAvailable = $derived.by(() => {
		const state = session.state;
		return state.status !== 'authenticated' || state.assetsAvailable;
	});
	const displayStripTitle = $derived(stripTitle ?? title);
	const uploadActive = $derived(upload.active && upload.total > 0);
	const uploadPercent = $derived(
		upload.total === 0 ? 0 : Math.round((upload.completed / upload.total) * 100)
	);

	onMount(() => {
		const media = window.matchMedia('(max-width: 999px)');
		railCollapsed = media.matches;
		const onChange = () => {
			railCollapsed = media.matches;
		};
		media.addEventListener('change', onChange);
		return () => media.removeEventListener('change', onChange);
	});

	$effect(() => {
		// Drop any upload rows and ignore in-flight results if the owner changes.
		upload.ensureOwner(session.user?.id ?? null);
	});

	function isEditableTarget(target: EventTarget | null): boolean {
		if (!(target instanceof HTMLElement)) return false;
		const tag = target.tagName;
		if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
		return target.isContentEditable;
	}

	function openPicker() {
		if (!assetsAvailable) return;
		fileInput?.click();
	}

	function onFilesPicked(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		if (input.files && input.files.length > 0) upload.addFiles(input.files);
		// Allow selecting the same file again after an explicit failure.
		input.value = '';
	}

	function closeAccount(restoreFocus = false) {
		accountOpen = false;
		if (restoreFocus) accountButton?.focus();
	}

	function toggleAccount() {
		signOutError = '';
		accountOpen = !accountOpen;
	}

	function onMainScroll(event: Event) {
		onscroll?.(event.currentTarget as HTMLElement);
	}

	function onWindowKeydown(event: KeyboardEvent) {
		if (isEditableTarget(event.target)) return;

		if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'u') {
			event.preventDefault();
			openPicker();
			return;
		}
		if ((event.metaKey || event.ctrlKey) && event.key === ',') {
			event.preventDefault();
			accountOpen = false;
			void goto('/settings/account');
		}
	}

	async function signOut() {
		signingOut = true;
		signOutError = '';
		const result = await session.signOut();
		signingOut = false;
		if (!result.ok) signOutError = result.error.message;
	}
</script>

<svelte:window onkeydown={onWindowKeydown} />

<div class="shell">
	<aside class="sidebar" aria-label="Primary navigation">
		<div class="sidebar-top">
			<div class="brand-row">
				<WarmTooltip content="Saefr" side="right" disabled={!railCollapsed}>
					<a class="brand" href="/photos" aria-label="Saefr home">
						<span class="leading-slot" aria-hidden="true">
							<img class="brand-logo" src={saefrLogo} alt="" width="26" height="20" />
						</span>
						<span class="brand-name">Saefr</span>
					</a>
				</WarmTooltip>
			</div>

			<nav>
				{#each navItems as item (item.key)}
					{@const Icon = item.icon}
					{@const isActive = currentNav === item.key}
					<WarmTooltip content={item.label} side="right" disabled={!railCollapsed}>
						<a
							class:active={isActive}
							href={item.href}
							aria-label={item.label}
							aria-current={isActive ? 'page' : undefined}
						>
							<span class="leading-slot" aria-hidden="true">
								<Icon size={21} strokeWidth={2} />
							</span>
							<span class="nav-label">{item.label}</span>
						</a>
					</WarmTooltip>
				{/each}
			</nav>
		</div>

		<div class="sidebar-spacer" aria-hidden="true"></div>

		<div class="sidebar-footer">
			<WarmTooltip
				content={uploadActive ? `Uploading ${upload.completed}/${upload.total}` : 'Upload'}
				side="right"
				disabled={!railCollapsed}
			>
				<button
					type="button"
					class="upload-btn"
					aria-label={uploadActive ? `Uploading ${upload.completed} of ${upload.total}` : 'Upload'}
					disabled={!assetsAvailable}
					title={assetsAvailable ? undefined : 'Uploads are unavailable for this account'}
					onclick={openPicker}
				>
					<span class="leading-slot" aria-hidden="true">
						<Upload size={20} strokeWidth={2} />
					</span>
					<span class="upload-text">
						{uploadActive ? `Uploading ${upload.completed}/${upload.total}` : 'Upload'}
					</span>
					{#if uploadActive}
						<span class="upload-progress" aria-hidden="true">
							<span style:width={`${uploadPercent}%`}></span>
						</span>
					{/if}
				</button>
			</WarmTooltip>

			<div class="account-section">
				<WarmTooltip
					content={user?.username ?? 'Account'}
					side="right"
					disabled={!railCollapsed || accountOpen}
				>
					<button
						bind:this={accountButton}
						type="button"
						class="account-trigger"
						class:open={accountOpen}
						aria-label="Account"
						aria-controls="account-menu"
						aria-expanded={accountOpen}
						onclick={toggleAccount}
					>
						<span class="account-avatar" aria-hidden="true">{initial}</span>
						<span class="account-meta">
							<strong class="account-name">{user?.username ?? 'Account'}</strong>
							<span class="account-role">{roleLabel}</span>
						</span>
						<ChevronsUpDown
							class="account-chevron"
							size={15}
							strokeWidth={1.5}
							aria-hidden="true"
						/>
					</button>
				</WarmTooltip>

				<AccountPopover
					open={accountOpen}
					anchorEl={accountButton}
					{user}
					isAdmin={session.isAdmin}
					{signingOut}
					{signOutError}
					onsignout={() => void signOut()}
					onclose={closeAccount}
				/>
			</div>
		</div>
	</aside>

	<!-- Primary mobile navigation comes before main content so keyboard users
	     reach it before gallery tile actions. It is fixed-positioned on <600px. -->
	<MobileNav
		active={currentNav}
		{assetsAvailable}
		{user}
		isAdmin={session.isAdmin}
		{signingOut}
		{signOutError}
		onupload={openPicker}
		onsignout={() => void signOut()}
	/>

	<div class="panel-wrap">
		<main
			bind:this={mainEl}
			class:scrubber-active={scrubberActive}
			onscroll={onMainScroll}
		>
			<div class="panel-strip">
				<span class="strip-title">{displayStripTitle}</span>
				{#if showLayoutToggle}
					<div class="strip-actions">
						<ViewOptionsMenu {showGroupBy} />
					</div>
				{/if}
			</div>

			<div class="panel-body">
				{@render children()}
			</div>
		</main>
		{#if overlay}
			<div class="panel-overlay">
				{@render overlay()}
			</div>
		{/if}
	</div>

	<input
		bind:this={fileInput}
		type="file"
		accept="image/jpeg,image/png,image/webp"
		multiple
		hidden
		onchange={onFilesPicked}
	/>
	<UploadPanel />
</div>

<style>
	.shell {
		height: 100dvh;
		display: flex;
		overflow: hidden;
		background: var(--bg-window);
		color: var(--text);
	}

	.sidebar {
		flex: 0 0 244px;
		display: flex;
		flex-direction: column;
		padding: 14px 12px;
		background: var(--bg-window);
		overflow: visible;
	}

	.sidebar-top {
		flex: 0 1 auto;
		min-height: 0;
		overflow-y: auto;
	}

	.leading-slot {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex: 0 0 24px;
		width: 24px;
		height: 24px;
	}

	.brand-row {
		height: 46px;
		display: flex;
		align-items: center;
		margin-bottom: 12px;
	}

	.brand-row > :global(span) {
		flex: 1 1 auto;
		min-width: 0;
	}

	.brand {
		display: flex;
		align-items: center;
		gap: 16px;
		width: 100%;
		height: 44px;
		padding: 0 14px;
		border-radius: var(--r-md);
		color: var(--text);
		font-family: var(--font-family);
		font-size: 20px;
		font-weight: var(--font-semibold);
		line-height: 1;
		letter-spacing: -0.3px;
		text-decoration: none;
		transition: background-color 100ms var(--ease-out);
	}

	.brand:hover {
		background: var(--nav-hover-bg);
	}

	.brand:focus-visible {
		outline: 2px solid var(--accent-fg);
		outline-offset: 2px;
	}

	.brand-logo {
		display: block;
		width: 26px;
		height: 20px;
		object-fit: contain;
	}

	.sidebar nav {
		display: flex;
		flex-direction: column;
		gap: 3px;
		width: 100%;
	}

	.sidebar nav a {
		display: flex;
		align-items: center;
		gap: 16px;
		height: 44px;
		width: 100%;
		padding: 0 14px;
		border-radius: var(--r-md);
		color: var(--nav-fg);
		font-family: var(--font-family);
		font-size: 15.5px;
		font-weight: var(--font-semibold);
		line-height: 22px;
		text-decoration: none;
		transition:
			color 100ms var(--ease-out),
			background-color 100ms var(--ease-out);
	}

	.sidebar nav a:hover {
		color: var(--nav-fg);
		background: var(--nav-hover-bg);
	}

	.sidebar nav a :global(svg) {
		flex: 0 0 auto;
	}

	.sidebar nav a.active,
	.sidebar nav a.active:hover,
	.sidebar nav a[aria-current='page'],
	.sidebar nav a[aria-current='page']:hover {
		color: var(--nav-active-fg);
		background: var(--nav-active-bg);
		font-weight: var(--font-semibold);
	}

	.sidebar nav a:focus-visible {
		outline: 2px solid var(--accent-fg);
		outline-offset: 2px;
	}

	@media (forced-colors: active) {
		.sidebar nav a.active,
		.sidebar nav a[aria-current='page'] {
			outline: 2px solid Highlight;
		}
	}

	.sidebar-spacer {
		flex: 1 1 auto;
		min-height: 12px;
	}

	.sidebar-footer {
		flex: 0 0 auto;
		display: flex;
		flex-direction: column;
	}

	.upload-btn {
		position: relative;
		display: flex;
		align-items: center;
		gap: 16px;
		width: 100%;
		height: 44px;
		margin: 0;
		padding: 0 14px;
		overflow: hidden;
		border: 0;
		border-radius: var(--r-md);
		color: var(--on-accent);
		background: var(--accent);
		font-family: var(--font-family);
		font-size: 15.5px;
		font-weight: var(--font-semibold);
		line-height: 22px;
		cursor: pointer;
		transition: background-color 100ms var(--ease-out), opacity 100ms var(--ease-out);
	}

	.upload-btn:hover:not(:disabled) {
		background: var(--accent-hover);
	}

	.upload-btn:disabled {
		opacity: 0.55;
		cursor: default;
	}

	.upload-btn:focus-visible {
		outline: 2px solid var(--accent-fg);
		outline-offset: 2px;
	}

	.upload-text {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.upload-progress {
		position: absolute;
		right: 0;
		bottom: 0;
		left: 0;
		height: 2px;
		background: color-mix(in oklab, var(--on-accent) 28%, transparent);
	}

	.upload-progress > span {
		display: block;
		height: 100%;
		background: var(--on-accent);
		transition: width 150ms var(--ease-out);
	}

	.account-section {
		position: relative;
		display: flex;
		flex-direction: column;
		margin-top: 12px;
		padding-top: 12px;
		border-top: 1px solid var(--border);
	}

	.account-trigger {
		display: flex;
		align-items: center;
		gap: 14px;
		width: 100%;
		min-height: 48px;
		padding: 8px 12px;
		border: 0;
		border-radius: var(--r-md);
		color: var(--text);
		background: transparent;
		text-align: left;
		cursor: pointer;
		transition: background-color 100ms var(--ease-out);
	}

	.account-trigger:hover,
	.account-trigger.open {
		background: var(--nav-hover-bg);
	}

	.account-trigger:focus-visible {
		outline: 2px solid var(--accent-fg);
		outline-offset: 2px;
	}

	.account-avatar {
		display: grid;
		place-items: center;
		flex: 0 0 28px;
		width: 28px;
		height: 28px;
		border-radius: var(--r-full);
		background: var(--accent-subtle);
		color: var(--accent-fg);
		font-size: 12.5px;
		font-weight: var(--font-semibold);
		line-height: 1;
	}

	.account-meta {
		display: grid;
		flex: 1 1 auto;
		min-width: 0;
		gap: 1px;
	}

	.account-name {
		font-size: 15px;
		font-weight: var(--font-medium);
		line-height: 20px;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.account-role {
		color: var(--text-3);
		font-size: 12.5px;
		font-weight: var(--font-regular);
		line-height: 16px;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.account-trigger :global(.account-chevron) {
		flex: 0 0 auto;
		color: var(--text-3);
	}

	.panel-wrap {
		position: relative;
		flex: 1 1 0;
		min-width: 0;
		min-height: 0;
		display: flex;
		padding: 14px 14px 14px 0;
	}

	.panel-overlay {
		position: absolute;
		top: 59px;
		right: 15px;
		bottom: 15px;
		left: 0;
		z-index: 15;
		pointer-events: none;
	}

	main {
		flex: 1 1 0;
		min-width: 0;
		min-height: 0;
		overflow-y: auto;
		overscroll-behavior: contain;
		scroll-padding-top: 44px;
		border: 1px solid var(--border);
		border-radius: var(--r-xl);
		background: var(--bg-panel);
	}

	.panel-strip {
		position: sticky;
		top: 0;
		z-index: 20;
		height: 44px;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding: 0 16px 0 22px;
		background: var(--bg-panel);
	}

	.strip-title {
		min-width: 0;
		overflow: hidden;
		color: var(--date-text);
		font-family: var(--font-family);
		font-size: 16px;
		font-weight: var(--font-medium);
		line-height: 22px;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.strip-actions {
		position: relative;
		flex: 0 0 auto;
		display: flex;
		align-items: center;
		gap: 6px;
	}

	.panel-body {
		padding: 0 22px 36px;
	}

	@media (min-width: 768px) {
		main.scrubber-active {
			scrollbar-width: none;
			-ms-overflow-style: none;
		}

		main.scrubber-active::-webkit-scrollbar {
			display: none;
		}

		main.scrubber-active .panel-body {
			padding-right: 52px;
		}
	}

	@media (max-width: 767px) {
		.panel-overlay {
			display: none;
		}
	}

	@media (max-width: 999px) {
		.sidebar {
			flex: 0 0 64px;
			padding: 14px 10px;
			align-items: center;
		}

		.brand-row {
			justify-content: center;
		}

		.brand-row > :global(span) {
			flex: 0 0 auto;
		}

		.brand,
		.sidebar nav a {
			justify-content: center;
			width: 44px;
			padding: 0;
		}

		.brand-name,
		.nav-label,
		.upload-text,
		.account-meta,
		.account-trigger :global(.account-chevron) {
			display: none;
		}

		.upload-btn {
			justify-content: center;
			width: 44px;
			margin: 0;
			padding: 0;
		}

		.account-section {
			flex-direction: row;
			justify-content: center;
			width: 100%;
		}

		.account-trigger {
			justify-content: center;
			width: 44px;
			min-height: 44px;
			padding: 0;
		}
	}

	@media (max-width: 599px) {
		.sidebar {
			display: none;
		}

		.panel-wrap {
			padding: 6px 6px calc(64px + env(safe-area-inset-bottom));
		}

		main {
			border-radius: var(--r-xl);
		}

		.panel-strip {
			padding: 0 6px 0 12px;
		}

		.panel-body {
			padding: 4px 12px 24px;
		}
	}

	@supports (corner-shape: squircle) {
		.brand,
		.sidebar nav a,
		.upload-btn,
		.account-trigger,
		main {
			corner-shape: squircle;
		}
	}
</style>
