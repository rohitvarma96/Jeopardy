import { afterEach, describe, expect, jest, test } from '@jest/globals';
import { renderHook } from '@testing-library/react-native';
import { useRef } from 'react';
import * as Reanimated from 'react-native-reanimated';

import { ANIMATION_PREVIEWS } from '../../src/components/battle/animationPreviews';
import { useCombatClock } from '../../src/components/battle/CombatStage';
import { battlePresentation } from '../../src/components/battle/combatPresentation';
import {
  ATTACK_LEAD_MS, BACKLOG_SKIP_MS, combatWindow, CUE_TAIL_MS, QUEUE_GAP_MS,
} from '../../src/components/battle/combatQueue';
import { actionContact } from '../../src/components/fighters/combat/actions';
import { BATTLE_IDLE_PERIOD_MS } from '../../src/components/fighters/combat/battle-idle';
import type { BattleView, Resolution } from '../../src/game/battle';

afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers(); });

/** The combat clock's latest timing call, ignoring the 12 s battle-idle loop. */
function lastClockTiming(timing: { mock: { calls: unknown[][] } }) {
  const calls = timing.mock.calls.filter((call) => (call[1] as { duration?: number } | undefined)?.duration !== BATTLE_IDLE_PERIOD_MS);
  const call = calls[calls.length - 1];
  return call ? { to: call[0], duration: (call[1] as { duration: number }).duration } : null;
}

const base = ANIMATION_PREVIEWS[1].view;
const template = base.events[0];
/** `count` alternating strikes on questions q1, q2, ... (combo 1: plain attacks). */
function strikes(count: number): BattleView {
  const events: Resolution[] = Array.from({ length: count }, (_, index) => {
    const side = index % 2 === 0 ? 'player' as const : 'opponent' as const;
    return {
      ...template, key: `q${Math.floor(index / 2) + 1}`, side,
      result: { ...template.result, comboAfter: 1 },
      hit: { ...template.hit!, attacker: side },
    };
  });
  return { ...base, events };
}

describe('combat event queue', () => {
  test('a fresh strike loads up briefly, then winds up to contact', () => {
    const [cue] = combatWindow(strikes(1))!.cues;
    expect(cue).toMatchObject({ key: 'player-q1-hit', attacker: 'player', target: 'opponent', delayMs: ATTACK_LEAD_MS });
    expect(cue.contactMs).toBe(ATTACK_LEAD_MS + actionContact(base.player.fighterId, 'attack'));
  });

  test('overlapping strikes play back to back, each after the previous contact', () => {
    const view = strikes(2);
    const window = combatWindow(view, { 'player-q1': 1_000, 'opponent-q1': 1_100 })!;
    expect(window.startMs).toBe(1_000);
    const [first, second] = window.cues;
    expect(second.delayMs).toBeGreaterThanOrEqual(first.contactMs + QUEUE_GAP_MS);
    expect(second.contactMs).toBe(second.delayMs + actionContact(base.opponent.fighterId, 'attack'));
  });

  test('a strike after the exchange has finished opens a new window', () => {
    const view = strikes(2);
    const first = combatWindow(view, { 'player-q1': 1_000 })!;
    const end = first.startMs + first.cues[0].contactMs + CUE_TAIL_MS;
    const next = combatWindow(view, { 'player-q1': 1_000, 'opponent-q1': end })!;
    expect(next).toMatchObject({ startMs: end, key: 'opponent-q1' });
    expect(next.cues.map((cue) => cue.key)).toEqual(['opponent-q1-hit']);
    expect(next.cues[0].delayMs).toBe(ATTACK_LEAD_MS);
    const joined = combatWindow(view, { 'player-q1': 1_000, 'opponent-q1': end - 1 })!;
    expect(joined.key).toBe('player-q1');
    expect(joined.cues).toHaveLength(2);
  });

  test('a queue more than 1.5 s behind skips wind-ups: those strikes land as soon as their turn comes', () => {
    const cues = combatWindow(strikes(10))!.cues;
    const skipped = cues.filter((cue) => cue.contactMs - QUEUE_GAP_MS - ATTACK_LEAD_MS > BACKLOG_SKIP_MS);
    expect(skipped.length).toBeGreaterThan(0);
    for (const [index, cue] of cues.entries()) {
      if (index === 0) continue;
      const begin = cues[index - 1].contactMs + QUEUE_GAP_MS;
      const behind = begin - ATTACK_LEAD_MS > BACKLOG_SKIP_MS;
      // Skipped: contact on the queue beat itself; otherwise a full wind-up from the beat.
      expect(cue.contactMs).toBe(behind ? begin : begin + actionContact(cue.attacker === 'player' ? base.player.fighterId : base.opponent.fighterId, 'attack'));
    }
    // Even ten strikes at once drain quickly: the queue never runs far beyond the skip threshold.
    expect(cues[cues.length - 1].contactMs).toBeLessThan(BACKLOG_SKIP_MS + 10 * QUEUE_GAP_MS + 1_000);
  });

  test('results without a hit never queue, and events this device never saw are not replayed', () => {
    const view = strikes(2);
    expect(combatWindow({ ...view, events: view.events.map((event) => ({ ...event, hit: null })) })).toBeNull();
    expect(combatWindow(view, { 'opponent-q1': 50 })!.cues.map((cue) => cue.key)).toEqual(['opponent-q1-hit']);
    expect(combatWindow(view, {})).toBeNull();
  });
});

