<script lang="ts">
	import { theme, type ThemePreference } from '#lib/theme';
	import '../settings.css';

	type ThemeOption = {
		value: ThemePreference;
		label: string;
	};

	const options: ThemeOption[] = [
		{ value: 'auto', label: 'Auto' },
		{ value: 'light', label: 'Light' },
		{ value: 'dark', label: 'Dark' }
	];

	const resolvedLabel = $derived(theme.resolved === 'dark' ? 'Dark' : 'Light');
</script>

<svelte:head><title>Appearance · Saefr</title></svelte:head>

{#snippet previewScene(sceneTheme: 'light' | 'dark')}
	<span class="preview-window" data-theme={sceneTheme}>
		<span class="preview-sidebar">
			<span class="preview-brand"></span>
			<span class="preview-nav active"></span>
			<span class="preview-nav"></span>
			<span class="preview-nav"></span>
		</span>
		<span class="preview-panel">
			<span class="preview-strip">
				<span class="preview-strip-bar"></span>
			</span>
			<span class="preview-grid">
				<span></span><span></span><span></span>
				<span></span><span></span><span></span>
			</span>
		</span>
	</span>
{/snippet}

<section class="settings-page">
	<div class="page-heading">
		<h1>Appearance</h1>
		<p>Choose how Saefr looks on this device.</p>
	</div>

	<section class="settings-section">
		<h2>Theme</h2>
		<fieldset class="theme-grid">
			<legend class="sr-only">Theme</legend>
			{#each options as option (option.value)}
				{@const selected = theme.preference === option.value}
				<label class="theme-tile" class:selected>
					<input
						type="radio"
						name="theme"
						value={option.value}
						checked={selected}
						onchange={() => theme.set(option.value)}
					/>
					<span class="preview-frame" aria-hidden="true">
						<span class="preview-canvas">
							{#if option.value === 'auto'}
								<span class="preview-half left">{@render previewScene('light')}</span>
								<span class="preview-half right">{@render previewScene('dark')}</span>
								<span class="preview-seam"></span>
							{:else}
								{@render previewScene(option.value)}
							{/if}
						</span>
					</span>
					<span class="tile-meta">
						<strong class="tile-label">{option.label}</strong>
						{#if option.value === 'auto'}
							<span class="tile-sub">(currently {resolvedLabel})</span>
						{/if}
					</span>
				</label>
			{/each}
		</fieldset>

		<p class="hint saved-note">Saved on this device.</p>
	</section>
</section>

<style>
	.theme-grid {
		display: flex;
		flex-wrap: wrap;
		gap: 16px;
		margin: 0;
		padding: 0;
		border: 0;
	}

	.theme-tile {
		position: relative;
		display: inline-flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 8px;
		cursor: pointer;
	}

	.theme-tile input {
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

	.preview-frame {
		display: block;
		width: 148px;
		height: 92px;
		padding: 2px;
		border: 2px solid var(--border-strong);
		border-radius: var(--r-lg);
		background: transparent;
		transition: border-color 100ms var(--ease-out);
	}

	.theme-tile:hover .preview-frame {
		border-color: var(--text-3);
	}

	.theme-tile.selected .preview-frame {
		border-color: var(--accent);
	}

	.theme-tile:has(input:focus-visible) .preview-frame {
		outline: 2px solid var(--accent-fg);
		outline-offset: 2px;
	}

	.preview-canvas {
		position: relative;
		display: block;
		width: 100%;
		height: 100%;
		overflow: hidden;
		border-radius: var(--r-md);
		border: 1px solid var(--border);
	}

	.preview-half {
		position: absolute;
		inset: 0;
	}

	.preview-half.left {
		clip-path: inset(0 50% 0 0);
	}

	.preview-half.right {
		clip-path: inset(0 0 0 50%);
	}

	.preview-seam {
		position: absolute;
		top: 0;
		bottom: 0;
		left: 50%;
		width: 1px;
		background: var(--border-strong);
	}

	.preview-window {
		display: grid;
		grid-template-columns: 32px minmax(0, 1fr);
		gap: 5px;
		width: 100%;
		height: 100%;
		padding: 6px;
		background: var(--bg-window);
	}

	.preview-sidebar {
		display: flex;
		flex-direction: column;
		gap: 4px;
		padding-top: 2px;
	}

	.preview-brand {
		display: block;
		width: 18px;
		height: 4px;
		margin-bottom: 3px;
		border-radius: var(--r-xs);
		background: var(--text-3);
	}

	.preview-nav {
		display: block;
		width: 100%;
		height: 6px;
		border-radius: var(--r-xs);
		background: var(--border-strong);
	}

	.preview-nav.active {
		background: var(--nav-active-bg);
	}

	.preview-panel {
		display: flex;
		flex-direction: column;
		gap: 4px;
		padding: 5px;
		border: 1px solid var(--border);
		border-radius: var(--r-xs);
		background: var(--bg-panel);
		overflow: hidden;
	}

	.preview-strip {
		display: flex;
		align-items: center;
		height: 6px;
	}

	.preview-strip-bar {
		display: block;
		width: 28px;
		height: 3px;
		border-radius: var(--r-xs);
		background: var(--text-3);
	}

	.preview-grid {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 3px;
		flex: 1 1 auto;
	}

	.preview-grid span {
		display: block;
		border-radius: var(--r-xs);
		background: var(--bg-raised);
	}

	.tile-meta {
		display: inline-flex;
		align-items: baseline;
		gap: 5px;
	}

	.tile-label {
		color: var(--text);
		font-size: 14px;
		font-weight: var(--font-medium);
		line-height: 20px;
	}

	.tile-sub {
		color: var(--text-3);
		font-size: 12px;
		line-height: 16px;
	}

	.saved-note {
		margin-top: 12px;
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

	@supports (corner-shape: squircle) {
		.preview-frame,
		.preview-canvas {
			corner-shape: squircle;
		}
	}
</style>
