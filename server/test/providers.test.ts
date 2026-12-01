import { exportJWK, generateKeyPair, SignJWT, type CryptoKey } from 'jose';
import { env, exports } from 'cloudflare:workers';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { verifyGoogle } from '../src/auth/providers';
import { sha256Hex } from '../src/auth/tokens';

const worker = (exports as unknown as { default: Fetcher }).default;

type Session = {
  user: { id: string; username: string; isGuest: boolean };
  accessToken: string; refreshToken: string; outcome?: string;
};

const GOOGLE_AUD = 'test-web.apps.googleusercontent.com';
const APPLE_AUD = 'com.brainbrawl.app';
let googleKey: CryptoKey;
let appleKey: CryptoKey;
let strangerKey: CryptoKey;
const appleCalls: { path: string; form: URLSearchParams }[] = [];

beforeAll(async () => {
  const google = await generateKeyPair('RS256', { extractable: true });
  const apple = await generateKeyPair('RS256', { extractable: true });
  googleKey = google.privateKey;
  appleKey = apple.privateKey;
  strangerKey = (await generateKeyPair('RS256')).privateKey;
  const googleJwks = { keys: [{ ...(await exportJWK(google.publicKey)), kid: 'google-test', alg: 'RS256', use: 'sig' }] };
  const appleJwks = { keys: [{ ...(await exportJWK(apple.publicKey)), kid: 'apple-test', alg: 'RS256', use: 'sig' }] };
  // The Worker runs in the test's isolate: this stands in for Google's and Apple's servers.
  const original = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url === 'https://www.googleapis.com/oauth2/v3/certs') return Response.json(googleJwks);
    if (url === 'https://appleid.apple.com/auth/keys') return Response.json(appleJwks);
    if (url.startsWith('https://appleid.apple.com/auth/')) {
      const path = new URL(url).pathname;
      appleCalls.push({ path, form: new URLSearchParams(String(init?.body ?? '')) });
      return path === '/auth/token' ? Response.json({ refresh_token: `apple-refresh-${appleCalls.length}`, id_token: 'x' }) : new Response(null, { status: 200 });
    }
    return original(input, init);
  });
});
beforeEach(() => { appleCalls.length = 0; });
afterEach(() => { vi.clearAllMocks(); });

const now = () => Math.floor(Date.now() / 1000);

function googleToken(sub: string, overrides: { aud?: string; iss?: string; exp?: number; key?: CryptoKey; kid?: string; email?: string } = {}) {
  return new SignJWT({ email: overrides.email ?? `${sub}@gmail.com`, email_verified: true })
    .setProtectedHeader({ alg: 'RS256', kid: overrides.kid ?? 'google-test' })
    .setIssuer(overrides.iss ?? 'https://accounts.google.com').setAudience(overrides.aud ?? GOOGLE_AUD).setSubject(sub)
    .setIssuedAt(now() - 10).setExpirationTime(overrides.exp ?? now() + 3600).sign(overrides.key ?? googleKey);
}

async function appleToken(sub: string, rawNonce: string, overrides: { aud?: string; nonce?: string } = {}) {
  return new SignJWT({ nonce: overrides.nonce ?? await sha256Hex(rawNonce), email: `${sub}@privaterelay.appleid.com` })
    .setProtectedHeader({ alg: 'RS256', kid: 'apple-test' })
    .setIssuer('https://appleid.apple.com').setAudience(overrides.aud ?? APPLE_AUD).setSubject(sub)
    .setIssuedAt(now() - 10).setExpirationTime(now() + 600).sign(appleKey);
}

