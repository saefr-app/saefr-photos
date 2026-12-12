import { DEMO_MODE } from '#lib/demo/flag';
import { getCsrfToken } from './csrf';
import {
	ApiRequestError,
	apiErrorForResponse,
	statusMessage
} from './errors';
import type { DetailedResponse } from './types';

const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export interface RequestOptions {
	method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
	/** A defined value is serialized as JSON. `undefined` sends no body at all. */
	body?: unknown;
	headers?: Record<string, string>;
	/** Login is the one unsafe request that must not carry the session CSRF token. */
	csrf?: boolean;
	/** Lets callers abandon a superseded read (for example a stale detail fetch). */
	signal?: AbortSignal;
}

function parseJson(text: string): unknown {
	if (!text) return undefined;
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
}

/**
 * The single browser transport. It never retries, never sets a Cookie header,
 * and never reads a response body for private media.
 */
export async function request<T>(
	path: string,
	options: RequestOptions = {}
): Promise<T> {
	if (DEMO_MODE) {
		const m = await import('#lib/demo/handler');
		return (await m.handleRequest<T>(path, options)).data;
	}
	return (await requestDetailed<T>(path, options)).data;
}

/**
 * Same request rules as `request`, but preserves the response status, ETag and
 * Location. Lifecycle mutations need the strong ETag the server returns so the
 * next action (for example Undo) uses the fresh version. A 204 still resolves
 * with `data: undefined`.
 */
export async function requestDetailed<T>(
	path: string,
	options: RequestOptions = {}
): Promise<DetailedResponse<T>> {
	if (DEMO_MODE) {
		const m = await import('#lib/demo/handler');
		return m.handleRequestDetailed<T>(path, options);
	}
	const method = options.method ?? 'GET';
	const headers: Record<string, string> = { ...options.headers };
	let body: string | undefined;

	if (options.body !== undefined) {
		headers['Content-Type'] = 'application/json';
		body = JSON.stringify(options.body);
	}

	if (UNSAFE_METHODS.has(method) && options.csrf !== false) {
		const token = getCsrfToken();
		if (token) headers['X-CSRF-Token'] = token;
	}

	let response: Response;
	try {
		response = await fetch(path, {
			method,
			headers,
			body,
			credentials: 'same-origin',
			cache: 'no-store',
			signal: options.signal
		});
	} catch {
		throw new ApiRequestError({
			status: 0,
			message: statusMessage(0),
			kind: 'network'
		});
	}

	const meta = {
		status: response.status,
		etag: response.headers.get('etag'),
		location: response.headers.get('location')
	};

	if (response.status === 204) {
		return { data: undefined as T, ...meta };
	}
	if (!response.ok) throw new ApiRequestError(apiErrorForResponse(response));

	const text = await response.text();
	return { data: parseJson(text) as T, ...meta };
}

/**
 * POST one multipart body with the same rules as `request`: same-origin
 * credentials, no browser cache, no retries and CSRF on the unsafe method.
 * The browser owns the multipart `Content-Type` boundary, so it is never set
 * here. One caller supplies one `file` part.
 */
export interface FormRequestOptions {
	/** Abort an unanswered request so the caller can mark it uncertain. */
	timeoutMs?: number;
}

function timeoutSignal(milliseconds?: number): AbortSignal | undefined {
	if (
		milliseconds === undefined ||
		typeof AbortSignal === 'undefined' ||
		typeof AbortSignal.timeout !== 'function'
	) {
		return undefined;
	}
	return AbortSignal.timeout(milliseconds);
}

export async function requestForm<T>(
	path: string,
	form: FormData,
	options: FormRequestOptions = {}
): Promise<T> {
	if (DEMO_MODE) {
		const m = await import('#lib/demo/handler');
		return m.handleRequestForm<T>(path, form, options);
	}
	const headers: Record<string, string> = {};
	const token = getCsrfToken();
	if (token) headers['X-CSRF-Token'] = token;

	let response: Response;
	try {
		response = await fetch(path, {
			method: 'POST',
			headers,
			body: form,
			credentials: 'same-origin',
			cache: 'no-store',
			signal: timeoutSignal(options.timeoutMs)
		});
	} catch {
		throw new ApiRequestError({
			status: 0,
			message: statusMessage(0),
			kind: 'network'
		});
	}

	if (response.status === 204) return undefined as T;
	if (!response.ok) throw new ApiRequestError(apiErrorForResponse(response));

	let text: string;
	try {
		text = await response.text();
	} catch {
		// The server may already have committed the upload. A failed body read
		// is therefore an uncertain outcome, never a retryable client failure.
		throw new ApiRequestError({
			status: 0,
			message: statusMessage(0),
			kind: 'network'
		});
	}
	return parseJson(text) as T;
}

/**
 * GET binary media with the same rules as `request`: same-origin credentials,
 * no browser cache, no retries and no CSRF. The body is never parsed as JSON.
 */
export async function requestBlob(path: string): Promise<Blob> {
	if (DEMO_MODE) {
		const m = await import('#lib/demo/handler');
		return m.handleRequestBlob(path);
	}
	let response: Response;
	try {
		response = await fetch(path, {
			method: 'GET',
			credentials: 'same-origin',
			cache: 'no-store'
		});
	} catch {
		throw new ApiRequestError({
			status: 0,
			message: statusMessage(0),
			kind: 'network'
		});
	}

	if (!response.ok) throw new ApiRequestError(apiErrorForResponse(response));

	try {
		return await response.blob();
	} catch {
		throw new ApiRequestError({
			status: 0,
			message: statusMessage(0),
			kind: 'network'
		});
	}
}
