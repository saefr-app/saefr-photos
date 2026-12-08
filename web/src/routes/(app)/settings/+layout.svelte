<script lang="ts">
	import { page } from '$app/state';
	import { Button } from '#lib/components/ui/button';
	import { Separator } from '#lib/components/ui/separator';
	import { cn } from '#lib/utils';
	import GalleryShell from '#lib/components/GalleryShell.svelte';
	import { session } from '#lib/session';

	let { children } = $props();

	const primarySections = [
		{ label: 'Account', href: '/settings/account' },
		{ label: 'Appearance', href: '/settings/appearance' },
		{ label: 'Security', href: '/settings/security' }
	] as const;

	const path = $derived(page.url.pathname);

	function isActive(href: string): boolean {
		return path === href || path.startsWith(`${href}/`);
	}
</script>

<svelte:head><title>Settings · Saefr</title></svelte:head>

<GalleryShell title="Settings" active="settings">
	<div class="settings-layout">
		<nav class="settings-nav" aria-label="Settings sections">
			{#each primarySections as section (section.href)}
				{@const active = isActive(section.href)}
				<Button
					href={section.href}
					variant="ghost"
					class={cn(
						'settings-link h-9 w-full justify-start rounded-[9px] border-0 px-3 text-sm transition-colors',
						active
							? 'active bg-(--nav-active-bg) font-medium text-foreground hover:bg-(--nav-active-bg)'
							: 'font-normal text-muted-foreground hover:bg-accent hover:text-foreground'
					)}
					aria-current={active ? 'page' : undefined}
				>
					{section.label}
				</Button>
			{/each}

			{#if session.isAdmin}
				<Separator class="nav-divider my-2" />
				{@const adminActive = isActive('/settings/users')}
				<Button
					href="/settings/users"
					variant="ghost"
					class={cn(
						'settings-link h-9 w-full justify-start rounded-[9px] border-0 px-3 text-sm transition-colors',
						adminActive
							? 'active bg-(--nav-active-bg) font-medium text-foreground hover:bg-(--nav-active-bg)'
							: 'font-normal text-muted-foreground hover:bg-accent hover:text-foreground'
					)}
					aria-current={adminActive ? 'page' : undefined}
				>
					Administration
				</Button>
			{/if}
		</nav>
		<div class="settings-main max-w-2xl min-w-0">
			{@render children()}
		</div>
	</div>
</GalleryShell>

<style>
	.settings-layout {
		display: grid;
		grid-template-columns: 180px minmax(0, 42rem);
		justify-content: center;
		gap: 44px;
		width: 100%;
		max-width: calc(180px + 44px + 42rem);
		margin-inline: auto;
		padding: 16px 0 24px;
	}

	.settings-nav {
		display: flex;
		flex-direction: column;
		gap: 2px;
		align-self: start;
	}

	@media (max-width: 899px) {
		.settings-layout {
			display: block;
			max-width: 42rem;
			padding: 4px 0 16px;
		}

		.settings-nav {
			flex-flow: row wrap;
			align-items: center;
			gap: 4px;
			margin-bottom: 24px;
		}

		.settings-nav :global(.settings-link) {
			width: auto;
		}

		.settings-nav :global(.nav-divider) {
			width: 1px;
			height: 20px;
			margin: 0 6px;
		}
	}
</style>
