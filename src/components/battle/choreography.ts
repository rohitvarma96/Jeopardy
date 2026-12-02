import type { Transforms3d } from '@shopify/react-native-skia';

import type { FighterId } from '../../game/types/fighter';
import { anticipation, battleIdlePose, blendPose, stanceIntent } from '../fighters/combat/battle-idle';
import type { HumanJoint, HumanPose } from '../fighters/combat/human-rig';
import { paintedAnchor, type PaintedMesh } from '../fighters/combat/painted-mesh';
import {
  BLOCK_CONTACT_MS, commandDuration, isMove, MELEE_BEATS, moveBeats, REACTION_MS, type MoveKind, type StageCommand,
} from './moves';
import { KO_HOLD_MS } from './signature-motion';

/**
 * The arena's acting. A flat painting cannot bend like a 3D fighter, so the big motion is the whole
 * body (dash, leap, tilt, squash) applied about the feet like the home rigs; limbs bend only as far
 * as the painting carries (see JOINT_CAPS), and the effects carry the rest. The one exception is the
 * kick: the front leg is drawn as its own layer and swings up past the painting's bend (`swing`).
 *
 * Everything here is in a side's own rig space: 480 units tall, feet at (260, 540), the rival on +x.
 * Pure and worklet-safe: one clock time always gives the same frame.
 */
type Point = { x: number; y: number };

/** Whole-body transform: travel toward the rival, lift (up is negative), tilt about the hips, shear lean, squash. */
export type Body = { travel: number; lift: number; tilt: number; lean: number; squash: number };
export type StageFrame = {
  pose: HumanPose; body: Body;
  /** White hit flash, 0..1. */
  flash: number;
  /** Ghost-trail strength while dashing at the rival, 0..1. */
  ghost: number;
  /** 1 while the side stands in its stance, 0 while it acts: the idle prop glow shows only at rest. */
  rest: number;
  /** Mid-move: the striker is drawn in front of its rival. */
  striking: boolean;
  /** How far (radians) the front leg layer swings past the painting's own bend: the kick. */
  swing: number;
};
/** How far (rig units) a punch and a kick travel to land on the rival's chest at contact. */
export type Reach = { punch: number; kick: number };
export type StageContext = { reach: Reach; /** Screen px per rig unit. */ scale: number };

export const FEET: Point = { x: 260, y: 540 };
export const HIPS: Point = { x: 260, y: 300 };
export const REST_BODY: Body = { travel: 0, lift: 0, tilt: 0, lean: 0, squash: 0 };
/** How far back the ghost copies of a dash trail, in ms. */
export const GHOST_LAGS = [40, 80] as const;

/** Where a rig point is drawn once the body transform applies. Matches `bodyTransform`. */
export function bodyPoint(body: Body, point: Point): Point {
  'worklet';
  const sx = 1 + body.squash * .6, sy = 1 - body.squash;
  const y = (point.y - FEET.y) * sy;
  const x = (point.x - FEET.x) * sx + Math.tan(-body.lean) * y;
  const dy = y + FEET.y - HIPS.y, cos = Math.cos(body.tilt), sin = Math.sin(body.tilt);
  return { x: HIPS.x + x * cos - dy * sin + body.travel, y: HIPS.y + x * sin + dy * cos + body.lift };
}

/** The body transform as a Skia transform list, in rig space. */
export function bodyTransform(body: Body): Transforms3d {
  'worklet';
  return [
    { translateX: HIPS.x + body.travel }, { translateY: HIPS.y + body.lift }, { rotate: body.tilt },
    { translateY: FEET.y - HIPS.y }, { skewX: -body.lean }, { scaleX: 1 + body.squash * .6 }, { scaleY: 1 - body.squash },
    { translateX: -FEET.x }, { translateY: -FEET.y },
  ];
}

