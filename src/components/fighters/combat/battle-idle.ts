import type { FighterId } from '../../../game/types/fighter';
import { sampleHumanPose, type HumanPose } from './human-rig';
import { PAINTED_ANATOMY } from './painted-mesh';

/** One seamless loop for the answering stance; every rhythm below divides it exactly. */
export const BATTLE_IDLE_PERIOD_MS = 12000;

type IdleStyle = {
  /** Breaths per loop and hip drop per breath (rig units, 480 = full height). */
  breaths: number; depth: number;
  /** Torso sway, glance turn and prop-arm drift, in radians. */
  sway: number; head: number; arm: number;
  /** Head glances as [loop fraction, direction]; `snap` is the rise time as a loop fraction. */
  glances: readonly (readonly [number, number])[]; snap: number;
};

// Personalities follow HOME_BRAWLER_PERFORMANCE_PLAN section 4: distinct timing, not six tints.
const STYLES: Record<FighterId, IdleStyle> = {
  // Economical, thoughtful: slow breath, unhurried glances, the star drifts.
  arcane: { breaths: 3, depth: 6, sway: .022, head: .075, arm: .07, glances: [[.18, 1], [.6, -.6]], snap: .06 },
  // Stillness then crisp precision: small sway, sharp glance snaps.
  shadow: { breaths: 4, depth: 5, sway: .012, head: .085, arm: .045, glances: [[.14, 1], [.46, -1], [.79, .6]], snap: .018 },
  // Curious, relaxed asymmetry: looser sway, the scanner wanders.
  sylva: { breaths: 4, depth: 6, sway: .034, head: .075, arm: .08, glances: [[.3, -.8], [.7, 1]], snap: .07 },
  // Deliberate mass: deep slow breath, the shield barely moves.
  titan: { breaths: 3, depth: 9, sway: .015, head: .045, arm: .035, glances: [[.5, .7]], snap: .08 },
  // Contained energy: quicker breath, the orb pulses in a restless hand.
  ember: { breaths: 5, depth: 6, sway: .028, head: .065, arm: .09, glances: [[.25, 1], [.75, -.8]], snap: .035 },
  // Measured, exact: minimal sway, precise glances.
  frost: { breaths: 3, depth: 5, sway: .01, head: .065, arm: .055, glances: [[.36, 1], [.84, -.5]], snap: .025 },
};

function smooth(value: number) {
  'worklet';
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}

/** Rise over `rise`, hold for `hold`, settle over 1.5x `rise`; zero elsewhere in the loop. */
function glanceCurve(phase: number, at: number, rise: number, hold: number) {
  'worklet';
  const t = phase - at;
  if (t <= 0 || t >= rise * 2.5 + hold) return 0;
  if (t < rise) return smooth(t / rise);
  if (t < rise + hold) return 1;
  return 1 - smooth((t - rise - hold) / (rise * 1.5));
}

/**
 * What a side is about to do in this exchange, read from its published commands: +1 loads up to
 * strike (it has an attack), -1 braces (its first action is taking a hit or a block), 0 neither.
 * This is how the arena shows who was right without any right/wrong text.
 */
export function stanceIntent(commands: readonly { action: string }[]) {
  'worklet';
  // A side whose first beat is a fizzle (a wrong answer) has nothing to load up for.
  if (commands.length && commands[0].action === 'fizzle') return 0;
  for (let index = 0; index < commands.length; index++) {
    const action = commands[index].action;
    if (action === 'punch' || action === 'kick' || action === 'signature' || action === 'finisher') return 1;
  }
  return commands.length && (commands[0].action === 'knockback' || commands[0].action === 'block') ? -1 : 0;
}

/** 0..1 load-up across the pre-attack hold; it holds at full until the side's first action. */
export function anticipation(elapsed: number, firstActionAt: number) {
  'worklet';
  if (!(firstActionAt >= 300)) return 0;
  return smooth(Math.min(elapsed, firstActionAt) / Math.min(450, firstActionAt * .5));
}

/** Linear blend of two rig poses, used to enter and leave actions without a snap. */
export function blendPose(from: HumanPose, to: HumanPose, amount: number): HumanPose {
  'worklet';
  const t = Math.max(0, Math.min(1, amount));
  const angles = { ...to.angles };
  for (const joint of Object.keys(angles) as (keyof HumanPose['angles'])[]) {
    angles[joint] = from.angles[joint] + (to.angles[joint] - from.angles[joint]) * t;
  }
  return {
    x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t,
    effort: from.effort + (to.effort - from.effort) * t, action: t < .5 ? from.action : to.action, angles,
  };
}

/**
 * The answering stance: breathing, sway, glances and a drifting prop hand, layered on the shared
 * idle pose. `load` (-1..1) adds the pre-attack body language: a striker leans in and dips with
 * eyes locked forward, a target braces back. Feet stay planted (the crouch re-solves the legs).
 */
export function battleIdlePose(fighterId: FighterId, idleMs: number, advance: number, load = 0, crouch = 0): HumanPose {
  'worklet';
  const style = STYLES[fighterId];
  const charge = Math.max(0, load), brace = Math.max(0, -load);
  const phase = (((idleMs % BATTLE_IDLE_PERIOD_MS) + BATTLE_IDLE_PERIOD_MS) % BATTLE_IDLE_PERIOD_MS) / BATTLE_IDLE_PERIOD_MS;
  const breath = (1 - Math.cos(phase * Math.PI * 2 * style.breaths)) / 2;
  const sway = Math.sin(phase * Math.PI * 4);
  const drift = Math.sin(phase * Math.PI * 2 * style.breaths + 1.2);
  const counter = Math.sin(phase * Math.PI * 2 + .5);
  let glance = 0;
  for (let index = 0; index < style.glances.length; index++) {
    glance += style.glances[index][1] * glanceCurve(phase, style.glances[index][0], style.snap, .12);
  }
  // A loaded stance stops looking around: the eyes lock on the rival.
  glance *= 1 - Math.min(1, charge + brace);
  const pose = sampleHumanPose('idle', 0, 3000, 0, advance, 0, breath * style.depth + charge * 9 + brace * 4 + crouch);
  const angles = pose.angles;
  const backProp = PAINTED_ANATOMY[fighterId].attachment?.joint === 'backHand';
  const propDrift = drift * style.arm, otherDrift = counter * style.arm * .45;
  const front = backProp ? otherDrift : propDrift, back = backProp ? propDrift : otherDrift;
  return {
    ...pose,
    angles: {
      ...angles,
      torso: angles.torso + sway * style.sway + breath * .012 + charge * .085 - brace * .055,
      head: angles.head - sway * style.sway * .6 + glance * style.head - breath * .01 - charge * .045 + brace * .03,
      // Shoulder and elbow counter-rotate, and the hand compensates, so a held prop stays upright.
      frontArm: angles.frontArm + front,
      frontForearm: angles.frontForearm - front * .7,
      frontHand: angles.frontHand - front * .3,
      backArm: angles.backArm + back,
      backForearm: angles.backForearm - back * .7,
      backHand: angles.backHand - back * .3,
    },
  };
}
