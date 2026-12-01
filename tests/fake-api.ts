import { jest } from '@jest/globals';

/**
 * An in-memory stand-in for the Worker API (the real one is tested in server/ against workerd and
 * D1). It follows the same rules for guests, refresh rotation, provider linking, conflicts and
 * deletion, so the app's account flows can be tested without a network.
 */
export function fakeApi(signIn: { apple?: boolean; google?: boolean } = { apple: true }) {
  type User = { id: string; username: string; avatarId: string; isGuest: boolean; createdAt: number; deleted?: boolean };
  const users = new Map<string, User>();
  const identities = new Map<string, string>(); // `${provider}:${subject}` -> userId
  const refresh = new Map<string, { userId: string; used: boolean }>();
  const access = new Map<string, string>(); // access token -> userId
  const requests: { path: string; method: string; body: Record<string, unknown>; bearer: string | null }[] = [];
  let counter = 0;

  const json = (status: number, body: unknown) => ({ status, ok: status < 300, json: async () => body }) as Response;
  const fail = (status: number, code: string, extra: Record<string, unknown> = {}) => json(status, { error: { code, message: code, ...extra } });
  const newUser = (isGuest: boolean) => {
    const user = { id: `user-${users.size + 1}`, username: `Brawler${1000 + users.size}`, avatarId: 'initials', isGuest, createdAt: 1 };
    users.set(user.id, user);
    return user;
  };
  const session = (userId: string, status = 200, extra: Record<string, unknown> = {}) => {
    counter += 1;
    const token = `refresh-${counter}-${'x'.repeat(40)}`;
    const accessToken = `access-${counter}`;
    refresh.set(token, { userId, used: false });
    access.set(accessToken, userId);
    return json(status, {
      user: users.get(userId), accessToken, accessTokenExpiresAt: Date.now() + 15 * 60_000,
      refreshToken: token, refreshTokenExpiresAt: Date.now() + 60 * 86_400_000, ...extra,
    });
  };
  const providersOf = (userId: string) => [...identities].filter(([, id]) => id === userId).map(([key]) => key.split(':')[0]);
  const sha256 = (value: string) => jest.requireActual<{ createHash: (a: string) => { update: (v: string) => { digest: (e: string) => string } } }>('node:crypto')
    .createHash('sha256').update(value).digest('hex');

  const handle = async (url: string, init?: RequestInit) => {
    const path = url.replace(/^.*?\/v1/, '/v1');
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : {};
    const header = (init?.headers as Record<string, string> | undefined)?.Authorization ?? null;
    const bearer = header?.replace(/^Bearer /, '') ?? null;
    requests.push({ path, method, body, bearer });
    const current = bearer ? access.get(bearer) : undefined;
    if (bearer && (!current || users.get(current)?.deleted)) return fail(401, 'invalid-access-token');

    if (path === '/v1/auth/guest') {
      const key = `guest:${String(body.installSecret)}`;
      const existing = identities.get(key);
      if (existing && !users.get(existing)?.deleted) return session(existing);
      const user = newUser(true);
      identities.set(key, user.id);
      return session(user.id, 201);
    }
    if (path === '/v1/auth/refresh') {
      const entry = refresh.get(String(body.refreshToken));
      if (!entry || entry.used || users.get(entry.userId)?.deleted) return fail(401, 'refresh-token-reused');
      entry.used = true;
      return session(entry.userId);
    }
    if (path === '/v1/auth/logout') {
      const entry = refresh.get(String(body.refreshToken));
      if (entry) entry.used = true;
      return { status: 204, ok: true, json: async () => null } as Response;
    }
    if (path === '/v1/auth/apple' || path === '/v1/auth/google') {
      const provider = path.endsWith('apple') ? 'apple' : 'google';
      const token = String(body.idToken);
      // Fake ID tokens are "<provider>:<subject>:<nonce hash>"; Apple's nonce must match like the server checks.
      const [tokenProvider, subject, nonceHash] = token.split(':');
      if (tokenProvider !== provider) return fail(401, 'invalid-id-token');
      if (provider === 'apple' && nonceHash !== sha256(String(body.rawNonce))) return fail(401, 'invalid-id-token');
      const key = `${provider}:${subject}`;
      const owner = identities.get(key);
      if (owner) {
        if (current && current !== owner && body.mode !== 'switch') {
          return fail(409, 'identity-in-use', { existingUsername: users.get(owner)?.username });
        }
        return session(owner, 200, { outcome: !current ? 'signed-in' : current === owner ? 'already-linked' : 'switched' });
      }
      if (current) {
        identities.set(key, current);
        users.set(current, { ...users.get(current)!, isGuest: false });
        return session(current, 200, { outcome: 'linked' });
      }
      const user = newUser(false);
      identities.set(key, user.id);
      return session(user.id, 201, { outcome: 'created' });
    }
    if (path === '/v1/config') return json(200, { minAppVersion: '1.0.0', protocolVersion: 1, signIn });
    if (path === '/v1/me' && method === 'GET') {
      if (!current) return fail(401, 'invalid-access-token');
      return json(200, { user: users.get(current), providers: providersOf(current) });
    }
    if (path === '/v1/me' && method === 'DELETE') {
      if (!current) return fail(401, 'invalid-access-token');
      users.set(current, { ...users.get(current)!, deleted: true });
      for (const [key, id] of [...identities]) if (id === current) identities.delete(key);
      return json(200, { deleted: true, appleTokenRevoked: null });
    }
    return fail(404, 'not-found');
  };

  globalThis.fetch = jest.fn((url: string | URL | Request, init?: RequestInit) => handle(String(url), init)) as unknown as typeof fetch;
  return { users, identities, requests, sha256 };
}
