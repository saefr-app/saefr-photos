<script lang="ts">
	import { Toaster as Sonner, type ToasterProps as SonnerProps } from 'svelte-sonner';
	import Loader2Icon from '@lucide/svelte/icons/loader-2';
	import CircleCheckIcon from '@lucide/svelte/icons/circle-check';
	import OctagonXIcon from '@lucide/svelte/icons/octagon-x';
	import InfoIcon from '@lucide/svelte/icons/info';
	import TriangleAlertIcon from '@lucide/svelte/icons/triangle-alert';
	import { theme } from '#lib/theme';

	let { ...restProps }: SonnerProps = $props();
</script>

<Sonner
	theme={theme.resolved}
	class="toaster group"
	style="--normal-bg: var(--popover); --normal-text: var(--popover-foreground); --normal-border: transparent;"
	toastOptions={{
		classes: {
			toast: 'cn-toast !rounded-xl !border-0 !bg-popover !text-popover-foreground !shadow-lg',
			description: '!text-muted-foreground',
			actionButton: '!rounded-lg !bg-muted !text-foreground hover:!bg-accent !font-medium !px-3 !h-7 !text-xs',
			cancelButton: '!rounded-lg !bg-transparent !text-muted-foreground hover:!text-foreground !text-xs'
		}
	}}
	{...restProps}
>
	{#snippet loadingIcon()}
		<Loader2Icon class="size-4 animate-spin" />
	{/snippet}
	{#snippet successIcon()}
		<CircleCheckIcon class="size-4" />
	{/snippet}
	{#snippet errorIcon()}
		<OctagonXIcon class="size-4" />
	{/snippet}
	{#snippet infoIcon()}
		<InfoIcon class="size-4" />
	{/snippet}
	{#snippet warningIcon()}
		<TriangleAlertIcon class="size-4" />
	{/snippet}
</Sonner>

<style>
	:global([data-sonner-toast]) {
		display: flex !important;
		align-items: center !important;
		gap: 10px !important;
		padding: 12px 14px !important;
	}

	:global([data-sonner-toast] [data-icon]) {
		display: inline-flex !important;
		align-items: center !important;
		justify-content: center !important;
		width: 16px !important;
		height: 16px !important;
		margin: 0 !important;
		flex-shrink: 0 !important;
		align-self: center !important;
	}

	:global([data-sonner-toast] [data-icon] svg) {
		display: block !important;
		width: 16px !important;
		height: 16px !important;
	}

	:global([data-sonner-toast] [data-content]) {
		display: flex !important;
		flex-direction: column !important;
		justify-content: center !important;
		gap: 2px !important;
	}

	:global([data-sonner-toast] [data-title]) {
		margin: 0 !important;
		line-height: 1.25 !important;
	}
</style>
