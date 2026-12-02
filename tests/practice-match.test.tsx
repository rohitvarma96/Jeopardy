import { afterEach, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, AppState } from 'react-native';
import * as Reanimated from 'react-native-reanimated';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import Result from '../app/battle/result';
import { ANSWER_FLASH_MS, QUESTION_SLIDE_MS } from '../src/components/battle/BattleQuestion';
import { BattleScreen, FINISHER_HOLD_MS } from '../src/components/battle/BattleScreen';
import { GAME_MODES } from '../src/data/modes';
import { useBattleStore } from '../src/features/battle/store';
import { BATTLE_RULES, eventId, step } from '../src/game/battle';
import { usePlayerStore } from '../src/store/player-store';
import { manualBattle } from './battle/continuous-fixtures';

const mockRouter = { replace: jest.fn(), push: jest.fn(), back: jest.fn(), dismissAll: jest.fn(), navigate: jest.fn(), canGoBack: () => false };
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    get router() { return mockRouter; }, Stack: { Screen: () => null }, useRouter: () => mockRouter,
    useLocalSearchParams: () => ({}),
    useFocusEffect: function useFocusEffect(callback: () => void | (() => void)) { useEffect(callback, [callback]); },
  };
});

const initialAppState = AppState.currentState;
afterEach(() => {
  AppState.currentState = initialAppState;
  jest.restoreAllMocks();
  jest.useRealTimers();
});

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, bottom: 34, left: 0, right: 0 } };
const battle = () => useBattleStore.getState().battle!;

async function openPractice(matchId: string, reducedMotion = false) {
  jest.useFakeTimers();
  jest.setSystemTime(0);
  AppState.currentState = 'active';
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(reducedMotion);
  await usePlayerStore.getState().hydrate();
  useBattleStore.setState({ battle: manualBattle({ matchId }), nowMs: 0, arrivals: {}, error: null });
  const app = await render(<SafeAreaProvider initialMetrics={metrics}><BattleScreen /></SafeAreaProvider>);
  // The arena measures itself; give it a phone-sized stage so its banner has room.
  await fireEvent(screen.getByTestId('battle-scene'), 'layout', { nativeEvent: { layout: { width: 366, height: 220 } } });
  return app;
}

/** The player taps an answer, then the next question opens after the short delay. */
async function tapAnswer(kind: 'correct' | 'wrong') {
  const turn = battle().cursors.player.turn;
  const index = kind === 'correct' ? turn.question.correctIndex
    : turn.question.options.findIndex((_, option) => option !== turn.question.correctIndex && !turn.removed.includes(option));
  await fireEvent.press(screen.getByTestId(`answer-${index}`));
  await act(() => jest.advanceTimersByTime(BATTLE_RULES.nextQuestionDelayMs));
}

/** The rival answers its open question now, published the way the store publishes events. */
async function rivalAnswers(kind: 'correct' | 'wrong') {
  await act(() => {
    jest.advanceTimersByTime(BATTLE_RULES.nextQuestionDelayMs);
    useBattleStore.getState().tick();
  });
  const current = battle();
  const turn = current.cursors.opponent.turn;
  const optionIndex = kind === 'correct' ? turn.question.correctIndex : (turn.question.correctIndex + 1) % turn.question.options.length;
  const result = step(current, { type: 'answer', side: 'opponent', questionKey: turn.key, optionIndex, atMs: Date.now() });
  if (!result.ok) throw new Error(result.error.code);
  const event = result.state.log[result.state.log.length - 1];
  await act(() => useBattleStore.setState((state) => ({
    battle: result.state, nowMs: Date.now(), arrivals: { ...state.arrivals, [eventId(event)]: Date.now() },
  })));
}

/** Leaves the battle for the result screen, which saves the result exactly once. */
async function showResult(app: Awaited<ReturnType<typeof render>>) {
  await fireEvent.press(screen.getByRole('button', { name: 'View result' }));
  expect(mockRouter.replace).toHaveBeenCalledWith('/battle/result');
  await app.unmount();
  const result = await render(<Result />);
  await act(async () => { await Promise.resolve(); });
  return result;
}

test('Practice is the offline mode', () => {
  expect(GAME_MODES.find((mode) => mode.id === 'practice')).toMatchObject({ name: 'Practice', available: true });
});

test('a Practice match won by knockout saves its rewards and chest exactly once', async () => {
  const app = await openPractice('practice-ko');
  expect(screen.getByTestId('question-progress').props.children.join('')).toBe('Q 1/15');
  for (let turn = 0; turn < 15 && !battle().outcome; turn++) await tapAnswer('correct');
  expect(battle().outcome).toMatchObject({ winner: 'player', reason: 'knockout' });
  expect(battle().cursors.player.index).toBeLessThan(14);
  // The result waits while the finishing blow lands in the arena, never longer than the hold.
  expect(screen.queryByText('Victory')).toBeNull();
  expect(screen.getByTestId('result-held')).toBeTruthy();
  await act(() => jest.advanceTimersByTime(FINISHER_HOLD_MS));
  expect(screen.getByText('Victory')).toBeTruthy();
  const result = await showResult(app);
  expect(screen.getByRole('header', { name: 'VICTORY' })).toBeTruthy();
  expect(screen.getByTestId('result-decision').props.children).toBe('KNOCKOUT');

  // Reopening the result and claiming again never grants twice; the chest opens once.
  await result.unmount();
  await render(<Result />);
  await act(() => usePlayerStore.getState().claimMatch(battle()));
  const { matches, profile } = usePlayerStore.getState();
  expect(matches.filter((match) => match.matchId === 'practice-ko')).toHaveLength(1);
  expect(matches[0].capsule).toMatchObject({ opened: false });
  const [first, second] = await act(() => Promise.all([
    usePlayerStore.getState().openCapsule('practice-ko'), usePlayerStore.getState().openCapsule('practice-ko'),
  ]));
  expect(first).toEqual(second);
  expect(usePlayerStore.getState().matches[0].capsule?.opened).toBe(true);
  expect(usePlayerStore.getState().profile.coins).toBe(profile.coins);
});

