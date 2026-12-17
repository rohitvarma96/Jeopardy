import { afterEach, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { AccessibilityInfo, AppState, StyleSheet } from 'react-native';
import * as ReactNative from 'react-native';
import * as Reanimated from 'react-native-reanimated';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ANIMATION_PREVIEWS } from '../../src/components/battle/animationPreviews';
import { BattleScene } from '../../src/components/battle/BattleScene';
import { BattleScreen } from '../../src/components/battle/BattleScreen';
import { combatCues, transitionFeedback } from '../../src/components/battle/combatFeedback';
import { battlePresentation } from '../../src/components/battle/combatPresentation';
import * as HumanArt from '../../src/components/fighters/HumanCombatArt';
import * as MeleeRig from '../../src/components/fighters/combat/melee-rig';
import { HealthBar } from '../../src/components/ui';
import { BATTLE_IDLE_PERIOD_MS } from '../../src/components/fighters/combat/battle-idle';
import { ATTACK_LEAD_MS } from '../../src/components/battle/combatQueue';
import { useBattleStore } from '../../src/features/battle/store';
import { BATTLE_RULES, selectBattleView, step } from '../../src/game/battle';
import { correctOption, manualBattle, wrongOption } from './continuous-fixtures';

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  const router = { replace: jest.fn(), push: jest.fn(), back: jest.fn(), canGoBack: () => false };
  return {
    Stack: { Screen: () => null },
    useRouter: () => router,
    useFocusEffect: function useFocusEffect(callback: () => void | (() => void)) {
      useEffect(callback, [callback]);
    },
  };
});

const initialAppState = AppState.currentState;
afterEach(() => {
  AppState.currentState = initialAppState;
  jest.restoreAllMocks();
  jest.useRealTimers();
});

test('major presentation fixtures schedule motion and retain readable static reduced-motion feedback', async () => {
  const timing = jest.spyOn(Reanimated, 'withTiming');
  const repeat = jest.spyOn(Reanimated, 'withRepeat');
  const cancel = jest.spyOn(Reanimated, 'cancelAnimation');

  for (const { view } of ANIMATION_PREVIEWS) {
    const before = JSON.stringify(view);
    const app = await render(
      <>
        <BattleScene view={view} motionEnabled />
        <HealthBar label="Preview health" value={view.opponent.hp} animate />
      </>,
    );
    if (combatCues(view).some(cue => cue.finishing)) expect(screen.queryByText(transitionFeedback(view).label)).toBeNull();
    else expect(screen.getByText(transitionFeedback(view).label)).toBeTruthy();
    expect(screen.getByTestId('battle-scene').props.pointerEvents).toBe('none');
    expect(screen.getByTestId('fighter-player')).toBeTruthy();
    expect(screen.getByTestId('fighter-opponent')).toBeTruthy();
    expect(screen.getByTestId('combat-skia-canvas')).toBeTruthy();
    for (const cue of combatCues(view)) {
      expect(screen.getByTestId(`damage-${cue.key}`)).toBeTruthy();
      expect(battlePresentation(view).commands[cue.attacker]).toContainEqual({ action: cue.move, atMs: cue.delayMs });
    }
    if (view.events.some((event) => event.side === 'player' && event.result.comboAfter === 3)) expect(screen.getByText('Combo x3!')).toBeTruthy();
    if (view.question?.boosterUsed) expect(screen.getByText('Extra Time activated')).toBeTruthy();

    const cancellations = cancel.mock.calls.length;
    await app.rerender(<BattleScene view={view} motionEnabled={false} />);
    expect(cancel.mock.calls.length).toBeGreaterThan(cancellations);
    if (combatCues(view).some(cue => cue.finishing)) expect(screen.queryByText(transitionFeedback(view).label)).toBeNull();
    else expect(screen.getByText(transitionFeedback(view).label)).toBeTruthy();
    for (const cue of combatCues(view)) {
      const label = cue.blocked ? 'Shielded' : cue.damage === 0 ? 'No damage' : `-${cue.damage}`;
      expect(within(screen.getByTestId(`damage-${cue.key}`)).getByText(label)).toBeTruthy();
    }
    expect(JSON.stringify(view)).toBe(before);
    await app.unmount();
  }
  for (const duration of [BATTLE_IDLE_PERIOD_MS, 380, ...ANIMATION_PREVIEWS.map(({ view }) => battlePresentation(view).endMs).filter(Boolean)]) {
    expect(timing.mock.calls.some((call) => call[1]?.duration === duration)).toBe(true);
  }
  expect(repeat).toHaveBeenCalled();
});

function renderPracticeBattle(initial: ReturnType<typeof manualBattle>) {
  useBattleStore.setState({ battle: initial, nowMs: 0, arrivals: {} });
  return render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, bottom: 34, left: 0, right: 0 } }}>
      <BattleScreen />
    </SafeAreaProvider>,
  );
}