function clamp01(value: number) {
  'worklet';
  return value < 0 ? 0 : value > 1 ? 1 : value;
}
function smooth(value: number) {
  'worklet';
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
}
/** Keyframes with smoothstep between them; holds the end values outside. */
function track(time: number, keys: readonly (readonly [number, number])[]) {
  'worklet';
  if (time <= keys[0][0]) return keys[0][1];
  for (let index = 1; index < keys.length; index++) {
    if (time <= keys[index][0]) {
      const [a, from] = keys[index - 1], [b, to] = keys[index];
      return from + (to - from) * smooth((time - a) / (b - a));
    }
  }
  return keys[keys.length - 1][1];
}
/** Move time with the hit-stop removed: the clock stands still from contact for `hold` ms. */
function frozen(time: number, contact: number, hold: number) {
  'worklet';
  return time < contact ? time : time < contact + hold ? contact : time - hold;
}

/**
 * What the body does at one moment, before it becomes a pose. Limb amounts are 0..1 of each hero's
 * own limit: `reach` swings the front (prop) arm forward, `cock` draws it back, `kick` raises the
 * front leg (and swings its layer up to the rival), `chamber` folds that knee, `recoil` throws the
 * arms and head back, `slump` drops the prop arm and the head.
 */
type Motion = Body & {
  crouch: number; reach: number; cock: number; kick: number; chamber: number; recoil: number; slump: number; flash: number;
};
const STILL: Motion = { ...REST_BODY, crouch: 0, reach: 0, cock: 0, kick: 0, chamber: 0, recoil: 0, slump: 0, flash: 0 };

function punch(u: number, reach: number): Motion {
  'worklet';
  // Load (0-170): step back, coil and crouch. Dash (170-290): accelerate onto the chest. Then a
  // short rebound and a hop back home by 660 (720 with the hit-stop).
  const dash = clamp01((u - 170) / 120);
  const travel = u < 170 ? -14 * smooth(u / 170) : u < 290 ? -14 + (reach + 14) * dash * dash
    : u < 400 ? reach - 16 * smooth((u - 290) / 110) : (reach - 16) * (1 - smooth((u - 400) / 260));
  return {
    ...STILL, travel,
    lift: u > 400 && u < 660 ? -26 * Math.sin((u - 400) / 260 * Math.PI) : 0,
    tilt: track(u, [[0, 0], [170, -.07], [290, .12], [400, .08], [560, -.02], [660, 0]]),
    squash: track(u, [[0, 0], [170, .05], [260, -.04], [300, .04], [400, 0], [640, .02], [660, 0]]),
    crouch: track(u, [[0, 0], [170, 10], [290, 4], [400, 4], [560, 0], [620, 6], [660, 0]]),
    reach: track(u, [[0, 0], [170, 0], [280, 1], [400, 1], [600, 0]]),
    cock: track(u, [[0, 0], [170, 1], [260, 0]]),
  };
}

function kick(u: number, reach: number): Motion {
  'worklet';
  // Gather (0-140); skip in, lifting the knee (140-290); snap the leg out onto the chest (380); hold;
  // fold the knee back (560); foot down (680); hop home (790). The body stays nearly upright, leaning
  // back a little: the leg does the work.
  const travel = u < 140 ? -10 * smooth(u / 140) : u < 380 ? -10 + (reach + 10) * smooth((u - 140) / 240)
    : u < 560 ? reach - 30 * smooth((u - 470) / 90) : (reach - 30) * (1 - smooth((u - 560) / 230));
  return {
    ...STILL, travel,
    lift: track(u, [[0, 0], [140, 0], [300, -20], [380, -26], [470, -24], [600, 0], [700, -12], [790, 0]]),
    tilt: track(u, [[0, 0], [140, .04], [290, -.06], [380, -.15], [470, -.13], [600, .03], [790, 0]]),
    squash: track(u, [[0, 0], [140, .06], [220, -.03], [380, 0], [580, 0], [620, .06], [700, 0]]),
    crouch: track(u, [[0, 0], [140, 10], [230, 0], [580, 0], [620, 8], [720, 0]]),
    kick: track(u, [[0, 0], [140, 0], [290, .55], [370, 1], [470, 1], [580, .35], [680, 0]]),
    chamber: track(u, [[0, 0], [140, 0], [280, 1], [370, 0], [470, 0], [560, .8], [680, 0]]),
    cock: track(u, [[0, 0], [200, .7], [470, .7], [620, 0]]),
  };
}

