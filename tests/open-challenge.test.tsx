import { afterEach, describe, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import Arena from '../app/(tabs)/arena';
import Result from '../app/battle/result';
import OnlineMatch from '../app/online/match';
import OpenSearch from '../app/online/search';
import type { SeatSnapshot } from '../src/features/online-match/protocol';
import { useOnlineMatchStore } from '../src/features/online-match/store';
import { useMatchSetupStore } from '../src/features/match-setup/store';
import { grantMatch } from '../src/game/rewards';
import { routes } from '../src/navigation/routes';
import { useAccountStore } from '../src/store/account-store';
import { usePlayerStore } from '../src/store/player-store';
import { onlineProgression, sampleSummary, toMatchRecord } from './fake-api';

const mockRouter = { replace: jest.fn(), push: jest.fn(), back: jest.fn(), navigate: jest.fn(), dismissAll: jest.fn(), canGoBack: () => true };
const mockParams: Record<string, string> = {};
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    get router() { return mockRouter; }, Stack: { Screen: () => null }, useRouter: () => mockRouter,
    useLocalSearchParams: () => mockParams,
    useFocusEffect: function useFocusEffect(callback: () => void | (() => void)) { useEffect(callback, [callback]); },
  };
});

const wait = (ms: number) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));

afterEach(async () => {
  for (const key of Object.keys(mockParams)) delete mockParams[key];
  await act(async () => { useOnlineMatchStore.getState().reset(); });
  jest.clearAllMocks();
});

describe('the Arena offers three ways to play', () => {
  test('offline, only Play offline works; it starts the offline duel', async () => {
    await usePlayerStore.getState().hydrate();
    await render(<Arena />);
    expect(screen.getByRole('button', { name: 'Open challenge' }).props.accessibilityState.disabled).toBe(true);
    const friend = screen.getByRole('button', { name: 'Play friend' });
    expect(friend.props.accessibilityState.disabled).toBe(true);
    expect(friend.props.accessibilityHint).toBe('Needs a connection');
    expect(screen.getByText('Practice vs AI')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Play offline' }));
    expect(useMatchSetupStore.getState().modeId).toBe('practice');
    expect(mockRouter.push).toHaveBeenLastCalledWith(routes.matchmaking);
    useMatchSetupStore.getState().reset();
  });

  test('online, Open challenge searches for a rival and Play friend opens Friend Challenge', async () => {
    await onlineProgression();
    await render(<Arena />);
    await act(async () => undefined);
    await fireEvent.press(screen.getByRole('button', { name: 'Open challenge' }));
    expect(mockRouter.push).toHaveBeenLastCalledWith(routes.onlineSearch);
    await fireEvent.press(screen.getByRole('button', { name: 'Play friend' }));
    expect(mockRouter.push).toHaveBeenLastCalledWith(routes.challenge);
  });

  test('a broken loadout shows only the way to repair it', async () => {
    await usePlayerStore.getState().hydrate();
    await act(async () => { usePlayerStore.setState({ boosterIds: ['second-chance', 'extra-time', 'mind-shield'] }); });
    await render(<Arena />);
    expect(screen.queryByRole('button', { name: 'Open challenge' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Play offline' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Repair kit' }));
    expect(mockRouter.navigate).toHaveBeenLastCalledWith(routes.armory);
  });
});

describe('Open challenge search (Phase 9)', () => {
  test('asks the queue until a rival is found, then opens the match', async () => {
    const { api } = await onlineProgression();
    api.queue.answers.push({ status: 'searching', since: 0 }, { status: 'matched', matchId: 'match-open-1' });
    await render(<OpenSearch />);
    await act(async () => undefined);
    expect(screen.getByRole('header', { name: 'Finding a rival' })).toBeTruthy();
    expect(screen.getByText(/^Looking for a rival · 0:0\d$/)).toBeTruthy();
    expect(api.queue.polls).toBe(1);
    await wait(2_100);
    expect(api.queue.polls).toBe(2);
    expect(mockRouter.replace).toHaveBeenLastCalledWith({ pathname: routes.onlineMatch, params: { matchId: 'match-open-1' } });
    expect(api.queue.left).toBe(0);
  });

  test('going back cancels the search', async () => {
    const { api } = await onlineProgression();
    await render(<OpenSearch />);
    await act(async () => undefined);
    await act(async () => { await fireEvent.press(screen.getByRole('button', { name: 'Cancel search' })); });
    expect(api.queue.left).toBe(1);
    expect(mockRouter.replace).toHaveBeenLastCalledWith(routes.arena);
  });

  test('offline, no search starts and the screen says why', async () => {
    await onlineProgression();
    await act(async () => { useAccountStore.setState({ status: 'offline' }); });
    await render(<OpenSearch />);
    expect(screen.getByText('Open challenge needs an internet connection. Play offline still works.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Retry search' }).props.accessibilityState.disabled).toBe(true);
  });
});

describe('after an open challenge (Phase 9)', () => {
  test('the result shows full rewards, and Find a new rival searches again', async () => {
    await onlineProgression();
    const { record } = grantMatch(usePlayerStore.getState().profile, sampleSummary('match-open-2', 'Ada'), 1, 'full');
    expect(record.coins).toBeGreaterThan(0);
    usePlayerStore.setState({ matches: [{ ...toMatchRecord(record), mode: 'open' }] });
    mockParams.matchId = 'match-open-2';
    await render(<Result />);
    expect(screen.getByText(new RegExp(`^Open challenge · \\+${record.xp} XP · \\+${record.coins} coins$`))).toBeTruthy();
    await act(async () => { await fireEvent.press(screen.getByRole('button', { name: 'Find a new rival' })); });
    expect(mockRouter.replace).toHaveBeenLastCalledWith(routes.onlineSearch);
  });

  test('a rival who never showed up: the match is off, and Search again goes straight back to the queue', async () => {
    await onlineProgression();
    useOnlineMatchStore.setState({
      matchId: 'match-open-3',
      snapshot: { matchId: 'match-open-3', mode: 'open', status: 'cancelled', cancelReason: 'rival-left', rival: { name: 'QuizWolf' } as SeatSnapshot['rival'] } as SeatSnapshot,
    });
    await render(<OnlineMatch />);
    expect(screen.getByText('QuizWolf left the match.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Search again' }));
    expect(mockRouter.replace).toHaveBeenLastCalledWith(routes.onlineSearch);
  });
});
