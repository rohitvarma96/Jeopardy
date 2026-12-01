import { Hono } from 'hono';

import type { AppEnv } from '../env';
import { badRequest, jsonBody } from '../http';
import { createUser, endSession, findIdentityUser, rotateSession, startSession } from './sessions';
import { sha256Hex } from './tokens';

/** 32+ random bytes from the app's install secret, base64url. */
const INSTALL_SECRET = /^[A-Za-z0-9_-]{43,128}$/;

export const authRoutes = new Hono<AppEnv>();

/**
 * Guest sign-in. The app sends its install secret (generated once and kept in secure storage); the
 * server keeps only its hash as the guest identity. The same secret always returns the same user,
 * so the guest survives app restarts. A new secret creates a new guest with an auto name.
 */
authRoutes.post('/guest', async (c) => {
  const body = await jsonBody(c.req.raw);
  const secret = body.installSecret;
  if (typeof secret !== 'string' || !INSTALL_SECRET.test(secret)) {
    throw badRequest('invalid-install-secret', 'installSecret must be 43-128 base64url characters.');
  }
  const subject = await sha256Hex(`guest:${secret}`);
  const existing = await findIdentityUser(c.env.DB, 'guest', subject);
  const user = existing ?? await createUser(c.env.DB, { provider: 'guest', subject }, true);
  return c.json({ ...(await startSession(c.env, user)), created: !existing }, existing ? 200 : 201);
});

function refreshTokenOf(body: Record<string, unknown>) {
  const token = body.refreshToken;
  if (typeof token !== 'string' || token.length < 20 || token.length > 200) {
    throw badRequest('invalid-refresh-token', 'refreshToken is required.');
  }
  return token;
}

/** Trades a refresh token for a new access token and a new (rotated) refresh token. */
authRoutes.post('/refresh', async (c) => {
  const token = refreshTokenOf(await jsonBody(c.req.raw));
  return c.json(await rotateSession(c.env, token));
});

/** Revokes the session. Idempotent. */
authRoutes.post('/logout', async (c) => {
  await endSession(c.env, refreshTokenOf(await jsonBody(c.req.raw)));
  return c.body(null, 204);
});
