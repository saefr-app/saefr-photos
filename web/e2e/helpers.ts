import { expect, type Locator, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

export interface TestAccount {
	username: string;
	password: string;
}

export const baseURL =
	process.env.SAEFR_E2E_BASE_URL ?? 'http://127.0.0.1:5173';

function requiredEnv(name: string): string {
	const value = process.env[name];
	if (!value) throw new Error(`${name} is required for the E2E suite`);
	return value;
}

export const owner: TestAccount = {
	username: requiredEnv('SAEFR_E2E_OWNER_USERNAME'),
	password: requiredEnv('SAEFR_E2E_OWNER_PASSWORD')
};

export const foreign: TestAccount = {
	username: requiredEnv('SAEFR_E2E_FOREIGN_USERNAME'),
	password: requiredEnv('SAEFR_E2E_FOREIGN_PASSWORD')
};

let fixtureBytes: Promise<Buffer> | undefined;

function sampleJpeg(): Promise<Buffer> {
	fixtureBytes ??= readFile(
		new URL('./fixtures/e2e-sample.jpg', import.meta.url)
	);
	return fixtureBytes;
}

export function uniqueFilename(label: string): string {
	const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
	return `e2e-${label}-${suffix}.jpg`;
}

export async function signIn(
	page: Page,
	account: TestAccount
): Promise<void> {
	await page.goto('/login');
	await page.locator('#username').fill(account.username);
	await page.locator('#password').fill(account.password);
	await page.getByRole('button', { name: 'Sign in', exact: true }).click();
	await expect(page).toHaveURL(/\/photos$/);
	await expect(
		page.getByRole('heading', { name: 'Photos', level: 1 })
	).toBeVisible();
	await expect(
		page.getByRole('button', { name: 'View options' })
	).toBeVisible();
}

export async function uploadJpeg(
	page: Page,
	filename: string
): Promise<{ id: string; tile: Locator }> {
	const buffer = await sampleJpeg();
	const input = page.locator(
		'input[type="file"][accept="image/jpeg,image/png,image/webp"]'
	);
	await input.setInputFiles({ name: filename, mimeType: 'image/jpeg', buffer });
	await expect(
		page.locator('section[aria-label="Uploads"]')
	).toBeVisible();
	await expect(page.getByText('1 photo uploaded', { exact: true })).toBeVisible();

	const tile = page.getByRole('link', {
		name: `Open ${filename}`,
		exact: true
	});
	await expect(tile).toBeVisible();
	const id = await tile.getAttribute('data-asset-id');
	if (!id) throw new Error(`Uploaded tile for ${filename} has no asset id`);
	return { id, tile };
}
