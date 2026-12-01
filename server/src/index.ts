import { Hono } from 'hono';
import { cors } from 'hono/cors';

import { requireAuth } from './auth/middleware';
import { authRoutes } from './auth/routes';
import { findLiveUser, publicUser } from './auth/sessions';
import type { AppEnv } from './env';
import { ApiError } from './http';

/** Bumped when the client/server protocol changes incompatibly (Phase 12 force-update screen). */
export const PROTOCOL_VERSION = 1;

const app = new Hono<AppEnv>();

// The API uses bearer tokens, never cookies, so any origin (the web build included) may call it.
app.use('/v1/*', cors({ origin: '*', allowHeaders: ['Authorization', 'Content-Type'], allowMethods: ['GET', 'POST', 'PUT', 'DELETE'] }));

app.route('/v1/auth', authRoutes);

app.get('/v1/config', (c) => c.json({
  environment: c.env.ENVIRONMENT,
  minAppVersion: c.env.MIN_APP_VERSION,
  protocolVersion: PROTOCOL_VERSION,
}));

app.get('/v1/me', requireAuth, async (c) => {
  const user = await findLiveUser(c.env.DB, c.get('userId'));
  if (!user) throw new ApiError(401, 'account-unavailable', 'This account is no longer available.');
  const identities = await c.env.DB.prepare('SELECT provider FROM auth_identities WHERE user_id = ? ORDER BY created_at')
    .bind(user.id).all<{ provider: string }>();
  return c.json({ user: publicUser(user), providers: identities.results.map((row) => row.provider) });
});

app.notFound((c) => c.json({ error: { code: 'not-found', message: 'No such endpoint.' } }, 404));

app.onError((error, c) => {
  if (error instanceof ApiError) return c.json({ error: { code: error.code, message: error.message } }, error.status);
  console.error('Unhandled API error', error);
  return c.json({ error: { code: 'internal', message: 'Something went wrong.' } }, 500);
});

export default app;
