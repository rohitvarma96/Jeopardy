import type { GameMode, GameModeId } from '../game/types/match';

export const GAME_MODES = [
  {
    id: 'practice',
    name: 'Practice',
    description: 'Train against an AI rival: 15 questions, your own pace. No connection needed, no rank at stake.',
    available: true,
    icon: 'flash-outline',
  },
  {
    id: 'ranked-online',
    name: 'Ranked Online',
    description: 'Live ranked matches against other players.',
    available: false,
    icon: 'trophy-outline',
  },
  {
    id: 'friend-challenge',
    name: 'Friend Challenge',
    description: 'A live friendly match against a friend: share an invite code or find them by name. XP only.',
    available: true,
    icon: 'people-outline',
  },
] as const satisfies readonly (GameMode & { icon: string })[];

export function isAvailableMode(id: unknown): id is GameModeId {
  return GAME_MODES.some((mode) => mode.id === id && mode.available);
}

/** Modes the local (offline) match setup runs: Practice only. Friend Challenge runs on the server. */
export function isOfflineMode(id: unknown): id is GameModeId {
  return id === 'practice';
}
