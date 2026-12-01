import { createMiddleware } from 'hono/factory';

import type { AppEnv } from '../env';
import { unauthorized } from '../http';
import { findLiveUser } from './sessions';
import { verifyAccessToken } from './tokens';

/** Requires `Authorization: Bearer <access token>` for a live account; sets `userId`. */
export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
  const header = c.req.header('Authorization') ?? '';
  const match = /^Bearer (.+)$/.exec(header);
  const userId = match ? await verifyAccessToken(c.env, match[1]) : null;
  if (!userId) throw unauthorized('invalid-access-token', 'Sign in to continue.');
  if (!await findLiveUser(c.env.DB, userId)) throw unauthorized('account-unavailable', 'This account is no longer available.');
  c.set('userId', userId);
  await next();
});
