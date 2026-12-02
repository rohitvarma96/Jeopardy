import { afterEach, expect, jest, test } from '@jest/globals';
import { act, render, screen, within } from '@testing-library/react-native';
import { AccessibilityInfo, AppState, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { BattleScreen } from '../src/components/battle/BattleScreen';
import { combatCues } from '../src/components/battle/combatFeedback';
import { battlePresentation } from '../src/components/battle/combatPresentation';
import { stageFrame, type StageContext } from '../src/components/battle/choreography';
import { commandDuration, isMove, type StageCommand } from '../src/components/battle/moves';
import type { FighterId } from '../src/game/types/fighter';
import { BATTLE_IDLE_PERIOD_MS, battleIdlePose, stanceIntent } from '../src/components/fighters/combat/battle-idle';
import { HUMAN_ORIGIN, sampleHumanPose, type HumanPose } from '../src/components/fighters/combat/human-rig';
import { PAINTED_ANATOMY } from '../src/components/fighters/combat/painted-mesh';
import { SAGE_DURATION, SAGE_PAINT_ORDER, SAGE_PARTS, sageLayer, sagePose, sageSprite } from '../src/components/world/sage-performance';
import { FIGHTERS } from '../src/data/fighters';
import { ATTACK_LEAD_MS } from '../src/components/battle/combatQueue';
import { useBattleStore } from '../src/features/battle/store';
import { eventId, selectBattleView, type BattleState } from '../src/game/battle';
import { usePlayerStore } from '../src/store/player-store';
import { answer, correctOption, manualBattle, ok, play, wrongOption } from './battle/continuous-fixtures';

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  const router = { replace: jest.fn(), push: jest.fn(), back: jest.fn(), canGoBack: () => false };
  return {
    Stack: { Screen: () => null }, useRouter: () => router,
    useFocusEffect: (callback: () => void | (() => void)) => useEffect(callback, [callback]),
  };
});

const initialAppState = AppState.currentState;
afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers(); AppState.currentState = initialAppState; });

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, bottom: 34, left: 0, right: 0 } };

/** The rival has already answered question 1; the player has not. */
function awaitingPlayer(opponent: 'correct' | 'wrong') {
  const battle = manualBattle();
  return answer(battle, 'opponent', opponent, 500);
}

/** Every published event as if this device saw it at `atMs`. */
const arrivedAt = (state: BattleState, atMs = 0) => Object.fromEntries(state.log.map((event) => [eventId(event), atMs]));

const CONTEXT: StageContext = { reach: { punch: 180, kick: 180 }, scale: .44 };
/** The painted pose a side shows at `elapsed` on the arena clock. */
const poseAt = (fighterId: FighterId, commands: StageCommand[], elapsed: number, idle: number, motion = true) =>
  stageFrame(fighterId, commands, elapsed, idle, CONTEXT, motion).pose;

test('a correct answer publishes its strike at once; the arena starts it after a short load-up', () => {
  jest.useFakeTimers();
  jest.setSystemTime(1000);
  const battle = manualBattle();
  useBattleStore.setState({ battle, nowMs: 0, arrivals: {}, error: null });
  useBattleStore.getState().answer(correctOption(battle, 'player'));
  const state = useBattleStore.getState();
  expect(state.battle!.log).toHaveLength(1);
  expect(state.battle!.fighters.opponent.hp).toBeLessThan(100);
  expect(state.arrivals).toEqual({ 'player-q1': 1000 });
  const cues = combatCues(selectBattleView(state.battle!, state.nowMs), state.arrivals);
  expect(cues).toHaveLength(1);
  expect(cues[0].delayMs).toBe(ATTACK_LEAD_MS);

  // A miss publishes its result but no strike.
  const fresh = manualBattle();
  useBattleStore.setState({ battle: fresh, nowMs: 0, arrivals: {}, error: null });
  useBattleStore.getState().answer(wrongOption(fresh, 'player'));
  const missed = useBattleStore.getState();
  expect(missed.battle!.log).toHaveLength(1);
  expect(combatCues(selectBattleView(missed.battle!, missed.nowMs), missed.arrivals)).toEqual([]);
});

