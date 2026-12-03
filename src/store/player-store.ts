import { create } from 'zustand';

import { DEFAULT_LOADOUT } from '../data/boosters';
import { STARTER_COLLECTION, type CollectibleId } from '../data/collectibles';
import { DEFAULT_FIGHTER_ID, isFighterId } from '../data/fighters';
import { DEFAULT_PLAYER_SETTINGS, isAvatarId, isPlayerSettings, normalizeUsername, usernameError } from '../data/player';
import { isValidLoadout } from '../features/loadout/loadout';
import { summarizeMatch, xpForLevel, type MatchRecord } from '../game/rewards';
import type { BattleState } from '../game/battle/types';
import type { BoosterLoadout } from '../game/types/booster';
import type { FighterId } from '../game/types/fighter';
import type { AvatarId, PlayerProfile, PlayerSettings } from '../game/types/player';
import { ApiRequestError, isNetworkError } from '../services/api';
import { fetchMatches, fetchMe, openChest, updateProfile, type ProfileChange, type Progression } from '../services/progression';
import { readCache, readSettings, writeCache, writeSettings } from '../services/progression-cache';
import { useAccountStore } from './account-store';

/** Shown on a write that needs the server while the account is not connected. */
export const OFFLINE_SAVE_MESSAGE = 'You are offline. Your account saves changes when it reconnects; Practice still works.';

/** The account's server does not keep progression yet (it predates Phase 6). */
export const SERVER_TOO_OLD_MESSAGE = 'Your account server is being updated. Progress shows your last saved copy; Practice still works.';

/** Ranked tiers arrive in Phase 10. */
const UNRANKED = 'Unranked';

/** A new account before the server first answers: what the server gives every new account. */
const starter = (username = 'Brawler'): Progression => ({
  username, avatarId: 'initials', level: 1, xp: 0, xpForNextLevel: xpForLevel(1), coins: 0, shards: 0,
  fighterId: DEFAULT_FIGHTER_ID, boosterIds: DEFAULT_LOADOUT, collectionIds: [...STARTER_COLLECTION],
});

type PlayerData = {
  /** The account this data belongs to (null before the account first connects). */
  accountId: string | null;
  fighterId: FighterId;
  boosterIds: BoosterLoadout;
  profile: PlayerProfile;
  avatarId: AvatarId;
  settings: PlayerSettings;
  collectionIds: CollectibleId[];
  /** Whether other players can find and challenge this account (Settings, Account). */
  allowChallenges: boolean;
  /** Finished matches from the server, newest first. Practice matches are never saved. */
  matches: MatchRecord[];
};

type PlayerStore = PlayerData & {
  /** 'ready' once the device copy (or the starter set) is shown; the server refreshes it after. */
  status: 'idle' | 'loading' | 'ready' | 'error';
  /** 'live' once the server answered this session; 'offline' when it could not be reached. */
  sync: 'idle' | 'syncing' | 'live' | 'offline';
  error: string | null;
  hydrate: () => Promise<void>;
  /** Reloads progression and history from the server. */
  refresh: () => Promise<boolean>;
  saveFighter: (fighterId: FighterId) => Promise<boolean>;
  saveLoadout: (boosterIds: BoosterLoadout) => Promise<boolean>;
  saveIdentity: (username: string, avatarId: AvatarId) => Promise<boolean>;
  saveSettings: (settings: PlayerSettings) => Promise<boolean>;
  /** Saved to the account: lets other players find and challenge this one, or not. */
  saveAllowChallenges: (allow: boolean) => Promise<boolean>;
  /** An ID for a new Practice match. Practice is never saved, so nothing is reserved. */
  reserveMatchId: () => Promise<string | null>;
  openCapsule: (matchId: string) => Promise<MatchRecord | null>;
};

const fromProgression = (accountId: string | null, progression: Progression): Omit<PlayerData, 'settings' | 'matches'> => ({
  accountId,
  fighterId: isFighterId(progression.fighterId) ? progression.fighterId : DEFAULT_FIGHTER_ID,
  boosterIds: isValidLoadout(progression.boosterIds) ? progression.boosterIds : DEFAULT_LOADOUT,
  avatarId: isAvatarId(progression.avatarId) ? progression.avatarId : 'initials',
  collectionIds: [...progression.collectionIds],
  allowChallenges: progression.allowChallenges ?? true,
  profile: {
    id: accountId ?? 'local-player', username: progression.username, rank: UNRANKED, level: progression.level,
    xp: progression.xp, xpForNextLevel: progression.xpForNextLevel, coins: progression.coins, shards: progression.shards,
  },
});

