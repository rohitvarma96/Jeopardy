import type { Hit, SideResult } from '../../game/battle/types';
import type { FighterId } from '../../game/types/fighter';

/**
 * Which move a correct answer plays, and the beats each move keeps. Pure and worklet-safe: it reads
 * only the published hit and result, so it works the same for the rival and online.
 */
export type MoveKind = 'punch' | 'kick' | 'signature' | 'finisher';
export const MOVE_KINDS = ['punch', 'kick', 'signature', 'finisher'] as const satisfies readonly MoveKind[];

/** Milliseconds from the move's start. The body is free for the next move at `bodyEnd`. */
export type MoveBeats = {
  /** The blow lands: the HP bar, damage number, shake and recoil all key off this. */
  contact: number;
  /** Both fighters freeze this long at contact, so the blow reads. */
  hitStop: number;
  bodyEnd: number;
  /** The move's effects may linger until here (falling sparks, rubble). */
  fxEnd: number;
};

/** Fast enough for a kick: a speed bonus of 2 or more (answered in under 6 s of a 12 s question). */
export const KICK_SPEED_BONUS = 2;
/** Every 3rd correct answer in a row is a signature. */
export const SIGNATURE_STREAK = 3;

export function chooseMove(
  event: { hit: Pick<Hit, 'doubled' | 'speedBonus'>; result: Pick<SideResult, 'comboAfter'> }, finishing: boolean,
): MoveKind {
  'worklet';
  if (finishing) return 'finisher';
  if (event.hit.doubled || (event.result.comboAfter > 0 && event.result.comboAfter % SIGNATURE_STREAK === 0)) return 'signature';
  return event.hit.speedBonus >= KICK_SPEED_BONUS ? 'kick' : 'punch';
}

export const MELEE_BEATS = {
  // Load 0-170, dash 170-290, hold, hop back.
  punch: { contact: 290, hitStop: 60, bodyEnd: 720, fxEnd: 720 },
  // Crouch, leaping arc, land, hop back.
  kick: { contact: 380, hitStop: 90, bodyEnd: 880, fxEnd: 880 },
} as const satisfies Record<'punch' | 'kick', MoveBeats>;

/**
 * Each Brawler's signature in two cuts. The short cut plays mid-match (about 1.4 s); the full cut is
 * the home-screen signature at its own pace, kept for the knockout. The short cut is re-timed
 * beats at real speed, not the full one sped up.
 */
export const SIGNATURE_BEATS: Record<FighterId, { short: MoveBeats; full: MoveBeats }> = {
  // Constellation Strike: stars form round the orb and five streak across.
  arcane: { short: { contact: 700, hitStop: 80, bodyEnd: 1000, fxEnd: 1300 }, full: { contact: 2190, hitStop: 140, bodyEnd: 2600, fxEnd: 2700 } },
  // Crescent Storm: arm flick, rift, four crescents, a giant X.
  shadow: { short: { contact: 1000, hitStop: 80, bodyEnd: 1150, fxEnd: 1600 }, full: { contact: 2350, hitStop: 140, bodyEnd: 2700, fxEnd: 2900 } },
  // Thorn Volley: two thorns, then the charged shot.
  sylva: { short: { contact: 860, hitStop: 80, bodyEnd: 1100, fxEnd: 1450 }, full: { contact: 1805, hitStop: 140, bodyEnd: 2600, fxEnd: 2600 } },
  // Bulwark Slam: hop, slam, shockwave, pillars.
  titan: { short: { contact: 760, hitStop: 80, bodyEnd: 1000, fxEnd: 1500 }, full: { contact: 1330, hitStop: 140, bodyEnd: 2800, fxEnd: 2800 } },
  // Solar Lance: a lance from the palm, then the explosion.
  ember: { short: { contact: 700, hitStop: 80, bodyEnd: 950, fxEnd: 1450 }, full: { contact: 1480, hitStop: 140, bodyEnd: 2700, fxEnd: 2700 } },
  // Cryo Lock: reticle, lock, ice erupts.
  frost: { short: { contact: 520, hitStop: 80, bodyEnd: 900, fxEnd: 1350 }, full: { contact: 1880, hitStop: 140, bodyEnd: 2800, fxEnd: 2800 } },
};

/** Each Brawler's signature, as the arena calls it out. */
export const SIGNATURE_NAMES: Record<FighterId, string> = {
  arcane: 'Constellation Strike', shadow: 'Crescent Storm', sylva: 'Thorn Volley',
  titan: 'Bulwark Slam', ember: 'Solar Lance', frost: 'Cryo Lock',
};

export function moveBeats(fighterId: FighterId, move: MoveKind): MoveBeats {
  'worklet';
  if (move === 'punch' || move === 'kick') return MELEE_BEATS[move];
  return move === 'finisher' ? SIGNATURE_BEATS[fighterId].full : SIGNATURE_BEATS[fighterId].short;
}

/**
 * What a side can be shown doing in the arena: a move, a reaction, or standing. A fizzle is a wrong
 * answer or a timeout: the prop sputters and the body slumps.
 */
export type StageAction = 'idle' | MoveKind | 'block' | 'knockback' | 'fall' | 'fizzle';
export const STAGE_ACTION_LABELS: Record<StageAction, string> = {
  idle: 'Idle', punch: 'Punch', kick: 'Kick', signature: 'Signature', finisher: 'Finisher',
  block: 'Block', knockback: 'Hit', fall: 'Vaporization KO', fizzle: 'Fizzle',
};
/**
 * The choices offered in the Combat atelier and the Motion Workbench. A finisher plays the full cut
 * and knocks the rival out in the attacker's element.
 */
export const PREVIEW_ACTIONS = ['idle', 'punch', 'kick', 'signature', 'finisher', 'block', 'fizzle'] as const satisfies readonly StageAction[];
export type PreviewAction = (typeof PREVIEW_ACTIONS)[number];

/**
 * One thing a side does at `atMs` on the arena clock. A hit reaction holds for the attacker's
 * hit-stop (`hold`) and is pushed back by `power` (0..1).
 */
export type StageCommand = { action: StageAction; atMs: number; hold?: number; power?: number };

export function isMove(action: StageAction): action is MoveKind {
  'worklet';
  return action === 'punch' || action === 'kick' || action === 'signature' || action === 'finisher';
}

/** Guard raise to block contact, and how long reactions last. */
export const BLOCK_CONTACT_MS = 180;
export const REACTION_MS = { block: 620, knockback: 700, fizzle: 450 } as const;

/** How long a command keeps the body busy. */
export function commandDuration(fighterId: FighterId, command: StageCommand) {
  'worklet';
  const { action } = command;
  if (isMove(action)) return moveBeats(fighterId, action).bodyEnd;
  if (action === 'block') return REACTION_MS.block;
  if (action === 'knockback') return REACTION_MS.knockback + (command.hold ?? 0);
  if (action === 'fizzle') return REACTION_MS.fizzle;
  return 0;
}
