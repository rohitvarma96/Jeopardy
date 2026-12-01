/**
 * HTTP client for the Brain Brawlers API (Cloudflare Worker, server/). JSON in and out; failures
 * become `ApiRequestError`. Authenticated calls attach the access token and, on a 401, refresh the
 * session once and retry. The session itself lives in ./auth, which registers itself here.
 */

/** Staging by default; set EXPO_PUBLIC_API_URL to point a build at another API (for example `wrangler dev`). */
export const API_BASE_URL = (process.env.EXPO_PUBLIC_API_URL ?? 'https://brain-brawlers-api-staging.brain-brawlers-server.workers.dev').replace(/\/$/, '');

export class ApiRequestError extends Error {
  constructor(
    readonly status: number, readonly code: string, message: string,
    /** Extra fields the API sent with the error (for example `existingUsername`). */
    readonly details: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

/** True when the request never reached the API (offline, DNS, timeout). */
export const isNetworkError = (error: unknown) => !(error instanceof ApiRequestError);

type SessionProvider = { accessToken: () => Promise<string>; refresh: () => Promise<unknown> };
let session: SessionProvider | null = null;

/** Called once by ./auth so authenticated requests can get and renew tokens. */
export function registerSession(provider: SessionProvider) {
  session = provider;
}

type RequestOptions = { method?: string; body?: unknown; token?: string; timeoutMs?: number };

export async function requestJson<T>(path: string, { method, body, token, timeoutMs = 15_000 }: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method: method ?? (body === undefined ? 'GET' : 'POST'),
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
  if (response.status === 204) return undefined as T;
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = (payload as { error?: { code?: string; message?: string } & Record<string, unknown> } | null)?.error;
    throw new ApiRequestError(response.status, error?.code ?? 'http-error', error?.message ?? `Request failed (${response.status}).`, error ?? {});
  }
  return payload as T;
}

/** An authenticated request: refreshes the session and retries once if the access token is rejected. */
export async function apiRequest<T>(path: string, options: Omit<RequestOptions, 'token'> = {}): Promise<T> {
  if (!session) throw new Error('No account session. Sign in first.');
  try {
    return await requestJson<T>(path, { ...options, token: await session.accessToken() });
  } catch (error) {
    if (!(error instanceof ApiRequestError) || error.status !== 401) throw error;
    await session.refresh();
    return requestJson<T>(path, { ...options, token: await session.accessToken() });
  }
}
