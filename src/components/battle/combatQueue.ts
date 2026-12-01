import { eventId, otherSide } from '../../game/battle/types';
import type { BattleView } from '../../game/battle/view';
import { actionContact } from '../fighters/combat/actions';
import type { CombatCue } from './combatFeedback';

/** A fresh exchange: the striker loads up this long before its wind-up starts. */
export const ATTACK_LEAD_MS = 300;
/** Back-to-back strikes: the next one begins no sooner than this after the previous contact. */
export const QUEUE_GAP_MS = 180;
/** A strike queued this far behind its event skips its wind-up and lands as soon as its turn comes. */
export const BACKLOG_SKIP_MS = 1500;
/** Impact, damage label and recoil stay on stage this long after contact. */
export const CUE_TAIL_MS = 900;

/** When the arena first saw each event (wall-clock ms), keyed by `eventId`. */
export type EventArrivals = Readonly<Record<string, number>>;

/**
 * The run of strikes the arena is playing. Strikes join the window while it is still playing, so
 * overlapping attacks play back to back on one continuous clock; a strike arriving after the window
 * has finished opens a new window. The combat clock runs on wall time from `startMs`, so a screen
 * that mounts late picks the window up where it is instead of replaying it.
 */
export type CombatWindow = {
  /** Wall-clock time of presentation time 0 (the window's first arrival). */
  startMs: number;
  /** Changes only when a new window opens. */
  key: string;
  cues: CombatCue[];
};

/**
 * Schedules published hits into the current window. Pure: the same events and arrivals always give
 * the same cues. Without `arrivals` (previews, static renders) every event arrives together at 0;
 * with them, an event missing from `arrivals` is skipped. Animations never gate input or the battle
 * clock: this only decides what the arena draws when.
 */
export function combatWindow(view: BattleView, arrivals?: EventArrivals): CombatWindow | null {
  let current: (CombatWindow & { endMs: number; lastContact: number }) | null = null;
  for (const event of view.events) {
    const hit = event.hit;
    if (!hit) continue;
    const arrived = arrivals ? arrivals[eventId(event)] : 0;
    if (arrived === undefined) continue;
    if (!current || arrived >= current.startMs + current.endMs) {
      current = { startMs: arrived, key: eventId(event), cues: [], endMs: 0, lastContact: -Infinity };
    }
    const target = otherSide(hit.attacker);
    const finishing = view.outcome?.reason === 'knockout' && view.outcome.winner === hit.attacker && hit.targetHp === 0;
    const action = finishing || hit.doubled || event.result.comboAfter >= 3 ? 'special' : 'attack';
    const contact = actionContact(view[hit.attacker].fighterId, action);
    const guard = hit.blocked ? actionContact(view[target].fighterId, 'block') : 0;
    const ready = arrived - current.startMs + ATTACK_LEAD_MS;
    const begin = Math.max(ready, current.lastContact + QUEUE_GAP_MS);
    // Far behind: start the strike at its contact frame so the queue catches up.
    const contactMs = begin - ready > BACKLOG_SKIP_MS ? begin : begin + Math.max(contact, guard);
    current.cues.push({
      key: `${eventId(event)}-hit`,
      attacker: hit.attacker,
      target,
      damage: hit.damage,
      blocked: hit.blocked,
      finishing,
      delayMs: contactMs - contact,
      contactMs,
      action,
    });
    current.lastContact = contactMs;
    current.endMs = contactMs + CUE_TAIL_MS;
  }
  return current && { startMs: current.startMs, key: current.key, cues: current.cues };
}