test.each([
  { move: 'punch', answerAt: 7000 },
  { move: 'kick', answerAt: 1000 },
])('both fighters keep their idle meshes through the $move wind-up', async ({ move, answerAt }) => {
  jest.useFakeTimers();
  jest.setSystemTime(0);
  AppState.currentState = 'active';
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  const build = jest.spyOn(MeleeRig, 'buildStrikeMesh');
  const draw = jest.spyOn(MeleeRig, 'strikeVertices');
  const initial = manualBattle();
  const app = await renderPracticeBattle(initial);
  await act(() => jest.advanceTimersByTime(answerAt));
  const meshes = () => new Set(draw.mock.calls.map(([, layers]) => layers));
  const idle = meshes();
  expect(idle.size).toBe(2);
  const builds = build.mock.calls.length;
  draw.mockClear();
  await fireEvent.press(screen.getByTestId(`answer-${correctOption(initial, 'player')}`));
  const { battle, arrivals } = useBattleStore.getState();
  const [cue] = combatCues(selectBattleView(battle!, Date.now()), arrivals);
  expect(cue.move).toBe(move);
  expect(cue.attacker).toBe('player');
  const windup = meshes();
  for (const mesh of idle) expect(windup.has(mesh)).toBe(true);
  for (const result of draw.mock.results) {
    if (result.type === 'return') expect(result.value.length).toBeGreaterThan(0);
  }
  expect(build.mock.calls).toHaveLength(builds);
  await app.unmount();
});

test('own-pace play: answers lock, strikes land after their wind-up, the next question opens on time', async () => {
  jest.useFakeTimers();
  jest.setSystemTime(0);
  AppState.currentState = 'active';
  const subscribe = jest.spyOn(AppState, 'addEventListener').mockReturnValue({ remove: jest.fn() });
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  const repeat = jest.spyOn(Reanimated, 'withRepeat');
  const initial = manualBattle();
  const app = await renderPracticeBattle(initial);
  expect(repeat).toHaveBeenCalled();
  const frame = screen.getByTestId('battle-arena-region').props.style;

  await fireEvent.press(screen.getByRole('button', { name: 'Extra Time booster, ready' }));
  expect(screen.getByText('Extra Time activated')).toBeTruthy();
  await act(() => jest.advanceTimersByTime(1000));
  expect(screen.getByRole('progressbar', { name: 'Seconds remaining' }).props.accessibilityValue.now).toBe(16);

  const beforeAnswer = useBattleStore.getState().battle!;
  const option = selectBattleView(beforeAnswer, Date.now()).question!.options[correctOption(beforeAnswer, 'player')];
  const opponentHealth = () => screen.getByRole('progressbar', { name: `${initial.fighters.opponent.name} health` })
    .props.accessibilityValue.now;
  await fireEvent.press(screen.getByRole('button', { name: `${option.label}. ${option.text}` }));
  const answered = useBattleStore.getState().battle!;
  // The engine resolved the answer and the hit at once; the bar drops when the strike makes contact.
  expect(answered.cursors.player.turn.status).toBe('final');
  expect(answered.fighters.opponent.hp).toBeLessThan(100);
  expect(screen.getByTestId('question-clock').props.children).toBe('REVEAL');
  const firstHit = combatCues(selectBattleView(answered, Date.now()), useBattleStore.getState().arrivals)[0];
  expect(firstHit.contactMs).toBeGreaterThan(ATTACK_LEAD_MS);
  expect(opponentHealth()).toBe(100);
  expect(screen.getByTestId(`damage-${firstHit.key}`)).toBeTruthy();
  // Aayush's redesign: the arena camera never shakes.
  expect(StyleSheet.flatten(screen.getByTestId('battle-camera').props.style).transform).toBeUndefined();

  // The next question opens after the short delay, not after the animation, with a fresh 12 s.
  await act(() => jest.advanceTimersByTime(BATTLE_RULES.nextQuestionDelayMs));
  expect(useBattleStore.getState().battle?.cursors.player.turn.key).toBe('q2');
  expect(screen.getByRole('progressbar', { name: 'Seconds remaining' }).props.accessibilityValue.now).toBe(12);
  expect(screen.getByTestId('question-progress').props.children.join('')).toBe('Q 2/15');
  await act(() => jest.advanceTimersByTime(firstHit.contactMs));
  expect(opponentHealth()).toBe(answered.fighters.opponent.hp);

  // The rival answers on its own clock; its strike joins the queue.
  const live = useBattleStore.getState().battle!;
  const result = step(live, { type: 'answer', side: 'opponent', questionKey: 'q1', optionIndex: wrongOption(live, 'opponent'), atMs: Date.now() });
  if (!result.ok) throw new Error(result.error.message);
  await act(() => useBattleStore.setState({ battle: result.state, nowMs: Date.now() }));
  expect(screen.getByTestId('rival-progress').props.children).toBe('Q1/15');
  // The arena keeps one size from question to question.
  expect(screen.getByTestId('battle-arena-region').props.style).toEqual(frame);

  const lifecycle = subscribe.mock.calls.filter(([event]) => event === 'change').map(([, listener]) => listener);
  await act(() => lifecycle.forEach((listener) => listener('background')));
  const pausedRenderTime = useBattleStore.getState().nowMs;
  await act(() => jest.advanceTimersByTime(1000));
  expect(useBattleStore.getState().nowMs).toBe(pausedRenderTime);
  await act(() => lifecycle.forEach((listener) => listener('active')));
  expect(useBattleStore.getState().nowMs).toBeGreaterThan(pausedRenderTime);
  const next = useBattleStore.getState().battle!;
  const nextOption = selectBattleView(next, Date.now()).question!.options[correctOption(next, 'player')];
  await fireEvent.press(screen.getByRole('button', { name: `${nextOption.label}. ${nextOption.text}` }));
  expect(useBattleStore.getState().battle?.cursors.player.turn).toMatchObject({ key: 'q2', status: 'final' });
  await app.unmount();
  for (const subscription of subscribe.mock.results) {
    if (subscription.type === 'return') expect(subscription.value.remove).toHaveBeenCalled();
  }
});

