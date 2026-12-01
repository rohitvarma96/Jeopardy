import { beforeEach, describe, expect, jest, test } from '@jest/globals';

import { apiRequest } from '../src/services/api';
import { accessToken, connect, INSTALL_SECRET_KEY, REFRESH_TOKEN_KEY, refreshSession, signOut } from '../src/services/auth';
import { secureStorage } from '../src/services/secure-storage';
import { useAccountStore } from '../src/store/account-store';

/** A tiny in-memory stand-in for the Worker's auth API (the real one is tested in server/). */
function fakeApi() {
  const guests = new Map<string, string>();
  const refresh = new Map<string, { userId: string; used: boolean }>();
  const users = new Map<string, { id: string; username: string; avatarId: string; isGuest: boolean; createdAt: number }>();
  let counter = 0;
  const calls: string[] = [];
  const session = (userId: string, status = 200) => {
    const token = `refresh-${++counter}-${'x'.repeat(40)}`;
    refresh.set(token, { userId, used: false });
    return json(status, {
      user: users.get(userId), accessToken: `access-${counter}`, accessTokenExpiresAt: Date.now() + 15 * 60_000,
      refreshToken: token, refreshTokenExpiresAt: Date.now() + 60 * 86_400_000,
    });
  };
  const json = (status: number, body: unknown) => ({ status, ok: status < 300, json: async () => body }) as Response;
  const handler = async (url: string, init?: RequestInit) => {
    const path = url.replace(/^.*?\/v1/, '/v1');
    calls.push(path);
    const body = init?.body ? JSON.parse(String(init.body)) as Record<string, string> : {};
    if (path === '/v1/auth/guest') {
      let userId = guests.get(body.installSecret);
      if (!userId) {
        userId = `user-${guests.size + 1}`;
        guests.set(body.installSecret, userId);
        users.set(userId, { id: userId, username: `Brawler${1000 + guests.size}`, avatarId: 'initials', isGuest: true, createdAt: 1 });
        return session(userId, 201);
      }
      return session(userId);
    }
    if (path === '/v1/auth/refresh') {
      const entry = refresh.get(body.refreshToken);
      if (!entry || entry.used) return json(401, { error: { code: 'refresh-token-reused', message: 'Sign in again.' } });
      entry.used = true;
      return session(entry.userId);
    }
    if (path === '/v1/auth/logout') return { status: 204, ok: true, json: async () => null } as Response;
    if (path === '/v1/me') {
      const token = (init?.headers as Record<string, string>).Authorization;
      const userId = [...refresh.values()].at(-1)?.userId;
      return token?.startsWith('Bearer access-')
        ? json(200, { ok: true, token, user: userId ? users.get(userId) : undefined, providers: ['guest'] })
        : json(401, { error: { code: 'invalid-access-token', message: 'no' } });
    }
    return json(404, {});
  };
  globalThis.fetch = jest.fn((url: string | URL | Request, init?: RequestInit) => handler(String(url), init)) as unknown as typeof fetch;
  return { calls, guests, refresh };
}

beforeEach(async () => { await signOut(); });

describe('guest account client', () => {
  test('the first launch creates a guest from a new install secret and saves only a refresh token', async () => {
    const api = fakeApi();
    const user = await connect();
    expect(user).toMatchObject({ isGuest: true, username: expect.stringMatching(/^Brawler\d+$/) });
    expect(api.calls).toEqual(['/v1/auth/guest']);
    const secret = await secureStorage.get(INSTALL_SECRET_KEY);
    expect(secret).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(await secureStorage.get(REFRESH_TOKEN_KEY)).toMatch(/^refresh-/);
  });

  test('a restart restores the same guest from the saved session; a lost session falls back to the install secret', async () => {
    const api = fakeApi();
    const first = await connect();
    // Restart: memory is gone, secure storage remains.
    const again = await connect();
    expect(again.id).toBe(first.id);
    expect(api.calls).toEqual(['/v1/auth/guest', '/v1/auth/refresh']);
    // The server revoked the session: the install secret still finds the same guest.
    api.refresh.forEach((entry) => { entry.used = true; });
    const restored = await connect();
    expect(restored.id).toBe(first.id);
    expect(api.guests.size).toBe(1);
  });

  test('concurrent refreshes share one request, so a rotated token is never presented twice', async () => {
    const api = fakeApi();
    await connect();
    const [a, b, c] = await Promise.all([refreshSession(), refreshSession(), refreshSession()]);
    expect(a).toEqual(b);
    expect(b).toEqual(c);
    expect(api.calls.filter((path) => path === '/v1/auth/refresh')).toHaveLength(1);
    expect(await accessToken()).toMatch(/^access-/);
  });

  test('an authenticated request refreshes once and retries after a 401', async () => {
    fakeApi();
    await connect();
    const original = globalThis.fetch;
    let rejected = false;
    globalThis.fetch = jest.fn(async (url: string | URL | Request, init?: RequestInit) => {
      if (String(url).endsWith('/v1/me') && !rejected) {
        rejected = true;
        return { status: 401, ok: false, json: async () => ({ error: { code: 'invalid-access-token', message: 'expired' } }) } as Response;
      }
      return original(url, init);
    }) as unknown as typeof fetch;
    await expect(apiRequest('/v1/me')).resolves.toMatchObject({ ok: true });
    expect(rejected).toBe(true);
  });

  test('sign-out forgets the session but keeps the install secret', async () => {
    const api = fakeApi();
    await connect();
    const secret = await secureStorage.get(INSTALL_SECRET_KEY);
    await signOut();
    expect(await secureStorage.get(REFRESH_TOKEN_KEY)).toBeNull();
    expect(await secureStorage.get(INSTALL_SECRET_KEY)).toBe(secret);
    expect(api.calls).toContain('/v1/auth/logout');
  });
});

describe('account store', () => {
  test('offline keeps the app usable and reports it; a retry connects the guest', async () => {
    await useAccountStore.getState().connect();
    expect(useAccountStore.getState()).toMatchObject({ status: 'offline', user: null });
    expect(useAccountStore.getState().error).toMatch(/Practice still works/);
    fakeApi();
    await useAccountStore.getState().connect();
    expect(useAccountStore.getState()).toMatchObject({ status: 'online', user: { isGuest: true } });
  });
});
