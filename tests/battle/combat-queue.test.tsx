import { afterEach, describe, expect, jest, test } from '@jest/globals';
import { renderHook } from '@testing-library/react-native';
import { useRef } from 'react';
import * as Reanimated from 'react-native-reanimated';

import { ANIMATION_PREVIEWS } from '../../src/components/battle/animationPreviews';
import { useCombatClock } from '../../src/components/battle/CombatStage';
import { battlePresentation } from '../../src/components/battle/combatPresentation';
import {
  ATTACK_LEAD_MS, BACKLOG_SKIP_MS, CATCH_UP_MS, combatWindow, CUE_TAIL_MS, RECOIL_GAP_MS,
} from '../../src/components/battle/combatQueue';
import { chooseMove, KICK_SPEED_BONUS, moveBeats } from '../../src/components/battle/moves';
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
/** `count` alternating strikes on questions q1, q2, ... (combo 1 and a speed bonus of 2: kicks). */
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

describe('move choice', () => {
  const event = (speedBonus: number, comboAfter: number, doubled = false) => ({ hit: { doubled, speedBonus }, result: { comboAfter } });
  test('a knockout blow is the finisher, whatever else is true', () => {
    expect(chooseMove(event(3, 3, true), true)).toBe('finisher');
    expect(chooseMove(event(0, 1), true)).toBe('finisher');
  });
  test('Double Damage, or every 3rd correct in a row, is the signature', () => {
    expect(chooseMove(event(0, 1, true), false)).toBe('signature');
    for (const combo of [3, 6, 9]) expect(chooseMove(event(0, combo), false)).toBe('signature');
    for (const combo of [1, 2, 4, 5, 7]) expect(chooseMove(event(0, combo), false)).not.toBe('signature');
  });
  test('a fast correct answer (speed bonus 2+, under 6 s) is a kick; otherwise a punch', () => {
    expect(chooseMove(event(3, 1), false)).toBe('kick');
    expect(chooseMove(event(KICK_SPEED_BONUS, 2), false)).toBe('kick');
    expect(chooseMove(event(1, 1), false)).toBe('punch');
    expect(chooseMove(event(0, 4), false)).toBe('punch');
  });
});

