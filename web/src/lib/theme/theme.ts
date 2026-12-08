/**
 * Pure theme helpers shared by the first-paint script contract, the runtime
 * store and unit tests. Nothing here touches `window` at import time.
 */

export type ThemePreference = 'auto' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

/** Key used by both `app.html` and the runtime store. Keep them in sync. */
export const THEME_STORAGE_KEY = 'saefr-theme';
export const THEME_ATTRIBUTE = 'data-theme';
export const THEME_PREFERENCE_ATTRIBUTE = 'data-theme-preference';

const PREFERENCES: ReadonlySet<string> = new Set(['auto', 'light', 'dark']);

export function isThemePreference(value: unknown): value is ThemePreference {
	return typeof value === 'string' && PREFERENCES.has(value);
}

/**
 * `auto` follows the operating system/browser setting; an explicit choice is
 * used as-is.
 */
export function resolveTheme(
	preference: ThemePreference,
	systemPrefersDark: boolean
): ResolvedTheme {
	if (preference === 'auto') return systemPrefersDark ? 'dark' : 'light';
	return preference;
}

export function parseStoredPreference(value: string | null): ThemePreference {
	return isThemePreference(value) ? value : 'auto';
}

/** Storage access can throw in private or locked-down browser contexts. */
export function readStoredPreference(
	storage: Pick<Storage, 'getItem'> | null | undefined
): ThemePreference {
	if (!storage) return 'auto';
	try {
		return parseStoredPreference(storage.getItem(THEME_STORAGE_KEY));
	} catch {
		return 'auto';
	}
}

export function writeStoredPreference(
	storage: Pick<Storage, 'setItem'> | null | undefined,
	preference: ThemePreference
): void {
	if (!storage) return;
	try {
		storage.setItem(THEME_STORAGE_KEY, preference);
	} catch {
		// The current page still uses the selection; only persistence is lost.
	}
}

/**
 * Writes the resolved theme to the root element. `app.html` performs the same
 * write before first paint; this keeps runtime changes and initialization
 * consistent with that contract.
 */
export function applyTheme(
	root: HTMLElement,
	preference: ThemePreference,
	systemPrefersDark: boolean
): ResolvedTheme {
	const resolved = resolveTheme(preference, systemPrefersDark);
	root.setAttribute(THEME_ATTRIBUTE, resolved);
	root.setAttribute(THEME_PREFERENCE_ATTRIBUTE, preference);
	root.classList?.toggle('dark', resolved === 'dark');
	root.style.colorScheme = resolved;
	return resolved;
}
