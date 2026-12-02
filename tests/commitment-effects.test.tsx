import { afterEach, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { Asset } from 'expo-asset';
import { AccessibilityInfo, AppState } from 'react-native';
import * as Reanimated from 'react-native-reanimated';

import Armory from '../app/(tabs)/armory';
import Brawlers from '../app/(tabs)/brawlers';
import Career from '../app/(tabs)/career';
import CategoryDraft from '../app/battle/category-draft';
import Matchmaking from '../app/battle/matchmaking';
import Versus from '../app/battle/versus';
import { ResultTableau } from '../src/components/battle/ResultTableau';
import { COMMIT_MS } from '../src/components/world/CommitMotion';
import { getCategory } from '../src/data/categories';
import { DEMO_PLAYER } from '../src/data/player';
import { availableCategories } from '../src/features/category-draft/draft';
import { useMatchSetupStore } from '../src/features/match-setup/store';
import { beginCareerSession, freshCareerRecord, markCareerPresented, milestonesCompletedBy } from '../src/features/progression/celebrations';
import { grantMatch, summarizeMatch } from '../src/game/rewards';
import { onlineProgression, toMatchRecord } from './fake-api';
import { resolveMockMatch } from '../src/services/mock-matchmaking';
import { usePlayerStore } from '../src/store/player-store';
import { manualBattle, ok, play, withHp } from './battle/continuous-fixtures';

const mockRouter = { replace: jest.fn(), push: jest.fn(), navigate: jest.fn(), back: jest.fn(), dismissAll: jest.fn(), canGoBack: () => false };
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    get router() { return mockRouter; }, Stack: { Screen: () => null }, useRouter: () => mockRouter,
    useLocalSearchParams: () => ({}),
    useFocusEffect: (callback: () => void | (() => void)) => useEffect(callback, [callback]),
  };
});

const hidden = { includeHiddenElements: true } as const;
const initialState = AppState.currentState;
afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers(); AppState.currentState = initialState; });

function motionOn() {
  AppState.currentState = 'active';
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
}

const finished = (id: string, won = true) => play(
  withHp(manualBattle({ matchId: id }), won ? { opponent: 1 } : { player: 1 }),
  won ? { player: 'correct', opponent: 'wrong' } : { player: 'wrong', opponent: 'correct' },
);

function beginDraft(matchId: string) {
  const setup = useMatchSetupStore.getState();
  setup.beginSetup('practice');
  setup.matchFound({ ...resolveMockMatch({ modeId: 'practice', seed: 1 }), matchId });
}

/** The server takes the next save badly (an outage); the one after succeeds. */
function failNextSave(api: { outage: { status: number } }) {
  api.outage.status = 503;
  return () => { api.outage.status = 0; };
}

