import ember from '../../../assets/images/fighters/home/ember/atlas.json';
import frost from '../../../assets/images/fighters/home/frost/atlas.json';
import sylva from '../../../assets/images/fighters/home/sylva/atlas.json';
import titan from '../../../assets/images/fighters/home/titan/atlas.json';
import type { FighterId } from '../../game/types/fighter';
import { RELAXED, relax, rigExpression, type Expression } from './arena-expression';
import { SHOWCASE_IDLE_MS } from './showcase';

/**
 * Authored home rigs for the four Brawlers built by scripts/build-home-rigs.py. Every part is cut
 * from the approved painting, so the rest pose is the painting. Joints move only as far as the
 * painted pixels can carry; the big motion comes from whole-body weight (lean, hop, squash), props
 * made of light that fly freely, and each Brawler's attack effects (see attack-fx.ts).
 */
export const HOME_RIG_FIGHTERS = ['sylva', 'titan', 'ember', 'frost'] as const;
export type HomeRigFighter = (typeof HOME_RIG_FIGHTERS)[number];
export function isHomeRigFighter(id: FighterId): id is HomeRigFighter {
  return (HOME_RIG_FIGHTERS as readonly string[]).includes(id);
}

type Point = { x: number; y: number };
type Rect = { x: number; y: number; width: number; height: number };
export type HomeRigArt = {
  id: string; stage: { width: number; height: number }; width: number; height: number; pixelRatio: number;
  joints: Record<string, Point>; order: string[]; propBounds: Rect; headBounds: Rect;
  parts: Record<string, { rect: Rect; position: Point }>;
};
export const HOME_RIG_ART = { sylva, titan, ember, frost } as unknown as Record<HomeRigFighter, HomeRigArt>;

export type Face = 'neutral' | 'blink' | 'narrow';
export type HomeRigClip = 'idle' | 'arrival' | 'acknowledge' | 'focus' | 'signature' | 'recover' | 'ready';
export type HomeRigPose = {
  face: Face; expression: Expression; headTurn: number; arm: number; armLift: number;
  propX: number; propY: number; propScale: number; propSpin: number; cloth: number; glow: number; burst: number;
  /** Whole body about the feet: shear lean (head moves right when positive), hop (px, up is negative), squash. */
  lean: number; lift: number; squash: number;
  /** Milliseconds into the attack while it plays (its effects are drawn from this clock); -1 otherwise. */
  attack: number;
};
type Track = Exclude<keyof HomeRigPose, 'face' | 'expression' | 'attack'>;
type Keys = readonly (readonly [number, number])[];
type ClipKeys = { ms: number; face?: readonly (readonly [number, Face])[] } & Partial<Record<Track, Keys>>;
type Burst = { kind: 'ring' | 'ground' | 'spark'; x: number; y: number; from: number; to: number; squash: number; attach: 'prop' | 'stage' };
type Glow = { x: number; y: number; r: number } | { x: number; y: number; w: number; h: number };
export type HomeRigSpec = {
  signature: string; caption: string; prop: string; icon: 'science' | 'mind-shield' | 'double-damage' | 'technology';
  prepare: number; rest: HomeRigPose;
  /** Where the prop spins and scales. Default: its grip/emitter anchor. A free orb turns about its own centre. */
  spinPivot?: Point;
  fx: { color: string; core: string; glows: readonly Glow[]; burst: Burst };
  /** Named beats of the attack, for the Motion Workbench timeline. */
  markers: readonly { at: number; label: string }[];
  clips: Record<'idle' | 'arrival' | 'acknowledge' | 'signature' | 'ready', ClipKeys>;
};

const TAU = Math.PI * 2;
export const HOME_RIG_COMMON = { idle: SHOWCASE_IDLE_MS, arrival: 950, acknowledge: 540, recover: 440, ready: 630 } as const;

