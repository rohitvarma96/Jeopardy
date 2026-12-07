import type { GameMode, GameModeId } from '../game/types/match';

/** The ways to play, as the Arena offers them: offline, against a friend, or an open challenge. */
export const GAME_MODES = [
  {
    id: 'practice',
    name: 'Play offline',
    tagline: 'Practice vs AI',
    description: 'Train against an AI rival: 15 questions, your own pace. No connection needed, nothing saved.',
    available: true,
    icon: 'flash-outline',
  },
  {
    id: 'open-challenge',
    name: 'Open challenge',
    tagline: 'XP, coins and chests',
    description: 'A live match against a player near your level, found for you. Wins earn XP, coins and a chest.',
    available: true,
    icon: 'globe-outline',
  },
  {
    id: 'friend-challenge',
    name: 'Play friend',
    tagline: 'Code or name · XP only',
    description: 'A live friendly match against a friend: share an invite code or find them by name. XP only.',
    available: true,
    icon: 'people-outline',
  },
  {
    id: 'ranked-online',
    name: 'Ranked',
    tagline: 'Coming later',
    description: 'Ranked matches with tiers and seasons.',
    available: false,
    icon: 'trophy-outline',
  },
] as const satisfies readonly (GameMode & { icon: string })[];

export const getGameMode = (id: GameModeId) => GAME_MODES.find((mode) => mode.id === id)!;

export function isAvailableMode(id: unknown): id is GameModeId {
  return GAME_MODES.some((mode) => mode.id === id && mode.available);
}

/** Modes the local (offline) match setup runs: Practice only. The others run on the server. */
export function isOfflineMode(id: unknown): id is GameModeId {
  return id === 'practice';
}