type Keys = readonly (readonly [number, number])[];
type SignatureTracks = Partial<Record<'travel' | 'lift' | 'tilt' | 'squash' | 'crouch' | 'reach' | 'cock', Keys>>;
/** Body tracks of each signature's short cut, in move time with the hit-stop removed. */
const SIGNATURE_BODY: Record<FighterId, SignatureTracks> = {
  // Raise the orb while the stars gather, then thrust it at the rival as they streak across.
  arcane: {
    lift: [[0, 0], [350, -18], [600, -22], [700, -8], [850, 0]],
    tilt: [[0, 0], [300, -.06], [600, -.08], [700, .09], [920, 0]],
    travel: [[0, 0], [600, -10], [700, 40], [920, 0]],
    squash: [[0, 0], [200, .03], [400, -.02], [680, -.03], [740, .03], [920, 0]],
    crouch: [[0, 0], [200, 8], [400, 0], [920, 0]],
    reach: [[0, 0], [300, .6], [600, .8], [700, 1], [920, 0]],
  },
  // Crouch, spring up flicking the arm to the sky, land and point while the crescents fall.
  shadow: {
    crouch: [[0, 0], [250, 10], [350, 0], [600, 6], [800, 3], [1070, 0]],
    lift: [[0, 0], [250, 0], [380, -34], [520, 0], [1070, 0]],
    tilt: [[0, 0], [250, .06], [380, -.1], [600, .05], [1000, .03], [1070, 0]],
    travel: [[0, 0], [250, -12], [400, 10], [1070, 0]],
    reach: [[0, 0], [250, 0], [380, 1], [600, .6], [1000, .8], [1070, 0]],
    cock: [[0, 0], [250, 1], [380, 0]],
    squash: [[0, 0], [250, .05], [380, -.04], [520, .05], [640, 0], [1000, .02], [1070, 0]],
  },
  // Aim the scanner; two thorns kick it back, then the charged shot shoves her back a step.
  sylva: {
    reach: [[0, 0], [180, 1], [860, 1], [1020, 0]],
    tilt: [[0, 0], [180, .03], [200, -.04], [260, .03], [380, -.04], [440, .03], [600, .05], [620, -.09], [760, 0], [1020, 0]],
    travel: [[0, 0], [200, -8], [260, 0], [380, -8], [440, 0], [620, -30], [800, -10], [1020, 0]],
    squash: [[0, 0], [150, .02], [600, .03], [620, -.04], [680, .04], [800, 0]],
    crouch: [[0, 0], [180, 6], [600, 8], [1020, 0]],
  },
  // Load, hop forward and slam the shield down; the shockwave runs to the rival.
  titan: {
    crouch: [[0, 0], [250, 12], [320, 0], [430, 10], [600, 4], [920, 0]],
    lift: [[0, 0], [250, 0], [340, -55], [400, -50], [430, 0], [920, 0]],
    travel: [[0, 0], [250, -8], [430, 40], [700, 30], [920, 0]],
    tilt: [[0, 0], [250, -.05], [340, -.08], [430, .1], [600, .05], [920, 0]],
    squash: [[0, 0], [250, .07], [320, -.05], [430, .1], [520, -.02], [620, 0]],
  },
  // Palm out; the lance fires at 300 and pushes her back while it burns.
  ember: {
    reach: [[0, 0], [250, 1], [700, 1], [870, 0]],
    cock: [[0, 0], [200, .6], [280, 0]],
    tilt: [[0, 0], [200, -.05], [300, .06], [680, .03], [870, 0]],
    travel: [[0, 0], [300, -16], [350, -10], [700, -14], [870, 0]],
    squash: [[0, 0], [200, .04], [300, -.04], [380, .03], [500, 0]],
    crouch: [[0, 0], [200, 10], [300, 4], [870, 0]],
  },
  // Push the hologram at the rival: the reticle flies, locks, and the ice erupts.
  frost: {
    reach: [[0, 0], [150, 1], [520, .8], [820, 0]],
    tilt: [[0, 0], [120, -.04], [180, .07], [520, .04], [600, -.03], [820, 0]],
    travel: [[0, 0], [180, 12], [520, 6], [820, 0]],
    squash: [[0, 0], [120, .03], [180, -.03], [520, .03], [600, 0]],
    crouch: [[0, 0], [120, 6], [520, 8], [820, 0]],
  },
};

