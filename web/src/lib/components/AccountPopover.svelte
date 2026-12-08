<script lang="ts">
	import IconLogout from '@tabler/icons-svelte/icons/logout';
	import IconSettings from '@tabler/icons-svelte/icons/settings';
	import IconTool from '@tabler/icons-svelte/icons/tool';
	import IconUser from '@tabler/icons-svelte/icons/user';
	import IconUserShield from '@tabler/icons-svelte/icons/user-shield';
	import { tick } from 'svelte';
	import { Avatar, AvatarFallback } from '#lib/components/ui/avatar';
	import { Button } from '#lib/components/ui/button';
	import * as Popover from '#lib/components/ui/popover';
	import { Separator } from '#lib/components/ui/separator';
	import { trapTab } from '#lib/utils';

	type AccountPopoverProps = {
		open: boolean;
		anchorEl: HTMLElement | null;
		user: { username: string; role: string } | null;
		isAdmin: boolean;
		signingOut: boolean;
		signOutError: string;
		placement?: 'sidebar' | 'mobile';
		onsignout: () => void;
		onclose: (restoreFocus?: boolean) => void;
	};

	let {
		open,
		anchorEl,
		user,
		isAdmin,
		signingOut,
		signOutError,
		placement = 'sidebar',
		onsignout,
		onclose
	}: AccountPopoverProps = $props();

	let popoverEl = $state<HTMLElement | null>(null);
	let firstActionEl = $state<HTMLElement | null>(null);

	const roleLabel = $derived(user?.role === 'admin' ? 'Administrator' : 'User');

	$effect(() => {
		if (!open) return;
		void tick().then(() => {
			firstActionEl?.focus({ preventScroll: true });
		});
	});

	function onWindowClick(event: MouseEvent) {
		if (!open) return;
		const target = event.target;
		if (!(target instanceof Node)) return;
		if (popoverEl?.contains(target) || anchorEl?.contains(target)) return;
		onclose(false);
	}

	function onWindowKeydown(event: KeyboardEvent) {
		if (!open) return;
		if (event.key === 'Escape') {
			event.preventDefault();
			event.stopPropagation();
			onclose(true);
			return;
		}
		trapTab(event, popoverEl);
	}
</script>

<svelte:window onclick={onWindowClick} onkeydown={onWindowKeydown} />

{#if open}
	<Popover.Root
		{open}
		onOpenChange={(next) => {
			if (!next) onclose(false);
		}}
	>
		<Popover.Content
			forceMount
			bind:ref={popoverEl}
			id="account-menu"
			customAnchor={anchorEl}
			side="top"
			align={placement === 'mobile' ? 'end' : 'start'}
			sideOffset={8}
			onOpenAutoFocus={(event) => {
				event.preventDefault();
				firstActionEl?.focus({ preventScroll: true });
			}}
			onCloseAutoFocus={(event) => {
				event.preventDefault();
			}}
			onInteractOutside={(event) => {
				const target = event.target;
				if (target instanceof Node && anchorEl?.contains(target)) {
					event.preventDefault();
					return;
				}
				onclose(false);
			}}
			onEscapeKeydown={(event) => {
				event.preventDefault();
				onclose(true);
			}}
			class="w-56 gap-0 rounded-xl border border-[#d8d8d8] bg-[#ffffff] p-1.5 text-[#171717] shadow-lg dark:border-[#3b3b3b] dark:bg-[#272727] dark:text-[#f2f2f2]"
			role="dialog"
			aria-modal="false"
			aria-label="Account"
		>
			<div class="flex items-center gap-2.5 px-2 py-1.5">
				<Avatar class="size-8 shrink-0">
					<AvatarFallback class="avatar bg-[#f0f0ef] text-[#303030] dark:bg-[#292a2b] dark:text-[#eeeeee]">
						{#if user?.role === 'admin'}
							<IconUserShield size={16} stroke={1.75} aria-hidden="true" />
						{:else}
							<IconUser size={16} stroke={1.75} aria-hidden="true" />
						{/if}
					</AvatarFallback>
				</Avatar>
				<div class="min-w-0 flex-1">
					<p class="username truncate text-sm font-medium leading-tight text-[#171717] dark:text-[#f2f2f2]">
						{user?.username ?? 'Account'}
					</p>
					<p class="role truncate text-xs leading-tight text-[#777777] dark:text-[#a5a5a5]">
						{roleLabel}
					</p>
				</div>
			</div>

			<Separator class="my-1 bg-[#e3e3e3] dark:bg-[#414141]" />

			<div class="flex flex-col gap-0.5">
				<Button
					bind:ref={firstActionEl}
					href="/settings/account"
					variant="ghost"
					size="sm"
					class="h-8 w-full justify-start gap-2 px-2 font-normal text-[#171717] hover:bg-[#f2f2f1] dark:text-[#f2f2f2] dark:hover:bg-[#363636]"
					onclick={() => onclose(false)}
				>
					<IconSettings size={16} stroke={1.75} class="text-[#777777] dark:text-[#a5a5a5]" aria-hidden="true" />
					<span>Account settings</span>
				</Button>
				{#if isAdmin}
					<Button
						href="/settings/users"
						variant="ghost"
						size="sm"
						class="h-8 w-full justify-start gap-2 px-2 font-normal text-[#171717] hover:bg-[#f2f2f1] dark:text-[#f2f2f2] dark:hover:bg-[#363636]"
						onclick={() => onclose(false)}
					>
						<IconTool size={16} stroke={1.75} class="text-[#777777] dark:text-[#a5a5a5]" aria-hidden="true" />
						<span>Administration</span>
					</Button>
				{/if}
			</div>

			<Separator class="my-1 bg-[#e3e3e3] dark:bg-[#414141]" />

			<Button
				type="button"
				variant="ghost"
				size="sm"
				class="sign-out h-8 w-full justify-start gap-2 px-2 font-medium text-[#c93b3b] hover:bg-[#c93b3b]/10 hover:text-[#b42c2c] dark:text-[#f07167] dark:hover:bg-[#f07167]/12 dark:hover:text-[#ff857c]"
				onclick={onsignout}
				disabled={signingOut}
			>
				<IconLogout size={16} stroke={1.75} aria-hidden="true" />
				<span>{signingOut ? 'Signing out…' : 'Sign out'}</span>
			</Button>

			{#if signOutError}
				<p class="px-2 py-1 text-xs leading-snug text-destructive" role="alert">
					{signOutError}
				</p>
			{/if}
		</Popover.Content>
	</Popover.Root>
{/if}
