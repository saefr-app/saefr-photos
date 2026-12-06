<script lang="ts">
	import { ChevronRight } from '@lucide/svelte';
	import { page } from '$app/state';
	import GalleryShell from '#lib/components/GalleryShell.svelte';
	import { session } from '#lib/session';

	let { children } = $props();

	const sections = $derived([
		{ label: 'Account', href: '/settings/account', description: 'Identity and sign-out' },
		{ label: 'Appearance', href: '/settings/appearance', description: 'Light, dark, or system' },
		{ label: 'Security', href: '/settings/security', description: 'Password and access' },
		{ label: 'Sessions', href: '/settings/sessions', description: 'Active sign-ins' },
		...(session.isAdmin
			? [{ label: 'Administration', href: '/settings/users', description: 'Manage users' }]
			: [])
	]);

	const path = $derived(page.url.pathname);

	function isActive(href: string): boolean {
		return path === href || path.startsWith(`${href}/`);
	}
</script>

<svelte:head><title>Settings · Saefr Photos</title></svelte:head>

<GalleryShell title="Settings" active="settings">
	<div class="settings-layout">
		<nav class="settings-nav" aria-label="Settings sections">
			<p class="eyebrow">Settings</p>
			{#each sections as section}
				<a
					href={section.href}
					class="settings-link"
					class:active={isActive(section.href)}
					aria-current={isActive(section.href) ? 'page' : undefined}
				>
					<span>{section.label}</span>
					<ChevronRight size={16} aria-hidden="true" />
					<small>{section.description}</small>
				</a>
			{/each}
		</nav>
		<div class="settings-main">
			{@render children()}
		</div>
	</div>
</GalleryShell>

<style>
	.settings-layout { display: grid; grid-template-columns: 200px minmax(0, 680px); gap: 72px; max-width: 1080px; }
	.settings-nav { display: flex; flex-direction: column; gap: 4px; }
	.eyebrow { margin: 0 0 12px; color: var(--color-text-muted); font-family: var(--font-family); font-size: var(--text-eyebrow); font-weight: var(--font-semibold); line-height: 16px; letter-spacing: 1.5px; text-transform: uppercase; }
	.settings-link { position: relative; display: grid; grid-template-columns: 1fr auto; gap: 2px 8px; min-height: 48px; padding: 8px 0; color: var(--color-text-secondary); text-decoration: none; }
	.settings-link span { font-family: var(--font-family); font-size: 15px; font-weight: var(--font-medium); line-height: 23px; letter-spacing: 0; }
	.settings-link:hover, .settings-link:focus-visible, .settings-link.active { color: var(--color-text-primary); }
	.settings-link.active span { font-weight: var(--font-semibold); }
	.settings-link small { grid-column: 1 / -1; color: var(--color-text-muted); font-size: var(--text-metadata); font-weight: var(--font-regular); line-height: 18px; letter-spacing: 0.1px; }
	.settings-link.active small { color: var(--color-text-secondary); }
	.settings-main { min-width: 0; }
	/*
	 * The shell sidebar expands to 216px at 900px. Keeping the two-column
	 * settings grid there left only a 356px content column, so stack the
	 * section nav until the shell has room for both columns (1104px+).
	 */
	@media (max-width: 1103px) {
		.settings-layout { display: block; }
		.settings-nav { flex-flow: row wrap; gap: 0 20px; margin-bottom: 28px; }
		.settings-nav .eyebrow { width: 100%; margin-bottom: 4px; }
		.settings-link { display: flex; align-items: center; min-height: 44px; padding: 10px 0; }
		.settings-link small, .settings-link :global(svg) { display: none; }
	}
	@media (max-width: 599px) {
		.settings-nav { flex-direction: column; gap: 4px; margin-bottom: 24px; }
		.settings-nav .eyebrow { display: none; }
		.settings-link { display: grid; grid-template-columns: 1fr auto; min-height: 58px; padding: 12px 0; }
		.settings-link span { color: var(--color-text-primary); font-size: 15px; }
		.settings-link small { display: block; color: var(--color-text-secondary); font-size: 12px; }
		.settings-link :global(svg) { display: block; grid-row: 1 / span 2; grid-column: 2; align-self: center; }
		.settings-main { padding-top: 4px; }
	}
</style>