/** Arrival, the breathing idle, acknowledgement and ready share one grammar; each Brawler supplies its weight. */
function standard({ lean, sway, bob, glow, blinkAt, cloth = 0, readyArm, readyLift = 0, spin = 0, pulse = 0, shine = .3 }: {
  lean: 1 | -1; sway: number; bob: number; glow: number; blinkAt: number; cloth?: number; readyArm: number;
  readyLift?: number; spin?: number; pulse?: number; shine?: number;
}) {
  const g = glow, mid = HOME_RIG_COMMON.idle / 2, end = HOME_RIG_COMMON.idle;
  return {
    // One full breath: chest rises and the weight drifts, the light prop floats up and brightens.
    idle: {
      ms: end,
      face: [[0, 'neutral'], [blinkAt, 'blink'], [blinkAt + 90, 'neutral']],
      headTurn: [[0, 0], [mid - 200, -.009 * lean], [mid + 560, .016 * lean], [end, 0]],
      arm: [[0, 0], [mid, -sway], [end, 0]],
      propY: [[0, 0], [mid, -bob], [end, 0]],
      propScale: [[0, 1], [mid, 1 + pulse], [end, 1]],
      propSpin: [[0, 0], [mid, spin], [end, 0]],
      cloth: [[0, 0], [mid, cloth], [end, 0]],
      glow: [[0, g], [mid, g + shine], [end, g]],
      lean: [[0, 0], [mid, .006 * lean], [end, 0]],
      squash: [[0, 0], [mid, -.008], [end, 0]],
    },
    arrival: {
      ms: HOME_RIG_COMMON.arrival,
      face: [[0, 'neutral'], [520, 'blink'], [600, 'neutral']],
      headTurn: [[0, 0], [260, .02 * lean], [620, -.006 * lean], [950, 0]],
      arm: [[0, 0], [300, -sway * 2.5], [950, 0]],
      propScale: [[0, 1], [300, 1.06], [950, 1]],
      cloth: [[0, 0], [380, cloth * 2], [950, 0]],
      glow: [[0, g], [300, 1], [950, g]],
      burst: [[0, 0], [120, 0], [700, 1], [701, 0], [950, 0]],
      squash: [[0, 0], [150, .018], [420, -.01], [700, 0], [950, 0]],
      lean: [[0, 0], [300, .008 * lean], [950, 0]],
    },
    acknowledge: {
      ms: HOME_RIG_COMMON.acknowledge,
      face: [[0, 'neutral'], [85, 'blink'], [165, 'neutral']],
      headTurn: [[0, 0], [200, -.018 * lean], [540, 0]],
      arm: [[0, 0], [220, -sway * 1.5], [540, 0]],
      propY: [[0, 0], [200, -bob * .6], [540, 0]],
      glow: [[0, g], [200, .8], [540, g]],
      lean: [[0, 0], [200, -.008 * lean], [540, 0]],
      squash: [[0, 0], [120, .012], [300, -.004], [540, 0]],
    },
    ready: {
      ms: HOME_RIG_COMMON.ready,
      face: [[0, 'neutral'], [110, 'narrow']],
      headTurn: [[0, 0], [260, -.012 * lean], [630, -.01 * lean]],
      arm: [[0, 0], [400, readyArm], [630, readyArm]],
      armLift: [[0, 0], [400, readyLift], [630, readyLift]],
      propScale: [[0, 1], [350, 1.08], [630, 1.05]],
      cloth: [[0, 0], [300, cloth * 2.5], [630, cloth]],
      glow: [[0, g], [350, 1], [630, .85]],
      lean: [[0, 0], [300, .01 * lean], [630, .008 * lean]],
      squash: [[0, 0], [200, .014], [630, .004]],
    },
  } as const;
}

const rest = (glow: number): HomeRigPose => ({
  face: 'neutral', expression: RELAXED, headTurn: 0, arm: 0, armLift: 0, propX: 0, propY: 0, propScale: 1, propSpin: 0, cloth: 0, glow, burst: 0,
  lean: 0, lift: 0, squash: 0, attack: -1,
});

/** Thorn Ranger's scanner fires from its tip, along its painted axis. */
export const THORN_VOLLEY = { muzzle: { x: 224, y: 107 }, axis: -.8, shots: [700, 900, 1100, 1445] } as const;
/** Iron Bastion lands here; the shockwave reaches the opponent at `arrive`. */
export const BULWARK_IMPACT = 985;
export const BULWARK_ARRIVE = 1330;
/** Ember's pulse hangs at its apex and burns a lance into the opponent. */
export const SOLAR_LANCE = { apex: 1060, start: 1080, end: 1500 } as const;

