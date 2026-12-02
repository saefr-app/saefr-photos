export { theme } from './theme.svelte';
export {
	THEME_ATTRIBUTE,
	THEME_PREFERENCE_ATTRIBUTE,
	THEME_STORAGE_KEY,
	applyTheme,
	isThemePreference,
	parseStoredPreference,
	readStoredPreference,
	resolveTheme,
	writeStoredPreference,
	type ResolvedTheme,
	type ThemePreference
} from './theme';