test('draft stamps attribute every commitment and assemble the actual five-category belt', async () => {
  motionOn();
  await usePlayerStore.getState().hydrate();
  beginDraft('draft-stamps');
  const timing = jest.spyOn(Reanimated, 'withTiming');
  await render(<CategoryDraft />);
  expect(screen.queryByTestId('ban-slash', hidden)).toBeNull();

  await fireEvent.press(screen.getByRole('radio', { name: 'Science' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Confirm ban' }));
  const draft = useMatchSetupStore.getState().draft;
  const rival = useMatchSetupStore.getState().match?.opponent.name;
  if (!draft?.opponentBan || !rival) throw new Error('Expected both bans.');
  expect(screen.getByRole('radio', { name: 'Science. Banned by you' })).toBeTruthy();
  expect(screen.getByRole('radio', { name: `${getCategory(draft.opponentBan).name}. Banned by ${rival}` })).toBeTruthy();
  expect(screen.getAllByTestId('ban-slash', hidden)).toHaveLength(2);
  expect(timing.mock.calls.some((call) => call[1]?.duration === COMMIT_MS.stamp)).toBe(true);
  // The commitment is already authoritative: the next action does not wait for the stamp.
  expect(screen.getByRole('button', { name: 'Confirm pick' })).toBeTruthy();

  const pick = availableCategories(draft)[0];
  await fireEvent.press(screen.getByRole('radio', { name: getCategory(pick).name }));
  await fireEvent.press(screen.getByRole('button', { name: 'Confirm pick' }));
  const complete = useMatchSetupStore.getState().draft;
  if (!complete?.opponentPick) throw new Error('Expected a complete draft.');
  const belt = screen.getByLabelText('Battle categories');
  expect(within(belt).getByLabelText(`${getCategory(pick).name}, your pick`)).toBeTruthy();
  expect(within(belt).getByLabelText(`${getCategory(complete.opponentPick).name}, rival pick`)).toBeTruthy();
  expect(within(belt).getAllByLabelText(/system choice$/)).toHaveLength(3);
  expect(screen.getByRole('button', { name: 'Enter arena' })).toBeTruthy();
});

test('reduced motion presents settled draft stamps without starting commitment clocks', async () => {
  await usePlayerStore.getState().hydrate();
  await usePlayerStore.getState().saveSettings({ soundEnabled: false, reducedMotion: true });
  beginDraft('draft-reduced');
  const timing = jest.spyOn(Reanimated, 'withTiming');
  await render(<CategoryDraft />);
  await fireEvent.press(screen.getByRole('radio', { name: 'Science' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Confirm ban' }));
  expect(screen.getAllByTestId('ban-slash', hidden)).toHaveLength(2);
  expect(timing.mock.calls.some((call) => call[1]?.duration === COMMIT_MS.stamp)).toBe(false);
});

test('the equip seal is a receipt of a successful save, never of the tap', async () => {
  motionOn();
  const { api } = await onlineProgression({ own: ['fighter:shadow'] });
  await render(<Brawlers />);
  await fireEvent.press(screen.getByRole('radio', { name: 'Nightblade' }));
  const recover = failNextSave(api);
  await fireEvent.press(screen.getByRole('button', { name: 'Equip Nightblade' }));
  expect(usePlayerStore.getState().fighterId).toBe('arcane');
  expect(screen.queryByTestId('saved-seal-EQUIPPED', hidden)).toBeNull();
  recover();

  await fireEvent.press(screen.getByRole('button', { name: 'Equip Nightblade' }));
  expect(usePlayerStore.getState().fighterId).toBe('shadow');
  expect(screen.getByTestId('saved-seal-EQUIPPED', hidden)).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Equipped', disabled: true })).toBeTruthy();
});

test('a power seats with LOCKED IN only for the loadout that actually saved', async () => {
  motionOn();
  const { api } = await onlineProgression({ own: ['booster:double-damage'] });
  const before = usePlayerStore.getState().boosterIds;
  await render(<Armory />);
  await fireEvent.press(screen.getByRole('radio', { name: 'Double Damage' }));
  const recover = failNextSave(api);
  await fireEvent.press(screen.getByRole('button', { name: 'Fit socket 1' }));
  expect(usePlayerStore.getState().boosterIds).toEqual(before);
  expect(screen.queryByTestId('saved-seal-LOCKED IN', hidden)).toBeNull();
  recover();

  await fireEvent.press(screen.getByRole('button', { name: 'Fit socket 1' }));
  expect(usePlayerStore.getState().boosterIds[0]).toBe('double-damage');
  expect(screen.getByTestId('saved-seal-LOCKED IN', hidden)).toBeTruthy();
  expect(screen.getByRole('radio', { name: 'Power socket 1: Double Damage' })).toBeTruthy();
});

test('only the first fresh view of a real level change stamps the level-up medallion', async () => {
  motionOn();
  const granted = grantMatch({ ...DEMO_PLAYER, xp: 390 }, summarizeMatch(finished('medal-up')));
  const leveled = { ...granted, record: toMatchRecord(granted.record) };
  expect(leveled.record.levelAfter).toBeGreaterThan(leveled.record.levelBefore);
  const app = await render(<ResultTableau record={leveled.record} fresh account={leveled.profile} />);
  expect(screen.getByTestId('level-up-medallion', hidden)).toBeTruthy();
  await app.unmount();

  await render(<ResultTableau record={leveled.record} fresh account={leveled.profile} />);
  expect(screen.queryByTestId('level-up-medallion', hidden)).toBeNull();
  const history = toMatchRecord(grantMatch({ ...DEMO_PLAYER, xp: 390 }, summarizeMatch(finished('medal-history'))).record);
  await render(<ResultTableau record={history} fresh={false} />);
  expect(screen.queryByTestId('level-up-medallion', hidden)).toBeNull();
  const steadyGrant = grantMatch(DEMO_PLAYER, summarizeMatch(finished('medal-steady', false)));
  const steady = { ...steadyGrant, record: toMatchRecord(steadyGrant.record) };
  expect(steady.record.levelAfter).toBe(steady.record.levelBefore);
  await render(<ResultTableau record={steady.record} fresh account={steady.profile} />);
  expect(screen.queryByTestId('level-up-medallion', hidden)).toBeNull();
});

test('Career presents a result earned this session once, with the milestones it completed', async () => {
  motionOn();
  await usePlayerStore.getState().hydrate();
  const { record, profile } = grantMatch(usePlayerStore.getState().profile, summarizeMatch(finished('career-fresh')));
  const fresh = { ...toMatchRecord(record), endedAtMs: Date.now() };
  usePlayerStore.setState({ matches: [fresh], profile });
  const app = await render(<Career />);
  expect(screen.getByText(`+${fresh.xp} XP SAVED`)).toBeTruthy();
  expect(screen.getByLabelText('Milestone achieved: First full duel, First victory')).toBeTruthy();
  expect(screen.getByRole('progressbar', { name: `XP to level ${profile.level + 1}` }).props.accessibilityValue.now).toBe(profile.xp);
  await app.unmount();

  await render(<Career />);
  expect(screen.queryByText(`+${fresh.xp} XP SAVED`)).toBeNull();
  expect(screen.queryByLabelText(/Milestone achieved/)).toBeNull();
  expect(screen.getByText('Records saved to your account. Milestones are recognition only, with no extra reward claims.')).toBeTruthy();
});

test('Career never celebrates older results, forfeits or roster size', () => {
  const won = toMatchRecord(grantMatch(DEMO_PLAYER, summarizeMatch(finished('career-unit'))).record);
  expect(freshCareerRecord([{ ...won, endedAtMs: 100 }], 200)).toBeNull();
  expect(freshCareerRecord([{ ...won, endedAtMs: 300 }], 200)?.matchId).toBe('career-unit');
  const forfeit = toMatchRecord(grantMatch(DEMO_PLAYER, summarizeMatch(ok(manualBattle({ matchId: 'career-forfeit' }), { type: 'forfeit', side: 'player', atMs: 0 }))).record);
  expect(freshCareerRecord([{ ...forfeit, endedAtMs: 300 }], 200)).toBeNull();
  markCareerPresented('career-unit');
  expect(freshCareerRecord([{ ...won, endedAtMs: 300 }], 200)).toBeNull();
  expect(milestonesCompletedBy([won], 6).map((milestone) => milestone.id)).toEqual(['first-duel', 'first-win']);
});

test('the AI slot scans only while the real local request is pending', async () => {
  jest.useFakeTimers();
  motionOn();
  await usePlayerStore.getState().hydrate();
  useMatchSetupStore.getState().beginSetup('practice');
  await render(<Matchmaking />);
  expect(screen.getByTestId('ai-scan-ring', hidden)).toBeTruthy();
  await act(async () => { await jest.advanceTimersByTimeAsync(1300); });
  expect(useMatchSetupStore.getState().match).not.toBeNull();
  expect(screen.queryByTestId('ai-scan-ring', hidden)).toBeNull();
});

test('the VS poster carries the brand type beat and the attributed draft belt', async () => {
  AppState.currentState = 'active';
  await usePlayerStore.getState().hydrate();
  await usePlayerStore.getState().saveSettings({ soundEnabled: false, reducedMotion: true });
  beginDraft('vs-belt');
  useMatchSetupStore.getState().ban('science');
  useMatchSetupStore.getState().pick('space');
  expect(useMatchSetupStore.getState().prepareSavedEquipment().ok).toBe(true);
  jest.spyOn(Asset, 'fromModule').mockImplementation(() => {
    const asset = new Asset({ name: 'fixture', type: 'png', uri: 'file:///fixture.png' });
    asset.downloadAsync = async () => asset;
    return asset;
  });
  await render(<Versus />);
  expect(screen.getByRole('header', { name: 'The fight is on. Brawl ready.' })).toBeTruthy();
  const belt = screen.getByLabelText('Battle categories');
  expect(within(belt).getByLabelText('Space, your pick')).toBeTruthy();
  expect(within(belt).getAllByLabelText(/, (your pick|rival pick|system choice)$/)).toHaveLength(5);
  expect(screen.getByText('LOCAL AI')).toBeTruthy();
});

test('the boot-time session start wins over a late-loading Career route', () => {
  beginCareerSession(500);
  beginCareerSession(900);
  const won = toMatchRecord(grantMatch(DEMO_PLAYER, summarizeMatch(finished('career-boot'))).record);
  expect(freshCareerRecord([{ ...won, endedAtMs: 600 }])?.matchId).toBe('career-boot');
  expect(freshCareerRecord([{ ...won, endedAtMs: 400 }])).toBeNull();
});
