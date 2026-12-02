import { SignJWT } from 'jose';
import { env, exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';

import { AUDIENCE, ISSUER } from '../src/auth/tokens';

const worker = (exports as unknown as { default: Fetcher }).default;

type Session = {
  user: { id: string; username: string; avatarId: string; isGuest: boolean; createdAt: number };
  accessToken: string;
  accessTokenExpiresAt: number;
  refreshToken: string;
  refreshTokenExpiresAt: number;
  created?: boolean;
};

function call(path: string, init: { method?: string; body?: unknown; token?: string } = {}) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (init.token) headers.Authorization = `Bearer ${init.token}`;
  return worker.fetch(`https://api.test${path}`, {
    method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
}

const secret = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

async function guest(installSecret = secret()) {
  const response = await call('/v1/auth/guest', { body: { installSecret } });
  return { response, session: await response.json() as Session, installSecret };
}

async function refresh(refreshToken: string) {
  const response = await call('/v1/auth/refresh', { body: { refreshToken } });
  return { response, body: await response.json() as Session & { error?: { code: string } } };
}

describe('guest accounts', () => {
  it('a new install secret creates a guest with an auto name and a session', async () => {
    const { response, session } = await guest();
    expect(response.status).toBe(201);
    expect(session.created).toBe(true);
    expect(session.user).toMatchObject({ isGuest: true, avatarId: 'initials' });
    expect(session.user.username).toMatch(/^Brawler\d{4}$/);
    expect(session.accessToken.split('.')).toHaveLength(3);
    expect(session.refreshToken.length).toBeGreaterThanOrEqual(43);
    expect(session.accessTokenExpiresAt - Date.now()).toBeLessThanOrEqual(15 * 60 * 1000);
    expect(session.refreshTokenExpiresAt - Date.now()).toBeGreaterThan(59 * 24 * 60 * 60 * 1000);
  });

  it('the same install secret always returns the same guest (it survives an app restart)', async () => {
    const first = await guest();
    const again = await guest(first.installSecret);
    expect(again.response.status).toBe(200);
    expect(again.session.created).toBe(false);
    expect(again.session.user).toEqual(first.session.user);
    expect(again.session.refreshToken).not.toBe(first.session.refreshToken);
    const other = await guest();
    expect(other.session.user.id).not.toBe(first.session.user.id);
  });

  it('only a hash of the install secret is stored, and only hashes of refresh tokens', async () => {
    const { session, installSecret } = await guest();
    const identity = await env.DB.prepare('SELECT subject FROM auth_identities WHERE user_id = ?').bind(session.user.id).first<{ subject: string }>();
    expect(identity?.subject).toMatch(/^[0-9a-f]{64}$/);
    expect(identity?.subject).not.toContain(installSecret);
    const stored = await env.DB.prepare('SELECT token_hash FROM refresh_tokens WHERE user_id = ?').bind(session.user.id).all<{ token_hash: string }>();
    expect(stored.results.map((row) => row.token_hash)).not.toContain(session.refreshToken);
  });

  it.each([undefined, '', 'short', 'x'.repeat(200), 'has spaces and symbols !!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!'])(
    'rejects an install secret of %s', async (installSecret) => {
      const response = await call('/v1/auth/guest', { body: { installSecret } });
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: { code: 'invalid-install-secret', message: expect.any(String) } });
    },
  );

  it('rejects a body that is not JSON', async () => {
    const response = await worker.fetch('https://api.test/v1/auth/guest', { method: 'POST', body: 'nope' });
    expect(response.status).toBe(400);
  });
});

describe('access tokens and /v1/me', () => {
  it('a valid access token reads the account', async () => {
    const { session } = await guest();
    const response = await call('/v1/me', { token: session.accessToken });
    expect(response.status).toBe(200);
    // Phase 6 adds the account's progression (tested in progression.test.ts).
    expect(await response.json()).toEqual({ user: session.user, providers: ['guest'], progression: expect.objectContaining({ level: 1 }) });
  });

  it('missing, malformed, forged and expired access tokens are rejected', async () => {
    const { session } = await guest();
    const key = new TextEncoder().encode(env.JWT_SECRET);
    const now = Math.floor(Date.now() / 1000);
    const expired = await new SignJWT({ typ: 'access' }).setProtectedHeader({ alg: 'HS256' }).setSubject(session.user.id)
      .setIssuer(ISSUER).setAudience(AUDIENCE).setIssuedAt(now - 3600).setExpirationTime(now - 1800).sign(key);
    const forged = await new SignJWT({ typ: 'access' }).setProtectedHeader({ alg: 'HS256' }).setSubject(session.user.id)
      .setIssuer(ISSUER).setAudience(AUDIENCE).setIssuedAt(now).setExpirationTime(now + 600)
      .sign(new TextEncoder().encode('another-secret-of-sufficient-length-000000'));
    const wrongType = await new SignJWT({ typ: 'refresh' }).setProtectedHeader({ alg: 'HS256' }).setSubject(session.user.id)
      .setIssuer(ISSUER).setAudience(AUDIENCE).setIssuedAt(now).setExpirationTime(now + 600).sign(key);
    for (const token of [undefined, 'garbage', expired, forged, wrongType, session.refreshToken]) {
      const response = await call('/v1/me', { token });
      expect(response.status).toBe(401);
      expect(await response.json()).toMatchObject({ error: { code: 'invalid-access-token' } });
    }
  });

  it('a deleted account can no longer use its tokens', async () => {
    const { session } = await guest();
    await env.DB.prepare('UPDATE users SET deleted_at = ? WHERE id = ?').bind(Date.now(), session.user.id).run();
    expect((await call('/v1/me', { token: session.accessToken })).status).toBe(401);
    expect((await refresh(session.refreshToken)).response.status).toBe(401);
  });
});

