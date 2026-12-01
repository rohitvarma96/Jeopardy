import { create } from 'zustand';

import { usePlayerStore } from '../../store/player-store';
import { createBattle, step, type BattleAction, type BattleError, type BattleSetup, type BattleState } from '../../game/battle';
import type { BoosterId } from '../../game/types/booster';
import type { MatchSetup } from '../../game/types/match';

type BattleStoreState = {
  battle: BattleState | null;
  /** Monotonic time of the last processed action; the view is computed at this time. */
  nowMs: number;
  error: BattleError | null;
};

type BattleStoreActions = {
  start: (setup: MatchSetup) => void;
  answer: (optionIndex: number) => void;
  activateBooster: (boosterId: BoosterId) => void;
  tick: () => void;
  forfeit: () => void;
  reset: () => void;
};

export function toBattleSetup(setup: MatchSetup): BattleSetup {
  return {
    matchId: setup.matchId,
    seed: setup.seed,
    player: { name: 'You', fighterId: setup.fighterId, boosterIds: setup.boosterIds, level: usePlayerStore.getState().profile.level },
    opponent: {
      name: setup.opponent.name,
      fighterId: setup.opponent.fighterId,
      boosterIds: setup.opponent.boosterIds,
      level: setup.opponent.level,
    },
    categoryIds: setup.categories.map((category) => category.categoryId),
  };
}

const initialState: BattleStoreState = { battle: null, nowMs: 0, error: null };

/** Live battle session. Transient: never persisted, so an app restart abandons the match. */
export const useBattleStore = create<BattleStoreState & BattleStoreActions>()((set, get) => {
  const dispatch = (make: (atMs: number, battle: BattleState) => BattleAction) => {
    const { battle, error } = get();
    if (!battle) return;
    const atMs = Math.max(Date.now(), battle.nowMs);
    const action = make(atMs, battle);
    const result = step(battle, action);
    const next = result.state;
    // A rejected action's message stays until the user acts again or their question changes.
    const unchanged = next.phase === battle.phase && next.cursors.player.turn.key === battle.cursors.player.turn.key;
    const nextError = !result.ok ? result.error : action.type === 'tick' && unchanged ? error : null;
    set({ battle: next, nowMs: atMs, error: nextError });
  };

  return {
    ...initialState,
    start: (setup) => {
      const previous = get().battle;
      if (previous?.outcome && !usePlayerStore.getState().matches.some((match) => match.matchId === previous.setup.matchId)) {
        throw new Error('Save the finished match rewards before starting another battle.');
      }
      const atMs = Date.now();
      set({ ...initialState, battle: createBattle(toBattleSetup(setup), atMs), nowMs: atMs });
    },
    answer: (optionIndex) => dispatch((atMs, battle) => ({
      type: 'answer', side: 'player', questionKey: battle.cursors.player.turn.key, optionIndex, atMs,
    })),
    activateBooster: (boosterId) => dispatch((atMs, battle) => ({
      type: 'activateBooster', side: 'player', questionKey: battle.cursors.player.turn.key, boosterId, atMs,
    })),
    tick: () => dispatch((atMs) => ({ type: 'tick', atMs })),
    forfeit: () => dispatch((atMs) => ({ type: 'forfeit', side: 'player', atMs })),
    reset: () => set(initialState),
  };
});
