import { expect, test } from '@playwright/test';
import { owner } from './helpers';

test('shows an error for invalid credentials and signs in with a valid account', async ({
	page
}) => {
	await page.goto('/login');
	await page.locator('#username').fill(owner.username);
	await page.locator('#password').fill('definitely-not-the-password');
	await page.getByRole('button', { name: 'Sign in', exact: true }).click();

	await expect(page.getByRole('alert')).toHaveText(
		'That username and password combination was not recognised.'
	);
	await expect(page).toHaveURL(/\/login$/);

	await page.locator('#password').fill(owner.password);
	await page.getByRole('button', { name: 'Sign in', exact: true }).click();

	await expect(page).toHaveURL(/\/photos$/);
	await expect(
		page.getByRole('heading', { name: 'Photos', level: 1 })
	).toBeVisible();
	await expect(
		page.getByRole('button', { name: 'View options' })
	).toBeVisible();
});