/**
 * Body tracks of each finisher: the full signature cut, timed to its effect beats (attack-fx.ts
 * BATTLE_CUTS full), in move time with the hit-stop removed. Bigger and longer than the short cut.
 */
const FINISHER_BODY: Record<FighterId, SignatureTracks> = {
  // Float up as the constellation forms (900-1500), wind back, then thrust as the stars launch (1760).
  arcane: {
    lift: [[0, 0], [300, 0], [900, -30], [1200, -36], [1500, -30], [1700, -34], [1780, -18], [2190, -12], [2460, 0]],
    tilt: [[0, 0], [300, -.04], [900, -.06], [1500, -.08], [1700, -.12], [1780, .1], [2190, .06], [2460, 0]],
    travel: [[0, 0], [1500, 0], [1700, -16], [1780, 44], [2190, 36], [2460, 0]],
    squash: [[0, 0], [250, .04], [400, -.02], [1700, .03], [1780, -.04], [1900, .02], [2460, 0]],
    crouch: [[0, 0], [250, 10], [500, 0], [1650, 8], [1760, 0], [2460, 0]],
    reach: [[0, 0], [400, .4], [900, .8], [1500, .8], [1700, .5], [1780, 1], [2190, 1], [2460, 0]],
    cock: [[0, 0], [1550, 0], [1700, 1], [1780, 0]],
  },
  // Prowl back and coil, spring up flicking the light into the sky (1270), land and point while
  // the crescents rain (1450), then drive the giant X home (2150-2350).
  shadow: {
    crouch: [[0, 0], [500, 8], [1000, 12], [1150, 12], [1270, 0], [1450, 10], [1600, 4], [2150, 6], [2250, 10], [2560, 0]],
    lift: [[0, 0], [1150, 0], [1270, -64], [1340, -58], [1450, 0], [2560, 0]],
    tilt: [[0, 0], [500, .04], [1150, .08], [1270, -.12], [1450, .05], [2150, .03], [2250, .1], [2560, 0]],
    travel: [[0, 0], [700, -24], [1150, -20], [1300, 4], [2150, 8], [2300, 20], [2560, 0]],
    reach: [[0, 0], [1150, 0], [1270, 1], [1450, .6], [2100, .8], [2250, 1], [2560, 0]],
    cock: [[0, 0], [900, .6], [1150, 1], [1270, 0], [2150, .6], [2250, 0]],
    squash: [[0, 0], [1000, .06], [1150, .08], [1270, -.05], [1450, .07], [1550, 0], [2250, .04], [2560, 0]],
  },
  // Aim; three thorns kick the scanner back (700, 900, 1100); crouch into the charge and the big
  // shot throws her back two steps (1445).
  sylva: {
    reach: [[0, 0], [300, 1], [2000, 1], [2460, 0]],
    tilt: [[0, 0], [300, .03], [700, .03], [720, -.05], [800, .03], [900, .03], [920, -.05], [1000, .03], [1100, .03], [1120, -.05],
      [1200, .04], [1445, .06], [1470, -.14], [1700, -.04], [2460, 0]],
    travel: [[0, 0], [700, 0], [720, -10], [800, 0], [900, 0], [920, -10], [1000, 0], [1100, 0], [1120, -10], [1200, 0],
      [1445, 4], [1480, -44], [1800, -30], [2460, 0]],
    crouch: [[0, 0], [300, 6], [1200, 8], [1445, 12], [1500, 4], [2460, 0]],
    squash: [[0, 0], [1200, .03], [1445, .06], [1470, -.05], [1560, .04], [1700, 0]],
  },
  // Load while the shield charges, a big leap (820) and slam (985); hold low while the shockwave
  // runs to the rival (1330) and the ground cracks.
  titan: {
    crouch: [[0, 0], [500, 12], [700, 0], [985, 12], [1200, 10], [2100, 4], [2660, 0]],
    lift: [[0, 0], [600, 0], [820, -72], [900, -66], [985, 0], [2660, 0]],
    travel: [[0, 0], [500, -12], [985, 48], [1330, 44], [2100, 36], [2660, 0]],
    tilt: [[0, 0], [500, -.06], [800, -.1], [985, .14], [1330, .1], [2100, .04], [2660, 0]],
    squash: [[0, 0], [500, .08], [620, -.06], [985, .12], [1100, -.02], [1250, .03], [1400, 0]],
  },
  // Gather, toss the sun orb up (600), set the feet, then the lance fires from the palm (1080) and
  // shoves her back while it burns (to 1500); the pulse comes home.
  ember: {
    crouch: [[0, 0], [400, 10], [600, 2], [1000, 8], [1080, 10], [1500, 6], [2000, 4], [2560, 0]],
    reach: [[0, 0], [500, .6], [600, 1], [800, .3], [1000, .6], [1080, 1], [1500, 1], [1700, .6], [2000, .8], [2560, 0]],
    cock: [[0, 0], [400, .7], [600, 0], [1000, .8], [1080, 0]],
    lift: [[0, 0], [540, 0], [620, -16], [760, 0], [2560, 0]],
    tilt: [[0, 0], [400, .03], [620, -.06], [1000, -.04], [1080, .08], [1500, .04], [1600, -.03], [2560, 0]],
    travel: [[0, 0], [1000, -6], [1080, -6], [1150, -24], [1500, -34], [1700, -20], [2560, 0]],
    squash: [[0, 0], [400, .04], [600, -.04], [700, 0], [1080, -.05], [1150, .04], [1300, 0]],
  },
  // Spin the hologram up, push it at the rival (950), clench as the lock bites (1050-1170) and the
  // ice erupts, then a sharp gesture shatters it (1880).
  frost: {
    reach: [[0, 0], [150, .6], [850, .7], [950, 1], [1100, 1], [1300, .7], [1800, .7], [1880, 1], [2100, 1], [2660, 0]],
    cock: [[0, 0], [700, .5], [850, .8], [950, 0], [1700, .6], [1860, 0]],
    tilt: [[0, 0], [400, -.03], [850, -.05], [950, .08], [1100, .05], [1700, -.04], [1880, .09], [2100, .04], [2660, 0]],
    travel: [[0, 0], [850, -8], [950, 18], [1100, 14], [1700, 6], [1880, 20], [2100, 16], [2660, 0]],
    lift: [[0, 0], [1700, 0], [1820, -14], [1880, 0]],
    squash: [[0, 0], [850, .04], [950, -.04], [1050, .03], [1150, 0], [1820, -.03], [1880, .05], [2000, 0]],
    crouch: [[0, 0], [400, 6], [850, 8], [1100, 6], [1700, 10], [1880, 4], [2660, 0]],
  },
};

