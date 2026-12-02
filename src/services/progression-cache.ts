import AsyncStorage from '@react-native-async-storage/async-storage';

import { isBoosterId } from '../data/boosters';
import { isCollectibleId } from '../data/collectibles';
import { isFighterId } from '../data/fighters';
import { DEFAULT_PLAYER_SETTINGS, isAvatarId, isPlayerSettings } from '../data/player';
import { isValidLoadout } from '../features/loadout/loadout';
import type { MatchRecord } from '../game/rewards';
import type { PlayerSettings } from '../game/types/player';
import type { Progression } from './progression';

/**
 * The device's copy of the server's progression, so the app shows the player's Brawler, loadout and
 * history at once and offline. The server is the source of truth: this copy is replaced whenever
 * the server answers, and nothing in it is ever sent back as a claim.
 */
export const PROGRESSION_CACHE_KEY = 'brain-brawl/progression-cache';
/** Sound and motion preferences: they belong to this device, not the account. */
export const SETTINGS_KEY = 'brain-brawl/player-settings';
/**
 * Before Phase 6 all progression lived on the device under this key. Only its settings carry over;
 * its demo progression is not migrated, as the plan decided (new accounts start with the starter set).
 */
export const LEGACY_PLAYER_DATA_KEY = 'brain-brawl/player-data';

export type ProgressionCache = { version: 1; accountId: string; progression: Progression; matches: MatchRecord[] };

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const count = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

function validProgression(value: unknown): value is Progression {
  return isRecord(value) && typeof value.username === 'string' && isAvatarId(value.avatarId) &&
    count(value.level) && count(value.xp) && count(value.xpForNextLevel) && count(value.coins) && count(value.shards) &&
    isFighterId(value.fighterId) && isValidLoadout(value.boosterIds) &&
    Array.isArray(value.collectionIds) && value.collectionIds.every(isCollectibleId);
}

function validMatch(value: unknown): value is MatchRecord {
  if (!isRecord(value) || typeof value.matchId !== 'string' || !isRecord(value.outcome) || !isRecord(value.fighters)) return false;
  const fighters = value.fighters;
  return ['player', 'opponent'].every((side) => {
    const fighter = fighters[side];
    return isRecord(fighter) && isFighterId(fighter.fighterId) && isRecord(fighter.stats) &&
      Array.isArray(fighter.boostersUsed) && fighter.boostersUsed.every(isBoosterId);
  }) && (value.capsule === null || (isRecord(value.capsule) && typeof value.capsule.id === 'string' && typeof value.capsule.opened === 'boolean'));
}

/** The cached copy, or null when there is none or it is unreadable (it is only a copy). */
export function parseCache(raw: string | null): ProgressionCache | null {
  if (raw === null) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (!isRecord(value) || value.version !== 1 || typeof value.accountId !== 'string' || !validProgression(value.progression) ||
      !Array.isArray(value.matches) || !value.matches.every(validMatch)) return null;
    return value as ProgressionCache;
  } catch {
    return null;
  }
}

export async function readCache() {
  return parseCache(await AsyncStorage.getItem(PROGRESSION_CACHE_KEY));
}

export async function writeCache(cache: Omit<ProgressionCache, 'version'>) {
  await AsyncStorage.setItem(PROGRESSION_CACHE_KEY, JSON.stringify({ version: 1, ...cache }));
}

/** This device's preferences; the ones saved before Phase 6 carry over. */
export async function readSettings(): Promise<PlayerSettings> {
  const saved = await AsyncStorage.getItem(SETTINGS_KEY);
  try {
    if (saved !== null) {
      const value: unknown = JSON.parse(saved);
      if (isPlayerSettings(value)) return { soundEnabled: value.soundEnabled, reducedMotion: value.reducedMotion };
    }
    const legacy: unknown = JSON.parse((await AsyncStorage.getItem(LEGACY_PLAYER_DATA_KEY)) ?? 'null');
    if (isRecord(legacy) && isPlayerSettings(legacy.settings)) {
      return { soundEnabled: legacy.settings.soundEnabled, reducedMotion: legacy.settings.reducedMotion };
    }
  } catch {
    // Unreadable preferences fall back to the defaults.
  }
  return { ...DEFAULT_PLAYER_SETTINGS };
}

export async function writeSettings(settings: PlayerSettings) {
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}