test('strikes that overlap play back to back and in order', () => {
  const both = play(manualBattle(), { player: 'correct', opponent: 'correct' });
  const cues = combatCues(selectBattleView(both, both.nowMs), arrivedAt(both));
  expect(cues.map((cue) => cue.attacker)).toEqual(['player', 'opponent']);
  expect(cues[0].delayMs).toBe(ATTACK_LEAD_MS);
  expect(cues[1].delayMs).toBeGreaterThan(cues[0].contactMs);
  expect(cues[1].contactMs).toBeGreaterThan(cues[0].contactMs);
});

test('each new strike hands the arena a new presentation; a growing exchange keeps its clock', () => {
  const asking = battlePresentation(selectBattleView(manualBattle(), 0), false, {});
  const first = answer(manualBattle(), 'player', 'correct', 1000);
  const firstArrivals = arrivedAt(first, 1000);
  const one = battlePresentation(selectBattleView(first, first.nowMs), false, firstArrivals);
  expect(asking.commands.player).toHaveLength(0);
  expect(one.commands.player.some((command) => isMove(command.action))).toBe(true);
  expect(one.key).not.toBe(asking.key);
  expect(one.startMs).toBe(1000);

  // The rival strikes while the first exchange is still playing: same window, same clock.
  const second = answer(first, 'opponent', 'correct', 1100);
  const two = battlePresentation(selectBattleView(second, second.nowMs), false, { ...firstArrivals, 'opponent-q1': 1100 });
  expect(two.key).not.toBe(one.key);
  expect(two.clockKey).toBe(one.clockKey);
  expect(two.cues).toHaveLength(2);

  // Long after it finished, the next strike opens a new window and restarts the clock.
  const later = answer(ok(second, { type: 'tick', atMs: 9000 }), 'player', 'correct', 9500);
  const three = battlePresentation(selectBattleView(later, later.nowMs), false,
    { ...firstArrivals, 'opponent-q1': 1100, 'player-q2': 9500 });
  expect(three.clockKey).not.toBe(two.clockKey);
  expect(three.cues.map((cue) => cue.key)).toEqual(['player-q2-hit']);
  expect(three.startMs).toBe(9500);
});

test('with reduced motion the health bars show the authoritative HP immediately', async () => {
  jest.useFakeTimers();
  jest.setSystemTime(1000);
  AppState.currentState = 'active';
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  await usePlayerStore.getState().hydrate();
  const waiting = awaitingPlayer('wrong');
  const resolved = answer(waiting, 'player', 'correct', 1000);
  useBattleStore.setState({ battle: resolved, nowMs: 1000, arrivals: arrivedAt(resolved, 1000) });
  await render(<SafeAreaProvider initialMetrics={metrics}><BattleScreen /></SafeAreaProvider>);
  expect(screen.getByRole('progressbar', { name: 'Rival health' }).props.accessibilityValue.now).toBe(resolved.fighters.opponent.hp);
  expect(resolved.fighters.opponent.hp).toBeLessThan(100);
});

function footY(pose: HumanPose, front: boolean) {
  const upper = front ? pose.angles.frontThigh : pose.angles.backThigh;
  const lower = front ? pose.angles.frontShin : pose.angles.backShin;
  return HUMAN_ORIGIN.y + pose.y + Math.cos(upper) * 116 + Math.cos(upper + lower) * 114 + 9;
}

const samples = Array.from({ length: 97 }, (_, index) => index * BATTLE_IDLE_PERIOD_MS / 96);

test.each(FIGHTERS.map((fighter) => fighter.id))('%s keeps living while answering: feet planted, prop upright, seamless loop', (fighterId) => {
  const rest = sampleHumanPose('idle', 0, 3000, 0, 120);
  const backProp = PAINTED_ANATOMY[fighterId].attachment?.joint === 'backHand';
  const propChain = (pose: HumanPose) => backProp
    ? pose.angles.backArm + pose.angles.backForearm + pose.angles.backHand
    : pose.angles.frontArm + pose.angles.frontForearm + pose.angles.frontHand;
  const range = (pick: (pose: HumanPose) => number) => {
    const values = samples.map((time) => pick(battleIdlePose(fighterId, time, 120)));
    return Math.max(...values) - Math.min(...values);
  };
  for (const time of samples) {
    const pose = battleIdlePose(fighterId, time, 120);
    expect(footY(pose, false)).toBeCloseTo(HUMAN_ORIGIN.ground, 4);
    expect(footY(pose, true)).toBeCloseTo(HUMAN_ORIGIN.ground, 4);
    // Shoulder, elbow and wrist counter-rotate, so the held prop keeps its orientation.
    expect(propChain(pose)).toBeCloseTo(propChain(rest), 6);
    expect(Math.abs(pose.angles.head - rest.angles.head)).toBeLessThan(.15);
  }
  expect(range((pose) => pose.angles.head)).toBeGreaterThan(.04);
  expect(range((pose) => pose.angles.torso)).toBeGreaterThan(.015);
  expect(range((pose) => backProp ? pose.angles.backArm : pose.angles.frontArm)).toBeGreaterThan(.05);
  expect(range((pose) => pose.y)).toBeGreaterThan(3);
  const start = battleIdlePose(fighterId, 0, 120), end = battleIdlePose(fighterId, BATTLE_IDLE_PERIOD_MS, 120);
  for (const joint of Object.keys(start.angles) as (keyof HumanPose['angles'])[]) {
    expect(end.angles[joint]).toBeCloseTo(start.angles[joint], 6);
  }
});

