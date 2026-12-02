import type { CollectibleId } from '../data/collectibles';
import type { MatchRecord } from '../game/rewards';
import type { BoosterLoadout } from '../game/types/booster';
import type { FighterId } from '../game/types/fighter';
import type { AvatarId } from '../game/types/player';
import { apiRequest } from './api';
import type { AccountUser } from './auth';

/** The account's progression, owned by the server (Phase 6). */
export type Progression = {
  username: string; avatarId: AvatarId;
  level: number; xp: number; xpForNextLevel: number; coins: number; shards: number;
  fighterId: FighterId; boosterIds: BoosterLoadout; collectionIds: CollectibleId[];
};

export type ProfileChange = { username?: string; avatarId?: AvatarId; fighterId?: FighterId; boosterIds?: BoosterLoadout };

export const fetchMe = () => apiRequest<{ user: AccountUser; providers: string[]; progression: Progression }>('/v1/me');

/** Rename, change avatar, equip a Brawler or a loadout. The server checks names and ownership. */
export const updateProfile = (change: ProfileChange) =>
  apiRequest<{ user: AccountUser; progression: Progression }>('/v1/me', { method: 'PUT', body: change });

/** Finished matches, newest first. */
export const fetchMatches = () => apiRequest<{ matches: MatchRecord[] }>('/v1/matches');

/** Opens a chest once; opening it again returns the same reveal. */
export const openChest = (chestId: string) =>
  apiRequest<{ opened: boolean; record: MatchRecord; progression: Progression }>(`/v1/capsules/${encodeURIComponent(chestId)}/open`, { method: 'POST' });

/** Development and staging only: a finished match against a bot with real rewards (until online matches exist). */
export const grantSampleMatch = (result: 'win' | 'loss' | 'draw') =>
  apiRequest<{ match: MatchRecord; progression: Progression }>('/v1/dev/matches', { body: { result } });