export const HOME_RIG_SPECS: Record<HomeRigFighter, HomeRigSpec> = {
  sylva: {
    signature: 'Thorn Volley', caption: 'Thorn volley.', prop: 'scanner', icon: 'science', prepare: 620, rest: rest(.35),
    fx: { color: '#9BF06B', core: '#E9FFD0', glows: [{ x: 218, y: 80, r: 26 }],
      burst: { kind: 'ring', x: 207, y: 96, from: 6, to: 36, squash: .32, attach: 'prop' } },
    markers: [{ at: 120, label: 'Aim at the opponent' }, { at: 560, label: 'Leaf loads' }, { at: 700, label: 'Shot 1' }, { at: 900, label: 'Shot 2' },
      { at: 1100, label: 'Shot 3' }, { at: 1445, label: 'Charged shot' }, { at: 1950, label: 'Leaf blooms' }, { at: 2600, label: 'Rest' }],
    clips: {
      ...standard({ lean: 1, sway: .02, bob: 7, glow: .35, blinkAt: 1900, readyArm: -.04, spin: .08, pulse: .06, shine: .4 }),
      // The leaf folds into the scanner as ammunition; three seeker thorns and a charged shot leave
      // the tip with real recoil; then the leaf blooms back out of the emitter.
      signature: {
        ms: 2600,
        face: [[0, 'neutral'], [120, 'narrow'], [1900, 'neutral'], [1990, 'blink'], [2080, 'neutral']],
        headTurn: [[0, 0], [120, .006], [620, -.02], [1650, -.022], [1950, .006], [2300, 0], [2600, 0]],
        arm: [[0, 0], [150, .015], [620, -.03], [700, -.03], [735, -.07], [840, -.03], [900, -.03], [935, -.07], [1040, -.03],
          [1100, -.03], [1135, -.07], [1240, -.03], [1400, -.025], [1445, -.078], [1650, -.03], [2000, -.01], [2600, 0]],
        lean: [[0, 0], [620, .008], [700, .008], [735, .001], [840, .008], [900, .008], [935, .001], [1040, .008], [1100, .008],
          [1135, .001], [1240, .008], [1400, .01], [1445, -.008], [1700, .002], [2100, 0], [2600, 0]],
        squash: [[0, 0], [300, .012], [620, 0], [1400, .01], [1445, -.012], [1600, .004], [1800, 0], [2600, 0]],
        propScale: [[0, 1], [150, 1.1], [560, .25], [1700, .25], [1950, 1.12], [2200, .95], [2400, 1], [2600, 1]],
        propSpin: [[0, 0], [560, .5], [1700, .5], [1950, 0], [2600, 0]],
        propX: [[0, 0], [1700, 0], [1950, -4], [2300, 0], [2600, 0]],
        propY: [[0, 0], [560, 2], [1700, 2], [1950, -6], [2300, 0], [2600, 0]],
        glow: [[0, .35], [560, 1.4], [1500, 1.2], [1700, .5], [1950, 1.5], [2300, .5], [2600, .35]],
        burst: [[0, 0], [1900, 0], [2400, 1], [2401, 0], [2600, 0]],
      },
    },
  },
  titan: {
    signature: 'Bulwark Slam', caption: 'Bulwark slam.', prop: 'shield', icon: 'mind-shield', prepare: 600, rest: rest(.2),
    fx: { color: '#FFC860', core: '#FFF2C4', glows: [{ x: 30, y: 282, w: 9, h: 52 }, { x: 58, y: 328, w: 16, h: 36 }],
      burst: { kind: 'ground', x: 133, y: 488, from: 18, to: 150, squash: .16, attach: 'stage' } },
    markers: [{ at: 160, label: 'Load' }, { at: 600, label: 'Charged' }, { at: 860, label: 'Hop' }, { at: BULWARK_IMPACT, label: 'Slam' },
      { at: 1000, label: 'Shockwave runs' }, { at: BULWARK_ARRIVE, label: 'Pillars under the opponent' }, { at: 1850, label: 'Pillars fade' },
      { at: 2800, label: 'Rest' }],
    clips: {
      ...standard({ lean: -1, sway: .008, bob: 0, glow: .2, blinkAt: 2100, readyArm: -.012, readyLift: -2.5, shine: .5 }),
      // He loads the shield with gold, hops, and slams down; a shockwave races along the floor to the
      // opponent and pillars of gold light burst up beneath them.
      signature: {
        ms: 2800,
        face: [[0, 'neutral'], [160, 'narrow'], [2200, 'neutral'], [2280, 'blink'], [2360, 'neutral']],
        headTurn: [[0, 0], [160, -.006], [600, -.02], [900, .014], [985, -.03], [1200, -.012], [2000, 0], [2800, 0]],
        armLift: [[0, 0], [200, 1], [600, -5], [900, -6], [985, 1.5], [1150, 0], [2800, 0]],
        arm: [[0, 0], [600, -.02], [900, -.03], [985, .015], [1200, 0], [2800, 0]],
        propSpin: [[0, 0], [600, -.03], [900, -.04], [985, .03], [1200, -.006], [1500, 0], [2800, 0]],
        glow: [[0, .2], [600, 1], [900, 1.3], [985, 1.8], [1700, 1], [2200, .5], [2800, .2]],
        lift: [[0, 0], [650, 0], [860, -14], [930, -14], [985, 0], [2800, 0]],
        squash: [[0, 0], [250, .02], [600, .03], [760, -.022], [900, -.01], [985, .045], [1080, -.012], [1200, .008], [1350, 0], [2800, 0]],
        lean: [[0, 0], [600, -.008], [900, .004], [985, 0], [1010, -.008], [1040, .007], [1075, -.005], [1110, .003], [1150, 0], [2800, 0]],
        burst: [[0, 0], [BULWARK_IMPACT, 0], [1700, 1], [1701, 0], [2800, 0]],
      },
    },
  },
  ember: {
    signature: 'Solar Lance', caption: 'Solar lance.', prop: 'pulse', icon: 'double-damage', prepare: 600, rest: rest(.4),
    spinPivot: { x: 246, y: 104 },
    fx: { color: '#FFA24A', core: '#FFF0C8', glows: [{ x: 246, y: 104, r: 22 }],
      burst: { kind: 'spark', x: 246, y: 104, from: 8, to: 40, squash: 1, attach: 'prop' } },
    markers: [{ at: 150, label: 'Compress' }, { at: 600, label: 'Toss' }, { at: SOLAR_LANCE.apex, label: 'Apex' },
      { at: SOLAR_LANCE.start, label: 'Lance fires' }, { at: 1480, label: 'Explosion' }, { at: 1800, label: 'Pulse returns' }, { at: 2700, label: 'Rest' }],
    clips: {
      ...standard({ lean: 1, sway: .02, bob: 7, glow: .4, blinkAt: 1800, cloth: .02, readyArm: -.035, spin: .25, pulse: .05, shine: .45 }),
      // She compresses the pulse and tosses it high; it hangs there and burns a lance of fire across
      // into the opponent, who explodes in flame; then the pulse drops back into her palm.
      signature: {
        ms: 2700,
        face: [[0, 'neutral'], [150, 'narrow'], [2000, 'neutral'], [2080, 'blink'], [2160, 'neutral']],
        headTurn: [[0, 0], [150, .006], [600, .02], [950, -.02], [1080, -.01], [1440, -.01], [1700, .004], [2300, 0], [2700, 0]],
        arm: [[0, 0], [150, .012], [600, .03], [780, -.07], [1000, -.05], [1080, .03], [1440, .035], [1700, 0], [2700, 0]],
        propX: [[0, 0], [600, 0], [1000, -14], [1500, -14], [1800, 0], [2700, 0]],
        propY: [[0, 0], [600, 3], [1000, -44], [1500, -42], [1800, 0], [2700, 0]],
        propScale: [[0, 1], [600, .7], [950, 1.02], [1040, 1.12], [1080, .85], [1160, 1.1], [1440, 1.08], [1520, .8], [1800, 1.08],
          [1950, .97], [2100, 1], [2700, 1]],
        propSpin: [[0, 0], [600, 0], [1080, TAU], [1800, 2 * TAU], [2700, 2 * TAU]],
        glow: [[0, .4], [600, 1.4], [1000, 1.1], [1040, 1.6], [1080, 1.8], [1440, 1.6], [1520, .6], [1800, 1.2], [2100, .6], [2700, .4]],
        burst: [[0, 0], [1780, 0], [2250, 1], [2251, 0], [2700, 0]],
        cloth: [[0, 0], [700, .01], [1100, -.04], [1300, -.02], [1500, -.04], [1800, .03], [2200, -.008], [2700, 0]],
        lean: [[0, 0], [600, -.006], [900, .008], [1080, -.012], [1440, -.012], [1600, .004], [1900, 0], [2700, 0]],
        squash: [[0, 0], [500, .018], [700, -.014], [900, 0], [1080, .014], [1200, 0], [1800, .008], [1950, 0], [2700, 0]],
      },
    },
  },
  frost: {
    signature: 'Cryo Lock', caption: 'Cryo lock.', prop: 'hologram', icon: 'technology', prepare: 450, rest: rest(.35),
    spinPivot: { x: 232, y: 106 },
    fx: { color: '#7FE3FF', core: '#E6FBFF', glows: [{ x: 232, y: 106, r: 28 }],
      burst: { kind: 'ring', x: 232, y: 112, from: 14, to: 52, squash: .3, attach: 'prop' } },
    markers: [{ at: 150, label: 'Spin up' }, { at: 450, label: 'Computed' }, { at: 850, label: 'Launch' }, { at: 1050, label: 'Lock on the opponent' },
      { at: 1100, label: 'Ice erupts under them' }, { at: 1850, label: 'Shatter' }, { at: 2300, label: 'Recall' }, { at: 2800, label: 'Rest' }],
    clips: {
      ...standard({ lean: 1, sway: .018, bob: 7, glow: .35, blinkAt: 2000, readyArm: -.03, spin: .3, pulse: .06, shine: .45 }),
      // The hologram spins up and fires a targeting reticle onto the floor under the opponent; on lock,
      // ice crystals erupt beneath them and shatter, and the hologram returns to his palm.
      signature: {
        ms: 2800,
        face: [[0, 'neutral'], [150, 'narrow'], [2200, 'neutral'], [2280, 'blink'], [2360, 'neutral']],
        headTurn: [[0, 0], [150, .005], [450, -.012], [850, -.016], [1000, .028], [1600, .028], [2100, 0], [2800, 0]],
        arm: [[0, 0], [150, .01], [450, -.05], [850, -.055], [930, .03], [1100, .035], [1600, .02], [2100, 0], [2800, 0]],
        propY: [[0, 0], [450, -14], [850, -16], [1000, -6], [2000, -6], [2300, 0], [2800, 0]],
        propScale: [[0, 1], [450, 1.1], [850, 1.15], [930, .7], [1050, .85], [2000, .85], [2300, 1.05], [2500, 1], [2800, 1]],
        propSpin: [[0, 0], [450, TAU], [850, 2 * TAU], [2800, 2 * TAU]],
        glow: [[0, .35], [450, 1.2], [850, 1.4], [930, 1.8], [1050, .6], [2000, .6], [2300, 1.2], [2600, .35], [2800, .35]],
        lean: [[0, 0], [450, -.004], [930, .012], [1100, .006], [1500, .004], [2100, 0], [2800, 0]],
        squash: [[0, 0], [300, .01], [700, -.006], [930, .012], [1050, 0], [2800, 0]],
        burst: [[0, 0], [2200, 0], [2700, 1], [2701, 0], [2800, 0]],
      },
    },
  },
};

