import { afterEach, expect, jest, test } from '@jest/globals';
import { act, render, screen, within } from '@testing-library/react-native';
import { AccessibilityInfo, AppState, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { BattleScreen } from '../src/components/battle/BattleScreen';
import { combatCues } from '../src/components/battle/combatFeedback';
import { battlePresentation } from '../src/components/battle/combatPresentation';
import { presentedPose } from '../src/components/battle/signature-motion';
import { actionDuration } from '../src/components/fighters/combat/actions';
import { BATTLE_IDLE_PERIOD_MS, battleIdlePose, stanceIntent } from '../src/components/fighters/combat/battle-idle';
import { HUMAN_ORIGIN, sampleHumanPose, type HumanPose } from '../src/components/fighters/combat/human-rig';
import { PAINTED_ANATOMY } from '../src/components/fighters/combat/painted-mesh';
import { SAGE_DURATION, SAGE_PAINT_ORDER, SAGE_PARTS, sageLayer, sagePose, sageSprite } from '../src/components/world/sage-performance';
import { FIGHTERS } from '../src/data/fighters';
import { REVEAL_MS, useBattleStore } from '../src/features/battle/store';
import { ATTACK_HOLD_MS, attackHoldMs } from '../src/features/battle/timing';
import { selectBattleView } from '../src/game/battle';
import { usePlayerStore } from '../src/store/player-store';
import { correctOption, manualBattle, ok, play, wrongOption } from './battle/continuous-fixtures';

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

/** The opponent answers first; the store then resolves the question on the player's answer. */
function awaitingPlayer(opponent: 'correct' | 'wrong') {
  const battle = manualBattle();
  return ok(battle, { type: 'answer', side: 'opponent', atMs: 500,
    optionIndex: opponent === 'correct' ? correctOption(battle, 'opponent') : wrongOption(battle, 'opponent') });
}

test('the reveal waits an extra second only when an attack will animate', () => {
  jest.useFakeTimers();
  jest.setSystemTime(1000);
  for (const [player, opponent, hold] of [['correct', 'wrong', ATTACK_HOLD_MS], ['wrong', 'wrong', 0]] as const) {
    const battle = awaitingPlayer(opponent);
    useBattleStore.setState({ battle, nowMs: 1000, revealKey: null, revealUntilMs: null, error: null });
    useBattleStore.getState().answer(player === 'correct' ? correctOption(battle, 'player') : wrongOption(battle, 'player'));
    const state = useBattleStore.getState();
    expect(state.battle?.phase).toBe('resolved');
    expect((state.revealUntilMs ?? 0) - state.nowMs).toBe(REVEAL_MS + hold);
  }
  expect(attackHoldMs(play(manualBattle(), { player: 'correct', opponent: 'correct' }).log.at(-1))).toBe(ATTACK_HOLD_MS);
  expect(attackHoldMs(play(manualBattle(), { player: 'wrong', opponent: 'wrong' }).log.at(-1))).toBe(0);
});

test('every strike lands after the hold, and each later strike stays in order', () => {
  const resolved = play(manualBattle(), { player: 'correct', opponent: 'correct' });
  const cues = combatCues(selectBattleView(resolved, resolved.nowMs));
  expect(cues).toHaveLength(2);
  expect(cues[0].delayMs).toBeGreaterThanOrEqual(ATTACK_HOLD_MS - 300);
  expect(cues[0].contactMs).toBeGreaterThanOrEqual(ATTACK_HOLD_MS);
  expect(cues[1].contactMs).toBeGreaterThan(cues[0].contactMs);
});

test('answering hands the arena a new presentation, so the stage redraws the exchange without any layout change', () => {
  // The reveal reuses its question's key. The stage is memoised on the presentation key, and the
  // old zoom used to force the redraw by resizing; with one stable layout the key alone must change.
  const waiting = awaitingPlayer('wrong');
  const asking = battlePresentation(selectBattleView(waiting, 1000));
  const resolved = ok(waiting, { type: 'answer', side: 'player', atMs: 1000, optionIndex: correctOption(waiting, 'player') });
  const revealed = battlePresentation(selectBattleView(resolved, resolved.nowMs));
  expect(asking.commands.player).toHaveLength(0);
  expect(revealed.commands.player.map((command) => command.action)).toContain('attack');
  expect(revealed.key).not.toBe(asking.key);
});

test('with reduced motion the health bars show the authoritative HP immediately', async () => {
  jest.useFakeTimers();
  jest.setSystemTime(0);
  AppState.currentState = 'active';
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  await usePlayerStore.getState().hydrate();
  const waiting = awaitingPlayer('wrong');
  const resolved = ok(waiting, { type: 'answer', side: 'player', atMs: 1000, optionIndex: correctOption(waiting, 'player') });
  useBattleStore.setState({ battle: resolved, nowMs: 1000, revealKey: resolved.log.at(-1)!.key, revealUntilMs: 1000 + REVEAL_MS + ATTACK_HOLD_MS });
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
  const still = presentedPose('arcane', [], 0, 0, 120, false);
  for (const time of samples) expect(presentedPose('arcane', [], time, time, 120, false)).toEqual(still);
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

test('the reveal keeps one stable layout and never says right or wrong on screen', async () => {
  jest.useFakeTimers();
  jest.setSystemTime(0);
  AppState.currentState = 'active';
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  await usePlayerStore.getState().hydrate();
  const waiting = awaitingPlayer('correct');
  useBattleStore.setState({ battle: waiting, nowMs: 900, revealKey: null, revealUntilMs: null });
  await render(<SafeAreaProvider initialMetrics={metrics}><BattleScreen /></SafeAreaProvider>);
  const arenaHeight = () => StyleSheet.flatten(screen.getByTestId('battle-arena-region').props.style).maxHeight;
  const before = arenaHeight();

  const picked = wrongOption(waiting, 'player');
  const resolved = ok(waiting, { type: 'answer', side: 'player', atMs: 1000, optionIndex: picked });
  await act(() => useBattleStore.setState({ battle: resolved, nowMs: 1000, revealKey: resolved.log.at(-1)!.key, revealUntilMs: 1000 + REVEAL_MS + ATTACK_HOLD_MS }));
  // No zoom: the arena keeps its size and the question stays, revealing in place.
  expect(arenaHeight()).toBe(before);
  expect(screen.getByTestId('battle-question')).toBeTruthy();
  const correct = screen.getByTestId(`answer-${correctOption(waiting, 'player')}`);
  expect(correct.props.accessibilityLabel).toMatch(/correct answer/);
  // Your own pick stays a neutral "your pick" visually; only assistive tech hears "wrong".
  const mine = screen.getByTestId(`answer-${picked}`);
  expect(mine.props.accessibilityLabel).toMatch(/your answer, wrong$/);
  expect(StyleSheet.flatten(mine.props.style).borderColor).not.toBe(StyleSheet.flatten(correct.props.style).borderColor);
  expect(within(screen.getByTestId('battle-scene')).queryByText(/Correct|Wrong|Time's up/)).toBeNull();
  expect(screen.queryByTestId('battle-correct-answer')).toBeNull();
  // Screen readers still learn who scored.
  expect(within(screen.getByTestId('question-resolution')).getByLabelText(/You: Wrong answer\. 0 damage dealt\. Rival: Correct\./)).toBeTruthy();
});

test('body language tells the result: strikers load up, targets brace, nobody moves on a double miss', () => {
  const posesFor = (moves: { player: 'correct' | 'wrong'; opponent: 'correct' | 'wrong' }) => {
    const resolved = play(manualBattle(), moves);
    return battlePresentation(selectBattleView(resolved, resolved.nowMs));
  };
  const strike = posesFor({ player: 'correct', opponent: 'wrong' });
  expect(stanceIntent(strike.commands.player)).toBe(1);
  expect(stanceIntent(strike.commands.opponent)).toBe(-1);
  const holdEnd = strike.commands.player[0].atMs;
  expect(holdEnd).toBeGreaterThanOrEqual(ATTACK_HOLD_MS - 300);
  const idleTime = 3000;
  const loaded = presentedPose('arcane', strike.commands.player, holdEnd - 10, idleTime, 120, true);
  const relaxed = battleIdlePose('arcane', idleTime, 120);
  expect(loaded.angles.torso - relaxed.angles.torso).toBeGreaterThan(.06);
  const braced = presentedPose('shadow', strike.commands.opponent, holdEnd - 10, idleTime, 120, true);
  expect(braced.angles.torso - battleIdlePose('shadow', idleTime, 120).angles.torso).toBeLessThan(-.04);
  const miss = posesFor({ player: 'wrong', opponent: 'wrong' });
  expect(miss.cues).toHaveLength(0);
  expect(stanceIntent(miss.commands.player)).toBe(0);
  expect(presentedPose('arcane', miss.commands.player, 900, idleTime, 120, true)).toEqual(relaxed);
});

test('every action is entered and left without a pose snap', () => {
  const resolved = play(manualBattle(), { player: 'correct', opponent: 'correct' });
  const presentation = battlePresentation(selectBattleView(resolved, resolved.nowMs));
  const jump = (a: HumanPose, b: HumanPose) => Math.max(...(Object.keys(a.angles) as (keyof HumanPose['angles'])[])
    .map((joint) => Math.abs(a.angles[joint] - b.angles[joint])));
  for (const side of ['player', 'opponent'] as const) {
    const fighterId = presentation.fighters[side];
    for (const command of presentation.commands[side]) {
      for (const edge of [command.atMs, command.atMs + actionDuration(command.action)]) {
        const before = presentedPose(fighterId, presentation.commands[side], edge - 1, 3000, 120, true);
        const after = presentedPose(fighterId, presentation.commands[side], edge + 1, 3000, 120, true);
        expect(jump(before, after)).toBeLessThan(.05);
      }
    }
  }
});
