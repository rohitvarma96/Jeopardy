import { afterEach, expect, jest, test } from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, render, screen } from '@testing-library/react-native';

import Arena from '../app/(tabs)/arena';
import Result from '../app/battle/result';
import Rewards from '../app/battle/rewards';
import { HeroPicker } from '../src/components/fighters/HeroPicker';
import { COLLECTIBLES, getCollectible, STARTER_COLLECTION } from '../src/data/collectibles';
import { DEFAULT_LOADOUT } from '../src/data/boosters';
import { DEMO_PLAYER } from '../src/data/player';
import { addXp, grantMatch, revealCapsule, rollCollectible, summarizeMatch, xpForLevel } from '../src/game/rewards';
import { parseCache, PROGRESSION_CACHE_KEY } from '../src/services/progression-cache';
import { OFFLINE_SAVE_MESSAGE, SERVER_TOO_OLD_MESSAGE, usePlayerStore } from '../src/store/player-store';
import { useAccountStore } from '../src/store/account-store';
import { useBattleStore } from '../src/features/battle/store';
import { leaveBattle } from '../src/features/battle/session';
import type { BoosterLoadout } from '../src/game/types/booster';
import type { MatchSetup } from '../src/game/types/match';
import { resolveMockMatch } from '../src/services/mock-matchmaking';
import { manualBattle, ok, play, withHp } from './battle/continuous-fixtures';
import { fakeApi, sampleSummary } from './fake-api';

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  const router = { replace: jest.fn(), push: jest.fn(), back: jest.fn(), dismissAll: jest.fn(), canGoBack: () => false };
  return {
    router, Stack: { Screen: () => null }, useRouter: () => router, useLocalSearchParams: () => ({}),
    useFocusEffect: function useFocusEffect(callback: () => void | (() => void)) { useEffect(callback, [callback]); },
  };
});

afterEach(() => { jest.restoreAllMocks(); });

/** The starter loadout in another order: a change the server must accept. */
const REVERSED: BoosterLoadout = ['mind-shield', 'extra-time', '50-50'];

const finished = (matchId = 'fixture', won = true) =>
  play(withHp(manualBattle({ matchId }), won ? { opponent: 1 } : { player: 1 }),
    won ? { player: 'correct', opponent: 'wrong' } : { player: 'wrong', opponent: 'correct' });

/** A connected guest account whose progression has loaded from the (fake) server. */
async function online() {
  const api = fakeApi({});
  await useAccountStore.getState().connect();
  await usePlayerStore.getState().hydrate();
  await usePlayerStore.getState().refresh();
  const userId = useAccountStore.getState().user!.id;
  return { api, userId };
}

/** A cold restart: the stores forget everything; the device copy and the account remain. */
async function restart() {
  usePlayerStore.setState(usePlayerStore.getInitialState(), true);
  useAccountStore.setState(useAccountStore.getInitialState(), true);
  await usePlayerStore.getState().hydrate();
}

test.each([
  ['win', true, false, 120, 50],
  ['loss', false, false, 70, 25],
  ['forfeit', false, true, 0, 0],
] as const)('%s grants the approved XP/coins, separate from the final score', (_label, won, forfeit, xp, coins) => {
  const battle = forfeit ? ok(manualBattle(), { type: 'forfeit', side: 'player', atMs: 0 }) : finished('math', won);
  const summary = summarizeMatch(battle);
  summary.fighters.player.stats.correct = 4;
  const grant = grantMatch(DEMO_PLAYER, summary);
  expect(grant.record).toMatchObject({ xp, coins });
  expect(grant.profile).toMatchObject({ xp: DEMO_PLAYER.xp + xp, coins: DEMO_PLAYER.coins + coins, level: 3 });
  expect(grant.record.fighters.player.score).toBe(battle.fighters.player.stats.damageDealt);
  expect(grant.record.capsule === null).toBe(forfeit);
});