function signature(fighterId: FighterId, u: number, finisher = false): Motion {
  'worklet';
  const tracks = finisher ? FINISHER_BODY[fighterId] : SIGNATURE_BODY[fighterId];
  const value = (keys: Keys | undefined) => keys ? track(u, keys) : 0;
  return {
    ...STILL, travel: value(tracks.travel), lift: value(tracks.lift), tilt: value(tracks.tilt), squash: value(tracks.squash),
    crouch: value(tracks.crouch), reach: value(tracks.reach), cock: value(tracks.cock),
  };
}

/** Hit: flash white, freeze for the attacker's hit-stop, then slide back 12-24 px and recover. */
function knockback(time: number, hold: number, power: number, scale: number): Motion {
  'worklet';
  const slide = (12 + 12 * power) / Math.max(.05, scale), force = .6 + .4 * power, v = time - hold;
  return {
    ...STILL,
    flash: .55 * (1 - smooth((time - 40) / 120)),
    travel: v < 0 ? -slide * .15 : track(v, [[0, -slide * .15], [180, -slide], [420, -slide * .85], [REACTION_MS.knockback, 0]]),
    tilt: v < 0 ? -.07 * force : track(v, [[0, -.07 * force], [150, -.11 * force], [420, -.03], [REACTION_MS.knockback, 0]]),
    squash: v < 0 ? .06 : track(v, [[0, .06], [120, -.02], [260, 0]]),
    crouch: v < 0 ? 6 : track(v, [[0, 6], [300, 4], [REACTION_MS.knockback, 0]]),
    recoil: v < 0 ? 1 : track(v, [[0, 1], [300, .7], [REACTION_MS.knockback, 0]]),
  };
}

