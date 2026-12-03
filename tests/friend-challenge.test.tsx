import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import Result from '../app/battle/result';
import Challenge from '../app/challenge/index';
import ChallengeLink from '../app/challenge/[code]';
import Settings from '../app/settings';
import { InviteBanner } from '../src/components/online/InviteBanner';
import { DEFAULT_LOADOUT } from '../src/data/boosters';
import { useHubStore } from '../src/features/online-match/hub';
import type { SeatSnapshot } from '../src/features/online-match/protocol';
import { useOnlineMatchStore } from '../src/features/online-match/store';
import { routes } from '../src/navigation/routes';
import { usePlayerStore } from '../src/store/player-store';
import { onlineProgression, sampleSummary, toMatchRecord } from './fake-api';
import { FakeSocket, socketOpened } from './fake-socket';
import { grantMatch } from '../src/game/rewards';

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

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } };
const wait = (ms: number) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));

let restoreSocket: () => void;
beforeEach(() => {
  restoreSocket = FakeSocket.install();
  for (const key of Object.keys(mockParams)) delete mockParams[key];
});
afterEach(async () => {
  await act(async () => {
    useHubStore.getState().stop();
    useOnlineMatchStore.getState().reset();
  });
  restoreSocket();
  jest.clearAllMocks();
});