/** Both sides time out all 15 questions: level on HP, correct answers and time. */
const drawn = (matchId = 'drawn') => ok(manualBattle({ matchId }), { type: 'tick', atMs: 15 * 12_400 });

test('a draw grants 75 XP and 35 coins plus correct answers, and still earns a capsule', () => {
  const battle = drawn();
  expect(battle.outcome).toMatchObject({ winner: null, reason: 'draw' });
  const summary = summarizeMatch(battle);
  summary.fighters.player.stats.correct = 4;
  const grant = grantMatch(DEMO_PLAYER, summary);
  expect(grant.record).toMatchObject({ xp: 95, coins: 35 });
  expect(grant.record.capsule).not.toBeNull();
  const decision = grantMatch(DEMO_PLAYER, { ...summary, outcome: { winner: 'player', reason: 'decision', decidedBy: 'hp', atMs: 1 } });
  expect(decision.record).toMatchObject({ xp: 120, coins: 50 });
});

test('XP thresholds preserve the remainder and support more than one level-up', () => {
  expect(xpForLevel(3)).toBe(400);
  expect(addXp(DEMO_PLAYER, 160)).toMatchObject({ level: 4, xp: 0, xpForNextLevel: 500 });
  expect(addXp(DEMO_PLAYER, 700)).toMatchObject({ level: 5, xp: 40, xpForNextLevel: 600 });
  expect(addXp(DEMO_PLAYER, 0)).toEqual(DEMO_PLAYER);
  expect(() => addXp(DEMO_PLAYER, -1)).toThrow(RangeError);
});

test('capsule generation is deterministic, uses only the catalogue, and follows the given seed', () => {
  const rarities = new Set<string>();
  for (let seed = 1; seed <= 100; seed++) {
    const id = rollCollectible(seed, `match-${seed}`);
    expect(rollCollectible(seed, `match-${seed}`)).toBe(id);
    expect(COLLECTIBLES.some((item) => item.id === id)).toBe(true);
    rarities.add(getCollectible(id).rarity);
  }
  expect([...rarities].sort()).toEqual(['common', 'epic', 'rare']);
  // The server rolls from its own secret seed, not the match's.
  const summary = summarizeMatch(finished('seeded'));
  const rolls = new Set(Array.from({ length: 40 }, (_, seed) => grantMatch(DEMO_PLAYER, summary, seed).record.capsule?.collectibleId));
  expect(rolls.size).toBeGreaterThan(1);
});

test.each([
  ['fighter:arcane', 5], ['fighter:shadow', 15], ['fighter:titan', 40],
] as const)('duplicate %s converts into exactly %i shards once', (id, shards) => {
  const record = grantMatch(DEMO_PLAYER, summarizeMatch(finished())).record;
  record.capsule = { collectibleId: id, opened: false, duplicate: false, shards: 0 };
  const reveal = revealCapsule(record, [id]);
  expect(reveal).toMatchObject({ shards, collectionIds: [id], record: { capsule: { opened: true, duplicate: true, shards } } });
  expect(revealCapsule(reveal.record, reveal.collectionIds).shards).toBe(0);
});

test('a new account starts from the server: level 1, nothing earned, the starter set', async () => {
  await online();
  const state = usePlayerStore.getState();
  expect(state).toMatchObject({ status: 'ready', sync: 'live', fighterId: 'arcane', boosterIds: DEFAULT_LOADOUT, matches: [] });
  expect(state.profile).toMatchObject({ level: 1, xp: 0, coins: 0, shards: 0, username: useAccountStore.getState().user!.username });
  expect([...state.collectionIds].sort()).toEqual([...STARTER_COLLECTION].sort());
});

