const rawBase =
	import.meta.env.VITE_DEMO_MEDIA_URL ?? 'https://demo-media.saefr.app';

/** Base URL for demo-only R2 media (manifest + thumbnails + display images). */
export const DEMO_MEDIA_BASE_URL: string =
	rawBase.replace(/\/+$/, '') || 'https://demo-media.saefr.app';