/** A wrong answer or a timeout: the body sags, prop arm and head dropping, and recovers (450 ms). */
function fizzle(time: number): Motion {
  'worklet';
  const sag = track(time, [[0, 0], [110, 1], [300, .9], [REACTION_MS.fizzle, 0]]);
  // The big sag is the whole body (sink, droop forward, shoulders down); the limbs only follow.
  return { ...STILL, crouch: 6 * sag, lift: 8 * sag, tilt: .11 * sag, squash: .07 * sag, slump: sag };
}

/** Guard up before the blow, braced against it at contact (BLOCK_CONTACT_MS), then release. */
function block(time: number, scale: number): Motion {
  'worklet';
  const slide = 9 / Math.max(.05, scale), end = REACTION_MS.block;
  return {
    ...STILL,
    reach: track(time, [[0, 0], [150, .6], [440, .6], [end, 0]]),
    travel: track(time, [[0, 0], [BLOCK_CONTACT_MS, 0], [BLOCK_CONTACT_MS + 80, -slide], [end, 0]]),
    squash: track(time, [[0, 0], [150, .03], [BLOCK_CONTACT_MS + 20, .06], [320, 0]]),
    tilt: track(time, [[0, 0], [150, -.04], [BLOCK_CONTACT_MS + 20, -.07], [end, 0]]),
    crouch: track(time, [[0, 0], [150, 6], [end, 0]]),
  };
}

function commandMotion(fighterId: FighterId, command: StageCommand, time: number, context: StageContext): Motion {
  'worklet';
  const { action } = command;
  if (action === 'punch' || action === 'kick') {
    const beats = MELEE_BEATS[action], u = frozen(time, beats.contact, beats.hitStop);
    return action === 'punch' ? punch(u, context.reach.punch) : kick(u, context.reach.kick);
  }
  if (action === 'signature' || action === 'finisher') {
    const beats = moveBeats(fighterId, action);
    return signature(fighterId, frozen(time, beats.contact, beats.hitStop), action === 'finisher');
  }
  if (action === 'knockback') return knockback(time, command.hold ?? 0, command.power ?? .5, context.scale);
  if (action === 'block') return block(time, context.scale);
  if (action === 'fizzle') return fizzle(time);
  return STILL;
}

/** The command playing at `elapsed`, how far into it, and its index; or none. */
function activeCommand(fighterId: FighterId, commands: readonly StageCommand[], elapsed: number) {
  'worklet';
  for (let index = commands.length - 1; index >= 0; index--) {
    const command = commands[index];
    if (command.atMs > elapsed) continue;
    const time = elapsed - command.atMs;
    return time < commandDuration(fighterId, command) ? { command, time, index } : null;
  }
  return null;
}

/** An action that starts while the previous one is still playing takes over over this long. */
const TAKE_OVER_MS = 140;

function mix(from: Motion, to: Motion, amount: number): Motion {
  'worklet';
  const t = smooth(amount), lerp = (a: number, b: number) => a + (b - a) * t;
  return {
    travel: lerp(from.travel, to.travel), lift: lerp(from.lift, to.lift), tilt: lerp(from.tilt, to.tilt),
    lean: lerp(from.lean, to.lean), squash: lerp(from.squash, to.squash), crouch: lerp(from.crouch, to.crouch),
    reach: lerp(from.reach, to.reach), cock: lerp(from.cock, to.cock), kick: lerp(from.kick, to.kick),
    chamber: lerp(from.chamber, to.chamber), recoil: lerp(from.recoil, to.recoil), slump: lerp(from.slump, to.slump),
    flash: lerp(from.flash, to.flash),
  };
}

function motionAt(fighterId: FighterId, commands: readonly StageCommand[], elapsed: number, context: StageContext) {
  'worklet';
  const active = activeCommand(fighterId, commands, elapsed);
  if (!active) return STILL;
  const motion = commandMotion(fighterId, active.command, active.time, context);
  const previous = active.index > 0 ? commands[active.index - 1] : null;
  if (!previous || active.time >= TAKE_OVER_MS) return motion;
  const before = elapsed - previous.atMs;
  if (before >= commandDuration(fighterId, previous)) return motion;
  return mix(commandMotion(fighterId, previous, before, context), motion, active.time / TAKE_OVER_MS);
}