export function homeRigDuration(fighter: HomeRigFighter, clip: HomeRigClip) {
  'worklet';
  const spec = HOME_RIG_SPECS[fighter];
  if (clip === 'signature') return spec.clips.signature.ms;
  if (clip === 'focus') return spec.prepare;
  return HOME_RIG_COMMON[clip];
}

function track(time: number, keys: Keys) {
  'worklet';
  for (let i = 1; i < keys.length; i++) {
    if (time <= keys[i][0]) {
      const [a, from] = keys[i - 1], [b, to] = keys[i];
      const t = Math.max(0, Math.min(1, (time - a) / (b - a)));
      // Land exactly on key values, so clip ends compare equal to the authored rest.
      return t >= 1 ? to : t <= 0 ? from : from + (to - from) * t * t * (3 - 2 * t);
    }
  }
  return keys[keys.length - 1][1];
}

function sample(keys: ClipKeys, time: number, base: HomeRigPose, attack = false): HomeRigPose {
  'worklet';
  const t = Math.max(0, Math.min(time, keys.ms));
  let face = base.face;
  if (keys.face) for (const [at, value] of keys.face) if (t >= at) face = value;
  const v = (name: Track) => {
    const k = keys[name];
    return k ? track(t, k) : base[name];
  };
  const spin = v('propSpin');
  return {
    face, expression: keys.face ? rigExpression(t, keys.face) : RELAXED,
    headTurn: v('headTurn'), arm: v('arm'), armLift: v('armLift'), propX: v('propX'), propY: v('propY'),
    // A whole turn is the same drawing: wrap so every clip ends on the exact rest numbers.
    propScale: v('propScale'), propSpin: spin - Math.round(spin / TAU) * TAU,
    cloth: v('cloth'), glow: v('glow'), burst: v('burst'), lean: v('lean'), lift: v('lift'), squash: v('squash'),
    attack: attack && t > 0 && t < keys.ms ? t : -1,
  };
}

