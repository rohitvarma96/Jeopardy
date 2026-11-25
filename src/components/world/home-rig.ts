import ember from '../../../assets/images/fighters/home/ember/atlas.json';
import frost from '../../../assets/images/fighters/home/frost/atlas.json';
import sylva from '../../../assets/images/fighters/home/sylva/atlas.json';
import titan from '../../../assets/images/fighters/home/titan/atlas.json';
import type { FighterId } from '../../game/types/fighter';

/**
 * Authored home rigs for the four Brawlers built by scripts/build-home-rigs.py. Every part is cut
 * from the approved painting, so the rest pose is the painting. Acting is small joint rotations,
 * eyelids, prop motion and light: amplitudes the painted pixels can carry without new drawings.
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
  face: Face; headTurn: number; arm: number; armLift: number;
  propX: number; propY: number; propScale: number; propSpin: number; cloth: number; glow: number; burst: number;
};
type Track = Exclude<keyof HomeRigPose, 'face'>;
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
  clips: Record<'idle' | 'arrival' | 'acknowledge' | 'signature' | 'ready', ClipKeys>;
};

const TAU = Math.PI * 2;
export const HOME_RIG_COMMON = { idle: 7200, arrival: 950, acknowledge: 540, recover: 440, ready: 630 } as const;

/** Arrival, quiet idle, acknowledgement and ready share one grammar; each Brawler supplies its own weight. */
function standard({ lean, sway, bob, glow, blinkAt, cloth = 0, readyArm, readyLift = 0, spin = 0 }: {
  lean: 1 | -1; sway: number; bob: number; glow: number; blinkAt: number; cloth?: number; readyArm: number;
  readyLift?: number; spin?: number;
}) {
  const g = glow;
  return {
    idle: {
      ms: HOME_RIG_COMMON.idle,
      face: [[0, 'neutral'], [blinkAt, 'blink'], [blinkAt + 90, 'neutral']],
      headTurn: [[0, 0], [2400, .006 * lean], [5200, -.004 * lean], [7200, 0]],
      arm: [[0, 0], [1900, -sway], [4600, sway * .5], [7200, 0]],
      propY: [[0, 0], [1800, -bob], [3600, 0], [5400, -bob * .6], [7200, 0]],
      propSpin: [[0, 0], [3600, spin], [7200, 0]],
      cloth: [[0, 0], [2100, cloth], [4700, -cloth * .6], [7200, 0]],
      glow: [[0, g], [1800, g + .14], [3600, g], [5400, g + .1], [7200, g]],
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
    },
    acknowledge: {
      ms: HOME_RIG_COMMON.acknowledge,
      face: [[0, 'neutral'], [85, 'blink'], [165, 'neutral']],
      headTurn: [[0, 0], [200, -.018 * lean], [540, 0]],
      arm: [[0, 0], [220, -sway * 1.5], [540, 0]],
      propY: [[0, 0], [200, -2], [540, 0]],
      glow: [[0, g], [200, .8], [540, g]],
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
    },
  } as const;
}

const rest = (glow: number): HomeRigPose => ({
  face: 'neutral', headTurn: 0, arm: 0, armLift: 0, propX: 0, propY: 0, propScale: 1, propSpin: 0, cloth: 0, glow, burst: 0,
});