test('with reduced motion the knockout result shows at once', async () => {
  await openPractice('practice-ko-still', true);
  for (let turn = 0; turn < 15 && !battle().outcome; turn++) await tapAnswer('correct');
  expect(battle().outcome).toMatchObject({ winner: 'player', reason: 'knockout' });
  expect(screen.queryByTestId('result-held')).toBeNull();
  expect(screen.getByText('Victory')).toBeTruthy();
});

test('a Practice match decided after question 15: overdrive, waiting for the rival, then a decision', async () => {
  const app = await openPractice('practice-decision');
  await tapAnswer('correct');
  for (let turn = 1; turn < 10; turn++) await tapAnswer('wrong');
  expect(screen.queryByTestId('overdrive-chip')).toBeTruthy();
  expect(screen.getByTestId('overdrive-banner').props.children).toBe('OVERDRIVE - Q11 hits for 15');
  for (let turn = 10; turn < 15; turn++) await tapAnswer('wrong');

  // The player is done on question 15; the rival is still on question 1 and the arena stays live.
  expect(battle().cursors.player.done).toBe(true);
  expect(screen.getByTestId('question-status').props.children).toBe('Waiting for rival · Q1/15');
  expect(screen.getByTestId('rival-progress').props.children).toBe('Q1/15');
  for (let turn = 0; turn < 15; turn++) await rivalAnswers('wrong');
  expect(battle().outcome).toMatchObject({ winner: 'player', reason: 'decision', decidedBy: 'hp' });
  expect(screen.getByText('Nobody was knocked out. You won on more health.')).toBeTruthy();
  await showResult(app);
  expect(screen.getByRole('header', { name: 'VICTORY' })).toBeTruthy();
  expect(screen.getByTestId('result-decision').props.children).toBe('DECISION ON HEALTH');
  expect(usePlayerStore.getState().matches[0]).toMatchObject({ matchId: 'practice-decision', xp: 105, coins: 50 });
});

test('a Practice match level on everything is a draw, with draw rewards and a chest', async () => {
  const app = await openPractice('practice-draw');
  for (let turn = 0; turn < 15; turn++) await tapAnswer('wrong');
  for (let turn = 0; turn < 15; turn++) await rivalAnswers('wrong');
  expect(battle().outcome).toMatchObject({ winner: null, reason: 'draw' });
  expect(screen.getByText('A draw: level on health, correct answers and speed.')).toBeTruthy();
  await showResult(app);
  expect(screen.getByRole('header', { name: 'DRAW' })).toBeTruthy();
  expect(screen.getByText(/You drew with Rival/)).toBeTruthy();
  expect(usePlayerStore.getState().matches[0]).toMatchObject({ xp: 75, coins: 35, capsule: expect.objectContaining({ opened: false }) });
});

test('a forfeited Practice match records the loss without rewards', async () => {
  const app = await openPractice('practice-forfeit');
  await tapAnswer('correct');
  await fireEvent.press(screen.getByRole('button', { name: 'Forfeit' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Forfeit match' }));
  expect(battle().outcome).toMatchObject({ winner: 'opponent', reason: 'forfeit' });
  await showResult(app);
  expect(screen.getByRole('header', { name: 'FORFEIT' })).toBeTruthy();
  expect(usePlayerStore.getState().matches[0]).toMatchObject({ matchId: 'practice-forfeit', xp: 0, coins: 0, capsule: null });
});

test('the answer flash fits inside the next-question gap, then the next question slides in', async () => {
  expect(ANSWER_FLASH_MS).toBeLessThanOrEqual(BATTLE_RULES.nextQuestionDelayMs);
  const timing = jest.spyOn(Reanimated, 'withTiming');
  await openPractice('practice-flash');
  const durations = () => timing.mock.calls.map((call) => (call[1] as { duration?: number } | undefined)?.duration);
  const slidesBefore = durations().filter((duration) => duration === QUESTION_SLIDE_MS).length;
  const turn = battle().cursors.player.turn;
  await fireEvent.press(screen.getByTestId(`answer-${turn.question.correctIndex}`));
  // Locked: every option disabled, the correct one lit with a flash of ANSWER_FLASH_MS.
  expect(screen.getAllByTestId(/^answer-/).every((option) => option.props.accessibilityState.disabled)).toBe(true);
  expect(durations()).toContain(ANSWER_FLASH_MS / 3);
  await act(() => jest.advanceTimersByTime(BATTLE_RULES.nextQuestionDelayMs));
  expect(battle().cursors.player.turn.key).toBe('q2');
  expect(durations().filter((duration) => duration === QUESTION_SLIDE_MS).length).toBeGreaterThan(slidesBefore);
  expect(screen.getAllByTestId(/^answer-/).some((option) => !option.props.accessibilityState.disabled)).toBe(true);
});
