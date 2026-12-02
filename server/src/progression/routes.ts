import { Hono } from 'hono';

import { requireAuth } from '../auth/middleware';
import { findLiveUser, publicUser } from '../auth/sessions';
import type { AppEnv } from '../env';
import { ApiError, badRequest, jsonBody } from '../http';
import { openCapsule } from './capsules';
import { grantSampleMatch, type SampleResult } from './dev';
import { findMatch, HISTORY_LIMIT, listMatches } from './history';
import { loadProgression, updateMe } from './profile';

/** Server-owned progression (Phase 6): the account, its progression, match history and chests. */
export const progressionRoutes = new Hono<AppEnv>();

/** The account, its sign-in providers and its progression. */
progressionRoutes.get('/me', requireAuth, async (c) => {
  const userId = c.get('userId');
  const user = await findLiveUser(c.env.DB, userId);
  if (!user) throw new ApiError(401, 'account-unavailable', 'This account is no longer available.');
  const identities = await c.env.DB.prepare('SELECT provider FROM auth_identities WHERE user_id = ? ORDER BY created_at')
    .bind(user.id).all<{ provider: string }>();
  return c.json({
    user: publicUser(user), providers: identities.results.map((row) => row.provider),
    progression: await loadProgression(c.env.DB, userId),
  });
});

/** Rename, change avatar, equip a Brawler or a loadout. Returns the account and its progression. */
progressionRoutes.put('/me', requireAuth, async (c) => {
  const userId = c.get('userId');
  const user = await updateMe(c.env.DB, userId, await jsonBody(c.req.raw));
  return c.json({ user, progression: await loadProgression(c.env.DB, userId) });
});

/** Finished matches, newest first (`?limit=` up to 50, `?before=` an end time to page back). */
progressionRoutes.get('/matches', requireAuth, async (c) => {
  const limit = Number(c.req.query('limit') ?? HISTORY_LIMIT), before = c.req.query('before');
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > HISTORY_LIMIT) throw badRequest('invalid-limit', `Use a limit from 1 to ${HISTORY_LIMIT}.`);
  if (before !== undefined && !Number.isSafeInteger(Number(before))) throw badRequest('invalid-before', 'before must be a time in milliseconds.');
  return c.json({ matches: await listMatches(c.env.DB, c.get('userId'), { limit, before: before === undefined ? undefined : Number(before) }) });
});

progressionRoutes.get('/matches/:id', requireAuth, async (c) => {
  const match = await findMatch(c.env.DB, c.get('userId'), c.req.param('id'));
  if (!match) throw new ApiError(404, 'match-not-found', 'No such match.');
  return c.json({ match });
});

progressionRoutes.post('/capsules/:id/open', requireAuth, async (c) =>
  c.json(await openCapsule(c.env.DB, c.get('userId'), c.req.param('id'))));

/** Development and staging only: a finished match against a bot, with real rewards. */
progressionRoutes.post('/dev/matches', requireAuth, async (c) => {
  if (c.env.ENVIRONMENT === 'production') throw new ApiError(404, 'not-found', 'No such endpoint.');
  const body = await jsonBody(c.req.raw);
  const result = body.result ?? 'win';
  if (result !== 'win' && result !== 'loss' && result !== 'draw') throw badRequest('invalid-result', 'result must be win, loss or draw.');
  const userId = c.get('userId');
  const matchId = await grantSampleMatch(c.env, userId, result as SampleResult);
  return c.json({ match: await findMatch(c.env.DB, userId, matchId), progression: await loadProgression(c.env.DB, userId) }, 201);
});
