<script lang="ts">
	import { onMount, tick } from 'svelte';
	import {
		LoaderCircle,
		MoreHorizontal,
		Plus,
		RefreshCw
	} from '@lucide/svelte';
	import {
		ApiRequestError,
		createUser,
		DEFAULT_USERS_LIMIT,
		disableUser,
		listUsers,
		type AdminUser,
		type ApiError
	} from '#lib/api';
	import { trapTab } from '#lib/a11y/focus';
	import {
		confirmationFailureMessage,
		createUserError,
		disableUserError,
		validateAddUser,
		validateDisablePassword,
		type AddUserErrors
	} from '#lib/admin/users';
	import WarmTooltip from '#lib/components/svelte-bits/WarmTooltip.svelte';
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
	// Top notices sit under the page heading; row notices sit in the affected
	// row so feedback stays visible with a long, scrolled user list.
	let noticeScope = $state<'top' | 'row'>('top');
	let noticeUserId = $state<string | null>(null);

	// Add-user dialog
	let addOpen = $state(false);
	let adding = $state(false);
	let addButton = $state<HTMLButtonElement | null>(null);
	let addDialog = $state<HTMLDivElement | null>(null);
	let addUsername = $state('');
	let addInitialPassword = $state('');
	let addCurrentPassword = $state('');
	let addErrors = $state<AddUserErrors>({ ...EMPTY_ADD_ERRORS });
	let addFormError = $state('');

	// Disable dialog
	let disableTarget = $state<AdminUser | null>(null);
	let disabling = $state(false);
	let disablePassword = $state('');
	let disableFieldError = $state('');
	let disableFormError = $state('');
	let disableDialog = $state<HTMLDivElement | null>(null);
	let disableTrigger = $state<HTMLButtonElement | null>(null);

	// Row overflow menus
	let openMenuId = $state<string | null>(null);
	const menuButtons = new Map<string, HTMLButtonElement>();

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

	function userInitial(username: string): string {
		return (username.trim().slice(0, 1) || 'U').toUpperCase();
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
		openMenuId = null;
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
		openMenuId = null;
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

	$effect(() => {
		if (!addOpen) return;
		void tick().then(() => {
			addDialog?.querySelector<HTMLInputElement>('input')?.focus();
		});
	});

	$effect(() => {
		if (!disableTarget) return;
		void tick().then(() => {
			disableDialog?.querySelector<HTMLInputElement>('input')?.focus();
		});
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
				// A wrong confirmation password also answers 401 without ending the
				// session, so only sign out when the follow-up check agrees.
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

	function toggleMenu(user: AdminUser, button: HTMLButtonElement): void {
		if (openMenuId === user.id) {
			openMenuId = null;
			button.focus();
			return;
		}
		menuButtons.set(user.id, button);
		openMenuId = user.id;
		void tick().then(() => {
			document
				.getElementById(`user-menu-${user.id}`)
				?.querySelector<HTMLElement>('[role="menuitem"]')
				?.focus();
		});
	}

	function closeMenu(restoreFocus = false): void {
		const id = openMenuId;
		openMenuId = null;
		if (restoreFocus && id) menuButtons.get(id)?.focus();
	}

	function onMenuKeydown(event: KeyboardEvent, user: AdminUser): void {
		if (event.key === 'Escape') {
			event.preventDefault();
			event.stopPropagation();
			closeMenu(true);
			return;
		}
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			event.preventDefault();
			document
				.getElementById(`user-menu-${user.id}`)
				?.querySelector<HTMLElement>('[role="menuitem"]')
				?.focus();
		}
	}

	function requestDisable(user: AdminUser): void {
		disableTrigger = menuButtons.get(user.id) ?? null;
		openMenuId = null;
		disablePassword = '';
		disableFieldError = '';
		disableFormError = '';
		disableTarget = user;
	}

	function resetDisableDialog(): void {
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
			// The row's Actions trigger is removed once the account is disabled,
			// so focus the updated row itself rather than the vanished button.
			await tick();
			document.getElementById(`user-row-${targetId}`)?.focus();
		} catch (error) {
			const api = apiErrorOf(error);
			if (api.status === 401) {
				// Keep the dialog open when the session is still valid; only an
				// ended session should reach the guard's redirect.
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

	function onWindowKeydown(event: KeyboardEvent): void {
		if (event.key !== 'Escape') return;
		if (disableTarget) {
			event.preventDefault();
			closeDisableDialog();
			return;
		}
		if (addOpen) {
			event.preventDefault();
			closeAddDialog();
			return;
		}
		if (openMenuId) {
			event.preventDefault();
			closeMenu(true);
		}
	}

	function onWindowClick(event: MouseEvent): void {
		if (!openMenuId) return;
		const target = event.target;
		if (target instanceof Element && target.closest('[data-menu-root]')) return;
		closeMenu();
	}
</script>

<svelte:window onkeydown={onWindowKeydown} onclick={onWindowClick} />

<svelte:head><title>Administration · Saefr</title></svelte:head>

<section class="settings-page">
	<div class="page-head">
		<div class="page-heading">
			<h1>Users</h1>
			<p>Create and manage user accounts for this library.</p>
		</div>
		{#if canManage}
			<button
				bind:this={addButton}
				class="btn btn-secondary"
				type="button"
				onclick={openAddDialog}
			>
				<Plus size={16} strokeWidth={1.5} aria-hidden="true" />
				<span>Add user</span>
			</button>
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

	<div class="settings-section">
		{#if !session.isAdmin}
			<div class="restricted" role="status">
				<h2>Administrator access required</h2>
				<p>{restrictedMessage}</p>
				<a class="btn btn-secondary" href="/settings/account">Go to Account</a>
			</div>
		{:else if loadState === 'restricted'}
			<div class="restricted" role="status">
				<h2>Administrator access required</h2>
				<p>{restrictedMessage}</p>
				<a class="btn btn-secondary" href="/settings/account">Go to Account</a>
			</div>
		{:else if loadState === 'loading'}
			<p class="sr-only" role="status">Loading users…</p>
			<div class="user-list skeleton" aria-hidden="true">
				{#each [0, 1, 2, 3] as row (row)}
					<div class="user-row">
						<span class="avatar-skeleton"></span>
						<span class="copy-skeleton">
							<span class="line wide"></span>
							<span class="line"></span>
						</span>
					</div>
				{/each}
			</div>
		{:else if loadState === 'error'}
			<div class="state error" role="alert">
				<p>{loadError}</p>
				<button class="btn btn-secondary btn-compact" type="button" onclick={loadFirst}>
					<RefreshCw size={16} strokeWidth={1.5} aria-hidden="true" />
					<span>Try again</span>
				</button>
			</div>
		{:else}
			{#if visibleUsers.length === 0}
				<p class="empty">No user accounts to show.</p>
			{:else}
				<ul class="user-list">
					{#each visibleUsers as user (user.id)}
						<li class="user-row" id={`user-row-${user.id}`} tabindex="-1">
							<span class="user-avatar" aria-hidden="true">
								{userInitial(user.username)}
							</span>
							<div class="user-copy">
								<div class="name-tooltip">
									<WarmTooltip content={user.username} side="top">
										<strong class="user-name">{user.username}</strong>
									</WarmTooltip>
								</div>
								<div class="meta">
									<span>{roleLabel(user.role)}</span>
									{#if user.status === 'disabled'}
										<span class="settings-badge">Disabled</span>
									{/if}
								</div>
							</div>
							{#if user.status === 'active'}
								<div
									class="row-actions"
									data-menu-root
									onfocusout={(event) => {
										const next = event.relatedTarget;
										if (
											openMenuId === user.id &&
											(!(next instanceof Node) || !event.currentTarget.contains(next))
										)
											closeMenu();
									}}
								>
									<button
										class="btn btn-secondary btn-compact row-menu-btn"
										type="button"
										aria-label={`Actions for ${user.username}`}
										aria-haspopup="menu"
										aria-expanded={openMenuId === user.id}
										aria-controls={`user-menu-${user.id}`}
										onclick={(event) => toggleMenu(user, event.currentTarget)}
									>
										<MoreHorizontal size={16} strokeWidth={1.5} aria-hidden="true" />
									</button>
									{#if openMenuId === user.id}
										<div
											id={`user-menu-${user.id}`}
											class="menu"
											role="menu"
											tabindex="-1"
											aria-label={`Actions for ${user.username}`}
											onkeydown={(event) => onMenuKeydown(event, user)}
										>
											<button
												class="menu-item"
												type="button"
												role="menuitem"
												onclick={() => requestDisable(user)}
											>
												Disable account
											</button>
										</div>
									{/if}
								</div>
							{/if}
							{#if notice && noticeScope === 'row' && noticeUserId === user.id}
								<p
									class:error={noticeIsError}
									class="status-copy row-notice"
									role={noticeIsError ? 'alert' : 'status'}
								>
									{notice}
								</p>
							{/if}
						</li>
					{/each}
				</ul>

				{#if loadMoreError}
					<div class="more-error" role="alert">
						<p>{loadMoreError}</p>
						<button class="btn btn-secondary btn-compact" type="button" onclick={loadMore}>
							<RefreshCw size={16} strokeWidth={1.5} aria-hidden="true" />
							<span>Try again</span>
						</button>
					</div>
				{/if}

				{#if hasMore}
					<div class="more">
						<button
							class="btn btn-secondary"
							type="button"
							onclick={loadMore}
							disabled={loadingMore}
						>
							{#if loadingMore}
								<LoaderCircle class="spin" size={16} strokeWidth={1.5} aria-hidden="true" />
								<span>Loading…</span>
							{:else}
								<span>Load more</span>
							{/if}
						</button>
					</div>
				{/if}
			{/if}
		{/if}
	</div>
</section>

{#if addOpen}
	<div
		class="settings-dialog-backdrop"
		role="presentation"
		onclick={(event) => event.target === event.currentTarget && closeAddDialog()}
	>
		<div
			bind:this={addDialog}
			class="settings-dialog"
			role="dialog"
			tabindex="-1"
			aria-modal="true"
			aria-labelledby="add-user-title"
			aria-describedby="add-user-description"
			onkeydown={(event) => trapTab(event, addDialog)}
		>
			<h3 id="add-user-title">Add user</h3>
			<p id="add-user-description">
				Creates a new user account. They will need to choose a new password the
				first time they sign in.
			</p>
			<form
				class="settings-form"
				onsubmit={(event) => void submitAdd(event)}
				novalidate
			>
				<div class="field">
					<label for="add-username">Username</label>
					<input
						id="add-username"
						name="username"
						type="text"
						autocomplete="off"
						bind:value={addUsername}
						aria-invalid={Boolean(addErrors.username)}
						aria-describedby={addErrors.username ? 'add-username-error' : undefined}
					/>
					{#if addErrors.username}
						<p class="field-error" id="add-username-error">{addErrors.username}</p>
					{/if}
				</div>

				<div class="field">
					<label for="add-initial-password">Initial password</label>
					<input
						id="add-initial-password"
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
						<p class="field-error" id="add-initial-error">{addErrors.initialPassword}</p>
					{:else}
						<p class="hint" id="add-initial-hint">Use 15 to 128 characters.</p>
					{/if}
				</div>

				<div class="field">
					<label for="add-current-password">Your current password</label>
					<input
						id="add-current-password"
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
						<p class="field-error" id="add-current-error">{addErrors.currentPassword}</p>
					{:else}
						<p class="hint" id="add-current-hint">Required to confirm this change.</p>
					{/if}
				</div>

				{#if addFormError}
					<p class="form-error" role="alert">{addFormError}</p>
				{/if}

				<div class="settings-dialog-actions">
					<button
						class="btn btn-secondary"
						type="button"
						onclick={closeAddDialog}
						disabled={adding}
					>
						Cancel
					</button>
					<button class="btn btn-primary" type="submit" disabled={adding}>
						{adding ? 'Adding…' : 'Add user'}
					</button>
				</div>
			</form>
		</div>
	</div>
{/if}

{#if disableTarget}
	<div
		class="settings-dialog-backdrop"
		role="presentation"
		onclick={(event) => event.target === event.currentTarget && closeDisableDialog()}
	>
		<div
			bind:this={disableDialog}
			class="settings-dialog"
			role="dialog"
			tabindex="-1"
			aria-modal="true"
			aria-labelledby="disable-user-title"
			aria-describedby="disable-user-description"
			onkeydown={(event) => trapTab(event, disableDialog)}
		>
			<h3 id="disable-user-title">Disable {disableTarget.username}?</h3>
			<p id="disable-user-description">
				They will no longer be able to sign in and will be signed out on all
				devices. Their account stays in this list.
			</p>
			<form
				class="settings-form"
				onsubmit={(event) => void submitDisable(event)}
				novalidate
			>
				<div class="field">
					<label for="disable-current-password">Your current password</label>
					<input
						id="disable-current-password"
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
						<p class="field-error" id="disable-current-error">{disableFieldError}</p>
					{:else}
						<p class="hint" id="disable-current-hint">Required to confirm this change.</p>
					{/if}
				</div>

				{#if disableFormError}
					<p class="form-error" role="alert">{disableFormError}</p>
				{/if}

				<div class="settings-dialog-actions">
					<button
						class="btn btn-secondary"
						type="button"
						onclick={closeDisableDialog}
						disabled={disabling}
					>
						Cancel
					</button>
					<button class="btn btn-danger" type="submit" disabled={disabling}>
						{disabling ? 'Disabling…' : 'Disable account'}
					</button>
				</div>
			</form>
		</div>
	</div>
{/if}

<style>
	.page-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 20px;
	}

	.user-list {
		margin: 0;
		padding: 0;
		list-style: none;
		border-top: 1px solid var(--border);
	}

	.user-row {
		display: grid;
		grid-template-columns: 32px minmax(0, 1fr) auto;
		align-items: center;
		gap: 12px;
		min-height: 56px;
		padding: 8px 0;
		border-bottom: 1px solid var(--border);
		transition: background-color 100ms var(--ease-out);
	}

	.user-row:hover {
		background: var(--hover);
	}

	.user-row:focus {
		outline: 2px solid var(--accent-fg);
		outline-offset: 2px;
		border-radius: var(--r-md);
	}

	.user-avatar {
		display: grid;
		place-items: center;
		width: 32px;
		height: 32px;
		border-radius: var(--r-full);
		background: var(--accent-subtle);
		color: var(--accent-fg);
		font-size: 13px;
		font-weight: var(--font-semibold);
		line-height: 1;
	}

	.user-copy {
		display: grid;
		gap: 2px;
		min-width: 0;
	}

	.name-tooltip {
		min-width: 0;
	}

	.name-tooltip > :global(span) {
		display: inline-flex;
		max-width: 100%;
		min-width: 0;
	}

	.user-name {
		display: block;
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 14px;
		font-weight: var(--font-medium);
		line-height: 20px;
		color: var(--text);
	}

	.meta {
		display: flex;
		align-items: center;
		gap: 8px;
		color: var(--text-3);
		font-size: 13px;
		line-height: 18px;
	}

	.row-actions {
		position: relative;
	}

	.row-menu-btn {
		width: 32px;
		height: 32px;
		padding: 0;
		border-color: transparent;
		background: transparent;
		color: var(--text-2);
	}

	.row-menu-btn:hover,
	.row-menu-btn[aria-expanded='true'] {
		border-color: var(--border-strong);
		background: var(--bg-raised);
		color: var(--text);
		box-shadow: none;
	}

	.menu {
		position: absolute;
		z-index: 10;
		top: calc(100% + 4px);
		right: 0;
		min-width: 168px;
		padding: 4px;
		border: 1px solid var(--border);
		border-radius: var(--r-lg);
		background: var(--bg-popover);
		box-shadow: var(--shadow-popover);
	}

	.menu-item {
		display: flex;
		align-items: center;
		width: 100%;
		height: 36px;
		padding: 0 10px;
		border: 0;
		border-radius: var(--r-md);
		background: transparent;
		color: var(--text);
		font-family: var(--font-family);
		font-size: 14px;
		font-weight: var(--font-medium);
		text-align: left;
		cursor: pointer;
	}

	.menu-item:hover,
	.menu-item:focus-visible {
		background: var(--hover);
	}

	.menu-item:focus-visible {
		outline: 2px solid var(--accent-fg);
		outline-offset: -2px;
	}

	.more {
		margin-top: 20px;
	}

	.more-error {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px 16px;
		margin-top: 20px;
		color: var(--danger);
	}

	.more-error p {
		margin: 0;
		font-size: 13px;
		line-height: 18px;
	}

	.row-notice {
		grid-column: 1 / -1;
		margin: 0 0 4px;
		padding-left: 44px;
		overflow-wrap: anywhere;
	}

	.empty {
		margin: 0;
		color: var(--text-2);
		font-size: 14px;
	}

	.state {
		display: grid;
		justify-items: start;
		gap: 12px;
		color: var(--text-2);
	}

	.state p {
		margin: 0;
	}

	.state.error {
		color: var(--danger);
	}

	.restricted {
		display: grid;
		justify-items: start;
		gap: 8px;
		max-width: 60ch;
	}

	.restricted h2 {
		margin: 0;
		font-family: var(--font-family);
		font-size: 16px;
		font-weight: var(--font-semibold);
		line-height: 22px;
		color: var(--text);
	}

	.restricted p {
		margin: 0 0 4px;
		color: var(--text-2);
		font-size: 14px;
		line-height: 20px;
	}

	.skeleton .user-row {
		grid-template-columns: 32px minmax(0, 1fr);
	}

	.avatar-skeleton {
		width: 32px;
		height: 32px;
		border-radius: var(--r-full);
		background: var(--bg-raised);
		animation: pulse 1.4s ease-in-out infinite;
	}

	.copy-skeleton {
		display: grid;
		gap: 6px;
	}

	.line {
		display: block;
		width: 34%;
		height: 10px;
		border-radius: var(--r-xs);
		background: var(--bg-raised);
		animation: pulse 1.4s ease-in-out infinite;
	}

	.line.wide {
		width: 58%;
	}

	@keyframes pulse {
		50% {
			opacity: 0.45;
		}
	}

	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		margin: -1px;
		padding: 0;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
		border: 0;
	}

	:global(.spin) {
		animation: spin 900ms linear infinite;
	}

	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}

	@media (max-width: 599px) {
		.page-head {
			flex-direction: column;
			gap: 12px;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.avatar-skeleton,
		.line {
			animation: none;
		}

		:global(.spin) {
			animation: none;
		}
	}

	@supports (corner-shape: squircle) {
		.menu,
		.menu-item {
			corner-shape: squircle;
		}
	}
</style>
