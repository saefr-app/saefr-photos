<script lang="ts">
	import IconCheck from '@tabler/icons-svelte/icons/check';
	import IconCopy from '@tabler/icons-svelte/icons/copy';
	import IconLoader from '@tabler/icons-svelte/icons/loader';
	import IconRotate from '@tabler/icons-svelte/icons/rotate';
	import IconX from '@tabler/icons-svelte/icons/x';
	import { Badge } from '#lib/components/ui/badge';
	import { Button } from '#lib/components/ui/button';
	import { Separator } from '#lib/components/ui/separator';
	import * as Sheet from '#lib/components/ui/sheet';
	import {
		ApiRequestError,
		getAssetDetail,
		type Asset,
		type AssetDetail,
		type AssetMetadata
	} from '#lib/api';
	import { cacheAssetDetail, getCachedAssetDetail } from '#lib/gallery/detail-cache';
	import {
		formatDateAdded,
		formatFileSize,
		formatMimeType
	} from '#lib/gallery/format';
	import {
		combineCamera,
		formatAltitude,
		formatCaptureDateTime,
		formatCoordinates,
		formatDimensions,
		formatExposureTime,
		formatFlash,
		formatFNumber,
		formatFocalLength,
		formatIso,
		formatMegapixels,
		hasCameraExposure,
		hasLocation
	} from '#lib/gallery/metadata-format';
	import { session } from '#lib/session';

	type ViewerAsset = Asset & { trashed_at?: string };

	let {
		asset,
		mode = 'library',
		onclose
	}: {
		asset: ViewerAsset;
		mode?: 'library' | 'trash';
		onclose: () => void;
	} = $props();

	let detail = $state<AssetDetail | null>(null);
	let status = $state<'loading' | 'ready' | 'error'>('loading');
	let retryNonce = $state(0);
	let copied = $state(false);
	let copyFailed = $state(false);
	let copyTimer: ReturnType<typeof setTimeout> | null = null;
	let requestToken = 0;

	const activeDetail = $derived(
		detail && detail.id === asset.id ? detail : null
	);
	const base = $derived<Asset>(activeDetail ?? asset);
	const metadata = $derived<AssetMetadata | null>(activeDetail?.metadata ?? null);
	const trashedTimestamp = $derived(
		activeDetail ? activeDetail.trashed_at : (asset.trashed_at ?? null)
	);
	const detailsLoading = $derived(
		status === 'loading' || (status === 'ready' && activeDetail === null)
	);

	const dimensions = $derived(formatDimensions(base.width, base.height));
	const megapixels = $derived(formatMegapixels(base.width, base.height));
	const cameraName = $derived(
		combineCamera(metadata?.cameraMake ?? null, metadata?.cameraModel ?? null)
	);
	const exposure = $derived(
		[
			formatFNumber(metadata?.fNumber ?? null),
			formatExposureTime(metadata?.exposureTime ?? null),
			formatIso(metadata?.iso ?? null),
			formatFocalLength(metadata?.focalLength ?? null),
			formatFlash(metadata?.flash ?? null)
		].filter((value): value is string => value !== null)
	);
	const coordinates = $derived(
		formatCoordinates(
			metadata?.latitude ?? null,
			metadata?.longitude ?? null
		)
	);
	const altitude = $derived(formatAltitude(metadata?.altitude ?? null));
	const captureText = $derived(
		formatCaptureDateTime(
			base.takenAt,
			metadata?.timezoneOffset ?? null
		)
	);
	const showCamera = $derived(hasCameraExposure(metadata));
	const showLocation = $derived(hasLocation(metadata));

	$effect(() => {
		const assetId = asset.id;
		const ownerId = session.user?.id ?? null;
		// Reading the retry counter makes an explicit Retry re-run this effect.
		void retryNonce;
		const token = ++requestToken;

		const cached = getCachedAssetDetail(ownerId, mode, assetId);
		if (cached) {
			detail = cached;
			status = 'ready';
			return;
		}

		const controller = new AbortController();
		detail = null;
		status = 'loading';

		void getAssetDetail(assetId, controller.signal)
			.then((next) => {
				if (token !== requestToken || controller.signal.aborted) return;
				if (next.id !== assetId) return;
				detail = next;
				status = 'ready';
				cacheAssetDetail(ownerId, mode, next);
			})
			.catch((caught: unknown) => {
				if (token !== requestToken || controller.signal.aborted) return;
				if (caught instanceof ApiRequestError && caught.api.status === 401) {
					session.expire();
					return;
				}
				// Never surface an internal status code or raw backend message.
				detail = null;
				status = 'error';
			});

		return () => {
			controller.abort();
		};
	});

	$effect(() => () => {
		if (copyTimer !== null) clearTimeout(copyTimer);
	});

	function retry(): void {
		retryNonce += 1;
	}

	async function copyCoordinates(): Promise<void> {
		const text = coordinates;
		if (!text) return;
		copyFailed = false;
		try {
			await navigator.clipboard.writeText(text);
			copied = true;
			if (copyTimer !== null) clearTimeout(copyTimer);
			copyTimer = setTimeout(() => {
				copied = false;
				copyTimer = null;
			}, 2000);
		} catch {
			copied = false;
			copyFailed = true;
		}
	}
