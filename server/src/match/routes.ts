import { Hono } from 'hono';

import { requireAuth } from '../auth/middleware';
import type { AppEnv } from '../env';
import { matchRoom } from '../realtime/objects';
import { issueTicket, verifyTicket } from '../realtime/tickets';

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
