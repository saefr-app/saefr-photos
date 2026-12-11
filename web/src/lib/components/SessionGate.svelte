<script lang="ts">
	import IconLoader from '@tabler/icons-svelte/icons/loader';
	import IconRefresh from '@tabler/icons-svelte/icons/refresh';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { Button } from '#lib/components/ui/button';
	import { Separator } from '#lib/components/ui/separator';
	import { safeNextPath } from '#lib/auth/policy';
	import { session } from '#lib/session';

	let { children } = $props();

	let inFlight: string | null = null;

	const current = $derived(session.state);

	const redirectTarget = $derived.by((): string | null => {
		const value = current;
		if (value.status === 'loading' || value.status === 'unavailable')
			return null;

		const path = page.url.pathname;
		const search = page.url.search;

		if (value.status === 'anonymous') {
			if (path === '/login') return null;
			const next = path === '/' ? '/photos' : `${path}${search}`;
			return `/login?next=${encodeURIComponent(next)}`;
		}

		if (value.user.passwordChangeRequired)
			return path === '/change-password' ? null : '/change-password';

		if (path === '/login')
			return safeNextPath(page.url.searchParams.get('next'));

		return null;
	});

	const showLoading = $derived(current.status === 'loading' || redirectTarget !== null);

	$effect(() => {
		const target = redirectTarget;
		// The guard is the single redirect authority. A one-shot post-change
		// login path (with its notice) takes precedence over the computed one.
		const destination = session.takePendingLoginPath() ?? target;
		if (destination === null || inFlight === destination) return;
		if (destination === `${page.url.pathname}${page.url.search}`) return;
		inFlight = destination;
		void goto(destination, { replaceState: true })
			.catch(() => {
				// Another navigation superseded this redirect; nothing to recover.
			})
			.finally(() => {
				if (inFlight === destination) inFlight = null;
			});
	});
</script>

{#if showLoading}
	<div
		class="grid min-h-svh place-items-center bg-sidebar px-4 py-8"
		role="status"
		aria-live="polite"
	>
		<div class="grid justify-items-center gap-3 text-center">
			<span class="text-xl tracking-tight text-foreground select-none">
				<strong class="font-semibold">Saefr</strong>
				<span class="font-normal">Photos</span>
			</span>
			<IconLoader class="size-4 animate-spin text-muted-foreground" stroke={1.75} aria-hidden="true" />
			<p class="m-0 text-xs text-muted-foreground">Loading…</p>
		</div>
	</div>
{:else if current.status === 'unavailable'}
	<div
		class="grid min-h-svh place-items-center bg-sidebar px-4 py-8"
		role="alert"
	>
		<div class="grid w-full max-w-[360px] justify-items-center gap-3 rounded-2xl bg-background p-7 text-center shadow-sm">
			<span class="text-xl tracking-tight text-foreground select-none">
				<strong class="font-semibold">Saefr</strong>
				<span class="font-normal">Photos</span>
			</span>
			<Separator class="w-full bg-border" />
			<h1 class="m-0 text-lg font-semibold tracking-tight text-foreground">
				Saefr Photos is unavailable
			</h1>
			<p class="m-0 text-sm text-muted-foreground">{current.message}</p>
			<Button type="button" class="mt-1 gap-2" onclick={() => session.retryBootstrap()}>
				<IconRefresh size={16} stroke={1.75} aria-hidden="true" />
				<span>Try again</span>
			</Button>
		</div>
	</div>
{:else}
	{@render children()}
{/if}
