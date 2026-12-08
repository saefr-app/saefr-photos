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
	import { Avatar, AvatarFallback } from '#lib/components/ui/avatar';
	import { Button } from '#lib/components/ui/button';
	import { Separator } from '#lib/components/ui/separator';
	import * as Tooltip from '#lib/components/ui/tooltip';
	import { cn } from '#lib/utils';
	import saefrLogo from '#lib/assets/saefr-logo.png';
	import { session } from '#lib/session';
	import { upload } from '#lib/upload/upload.svelte';
	import AccountPopover from './AccountPopover.svelte';
	import MobileNav from './MobileNav.svelte';
	import UploadPanel from './upload/UploadPanel.svelte';
	import ViewOptionsMenu from './ViewOptionsMenu.svelte';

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

<Tooltip.Provider delayDuration={300}>
	<div class="shell flex h-dvh overflow-hidden bg-background text-foreground">
		<aside
			class="sidebar flex shrink-0 flex-col border-r border-border bg-card px-3 py-3.5"
			aria-label="Primary navigation"
		>
			<div class="sidebar-top min-h-0 flex-initial overflow-y-auto">
				<div class="brand-row mb-3 flex h-10 items-center">
					<Tooltip.Root disabled={!railCollapsed}>
						<Tooltip.Trigger>
							{#snippet child({ props })}
								<a
									{...props}
									class="brand flex h-10 w-full items-center gap-3 rounded-md px-3 text-lg font-semibold tracking-tight text-foreground transition-colors hover:bg-accent"
									href="/photos"
									aria-label="Saefr home"
								>
									<span class="leading-slot inline-flex size-6 shrink-0 items-center justify-center" aria-hidden="true">
										<img class="brand-logo block h-5 w-[26px] object-contain" src={saefrLogo} alt="" width="26" height="20" />
									</span>
									<span class="brand-name truncate">Saefr</span>
								</a>
							{/snippet}
						</Tooltip.Trigger>
						<Tooltip.Content side="right">Saefr</Tooltip.Content>
					</Tooltip.Root>
				</div>

				<nav class="flex w-full flex-col gap-1">
					{#each navItems as item (item.key)}
						{@const Icon = item.icon}
						{@const isActive = currentNav === item.key}
						<Tooltip.Root disabled={!railCollapsed}>
							<Tooltip.Trigger>
								{#snippet child({ props })}
									<Button
										{...props}
										href={item.href}
										variant="ghost"
										class={cn(
											'nav-link h-9 w-full justify-start gap-3 px-3 text-sm text-muted-foreground hover:bg-accent hover:text-accent-foreground',
											isActive && 'active bg-accent font-medium text-accent-foreground'
										)}
										aria-label={item.label}
										aria-current={isActive ? 'page' : undefined}
									>
										<span class="leading-slot inline-flex size-5 shrink-0 items-center justify-center" aria-hidden="true">
											<Icon size={18} strokeWidth={2} />
										</span>
										<span class="nav-label truncate">{item.label}</span>
									</Button>
								{/snippet}
							</Tooltip.Trigger>
							<Tooltip.Content side="right">{item.label}</Tooltip.Content>
						</Tooltip.Root>
					{/each}
				</nav>
			</div>

			<div class="sidebar-spacer min-h-3 flex-1" aria-hidden="true"></div>

			<div class="sidebar-footer flex shrink-0 flex-col">
				<Tooltip.Root disabled={!railCollapsed}>
					<Tooltip.Trigger>
						{#snippet child({ props })}
							<Button
								{...props}
								type="button"
								class="upload-btn relative h-9 w-full justify-center gap-2 overflow-hidden bg-primary text-primary-foreground hover:bg-primary/90"
								aria-label={uploadActive ? `Uploading ${upload.completed} of ${upload.total}` : 'Upload'}
								disabled={!assetsAvailable}
								title={assetsAvailable ? undefined : 'Uploads are unavailable for this account'}
								onclick={openPicker}
							>
								<span class="leading-slot inline-flex size-5 shrink-0 items-center justify-center" aria-hidden="true">
									<Upload size={18} strokeWidth={2} />
								</span>
								<span class="upload-text truncate">
									{uploadActive ? `Uploading ${upload.completed}/${upload.total}` : 'Upload'}
								</span>
								{#if uploadActive}
									<span class="upload-progress" aria-hidden="true">
										<span style:width={`${uploadPercent}%`}></span>
									</span>
								{/if}
							</Button>
						{/snippet}
					</Tooltip.Trigger>
					<Tooltip.Content side="right">
						{uploadActive ? `Uploading ${upload.completed}/${upload.total}` : 'Upload'}
					</Tooltip.Content>
				</Tooltip.Root>

				<Separator class="my-3" />

				<div class="account-section relative flex flex-col">
					<Tooltip.Root disabled={!railCollapsed || accountOpen}>
						<Tooltip.Trigger>
							{#snippet child({ props })}
								<button
									{...props}
									bind:this={accountButton}
									type="button"
									class={cn(
										'account-trigger flex min-h-11 w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring',
										accountOpen && 'open bg-accent'
									)}
									aria-label="Account"
									aria-controls="account-menu"
									aria-expanded={accountOpen}
									onclick={toggleAccount}
								>
									<Avatar class="size-8 shrink-0">
										<AvatarFallback class="bg-primary/10 text-xs font-semibold text-primary">
											{initial}
										</AvatarFallback>
									</Avatar>
									<span class="account-meta grid min-w-0 flex-1 gap-0.5">
										<strong class="account-name truncate text-sm font-medium leading-tight">
											{user?.username ?? 'Account'}
										</strong>
										<span class="account-role truncate text-xs leading-tight text-muted-foreground">
											{roleLabel}
										</span>
									</span>
									<ChevronsUpDown
										class="account-chevron size-4 shrink-0 text-muted-foreground"
										strokeWidth={1.75}
										aria-hidden="true"
									/>
								</button>
							{/snippet}
						</Tooltip.Trigger>
						<Tooltip.Content side="right">{user?.username ?? 'Account'}</Tooltip.Content>
					</Tooltip.Root>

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

		<div class="panel-wrap relative flex min-h-0 min-w-0 flex-1">
			<main
				bind:this={mainEl}
				class="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain bg-background"
				class:scrubber-active={scrubberActive}
				onscroll={onMainScroll}
			>
				<header class="panel-strip sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-border bg-background/85 px-6 backdrop-blur-md">
					<span class="strip-title min-w-0 truncate text-base font-medium text-foreground">
						{displayStripTitle}
					</span>
					{#if showLayoutToggle}
						<div class="strip-actions relative flex shrink-0 items-center gap-1.5">
							<ViewOptionsMenu {showGroupBy} />
						</div>
					{/if}
				</header>

				<div class="panel-body px-6 pt-4 pb-10">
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
</Tooltip.Provider>

<style>
	.sidebar {
		flex: 0 0 240px;
	}

	.upload-progress {
		position: absolute;
		right: 0;
		bottom: 0;
		left: 0;
		height: 2px;
		background: color-mix(in oklab, var(--primary-foreground) 28%, transparent);
	}

	.upload-progress > span {
		display: block;
		height: 100%;
		background: var(--primary-foreground);
		transition: width 150ms var(--ease-out);
	}

	.panel-overlay {
		position: absolute;
		top: 56px;
		right: 0;
		bottom: 0;
		left: 0;
		z-index: 15;
		pointer-events: none;
	}

	main {
		scroll-padding-top: 56px;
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

		.brand,
		.sidebar :global(.nav-link) {
			justify-content: center;
			width: 40px;
			padding: 0;
		}

		.brand-name,
		.nav-label,
		.upload-text,
		.account-meta,
		.sidebar :global(.account-chevron) {
			display: none;
		}

		.sidebar :global(.upload-btn) {
			justify-content: center;
			width: 40px;
			padding: 0;
		}

		.account-section {
			flex-direction: row;
			justify-content: center;
			width: 100%;
		}

		.account-trigger {
			justify-content: center;
			width: 40px;
			min-height: 40px;
			padding: 0;
		}
	}

	@media (max-width: 599px) {
		.sidebar {
			display: none;
		}

		.panel-wrap {
			padding-bottom: calc(64px + env(safe-area-inset-bottom));
		}

		.panel-strip {
			padding-inline: 14px;
		}

		.panel-body {
			padding: 10px 14px 24px;
		}
	}
</style>
