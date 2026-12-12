import { browser } from '$app/env';
import { DEMO_MODE } from '#lib/demo/flag';
import {
	THEME_STORAGE_KEY,
	applyTheme,
	isThemePreference,
	readStoredPreference,
	resolveTheme,
	writeStoredPreference,
	type ResolvedTheme,
	type ThemePreference
} from './theme';

const DARK_QUERY = '(prefers-color-scheme: dark)';

let preference = $state<ThemePreference>('auto');
let resolved = $state<ResolvedTheme>('dark');
let systemPrefersDark = $state(false);
let media: MediaQueryList | null = null;
let started = false;

function storage(): Storage | null {
	if (!browser) return null;
	try {
		return window.localStorage;
	} catch {
		// Access itself can throw in private or locked-down contexts.
		return null;
	}
}

function sync(): void {
	if (!browser) return;
	resolved = applyTheme(document.documentElement, preference, systemPrefersDark);
}

function onSystemChange(event: MediaQueryListEvent): void {
	systemPrefersDark = event.matches;
	// An explicit Light/Dark choice must not be overridden by the system.
	if (preference === 'auto') sync();
}

function onStorage(event: StorageEvent): void {
	if (event.key !== null && event.key !== THEME_STORAGE_KEY) return;
	preference = readStoredPreference(storage());
	sync();
}

/**
 * Adopts the state written by the inline first-paint script and starts
 * listening for system changes. Safe to call more than once.
 */
function initialize(): void {
	if (!browser || started) return;
	started = true;

	media =
		typeof window.matchMedia === 'function' ? window.matchMedia(DARK_QUERY) : null;
	systemPrefersDark = media?.matches ?? false;
	preference = readStoredPreference(storage());

	// Demo handoff (tree-shaken out of production builds): `?theme=` wins
	// during hero capture without touching localStorage, and on a normal
	// demo visit only when nothing is stored yet.
	if (DEMO_MODE) {
		try {
			const params = new URLSearchParams(window.location.search);
			const themeParam = params.get('theme');
			const hero = params.get('heroCapture') === '1';
			if (themeParam === 'light' || themeParam === 'dark') {
				let stored: string | null = null;
				try {
					stored = storage()?.getItem(THEME_STORAGE_KEY) ?? null;
				} catch {
					stored = null;
				}
				if (hero || stored === null) preference = themeParam;
			}
		} catch {
			// Malformed query strings keep the stored/system preference.
		}
	}

	resolved = resolveTheme(preference, systemPrefersDark);
	sync();

	if (media && typeof media.addEventListener === 'function') {
		media.addEventListener('change', onSystemChange);
	} else if (media && typeof media.addListener === 'function') {
		media.addListener(onSystemChange);
	}
	window.addEventListener('storage', onStorage);
}

function set(next: ThemePreference): void {
	if (!isThemePreference(next)) return;
	preference = next;
	writeStoredPreference(storage(), next);
	sync();
}

export const theme = {
	initialize,
	set,
	get preference(): ThemePreference {
		return preference;
	},
	get resolved(): ResolvedTheme {
		return resolved;
	},
	get systemPrefersDark(): boolean {
		return systemPrefersDark;
	}
};

// The app is client-rendered; adopting the first-paint state at import time
// keeps the Appearance page's initial radio selection in sync with the DOM.
if (browser) initialize();
