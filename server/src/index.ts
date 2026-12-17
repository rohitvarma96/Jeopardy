import { Hono } from 'hono';
import { cors } from 'hono/cors';

import { deleteAccount } from './account';
import { inviteLinkPage } from './challenges/link';
import { challengeRoutes, hubSocketRoutes } from './challenges/routes';
import { requireAuth } from './auth/middleware';
import { configList } from './auth/providers';
import { authRoutes } from './auth/routes';
import type { AppEnv, Env } from './env';
import { ApiError } from './http';
import { matchRoutes, socketRoutes } from './match/routes';
import { queueRoutes } from './matchmaking/routes';
import { accountDeletionPage, privacyPolicy } from './privacy';
import { PROTOCOL_VERSION } from './protocol';
import { progressionRoutes } from './progression/routes';
import { forgetOldSeenQuestions, SEEN_KEEP_DAYS } from './questions/picker';
import { reportRoutes } from './questions/reports';
import { signInLimit } from './rate-limit';


const app = new Hono<AppEnv>();

// The API uses bearer tokens, never cookies, so any origin (the web build included) may call it.
app.use('/v1/*', cors({ origin: '*', allowHeaders: ['Authorization', 'Content-Type'], allowMethods: ['GET', 'POST', 'PUT', 'DELETE'] }));

// Sign-in and new guest accounts are limited per network address (src/rate-limit.ts).
app.use('/v1/auth/*', signInLimit);
app.route('/v1/auth', authRoutes);

app.get('/v1/config', (c) => c.json({
  environment: c.env.ENVIRONMENT,
  minAppVersion: c.env.MIN_APP_VERSION,
  protocolVersion: PROTOCOL_VERSION,
  // The app offers only the sign-in providers this server can verify.
  signIn: { google: configList(c.env.GOOGLE_CLIENT_IDS).length > 0, apple: configList(c.env.APPLE_AUDIENCES).length > 0 },
}));

/** The public privacy policy the App Store and Google Play link to. */
app.get('/privacy', (c) => c.html(privacyPolicy(c.env)));

/** How to delete the account, in the game or by email (Google Play's "Delete account URL"). */
app.get('/delete-account', (c) => c.html(accountDeletionPage(c.env)));

// GET/PUT /v1/me, match history, chests and the dev sample match (Phase 6).
app.route('/v1', progressionRoutes);

// Live matches: connection tickets, rejoin and (staging) direct matches; the WebSockets themselves (Phase 7).
app.route('/v1', matchRoutes);
app.route('/ws', socketRoutes);

// Friend challenges, player search and blocks, the player hub, and invite links (Phase 8).
app.route('/v1', challengeRoutes);
app.route('/ws', hubSocketRoutes);

// Open challenge: the matchmaking queue, with a bot rival when nobody suits (Phase 9).
app.route('/v1', queueRoutes);

// "Report question" (Phase 11).
app.route('/v1', reportRoutes);
app.get('/c/:code', (c) => {
  const page = inviteLinkPage(c.req.param('code'));
  return page ? c.html(page) : c.html('<!doctype html><title>Brain Brawlers</title><p>That invite link is not valid.</p>', 404);
});

/** In-app account deletion. Returns whether Apple's token was revoked (null: no Apple identity). */
app.delete('/v1/me', requireAuth, async (c) => c.json({ deleted: true, ...(await deleteAccount(c.env, c.get('userId'))) }));

app.notFound((c) => c.json({ error: { code: 'not-found', message: 'No such endpoint.' } }, 404));

app.onError((error, c) => {
  if (error instanceof ApiError) {
    if (error.status === 429) c.header('Retry-After', '60');
    return c.json({ error: { ...error.details, code: error.code, message: error.message } }, error.status);
  }
  console.error('Unhandled API error', error);
  return c.json({ error: { code: 'internal', message: 'Something went wrong.' } }, 500);
});

export default {
  fetch: app.fetch,
  /** Daily (wrangler.jsonc "triggers"): forget questions players saw more than SEEN_KEEP_DAYS ago. */
  async scheduled(controller, env) {
    const forgotten = await forgetOldSeenQuestions(env, controller.scheduledTime);
    console.log(`Forgot ${forgotten} seen questions older than ${SEEN_KEEP_DAYS} days`);
  },
} satisfies ExportedHandler<Env>;
export { MatchRoom } from './match/room';
export { PlayerHub } from './hub/hub';
export { Matchmaker } from './matchmaking/matchmaker';
