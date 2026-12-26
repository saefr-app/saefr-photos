<script lang="ts">
	import IconPhoto from '@tabler/icons-svelte/icons/photo';
	import IconSelector from '@tabler/icons-svelte/icons/selector';
	import IconSettings2 from '@tabler/icons-svelte/icons/settings-2';
	import IconTrash from '@tabler/icons-svelte/icons/trash';
	import IconUpload from '@tabler/icons-svelte/icons/upload';
	import IconUser from '@tabler/icons-svelte/icons/user';
	import IconUserShield from '@tabler/icons-svelte/icons/user-shield';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import type { Component, Snippet } from 'svelte';
	import { DEMO_MODE } from '#lib/demo/flag';
	import { Avatar, AvatarFallback } from '#lib/components/ui/avatar';
	import { Button } from '#lib/components/ui/button';
	import { Separator } from '#lib/components/ui/separator';
	import * as Sidebar from '#lib/components/ui/sidebar';
	import { cn } from '#lib/utils';
	import { session } from '#lib/session';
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
		active?: NavKey;
		showLayoutToggle?: boolean;
		showGroupBy?: boolean;
		scrubberActive?: boolean;
		mainEl?: HTMLElement | null;
		onscroll?: (mainEl: HTMLElement) => void;
		pageActions?: Snippet;
		overlay?: Snippet;
		stripTitlePrefix?: Snippet;
		selectionBar?: Snippet;
		children: Snippet;
	};

	const libraryNav = [
		{ key: 'photos', label: 'Photos', href: '/photos', icon: IconPhoto },
		{ key: 'trash', label: 'Trash', href: '/trash', icon: IconTrash }
	] as const;

	const systemNav = [
		{ key: 'settings', label: 'Settings', href: '/settings/account', icon: IconSettings2 }
	] as const;

	let {
		title = 'Photos',
		stripTitle,
		pageTitle,
		pageSubtitle,
		active = 'photos',
		showLayoutToggle = false,
		showGroupBy = false,
		scrubberActive = false,
		mainEl = $bindable<HTMLElement | null>(null),
		onscroll,
		pageActions,
		overlay,
		stripTitlePrefix,
		selectionBar,
		children
	}: ShellProps = $props();

	// Demo-only chrome (dynamically imported so production builds drop it):
	// the sidebar card and the mobile pill. Both stay hidden during
	// `?heroCapture=1` captures so screenshots show the exact product UI.
	// Plain consts (not $derived) so production minification folds the pill
	// label away entirely when DEMO_MODE is false.
	const isHeroCapture = page.url.searchParams.get('heroCapture') === '1';
	const showDemoChrome = DEMO_MODE && !isHeroCapture;
	const demoPillLabel = showDemoChrome ? 'Demo' : '';

	let DemoSidebarCard = $state<Component | null>(null);

	$effect(() => {
		if (!showDemoChrome || DemoSidebarCard) return;
		void import('#lib/demo/DemoSidebarCard.svelte').then((m) => {
			DemoSidebarCard = m.default as Component;
		});
	});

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
				class="sidebar flex h-full flex-col px-2.5 py-2.5"
				aria-label="Primary navigation"
			>
				<div class="brand-row">
					<div class="brand flex h-10 w-full items-center bg-transparent px-2.5 text-xl tracking-tight text-foreground select-none">
						<span class="brand-name truncate">
							<strong class="font-semibold">Saefr</strong>
							<span class="font-normal">Photos</span>
						</span>
					</div>
				</div>

				<Separator class="my-2.5 bg-sidebar-border" />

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
										'nav-link flex h-10 w-full items-center gap-2.5 rounded-[10px] px-3 text-sm no-underline transition-colors focus-visible:outline-2 focus-visible:outline-ring',
										isActive
											? 'active bg-(--nav-active-bg) font-semibold text-foreground'
											: 'font-medium text-sidebar-foreground/90 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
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
										'nav-link flex h-10 w-full items-center gap-2.5 rounded-[10px] px-3 text-sm no-underline transition-colors focus-visible:outline-2 focus-visible:outline-ring',
										isActive
											? 'active bg-(--nav-active-bg) font-semibold text-foreground'
											: 'font-medium text-sidebar-foreground/90 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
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
					{#if showDemoChrome && DemoSidebarCard}
						<DemoSidebarCard />
					{/if}
					<Button
						type="button"
						class="upload-btn relative h-[42px] w-full justify-center gap-2 overflow-hidden rounded-[10px] border-0 bg-(--upload-bg) text-(--upload-fg) transition-colors hover:bg-(--upload-hover-bg) hover:text-(--upload-fg) active:translate-y-0"
						aria-label={uploadActive ? `Uploading ${upload.completed} of ${upload.total}` : 'Upload'}
						disabled={!assetsAvailable}
						title={assetsAvailable ? undefined : 'Uploads are unavailable for this account'}
						onclick={openPicker}
					>
						<span class="inline-flex size-4 shrink-0 items-center justify-center" aria-hidden="true">
							<IconUpload size={16} stroke={2} />
						</span>
						<span class="upload-text truncate text-sm font-semibold">
							{uploadActive ? `Uploading ${upload.completed}/${upload.total}` : 'Upload'}
						</span>
						{#if uploadActive}
							<span class="upload-progress" aria-hidden="true">
								<span style:width={`${uploadPercent}%`}></span>
							</span>
						{/if}
					</Button>

					<Separator class="my-2.5 bg-sidebar-border" />

					<div class="account-section relative flex flex-col">
						<button
							bind:this={accountButton}
							type="button"
							class={cn(
								'account-trigger flex min-h-[54px] w-full items-center gap-3 rounded-[10px] bg-[#ffffff] px-3 py-2.5 text-left text-[#171717] transition-colors hover:bg-[#f7f7f6] focus-visible:outline-2 focus-visible:outline-ring dark:bg-[#38393a] dark:text-[#f2f2f2] dark:hover:bg-[#424344]',
								accountOpen && 'open'
							)}
							aria-label="Account"
							aria-controls="account-menu"
							aria-expanded={accountOpen}
							onclick={toggleAccount}
						>
							<Avatar class="size-9 shrink-0">
								<AvatarFallback class="bg-[#f0f0ef] text-[#303030] dark:bg-[#292a2b] dark:text-[#eeeeee]">
									{#if user?.role === 'admin'}
										<IconUserShield size={18} stroke={1.75} aria-hidden="true" />
									{:else}
										<IconUser size={18} stroke={1.75} aria-hidden="true" />
									{/if}
								</AvatarFallback>
							</Avatar>
							<span class="account-meta grid min-w-0 flex-1 gap-0.5">
								<strong class="account-name truncate text-sm font-medium leading-tight text-[#171717] dark:text-[#f2f2f2]">
									{user?.username ?? 'Account'}
								</strong>
								<span class="account-role truncate text-xs leading-tight text-[#777777] dark:text-[#a5a5a5]">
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
		<header
			class={cn(
				'panel-strip sticky top-0 z-30 flex h-[42px] shrink-0 items-center justify-between gap-3 pr-4 pl-6',
				displayStripTitle
					? 'bg-background'
					: 'pointer-events-none bg-transparent'
			)}
		>
			<div class="strip-title-group flex min-w-0 items-center gap-2">
				<Sidebar.Trigger
					class="pointer-events-auto size-7 shrink-0 rounded-[7px] text-muted-foreground hover:bg-accent hover:text-foreground lg:hidden"
					aria-label="Open navigation"
				/>
				{#if demoPillLabel}
					<span
						class="inline-flex shrink-0 items-center rounded-full border border-border bg-muted/60 px-2 py-0.5 text-[11px] font-medium text-muted-foreground lg:hidden"
					>
						{demoPillLabel}
					</span>
				{/if}
				{#if stripTitlePrefix && displayStripTitle}
					<div class="pointer-events-auto flex min-w-0 items-center">
						{@render stripTitlePrefix()}
					</div>
				{:else}
					<span class="strip-title min-w-0 truncate text-[15px] font-medium text-foreground">
						{displayStripTitle}
					</span>
				{/if}
			</div>
			{#if selectionBar}
				<div class="strip-actions pointer-events-auto relative flex shrink-0 items-center gap-1.5">
					{@render selectionBar()}
				</div>
			{:else if showLayoutToggle}
				<div class="strip-actions pointer-events-auto relative flex shrink-0 items-center gap-1.5">
					<ViewOptionsMenu {showGroupBy} />
				</div>
			{/if}
		</header>

		{#if overlay}
			<div class="panel-overlay pointer-events-none sticky top-[42px] right-0 z-15 h-0 overflow-visible">
				<div class="relative h-[calc(100dvh-66px)] w-full">
					{@render overlay()}
				</div>
			</div>
		{/if}

		<div class="panel-body px-6 pt-0 pb-9">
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
		background: color-mix(in oklab, var(--upload-fg) 28%, transparent);
	}

	.upload-progress > span {
		display: block;
		height: 100%;
		background: var(--upload-fg);
		transition: width 150ms var(--ease-out);
	}

	:global(.panel-inset) {
		scroll-padding-top: 42px;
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
		.panel-strip {
			padding-inline: 14px 10px;
		}

		.panel-body {
			padding: 4px 14px 28px;
		}
	}
</style>