/** 0 at rest, 1 inside an action, with soft edges: the stance gives way to the action and returns. */
function envelope(fighterId: FighterId, commands: readonly StageCommand[], elapsed: number, lead: number, tail: number) {
  'worklet';
  let busy = 0;
  for (let index = 0; index < commands.length; index++) {
    const command = commands[index], start = command.atMs, end = start + commandDuration(fighterId, command);
    busy = Math.max(busy, smooth((elapsed - start + lead) / Math.max(1, lead)) * (1 - smooth((elapsed - end) / Math.max(1, tail))));
  }
  return busy;
}

/** Joint turns (radians) at full amount, for the front (prop) arm, the kicking leg and a recoil. */
const LIMB = {
  reach: { frontArm: -.45, frontForearm: .1, frontHand: .35 },
  cock: { frontArm: .1, frontForearm: .06, frontHand: -.12 },
  kick: { frontThigh: -.48, frontShin: .08, frontFoot: .25 },
  chamber: { frontShin: .5, frontFoot: -.15 },
  recoil: { frontArm: .1, frontForearm: .06, head: -.05 },
  slump: { frontArm: .09, frontForearm: .06, head: .06 },
} as const satisfies Record<string, Partial<Record<HumanJoint, number>>>;
/**
 * How much of each limb move a painting carries, and of the crouch (which bends both knees).
 * Bastion's long coat and shield arm carry the least: his big motion is all body. `swing` is how far
 * the kicking leg layer turns past the painting's own bend at full kick, so every leg reaches about
 * the same height.
 */
const CARRY: Record<FighterId, { reach: number; kick: number; crouch: number; swing: number }> = {
  arcane: { reach: 1, kick: 1, crouch: 1, swing: -1 }, shadow: { reach: 1, kick: 1, crouch: 1, swing: -1 },
  sylva: { reach: 1, kick: 1, crouch: 1, swing: -1 }, titan: { reach: .8, kick: .6, crouch: .5, swing: -1.15 },
  ember: { reach: 1, kick: 1, crouch: 1, swing: -1 }, frost: { reach: 1, kick: 1, crouch: .8, swing: -1 },
};

function posed(fighterId: FighterId, stance: HumanPose, motion: Motion): HumanPose {
  'worklet';
  const angles = { ...stance.angles }, carry = CARRY[fighterId];
  const add = (deltas: Partial<Record<HumanJoint, number>>, amount: number) => {
    if (!amount) return;
    for (const joint in deltas) angles[joint as HumanJoint] += (deltas[joint as HumanJoint] ?? 0) * amount;
  };
  add(LIMB.reach, motion.reach * carry.reach);
  add(LIMB.cock, motion.cock * carry.reach);
  add(LIMB.kick, motion.kick * carry.kick);
  add(LIMB.chamber, motion.chamber);
  add(LIMB.recoil, motion.recoil);
  add(LIMB.slump, motion.slump);
  // The head keeps the eyes on the rival while the body tilts.
  angles.head -= Math.max(-.07, Math.min(.07, motion.tilt * .3));
  return { ...stance, angles };
}

function bodyOf(motion: Motion): Body {
  'worklet';
  return { travel: motion.travel, lift: motion.lift, tilt: motion.tilt, lean: motion.lean, squash: motion.squash };
}

/** The body alone at `elapsed`, for the ghost trail and effects that look back in time. */
export function stageBody(fighterId: FighterId, commands: readonly StageCommand[], elapsed: number, context: StageContext): Body {
  'worklet';
  return bodyOf(motionAt(fighterId, commands, elapsed, context));
}

/**
 * One side at one moment: its painted pose and whole-body transform. `defeatedAt` holds the
 * knockout recoil; without motion every action shows its settled state (the stance).
 */