describe('combat clock', () => {
  test('a growing window keeps its clock on wall time; a new window restarts it', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(0);
    const timing = jest.spyOn(Reanimated, 'withTiming');
    const one = battlePresentation(strikes(1), false, { 'player-q1': 0 });
    const two = battlePresentation(strikes(2), false, { 'player-q1': 0, 'opponent-q1': 100 });
    expect(two.clockKey).toBe(one.clockKey);
    const hook = await renderHook<ReturnType<typeof useCombatClock>, { presentation: typeof one }>(
      ({ presentation }) => useCombatClock(presentation, true), { initialProps: { presentation: one } });
    expect(lastClockTiming(timing)).toEqual({ to: one.endMs, duration: one.endMs });
    // 400 ms later the rival's strike joins: the clock carries on from 400 ms to the new end.
    jest.setSystemTime(400);
    await hook.rerender({ presentation: two });
    expect(lastClockTiming(timing)).toEqual({ to: two.endMs, duration: two.endMs - 400 });
    jest.setSystemTime(60_000);
    const fresh = battlePresentation(strikes(2), false, { 'player-q1': 0, 'opponent-q1': 60_000 });
    await hook.rerender({ presentation: fresh });
    expect(lastClockTiming(timing)).toEqual({ to: fresh.endMs, duration: fresh.endMs });
  });

  test('every exchange plays in full, although shared-value writes reach the UI thread later', async () => {
    // Like the native runtime: set() is queued for the UI thread, get() reads what the UI has.
    const queues: { ui: unknown; queue: unknown[] }[] = [];
    jest.spyOn(Reanimated, 'useSharedValue').mockImplementation(function useNativeLikeSharedValue(initial: unknown) {
      const ref = useRef<{ ui: unknown; queue: unknown[] } | null>(null);
      if (!ref.current) {
        ref.current = { ui: initial, queue: [] };
        queues.push(ref.current);
      }
      const state = ref.current;
      const write = (value: unknown) => { state.queue.push(value); };
      return { get: () => state.ui, set: write, get value() { return state.ui; }, set value(next) { write(next); } } as never;
    } as never);
    const uiThreadRuns = () => queues.forEach((state) => {
      if (state.queue.length) state.ui = state.queue[state.queue.length - 1];
      state.queue = [];
    });
    jest.useFakeTimers();
    jest.setSystemTime(0);
    const timing = jest.spyOn(Reanimated, 'withTiming');
    const first = battlePresentation(strikes(1), false, { 'player-q1': 0 });
    const hook = await renderHook<ReturnType<typeof useCombatClock>, { presentation: typeof first }>(
      ({ presentation }) => useCombatClock(presentation, true), { initialProps: { presentation: first } });
    expect(lastClockTiming(timing)).toEqual({ to: first.endMs, duration: first.endMs });
    uiThreadRuns(); // The first exchange plays out: the UI clock now sits at its end.

    // Seconds later two strikes land: the new window must play its whole length, not the leftover
    // between the old end and the new one (which once squeezed it into a flicker or skipped it).
    jest.setSystemTime(5_000);
    const second = battlePresentation(strikes(3), false, { 'player-q1': 0, 'opponent-q1': 5_000, 'player-q2': 5_000 });
    expect(second.clockKey).not.toBe(first.clockKey);
    expect(second.endMs).toBeGreaterThan(first.endMs);
    const clockCalls = () => timing.mock.calls.filter((call) => (call[1] as { duration?: number } | undefined)?.duration !== BATTLE_IDLE_PERIOD_MS).length;
    const before = clockCalls();
    await hook.rerender({ presentation: second });
    expect(clockCalls()).toBe(before + 1);
    expect(lastClockTiming(timing)).toEqual({ to: second.endMs, duration: second.endMs });
  });

  test('a late mount picks the window up at wall time instead of replaying it', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(10_500);
    const timing = jest.spyOn(Reanimated, 'withTiming');
    const presentation = battlePresentation(strikes(1), false, { 'player-q1': 10_000 });
    expect(presentation.startMs).toBe(10_000);
    const hook = await renderHook(() => useCombatClock(presentation, true));
    expect(lastClockTiming(timing)).toEqual({ to: presentation.endMs, duration: presentation.endMs - 500 });
    await hook.unmount();

    jest.setSystemTime(60_000);
    timing.mockClear();
    const settled = await renderHook(() => useCombatClock(presentation, true));
    expect(lastClockTiming(timing)).toBeNull();
    expect(settled.result.current.elapsed.get()).toBe(presentation.endMs);
  });
});