const initialData = (): PlayerData => ({
  ...fromProgression(null, starter()), settings: { ...DEFAULT_PLAYER_SETTINGS }, matches: [],
});

const messageOf = (error: unknown, fallback: string) => isNetworkError(error) ? OFFLINE_SAVE_MESSAGE
  : error instanceof ApiRequestError ? error.message : fallback;

/** The connected account's ID, or null while it is not online. */
const onlineAccount = () => {
  const account = useAccountStore.getState();
  return account.status === 'online' && account.user ? account.user.id : null;
};

/**
 * A finished Practice match, shown on the result screen. Practice earns nothing and is not saved
 * (from Phase 6 rewards come only from matches the server records).
 */
export function practiceRecord(battle: BattleState, profile: PlayerProfile): MatchRecord {
  return { ...summarizeMatch(battle), mode: 'practice', xp: 0, coins: 0, levelBefore: profile.level, levelAfter: profile.level, capsule: null };
}

/**
 * The player's progression: Brawler, loadout, collection, XP, coins, shards, match history and chests.
 * The server owns it (Phase 6); this store shows the device's copy at once, refreshes it from the
 * server whenever the account connects, and saves every change through the server first. A change
 * appears only after the server accepts it. Sound and motion settings stay on the device.
 */
export const usePlayerStore = create<PlayerStore>()((set, get) => {
  let hydration: Promise<void> | null = null;
  let refreshing: Promise<boolean> | null = null;
  let queue: Promise<unknown> = Promise.resolve();
  const transact = <T,>(work: () => Promise<T>): Promise<T> => {
    const operation = queue.then(work);
    queue = operation.then(() => undefined, () => undefined);
    return operation;
  };
  const ready = async () => {
    await get().hydrate();
    return get().status === 'ready';
  };
  /** Shows the server's progression (and history) and keeps a copy on the device. */
  const adopt = async (accountId: string, progression: Progression, matches = get().matches) => {
    set({ ...fromProgression(accountId, progression), matches, error: null });
    try {
      await writeCache({ accountId, progression, matches });
    } catch (reason) {
      console.warn('Could not keep a device copy of the progression.', reason);
    }
  };
  /** A server write: only after the server accepts it does the app show it. */
  const save = (change: ProfileChange, failure: string) => transact(async () => {
    if (!onlineAccount()) {
      set({ error: OFFLINE_SAVE_MESSAGE });
      return false;
    }
    try {
      const result = await updateProfile(change);
      if (onlineAccount() !== result.user.id) return false;
      useAccountStore.setState({ user: result.user });
      await adopt(result.user.id, result.progression);
      return true;
    } catch (error) {
      set({ error: messageOf(error, failure) });
      return false;
    }
  });

  return {
    ...initialData(), status: 'idle', sync: 'idle', error: null,

    hydrate: () => {
      if (get().status === 'ready') return Promise.resolve();
      if (hydration) return hydration;
      set({ status: 'loading', error: null });
      hydration = (async () => {
        try {
          const [cache, settings] = await Promise.all([readCache(), readSettings()]);
          const account = useAccountStore.getState().user;
          // A copy left by another account on this device is not shown.
          const usable = cache && (!account || account.id === cache.accountId) ? cache : null;
          set({
            ...(usable ? fromProgression(usable.accountId, usable.progression) : fromProgression(null, starter(account?.username))),
            matches: usable?.matches ?? [], settings, status: 'ready', error: null,
          });
        } catch (reason) {
          console.warn('Could not read the device copy of the progression.', reason);
          set({ ...initialData(), status: 'ready' });
        }
        if (onlineAccount()) void get().refresh();
      })().finally(() => { hydration = null; });
      return hydration;
    },

    refresh: () => {
      refreshing ??= (async () => {
        const accountId = onlineAccount();
        if (!accountId) return false;
        set({ sync: 'syncing' });
        try {
          const me = await fetchMe();
          // A server from before Phase 6 has no progression: keep the device copy and say why.
          if (!me.progression) throw new ApiRequestError(501, 'progression-unavailable', SERVER_TOO_OLD_MESSAGE);
          const history = await fetchMatches();
          // The account changed while this was in flight: its own refresh follows.
          if (onlineAccount() !== me.user.id) return false;
          await adopt(me.user.id, me.progression, history.matches);
          set({ sync: 'live' });
          return true;
        } catch (error) {
          // Unreachable is a state, not an error: the device copy stays on screen. A refusal is reported.
          set(isNetworkError(error) ? { sync: 'offline' } : { sync: 'offline', error: messageOf(error, 'Could not load your progression.') });
          return false;
        }
      })().finally(() => { refreshing = null; });
      return refreshing;
    },

    saveIdentity: async (username, avatarId) => {
      const problem = usernameError(username);
      if (problem || !isAvatarId(avatarId)) throw new Error(problem ?? 'Choose a supported avatar.');
      if (!await ready()) return false;
      return save({ username: normalizeUsername(username), avatarId }, 'Could not save your name.');
    },
    saveAllowChallenges: async (allow) => {
      if (!await ready()) return false;
      return save({ allowChallenges: allow }, 'Could not save your challenge setting.');
    },
    saveSettings: async (settings) => {
      if (!isPlayerSettings(settings)) throw new Error('Player settings must contain valid on/off preferences.');
      if (!await ready()) return false;
      return transact(async () => {
        try {
          await writeSettings(settings);
        } catch (reason) {
          console.warn('Could not save settings.', reason);
          set({ error: 'Your preference was not saved. Please retry.' });
          return false;
        }
        set({ settings: { ...settings }, error: null });
        return true;
      });
    },
    saveFighter: async (fighterId) => {
      if (!isFighterId(fighterId)) throw new Error(`Unknown fighter: ${String(fighterId)}`);
      if (!await ready()) return false;
      if (!get().collectionIds.includes(`fighter:${fighterId}`)) throw new Error('Collect this Brawler before equipping it.');
      return save({ fighterId }, 'Could not equip this Brawler.');
    },
    saveLoadout: async (boosterIds) => {
      if (!isValidLoadout(boosterIds)) throw new Error('A loadout needs exactly three distinct boosters.');
      if (!await ready()) return false;
      if (!boosterIds.every((id) => get().collectionIds.includes(`booster:${id}`))) throw new Error('Collect each booster before equipping it.');
      return save({ boosterIds }, 'Could not save your loadout.');
    },
    reserveMatchId: async () => {
      if (!await ready()) return null;
      return `practice-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    },
    openCapsule: async (matchId) => {
      if (!await ready()) return null;
      return transact(async () => {
        const record = get().matches.find((entry) => entry.matchId === matchId);
        if (!record) throw new Error('No reward record exists for this match.');
        if (!record.capsule) throw new Error('This match has no reward chest.');
        if (record.capsule.opened) return record;
        if (!onlineAccount()) {
          set({ error: OFFLINE_SAVE_MESSAGE });
          return null;
        }
        try {
          const result = await openChest(record.capsule.id);
          const accountId = onlineAccount();
          if (!accountId) return null;
          await adopt(accountId, result.progression, get().matches.map((entry) => entry.matchId === matchId ? result.record : entry));
          return result.record;
        } catch (error) {
          set({ error: messageOf(error, 'Could not open the chest. It is still yours; please retry.') });
          return null;
        }
      });
    },
  };
});

// The progression follows the account: a newly connected account loads its own, and a different
// account (switched, or created after a deletion) never shows the previous one's.
useAccountStore.subscribe((account, previous) => {
  const store = usePlayerStore.getState();
  if (account.user && store.accountId && account.user.id !== store.accountId) {
    usePlayerStore.setState({ ...fromProgression(null, starter(account.user.username)), matches: [] });
  }
  const connected = account.status === 'online' && account.user !== null;
  const changed = account.user?.id !== previous.user?.id || previous.status !== 'online';
  if (connected && changed && store.status === 'ready') void store.refresh();
});
