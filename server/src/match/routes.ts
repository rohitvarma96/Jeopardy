import { Hono } from 'hono';

import { requireAuth } from '../auth/middleware';
import type { AppEnv, Env } from '../env';
import { ApiError, badRequest, jsonBody } from '../http';
import { issueTicket, verifyTicket } from '../realtime/tickets';
import { playerCard } from './players';

export const matchRoom = (env: Env, matchId: string) => env.MATCH_ROOM.get(env.MATCH_ROOM.idFromName(matchId));

/** Live matches (online plan, Phase 7), under /v1. */
export const matchRoutes = new Hono<AppEnv>();

/** A one-minute ticket to open this match's WebSocket (`/ws/matches/:id?ticket=`). */
matchRoutes.post('/matches/:id/ticket', requireAuth, async (c) =>
  c.json(await issueTicket(c.env, c.get('userId'), `match:${c.req.param('id')}`)));

/** The match this account is playing right now, if any: the app offers to rejoin it after a restart. */
matchRoutes.get('/live', requireAuth, async (c) => {
  const row = await c.env.DB.prepare('SELECT active_match_id FROM users WHERE id = ?').bind(c.get('userId')).first<{ active_match_id: string | null }>();
  return c.json({ matchId: row?.active_match_id ?? null });
});

/**
 * Development and staging only: puts the caller and another account straight into a match, for
 * testing before friend challenges (Phase 8). Production answers 404.
 */
matchRoutes.post('/dev/direct-match', requireAuth, async (c) => {
  if (c.env.ENVIRONMENT === 'production') throw new ApiError(404, 'not-found', 'No such endpoint.');
  const { opponentUserId } = await jsonBody(c.req.raw);
  if (typeof opponentUserId !== 'string' || opponentUserId === c.get('userId')) throw badRequest('invalid-opponent', 'Name another account.');
  const [host, guest] = await Promise.all([playerCard(c.env.DB, c.get('userId')), playerCard(c.env.DB, opponentUserId)]);
  if (!host || !guest) throw new ApiError(404, 'player-not-found', 'No such player.');
  const matchId = `match-${crypto.randomUUID()}`;
  const room = matchRoom(c.env, matchId);
  await room.open({ matchId, host, code: null, challengeId: null, expiresAt: null });
  await room.join(guest);
  return c.json({ matchId }, 201);
});

/** WebSocket entry points, under /ws (outside /v1, so no CORS headers touch the upgrade). */
export const socketRoutes = new Hono<AppEnv>();

socketRoutes.get('/matches/:id', async (c) => {
  const matchId = c.req.param('id');
  const userId = await verifyTicket(c.env, c.req.query('ticket') ?? '', `match:${matchId}`);
  if (!userId) return c.json({ error: { code: 'invalid-ticket', message: 'Ask for a new connection ticket.' } }, 401);
  if (c.req.header('Upgrade') !== 'websocket') return c.json({ error: { code: 'expected-websocket', message: 'Connect with a WebSocket.' } }, 426);
  const headers = new Headers(c.req.raw.headers);
  headers.set('X-User-Id', userId);
  return matchRoom(c.env, matchId).fetch(new Request(c.req.raw, { headers }));
});