test('the six Brawlers idle with distinct rhythms, and reduced motion stays perfectly still', () => {
  const traces = FIGHTERS.map((fighter) => samples.map((time) => battleIdlePose(fighter.id, time, 120).angles.head.toFixed(4)).join());
  expect(new Set(traces).size).toBe(FIGHTERS.length);
  const still = poseAt('arcane', [], 0, 0, false);
  for (const time of samples) expect(poseAt('arcane', [], time, time, false)).toEqual(still);
});

test('one atlas draw places every Sage part exactly where the per-layer transform did', () => {
  for (const clip of Object.keys(SAGE_DURATION) as (keyof typeof SAGE_DURATION)[]) {
    for (let time = 0; time <= SAGE_DURATION[clip]; time += 50) {
      const pose = sagePose(clip, time);
      for (const layer of SAGE_PAINT_ORDER) {
        const frame = sageLayer(layer, pose), part = SAGE_PARTS[frame.part], sprite = sageSprite(layer, pose);
        expect(sprite.rect).toEqual(part.rect);
        const cos = Math.cos(frame.rotation), sin = Math.sin(frame.rotation);
        for (const [u, v] of [[0, 0], [part.rect.width, 0], [0, part.rect.height], [part.rect.width, part.rect.height], [17, 41]]) {
          // Reference: translate(x, y) rotate scale translate(-anchor), as the layered renderer composed it.
          const lx = (u - part.anchor.x) * frame.scale, ly = (v - part.anchor.y) * frame.scale;
          const expected = { x: frame.x + lx * cos - ly * sin, y: frame.y + lx * sin + ly * cos };
          expect(sprite.scos * u - sprite.ssin * v + sprite.tx).toBeCloseTo(expected.x, 6);
          expect(sprite.ssin * u + sprite.scos * v + sprite.ty).toBeCloseTo(expected.y, 6);
        }
      }
    }
  }
});

