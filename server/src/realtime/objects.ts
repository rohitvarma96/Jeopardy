import type { Env } from '../env';

/** The Durable Object for one match (by match id), for one player's hub (by user id), and for a queue. */
export const matchRoom = (env: Env, matchId: string) => env.MATCH_ROOM.get(env.MATCH_ROOM.idFromName(matchId));
export const playerHub = (env: Env, userId: string) => env.PLAYER_HUB.get(env.PLAYER_HUB.idFromName(userId));
/** The matchmaking queue (Phase 9): one for open challenges. */
export const matchmaker = (env: Env, queue = 'open') => env.MATCHMAKER.get(env.MATCHMAKER.idFromName(queue));
