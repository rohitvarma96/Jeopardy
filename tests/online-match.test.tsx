import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import OnlineMatch from '../app/online/match';
import { DEFAULT_LOADOUT } from '../src/data/boosters';
import { chooseCategory, createSimultaneousDraft, draftView } from '../src/features/category-draft/simultaneous';
import type { SeatSnapshot } from '../src/features/online-match/protocol';
import { liveBattleView, useOnlineMatchStore } from '../src/features/online-match/store';
import { createBattle, selectBattleView, type BattleState } from '../src/game/battle';
import { onlineProgression } from './fake-api';
import { FakeSocket, socketOpened } from './fake-socket';

const mockRouter = { replace: jest.fn(), push: jest.fn(), back: jest.fn(), navigate: jest.fn(), dismissAll: jest.fn(), canGoBack: () => false };
const mockParams: { matchId?: string } = { matchId: 'match-1' };
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    get router() { return mockRouter; }, Stack: { Screen: () => null }, useRouter: () => mockRouter,
    useLocalSearchParams: () => mockParams,
    useFocusEffect: function useFocusEffect(callback: () => void | (() => void)) { useEffect(callback, [callback]); },
  };
});

const card = (userId: string, name: string, fighterId: 'arcane' | 'frost') =>
  ({ userId, name, avatarId: 'initials' as const, level: 3, fighterId, boosterIds: [...DEFAULT_LOADOUT] as SeatSnapshot['me']['boosterIds'] });

function snapshot(patch: Partial<SeatSnapshot>): SeatSnapshot {
  return {
    matchId: 'match-1', mode: 'friendly', status: 'draft', seat: 'player', code: null, invitee: null, expiresAt: null,
    me: card('user-1', 'Ada', 'arcane'), rival: card('user-2', 'Grace', 'frost'), rivalConnected: true, rivalAwaySince: null,
    draft: null, vs: null, battle: null, result: null, cancelReason: null, ...patch,
  };
}

function battleState(now: number): BattleState {
  return createBattle({
    matchId: 'match-1', seed: 77, categoryIds: ['science', 'history', 'space', 'music', 'sports'],
    player: { name: 'Ada', fighterId: 'arcane', boosterIds: [...DEFAULT_LOADOUT] as BattleState['setup']['player']['boosterIds'], level: 3 },
    opponent: { name: 'Grace', fighterId: 'frost', boosterIds: [...DEFAULT_LOADOUT] as BattleState['setup']['player']['boosterIds'], level: 3 },
  }, now, { control: 'manual' });
}

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } };
const renderMatch = () => render(<SafeAreaProvider initialMetrics={metrics}><OnlineMatch /></SafeAreaProvider>);

let restoreSocket: () => void;
beforeEach(() => {
  restoreSocket = FakeSocket.install();
  mockParams.matchId = 'match-1';
});
afterEach(async () => {
  await act(async () => useOnlineMatchStore.getState().reset());
  restoreSocket();
  jest.clearAllMocks();
});

/** Opens the match from the app: fetches a ticket, opens the socket, the server accepts. */
async function connect() {
  useOnlineMatchStore.getState().join('match-1');
  const socket = await act(() => socketOpened(1));
  await act(async () => socket.open());
  return socket;
}