test('an answer locks in place: the correct option lights, nothing on screen says right or wrong', async () => {
  jest.useFakeTimers();
  jest.setSystemTime(900);
  AppState.currentState = 'active';
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  await usePlayerStore.getState().hydrate();
  const waiting = awaitingPlayer('correct');
  useBattleStore.setState({ battle: waiting, nowMs: 900, arrivals: {}, error: null });
  await render(<SafeAreaProvider initialMetrics={metrics}><BattleScreen /></SafeAreaProvider>);
  const arenaHeight = () => StyleSheet.flatten(screen.getByTestId('battle-arena-region').props.style).maxHeight;
  const before = arenaHeight();

  const picked = wrongOption(waiting, 'player');
  await act(() => { jest.setSystemTime(1000); useBattleStore.getState().answer(picked); });
  // No zoom: the arena keeps its size and the question stays, locking in place.
  expect(arenaHeight()).toBe(before);
  expect(screen.getByTestId('battle-question')).toBeTruthy();
  expect(screen.getByTestId('question-clock').props.children).toBe('LOCKED');
  const correct = screen.getByTestId(`answer-${correctOption(waiting, 'player')}`);
  expect(correct.props.accessibilityLabel).toMatch(/correct answer/);
  // Your own pick stays a neutral "your pick" visually; only assistive tech hears "wrong".
  const mine = screen.getByTestId(`answer-${picked}`);
  expect(mine.props.accessibilityLabel).toMatch(/your answer, wrong$/);
  expect(StyleSheet.flatten(mine.props.style).borderColor).not.toBe(StyleSheet.flatten(correct.props.style).borderColor);
  expect(within(screen.getByTestId('battle-scene')).queryByText(/Correct|Wrong|Time's up/)).toBeNull();
  // Screen readers still learn the latest result.
  expect(within(screen.getByTestId('question-resolution')).getByLabelText('You: Wrong answer. No attack.')).toBeTruthy();
});

test('body language tells the result: strikers load up, waiting targets brace, a wrong answer fizzles', () => {
  const resolvedFor = (moves: { player: 'correct' | 'wrong'; opponent: 'correct' | 'wrong' }) => {
    const resolved = play(manualBattle(), moves);
    return { view: selectBattleView(resolved, resolved.nowMs), arrivals: arrivedAt(resolved) };
  };
  const { view, arrivals } = resolvedFor({ player: 'correct', opponent: 'wrong' });
  // The rival has not answered yet: the striker loads up and the rival braces for the blow.
  const waiting = battlePresentation({ ...view, events: view.events.filter((event) => event.side === 'player') }, false, arrivals);
  expect(stanceIntent(waiting.commands.player)).toBe(1);
  expect(stanceIntent(waiting.commands.opponent)).toBe(-1);
  const holdEnd = waiting.commands.player[0].atMs;
  expect(holdEnd).toBe(ATTACK_LEAD_MS);
  const idleTime = 3000;
  const loaded = poseAt('arcane', waiting.commands.player, holdEnd - 10, idleTime);
  const relaxed = battleIdlePose('arcane', idleTime, 120);
  expect(loaded.angles.torso - relaxed.angles.torso).toBeGreaterThan(.06);
  const braced = poseAt('shadow', waiting.commands.opponent, holdEnd - 10, idleTime);
  expect(braced.angles.torso - battleIdlePose('shadow', idleTime, 120).angles.torso).toBeLessThan(-.04);
  // The rival answered wrong: it fizzles, slumping forward, and then takes the blow.
  const strike = battlePresentation(view, false, arrivals);
  expect(stanceIntent(strike.commands.player)).toBe(1);
  expect(strike.commands.opponent.map((command) => command.action)).toEqual(['fizzle', 'knockback']);
  expect(stageFrame('shadow', strike.commands.opponent, 150, idleTime, CONTEXT, true).body.tilt).toBeGreaterThan(.04);
  // A double miss: no strike; both sides fizzle, then settle back into their stance.
  const miss = battlePresentation(resolvedFor({ player: 'wrong', opponent: 'wrong' }).view, false, arrivals);
  expect(miss.cues).toHaveLength(0);
  expect(miss.commands.player.map((command) => command.action)).toEqual(['fizzle']);
  expect(miss.commands.opponent.map((command) => command.action)).toEqual(['fizzle']);
  expect(stanceIntent(miss.commands.player)).toBe(0);
  expect(poseAt('arcane', miss.commands.player, 900, idleTime)).toEqual(battleIdlePose('arcane', idleTime, 0));
});

test('every action is entered and left without a pose or body snap (only a hit lands with a jolt)', () => {
  const resolved = play(manualBattle(), { player: 'correct', opponent: 'correct' });
  const presentation = battlePresentation(selectBattleView(resolved, resolved.nowMs), false, arrivedAt(resolved));
  const jump = (a: HumanPose, b: HumanPose) => Math.max(...(Object.keys(a.angles) as (keyof HumanPose['angles'])[])
    .map((joint) => Math.abs(a.angles[joint] - b.angles[joint])));
  for (const side of ['player', 'opponent'] as const) {
    const fighterId = presentation.fighters[side], commands = presentation.commands[side];
    for (const command of commands) {
      const edges = [command.atMs + commandDuration(fighterId, command)];
      if (command.action !== 'knockback') edges.push(command.atMs);
      for (const edge of edges) {
        const before = stageFrame(fighterId, commands, edge - 1, 3000, CONTEXT, true);
        const after = stageFrame(fighterId, commands, edge + 1, 3000, CONTEXT, true);
        expect(jump(before.pose, after.pose)).toBeLessThan(.05);
        expect(Math.abs(before.body.travel - after.body.travel) + Math.abs(before.body.lift - after.body.lift)).toBeLessThan(4);
      }
    }
  }
});
