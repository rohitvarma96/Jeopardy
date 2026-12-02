import { eventId, otherSide, type Side } from '../../game/battle/types';
import type { BattleView } from '../../game/battle/view';
import type { CombatCue } from './combatFeedback';
import { BLOCK_CONTACT_MS, chooseMove, moveBeats, REACTION_MS } from './moves';

/** A fresh exchange: the striker loads up this long before its move starts. */
export const ATTACK_LEAD_MS = 300;
/** After a blow lands and its hit-stop ends, the next move waits this long, so the recoil reads. */
export const RECOIL_GAP_MS = 240;
/** A move queued this far behind its event plays as a quick punch. A finisher is never downgraded. */
export const CATCH_UP_MS = 1200;
/** A move queued this far behind its event lands at once: it starts at its contact frame. */
export const BACKLOG_SKIP_MS = 2500;
/** Impact, damage label and recoil stay on stage this long after contact. */
export const CUE_TAIL_MS = 900;

/** When the arena first saw each event (wall-clock ms), keyed by `eventId`. */
export type EventArrivals = Readonly<Record<string, number>>;

/**
 * The run of moves the arena is playing. Moves join the window while it is still playing, so
 * overlapping attacks play one at a time on one continuous clock; a move arriving after the window
 * has finished opens a new window. The combat clock runs on wall time from `startMs`, so a screen
 * that mounts late picks the window up where it is instead of replaying it.
 */
export type CombatWindow = {
  /** Wall-clock time of presentation time 0 (the window's first arrival). */
  startMs: number;
  /** Changes only when a new window opens. */
  key: string;
  cues: CombatCue[];
  /** Wrong answers and timeouts: the side's prop sputters and its body slumps, at `atMs`. */
  fizzles: { side: Side; atMs: number }[];
};

/**
 * Schedules published hits into the current window. Pure: the same events and arrivals always give
 * the same cues. Without `arrivals` (previews, static renders) every event arrives together at 0;
 * with them, an event missing from `arrivals` is skipped. Animations never gate input or the battle
 * clock: this only decides what the arena draws when.
 *
 * Moves play one at a time. The next begins no sooner than the previous contact + hit-stop +
 * RECOIL_GAP_MS, and a side's next move waits until its own body is free.
 *
 * A wrong answer or a timeout is a fizzle: it plays once the side's own body is free, keeps the
 * window's clock running, and never delays a strike.
 */
export function combatWindow(view: BattleView, arrivals?: EventArrivals): CombatWindow | null {
  type Open = CombatWindow & { endMs: number; nextMs: number; free: Record<Side, number> };
  let current: Open | null = null;
  for (const event of view.events) {
    const hit = event.hit;
    const fizzle = !hit && event.result.outcome !== 'correct';
    if (!hit && !fizzle) continue;
    const arrived = arrivals ? arrivals[eventId(event)] : 0;
    if (arrived === undefined) continue;
    if (!current || arrived >= current.startMs + current.endMs) {
      current = {
        startMs: arrived, key: eventId(event), cues: [], fizzles: [], endMs: 0, nextMs: -Infinity,
        free: { player: -Infinity, opponent: -Infinity },
      };
    }
    if (!hit) {
      const atMs = Math.max(arrived - current.startMs, current.free[event.side]);
      current.fizzles.push({ side: event.side, atMs });
      current.endMs = Math.max(current.endMs, atMs + REACTION_MS.fizzle);
      continue;
    }
    const target = otherSide(hit.attacker);
    const finishing = view.outcome?.reason === 'knockout' && view.outcome.winner === hit.attacker && hit.targetHp === 0;
    const ready = arrived - current.startMs + ATTACK_LEAD_MS;
    const begin = Math.max(ready, current.nextMs, current.free[hit.attacker]);
    const behind = begin - ready;
    const chosen = chooseMove({ hit, result: event.result }, finishing);
    // Catching up: a backlog plays as quick punches, and a deep one lands at once.
    const move = behind > CATCH_UP_MS && chosen !== 'finisher' ? 'punch' : chosen;
    const beats = moveBeats(view[hit.attacker].fighterId, move);
    const skip = behind > BACKLOG_SKIP_MS && move !== 'finisher';
    // A shielded target needs time to raise its guard before the blow.
    const start = skip ? begin - beats.contact : begin + Math.max(0, (hit.blocked ? BLOCK_CONTACT_MS : 0) - beats.contact);
    const contactMs = start + beats.contact;
    current.cues.push({
      key: `${eventId(event)}-hit`,
      attacker: hit.attacker,
      target,
      damage: hit.damage,
      blocked: hit.blocked,
      finishing,
      move,
      delayMs: start,
      contactMs,
      hitStopMs: beats.hitStop,
      bodyEndMs: start + beats.bodyEnd,
      fxEndMs: start + beats.fxEnd,
    });
    current.nextMs = contactMs + beats.hitStop + RECOIL_GAP_MS;
    current.free[hit.attacker] = start + beats.bodyEnd;
    current.endMs = Math.max(current.endMs, contactMs + CUE_TAIL_MS, start + beats.fxEnd, start + beats.bodyEnd);
  }
  return current && { startMs: current.startMs, key: current.key, cues: current.cues, fizzles: current.fizzles };
}
