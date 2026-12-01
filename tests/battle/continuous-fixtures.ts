import {
  BATTLE_RULES, createBattle, SIDES, step, type BattleAction, type BattleSetup, type BattleState, type Side,
} from '../../src/game/battle';

export function manualBattle(overrides: Partial<BattleSetup> = {}) {
  return createBattle({
    matchId: 'visual-fixture', seed: 1,
    player: { name: 'You', fighterId: 'arcane', level: 3, boosterIds: ['50-50', 'extra-time', 'mind-shield'] },
    opponent: { name: 'Rival', fighterId: 'shadow', level: 3, boosterIds: ['double-damage', 'mind-shield', 'streak-saver'] },
    categoryIds: ['science', 'sports', 'history', 'space', 'music'],
    ...overrides,
  }, 0, { control: 'manual', rules: { ...BATTLE_RULES, passivesEnabled: false } });
}

export function ok(state: BattleState, action: BattleAction) {
  const result = step(state, action);
  if (!result.ok) throw new Error(result.error.message);
  return result.state;
}

export function correctOption(state: BattleState, side: Side) {
  return state.cursors[side].turn.question.correctIndex;
}

export function wrongOption(state: BattleState, side: Side) {
  const turn = state.cursors[side].turn;
  return turn.question.options.findIndex((_, index) => index !== turn.question.correctIndex && !turn.removed.includes(index));
}

/** The side answers its open question at `atMs` (default: 1 s after it opened). */
export function answer(state: BattleState, side: Side, kind: 'correct' | 'wrong', atMs?: number) {
  const turn = state.cursors[side].turn;
  return ok(state, {
    type: 'answer', side, questionKey: turn.key, atMs: Math.max(state.nowMs, atMs ?? turn.openedAtMs + 1000),
    optionIndex: kind === 'correct' ? correctOption(state, side) : wrongOption(state, side),
  });
}

/** Both sides answer their current question 1 s after it opened, player first. */
export function play(state: BattleState, moves: Record<Side, 'correct' | 'wrong'>) {
  let next = state;
  for (const side of SIDES) if (next.phase === 'live') next = answer(next, side, moves[side]);
  return next;
}

export function withHp(state: BattleState, hp: Partial<Record<Side, number>>): BattleState {
  return {
    ...state,
    fighters: {
      player: { ...state.fighters.player, hp: hp.player ?? state.fighters.player.hp },
      opponent: { ...state.fighters.opponent, hp: hp.opponent ?? state.fighters.opponent.hp },
    },
  };
}