/** Deterministic timestamp -> pose. `from` is where a cancelled focus hold left the rig. */
export function homeRigPose(fighter: HomeRigFighter, clip: HomeRigClip, time: number, from?: number): HomeRigPose {
  'worklet';
  const spec = HOME_RIG_SPECS[fighter];
  if (clip === 'focus') return sample(spec.clips.signature, Math.min(time, spec.prepare), spec.rest, true);
  if (clip === 'recover') {
    const start = sample(spec.clips.signature, Math.min(from ?? spec.prepare, spec.prepare), spec.rest, true);
    const p = Math.max(0, Math.min(1, time / HOME_RIG_COMMON.recover)), e = p * p * (3 - 2 * p);
    if (p <= 0) return start;
    if (p >= 1) return spec.rest;
    const mix = (a: number, b: number) => a + (b - a) * e;
    const r = spec.rest;
    return {
      face: p < .5 ? start.face : r.face, expression: relax(start.expression, e),
      headTurn: mix(start.headTurn, r.headTurn), arm: mix(start.arm, r.arm),
      armLift: mix(start.armLift, r.armLift), propX: mix(start.propX, r.propX), propY: mix(start.propY, r.propY),
      propScale: mix(start.propScale, r.propScale), propSpin: mix(start.propSpin, r.propSpin), cloth: mix(start.cloth, r.cloth),
      glow: mix(start.glow, r.glow), burst: 0, lean: mix(start.lean, r.lean), lift: mix(start.lift, r.lift),
      squash: mix(start.squash, r.squash), attack: -1,
    };
  }
  return sample(spec.clips[clip], time, spec.rest, clip === 'signature');
}

