import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
	getMe: vi.fn(),
	login: vi.fn(),
	logout: vi.fn(),
	calls: [] as string[]
}));

vi.mock('#lib/api', async (importOriginal) => {
	const actual = await importOriginal<typeof import('#lib/api')>();
	return {
		...actual,
		getMe: (...args: Parameters<typeof actual.getMe>) => {
			api.calls.push('me');
			return api.getMe(...args);
		},
		login: (...args: Parameters<typeof actual.login>) => {
			api.calls.push('login');
			return api.login(...args);
		},
		logout: (...args: Parameters<typeof actual.logout>) => {
			api.calls.push('logout');
			return api.logout(...args);
		}
	};
});

import { ApiRequestError } from '#lib/api';
import { session } from '#lib/session';

function unauthorized(): ApiRequestError {
	return new ApiRequestError({
		status: 401,
		message: 'Your session has ended. Sign in again to continue.',
		kind: 'http'
	});
}

beforeEach(() => {
	api.calls.length = 0;
	api.getMe.mockReset();
	api.login.mockReset();
	api.logout.mockReset();
});

describe('session.signIn stale cookie recovery', () => {
	it('probes, clears a stale cookie, then logs in', async () => {
		api.getMe.mockRejectedValue(unauthorized());
		api.logout.mockRejectedValue(unauthorized());
		api.login.mockResolvedValue({
			user: {
				id: 'user-1',
				username: 'admin',
				role: 'admin',
				passwordChangeRequired: false
			},
			session: {
				id: 'session-1',
				expiresAt: '2026-12-12T00:00:00.000Z'
			},
			csrfToken: 'csrf-from-login'
		});

		const result = await session.signIn('admin', 'secret');

		expect(result).toMatchObject({
			ok: true,
			user: { username: 'admin' }
		});
		expect(api.calls).toEqual(['me', 'logout', 'login']);
	});

	it('surfaces the login 400 message instead of treating it as success', async () => {
		api.getMe.mockRejectedValue(unauthorized());
		api.logout.mockRejectedValue(unauthorized());
		api.login.mockRejectedValue(
			new ApiRequestError({
				status: 400,
				message:
					'The request could not be completed. Check the information and try again.',
				kind: 'http'
			})
		);

		const result = await session.signIn('admin', 'secret');

		expect(result.ok).toBe(false);
		if (result.ok) throw new Error('expected a failed sign-in');
		expect(result.error.status).toBe(400);
		expect(result.error.message).toBe(
			'The request could not be completed. Check the information and try again.'
		);
		expect(api.calls).toEqual(['me', 'logout', 'login']);
	});
});
