<script lang="ts">
	import { onMount, tick } from 'svelte';
	import IconDots from '@tabler/icons-svelte/icons/dots';
	import IconLoader from '@tabler/icons-svelte/icons/loader';
	import IconPlus from '@tabler/icons-svelte/icons/plus';
	import IconRefresh from '@tabler/icons-svelte/icons/refresh';
	import IconUser from '@tabler/icons-svelte/icons/user';
	import IconUserShield from '@tabler/icons-svelte/icons/user-shield';
	import { Avatar, AvatarFallback } from '#lib/components/ui/avatar';
	import { Badge } from '#lib/components/ui/badge';
	import { Button } from '#lib/components/ui/button';
	import * as Dialog from '#lib/components/ui/dialog';
	import * as DropdownMenu from '#lib/components/ui/dropdown-menu';
	import { Separator } from '#lib/components/ui/separator';
	import * as Tooltip from '#lib/components/ui/tooltip';
	import {
		ApiRequestError,
		createUser,
		DEFAULT_USERS_LIMIT,
		disableUser,
		listUsers,
		type AdminUser,
		type ApiError
	} from '#lib/api';
	import {
		confirmationFailureMessage,
		createUserError,
		disableUserError,
		validateAddUser,
		validateDisablePassword,
		type AddUserErrors
	} from '#lib/admin/users';
	import { session } from '#lib/session';
	import '../settings.css';

	type LoadState = 'loading' | 'ready' | 'error' | 'restricted';

	const EMPTY_ADD_ERRORS: AddUserErrors = {
		username: '',
		initialPassword: '',
		currentPassword: ''
	};

	let loadState = $state<LoadState>('loading');
	let users = $state<AdminUser[]>([]);
	let loadError = $state('');
	let restrictedMessage = $state(
		'Only administrators can view and manage user accounts.'
	);
	let hasMore = $state(false);
	let nextOffset = $state(0);
	let loadingMore = $state(false);
	let loadMoreError = $state('');
	let notice = $state('');
	let noticeIsError = $state(false);
	let noticeScope = $state<'top' | 'row'>('top');
	let noticeUserId = $state<string | null>(null);

	// Add-user dialog
	let addOpen = $state(false);
	let adding = $state(false);
	let addButton = $state<HTMLElement | null>(null);
	let addUsername = $state('');
	let addInitialPassword = $state('');
	let addCurrentPassword = $state('');
	let addErrors = $state<AddUserErrors>({ ...EMPTY_ADD_ERRORS });
	let addFormError = $state('');

	// Disable dialog
	let disableTarget = $state<AdminUser | null>(null);
	let disableOpen = $state(false);
	let disabling = $state(false);
	let disablePassword = $state('');
	let disableFieldError = $state('');
	let disableFormError = $state('');
	let disableTrigger = $state<HTMLElement | null>(null);

	const menuButtons = new Map<string, HTMLElement>();

	const canManage = $derived(session.isAdmin && loadState !== 'restricted');
	const visibleUsers = $derived(session.isAdmin ? users : []);

	function apiErrorOf(error: unknown): ApiError {
		if (error instanceof ApiRequestError) return error.api;
		return {
			status: 0,
			message: 'Something went wrong. Try again in a moment.',
			kind: 'network'
		};
	}

	function roleLabel(role: AdminUser['role']): string {
		return role === 'admin' ? 'Administrator' : 'User';
	}

	function showNotice(
		text: string,
		options: { error?: boolean; scope?: 'top' | 'row'; userId?: string | null } = {}
	): void {
		notice = text;
		noticeIsError = options.error ?? false;
		noticeScope = options.scope ?? 'top';
		noticeUserId = options.userId ?? null;
	}

	function enterRestricted(message: string): void {
		users = [];
		restrictedMessage = message;
		loadState = 'restricted';
		notice = '';
		noticeIsError = false;
		noticeScope = 'top';
		noticeUserId = null;
	}

	async function loadFirst(): Promise<void> {
		loadState = 'loading';
		loadError = '';
		loadMoreError = '';
		try {
			const page = await listUsers({
				limit: DEFAULT_USERS_LIMIT,
				offset: 0
			});
			users = page;
			nextOffset = page.length;
			hasMore = page.length === DEFAULT_USERS_LIMIT;
			loadState = 'ready';
		} catch (error) {
			const api = apiErrorOf(error);
			if (api.status === 401) {
				session.expire();
				return;
			}
			if (api.status === 403) {
				enterRestricted('Your account cannot manage users right now.');
				return;
			}
			loadError = api.message;
			loadState = 'error';
		}
	}

	async function loadMore(): Promise<void> {
		if (loadingMore || !hasMore) return;
		loadingMore = true;
		loadMoreError = '';
		try {
			const page = await listUsers({
				limit: DEFAULT_USERS_LIMIT,
				offset: nextOffset
			});
			const seen = new Set(users.map((user) => user.id));
			users = [...users, ...page.filter((user) => !seen.has(user.id))];
			nextOffset += page.length;
			hasMore = page.length === DEFAULT_USERS_LIMIT;
		} catch (error) {
			const api = apiErrorOf(error);
			if (api.status === 401) {
				session.expire();
				return;
			}
			if (api.status === 403) {
				enterRestricted('Your account cannot manage users right now.');
				return;
			}
			loadMoreError = api.message;
		} finally {
			loadingMore = false;
		}
	}

	onMount(() => {
		if (!session.isAdmin) {
			enterRestricted(
				'Only administrators can view and manage user accounts.'
			);
			return;
		}
		void loadFirst();
	});

	function resetAddForm(): void {
		addUsername = '';
		addInitialPassword = '';
		addCurrentPassword = '';
		addErrors = { ...EMPTY_ADD_ERRORS };
		addFormError = '';
	}

	function openAddDialog(): void {
		resetAddForm();
		addOpen = true;
	}

	function closeAddDialog(): void {
		if (adding) return;
		addOpen = false;
		resetAddForm();
		addButton?.focus();
	}

	async function submitAdd(event: SubmitEvent): Promise<void> {
		event.preventDefault();
		addFormError = '';
		addErrors = validateAddUser(
			addUsername,
			addInitialPassword,
			addCurrentPassword
		);
		if (
			addErrors.username ||
			addErrors.initialPassword ||
			addErrors.currentPassword
		)
			return;

		adding = true;
		try {
			await createUser(
				addUsername.trim(),
				addInitialPassword,
				addCurrentPassword
			);
			addOpen = false;
			resetAddForm();
			showNotice('User created. They must choose a new password at first sign-in.', {
				scope: 'top'
			});
			await loadFirst();
			await tick();
			addButton?.focus();
		} catch (error) {
			const api = apiErrorOf(error);
			if (api.status === 401) {
				const message = confirmationFailureMessage(await session.probeSession());
				if (message === null) return;
				addErrors = { ...addErrors, currentPassword: message };
				return;
			}
			if (api.status === 403) {
				addOpen = false;
				resetAddForm();
				enterRestricted('Your account cannot create users.');
				return;
			}
			if (api.status === 409) {
				addErrors = { ...addErrors, username: createUserError(api) };
				return;
			}
			addFormError = createUserError(api);
		} finally {
			adding = false;
		}
	}

	function requestDisable(user: AdminUser): void {
		disableTrigger = menuButtons.get(user.id) ?? null;
		disablePassword = '';
		disableFieldError = '';
		disableFormError = '';
		disableTarget = user;
		disableOpen = true;
	}

	function resetDisableDialog(): void {
		disableOpen = false;
		disableTarget = null;
		disablePassword = '';
		disableFieldError = '';
		disableFormError = '';
	}

	function closeDisableDialog(): void {
		if (disabling) return;
		resetDisableDialog();
		disableTrigger?.focus();
	}

	async function submitDisable(event: SubmitEvent): Promise<void> {
		event.preventDefault();
		const target = disableTarget;
		if (!target) return;

		disableFormError = '';
		disableFieldError = validateDisablePassword(disablePassword);
		if (disableFieldError) return;

		disabling = true;
		try {
			await disableUser(target.id, disablePassword);
			const targetId = target.id;
			users = users.map((user) =>
				user.id === targetId ? { ...user, status: 'disabled' } : user
			);
			resetDisableDialog();
			showNotice(`${target.username} was disabled. Active sessions were signed out.`, {
				scope: 'row',
				userId: targetId
			});
			await tick();
			document.getElementById(`user-row-${targetId}`)?.focus();
		} catch (error) {
			const api = apiErrorOf(error);
			if (api.status === 401) {
				const message = confirmationFailureMessage(await session.probeSession());
				if (message === null) return;
				disableFieldError = message;
				return;
			}
			if (api.status === 403) {
				resetDisableDialog();
				enterRestricted('Your account cannot disable users.');
				return;
			}
			if (api.status === 404) {
				resetDisableDialog();
				showNotice('That account no longer exists. The list has been refreshed.', {
					error: true,
					scope: 'top'
				});
				await loadFirst();
				return;
			}
			disableFormError = disableUserError(api);
		} finally {
			disabling = false;
		}
	}

	function trackMenuButton(node: HTMLElement, id: string) {
		menuButtons.set(id, node);
		return {
			destroy() {
				menuButtons.delete(id);
			}
		};
	}