test('a match the server records is granted once, and shows its rewards', async () => {
  const { api, userId } = await online();
  api.grant(userId, sampleSummary('server-win'));
  api.grant(userId, sampleSummary('server-win'));
  await usePlayerStore.getState().refresh();
  const state = usePlayerStore.getState();
  expect(state.matches).toHaveLength(1);
  expect(state.profile).toMatchObject({ xp: 155, coins: 50 });
  // Its chest waits, its contents still secret.
  expect(state.matches[0].capsule).toMatchObject({ opened: false, collectibleId: null });
  const app = await render(<Result />);
  expect(screen.getByText('+155 XP · +50 coins')).toBeTruthy();
  await app.unmount();
});

test('chests open once on the server; new heroes equip and persist; a later duplicate adds shards only', async () => {
  const { api, userId } = await online();
  await expect(usePlayerStore.getState().saveFighter('shadow')).rejects.toThrow('Collect');
  api.grant(userId, sampleSummary('first-shadow', 'You', 1_000), 'fighter:shadow');
  await usePlayerStore.getState().refresh();
  await Promise.all([usePlayerStore.getState().openCapsule('first-shadow'), usePlayerStore.getState().openCapsule('first-shadow')]);
  expect(usePlayerStore.getState().collectionIds.filter((id) => id === 'fighter:shadow')).toHaveLength(1);
  expect(usePlayerStore.getState().profile.shards).toBe(0);
  const picker = await render(<HeroPicker onClose={jest.fn()} />);
  await fireEvent.press(screen.getByRole('radio', { name: 'Nightblade', disabled: false }));
  await fireEvent.press(screen.getByRole('button', { name: 'Equip Nightblade' }));
  expect(usePlayerStore.getState().fighterId).toBe('shadow');
  expect(api.progressOf(userId).fighterId).toBe('shadow');
  await picker.unmount();
  await restart();
  // The device copy shows at once after a restart; the server then confirms it.
  expect(usePlayerStore.getState()).toMatchObject({ fighterId: 'shadow', status: 'ready' });
  await useAccountStore.getState().connect();
  await usePlayerStore.getState().refresh();
  expect(usePlayerStore.getState().collectionIds).toContain('fighter:shadow');
  api.grant(userId, sampleSummary('second-shadow', 'You', 2_000), 'fighter:shadow');
  await usePlayerStore.getState().refresh();
  await usePlayerStore.getState().openCapsule('second-shadow');
  expect(usePlayerStore.getState().profile.shards).toBe(15);
  await usePlayerStore.getState().openCapsule('second-shadow');
  expect(usePlayerStore.getState().profile.shards).toBe(15);
  const rewards = await render(<Rewards />);
  expect(screen.getByText('Duplicate converted', { includeHiddenElements: true })).toBeTruthy();
  expect(screen.getByText('+15 shards', { includeHiddenElements: true })).toBeTruthy();
  await rewards.unmount();
  expect(parseCache(await AsyncStorage.getItem(PROGRESSION_CACHE_KEY))?.progression.shards).toBe(15);
});

test('a change the server refuses or cannot take is not shown, and a retry saves it', async () => {
  const { api } = await online();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  const before = usePlayerStore.getState().boosterIds;
  const reordered = REVERSED;
  api.outage.status = 503;
  expect(await usePlayerStore.getState().saveLoadout(reordered)).toBe(false);
  expect(usePlayerStore.getState().boosterIds).toEqual(before);
  expect(usePlayerStore.getState().error).toBeTruthy();
  api.outage.status = 0;
  expect(await usePlayerStore.getState().saveLoadout(reordered)).toBe(true);
  expect(usePlayerStore.getState()).toMatchObject({ boosterIds: reordered, error: null });
});

