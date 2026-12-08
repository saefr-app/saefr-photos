<script lang="ts">
	import IconChevronRight from '@tabler/icons-svelte/icons/chevron-right';
	import IconMoon from '@tabler/icons-svelte/icons/moon';
	import IconPhoto from '@tabler/icons-svelte/icons/photo';
	import IconSelector from '@tabler/icons-svelte/icons/selector';
	import IconSettings from '@tabler/icons-svelte/icons/settings';
	import IconSun from '@tabler/icons-svelte/icons/sun';
	import IconTrash from '@tabler/icons-svelte/icons/trash';
	import IconUpload from '@tabler/icons-svelte/icons/upload';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import type { Snippet } from 'svelte';
	import { Avatar, AvatarFallback } from '#lib/components/ui/avatar';
	import { Button } from '#lib/components/ui/button';
	import { Separator } from '#lib/components/ui/separator';
	import * as Sidebar from '#lib/components/ui/sidebar';
	import { cn } from '#lib/utils';
	import saefrLogo from '#lib/assets/saefr-logo.png';
	import { session } from '#lib/session';
	import { theme } from '#lib/theme';
	import { trash } from '#lib/trash/trash.svelte';
	import { upload } from '#lib/upload/upload.svelte';
	import AccountPopover from './AccountPopover.svelte';
	import UploadPanel from './upload/UploadPanel.svelte';
	import ViewOptionsMenu from './ViewOptionsMenu.svelte';

	type NavKey = 'photos' | 'trash' | 'settings';

	type ShellProps = {
		title?: string;
		stripTitle?: string;
		pageTitle?: string;
		pageSubtitle?: string;
		breadcrumbTrail?: readonly string[];
		active?: NavKey;
		showLayoutToggle?: boolean;
		showGroupBy?: boolean;
		scrubberActive?: boolean;
		mainEl?: HTMLElement | null;
		onscroll?: (mainEl: HTMLElement) => void;
		pageActions?: Snippet;
		overlay?: Snippet;
		children: Snippet;
	};

	const libraryNav = [
		{ key: 'photos', label: 'Photos', href: '/photos', icon: IconPhoto },
		{ key: 'trash', label: 'Trash', href: '/trash', icon: IconTrash }
	] as const;

	const systemNav = [
		{ key: 'settings', label: 'Settings', href: '/settings/account', icon: IconSettings }
	] as const;

	let {
		title = 'Photos',
		stripTitle,
		pageTitle,
		pageSubtitle,
		breadcrumbTrail,
		active = 'photos',
		showLayoutToggle = false,
		showGroupBy = false,
		scrubberActive = false,
		mainEl = $bindable<HTMLElement | null>(null),
		onscroll,
		pageActions,
		overlay,
		children
	}: ShellProps = $props();

	let accountOpen = $state(false);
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
	const crumbs = $derived(
		breadcrumbTrail && breadcrumbTrail.length > 0 ? breadcrumbTrail : [title]
	);
	const trashCount = $derived(
		trash.belongsToCurrentUser && trash.hasLoaded ? trash.items.length : 0
	);
	const uploadActive = $derived(upload.active && upload.total > 0);
	const uploadPercent = $derived(
		upload.total === 0 ? 0 : Math.round((upload.completed / upload.total) * 100)
	);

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
		if (restoreFocus) accountButton?.focus({ preventScroll: true });
	}

	function toggleAccount() {
		signOutError = '';
		accountOpen = !accountOpen;
	}

	function toggleQuickTheme() {
		theme.set(theme.resolved === 'dark' ? 'light' : 'dark');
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

<Sidebar.Provider class="h-dvh min-h-0 overflow-hidden bg-sidebar text-foreground">
	<Sidebar.Root variant="inset" collapsible="offcanvas" class="border-0">
		<Sidebar.Content class="flex h-full flex-col gap-0 overflow-hidden bg-transparent p-0">
			<aside
				class="sidebar flex h-full flex-col px-1.5 py-2.5"
				aria-label="Primary navigation"
			>
				<div class="brand-row mb-4">
					<div class="brand flex h-[52px] w-full items-center gap-2.5 rounded-xl border border-border bg-card px-2.5 text-foreground shadow-2xs select-none">
						<span class="inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-border bg-background" aria-hidden="true">
							<img class="brand-logo block h-4 w-5 object-contain" src={saefrLogo} alt="" width="20" height="16" />
						</span>
						<span class="min-w-0 flex-1">
							<span class="brand-name block truncate text-sm font-semibold leading-tight tracking-tight text-foreground">Saefr</span>
							<span class="block truncate text-xs leading-4 text-muted-foreground">Private library</span>
						</span>
					</div>
				</div>

				<nav class="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto pb-4" aria-label="Navigation sections">
					<div>
						<p class="mb-1.5 px-2.5 text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
							Library
						</p>
						<div class="flex flex-col gap-1">
							{#each libraryNav as item (item.key)}
								{@const Icon = item.icon}
								{@const isActive = currentNav === item.key}
								<a
									href={item.href}
									class={cn(
										'nav-link flex h-9 w-full items-center gap-2.5 rounded-[9px] border px-2.5 text-sm no-underline transition-colors focus-visible:outline-2 focus-visible:outline-ring',
										isActive
											? 'active border-border bg-card font-medium text-foreground shadow-2xs'
											: 'border-transparent text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
									)}
									aria-label={item.label}
									aria-current={isActive ? 'page' : undefined}
								>
									<span class="inline-flex size-5 shrink-0 items-center justify-center" aria-hidden="true">
										<Icon size={17} stroke={2} />
									</span>
									<span class="nav-label flex-1 truncate">{item.label}</span>
									{#if item.key === 'trash' && trashCount > 0}
										<span class="grid h-[18px] min-w-[18px] place-items-center rounded-[5px] border border-border bg-muted px-1 text-[11px] font-medium text-muted-foreground tabular-nums">
											{trashCount}
										</span>
									{/if}
								</a>
							{/each}
						</div>
					</div>

					<div>
						<p class="mb-1.5 px-2.5 text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
							System
						</p>
						<div class="flex flex-col gap-1">
							{#each systemNav as item (item.key)}
								{@const Icon = item.icon}
								{@const isActive = currentNav === item.key}
								<a
									href={item.href}
									class={cn(
										'nav-link flex h-9 w-full items-center gap-2.5 rounded-[9px] border px-2.5 text-sm no-underline transition-colors focus-visible:outline-2 focus-visible:outline-ring',
										isActive
											? 'active border-border bg-card font-medium text-foreground shadow-2xs'
											: 'border-transparent text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
									)}
									aria-label={item.label}
									aria-current={isActive ? 'page' : undefined}
								>
									<span class="inline-flex size-5 shrink-0 items-center justify-center" aria-hidden="true">
										<Icon size={17} stroke={2} />
									</span>
									<span class="nav-label flex-1 truncate">{item.label}</span>
								</a>
							{/each}
						</div>
					</div>
				</nav>

				<div class="sidebar-footer flex shrink-0 flex-col pt-2">
					<Button
						type="button"
						class="upload-btn relative h-9 w-full justify-center gap-2 overflow-hidden rounded-[10px] bg-primary text-primary-foreground shadow-2xs hover:bg-primary/90"
						aria-label={uploadActive ? `Uploading ${upload.completed} of ${upload.total}` : 'Upload'}
						disabled={!assetsAvailable}
						title={assetsAvailable ? undefined : 'Uploads are unavailable for this account'}
						onclick={openPicker}
					>
						<span class="inline-flex size-4 shrink-0 items-center justify-center" aria-hidden="true">
							<IconUpload size={16} stroke={2} />
						</span>
						<span class="upload-text truncate text-sm font-medium">
							{uploadActive ? `Uploading ${upload.completed}/${upload.total}` : 'Upload'}
						</span>
						{#if uploadActive}
							<span class="upload-progress" aria-hidden="true">
								<span style:width={`${uploadPercent}%`}></span>
							</span>
						{/if}
					</Button>

					<Separator class="my-3 bg-sidebar-border" />

					<div class="account-section relative flex flex-col">
						<button
							bind:this={accountButton}
							type="button"
							class={cn(
								'account-trigger flex min-h-[52px] w-full items-center gap-2.5 rounded-xl border border-border bg-card px-2.5 py-1.5 text-left text-foreground shadow-2xs transition-colors hover:bg-accent/60 focus-visible:outline-2 focus-visible:outline-ring',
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
								<strong class="account-name truncate text-sm font-semibold leading-tight text-foreground">
									{user?.username ?? 'Account'}
								</strong>
								<span class="account-role truncate text-xs leading-tight text-muted-foreground">
									{roleLabel}
								</span>
							</span>
							<IconSelector
								size={15}
								stroke={1.75}
								class="account-chevron shrink-0 text-muted-foreground"
								aria-hidden="true"
							/>
						</button>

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
		</Sidebar.Content>
	</Sidebar.Root>

	<Sidebar.Inset
		bind:ref={mainEl}
		class={cn(
			'panel-inset min-h-0 overflow-y-auto overscroll-contain',
			scrubberActive && 'scrubber-active'
		)}
		onscroll={onMainScroll}
	>
		<header class="panel-strip sticky top-0 z-20 flex h-13 shrink-0 items-center gap-2.5 border-b border-border bg-background pr-4 pl-3.5">
			<Sidebar.Trigger
				class="size-7 shrink-0 rounded-[7px] text-muted-foreground hover:bg-muted hover:text-foreground"
				aria-label="Toggle navigation"
			/>
			<span aria-hidden="true" class="h-4 w-px shrink-0 bg-border"></span>
			<nav aria-label="Breadcrumb" class="min-w-0">
				<ol class="m-0 flex list-none items-center gap-1.5 p-0 text-[13.5px]">
					<li class="hidden text-muted-foreground sm:block">Saefr</li>
					<li aria-hidden="true" class="hidden text-muted-foreground/60 sm:block">
						<IconChevronRight size={14} stroke={1.75} />
					</li>
					{#each crumbs as crumb, idx (idx)}
						{#if idx < crumbs.length - 1}
							<li class="truncate text-muted-foreground">{crumb}</li>
							<li aria-hidden="true" class="text-muted-foreground/60">
								<IconChevronRight size={14} stroke={1.75} />
							</li>
						{:else}
							<li aria-current="page" class="truncate font-medium text-foreground">
								{crumb}
							</li>
						{/if}
					{/each}
				</ol>
			</nav>

			<div class="strip-actions ms-auto flex shrink-0 items-center gap-2">
				<span class="inline-flex h-7 items-center rounded-full border border-border bg-muted px-2.5 text-xs font-medium text-foreground">
					<span class="strip-title max-w-44 truncate">{displayStripTitle}</span>
				</span>
				<Button
					type="button"
					variant="outline"
					size="icon-sm"
					class="size-8 rounded-[9px] border-border bg-background text-muted-foreground hover:bg-accent hover:text-foreground"
					aria-label={theme.resolved === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
					onclick={toggleQuickTheme}
				>
					{#if theme.resolved === 'dark'}
						<IconSun size={16} stroke={1.75} aria-hidden="true" />
					{:else}
						<IconMoon size={16} stroke={1.75} aria-hidden="true" />
					{/if}
				</Button>
				{#if showLayoutToggle}
					<ViewOptionsMenu {showGroupBy} />
				{/if}
			</div>
		</header>

		{#if overlay}
			<div class="panel-overlay pointer-events-none sticky top-13 right-0 z-15 h-0 overflow-visible">
				<div class="relative h-[calc(100dvh-76px)] w-full">
					{@render overlay()}
				</div>
			</div>
		{/if}

		<div class="panel-body px-6 pt-5 pb-10">
			{#if pageTitle || pageActions}
				<div class="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
					{#if pageTitle}
						<div class="min-w-0">
							<h1 class="m-0 text-2xl leading-8 font-medium tracking-[-0.02em] text-foreground">
								{pageTitle}
							</h1>
							{#if pageSubtitle}
								<p class="mt-0.5 mb-0 text-[13.5px] text-muted-foreground">
									{pageSubtitle}
								</p>
							{/if}
						</div>
					{/if}
					{#if pageActions}
						<div class="flex flex-wrap items-center gap-2">
							{@render pageActions()}
						</div>
					{/if}
				</div>
			{/if}

			{@render children()}
		</div>
	</Sidebar.Inset>

	<input
		bind:this={fileInput}
		type="file"
		accept="image/jpeg,image/png,image/webp"
		multiple
		hidden
		onchange={onFilesPicked}
	/>
	<UploadPanel />
</Sidebar.Provider>

<style>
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

	:global(.panel-inset) {
		scroll-padding-top: 52px;
	}

	@media (min-width: 768px) {
		:global(.panel-inset.scrubber-active) {
			scrollbar-width: none;
			-ms-overflow-style: none;
		}

		:global(.panel-inset.scrubber-active::-webkit-scrollbar) {
			display: none;
		}

		:global(.panel-inset.scrubber-active) .panel-body {
			padding-right: 52px;
		}
	}

	@media (max-width: 767px) {
		.panel-overlay {
			display: none;
		}
	}

	@media (max-width: 639px) {
		.panel-body {
			padding: 16px 14px 28px;
		}
	}
</style>
