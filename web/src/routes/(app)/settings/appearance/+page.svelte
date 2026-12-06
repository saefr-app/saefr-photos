<script lang="ts">
	import {
		Check,
		Monitor,
		Moon,
		RectangleHorizontal,
		Square,
		Sun
	} from '@lucide/svelte';
	import type { GalleryLayout } from '#lib/gallery/layout';
	import { layout } from '#lib/gallery/layout.svelte';
	import { theme, type ThemePreference } from '#lib/theme';

	type ThemeOption = {
		value: ThemePreference;
		label: string;
		description: string;
		icon: typeof Sun;
	};

	type LayoutOption = {
		value: GalleryLayout;
		label: string;
		description: string;
		icon: typeof Sun;
	};

	const options: ThemeOption[] = [
		{
			value: 'auto',
			label: 'Auto',
			description: 'Follow this device and update when its theme changes.',
			icon: Monitor
		},
		{
			value: 'light',
			label: 'Light',
			description: 'Always use the light palette.',
			icon: Sun
		},
		{
			value: 'dark',
			label: 'Dark',
			description: 'Always use the dark palette.',
			icon: Moon
		}
	];

	const layoutOptions: LayoutOption[] = [
		{
			value: 'justified',
			label: 'Aspect Ratio (Justified)',
			description: 'Preserves original photo proportions in balanced rows.',
			icon: RectangleHorizontal
		},
		{
			value: 'square',
			label: 'Square (1:1)',
			description: 'Uniform square grid tiles.',
			icon: Square
		}
	];

	const resolvedLabel = $derived(theme.resolved === 'dark' ? 'Dark' : 'Light');
	const layoutLabel = $derived(
		layout.preference === 'justified' ? 'Aspect Ratio (Justified)' : 'Square (1:1)'
	);
</script>

<svelte:head><title>Appearance · Saefr</title></svelte:head>