describe('online match store (Phase 7)', () => {
  test('connects with a ticket, keeps the latest snapshot and notes when battle events arrive', async () => {
    await onlineProgression();
    const socket = await connect();
    expect(socket.url).toMatch(/^wss?:\/\/.+\/ws\/matches\/match-1\?ticket=ticket-match-1-user-1$/);
    expect(socket.sent[0]).toMatchObject({ type: 'ping' });
    expect(useOnlineMatchStore.getState().connection).toBe('open');

    const state = battleState(1_000);
    await act(async () => socket.receive({ type: 'state', serverNow: 1_000, state: snapshot({ status: 'battle', battle: selectBattleView(state, 1_000) }) }));
    expect(useOnlineMatchStore.getState().snapshot!.status).toBe('battle');
    useOnlineMatchStore.getState().answer(2);
    expect(socket.actions()).toEqual([{ type: 'answer', questionKey: 'q1', optionIndex: 2 }]);

    const answered = { ...state, log: [{ key: 'q1', side: 'player' as const, atMs: 1_500, result: { outcome: 'wrong' as const, comboAfter: 0, comboSaved: false, boosterId: null }, hit: null }] };
    await act(async () => socket.receive({ type: 'state', serverNow: 1_500, state: snapshot({ status: 'battle', battle: selectBattleView(answered, 1_500) }) }));
    expect(Object.keys(useOnlineMatchStore.getState().arrivals)).toEqual(['player-q1']);

    await act(async () => socket.receive({ type: 'error', code: 'already-answered', message: 'This answer is locked.' }));
    expect(useOnlineMatchStore.getState().error?.message).toBe('This answer is locked.');
  });

  test('the question timer runs down locally between server updates', () => {
    const view = selectBattleView(battleState(0), 0);
    const snap = snapshot({ status: 'battle', battle: view });
    expect(liveBattleView(snap, 10_000, 10_000)!.question!.remainingMs).toBe(12_000);
    expect(liveBattleView(snap, 10_000, 14_500)!.question!.remainingMs).toBe(7_500);
    const expired = liveBattleView(snap, 10_000, 30_000)!;
    expect(expired.question!.remainingMs).toBe(0);
    expect(expired.boosters.every((booster) => !booster.canActivate)).toBe(true);
  });

  test('a dropped connection reconnects with a fresh ticket', async () => {
    await onlineProgression();
    const first = await connect();
    await act(async () => first.close());
    expect(useOnlineMatchStore.getState().connection).toBe('reconnecting');
    useOnlineMatchStore.getState().join('match-1');
    await act(() => socketOpened(2));
    expect(FakeSocket.instances).toHaveLength(2);
    await act(async () => FakeSocket.latest().open());
    expect(useOnlineMatchStore.getState().connection).toBe('open');
  });
});

describe('online match screen (Phase 7)', () => {
  test('follows the server from the draft into the battle; presses go to the server', async () => {
    await onlineProgression();
    await renderMatch();
    const socket = await act(() => socketOpened(1));
    await act(async () => socket.open());
    expect(screen.getByText('Connecting to the match...')).toBeTruthy();

    const draft = createSimultaneousDraft(Date.now());
    await act(async () => socket.receive({ type: 'state', serverNow: Date.now(), state: snapshot({ draft: draftView(draft, 'player') }) }));
    expect(screen.getByText('YOU / VS / Grace')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Confirm ban' }).props.accessibilityState.disabled).toBe(true);
    await fireEvent.press(screen.getByRole('radio', { name: 'Science' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Confirm ban' }));
    expect(socket.actions()).toEqual([{ type: 'draft.ban', categoryId: 'science' }]);

    const locked = chooseCategory(draft, 'player', 'science', Date.now(), 1);
    if (!locked.ok) throw new Error(locked.error);
    await act(async () => socket.receive({ type: 'state', serverNow: Date.now(), state: snapshot({ draft: draftView(locked.draft, 'player') }) }));
    expect(screen.getByText('Locked in. Waiting for Grace...')).toBeTruthy();

    const battle = battleState(Date.now());
    const view = selectBattleView(battle, Date.now());
    await act(async () => socket.receive({ type: 'state', serverNow: Date.now(), state: snapshot({ status: 'battle', battle: view }) }));
    expect(screen.getByText(view.question!.prompt)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('answer-1'));
    expect(socket.actions().at(-1)).toEqual({ type: 'answer', questionKey: 'q1', optionIndex: 1 });
  });

  test('says why a match was called off and leads home', async () => {
    await onlineProgression();
    await renderMatch();
    const socket = await act(() => socketOpened(1));
    await act(async () => socket.open());
    await act(async () => socket.receive({ type: 'state', serverNow: Date.now(), state: snapshot({ status: 'cancelled', cancelReason: 'rival-left' }) }));
    expect(screen.getByText('MATCH OFF.')).toBeTruthy();
    expect(screen.getByText('Grace left the match.')).toBeTruthy();
    await fireEvent.press(screen.getAllByRole('button', { name: 'Arena home' })[0]);
    expect(mockRouter.replace).toHaveBeenCalled();
    expect(useOnlineMatchStore.getState().matchId).toBeNull();
  });
});