describe('refresh rotation and revocation', () => {
  it('refresh returns a new access token and a new refresh token; the new one keeps working', async () => {
    const { session } = await guest();
    const first = await refresh(session.refreshToken);
    expect(first.response.status).toBe(200);
    expect(first.body.user).toEqual(session.user);
    expect(first.body.refreshToken).not.toBe(session.refreshToken);
    expect((await call('/v1/me', { token: first.body.accessToken })).status).toBe(200);
    const second = await refresh(first.body.refreshToken);
    expect(second.response.status).toBe(200);
  });

  it('reusing a rotated refresh token is rejected and revokes the whole session', async () => {
    const { session } = await guest();
    const rotated = await refresh(session.refreshToken);
    const replay = await refresh(session.refreshToken);
    expect(replay.response.status).toBe(401);
    expect(replay.body.error?.code).toBe('refresh-token-reused');
    // The legitimate holder's newer token is revoked too: the family is gone.
    const after = await refresh(rotated.body.refreshToken);
    expect(after.response.status).toBe(401);
    expect(after.body.error?.code).toBe('refresh-token-reused');
  });

  it('two concurrent uses of one refresh token cannot both win', async () => {
    const { session } = await guest();
    const results = await Promise.all([refresh(session.refreshToken), refresh(session.refreshToken)]);
    expect(results.filter((result) => result.response.status === 200).length).toBeLessThanOrEqual(1);
    const live = await env.DB.prepare('SELECT COUNT(*) AS n FROM refresh_tokens WHERE user_id = ? AND revoked_at IS NULL')
      .bind(session.user.id).first<{ n: number }>();
    expect(live?.n).toBeLessThanOrEqual(1);
  });

  it('logout revokes the session; refreshing afterwards fails, and logout is idempotent', async () => {
    const { session, installSecret } = await guest();
    const out = await call('/v1/auth/logout', { body: { refreshToken: session.refreshToken } });
    expect(out.status).toBe(204);
    expect((await refresh(session.refreshToken)).response.status).toBe(401);
    expect((await call('/v1/auth/logout', { body: { refreshToken: session.refreshToken } })).status).toBe(204);
    // Signing in again with the same install secret starts a fresh session for the same guest.
    const back = await guest(installSecret);
    expect(back.response.status).toBe(200);
    expect(back.session.user.id).toBe(session.user.id);
    expect((await refresh(back.session.refreshToken)).response.status).toBe(200);
  });

  it('an expired or unknown refresh token is rejected', async () => {
    const { session } = await guest();
    await env.DB.prepare('UPDATE refresh_tokens SET expires_at = ? WHERE user_id = ?').bind(Date.now() - 1, session.user.id).run();
    const expired = await refresh(session.refreshToken);
    expect(expired.response.status).toBe(401);
    expect(expired.body.error?.code).toBe('refresh-token-expired');
    const unknown = await refresh(secret());
    expect(unknown.body.error?.code).toBe('invalid-refresh-token');
  });
});

describe('config and routing', () => {
  it('GET /v1/config reports the minimum app version and protocol', async () => {
    const response = await call('/v1/config');
    expect(response.status).toBe(200);
    // The test runtime configures both providers (vitest.config.ts); real environments start with neither.
    expect(await response.json()).toEqual({
      environment: 'development', minAppVersion: '1.0.0', protocolVersion: 1, signIn: { google: true, apple: true },
    });
  });

  it('unknown routes are 404 JSON, and CORS allows the web build', async () => {
    const missing = await call('/v1/nope');
    expect(missing.status).toBe(404);
    const preflight = await worker.fetch('https://api.test/v1/me', {
      method: 'OPTIONS', headers: { Origin: 'http://localhost:8081', 'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'authorization' },
    });
    expect(preflight.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(preflight.headers.get('Access-Control-Allow-Headers')?.toLowerCase()).toContain('authorization');
  });
});