<section class="page">
	<div class="page-heading">
		<p class="eyebrow">Display</p>
		<h2>Appearance</h2>
		<p>
			Choose how Saefr looks in this browser. Your photos and their colours are
			never altered by the theme.
		</p>
	</div>

	<fieldset class="theme-options">
		<legend class="sr-only">Theme</legend>
		{#each options as option (option.value)}
			{@const Icon = option.icon}
			<label class="theme-option" class:selected={theme.preference === option.value}>
				<input
					type="radio"
					name="theme"
					value={option.value}
					checked={theme.preference === option.value}
					onchange={() => theme.set(option.value)}
				/>
				<span class="option-icon" aria-hidden="true"><Icon size={19} strokeWidth={1.8} /></span>
				<span class="option-copy">
					<strong>{option.label}</strong>
					<span>{option.description}</span>
				</span>
				<span class="option-check" aria-hidden="true">
					{#if theme.preference === option.value}<Check size={17} strokeWidth={2} />{/if}
				</span>
			</label>
		{/each}
	</fieldset>

	<p class="status" role="status" aria-live="polite">
		{#if theme.preference === 'auto'}
			Following your system preference — currently {resolvedLabel}.
		{:else}
			Always using the {resolvedLabel.toLowerCase()} theme.
		{/if}
	</p>
	<p class="hint">
		Your choice is saved in this browser. It is remembered after reloads and
		does not affect other devices.
	</p>

	<h3 class="group-title">Gallery layout</h3>
	<fieldset class="theme-options layout-options">
		<legend class="sr-only">Gallery layout</legend>
		{#each layoutOptions as option (option.value)}
			{@const Icon = option.icon}
			<label
				class="theme-option"
				class:selected={layout.preference === option.value}
			>
				<input
					type="radio"
					name="gallery-layout"
					value={option.value}
					checked={layout.preference === option.value}
					onchange={() => layout.set(option.value)}
				/>
				<span class="option-icon" aria-hidden="true"><Icon size={19} strokeWidth={1.8} /></span>
				<span class="option-copy">
					<strong>{option.label}</strong>
					<span>{option.description}</span>
				</span>
				<span class="option-check" aria-hidden="true">
					{#if layout.preference === option.value}<Check size={17} strokeWidth={2} />{/if}
				</span>
			</label>
		{/each}
	</fieldset>

	<p class="status" role="status" aria-live="polite">
		Photos and Trash use the {layoutLabel.toLowerCase()} layout.
	</p>
	<p class="hint">
		This gallery layout is saved in this browser and does not change your
		photos.
	</p>
</section>

<style>
	.page {
		max-width: 620px;
	}
	.page-heading h2 {
		margin: 0;
		font-family: var(--font-family);
		font-size: var(--text-section-title);
		font-weight: var(--font-semibold);
		line-height: 30px;
		letter-spacing: -0.5px;
	}
	.page-heading p:last-child {
		margin: 8px 0 0;
		color: var(--color-text-secondary);
		font-size: var(--text-body);
		font-weight: var(--font-regular);
		line-height: 25px;
		letter-spacing: 0;
	}
	.eyebrow {
		margin: 0 0 10px;
		color: var(--color-text-muted);
		font-family: var(--font-family);
		font-size: var(--text-eyebrow);
		font-weight: var(--font-semibold);
		line-height: 16px;
		letter-spacing: 1.5px;
		text-transform: uppercase;
	}

	.theme-options {
		display: grid;
		gap: 6px;
		margin: 36px 0 0;
		padding: 0;
		border: 0;
	}

	.group-title {
		margin: 36px 0 0;
		color: var(--color-text-muted);
		font-family: var(--font-family);
		font-size: var(--text-eyebrow);
		font-weight: var(--font-semibold);
		line-height: 16px;
		letter-spacing: 1.5px;
		text-transform: uppercase;
	}

	.group-title + .layout-options {
		margin-top: 16px;
	}
	.theme-option {
		position: relative;
		display: grid;
		grid-template-columns: 44px minmax(0, 1fr) 24px;
		align-items: center;
		gap: 14px;
		min-height: 72px;
		padding: 12px;
		border-radius: 12px;
		cursor: pointer;
	}
	.theme-option:hover,
	.theme-option.selected {
		background: var(--color-input);
	}
	.theme-option:has(input:focus-visible) {
		outline: 2px solid var(--color-focus);
		outline-offset: 2px;
	}
	.theme-option input {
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
	.option-icon {
		display: grid;
		place-items: center;
		width: 40px;
		height: 40px;
		border-radius: 12px;
		background: var(--color-elevated);
		color: var(--color-text-secondary);
	}
	.theme-option.selected .option-icon {
		color: var(--color-text-primary);
	}
	.option-copy {
		display: grid;
		gap: 4px;
		min-width: 0;
	}
	.option-copy strong {
		font-family: var(--font-family);
		font-size: var(--text-card-title);
		font-weight: var(--font-semibold);
		line-height: 23px;
		letter-spacing: -0.2px;
	}
	.option-copy span {
		color: var(--color-text-secondary);
		font-size: var(--text-supporting);
		font-weight: var(--font-regular);
		line-height: 20px;
		letter-spacing: 0;
	}
	.option-check {
		display: grid;
		place-items: center;
		width: 24px;
		height: 24px;
		color: var(--color-brand-highlight);
	}

	.status {
		margin: 28px 0 0;
		color: var(--color-text-secondary);
		font-size: var(--text-supporting);
		font-weight: var(--font-regular);
		line-height: 20px;
		letter-spacing: 0;
	}
	.hint {
		margin: 6px 0 0;
		color: var(--color-text-muted);
		font-size: var(--text-metadata);
		font-weight: var(--font-regular);
		line-height: 18px;
		letter-spacing: 0.1px;
	}

	@media (max-width: 599px) {
		.theme-option {
			grid-template-columns: 40px minmax(0, 1fr) 20px;
			gap: 12px;
			padding: 10px 8px;
		}
	}
</style>