export type Similarity = { a: number; b: number; x: number; y: number };
const IDENTITY: Similarity = { a: 1, b: 0, x: 0, y: 0 };

/** Rotate/scale about `pivot`, then translate. Maps p -> pivot + s R (p - pivot) + d. */
function about(pivot: Point, angle: number, scale = 1, dx = 0, dy = 0): Similarity {
  'worklet';
  const a = scale * Math.cos(angle), b = scale * Math.sin(angle);
  return { a, b, x: pivot.x - a * pivot.x + b * pivot.y + dx, y: pivot.y - b * pivot.x - a * pivot.y + dy };
}

/** `outer` applied after `inner`. */
export function compose(outer: Similarity, inner: Similarity): Similarity {
  'worklet';
  return {
    a: outer.a * inner.a - outer.b * inner.b, b: outer.b * inner.a + outer.a * inner.b,
    x: outer.a * inner.x - outer.b * inner.y + outer.x, y: outer.b * inner.x + outer.a * inner.y + outer.y,
  };
}

export function apply(t: Similarity, p: Point): Point {
  'worklet';
  return { x: t.a * p.x - t.b * p.y + t.x, y: t.b * p.x + t.a * p.y + t.y };
}

/** Each layer's transform relative to the body. The base and feet never move; the prop rides the arm. */
export function homeRigTransforms(fighter: HomeRigFighter, pose: HomeRigPose) {
  'worklet';
  const { joints } = HOME_RIG_ART[fighter];
  const arm = about(joints.arm, pose.arm, 1, 0, pose.armLift);
  const pivot = HOME_RIG_SPECS[fighter].spinPivot ?? joints.prop;
  return {
    base: IDENTITY,
    head: about(joints.head, pose.headTurn),
    arm,
    prop: compose(arm, about(pivot, pose.propSpin, pose.propScale, pose.propX, pose.propY)),
    cloth0: joints.cloth0 ? about(joints.cloth0, pose.cloth) : IDENTITY,
    cloth1: joints.cloth1 ? about(joints.cloth1, -pose.cloth * .7) : IDENTITY,
  };
}