</script>

<Sheet.Root
	open={true}
	onOpenChange={(next) => {
		if (!next) onclose();
	}}
>
	<Sheet.Content
		id="photo-information"
		side="right"
		showCloseButton={false}
		portalProps={{ disabled: true }}
		onEscapeKeydown={(event) => {
			event.preventDefault();
			onclose();
		}}
		class="dark w-80 overflow-y-auto overscroll-contain border-l border-white/10 bg-[#09090b] p-5 text-[#fafafa] sm:w-96"
		aria-label="Photo information"
	>
		<Sheet.Header class="flex flex-row items-center justify-between gap-3 p-0">
			<Sheet.Title class="text-base font-semibold text-white">Photo information</Sheet.Title>
			<Button
				type="button"
				variant="ghost"
				size="icon"
				class="size-8 text-white/70 hover:bg-white/10 hover:text-white"
				aria-label="Close information"
				onclick={onclose}
			>
				<IconX size={16} stroke={2} aria-hidden="true" />
			</Button>
		</Sheet.Header>

		<div class="mt-4 flex flex-col gap-5">
			<section aria-labelledby="info-timeline-heading">
				<h3 id="info-timeline-heading" class="mb-2.5 text-xs font-semibold tracking-wider text-white/55 uppercase">
					Capture &amp; timeline
				</h3>
				<dl class="m-0 grid gap-3">
					<div class="grid gap-0.5">
						<dt class="text-xs text-white/60">Captured</dt>
						<dd class="m-0 text-sm text-white/95">{captureText}</dd>
					</div>
					<div class="grid gap-0.5">
						<dt class="text-xs text-white/60">Added</dt>
						<dd class="m-0 text-sm text-white/95">{formatDateAdded(base.created_at)}</dd>
					</div>
					{#if trashedTimestamp}
						<div class="grid gap-0.5">
							<dt class="text-xs text-white/60">Moved to Trash</dt>
							<dd class="m-0 text-sm text-white/95">{formatDateAdded(trashedTimestamp)}</dd>
						</div>
					{/if}
				</dl>
			</section>

			<Separator class="bg-white/10" />

			<section aria-labelledby="info-file-heading">
				<h3 id="info-file-heading" class="mb-2.5 text-xs font-semibold tracking-wider text-white/55 uppercase">
					File
				</h3>
				<dl class="m-0 grid gap-3">
					<div class="grid gap-0.5">
						<dt class="text-xs text-white/60">Filename</dt>
						<dd class="m-0 text-sm break-words text-white/95">{base.filename}</dd>
					</div>
					<div class="grid gap-0.5">
						<dt class="text-xs text-white/60">Format</dt>
						<dd class="m-0 text-sm text-white/95">{formatMimeType(base.mime_type)} ({base.mime_type})</dd>
					</div>
					<div class="grid gap-0.5">
						<dt class="text-xs text-white/60">File size</dt>
						<dd class="m-0 text-sm text-white/95">{formatFileSize(base.size)}</dd>
					</div>
					{#if dimensions}
						<div class="grid gap-0.5">
							<dt class="text-xs text-white/60">Dimensions</dt>
							<dd class="m-0 text-sm text-white/95">
								{dimensions}
								{#if megapixels}<span class="text-white/60"> · {megapixels}</span>{/if}
							</dd>
						</div>
					{/if}
				</dl>
			</section>

			{#if detailsLoading}
				<p class="m-0 flex items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-2.5 text-xs text-white/75" role="status">
					<IconLoader class="size-3.5 animate-spin" stroke={2} aria-hidden="true" />
					Loading photo details…
				</p>
			{:else if status === 'error'}
				<p class="m-0 flex flex-wrap items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-2.5 text-xs text-white/80" role="alert">
					Photo details could not be loaded.
					<button type="button" class="inline-flex items-center gap-1 font-medium text-primary hover:underline" onclick={retry}>
						<IconRotate size={13} stroke={2} aria-hidden="true" />
						<span>Retry</span>
					</button>
				</p>
			{:else if metadata?.status === 'pending'}
				<p class="m-0 rounded-lg border border-white/10 bg-white/5 px-3 py-2.5 text-xs text-white/75" role="status">
					Camera details are still being extracted for this photo.
				</p>
			{:else if metadata?.status === 'failed'}
				<p class="m-0 rounded-lg border border-white/10 bg-white/5 px-3 py-2.5 text-xs text-white/75" role="status">
					Camera details could not be extracted for this photo.
				</p>
			{:else if !showCamera && !showLocation}
				<p class="m-0 rounded-lg border border-white/10 bg-white/5 px-3 py-2.5 text-xs text-white/75" role="status">
					No camera or location details were found for this photo.
				</p>
			{/if}

			{#if showCamera}
				<Separator class="bg-white/10" />

				<section aria-labelledby="info-camera-heading">
					<h3 id="info-camera-heading" class="mb-2.5 text-xs font-semibold tracking-wider text-white/55 uppercase">
						Camera &amp; exposure
					</h3>
					<dl class="m-0 grid gap-3">
						{#if cameraName}
							<div class="grid gap-0.5">
								<dt class="text-xs text-white/60">Camera</dt>
								<dd class="m-0 text-sm text-white/95">{cameraName}</dd>
							</div>
						{/if}
						{#if metadata?.lensModel}
							<div class="grid gap-0.5">
								<dt class="text-xs text-white/60">Lens</dt>
								<dd class="m-0 text-sm text-white/95">{metadata.lensModel}</dd>
							</div>
						{/if}
					</dl>
					{#if exposure.length > 0}
						<ul class="m-0 mt-3 flex list-none flex-wrap gap-1.5 p-0" aria-label="Exposure settings">
							{#each exposure as value (value)}
								<li>
									<Badge variant="secondary" class="border-white/10 bg-white/10 text-white/85">
										{value}
									</Badge>
								</li>
							{/each}
						</ul>
					{/if}
				</section>
			{/if}

			{#if showLocation && coordinates}
				<Separator class="bg-white/10" />

				<section aria-labelledby="info-location-heading">
					<h3 id="info-location-heading" class="mb-2.5 text-xs font-semibold tracking-wider text-white/55 uppercase">
						Location
					</h3>
					<div class="flex items-start justify-between gap-3">
						<p class="m-0 text-sm break-words text-white/95">
							{coordinates}
							{#if altitude}<span class="text-white/60"> · {altitude}</span>{/if}
						</p>
						<Button
							type="button"
							variant="outline"
							size="sm"
							class="shrink-0 gap-1.5 border-white/15 bg-white/5 text-xs text-white/90 hover:bg-white/15 hover:text-white"
							aria-label="Copy coordinates"
							onclick={() => void copyCoordinates()}
						>
							{#if copied}
								<IconCheck size={14} stroke={2} aria-hidden="true" />
								<span>Copied</span>
							{:else}
								<IconCopy size={14} stroke={2} aria-hidden="true" />
								<span>Copy</span>
							{/if}
						</Button>
					</div>
					{#if copied}
						<span class="sr-only" role="status">Coordinates copied</span>
					{:else if copyFailed}
						<span class="mt-2 block text-xs text-white/70" role="status">Could not copy coordinates.</span>
					{/if}
				</section>
			{/if}
		</div>
	</Sheet.Content>
</Sheet.Root>