export function stageFrame(
  fighterId: FighterId, commands: readonly StageCommand[], elapsed: number, idle: number,
  context: StageContext, motion: boolean, defeatedAt?: number,
): StageFrame {
  'worklet';
  if (defeatedAt !== undefined && (elapsed >= defeatedAt || !motion)) {
    const time = motion ? Math.min(KO_HOLD_MS, Math.max(0, elapsed - defeatedAt)) : KO_HOLD_MS;
    const hit = knockback(motion ? time : 0, KO_HOLD_MS, 1, context.scale);
    return {
      pose: posed(fighterId, battleIdlePose(fighterId, 0, 0, 0, hit.crouch * CARRY[fighterId].crouch), hit), body: bodyOf(hit),
      flash: motion ? hit.flash : 0, ghost: 0, rest: 0, striking: false, swing: 0,
    };
  }
  if (!motion) return { pose: battleIdlePose(fighterId, 0, 0), body: REST_BODY, flash: 0, ghost: 0, rest: 1, striking: false, swing: 0 };
  // Before its first action a side shows what is coming: loading up to strike, or bracing.
  const first = commands.length ? commands[0].atMs : Infinity;
  const loaded = stanceIntent(commands) * anticipation(elapsed, first);
  const active = activeCommand(fighterId, commands, elapsed);
  if (!active) {
    return {
      pose: battleIdlePose(fighterId, idle, 0, elapsed < first ? loaded : 0), body: REST_BODY, flash: 0, ghost: 0,
      rest: 1 - envelope(fighterId, commands, elapsed, 150, 220), striking: false, swing: 0,
    };
  }
  const moving = motionAt(fighterId, commands, elapsed, context);
  // The living stance gives way to a fixed one inside an action (or back-to-back actions), so every
  // strike lands the same.
  let settle = 0;
  for (let index = 0; index < commands.length; index++) {
    const command = commands[index], time = elapsed - command.atMs, duration = commandDuration(fighterId, command);
    if (time >= 0 && time < duration) settle = Math.max(settle, smooth(time / 120) * (1 - smooth((time - duration + 160) / 160)));
  }
  const crouch = moving.crouch * CARRY[fighterId].crouch;
  // The pre-attack load gives way as the first move begins.
  const live = battleIdlePose(fighterId, idle, 0, active.command === commands[0] ? loaded * (1 - smooth(active.time / 120)) : 0, crouch);
  const stance = blendPose(live, battleIdlePose(fighterId, 0, 0, 0, crouch), settle);
  let ghost = 0;
  if (isMove(active.command.action)) {
    const before = stageBody(fighterId, commands, elapsed - GHOST_LAGS[0], context).travel;
    ghost = clamp01(((moving.travel - before) / GHOST_LAGS[0] - .45) / 1.1);
  }
  return {
    pose: posed(fighterId, stance, moving), body: bodyOf(moving), flash: moving.flash, ghost,
    rest: 1 - envelope(fighterId, commands, elapsed, 150, 220), striking: isMove(active.command.action),
    swing: moving.kick ? moving.kick * CARRY[fighterId].swing : 0,
  };
}

/** The painted limb that lands each move. */
export function strikeLimb(move: MoveKind): HumanJoint {
  'worklet';
  return move === 'kick' ? 'frontFoot' : 'frontHand';
}

/** A painted joint tip, through the body transform, in rig space. */
export function limbTip(mesh: PaintedMesh, frame: StageFrame, joint: HumanJoint, along = 1): Point {
  'worklet';
  return bodyPoint(frame.body, paintedAnchor(mesh, frame.pose, joint, along, frame.swing));
}

/** The rival's standing chest in this side's rig space, `distance` rig units away. */
export function rivalChest(rival: PaintedMesh, distance: number): Point {
  'worklet';
  const chest = paintedAnchor(rival, rival.rest, 'torso', .55);
  return { x: FEET.x + distance - (chest.x - FEET.x), y: chest.y };
}

/**
 * How far each melee move must travel so its fist or foot lands on the rival's chest at contact,
 * from the real gap between the fighters (`distance`, rig units). Pure JS: call once per pairing.
 */
export function strikeReach(fighterId: FighterId, mesh: PaintedMesh, rival: PaintedMesh, distance: number): Reach {
  const target = rivalChest(rival, distance).x, none = { reach: { punch: 0, kick: 0 }, scale: 1 };
  const reach = (move: 'punch' | 'kick') => {
    const frame = stageFrame(fighterId, [{ action: move, atMs: 0 }], MELEE_BEATS[move].contact, 0, none, true);
    return target - limbTip(mesh, frame, strikeLimb(move)).x;
  };
  return { punch: reach('punch'), kick: reach('kick') };
}
