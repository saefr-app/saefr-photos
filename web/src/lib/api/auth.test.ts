import { afterEach, describe, expect, it, vi } from 'vitest';

import { updateTrashRetention } from './auth';
import { clearCsrfToken, setCsrfToken } from './csrf';
import { ApiRequestError } from './errors';

function jsonResponse(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { 'content-type': 'application/json' }
	});
}

function mockFetch(response: Response) {
	const fetchMock = vi.fn().mockResolvedValue(response);
	vi.stubGlobal('fetch', fetchMock);
	return fetchMock;
}

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
	clearCsrfToken();
});

describe('updateTrashRetention', () => {
	it('patches /me with the CSRF token and exact body', async () => {
		setCsrfToken('csrf-retention');
		const settings = {
			trashRetentionDays: 14,
			trashRetentionDefaultDays: 30,
			trashRetentionOverrideDays: 14
		};
		const fetchMock = mockFetch(jsonResponse(settings));

		const result = await updateTrashRetention(14);

		expect(fetchMock).toHaveBeenCalledTimes(1);
		const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
		const headers = init.headers as Record<string, string>;
		expect(url).toBe('/api/v1/me');
		expect(init.method).toBe('PATCH');
		expect(init.credentials).toBe('same-origin');
		expect(init.cache).toBe('no-store');
		expect(init.body).toBe(JSON.stringify({ trashRetentionDays: 14 }));
		expect(headers['Content-Type']).toBe('application/json');
		expect(headers['X-CSRF-Token']).toBe('csrf-retention');
		expect(headers.Cookie).toBeUndefined();
		expect(result).toEqual(settings);
	});

	it('sends null to inherit the deployment default', async () => {
		const fetchMock = mockFetch(
			jsonResponse({
				trashRetentionDays: 30,
				trashRetentionDefaultDays: 30,
				trashRetentionOverrideDays: null
			})
		);
		await updateTrashRetention(null);
		const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
		expect(init.body).toBe(JSON.stringify({ trashRetentionDays: null }));
	});

	it('maps invalid updates to a safe error without retrying', async () => {
		const fetchMock = mockFetch(
			jsonResponse(
				{ statusCode: 400, message: 'INTERNAL DETAIL', error: 'Bad Request' },
				400
			)
		);
		const error = await updateTrashRetention(5000).catch((caught) => caught);
		expect(error).toBeInstanceOf(ApiRequestError);
		expect(error.api.status).toBe(400);
		expect(error.api.message).not.toContain('INTERNAL');
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});
});