async function call(path: string, body?: unknown, token?: string, method?: string) {
  const response = await worker.fetch(`https://api.test${path}`, {
    method: method ?? (body === undefined ? 'GET' : 'POST'),
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, body: (text ? JSON.parse(text) : null) as Session & { error?: { code: string; existingUsername?: string } } };
}

const installSecret = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
  .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const guest = async () => (await call('/v1/auth/guest', { installSecret: installSecret() })).body;
const sub = () => `sub-${crypto.randomUUID()}`;

describe('Google sign-in', () => {
  it('a new Google identity without a session creates a full account; the same identity signs back in', async () => {
    const subject = sub();
    const first = await call('/v1/auth/google', { idToken: await googleToken(subject) });
    expect(first.status).toBe(201);
    expect(first.body).toMatchObject({ outcome: 'created', user: { isGuest: false } });
    const again = await call('/v1/auth/google', { idToken: await googleToken(subject) });
    expect(again.status).toBe(200);
    expect(again.body).toMatchObject({ outcome: 'signed-in', user: { id: first.body.user.id } });
    const me = await call('/v1/me', undefined, again.body.accessToken);
    expect(me.body).toMatchObject({ providers: ['google'] });
  });

  it('accepts any configured client ID (iOS, Android, Web)', async () => {
    const result = await call('/v1/auth/google', { idToken: await googleToken(sub(), { aud: 'test-ios.apps.googleusercontent.com' }) });
    expect(result.status).toBe(201);
  });

  it('rejects wrong audience, wrong issuer, expired, wrongly signed, unknown-key and malformed tokens', async () => {
    const subject = sub();
    const bad = [
      await googleToken(subject, { aud: 'someone-else.apps.googleusercontent.com' }),
      await googleToken(subject, { iss: 'https://evil.example.com' }),
      await googleToken(subject, { exp: now() - 60 }),
      await googleToken(subject, { key: strangerKey }),
      await googleToken(subject, { key: strangerKey, kid: 'unknown-key' }),
      'not.a.jwt-at-all-xxxxxxxxxxxx',
    ];
    for (const idToken of bad) {
      const result = await call('/v1/auth/google', { idToken });
      expect(result.status).toBe(401);
      expect(result.body.error?.code).toBe('invalid-id-token');
    }
    expect((await call('/v1/auth/google', {})).status).toBe(400);
    const nobody = await env.DB.prepare("SELECT COUNT(*) AS n FROM auth_identities WHERE subject = ?").bind(subject).first<{ n: number }>();
    expect(nobody?.n).toBe(0);
  });

  it('is reported as not set up when no client IDs are configured', async () => {
    await expect(verifyGoogle({ idToken: await googleToken(sub()) }, [])).rejects.toMatchObject({ status: 503, code: 'provider-not-configured' });
  });
});

describe('Apple sign-in', () => {
  it('verifies the nonce, keeps the first-authorization name and exchanges the code for a revocable token', async () => {
    const subject = sub();
    const rawNonce = crypto.randomUUID();
    const result = await call('/v1/auth/apple', {
      idToken: await appleToken(subject, rawNonce), rawNonce, authorizationCode: 'code-123',
      fullName: { givenName: 'Ada', familyName: 'Lovelace' },
    });
    expect(result.status).toBe(201);
    expect(appleCalls.map((entry) => entry.path)).toEqual(['/auth/token']);
    expect(appleCalls[0].form.get('code')).toBe('code-123');
    expect(appleCalls[0].form.get('client_secret')?.split('.')).toHaveLength(3);
    const identity = await env.DB.prepare('SELECT display_name, email, provider_refresh_token FROM auth_identities WHERE provider = ? AND subject = ?')
      .bind('apple', subject).first<{ display_name: string; email: string; provider_refresh_token: string }>();
    expect(identity).toEqual({ display_name: 'Ada Lovelace', email: `${subject}@privaterelay.appleid.com`, provider_refresh_token: 'apple-refresh-1' });
  });

  it('rejects a token whose nonce does not match, a missing nonce, and the wrong audience', async () => {
    const rawNonce = crypto.randomUUID();
    const mismatched = await call('/v1/auth/apple', { idToken: await appleToken(sub(), rawNonce, { nonce: 'f'.repeat(64) }), rawNonce });
    expect(mismatched.status).toBe(401);
    const missing = await call('/v1/auth/apple', { idToken: await appleToken(sub(), rawNonce) });
    expect(missing.status).toBe(400);
    const audience = await call('/v1/auth/apple', { idToken: await appleToken(sub(), rawNonce, { aud: 'host.exp.Exponent' }), rawNonce });
    expect(audience.status).toBe(401);
  });
});

describe('linking a guest', () => {
  it('a new identity attaches to the signed-in guest, which keeps its account and becomes linked', async () => {
    const session = await guest();
    const linked = await call('/v1/auth/google', { idToken: await googleToken(sub()) }, session.accessToken);
    expect(linked.status).toBe(200);
    expect(linked.body).toMatchObject({ outcome: 'linked', user: { id: session.user.id, username: session.user.username, isGuest: false } });
    const me = await call('/v1/me', undefined, linked.body.accessToken);
    expect(me.body).toMatchObject({ providers: ['guest', 'google'] });
    // Linking the same identity again is a no-op.
    const again = await call('/v1/auth/google', { idToken: await googleToken((await env.DB.prepare(
      "SELECT subject FROM auth_identities WHERE user_id = ? AND provider = 'google'").bind(session.user.id).first<{ subject: string }>())!.subject) }, linked.body.accessToken);
    expect(again.body.outcome).toBe('already-linked');
  });

  it("an identity owned by another account is a conflict, unless the player chooses to switch to it", async () => {
    const subject = sub();
    const owner = (await call('/v1/auth/google', { idToken: await googleToken(subject) })).body;
    const visitor = await guest();
    const conflict = await call('/v1/auth/google', { idToken: await googleToken(subject) }, visitor.accessToken);
    expect(conflict.status).toBe(409);
    expect(conflict.body.error).toMatchObject({ code: 'identity-in-use', existingUsername: owner.user.username });
    const switched = await call('/v1/auth/google', { idToken: await googleToken(subject), mode: 'switch' }, visitor.accessToken);
    expect(switched.status).toBe(200);
    expect(switched.body).toMatchObject({ outcome: 'switched', user: { id: owner.user.id } });
    // The guest is left behind untouched.
    const left = await call('/v1/me', undefined, visitor.accessToken);
    expect(left.body).toMatchObject({ user: { id: visitor.user.id, isGuest: true }, providers: ['guest'] });
  });

  it('a session that fails verification is rejected rather than ignored', async () => {
    const result = await call('/v1/auth/google', { idToken: await googleToken(sub()) }, 'garbage-token');
    expect(result.status).toBe(401);
    expect(result.body.error?.code).toBe('invalid-access-token');
  });
});

describe('account deletion', () => {
  it('soft-deletes and anonymises, revokes Apple and every session, and frees the identities', async () => {
    const subject = sub();
    const rawNonce = crypto.randomUUID();
    const session = (await call('/v1/auth/apple', { idToken: await appleToken(subject, rawNonce), rawNonce, authorizationCode: 'code-del' })).body;
    const linked = (await call('/v1/auth/google', { idToken: await googleToken(subject) }, session.accessToken)).body;
    const matchId = crypto.randomUUID();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO matches (id, mode, seed, rules_version, status, created_at) VALUES (?, 'quick', 1, 2, 'finished', 1)").bind(matchId),
      env.DB.prepare(`INSERT INTO match_players (match_id, seat, user_id, display_name, fighter_id, booster_ids)
        VALUES (?, 'player', ?, ?, 'arcane', '[]')`).bind(matchId, session.user.id, session.user.username),
    ]);
    appleCalls.length = 0;

    const deleted = await call('/v1/me', undefined, linked.accessToken, 'DELETE');
    expect(deleted.status).toBe(200);
    expect(deleted.body).toEqual({ deleted: true, appleTokenRevoked: true });
    expect(appleCalls.map((entry) => [entry.path, entry.form.get('token'), entry.form.get('token_type_hint')]))
      .toEqual([['/auth/revoke', 'apple-refresh-1', 'refresh_token']]);

    const user = await env.DB.prepare('SELECT username, deleted_at FROM users WHERE id = ?').bind(session.user.id).first<{ username: string; deleted_at: number }>();
    expect(user?.username).toBe(`deleted-${session.user.id}`);
    expect(user?.deleted_at).toBeGreaterThan(0);
    const history = await env.DB.prepare('SELECT user_id, display_name FROM match_players WHERE match_id = ?').bind(matchId).first();
    expect(history).toEqual({ user_id: null, display_name: 'Deleted player' });
    expect((await call('/v1/me', undefined, linked.accessToken)).status).toBe(401);
    expect((await call('/v1/auth/refresh', { refreshToken: linked.refreshToken })).status).toBe(401);
    expect((await call('/v1/auth/refresh', { refreshToken: session.refreshToken })).status).toBe(401);
    // The username and both identities are free again: the same Apple ID starts a brand-new account.
    const fresh = await call('/v1/auth/apple', { idToken: await appleToken(subject, rawNonce), rawNonce });
    expect(fresh.status).toBe(201);
    expect(fresh.body.user.id).not.toBe(session.user.id);
  });

  it('deleting a guest needs no Apple call and reports none', async () => {
    const session = await guest();
    const deleted = await call('/v1/me', undefined, session.accessToken, 'DELETE');
    expect(deleted.body).toEqual({ deleted: true, appleTokenRevoked: null });
    expect(appleCalls).toEqual([]);
  });
});
