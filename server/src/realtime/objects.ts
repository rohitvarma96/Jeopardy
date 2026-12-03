import type { Env } from '../env';

/** The Durable Object for one match (by match id) and for one player's hub (by user id). */
export const matchRoom = (env: Env, matchId: string) => env.MATCH_ROOM.get(env.MATCH_ROOM.idFromName(matchId));
export const playerHub = (env: Env, userId: string) => env.PLAYER_HUB.get(env.PLAYER_HUB.idFromName(userId));
