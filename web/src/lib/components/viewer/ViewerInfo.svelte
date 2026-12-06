<script lang="ts">
	import { Check, Copy, Loader, RotateCw, X } from '@lucide/svelte';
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

<aside id="photo-information" class="info" aria-label="Photo information">
	<div class="head">
		<h2>Photo information</h2>
		<button
			type="button"
			class="icon-action"
			aria-label="Close information"
			onclick={onclose}
		>
			<X size={18} aria-hidden="true" />
		</button>
	</div>

	<section class="section" aria-labelledby="info-timeline-heading">
		<h3 id="info-timeline-heading">Capture &amp; timeline</h3>
		<dl>
			<div class="field">
				<dt>Captured</dt>
				<dd>{captureText}</dd>
			</div>
			<div class="field">
				<dt>Added</dt>
				<dd>{formatDateAdded(base.created_at)}</dd>
			</div>
			{#if trashedTimestamp}
				<div class="field">
					<dt>Moved to Trash</dt>
					<dd>{formatDateAdded(trashedTimestamp)}</dd>
				</div>
			{/if}
		</dl>
	</section>

	<section class="section" aria-labelledby="info-file-heading">
		<h3 id="info-file-heading">File</h3>
		<dl>
			<div class="field">
				<dt>Filename</dt>
				<dd>{base.filename}</dd>
			</div>
			<div class="field">
				<dt>Format</dt>
				<dd>{formatMimeType(base.mime_type)} ({base.mime_type})</dd>
			</div>
			<div class="field">
				<dt>File size</dt>
				<dd>{formatFileSize(base.size)}</dd>
			</div>
			{#if dimensions}
				<div class="field">
					<dt>Dimensions</dt>
					<dd>
						{dimensions}
						{#if megapixels}<span class="muted"> · {megapixels}</span>{/if}
					</dd>
				</div>
			{/if}
		</dl>
	</section>

	{#if detailsLoading}
		<p class="notice" role="status">
			<span class="spin" aria-hidden="true"><Loader size={15} /></span>
			Loading photo details…
		</p>
	{:else if status === 'error'}
		<p class="notice" role="alert">
			Photo details could not be loaded.
			<button type="button" class="text-action" onclick={retry}>
				<RotateCw size={14} aria-hidden="true" />
				<span>Retry</span>
			</button>
		</p>
	{:else if metadata?.status === 'pending'}
		<p class="notice" role="status">
			Camera details are still being extracted for this photo.
		</p>
	{:else if metadata?.status === 'failed'}
		<p class="notice" role="status">
			Camera details could not be extracted for this photo.
		</p>
	{:else if !showCamera && !showLocation}
		<p class="notice" role="status">
			No camera or location details were found for this photo.
		</p>
	{/if}

	{#if showCamera}
		<section class="section" aria-labelledby="info-camera-heading">
			<h3 id="info-camera-heading">Camera &amp; exposure</h3>
			<dl>
				{#if cameraName}
					<div class="field">
						<dt>Camera</dt>
						<dd>{cameraName}</dd>
					</div>
				{/if}
				{#if metadata?.lensModel}
					<div class="field">
						<dt>Lens</dt>
						<dd>{metadata.lensModel}</dd>
					</div>
				{/if}
			</dl>
			{#if exposure.length > 0}
				<ul class="pills" aria-label="Exposure settings">
					{#each exposure as value (value)}
						<li>{value}</li>
					{/each}
				</ul>
			{/if}
		</section>
	{/if}

	{#if showLocation && coordinates}
		<section class="section" aria-labelledby="info-location-heading">
			<h3 id="info-location-heading">Location</h3>
			<div class="coordinate-row">
				<p class="coordinates">
					{coordinates}
					{#if altitude}<span class="muted"> · {altitude}</span>{/if}
				</p>
				<button
					type="button"
					class="copy-action"
					aria-label="Copy coordinates"
					onclick={() => void copyCoordinates()}
				>
					{#if copied}
						<Check size={15} aria-hidden="true" />
						<span>Copied</span>
					{:else}
						<Copy size={15} aria-hidden="true" />
						<span>Copy</span>
					{/if}
				</button>
			</div>
			{#if copied}
				<span class="sr-only" role="status">Coordinates copied</span>
			{:else if copyFailed}
				<span class="copy-error" role="status">Could not copy coordinates.</span>
			{/if}
		</section>
	{/if}
</aside>

<style>
	.info {
		position: fixed;
		z-index: 20;
		top: 84px;
		right: 24px;
		width: min(320px, calc(100vw - 48px));
		max-height: calc(100svh - 112px);
		overflow-y: auto;
		overscroll-behavior: contain;
		padding: 20px;
		border: 1px solid var(--color-border-subtle);
		border-radius: 14px;
		background: var(--color-elevated);
		color: var(--color-text-primary);
		box-shadow: var(--shadow-menu);
		animation: info-in var(--duration-panel) var(--ease-out) both;
	}

	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
	}

	h2 {
		margin: 0;
		font-family: var(--font-family);
		font-size: var(--text-card-title);
		font-weight: var(--font-semibold);
		line-height: 23px;
		letter-spacing: -0.2px;
	}

	h3 {
		margin: 0 0 10px;
		color: var(--color-text-muted);
		font-family: var(--font-family);
		font-size: var(--text-eyebrow);
		font-weight: var(--font-semibold);
		line-height: 16px;
		letter-spacing: 1.5px;
		text-transform: uppercase;
	}

	.section {
		margin-top: 22px;
	}

	.icon-action {
		display: grid;
		place-items: center;
		min-width: 44px;
		min-height: 44px;
		margin: -10px -10px -10px 0;
		padding: 0;
		border: 0;
		color: var(--color-text-secondary);
		background: none;
		cursor: pointer;
	}

	.icon-action:hover {
		color: var(--color-text-primary);
	}

	dl {
		display: grid;
		gap: 14px;
		margin: 0;
	}

	.field {
		display: grid;
		gap: 4px;
	}

	dt {
		color: var(--color-text-secondary);
		font-size: var(--text-metadata);
		font-weight: var(--font-regular);
		line-height: 18px;
		letter-spacing: 0.1px;
	}

	dd {
		margin: 0;
		font-size: var(--text-supporting);
		font-weight: var(--font-regular);
		line-height: 20px;
		letter-spacing: 0;
		overflow-wrap: anywhere;
	}

	.muted {
		color: var(--color-text-secondary);
	}

	.notice {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 8px;
		margin: 20px 0 0;
		padding: 10px 12px;
		border-radius: 10px;
		background: var(--color-input);
		color: var(--color-text-secondary);
		font-size: var(--text-metadata);
		line-height: 1.45;
	}

	.pills {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin: 12px 0 0;
		padding: 0;
		list-style: none;
	}

	.pills li {
		padding: 4px 9px;
		border-radius: 999px;
		background: var(--color-input);
		color: var(--color-text-secondary);
		font-size: var(--text-metadata);
		line-height: 18px;
		white-space: nowrap;
	}

	.coordinate-row {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 12px;
	}

	.coordinates {
		margin: 0;
		font-size: var(--text-supporting);
		line-height: 20px;
		overflow-wrap: anywhere;
	}

	.copy-action {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		flex: 0 0 auto;
		min-height: 36px;
		padding: 0 10px;
		border: 1px solid var(--color-border-subtle);
		border-radius: 8px;
		color: var(--color-text-secondary);
		background: var(--color-input);
		font-size: var(--text-metadata);
		cursor: pointer;
	}

	.copy-action:hover {
		color: var(--color-text-primary);
	}

	.copy-error {
		display: block;
		margin-top: 8px;
		color: var(--color-text-secondary);
		font-size: var(--text-metadata);
	}

	.text-action {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-height: 36px;
		padding: 0;
		border: 0;
		color: var(--color-text-primary);
		background: none;
		font-size: var(--text-metadata);
		cursor: pointer;
	}

	.spin {
		display: grid;
		place-items: center;
		animation: spin 900ms linear infinite;
	}

	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}

	@keyframes info-in {
		from {
			opacity: 0;
			transform: translateX(10px);
		}
		to {
			opacity: 1;
			transform: translateX(0);
		}
	}

	@media (max-width: 599px) {
		.info {
			top: auto;
			right: 0;
			bottom: 0;
			left: 0;
			width: auto;
			max-height: min(72svh, 520px);
			padding: 18px 20px calc(22px + env(safe-area-inset-bottom));
			border-radius: 16px 16px 0 0;
			animation-name: sheet-in;
		}
	}

	@keyframes sheet-in {
		from {
			opacity: 0;
			transform: translateY(20px);
		}
		to {
			opacity: 1;
			transform: translateY(0);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.info,
		.spin {
			animation: none;
		}
	}
</style>
