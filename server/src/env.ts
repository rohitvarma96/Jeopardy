import type { PlayerHub } from './hub/hub';
import type { MatchRoom } from './match/room';
import type { Matchmaker } from './matchmaking/matchmaker';

/** Worker bindings. Secrets (JWT_SECRET) come from `wrangler secret` or server/.dev.vars locally. */
export type Env = {
  DB: D1Database;
  /** One Durable Object per live match (Phase 7). */
  MATCH_ROOM: DurableObjectNamespace<MatchRoom>;
  /** One Durable Object per player: online status and live challenge invites (Phase 8). */
  PLAYER_HUB: DurableObjectNamespace<PlayerHub>;
  /** The open-challenge matchmaking queue (Phase 9). */
  MATCHMAKER: DurableObjectNamespace<Matchmaker>;
  /** Request limits (src/rate-limit.ts): sign-in per network address, and each player's requests. */
  SIGN_IN_LIMITER?: RateLimit;
  PLAYER_LIMITER?: RateLimit;
  /** HS256 signing key for access tokens; at least 32 random bytes. */
  JWT_SECRET: string;
  ENVIRONMENT: string;
  /** Older app builds are asked to update (GET /v1/config). */
  MIN_APP_VERSION: string;
  /** Accepted Google OAuth client IDs (iOS, Android, Web), comma-separated. Empty: Google sign-in off. */
  GOOGLE_CLIENT_IDS?: string;
  /** Accepted Apple audiences (bundle ID, services ID), comma-separated. Empty: Apple sign-in off. */
  APPLE_AUDIENCES?: string;
  /** Sign in with Apple server key (secrets), for code exchange and token revocation on deletion. */
  APPLE_TEAM_ID?: string;
  APPLE_KEY_ID?: string;
  APPLE_PRIVATE_KEY?: string;
  APPLE_CLIENT_ID?: string;
  /** Shown on the privacy policy (GET /privacy): who makes the game, and how to reach them. */
  PRIVACY_DEVELOPER?: string;
  PRIVACY_CONTACT?: string;
};

export type Variables = {
  /** Set by `requireAuth` for signed-in requests. */
  userId: string;
};

export type AppEnv = { Bindings: Env; Variables: Variables };