describe('Friend Challenge screen (Phase 8)', () => {
  test('makes an invite code, or joins with a friend\'s, and opens the match', async () => {
    const { api } = await onlineProgression();
    api.closed.add('GONE22');
    await render(<Challenge />);
    await fireEvent.press(screen.getByRole('button', { name: 'Create code' }));
    await act(async () => undefined);
    expect(mockRouter.push).toHaveBeenLastCalledWith({ pathname: routes.onlineMatch, params: { matchId: 'match-1' } });

    await fireEvent.changeText(screen.getByLabelText("Friend's invite code"), 'gone-22');
    expect(screen.getByLabelText("Friend's invite code").props.value).toBe('GONE22');
    await fireEvent.press(screen.getByRole('button', { name: 'Join match' }));
    await act(async () => undefined);
    expect(screen.getByText('That invite has run out or was already used.')).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText("Friend's invite code"), 'k7qx2m');
    await fireEvent.press(screen.getByRole('button', { name: 'Join match' }));
    await act(async () => undefined);
    expect(mockRouter.push).toHaveBeenLastCalledWith({ pathname: routes.onlineMatch, params: { matchId: 'match-for-K7QX2M' } });
  });

  test('finds players by name; online players can be challenged, anyone can be blocked', async () => {
    const { api } = await onlineProgression();
    api.players.push(
      { id: 'user-grace', username: 'Grace', avatarId: 'star', level: 4, online: true },
      { id: 'user-greta', username: 'Greta', avatarId: 'initials', level: 2, online: false },
    );
    await render(<Challenge />);
    await fireEvent.press(screen.getByRole('tab', { name: 'Find player' }));
    await fireEvent.changeText(screen.getByLabelText('Search players'), 'gr');
    await wait(450);
    expect(screen.getByText('Grace')).toBeTruthy();
    expect(screen.getByText('LV 2 / OFFLINE')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Challenge Greta' }).props.accessibilityState.disabled).toBe(true);

    await fireEvent.press(screen.getByRole('button', { name: 'Challenge Grace' }));
    await act(async () => undefined);
    expect(api.challenges.at(-1)).toMatchObject({ toUserId: 'user-grace', code: null });
    expect(mockRouter.push).toHaveBeenLastCalledWith({ pathname: routes.onlineMatch, params: { matchId: 'match-1' } });

    await fireEvent.press(screen.getByRole('button', { name: 'Block Greta' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Block' }));
    await act(async () => undefined);
    expect(api.blocked.has('user-greta')).toBe(true);
    expect(screen.queryByText('Greta')).toBeNull();
  });
});

describe('challenges reaching a player (Phase 8)', () => {
  test('a friend\'s challenge shows over any screen; Fight joins the match, No declines it', async () => {
    const { api } = await onlineProgression();
    useHubStore.getState().start();
    const hub = await act(() => socketOpened(1));
    expect(hub.url).toMatch(/\/ws\/hub\?ticket=hub-ticket-user-1$/);
    await act(async () => hub.open());
    await render(<SafeAreaProvider initialMetrics={metrics}><InviteBanner /></SafeAreaProvider>);
    expect(screen.queryByTestId('invite-banner')).toBeNull();

    const from = { userId: 'user-grace', name: 'Grace', avatarId: 'star' as const, level: 4 };
    await act(async () => hub.receive({ type: 'invite', invite: { id: 'challenge-9', matchId: 'match-9', expiresAt: Date.now() + 60_000, from } }));
    expect(screen.getByText('GRACE CHALLENGES YOU')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: "Accept Grace's challenge" }));
    await act(async () => undefined);
    expect(mockRouter.push).toHaveBeenLastCalledWith({ pathname: routes.onlineMatch, params: { matchId: 'match-for-challenge-9' } });
    expect(screen.queryByTestId('invite-banner')).toBeNull();

    await act(async () => hub.receive({ type: 'invite', invite: { id: 'challenge-10', matchId: 'match-10', expiresAt: Date.now() + 60_000, from } }));
    await fireEvent.press(screen.getByRole('button', { name: "Decline Grace's challenge" }));
    await act(async () => undefined);
    expect(api.requests.some((request) => request.path === '/v1/challenges/challenge-10/decline')).toBe(true);

    await act(async () => hub.receive({ type: 'invite', invite: { id: 'challenge-11', matchId: 'match-11', expiresAt: Date.now() + 60_000, from } }));
    expect(screen.getByTestId('invite-banner')).toBeTruthy();
    await act(async () => hub.receive({ type: 'invite.closed', id: 'challenge-11' }));
    expect(screen.queryByTestId('invite-banner')).toBeNull();
  });

  test('an invite link joins that match as soon as the account is connected', async () => {
    await onlineProgression();
    mockParams.code = 'k7qx2m';
    await render(<ChallengeLink />);
    await act(async () => undefined);
    expect(mockRouter.replace).toHaveBeenLastCalledWith({ pathname: routes.onlineMatch, params: { matchId: 'match-for-K7QX2M' } });
  });

  test('Settings > Account lets a player turn challenges off', async () => {
    const { api, userId } = await onlineProgression();
    await render(<Settings />);
    await fireEvent.press(screen.getByRole('tab', { name: 'Account' }));
    const toggle = () => screen.getByRole('switch', { name: 'Allow challenges' });
    expect(toggle().props.accessibilityState.checked).toBe(true);
    await act(async () => { await fireEvent.press(toggle()); });
    expect(api.progressOf(userId).allowChallenges).toBe(false);
    expect(toggle().props.accessibilityState.checked).toBe(false);
  });
});

describe('friendly results (Phase 8)', () => {
  test('a friendly match pays XP only, and Rematch challenges the same friend', async () => {
    const { api } = await onlineProgression();
    api.players.push({ id: 'user-grace', username: 'Grace', avatarId: 'star', level: 4, online: true });
    const summary = sampleSummary('match-7', 'Ada');
    const { record } = grantMatch(usePlayerStore.getState().profile, summary, 1, 'xp-only');
    expect(record).toMatchObject({ coins: 0, capsule: null });
    usePlayerStore.setState({ matches: [{ ...toMatchRecord(record), mode: 'friendly', capsule: null }] });
    const card = { userId: 'user-grace', name: 'Grace', avatarId: 'star' as const, level: 4, fighterId: 'frost' as const, boosterIds: [...DEFAULT_LOADOUT] as SeatSnapshot['me']['boosterIds'] };
    useOnlineMatchStore.setState({ matchId: 'match-7', snapshot: { matchId: 'match-7', rival: card } as SeatSnapshot });
    mockParams.matchId = 'match-7';
    await render(<Result />);
    expect(screen.getByText(/Friendly match \/ \+\d+ XP/)).toBeTruthy();
    await act(async () => { await fireEvent.press(screen.getByRole('button', { name: 'Rematch' })); });
    expect(api.challenges.at(-1)).toMatchObject({ toUserId: 'user-grace' });
    expect(mockRouter.replace).toHaveBeenLastCalledWith({ pathname: routes.onlineMatch, params: { matchId: 'match-1' } });
  });
});