test('offline, the device copy shows and changes wait for the account to reconnect', async () => {
  const { api, userId } = await online();
  api.grant(userId, sampleSummary('cached'));
  await usePlayerStore.getState().refresh();
  await restart();
  // No server: the account cannot connect, but the copy of the progression is there.
  globalThis.fetch = jest.fn(() => Promise.reject(new TypeError('Network request failed'))) as unknown as typeof fetch;
  await useAccountStore.getState().connect();
  expect(useAccountStore.getState().status).toBe('offline');
  expect(usePlayerStore.getState()).toMatchObject({ status: 'ready', profile: { coins: 50 } });
  expect(usePlayerStore.getState().matches).toHaveLength(1);
  expect(await usePlayerStore.getState().saveLoadout(REVERSED)).toBe(false);
  expect(usePlayerStore.getState().error).toBe(OFFLINE_SAVE_MESSAGE);
  expect(await usePlayerStore.getState().openCapsule('cached')).toBeNull();
});

test('a server from before Phase 6 keeps the device copy and says why, without breaking the app', async () => {
  const api = fakeApi({});
  // The old server answers /v1/me without progression and has no history endpoint.
  const fetch = globalThis.fetch;
  globalThis.fetch = jest.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const response = await fetch(url, init);
    if (String(url).endsWith('/v1/me') && (init?.method ?? 'GET') === 'GET') {
      const body = await response.json() as Record<string, unknown>;
      return { ...response, ok: true, status: 200, json: async () => ({ user: body.user, providers: body.providers }) } as Response;
    }
    return response;
  }) as unknown as typeof globalThis.fetch;
  await useAccountStore.getState().connect();
  await usePlayerStore.getState().hydrate();
  expect(await usePlayerStore.getState().refresh()).toBe(false);
  expect(usePlayerStore.getState()).toMatchObject({ status: 'ready', sync: 'offline', error: SERVER_TOO_OLD_MESSAGE, profile: { level: 1 } });
  expect(api.requests.some((request) => request.path === '/v1/matches')).toBe(false);
});

test("an unreadable device copy is ignored, and another account's copy is never shown", async () => {
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  await AsyncStorage.setItem(PROGRESSION_CACHE_KEY, '{broken');
  await usePlayerStore.getState().hydrate();
  expect(usePlayerStore.getState()).toMatchObject({ status: 'ready', matches: [], profile: { level: 1 } });
  const { api, userId } = await online();
  api.grant(userId, sampleSummary('mine'));
  await usePlayerStore.getState().refresh();
  expect(parseCache(await AsyncStorage.getItem(PROGRESSION_CACHE_KEY))?.accountId).toBe(userId);
  // The account is deleted: the new guest starts from its own (empty) progression.
  await useAccountStore.getState().deleteAccount();
  await usePlayerStore.getState().refresh();
  expect(useAccountStore.getState().user?.id).not.toBe(userId);
  expect(usePlayerStore.getState()).toMatchObject({ matches: [], profile: { coins: 0 } });
});

test('a Practice duel earns nothing, is never saved, and never blocks the next one', async () => {
  await online();
  const battle = finished('practice-duel');
  useBattleStore.setState({ battle });
  const app = await render(<Result />);
  expect(screen.getByText('Practice: no rewards.')).toBeTruthy();
  expect(screen.getByText('Practice match')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Arena home' })).toBeTruthy();
  await app.unmount();
  expect(usePlayerStore.getState().matches).toHaveLength(0);
  expect(usePlayerStore.getState().profile.coins).toBe(0);
  const nextSetup: MatchSetup = {
    ...resolveMockMatch({ modeId: 'practice', seed: 2 }),
    categories: battle.setup.categoryIds.map((categoryId) => ({ categoryId, source: 'system' as const })),
    fighterId: 'arcane', boosterIds: DEFAULT_LOADOUT,
  };
  leaveBattle();
  expect(useBattleStore.getState().battle).toBeNull();
  const arena = await render(<Arena />);
  expect(screen.getByRole('button', { name: 'Play offline' }).props.accessibilityState.disabled).toBe(false);
  await arena.unmount();
  useBattleStore.getState().start(nextSetup);
  expect(useBattleStore.getState().battle?.phase).toBe('live');
});
