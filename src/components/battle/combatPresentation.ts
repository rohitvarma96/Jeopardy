import { SIDES, otherSide, type Side } from '../../game/battle/types';
import type { BattleView } from '../../game/battle/view';
import type { FighterId } from '../../game/types/fighter';
import type { CombatCue } from './combatFeedback';
import { CUE_TAIL_MS, RECOIL_GAP_MS, combatWindow, type EventArrivals } from './combatQueue';
import {
  BLOCK_CONTACT_MS, commandDuration, isMove, moveBeats, type MoveKind, type PreviewAction, type StageCommand,
} from './moves';
import { KO_END_MS } from './signature-motion';

export type CombatPresentation = {
  /** Redraw key: changes whenever the drawn commands or cues change. */
  key: string;
  /**
   * Clock key: the combat clock restarts only when this changes (a new exchange window). A window
   * that grows keeps its clock running, so queued moves play one after another. Defaults to `key`.
   */
  clockKey?: string;
  /** Wall-clock time of clock 0, when known: a late mount resumes the clock at `now - startMs`. */
  startMs?: number;
  fighters: Record<Side, FighterId>;
  commands: Record<Side, StageCommand[]>;
  cues: CombatCue[];
  endMs: number;
  finished: boolean;
  defeats: Partial<Record<Side, number>>;
  preview?: boolean;
};

/** How hard each move pushes the target back (0..1). */
const POWER: Record<MoveKind, number> = { punch: .45, kick: .75, signature: 1, finisher: 1 };

function duration(fighters: Record<Side, FighterId>, commands: Record<Side, StageCommand[]>, cues: CombatCue[], defeats: Partial<Record<Side, number>>) {
  return Math.max(0, ...SIDES.flatMap((side) =>
    commands[side].map((command) => command.atMs + commandDuration(fighters[side], command))),
  ...cues.map((cue) => Math.max(cue.contactMs + CUE_TAIL_MS, cue.fxEndMs)),
  ...Object.values(defeats).map(time => time + KO_END_MS));
}

/** The attacker's move, and the target's guard or recoil at contact (a finishing blow defeats it). */
function stage(cues: readonly CombatCue[], commands: Record<Side, StageCommand[]>, defeats: Partial<Record<Side, number>>, preview = false) {
  for (const cue of cues) {
    commands[cue.attacker].push({ action: cue.move, atMs: cue.delayMs });
    if (cue.blocked) commands[cue.target].push({ action: 'block', atMs: cue.contactMs - BLOCK_CONTACT_MS });
    else if (cue.finishing) defeats[cue.target] = cue.contactMs;
    else if (cue.damage > 0 || preview) {
      commands[cue.target].push({ action: 'knockback', atMs: cue.contactMs, hold: cue.hitStopMs, power: POWER[cue.move] });
    }
  }
  for (const side of SIDES) commands[side].sort((a, b) => a.atMs - b.atMs);
}

/**
 * Project only published combat events: the current exchange window of the event queue. No
 * collision, damage or gameplay timers live here, and nothing here can hold up a question.
 */
export function battlePresentation(view: BattleView, outcomeOnly = false, arrivals?: EventArrivals): CombatPresentation {
  const fighters = { player: view.player.fighterId, opponent: view.opponent.fighterId };
  const commands: Record<Side, StageCommand[]> = { player: [], opponent: [] };
  const window = outcomeOnly || view.outcome?.reason === 'forfeit' ? null : combatWindow(view, arrivals);
  const cues = window?.cues ?? [], fizzles = window?.fizzles ?? [];
  const defeats: Partial<Record<Side, number>> = {};
  for (const fizzle of fizzles) commands[fizzle.side].push({ action: 'fizzle', atMs: fizzle.atMs });
  stage(cues, commands, defeats);
  if (view.outcome?.reason === 'knockout' && view.outcome.winner) {
    const loser = otherSide(view.outcome.winner);
    if (defeats[loser] === undefined) defeats[loser] = outcomeOnly ? -KO_END_MS : 0;
  }
  const windowKey = window ? `window-${window.key}` : 'calm';
  const ending = view.outcome ? `${view.outcome.reason}-${view.outcome.atMs}` : 'active';
  return {
    key: `${windowKey}-${cues.length}-${fizzles.length}-${ending}-${outcomeOnly}`,
    clockKey: `${windowKey}-${outcomeOnly}`,
    startMs: arrivals && window ? window.startMs : undefined,
    fighters, commands, cues, defeats, endMs: duration(fighters, commands, cues, defeats), finished: view.outcome !== null,
  };
}

/**
 * The Combat atelier: each side's chosen action, composed for any pairing without a match. Moves
 * play one at a time (left first); an idle target recoils and a blocking one guards. A finisher
 * cannot be blocked: it knocks the rival out when it lands, and ends the exchange.
 */
export function actionPresentation(
  fighters: Record<Side, FighterId>, actions: Record<Side, PreviewAction>, replay: number,
): CombatPresentation {
  const commands: Record<Side, StageCommand[]> = { player: [], opponent: [] };
  const cues: CombatCue[] = [];
  const defeats: Partial<Record<Side, number>> = {};
  let next = 0;
  for (const side of SIDES) {
    const action = actions[side], target = otherSide(side);
    if (!isMove(action)) continue;
    const finishing = action === 'finisher', blocked = !finishing && actions[target] === 'block';
    const beats = moveBeats(fighters[side], action);
    const start = next + Math.max(0, (blocked ? BLOCK_CONTACT_MS : 0) - beats.contact), contactMs = start + beats.contact;
    cues.push({
      key: `study-${replay}-${side}`, attacker: side, target, move: action, damage: 0, blocked, finishing,
      delayMs: start, contactMs, hitStopMs: beats.hitStop, bodyEndMs: start + beats.bodyEnd, fxEndMs: start + beats.fxEnd,
    });
    // A knocked-out rival does not strike back.
    if (finishing) break;
    next = contactMs + beats.hitStop + RECOIL_GAP_MS;
  }
  stage(cues, commands, defeats, true);
  for (const side of SIDES) {
    if (defeats[side] !== undefined) continue;
    if (actions[side] === 'block' && !commands[side].length) commands[side].push({ action: 'block', atMs: 0 });
    if (actions[side] === 'fizzle') commands[side].push({ action: 'fizzle', atMs: 0 });
    commands[side].sort((a, b) => a.atMs - b.atMs);
  }
  return {
    key: `study-${replay}-${fighters.player}-${fighters.opponent}-${actions.player}-${actions.opponent}`,
    fighters, commands, cues, defeats, endMs: duration(fighters, commands, cues, defeats),
    finished: cues.some((cue) => cue.finishing), preview: true,
  };
}
