import type { Side } from '../../game/battle/types';
import type { BattleView } from '../../game/battle/view';
import { combatWindow, type EventArrivals } from './combatQueue';
import type { MoveKind } from './moves';

export type CombatCue = {
  key: string;
  attacker: Side;
  target: Side;
  damage: number;
  blocked: boolean;
  finishing: boolean;
  move: MoveKind;
  /** The move starts here; the blow lands at `contactMs`, the single time the HP, number, shake and recoil key off. */
  delayMs: number;
  contactMs: number;
  hitStopMs: number;
  /** The attacker's body is free again. */
  bodyEndMs: number;
  /** The move's effects have finished. */
  fxEndMs: number;
};

export function impactWords(cues: readonly CombatCue[], preview = false) {
  return cues.filter(cue => preview || cue.blocked || cue.damage > 0)
    .sort((a, b) => a.contactMs - b.contactMs || Number(a.finishing) - Number(b.finishing) || Number(a.blocked) - Number(b.blocked))
    .filter((cue, index, all) => all[index + 1]?.contactMs !== cue.contactMs);
}

/** Read published events only. Never infer a hit from an answer or an HP difference. */
export function combatCues(view: BattleView, arrivals?: EventArrivals): CombatCue[] {
  return combatWindow(view, arrivals)?.cues ?? [];
}

/** The arena banner: the user's question (OVERDRIVE from the last damage tier), waiting, or the ending. */
export function transitionFeedback(view: BattleView) {
  if (view.outcome) {
    const label = view.outcome.winner === null ? 'Draw' : view.outcome.winner === 'player' ? 'Victory' : 'Defeat';
    const how = view.outcome.reason === 'knockout' ? 'Knockout - ' : view.outcome.reason === 'decision' ? 'Decision - ' : '';
    return { key: `outcome-${view.outcome.atMs}`, label: `${how}${label}`, overdrive: false };
  }
  if (view.waiting) {
    return { key: 'waiting', label: 'All answered - rival still fighting', overdrive: false };
  }
  const overdrive = view.question?.overdrive ?? false;
  return {
    key: `question-${view.questionNumber}`,
    label: overdrive
      ? `OVERDRIVE - Q${view.questionNumber} hits for ${view.question?.baseDamage}`
      : `Question ${view.questionNumber} - Fight!`,
    overdrive,
  };
}
