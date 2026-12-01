import {
  BATTLE_RULES,
  createBattle,
  SIDES,
  step,
  type BattleAction,
  type BattleErrorCode,
  type BattleRules,
  type BattleSetup,
  type BattleState,
  type Combatant,
  type Side,
  type SideTurn,
} from '../../src/game/battle';
import type { BoosterId } from '../../src/game/types/booster';

export const NO_PASSIVES: BattleRules = { ...BATTLE_RULES, passivesEnabled: false };
/** Flat damage: no passives and no speed bonus, so hits depend only on the tier and boosters. */
export const FLAT: BattleRules = { ...NO_PASSIVES, speedBonusMax: 0 };

export const PLAYER: Combatant = {
  name: 'You',
  fighterId: 'arcane',
  boosterIds: ['50-50', 'extra-time', 'mind-shield'],
  level: 3,
};

export const OPPONENT: Combatant = {
  name: 'Rival',
  fighterId: 'shadow',
  boosterIds: ['double-damage', 'mind-shield', 'streak-saver'],
  level: 3,
};

export function makeSetup(overrides: Partial<BattleSetup> = {}): BattleSetup {
  return {
    matchId: 'test-match',
    seed: 1,
    player: PLAYER,
    opponent: OPPONENT,
    categoryIds: ['science', 'sports', 'history', 'space', 'music'],
    ...overrides,
  };
}

/** Both sides driven by the test. Passives are off unless a test passes rules with them on. */
export function manualBattle(overrides: Partial<BattleSetup> = {}, rules: BattleRules = NO_PASSIVES) {
  return createBattle(makeSetup(overrides), 0, { rules, control: 'manual' });
}

export function ok(state: BattleState, action: BattleAction): BattleState {
  const result = step(state, action);
  if (!result.ok) throw new Error(`${action.type} rejected: ${result.error.code}`);
  return result.state;
}

export function rejected(state: BattleState, action: BattleAction): BattleErrorCode {
  const result = step(state, action);
  if (result.ok) throw new Error(`${action.type} was accepted`);
  return result.error.code;
}

export const last = <T>(items: readonly T[]): T => {
  if (items.length === 0) throw new Error('Empty list');
  return items[items.length - 1];
};

export const turnOf = (state: BattleState, side: Side): SideTurn => state.cursors[side].turn;
export const keyOf = (state: BattleState, side: Side) => turnOf(state, side).key;
export const correctOption = (state: BattleState, side: Side) => turnOf(state, side).question.correctIndex;

/** First incorrect option that `side` can still select. */
export function wrongOption(state: BattleState, side: Side): number {
  const turn = turnOf(state, side);
  return turn.question.options.findIndex((_, index) => index !== turn.question.correctIndex && !turn.removed.includes(index));
}

/** Ticks to the side's pending question opening, if it has one. */
export function openNext(state: BattleState, side: Side): BattleState {
  const at = state.cursors[side].opensAtMs;
  return at === null || state.phase !== 'live' ? state : ok(state, { type: 'tick', atMs: Math.max(state.nowMs, at) });
}

export type Move = 'correct' | 'wrong' | 'timeout';

/**
 * Plays `side`'s open question (opening it first if it is pending): an answer `elapsedMs` after it
 * opened, or a timeout at its deadline.
 */
export function move(state: BattleState, side: Side, kind: Move, elapsedMs = 1_000): BattleState {
  const open = openNext(state, side);
  const turn = turnOf(open, side);
  if (kind === 'timeout') return ok(open, { type: 'tick', atMs: Math.max(open.nowMs, turn.deadlineMs) });
  return ok(open, {
    type: 'answer',
    side,
    questionKey: turn.key,
    optionIndex: kind === 'correct' ? correctOption(open, side) : wrongOption(open, side),
    atMs: Math.max(open.nowMs, turn.openedAtMs + elapsedMs),
  });
}

/** Plays several of `side`'s questions in a row, each answered `elapsedMs` after it opens. */
export function moves(state: BattleState, side: Side, kinds: readonly Move[], elapsedMs = 1_000): BattleState {
  return kinds.reduce((next, kind) => move(next, side, kind, elapsedMs), state);
}

/** Alternates the two sides question by question, so both stay close in time. */
export function playBoth(
  state: BattleState,
  plan: Record<Side, readonly Move[]>,
  elapsed: Partial<Record<Side, number>> = {},
): BattleState {
  let next = state;
  const length = Math.max(plan.player.length, plan.opponent.length);
  for (let index = 0; index < length && next.phase === 'live'; index++) {
    // The side due to answer first goes first, so time never runs backwards between the two.
    const due = (side: Side) => openTime(next, side) + (elapsed[side] ?? 1_000);
    const order = [...SIDES].sort((a, b) => due(a) - due(b));
    for (const side of order) {
      const kind = plan[side][index];
      if (kind && next.phase === 'live') next = move(next, side, kind, elapsed[side] ?? 1_000);
    }
  }
  return next;
}

function openTime(state: BattleState, side: Side) {
  const cursor = state.cursors[side];
  return cursor.opensAtMs ?? cursor.turn.openedAtMs;
}

export const activate = (state: BattleState, side: Side, boosterId: BoosterId, elapsedMs = 0) => {
  const open = openNext(state, side);
  const turn = turnOf(open, side);
  return ok(open, {
    type: 'activateBooster', side, boosterId, questionKey: turn.key,
    atMs: Math.max(open.nowMs, turn.openedAtMs + elapsedMs),
  });
};

/** Test-only copy with adjusted health, to reach end-game situations quickly. */
export function withHp(state: BattleState, hp: Partial<Record<Side, number>>): BattleState {
  const copy = JSON.parse(JSON.stringify(state)) as BattleState;
  for (const side of SIDES) {
    const value = hp[side];
    if (value !== undefined) copy.fighters[side].hp = value;
  }
  return { ...copy, rules: state.rules, setup: state.setup, questions: state.questions };
}

export function deepFreeze<T>(value: T, seen = new Set<unknown>()): T {
  if (value === null || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}