test('tick renders do not restart motion; results without a hit never produce cosmetic damage', async () => {
  const view = ANIMATION_PREVIEWS[1].view;
  const timing = jest.spyOn(Reanimated, 'withTiming');
  const rigs = jest.spyOn(HumanArt, 'HumanCombatArt');
  const app = await render(<BattleScene view={view} motionEnabled />);
  const scheduled = timing.mock.calls.length;
  const drawn = rigs.mock.calls.length;
  await app.rerender(<BattleScene view={{ ...view, events: view.events.map((event) => ({ ...event })) }} motionEnabled />);
  expect(timing.mock.calls.length).toBe(scheduled);
  expect(rigs.mock.calls.length).toBe(drawn);
  expect(combatCues({ ...view, events: view.events.map((event) => ({ ...event, hit: null })) })).toEqual([]);
  await app.unmount();
});

test('compact phone layouts keep fighter frames inside their arena slots', async () => {
  const dimensions = jest.spyOn(ReactNative, 'useWindowDimensions');
  for (const [width, height] of [[360, 800], [390, 844]]) {
    dimensions.mockReturnValue({ width, height, scale: 1, fontScale: 1 });
    const app = await render(<BattleScene view={ANIMATION_PREVIEWS[0].view} motionEnabled={false} />);
    const sceneHeight = StyleSheet.flatten(screen.getByTestId('battle-scene').props.style).height;
    const art = StyleSheet.flatten(screen.getByLabelText('Astral Sage artwork').props.style);
    expect(sceneHeight).toBeGreaterThanOrEqual(170);
    expect(sceneHeight).toBeLessThanOrEqual(260);
    expect(art.height).toBeLessThan(sceneHeight);
    expect(art.width).toBeLessThan((width - 48) / 2);
    await app.unmount();
  }
});

test('compressed arena prioritizes fighters over the decorative round banner', async () => {
  await render(<BattleScene view={ANIMATION_PREVIEWS[0].view} motionEnabled={false} fill />);
  await fireEvent(screen.getByTestId('battle-scene'), 'layout', { nativeEvent: { layout: { width: 336, height: 80 } } });
  expect(StyleSheet.flatten(screen.getByLabelText('Astral Sage artwork').props.style).height).toBe(64);
  expect(screen.queryByText(transitionFeedback(ANIMATION_PREVIEWS[0].view).label)).toBeNull();
  expect(screen.getByTestId('fighter-opponent')).toBeTruthy();
});

test.each([80, 360])('impact lettering follows fighter geometry rather than covering faces in a %s px stage', async height => {
  const view = ANIMATION_PREVIEWS[1].view;
  await render(<BattleScene view={view} motionEnabled={false} fill />);
  await fireEvent(screen.getByTestId('battle-scene'), 'layout', { nativeEvent: { layout: { width: 350, height } } });
  const fighter = StyleSheet.flatten(screen.getByTestId('fighter-player').props.style);
  const word = StyleSheet.flatten(screen.getByTestId(`impact-word-${combatCues(view)[0].key}`, { includeHiddenElements: true }).props.style);
  expect(word.top).toBeCloseTo(height - fighter.bottom - fighter.height * .5);
  expect(word.top).toBeGreaterThan(height - fighter.bottom - fighter.height * .7);
});
