import { describe, expect, it } from 'vitest';

import {
	THEME_ATTRIBUTE,
	THEME_PREFERENCE_ATTRIBUTE,
	THEME_STORAGE_KEY,
	applyTheme,
	isThemePreference,
	parseStoredPreference,
	readStoredPreference,
	resolveTheme,
	writeStoredPreference
} from './theme';

describe('isThemePreference', () => {
	it('accepts the three supported preferences', () => {
		expect(isThemePreference('auto')).toBe(true);
		expect(isThemePreference('light')).toBe(true);
		expect(isThemePreference('dark')).toBe(true);
	});

	it('rejects anything else', () => {
		expect(isThemePreference('system')).toBe(false);
		expect(isThemePreference('DARK')).toBe(false);
		expect(isThemePreference(null)).toBe(false);
	});
});

describe('resolveTheme', () => {
	it('follows the system only for auto', () => {
		expect(resolveTheme('auto', true)).toBe('dark');
		expect(resolveTheme('auto', false)).toBe('light');
	});

	it('keeps an explicit choice regardless of the system', () => {
		expect(resolveTheme('light', true)).toBe('light');
		expect(resolveTheme('dark', false)).toBe('dark');
	});
});

describe('stored preference', () => {
	function storage(value: string | null): Pick<Storage, 'getItem'> {
		return { getItem: () => value };
	}

	it('reads a valid saved preference', () => {
		expect(readStoredPreference(storage('dark'))).toBe('dark');
		expect(readStoredPreference(storage('light'))).toBe('light');
		expect(readStoredPreference(storage('auto'))).toBe('auto');
	});

	it('falls back to auto for missing or invalid values', () => {
		expect(readStoredPreference(storage(null))).toBe('auto');
		expect(readStoredPreference(storage('sepia'))).toBe('auto');
		expect(readStoredPreference(null)).toBe('auto');
		expect(parseStoredPreference('unknown')).toBe('auto');
	});

	it('treats storage access failures as auto', () => {
		const throwing: Pick<Storage, 'getItem'> = {
			getItem: () => {
				throw new Error('blocked');
			}
		};
		expect(readStoredPreference(throwing)).toBe('auto');
	});

	it('writes the preference when storage is available', () => {
		const writes: Array<[string, string]> = [];
		writeStoredPreference(
			{ setItem: (key: string, value: string) => writes.push([key, value]) },
			'dark'
		);
		expect(writes).toEqual([[THEME_STORAGE_KEY, 'dark']]);
	});

	it('ignores storage write failures', () => {
		expect(() =>
			writeStoredPreference(
				{
					setItem: () => {
						throw new Error('blocked');
					}
				},
				'light'
			)
		).not.toThrow();
	});
});

describe('applyTheme', () => {
	it('writes the resolved theme and preference to the root element', () => {
		const attributes: Record<string, string> = {};
		const root = {
			attributes,
			style: { colorScheme: '' },
			setAttribute(name: string, value: string) {
				attributes[name] = value;
			}
		} as unknown as HTMLElement;

		expect(applyTheme(root, 'auto', true)).toBe('dark');
		expect(attributes[THEME_ATTRIBUTE]).toBe('dark');
		expect(attributes[THEME_PREFERENCE_ATTRIBUTE]).toBe('auto');
		expect(root.style.colorScheme).toBe('dark');

		expect(applyTheme(root, 'light', true)).toBe('light');
		expect(attributes[THEME_ATTRIBUTE]).toBe('light');
		expect(attributes[THEME_PREFERENCE_ATTRIBUTE]).toBe('light');
		expect(root.style.colorScheme).toBe('light');
	});
});
