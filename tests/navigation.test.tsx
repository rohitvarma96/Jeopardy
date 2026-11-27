import { afterEach, expect, jest, test } from '@jest/globals';
import { act, fireEvent, renderRouter, screen, testRouter, within } from 'expo-router/testing-library';
import { Asset } from 'expo-asset';
import { AppState } from 'react-native';

import { getCategory } from '../src/data/categories';
import { dockArcFrame } from '../src/components/world/dock-arc';
import { availableCategories } from '../src/features/category-draft/draft';
import { useBattleStore } from '../src/features/battle/store';
import { useMatchSetupStore } from '../src/features/match-setup/store';
import type { FoundMatch } from '../src/game/types/match';
import { mockMatchmaking, resolveMockMatch } from '../src/services/mock-matchmaking';
import { usePlayerStore } from '../src/store/player-store';
import { manualBattle, ok } from './battle/continuous-fixtures';

const initialAppState = AppState.currentState;
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
  AppState.currentState = initialAppState;
});

test('launch opens the world lobby and all five destinations work', async () => {
  const app = await renderRouter('./app');
  expect(app.getPathname()).toBe('/arena');
  for (const name of ['Brawlers', 'Armory', 'Vault', 'Career', 'Arena']) {
    await fireEvent.press(screen.getByLabelText(`${name} tab`));
    expect(app.getPathname()).toBe(`/${name.toLowerCase()}`);
    expect(screen.getByRole('header', { name })).toBeTruthy();
    const active = screen.getByRole('tab', { name: `${name} tab`, selected: true });
    expect(within(active).getByTestId('world-tab-seat')).toBeTruthy();
    expect(screen.getAllByTestId('world-tab-seat')).toHaveLength(1);
  }
  expect(screen.queryByLabelText('Profile tab')).toBeNull();
}, 60000);

test('a dock transfer drains the source before charging the destination and can reverse from mid-rail', () => {
  const outgoing = { from: 0, to: 4, source: 0, charge: 1 };
  const inFlight = dockArcFrame(outgoing, .43);
  expect(inFlight.position).toBeGreaterThan(0);
  expect(inFlight.position).toBeLessThan(4);
  expect(inFlight.signal).toBeGreaterThan(0);
  expect(inFlight.receive).toBe(0);
  expect(inFlight.send).toBe(0);
  const reversal = { from: inFlight.position, to: 1, source: 4, charge: inFlight.receive };
  expect(dockArcFrame(reversal, 0).position).toBe(inFlight.position);
  expect(dockArcFrame(reversal, .68)).toMatchObject({ direction: -1, send: 0 });
  expect(dockArcFrame(reversal, 1)).toMatchObject({ position: 1, signal: 0, receive: 1, flare: 0 });
});

test('Overline can start, use a power and reset without opening or saving a live duel', async () => {
  await renderRouter('./app', { initialUrl: '/battle/broadcast-preview' });
  const live = useBattleStore.getState();
  const player = usePlayerStore.getState();
  expect(screen.getByRole('header', { name: 'THE OVERLINE' })).toBeTruthy();
  expect(screen.getByTestId('answer-0').props.accessibilityState.disabled).toBe(true);
  await fireEvent.press(screen.getByRole('button', { name: 'Start sparring' }));
  await fireEvent.press(screen.getByRole('button', { name: '50:50 booster, ready' }));
  expect(screen.getAllByRole('button', { name: /removed by 50:50/ })).toHaveLength(2);
  await fireEvent.press(screen.getByRole('button', { name: 'Reset sparring' }));
  expect(screen.getByRole('button', { name: 'Start sparring' })).toBeTruthy();
  expect(screen.queryAllByRole('button', { name: /removed by 50:50/ })).toHaveLength(0);
  expect(useBattleStore.getState()).toBe(live);
  expect(usePlayerStore.getState()).toBe(player);
});

test.each([
  ['/profile', '/career', 'Career'],
  ['/battle/mode', '/arena', 'Arena'],
  ['/battle/fighter-select', '/brawlers', 'Brawlers'],
  ['/battle/loadout', '/armory', 'Armory'],
])('legacy entry %s safely resolves to %s', async (initialUrl, pathname, heading) => {
  const app = await renderRouter('./app', { initialUrl });
  expect(app.getPathname()).toBe(pathname);
  expect(screen.getByRole('header', { name: heading })).toBeTruthy();
});

test('Career settings return to Career', async () => {
  const app = await renderRouter('./app', { initialUrl: '/career' });
  await fireEvent.press(screen.getByRole('button', { name: 'Settings' }));
  expect(app.getPathname()).toBe('/settings');
  await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
  expect(app.getPathname()).toBe('/career');
});

