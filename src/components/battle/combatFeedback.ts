import { ATTACK_HOLD_MS } from '../../game/battle/timing';
import { otherSide, type Side } from '../../game/battle/types';
import type { BattleView } from '../../game/battle/view';
import { actionContact, type CombatAction } from '../fighters/combat/actions';

export type CombatCue = {
  key: string;
  attacker: Side;
  target: Side;
  damage: number;
  blocked: boolean;
  finishing: boolean;
  delayMs: number;
  contactMs: number;
  action: Extract<CombatAction, 'attack' | 'special'>;
};

export function impactWords(cues: readonly CombatCue[], preview = false) {
  return cues.filter(cue => preview || cue.blocked || cue.damage > 0)
    .sort((a, b) => a.contactMs - b.contactMs || Number(a.finishing) - Number(b.finishing) || Number(a.blocked) - Number(b.blocked))
    .filter((cue, index, all) => all[index + 1]?.contactMs !== cue.contactMs);
}

/** Read published events only. Never infer a hit from an answer or an HP difference. */
export function combatCues(view: BattleView): CombatCue[] {
  const latest = view.events[view.events.length - 1];
  if (!latest?.hit) return [];
  const batch = view.events.filter((event) => event.atMs === latest.atMs && event.hit);
  // The first strike waits through the hold, while the striker loads up and the target braces.
  let cursor = ATTACK_HOLD_MS;
  return batch.map((event, index) => {
    const hit = event.hit!;
    const target = otherSide(hit.attacker);
    const finishing = view.outcome?.reason === 'knockout' && view.outcome.winner === hit.attacker && hit.targetHp === 0;
    const action = finishing || hit.doubled || event.result.comboAfter >= 3 ? 'special' : 'attack';
    const contact = actionContact(view[hit.attacker].fighterId, action);
    const guard = hit.blocked ? actionContact(view[target].fighterId, 'block') : 0;
    const contactMs = cursor + Math.max(contact, guard);
    const delayMs = contactMs - contact;
    cursor = contactMs + 180;
    return {
      key: `${event.side}-${event.key}-hit-${index}`,
      attacker: hit.attacker,
      target,
      damage: hit.damage,
      blocked: hit.blocked,
      finishing,
      delayMs,
      contactMs,
      action,
    };
  });
}

export function transitionFeedback(view: BattleView) {
  if (view.outcome) {
    const label = view.outcome.winner === null ? 'Draw' : view.outcome.winner === 'player' ? 'Victory' : 'Defeat';
    return {
      key: `outcome-${view.outcome.atMs}`,
      label: view.outcome.reason === 'knockout' ? `Knockout - ${label}` : label,
    };
  }
  return { key: `question-${view.questionNumber}`, label: `Question ${view.questionNumber} - Fight!` };
}
