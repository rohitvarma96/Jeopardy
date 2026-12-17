import { createMiddleware } from 'hono/factory';

import type { AppEnv } from '../env';
import { unauthorized } from '../http';
import { tooManyRequests, withinLimit } from '../rate-limit';
import { findLiveUser } from './sessions';
import { verifyAccessToken } from './tokens';

/**
 * Requires `Authorization: Bearer <access token>` for a live account; sets `userId`. Each player
 * gets PLAYER_LIMITER's requests a minute (src/rate-limit.ts).
 */
export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
  const header = c.req.header('Authorization') ?? '';
  const match = /^Bearer (.+)$/.exec(header);
  const userId = match ? await verifyAccessToken(c.env, match[1]) : null;
  if (!userId) throw unauthorized('invalid-access-token', 'Sign in to continue.');
  if (!await findLiveUser(c.env.DB, userId)) throw unauthorized('account-unavailable', 'This account is no longer available.');
  if (!await withinLimit(c.env, 'PLAYER_LIMITER', `user:${userId}`)) throw tooManyRequests();
  c.set('userId', userId);
  await next();
});