test.each([
  ['/battle/matchmaking', 'Opponent acquisition'],
  ['/battle/category-draft', 'Category draft'],
  ['/battle/versus', 'Versus'],
  ['/battle/result', 'Results'],
  ['/battle/rewards', 'Reward chest'],
])('direct match entry %s has a safe lobby recovery', async (initialUrl, heading) => {
  const app = await renderRouter('./app', { initialUrl });
  expect(screen.getByRole('header', { name: heading })).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Arena home' }));
  expect(app.getPathname()).toBe('/arena');
  expect(testRouter.canGoBack()).toBe(false);
  expect(useMatchSetupStore.getState().match).toBeNull();
});

test('unknown paths still recover without stale navigation', async () => {
  const app = await renderRouter('./app', { initialUrl: '/unknown-route' });
  expect(screen.getByRole('header', { name: 'Page not found' })).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Arena home' }));
  expect(app.getPathname()).toBe('/arena');
});

test('an unknown result ID cannot claim another finished match', async () => {
  useBattleStore.setState({ battle: ok(manualBattle(), { type: 'forfeit', side: 'player', atMs: 0 }) });
  const app = await renderRouter('./app', { initialUrl: '/battle/result?matchId=missing-match' });
  expect(screen.getByText('The requested match was not found.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Retry reward grant' })).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Arena home' }));
  expect(app.getPathname()).toBe('/arena');
});

test('returning player deploys through queue, draft and VS without repeated equipment forms', async () => {
  jest.useFakeTimers();
  jest.setSystemTime(0);
  AppState.currentState = 'active';
  await usePlayerStore.getState().hydrate();
  await usePlayerStore.getState().saveSettings({ soundEnabled: false, reducedMotion: true });
  jest.spyOn(Asset, 'fromModule').mockImplementation(() => {
    const asset = new Asset({ name: 'fixture', type: 'png', uri: 'file:///fixture.png' });
    asset.downloadAsync = jest.fn(async () => asset);
    return asset;
  });

  const app = await renderRouter('./app', { initialUrl: '/arena' });
  expect(within(screen.getByRole('button', { name: 'Duel' })).getByText('DUEL')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Duel' }));
  expect(app.getPathname()).toBe('/battle/matchmaking');
  await act(async () => { await jest.advanceTimersByTimeAsync(1300); });
  expect(app.getPathname()).toBe('/battle/category-draft');
  expect(within(screen.getByRole('button', { name: 'Confirm ban' })).getByText('BAN')).toBeTruthy();
  await fireEvent.press(screen.getByRole('radio', { name: 'Science' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Confirm ban' }));
  const draft = useMatchSetupStore.getState().draft;
  if (!draft) throw new Error('Expected draft.');
  const available = availableCategories(draft)[0];
  expect(within(screen.getByRole('button', { name: 'Confirm pick' })).getByText('PICK')).toBeTruthy();
  await fireEvent.press(screen.getByRole('radio', { name: getCategory(available).name }));
  await fireEvent.press(screen.getByRole('button', { name: 'Confirm pick' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Enter arena' }));
  await act(async () => { await jest.advanceTimersByTimeAsync(1); });
  expect(app.getPathname()).toBe('/battle/arena');
  expect(useBattleStore.getState().battle?.setup.player.fighterId).toBe('arcane');
  expect(useBattleStore.getState().battle?.setup.player.boosterIds).toEqual(['50-50', 'extra-time', 'mind-shield']);
  expect(useMatchSetupStore.getState().ready).toBeNull();
});

test('the Rival receiver uses the saved Brawler and drops into an explicit failure and real retry', async () => {
  AppState.currentState = 'active';
  let rejectSearch!: (reason: Error) => void;
  const pending = new Promise<FoundMatch>((_, reject) => { rejectSearch = reject; });
  const search = jest.spyOn(mockMatchmaking, 'findOpponent')
    .mockReturnValueOnce(pending)
    .mockResolvedValueOnce(resolveMockMatch({ modeId: 'offline-duel', seed: 1 }));
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  const app = await renderRouter('./app', { initialUrl: '/arena' });
  await fireEvent.press(screen.getByRole('button', { name: 'Duel' }));
  expect(screen.getByTestId('relay-receiver')).toBeTruthy();
  expect(within(screen.getByTestId('relay-acquisition-player')).getByRole('image', { name: 'Astral Sage artwork' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Cancel search' })).toBeTruthy();
  await act(async () => { rejectSearch(new Error('Search failed in test')); });
  expect(screen.queryByTestId('relay-receiver')).toBeNull();
  expect(screen.getByRole('alert')).toBeTruthy();
  expect(useMatchSetupStore.getState().match).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Retry search' }));
  await screen.findByRole('header', { name: 'Category draft' });
  expect(app.getPathname()).toBe('/battle/category-draft');
  expect(search).toHaveBeenCalledTimes(2);
  expect(usePlayerStore.getState().nextMatchNumber).toBe(2);
});
