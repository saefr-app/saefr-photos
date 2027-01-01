import { expect, test } from '@playwright/test';
import { owner, signIn, uniqueFilename, uploadJpeg } from './helpers';

test('moves to Trash with Undo, restores from Trash, and permanently deletes', async ({
	page
}) => {
	await signIn(page, owner);
	const filename = uniqueFilename('lifecycle');
	const { id, tile } = await uploadJpeg(page, filename);

	// Move to Trash from the viewer, then Undo from the toast.
	await tile.click();
	let viewer = page.getByRole('dialog', { name: 'Photo viewer' });
	await expect(viewer).toBeVisible();
	await expect(viewer.getByRole('button', { name: 'Move to Trash' })).toBeEnabled();
	await viewer.getByRole('button', { name: 'Move to Trash' }).click();
	await expect(page.getByText('Moved to Trash', { exact: true })).toBeVisible();
	await page.getByRole('button', { name: 'Undo', exact: true }).click();
	await expect(page.getByText('Photo restored', { exact: true })).toBeVisible();

	await page.goto('/photos');
	await expect(page.getByRole('link', { name: `Open ${filename}`, exact: true })).toBeVisible();

	// Move to Trash again and restore it from the Trash page.
	await page.getByRole('link', { name: `Open ${filename}`, exact: true }).click();
	viewer = page.getByRole('dialog', { name: 'Photo viewer' });
	await expect(viewer).toBeVisible();
	await expect(viewer.getByRole('button', { name: 'Move to Trash' })).toBeEnabled();
	await viewer.getByRole('button', { name: 'Move to Trash' }).click();
	await expect(page.getByText('Moved to Trash', { exact: true })).toBeVisible();

	await page.goto('/trash');
	await expect(page.getByRole('heading', { name: 'Trash', level: 1 })).toBeVisible();
	// The accessible name also includes the retention label, so select the
	// tile by its stable asset id instead.
	const trashTile = page.locator(`button[data-trash-item="${id}"]`);
	await expect(trashTile).toBeVisible();
	await trashTile.click();
	const trashViewer = page.getByRole('dialog', { name: 'Trash photo viewer' });
	await expect(trashViewer).toBeVisible();
	await trashViewer.getByRole('button', { name: 'Restore photo' }).click();
	await expect(page.getByText('Photo restored', { exact: true })).toBeVisible();
	await expect(trashTile).toHaveCount(0);

	await page.getByRole('link', { name: 'Photos', exact: true }).click();
	await expect(page).toHaveURL(/\/photos$/);
	await expect(page.getByRole('link', { name: `Open ${filename}`, exact: true })).toBeVisible();

	// Trash it once more and permanently delete it from the trash viewer.
	await page.getByRole('link', { name: `Open ${filename}`, exact: true }).click();
	viewer = page.getByRole('dialog', { name: 'Photo viewer' });
	await expect(viewer).toBeVisible();
	await expect(viewer.getByRole('button', { name: 'Move to Trash' })).toBeEnabled();
	await viewer.getByRole('button', { name: 'Move to Trash' }).click();
	await expect(page.getByText('Moved to Trash', { exact: true })).toBeVisible();

	await page.goto('/trash');
	await expect(trashTile).toBeVisible();
	await trashTile.click();
	await expect(trashViewer).toBeVisible();
	await trashViewer.getByRole('button', { name: 'Delete permanently' }).click();

	let dialog = page.locator('[data-slot="alert-dialog-content"]');
	await expect(dialog).toBeVisible();
	await expect(dialog.getByText('Delete permanently?', { exact: true })).toBeVisible();
	await expect(dialog).toContainText(filename);
	await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
	await expect(dialog).toBeHidden();
	await expect(trashTile).toBeVisible();

	await trashViewer.getByRole('button', { name: 'Delete permanently' }).click();
	dialog = page.locator('[data-slot="alert-dialog-content"]');
	await expect(dialog).toBeVisible();
	await dialog.getByRole('button', { name: 'Delete permanently', exact: true }).click();
	await expect(page.getByText('Photo deleted permanently', { exact: true })).toBeVisible();
	await expect(dialog).toBeHidden();
	await expect(trashTile).toHaveCount(0);

	const status = await page.evaluate(async (assetId) => {
		const response = await fetch(`/api/v1/assets/${assetId}`, {
			credentials: 'same-origin',
			cache: 'no-store'
		});
		return response.status;
	}, id);
	expect(status).toBe(404);
});
