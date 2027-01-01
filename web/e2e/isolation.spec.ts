import { expect, test } from '@playwright/test';
import {
	baseURL,
	foreign,
	owner,
	signIn,
	uniqueFilename,
	uploadJpeg
} from './helpers';

test("keeps one owner's assets invisible to another account", async ({
	page,
	browser
}) => {
	await signIn(page, owner);
	const filename = uniqueFilename('isolation');
	const { id } = await uploadJpeg(page, filename);
	await expect(page.getByRole('link', { name: `Open ${filename}`, exact: true })).toBeVisible();

	const foreignContext = await browser.newContext({ baseURL });
	try {
		const foreignPage = await foreignContext.newPage();
		await signIn(foreignPage, foreign);

		await expect(
			foreignPage.getByRole('link', { name: `Open ${filename}`, exact: true })
		).toHaveCount(0);
		await expect(foreignPage.locator(`[data-asset-id="${id}"]`)).toHaveCount(0);

		const responses = await foreignPage.evaluate(async (assetId) => {
			const paths = [
				'/api/v1/assets',
				`/api/v1/assets/${assetId}`,
				`/api/v1/assets/${assetId}/original`,
				`/api/v1/assets/${assetId}/thumbnail`,
				`/api/v1/assets/trash/${assetId}/original`,
				`/api/v1/assets/trash/${assetId}/thumbnail`
			];
			return Promise.all(
				paths.map(async (path) => {
					const response = await fetch(path, {
						credentials: 'same-origin',
						cache: 'no-store'
					});
					const body =
						path === '/api/v1/assets' ? await response.json() : undefined;
					return { path, status: response.status, body };
				})
			);
		}, id);

		for (const response of responses) {
			const expected = response.path === '/api/v1/assets' ? 200 : 404;
			expect(response.status, response.path).toBe(expected);
		}
		const list = responses[0]?.body as
			| { items?: Array<{ id?: string }>; total?: number }
			| undefined;
		expect(list?.total ?? 0).toBe(0);
		expect(list?.items ?? []).toEqual([]);
	} finally {
		await foreignContext.close();
	}
});