/** The whole-body transform, about the point between the feet: x' = F + sx dx - lean sy dy. */
export function homeRigBody(fighter: HomeRigFighter, pose: HomeRigPose) {
  'worklet';
  const { stage } = HOME_RIG_ART[fighter];
  return {
    origin: { x: stage.width / 2, y: stage.height },
    transform: [{ translateY: pose.lift }, { skewX: -pose.lean }, { scaleX: 1 + pose.squash * .6 }, { scaleY: 1 - pose.squash }],
  };
}

/** Where a body-space point is drawn once the whole-body transform applies. Matches homeRigBody. */
export function homeRigBodyPoint(fighter: HomeRigFighter, pose: HomeRigPose, p: Point): Point {
  'worklet';
  const { stage } = HOME_RIG_ART[fighter];
  const fx = stage.width / 2, fy = stage.height, sy = 1 - pose.squash;
  const dx = (p.x - fx) * (1 + pose.squash * .6), dy = (p.y - fy) * sy;
  return { x: fx + dx - pose.lean * dy, y: fy + pose.lift + dy };
}

export type HomeRigLayer = keyof ReturnType<typeof homeRigTransforms>;

/** Atlas source rects and body-space RSXform terms, in paint order. */
export function homeRigSprites(fighter: HomeRigFighter, pose: HomeRigPose) {
  'worklet';
  const art = HOME_RIG_ART[fighter], transforms = homeRigTransforms(fighter, pose);
  return art.order.map(layer => {
    const part = art.parts[layer === 'head' ? `head-${pose.face}` : layer];
    const placed = compose(transforms[layer as HomeRigLayer], { a: 1 / art.pixelRatio, b: 0, x: part.position.x, y: part.position.y });
    return { layer, rect: part.rect, ...placed };
  });
}

export function homeRigLayout(fighter: HomeRigFighter, width: number, height: number) {
  'worklet';
  const { stage } = HOME_RIG_ART[fighter];
  const artHeight = Math.max(1, Math.min(height - 4, width * 1.65));
  const scale = Math.min(artHeight / stage.height, width / stage.width);
  return { scale, left: (width - stage.width * scale) / 2, top: height - stage.height * scale };
}

export type HomeRigInput = 'tap' | 'body' | 'hold' | 'release' | 'cancel' | 'park';

/** Input -> next clip. Null means "ignore": a running clip is never restarted by repeated taps. */
export function homeRigInput(fighter: HomeRigFighter, clip: HomeRigClip, elapsed: number, input: HomeRigInput) {
  const prepare = HOME_RIG_SPECS[fighter].prepare;
  if (input === 'park') return { clip: 'idle' as const, offset: 0, from: prepare, play: false };
  if (input === 'release' || input === 'cancel') {
    if (clip !== 'focus') return null;
    return input === 'release' && elapsed >= prepare
      ? { clip: 'signature' as const, offset: prepare, from: prepare, play: true }
      : { clip: 'recover' as const, offset: 0, from: Math.min(elapsed, prepare), play: true };
  }
  if (clip === 'ready') return null;
  if (clip === 'focus' || (clip !== 'idle' && elapsed < homeRigDuration(fighter, clip))) return null;
  const next = input === 'hold' ? 'focus' : input === 'body' ? 'acknowledge' : 'signature';
  return { clip: next, offset: 0, from: prepare, play: true } as const;
}
