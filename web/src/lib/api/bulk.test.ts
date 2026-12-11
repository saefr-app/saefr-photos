import { afterEach, describe, expect, it, vi } from 'vitest';

import {
	bulkDeleteAssets,
	bulkRestoreAssets,
	bulkTrashAssets
} from './assets';
import { clearCsrfToken, setCsrfToken } from './csrf';
import { ApiRequestError } from './errors';

const FIRST = '11111111-1111-4111-8111-111111111111';
const SECOND = '22222222-2222-4222-8222-222222222222';

function jsonResponse(
	body: unknown,
	status = 200,
	headers: Record<string, string> = {}
): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { 'content-type': 'application/json', ...headers }
	});
}

function mockFetch(response: Response) {
	const fetchMock = vi.fn().mockResolvedValue(response);
	vi.stubGlobal('fetch', fetchMock);
	return fetchMock;
}

function callOf(fetchMock: ReturnType<typeof vi.fn>) {
	const call = fetchMock.mock.calls[0];
	if (!call) throw new Error('fetch was not called');
	const [url, init] = call as [string, RequestInit];
	return {
		url,
		init,
		headers: (init.headers ?? {}) as Record<string, string>
	};
}

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
	clearCsrfToken();
});

describe.each([
	['trash', bulkTrashAssets],
	['restore', bulkRestoreAssets],
	['delete', bulkDeleteAssets]
] as const)('bulk %s', (action, call) => {
	const result = {
		affectedIds: [FIRST],
		requestedCount: 2,
		affectedCount: 1
	};

	it('POSTs the exact ID list as JSON with CSRF and no retry', async () => {
		setCsrfToken('csrf-bulk');
		const fetchMock = mockFetch(jsonResponse(result));

		await expect(call([FIRST, SECOND])).resolves.toEqual(result);

		const { url, init, headers } = callOf(fetchMock);
		expect(url).toBe(`/api/v1/assets/${action}`);
		expect(init.method).toBe('POST');
		expect(init.body).toBe(JSON.stringify({ ids: [FIRST, SECOND] }));
		expect(headers['Content-Type']).toBe('application/json');
		expect(headers['X-CSRF-Token']).toBe('csrf-bulk');
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});

	it('surfaces a safe server error without leaking the body', async () => {
		mockFetch(
			jsonResponse(
				{ statusCode: 400, message: 'Invalid request', error: 'Bad Request' },
				400
			)
		);

		const error = await call([FIRST]).catch((caught) => caught);
		expect(error).toBeInstanceOf(ApiRequestError);
		expect((error as ApiRequestError).api.status).toBe(400);
		expect((error as ApiRequestError).api.message).toBe(
			'The request could not be completed. Check the information and try again.'
		);
	});
});
