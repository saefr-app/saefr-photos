import { expect, test } from '@playwright/test';
import { owner, signIn } from './helpers';

function themeLabel(page: import('@playwright/test').Page, value: string) {
	return page
		.locator('label.appearance-option')
		.filter({ has: page.locator(`input[name="theme"][value="${value}"]`) });
}

test('persists the chosen appearance theme across reloads', async ({ page }) => {
	await signIn(page, owner);
	await page.goto('/settings/appearance');
	await expect(
		page.getByRole('heading', { name: 'Appearance', level: 1 })
	).toBeVisible();

	const html = page.locator('html');

	await themeLabel(page, 'dark').click();
	await expect(html).toHaveAttribute('data-theme', 'dark');
	await expect(html).toHaveAttribute('data-theme-preference', 'dark');
	await expect(html).toHaveClass(/\bdark\b/);
	await expect
		.poll(() => page.evaluate(() => localStorage.getItem('saefr-theme')))
		.toBe('dark');

	await page.reload();
	await expect(
		page.getByRole('heading', { name: 'Appearance', level: 1 })
	).toBeVisible();
	await expect(html).toHaveAttribute('data-theme', 'dark');
	await expect(html).toHaveAttribute('data-theme-preference', 'dark');
	await expect(html).toHaveClass(/\bdark\b/);

	await themeLabel(page, 'light').click();
	await expect(html).toHaveAttribute('data-theme', 'light');
	await expect(html).toHaveAttribute('data-theme-preference', 'light');
	await expect(html).not.toHaveClass(/\bdark\b/);
	await expect
		.poll(() => page.evaluate(() => localStorage.getItem('saefr-theme')))
		.toBe('light');

	await page.reload();
	await expect(
		page.getByRole('heading', { name: 'Appearance', level: 1 })
	).toBeVisible();
	await expect(html).toHaveAttribute('data-theme', 'light');
	await expect(html).toHaveAttribute('data-theme-preference', 'light');
	await expect(html).not.toHaveClass(/\bdark\b/);
});