</script>

<svelte:head><title>Administration · Saefr</title></svelte:head>

<Tooltip.Provider delayDuration={300}>
	<section class="settings-page">
		<div class="flex flex-wrap items-start justify-between gap-4">
			<div class="page-heading">
				<h1>Users</h1>
				<p>Create and manage user accounts for this library.</p>
			</div>
			{#if canManage}
				<Button
					bind:ref={addButton}
					class="gap-2 border-0 bg-(--upload-bg) text-(--upload-fg) transition-colors hover:bg-(--upload-hover-bg)"
					type="button"
					onclick={openAddDialog}
				>
					<IconPlus size={16} stroke={1.75} aria-hidden="true" />
					<span>Add user</span>
				</Button>
			{/if}
		</div>

		{#if notice && noticeScope === 'top'}
			<p
				class:error={noticeIsError}
				class="status-copy"
				role={noticeIsError ? 'alert' : 'status'}
			>
				{notice}
			</p>
		{/if}

		<div class="settings-section !mt-6">
			{#if !session.isAdmin || loadState === 'restricted'}
				<div class="grid max-w-prose justify-items-start gap-2" role="status">
					<h2 class="m-0 text-base font-semibold text-foreground">Administrator access required</h2>
					<p class="m-0 text-sm text-muted-foreground">{restrictedMessage}</p>
					<Button variant="outline" href="/settings/account" class="mt-2">
						Go to Account
					</Button>
				</div>
			{:else if loadState === 'loading'}
				<p class="sr-only" role="status">Loading users…</p>
				<div class="m-0 list-none overflow-hidden rounded-xl bg-muted/45 p-0 dark:bg-card" aria-hidden="true">
					{#each [0, 1, 2, 3] as row (row)}
						{#if row > 0}
							<div class="px-4">
								<Separator class="bg-(--hairline)" />
							</div>
						{/if}
						<div class="flex min-h-14 items-center gap-3 px-4 py-2">
							<span class="size-8 animate-pulse rounded-full bg-muted"></span>
							<span class="grid flex-1 gap-1.5">
								<span class="h-2.5 w-3/5 animate-pulse rounded-xs bg-muted"></span>
								<span class="h-2.5 w-1/3 animate-pulse rounded-xs bg-muted"></span>
							</span>
						</div>
					{/each}
				</div>
			{:else if loadState === 'error'}
				<div class="grid justify-items-start gap-3 text-sm text-destructive" role="alert">
					<p class="m-0">{loadError}</p>
					<Button variant="outline" size="sm" class="gap-2" type="button" onclick={loadFirst}>
						<IconRefresh size={16} stroke={1.75} aria-hidden="true" />
						<span>Try again</span>
					</Button>
				</div>
			{:else if visibleUsers.length === 0}
				<p class="m-0 text-sm text-muted-foreground">No user accounts to show.</p>
			{:else}
				<div class="overflow-hidden rounded-xl bg-muted/45 dark:bg-card">
					<ul class="m-0 list-none p-0">
						{#each visibleUsers as user, i (user.id)}
							{#if i > 0}
								<div class="px-4">
									<Separator class="bg-(--hairline)" />
								</div>
							{/if}
							<li
								class="user-row focus-visible:rounded-md focus-visible:outline-2 focus-visible:outline-ring"
								class:opacity-55={user.status === 'disabled'}
							id={`user-row-${user.id}`}
							tabindex="-1"
						>
							<Avatar class="size-8">
								<AvatarFallback class="bg-muted text-foreground">
									{#if user.role === 'admin'}
										<IconUserShield size={16} stroke={1.75} aria-hidden="true" />
									{:else}
										<IconUser size={16} stroke={1.75} aria-hidden="true" />
									{/if}
								</AvatarFallback>
							</Avatar>
							<div class="grid min-w-0 gap-0.5">
								<div class="min-w-0">
									<Tooltip.Root>
										<Tooltip.Trigger>
											{#snippet child({ props })}
												<strong
													{...props}
													class="block max-w-full truncate text-sm font-medium text-foreground"
												>
													{user.username}
												</strong>
											{/snippet}
										</Tooltip.Trigger>
										<Tooltip.Content side="top">{user.username}</Tooltip.Content>
									</Tooltip.Root>
								</div>
								<div class="flex items-center gap-2 text-xs text-muted-foreground">
									<span>{roleLabel(user.role)}</span>
									{#if user.status === 'disabled'}
										<Badge variant="secondary">Disabled</Badge>
									{/if}
								</div>
							</div>
							{#if user.status === 'active'}
								<DropdownMenu.Root>
									<DropdownMenu.Trigger>
										{#snippet child({ props })}
											<Button
												{...props}
												variant="ghost"
												size="icon"
												class="size-8 text-muted-foreground hover:text-foreground"
												aria-label={`Actions for ${user.username}`}
											>
												<span use:trackMenuButton={user.id} class="inline-flex">
													<IconDots size={16} stroke={1.75} aria-hidden="true" />
												</span>
											</Button>
										{/snippet}
									</DropdownMenu.Trigger>
									<DropdownMenu.Content align="end">
										<DropdownMenu.Item
											variant="destructive"
											onclick={() => requestDisable(user)}
										>
											Disable account
										</DropdownMenu.Item>
									</DropdownMenu.Content>
								</DropdownMenu.Root>
							{/if}
							{#if notice && noticeScope === 'row' && noticeUserId === user.id}
								<p
									class:error={noticeIsError}
									class="status-copy col-span-full m-0 mb-1 pl-11 break-words"
									role={noticeIsError ? 'alert' : 'status'}
								>
									{notice}
								</p>
							{/if}
						</li>
					{/each}
				</ul>
				</div>

				{#if loadMoreError}
					<div class="mt-5 flex flex-wrap items-center gap-3 text-sm text-destructive" role="alert">
						<p class="m-0">{loadMoreError}</p>
						<Button variant="outline" size="sm" class="gap-2" type="button" onclick={loadMore}>
							<IconRefresh size={16} stroke={1.75} aria-hidden="true" />
							<span>Try again</span>
						</Button>
					</div>
				{/if}

				{#if hasMore}
					<div class="mt-5">
						<Button
							variant="outline"
							type="button"
							onclick={loadMore}
							disabled={loadingMore}
							class="gap-2"
						>
							{#if loadingMore}
								<IconLoader class="size-4 animate-spin" stroke={1.75} aria-hidden="true" />
								<span>Loading…</span>
							{:else}
								<span>Load more</span>
							{/if}
						</Button>
					</div>
				{/if}
			{/if}
		</div>
	</section>
</Tooltip.Provider>

<Dialog.Root
	bind:open={addOpen}
	onOpenChange={(next) => {
		if (!next) closeAddDialog();
	}}
>
	<Dialog.Content class="max-w-md" showCloseButton={false}>
		<Dialog.Header>
			<Dialog.Title>Add user</Dialog.Title>
			<Dialog.Description>
				Creates a new user account. They will need to choose a new password the first
				time they sign in.
			</Dialog.Description>
		</Dialog.Header>
		<form
			class="grid gap-4"
			onsubmit={(event) => void submitAdd(event)}
			novalidate
		>
			<div class="grid gap-1.5">
				<label class="text-sm font-medium text-foreground" for="add-username">Username</label>
				<input
					id="add-username"
					class="h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring aria-invalid:border-destructive"
					name="username"
					type="text"
					autocomplete="off"
					bind:value={addUsername}
					aria-invalid={Boolean(addErrors.username)}
					aria-describedby={addErrors.username ? 'add-username-error' : undefined}
				/>
				{#if addErrors.username}
					<p class="m-0 text-xs text-destructive" id="add-username-error">{addErrors.username}</p>
				{/if}
			</div>

			<div class="grid gap-1.5">
				<label class="text-sm font-medium text-foreground" for="add-initial-password">Initial password</label>
				<input
					id="add-initial-password"
					class="h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring aria-invalid:border-destructive"
					name="initialPassword"
					type="password"
					autocomplete="new-password"
					bind:value={addInitialPassword}
					aria-invalid={Boolean(addErrors.initialPassword)}
					aria-describedby={addErrors.initialPassword
						? 'add-initial-error'
						: 'add-initial-hint'}
				/>
				{#if addErrors.initialPassword}
					<p class="m-0 text-xs text-destructive" id="add-initial-error">{addErrors.initialPassword}</p>
				{:else}
					<p class="m-0 text-xs text-muted-foreground" id="add-initial-hint">Use 15 to 128 characters.</p>
				{/if}
			</div>

			<div class="grid gap-1.5">
				<label class="text-sm font-medium text-foreground" for="add-current-password">Your current password</label>
				<input
					id="add-current-password"
					class="h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring aria-invalid:border-destructive"
					name="currentPassword"
					type="password"
					autocomplete="current-password"
					bind:value={addCurrentPassword}
					aria-invalid={Boolean(addErrors.currentPassword)}
					aria-describedby={addErrors.currentPassword
						? 'add-current-error'
						: 'add-current-hint'}
				/>
				{#if addErrors.currentPassword}
					<p class="m-0 text-xs text-destructive" id="add-current-error">{addErrors.currentPassword}</p>
				{:else}
					<p class="m-0 text-xs text-muted-foreground" id="add-current-hint">Required to confirm this change.</p>
				{/if}
			</div>

			{#if addFormError}
				<p class="m-0 text-xs text-destructive" role="alert">{addFormError}</p>
			{/if}

			<Dialog.Footer>
				<Button
					variant="outline"
					type="button"
					onclick={closeAddDialog}
					disabled={adding}
				>
					Cancel
				</Button>
				<Button type="submit" disabled={adding}>
					{adding ? 'Adding…' : 'Add user'}
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>

<Dialog.Root
	bind:open={disableOpen}
	onOpenChange={(next) => {
		if (!next) closeDisableDialog();
	}}
>
	<Dialog.Content class="max-w-md" showCloseButton={false}>
		<Dialog.Header>
			<Dialog.Title>Disable {disableTarget?.username ?? 'user'}?</Dialog.Title>
			<Dialog.Description>
				They will no longer be able to sign in and will be signed out on all devices.
				Their account stays in this list.
			</Dialog.Description>
		</Dialog.Header>
		<form
			class="grid gap-4"
			onsubmit={(event) => void submitDisable(event)}
			novalidate
		>
			<div class="grid gap-1.5">
				<label class="text-sm font-medium text-foreground" for="disable-current-password">Your current password</label>
				<input
					id="disable-current-password"
					class="h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring aria-invalid:border-destructive"
					name="currentPassword"
					type="password"
					autocomplete="current-password"
					bind:value={disablePassword}
					aria-invalid={Boolean(disableFieldError)}
					aria-describedby={disableFieldError
						? 'disable-current-error'
						: 'disable-current-hint'}
				/>
				{#if disableFieldError}
					<p class="m-0 text-xs text-destructive" id="disable-current-error">{disableFieldError}</p>
				{:else}
					<p class="m-0 text-xs text-muted-foreground" id="disable-current-hint">Required to confirm this change.</p>
				{/if}
			</div>

			{#if disableFormError}
				<p class="m-0 text-xs text-destructive" role="alert">{disableFormError}</p>
			{/if}

			<Dialog.Footer>
				<Button
					variant="outline"
					type="button"
					onclick={closeDisableDialog}
					disabled={disabling}
				>
					Cancel
				</Button>
				<Button variant="destructive" type="submit" disabled={disabling}>
					{disabling ? 'Disabling…' : 'Disable account'}
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>

<style>
	.user-row {
		display: grid;
		grid-template-columns: 32px minmax(0, 1fr) auto;
		align-items: center;
		gap: 12px;
		min-height: 56px;
		padding: 10px 16px;
		transition: background-color 100ms var(--ease-out);
	}

	.user-row:hover {
		background: var(--hover);
	}
</style>
