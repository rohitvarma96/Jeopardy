import { Hono } from 'hono';

import { requireAuth } from '../auth/middleware';
import type { AppEnv } from '../env';
import { ApiError } from '../http';
import { playerCard } from '../match/players';
import { matchmaker } from '../realtime/objects';

/** Open challenge, the matchmaking queue (online plan, Phase 9), under /v1. */
export const queueRoutes = new Hono<AppEnv>();

/**
 * Joins the queue, or keeps a search alive (the app calls this every 2 s while searching).
 * Answers `searching` or, once, `matched` with the match to connect to. The player's saved Brawler
 * and boosters come from the server's records, as for every match.
 */
queueRoutes.post('/queue', requireAuth, async (c) => {
  const card = await playerCard(c.env.DB, c.get('userId'));
  if (!card) throw new ApiError(401, 'account-unavailable', 'This account is no longer available.');
  return c.json(await matchmaker(c.env).seek(card));
});

/** Stops searching. */
queueRoutes.delete('/queue', requireAuth, async (c) => c.json(await matchmaker(c.env).leave(c.get('userId'))));