describe('combat event queue', () => {
  test('a fresh move loads up briefly, then plays to contact', () => {
    const [cue] = combatWindow(strikes(1))!.cues;
    expect(cue).toMatchObject({ key: 'player-q1-hit', attacker: 'player', target: 'opponent', delayMs: ATTACK_LEAD_MS, move: 'kick' });
    const beats = moveBeats(base.player.fighterId, cue.move);
    expect(cue).toMatchObject({
      contactMs: ATTACK_LEAD_MS + beats.contact, hitStopMs: beats.hitStop,
      bodyEndMs: ATTACK_LEAD_MS + beats.bodyEnd, fxEndMs: ATTACK_LEAD_MS + beats.fxEnd,
    });
  });

  test('moves play one at a time: the next waits for the contact, its hit-stop and the recoil gap', () => {
    const window = combatWindow(strikes(2), { 'player-q1': 1_000, 'opponent-q1': 1_100 })!;
    expect(window.startMs).toBe(1_000);
    const [first, second] = window.cues;
    expect(second.delayMs).toBe(first.contactMs + first.hitStopMs + RECOIL_GAP_MS);
    expect(second.contactMs).toBe(second.delayMs + moveBeats(base.opponent.fighterId, second.move).contact);
  });

  test("a side's next move waits until its own body is free", () => {
    const view = strikes(1);
    const twice = { ...view, events: [view.events[0], { ...view.events[0], key: 'q2' }] };
    const [first, second] = combatWindow(twice)!.cues;
    expect(first.attacker).toBe(second.attacker);
    expect(second.delayMs).toBeGreaterThanOrEqual(first.bodyEndMs);
  });

  test('a move after the exchange has finished opens a new window', () => {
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

  test('catching up: over 1.2 s behind plays a quick punch, over 2.5 s lands at once', () => {
    const cues = combatWindow(strikes(12))!.cues;
    let previous: (typeof cues)[number] | null = null, quick = 0, skipped = 0;
    const free = { player: -Infinity, opponent: -Infinity };
    for (const cue of cues) {
      const begin = Math.max(ATTACK_LEAD_MS, previous ? previous.contactMs + previous.hitStopMs + RECOIL_GAP_MS : -Infinity, free[cue.attacker]);
      const behind = begin - ATTACK_LEAD_MS;
      expect(cue.move).toBe(behind > CATCH_UP_MS ? 'punch' : 'kick');
      // Far behind: contact on the queue beat itself; otherwise the move starts on the beat.
      expect(cue.contactMs).toBe(behind > BACKLOG_SKIP_MS ? begin : begin + moveBeats('arcane', cue.move).contact);
      if (behind > CATCH_UP_MS) quick++;
      if (behind > BACKLOG_SKIP_MS) skipped++;
      free[cue.attacker] = cue.bodyEndMs;
      previous = cue;
    }
    expect(quick).toBeGreaterThan(skipped);
    expect(skipped).toBeGreaterThan(0);
    // Even a dozen moves at once drain quickly: the queue never runs far beyond the skip threshold.
    expect(cues[cues.length - 1].contactMs).toBeLessThan(BACKLOG_SKIP_MS + 12 * 700);
  });

  test('a finisher is never downgraded, however far behind it lands', () => {
    const view = strikes(12), last = view.events[11];
    const finished: BattleView = {
      ...view, events: [...view.events.slice(0, 11), { ...last, hit: { ...last.hit!, targetHp: 0 } }],
      outcome: { winner: last.side, reason: 'knockout', atMs: 1 },
    };
    const cue = combatWindow(finished)!.cues[11];
    expect(cue).toMatchObject({ move: 'finisher', finishing: true });
    expect(cue.contactMs - cue.delayMs).toBe(moveBeats(finished[cue.attacker].fighterId, 'finisher').contact);
  });

  test('results without a hit never queue, and events this device never saw are not replayed', () => {
    const view = strikes(2);
    expect(combatWindow({ ...view, events: view.events.map((event) => ({ ...event, hit: null })) })).toBeNull();
    expect(combatWindow(view, { 'opponent-q1': 50 })!.cues.map((cue) => cue.key)).toEqual(['opponent-q1-hit']);
    expect(combatWindow(view, {})).toBeNull();
  });
});

describe('fizzle', () => {
  /** A wrong answer or timeout from `side` on question `key`. */
  const miss = (side: 'player' | 'opponent', key: string, outcome: 'wrong' | 'timeout'): Resolution => ({
    ...template, key, side, result: { ...template.result, outcome, comboAfter: 0 }, hit: null,
  });

  test('a wrong answer or a timeout fizzles on its own, keeping the clock running', () => {
    for (const outcome of ['wrong', 'timeout'] as const) {
      const window = combatWindow({ ...base, events: [miss('opponent', 'q1', outcome)] })!;
      expect(window.cues).toEqual([]);
      expect(window.fizzles).toEqual([{ side: 'opponent', atMs: 0 }]);
      const presentation = battlePresentation({ ...base, events: [miss('opponent', 'q1', outcome)] });
      expect(presentation.commands.opponent).toEqual([{ action: 'fizzle', atMs: 0 }]);
      expect(presentation.endMs).toBeGreaterThanOrEqual(450);
    }
  });

  test('a fizzle never delays a strike, and waits for its own side to finish moving', () => {
    const struck = strikes(1).events;
    const alone = combatWindow({ ...base, events: struck }, { 'player-q1': 0 })!;
    const window = combatWindow({ ...base, events: [miss('opponent', 'q1', 'wrong'), ...struck, miss('player', 'q2', 'wrong')] },
      { 'opponent-q1': 0, 'player-q1': 0, 'player-q2': 100 })!;
    expect(window.cues).toEqual(alone.cues);
    expect(window.fizzles).toEqual([
      { side: 'opponent', atMs: 0 },
      // The player is mid-kick: its fizzle plays once the kick's body is free.
      { side: 'player', atMs: alone.cues[0].bodyEndMs },
    ]);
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
