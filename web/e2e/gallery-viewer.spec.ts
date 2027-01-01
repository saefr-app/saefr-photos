import { expect, test } from '@playwright/test';
import { owner, signIn, uniqueFilename, uploadJpeg } from './helpers';

test('uploads a JPEG, switches gallery layouts, and inspects viewer details', async ({
	page
}) => {
	await signIn(page, owner);
	const filename = uniqueFilename('gallery');
	const { id, tile } = await uploadJpeg(page, filename);

	await expect(page.locator('section.photo-group').first()).toBeVisible();
	await expect(
		page.locator('section.photo-group h2').first()
	).not.toBeEmpty();
	await expect(page.getByText(/^\d+ memor(?:y|ies) captured$/)).toBeVisible();

	// The default layout is Mosaic (justified); View options switches to Grid.
	await expect(page.locator('[data-gallery-layout="justified"]')).toBeVisible();
	await page.getByRole('button', { name: 'View options' }).click();
	const popover = page.getByRole('dialog', { name: 'Layout' });
	await expect(popover).toBeVisible();

	const grid = popover.getByRole('radio', { name: 'Grid' });
	await grid.click();
	await expect(grid).toHaveAttribute('aria-checked', 'true');
	await expect(page.locator('[data-gallery-layout="square"]')).toBeVisible();
	await expect(page.locator('[data-gallery-layout="justified"]')).toHaveCount(0);

	const mosaic = popover.getByRole('radio', { name: 'Mosaic' });
	await mosaic.click();
	await expect(mosaic).toHaveAttribute('aria-checked', 'true');
	await expect(page.locator('[data-gallery-layout="justified"]')).toBeVisible();
	await expect(page.locator('[data-gallery-layout="square"]')).toHaveCount(0);
	await popover.getByRole('button', { name: 'Close' }).click();
	await expect(popover).toBeHidden();

	await tile.click();
	await expect(page).toHaveURL(new RegExp(`/photos/${id}$`));
	const viewer = page.getByRole('dialog', { name: 'Photo viewer' });
	await expect(viewer).toBeVisible();
	await expect(viewer.getByRole('button', { name: 'Move to Trash' })).toBeVisible();

	await viewer.getByRole('button', { name: 'Photo information' }).click();
	const info = page.locator('#photo-information');
	await expect(info).toBeVisible();
	const filenameValue = info
		.locator('dt')
		.filter({ hasText: /^Filename$/ })
		.locator('xpath=following-sibling::dd');
	await expect(filenameValue).toHaveText(filename);

	// Escape closes the information sheet first, then the viewer.
	await page.keyboard.press('Escape');
	await expect(info).toBeHidden();
	await expect(viewer).toBeVisible();

	await page.keyboard.press('Escape');
	await expect(viewer).toBeHidden();
	await expect(page).toHaveURL(/\/photos$/);
});
