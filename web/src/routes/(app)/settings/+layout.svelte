<script lang="ts">
	import { page } from '$app/state';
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
				<a
					href={section.href}
					class="settings-link"
					class:active={isActive(section.href)}
					aria-current={isActive(section.href) ? 'page' : undefined}
				>
					{section.label}
				</a>
			{/each}

			{#if session.isAdmin}
				<div class="nav-divider" role="separator"></div>
				<a
					href="/settings/users"
					class="settings-link"
					class:active={isActive('/settings/users')}
					aria-current={isActive('/settings/users') ? 'page' : undefined}
				>
					Administration
				</a>
			{/if}
		</nav>
		<div class="settings-main">
			{@render children()}
		</div>
	</div>
</GalleryShell>

<style>
	.settings-layout {
		display: grid;
		grid-template-columns: 180px minmax(0, 720px);
		gap: 44px;
		padding: 12px 0 16px;
	}

	.settings-nav {
		display: flex;
		flex-direction: column;
		gap: 2px;
		align-self: start;
	}

	.settings-link {
		display: flex;
		align-items: center;
		height: 36px;
		padding: 0 12px;
		border-radius: var(--r-md);
		color: var(--text-2);
		font-family: var(--font-family);
		font-size: 14px;
		font-weight: var(--font-medium);
		line-height: 20px;
		text-decoration: none;
		transition:
			color 100ms var(--ease-out),
			background-color 100ms var(--ease-out);
	}

	.settings-link:hover {
		color: var(--text);
		background: var(--hover);
	}

	.settings-link.active,
	.settings-link[aria-current='page'] {
		color: var(--text);
		background: var(--active);
		font-weight: var(--font-semibold);
	}

	.settings-link:focus-visible {
		outline: 2px solid var(--accent-fg);
		outline-offset: 2px;
	}

	.nav-divider {
		height: 1px;
		margin: 8px 10px;
		background: var(--border);
	}

	.settings-main {
		min-width: 0;
		max-width: 720px;
	}

	@media (max-width: 899px) {
		.settings-layout {
			display: block;
			padding: 8px 4px 16px;
		}

		.settings-nav {
			flex-flow: row wrap;
			align-items: center;
			gap: 4px;
			margin-bottom: 24px;
		}

		.nav-divider {
			width: 1px;
			height: 20px;
			margin: 0 6px;
		}
	}

	@supports (corner-shape: squircle) {
		.settings-link {
			corner-shape: squircle;
		}
	}
</style>