export const HOME_RIG_SPECS: Record<HomeRigFighter, HomeRigSpec> = {
  sylva: {
    signature: 'Field Read', caption: 'Field read.', prop: 'scanner', icon: 'science', prepare: 520, rest: rest(.35),
    fx: { color: '#9BF06B', core: '#E9FFD0', glows: [{ x: 218, y: 80, r: 26 }],
      burst: { kind: 'ring', x: 207, y: 104, from: 6, to: 36, squash: .32, attach: 'prop' } },
    clips: {
      ...standard({ lean: 1, sway: .008, bob: 1.6, glow: .35, blinkAt: 2900, readyArm: -.04, spin: .05 }),
      // Eyes drop to the scanner, the reading arm lifts it, the leaf brightens and sways while a
      // scan ring rises, then she looks back up and lowers it.
      signature: {
        ms: 2280,
        face: [[0, 'neutral'], [150, 'narrow'], [1500, 'neutral'], [1580, 'blink'], [1660, 'neutral']],
        headTurn: [[0, 0], [150, .004], [520, .028], [1300, .028], [1500, -.008], [1900, 0], [2280, 0]],
        arm: [[0, 0], [180, .015], [520, -.07], [1300, -.07], [1700, -.02], [2280, 0]],
        propY: [[0, 0], [520, -3], [900, -5], [1300, -5], [1700, -1], [2280, 0]],
        propScale: [[0, 1], [520, 1.02], [900, 1.08], [1300, 1.08], [1700, 1], [2280, 1]],
        propSpin: [[0, 0], [520, 0], [900, .12], [1150, -.1], [1300, .04], [1700, 0], [2280, 0]],
        glow: [[0, .35], [520, .6], [900, 1.2], [1300, 1], [1700, .5], [2280, .35]],
        burst: [[0, 0], [860, 0], [1500, 1], [1501, 0], [2280, 0]],
      },
    },
  },
  titan: {
    signature: 'Seat the Weight', caption: 'Seat the weight.', prop: 'shield', icon: 'mind-shield', prepare: 700, rest: rest(.2),
    fx: { color: '#FFC860', core: '#FFF2C4', glows: [{ x: 30, y: 282, w: 9, h: 52 }, { x: 58, y: 328, w: 16, h: 36 }],
      burst: { kind: 'ground', x: 40, y: 372, from: 8, to: 46, squash: .2, attach: 'stage' } },
    clips: {
      ...standard({ lean: -1, sway: .004, bob: 0, glow: .2, blinkAt: 3300, readyArm: -.012, readyLift: -2.5 }),
      // A dip, then the grip lifts the shield; the weight drops and seats with a ground ripple,
      // and he settles into eye contact.
      signature: {
        ms: 2600,
        face: [[0, 'neutral'], [160, 'narrow'], [1450, 'neutral'], [1530, 'blink'], [1610, 'neutral']],
        headTurn: [[0, 0], [160, -.006], [700, -.024], [1150, -.024], [1350, -.03], [1600, .008], [2000, 0], [2600, 0]],
        armLift: [[0, 0], [200, 1], [700, -4], [1100, -4.5], [1250, .6], [1450, 0], [2600, 0]],
        arm: [[0, 0], [700, -.015], [1100, -.015], [1300, .01], [1700, 0], [2600, 0]],
        propSpin: [[0, 0], [700, -.025], [1100, -.03], [1260, .02], [1500, -.006], [1900, 0], [2600, 0]],
        glow: [[0, .2], [700, .7], [1100, 1], [1260, 1.4], [1700, .6], [2600, .2]],
        burst: [[0, 0], [1240, 0], [1800, 1], [1801, 0], [2600, 0]],
      },
    },
  },
  ember: {
    signature: 'Pulse Arc', caption: 'Pulse arc.', prop: 'pulse', icon: 'double-damage', prepare: 600, rest: rest(.4),
    spinPivot: { x: 246, y: 104 },
    fx: { color: '#FFA24A', core: '#FFF0C8', glows: [{ x: 246, y: 104, r: 22 }],
      burst: { kind: 'spark', x: 246, y: 104, from: 8, to: 40, squash: 1, attach: 'prop' } },
    clips: {
      ...standard({ lean: 1, sway: .007, bob: 2, glow: .4, blinkAt: 2700, cloth: .012, readyArm: -.035 }),
      // She compresses the pulse, tosses it in an arc her eyes follow, catches it with a flare,
      // and her coat tails settle last.
      signature: {
        ms: 2520,
        face: [[0, 'neutral'], [150, 'narrow'], [1450, 'neutral'], [1520, 'blink'], [1600, 'neutral']],
        headTurn: [[0, 0], [150, .006], [600, .022], [1000, .03], [1400, .02], [1600, -.008], [2000, 0], [2520, 0]],
        arm: [[0, 0], [150, .012], [600, -.05], [1400, -.05], [1550, -.02], [2000, 0], [2520, 0]],
        propX: [[0, 0], [600, 0], [1000, -18], [1400, 0], [2520, 0]],
        propY: [[0, 0], [600, 2], [1000, -46], [1400, 0], [1500, 1.5], [1700, 0], [2520, 0]],
        propScale: [[0, 1], [600, .78], [1000, 1.06], [1400, .9], [1500, 1.08], [1750, 1], [2520, 1]],
        propSpin: [[0, 0], [600, 0], [1400, TAU], [2520, TAU]],
        glow: [[0, .4], [600, 1.3], [1000, .9], [1400, 1], [1500, 1.5], [1800, .6], [2520, .4]],
        burst: [[0, 0], [1440, 0], [2000, 1], [2001, 0], [2520, 0]],
        cloth: [[0, 0], [700, .01], [1100, -.03], [1500, .04], [1900, -.02], [2300, .006], [2520, 0]],
      },
    },
  },
  frost: {
    signature: 'Data Sweep', caption: 'Data sweep.', prop: 'hologram', icon: 'technology', prepare: 480, rest: rest(.35),
    fx: { color: '#7FE3FF', core: '#E6FBFF', glows: [{ x: 232, y: 106, r: 28 }],
      burst: { kind: 'ring', x: 230, y: 112, from: 14, to: 52, squash: .3, attach: 'prop' } },
    clips: {
      ...standard({ lean: 1, sway: .006, bob: 1.4, glow: .35, blinkAt: 3100, readyArm: -.03, spin: .08 }),
      // The wrist squares, the hologram lifts and sweeps side to side under a widening ring,
      // folds small, and he returns to measured eye contact.
      signature: {
        ms: 2310,
        face: [[0, 'neutral'], [160, 'narrow'], [1500, 'neutral'], [1570, 'blink'], [1650, 'neutral']],
        headTurn: [[0, 0], [160, .005], [480, .02], [1400, .02], [1500, -.006], [1900, 0], [2310, 0]],
        arm: [[0, 0], [160, .01], [480, -.045], [1400, -.045], [1700, -.01], [2310, 0]],
        propY: [[0, 0], [480, -3], [1400, -4], [1700, 0], [2310, 0]],
        propSpin: [[0, 0], [480, 0], [800, .2], [1150, -.26], [1400, .06], [1600, 0], [2310, 0]],
        propScale: [[0, 1], [480, 1.03], [1400, 1.07], [1550, .88], [1750, 1.02], [2310, 1]],
        glow: [[0, .35], [480, .8], [900, 1.2], [1400, 1.1], [1550, .5], [1800, .7], [2310, .35]],
        burst: [[0, 0], [700, 0], [1400, 1], [1401, 0], [2310, 0]],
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

function sample(keys: ClipKeys, time: number, base: HomeRigPose): HomeRigPose {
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
    face, headTurn: v('headTurn'), arm: v('arm'), armLift: v('armLift'), propX: v('propX'), propY: v('propY'),
    // A whole turn is the same drawing: wrap so every clip ends on the exact rest numbers.
    propScale: v('propScale'), propSpin: spin - Math.round(spin / TAU) * TAU,
    cloth: v('cloth'), glow: v('glow'), burst: v('burst'),
  };
}

/** Deterministic timestamp -> pose. `from` is where a cancelled focus hold left the rig. */
export function homeRigPose(fighter: HomeRigFighter, clip: HomeRigClip, time: number, from?: number): HomeRigPose {
  'worklet';
  const spec = HOME_RIG_SPECS[fighter];
  if (clip === 'focus') return sample(spec.clips.signature, Math.min(time, spec.prepare), spec.rest);
  if (clip === 'recover') {
    const start = sample(spec.clips.signature, Math.min(from ?? spec.prepare, spec.prepare), spec.rest);
    const p = Math.max(0, Math.min(1, time / HOME_RIG_COMMON.recover)), e = p * p * (3 - 2 * p);
    if (p >= 1) return spec.rest;
    const mix = (a: number, b: number) => a + (b - a) * e;
    const r = spec.rest;
    return {
      face: p < .5 ? start.face : r.face, headTurn: mix(start.headTurn, r.headTurn), arm: mix(start.arm, r.arm),
      armLift: mix(start.armLift, r.armLift), propX: mix(start.propX, r.propX), propY: mix(start.propY, r.propY),
      propScale: mix(start.propScale, r.propScale), propSpin: mix(start.propSpin, r.propSpin), cloth: mix(start.cloth, r.cloth),
      glow: mix(start.glow, r.glow), burst: 0,
    };
  }
  return sample(spec.clips[clip], time, spec.rest);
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

/** Each layer's stage-space transform. The base and feet never move; the prop rides the arm. */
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

export type HomeRigLayer = keyof ReturnType<typeof homeRigTransforms>;

/** Atlas source rects and stage-space RSXform terms, in paint order. */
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
