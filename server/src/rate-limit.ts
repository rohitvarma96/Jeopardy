import { createMiddleware } from 'hono/factory';

import type { AppEnv, Env } from './env';
import { ApiError } from './http';

/**
 * Request limits (online plan, Phase 12), counted per minute by Cloudflare's rate-limit bindings
 * (wrangler.jsonc `ratelimits`; keep these numbers in step with it):
 * - sign-in and guest accounts, per network address, before there is an account to count;
 * - every signed-in request, per player. The app's busiest normal use, the Open challenge search,
 *   polls about 30 times a minute.
 * The bindings count per Cloudflare location and are approximate: they stop floods, not single
 * extra requests. Without a binding (or if it fails) requests go through.
 */
export const RATE_LIMITS = { SIGN_IN_LIMITER: 30, PLAYER_LIMITER: 120 } as const;
export type LimiterName = keyof typeof RATE_LIMITS;

export async function withinLimit(env: Env, limiter: LimiterName, key: string): Promise<boolean> {
  const binding = env[limiter];
  if (!binding) return true;
  try {
    return (await binding.limit({ key })).success;
  } catch (error) {
    console.error('Rate limiter failed; letting the request through', limiter, error);
    return true;
  }
}

export const tooManyRequests = () =>
  new ApiError(429, 'rate-limited', 'Too many requests. Wait a minute and try again.', { retryAfterSeconds: 60 });

/** Sign-in and new guest accounts, per network address (Cloudflare sets CF-Connecting-IP). */
export const signInLimit = createMiddleware<AppEnv>(async (c, next) => {
  const address = c.req.header('CF-Connecting-IP');
  if (address && !(await withinLimit(c.env, 'SIGN_IN_LIMITER', `ip:${address}`))) throw tooManyRequests();
  await next();
});
