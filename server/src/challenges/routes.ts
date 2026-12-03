import { Hono } from 'hono';

import { requireAuth } from '../auth/middleware';
import type { AppEnv } from '../env';
import { badRequest, jsonBody } from '../http';
import { playerHub } from '../realtime/objects';
import { issueTicket, verifyTicket } from '../realtime/tickets';
import {
  acceptChallenge, blockPlayer, closeChallenge, createChallenge, incomingChallenges, searchPlayers, unblockPlayer,
} from './challenges';

/** Friend challenges, player search and blocks (online plan, Phase 8), under /v1. */
export const challengeRoutes = new Hono<AppEnv>();

/** `{ toUserId }` challenges that player directly; `{}` makes an invite code. */
challengeRoutes.post('/challenges', requireAuth, async (c) => {
  const { toUserId } = await jsonBody(c.req.raw);
  if (toUserId !== undefined && typeof toUserId !== 'string') throw badRequest('invalid-player', 'toUserId must be a player id.');
  const challenge = await createChallenge(c.env, c.get('userId'), toUserId ?? null);
  const link = challenge.code ? `${new URL(c.req.url).origin}/c/${challenge.code}` : null;
  return c.json({ challenge: { ...challenge, link } }, 201);
});

challengeRoutes.get('/challenges/incoming', requireAuth, async (c) => c.json({ invites: await incomingChallenges(c.env, c.get('userId')) }));

/** By invite code (anyone, once) or by challenge id (the invited player). */
challengeRoutes.post('/challenges/:ref/accept', requireAuth, async (c) => c.json(await acceptChallenge(c.env, c.get('userId'), c.req.param('ref'))));

challengeRoutes.post('/challenges/:id/decline', requireAuth, async (c) => c.json(await closeChallenge(c.env, c.get('userId'), c.req.param('id'), 'decline')));

challengeRoutes.post('/challenges/:id/cancel', requireAuth, async (c) => c.json(await closeChallenge(c.env, c.get('userId'), c.req.param('id'), 'cancel')));

challengeRoutes.get('/players/search', requireAuth, async (c) => c.json({ players: await searchPlayers(c.env, c.get('userId'), c.req.query('q') ?? '') }));

challengeRoutes.post('/players/:id/block', requireAuth, async (c) => {
  await blockPlayer(c.env, c.get('userId'), c.req.param('id'));
  return c.json({ blocked: true });
});

challengeRoutes.delete('/players/:id/block', requireAuth, async (c) => {
  await unblockPlayer(c.env, c.get('userId'), c.req.param('id'));
  return c.json({ blocked: false });
});

/** A one-minute ticket for the player's hub WebSocket (`/ws/hub?ticket=`): online status and live invites. */
challengeRoutes.post('/hub/ticket', requireAuth, async (c) => c.json(await issueTicket(c.env, c.get('userId'), 'hub')));

/** The hub WebSocket, under /ws. */
export const hubSocketRoutes = new Hono<AppEnv>();

hubSocketRoutes.get('/hub', async (c) => {
  const userId = await verifyTicket(c.env, c.req.query('ticket') ?? '', 'hub');
  if (!userId) return c.json({ error: { code: 'invalid-ticket', message: 'Ask for a new connection ticket.' } }, 401);
  if (c.req.header('Upgrade') !== 'websocket') return c.json({ error: { code: 'expected-websocket', message: 'Connect with a WebSocket.' } }, 426);
  const headers = new Headers(c.req.raw.headers);
  headers.set('X-User-Id', userId);
  return playerHub(c.env, userId).fetch(new Request(c.req.raw, { headers }));
});
