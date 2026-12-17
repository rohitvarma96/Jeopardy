import { create } from 'zustand';

import { usePlayerStore } from '../../store/player-store';
import { createBattle, eventId, step, type BattleAction, type BattleError, type BattleSetup, type BattleState } from '../../game/battle';
import type { BoosterId } from '../../game/types/booster';
import type { MatchSetup } from '../../game/types/match';
import { loadPracticeSeen, practiceSeen, rememberPracticeQuestions } from './practice-seen';

type BattleStoreState = {
  battle: BattleState | null;
  /** Monotonic time of the last processed action; the view is computed at this time. */
  nowMs: number;
  /**
   * When this device first saw each published event (wall-clock ms), keyed by `eventId`. The arena
   * queues strikes from these times; they never affect the engine, its clock or input.
   */
  arrivals: Readonly<Record<string, number>>;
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

const initialState: BattleStoreState = { battle: null, nowMs: 0, arrivals: {}, error: null };

// Ready before the first Practice match starts (it only reads the phone's storage).
void loadPracticeSeen();

/**
 * Live Practice battle session on own-pace rules. Transient: never persisted, so an app restart
 * abandons the match. There is no reveal or advance step: each side's events publish as they happen.
 */
export const useBattleStore = create<BattleStoreState & BattleStoreActions>()((set, get) => {
  const dispatch = (make: (atMs: number, battle: BattleState) => BattleAction) => {
    const { battle, error, arrivals } = get();
    if (!battle) return;
    const atMs = Math.max(Date.now(), battle.nowMs);
    const action = make(atMs, battle);
    const result = step(battle, action);
    const next = result.state;
    // A rejected action's message stays until the user acts again or their question changes.
    const unchanged = next.phase === battle.phase && next.cursors.player.turn.key === battle.cursors.player.turn.key;
    const nextError = !result.ok ? result.error : action.type === 'tick' && unchanged ? error : null;
    const published = next.log.length > battle.log.length
      ? { ...arrivals, ...Object.fromEntries(next.log.slice(battle.log.length).map((event) => [eventId(event), Date.now()])) }
      : arrivals;
    set({ battle: next, nowMs: atMs, error: nextError, arrivals: published });
    if (next.outcome && !battle.outcome) void rememberPracticeQuestions(next, Date.now());
  };

  return {
    ...initialState,
    start: (setup) => {
      const atMs = Date.now();
      set({ ...initialState, battle: createBattle(toBattleSetup(setup), atMs, { seen: practiceSeen() }), nowMs: atMs });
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
