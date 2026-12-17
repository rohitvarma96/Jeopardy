import art from '../../../assets/images/fighters/home/nightblade/atlas.json';
import { RELAXED, blinkAt, easeIn, pulse, relax, type Expression } from './arena-expression';
import { SHOWCASE_IDLE_MS } from './showcase';

export const NIGHTBLADE_ART = art;
export type NightbladePart = keyof typeof art.parts;
type Head = Extract<NightbladePart, `head-${string}`>;
type BracerHand = Extract<NightbladePart, `bracerHand-${string}`>;
type CheckingHand = Extract<NightbladePart, `checkingHand-${string}`>;
type Tail = Extract<NightbladePart, `tail-${string}`>;
type Point = { x: number; y: number };
export type NightbladePose = {
  head: Head; expression: Expression; glance: number; tail: Tail; drag: number;
  bracer: number; checking: number; checkingPalm: number;
  near: BracerHand; far: CheckingHand; glint: number;
  /** Whole body about the feet (shear lean, hop, squash), the crescent glow, and the attack clock (-1 when idle). */
  lean: number; lift: number; squash: number; pulse: number; attack: number;
};
type Pose = NightbladePose;

export const NIGHTBLADE_DURATIONS = {
  arrival: 950, idle: SHOWCASE_IDLE_MS, acknowledge: 540, focus: 430, signature: 2700, recover: 440, ready: 630,
};
export type NightbladeClip = keyof typeof NIGHTBLADE_DURATIONS;
export const NIGHTBLADE_CLIPS: Record<NightbladeClip, string> = {
  arrival: 'Arrival', idle: 'Breathing idle', acknowledge: 'Acknowledge', focus: 'Wrist roll / hold',
  signature: 'Crescent Storm', recover: 'Cancel / recover', ready: 'Ready to deploy',
};
export const NIGHTBLADE_MARKERS = [
  { at: 150, label: 'Eyes down' }, { at: 430, label: 'Wrist roll' }, { at: 770, label: 'Thumb ignites the edge' },
  { at: 1150, label: 'Flick to the sky' }, { at: 1450, label: 'Blades rain on the opponent' }, { at: 1550, label: 'Eye contact' },
  { at: 2150, label: 'Final crescent' }, { at: 2700, label: 'Rest' },
];
/** When the storm's blades start falling, and when the final crescent drops. */
export const NIGHTBLADE_STORM = { summon: 1270, rain: 1450, finale: 2150 } as const;
export const NIGHTBLADE_LAYERS = ['tail', 'base', 'head', 'wrap', 'bracerArm', 'shell', 'bracerHand', 'checkingArm', 'checkingHand'] as const;
export type NightbladeLayer = (typeof NIGHTBLADE_LAYERS)[number];
export const NIGHTBLADE_TURNS = [-.035, 0, .071] as const;
export const NIGHTBLADE_CONTACT = { start: 770, end: 1065, tolerance: 1 };
/** The slash: the ignited forearm swings from the across-chest roll back down to its socket. */
export const NIGHTBLADE_SLASH = { start: 1150, end: 1290 } as const;
/** Painted crescent centres: the bracer shell's and the checking forearm's. */
export const NIGHTBLADE_CRESCENTS = { bracer: { x: 172, y: 180 }, checking: { x: 25, y: 182 } } as const;

const REST: Pose = {
  head: 'head-neutral', expression: RELAXED, glance: 0, tail: 'tail-rest', drag: 0, bracer: 0, checking: 0, checkingPalm: 0,
  near: 'bracerHand-rest', far: 'checkingHand-rest', glint: 0, lean: 0, lift: 0, squash: 0, pulse: 0, attack: -1,
};
const { joints } = art;

export function projectJoint(point: Point, pivot: Point, origin: Point, angle: number): Point {
  'worklet';
  const x = point.x - pivot.x, y = point.y - pivot.y, c = Math.cos(angle), s = Math.sin(angle);
  return { x: origin.x + x * c - y * s, y: origin.y + x * s + y * c };
}

function grip(roll: number) {
  // Two rigid links meet the hardware: elbow to cuff, then cuff to thumb pad.
  const target = projectJoint(joints.bracerContact, joints.bracerElbow, joints.bracerElbow, roll);
  const elbow = joints.checkingElbow, wrist = joints.checkingWrist, thumb = joints.thumbPad;
  const dx = target.x - elbow.x, dy = target.y - elbow.y;
  const len = Math.hypot(dx, dy), a = Math.hypot(wrist.x - elbow.x, wrist.y - elbow.y), b = Math.hypot(thumb.x - wrist.x, thumb.y - wrist.y);
  if (len > a + b || len < Math.abs(a - b)) throw new Error('Nightblade contact pose is outside the checking hand reach.');
  const along = (a * a - b * b + len * len) / (2 * len), down = Math.sqrt(Math.max(0, a * a - along * along));
  const x = elbow.x + (dx * along - dy * down) / len, y = elbow.y + (dy * along + dx * down) / len;
  return {
    checking: Math.atan2(y - elbow.y, x - elbow.x) - Math.atan2(wrist.y - elbow.y, wrist.x - elbow.x),
    checkingPalm: Math.atan2(target.y - y, target.x - x) - Math.atan2(thumb.y - wrist.y, thumb.x - wrist.x),
  };
}

const GRIP_ROLL = 1.67;
const GRIP_POSE = grip(GRIP_ROLL);

function eased(t: number) {
  'worklet';
  const p = Math.max(0, Math.min(1, t));
  return p * p * (3 - 2 * p);
}

function track(t: number, keys: readonly (readonly [number, number])[]) {
  'worklet';
  for (let i = 1; i < keys.length; i++) {
    const [at, value] = keys[i];
    if (t <= at) {
      const [previous, start] = keys[i - 1];
      return start + (value - start) * eased((t - previous) / (at - previous));
    }
  }
  return keys[keys.length - 1][1];
}

/**
 * Crescent Storm. She rolls the wrist and checks the crescent; her thumb ignites a blade of light
 * along the bracer; the forearm whips down and flicks the light into the sky, and crescent blades
 * rain down onto the opponent on her right, ending in one giant crescent.
 */
function signature(t: number): Pose {
  'worklet';
  if (t <= 0 || t >= NIGHTBLADE_DURATIONS.signature) return REST;
  const progress = track(t, [[0, 0], [180, 0], [430, .56], [770, 1], [1065, 1], [1150, .76], [1320, .18], [1520, 0]]);
  return {
    expression: {
      blink: blinkAt(t, 1820), focus: pulse(t, 70, 300, 1090, 1380),
      gaze: pulse(t, 80, 240, 1050, 1300) - pulse(t, 1050, 1320, 1540, 1850),
      nod: pulse(t, 150, 500, 960, 1300) - .36 * pulse(t, 1130, 1350, 1520, 1980),
    },
    head: t < 150 ? 'head-neutral' : t < 1120 ? 'head-down' : t < 1550 ? 'head-track' : t < 1850 ? 'head-glance' : 'head-neutral',
    glance: track(t, [[0, 0], [150, .012], [440, .071], [960, .071], [1150, .05], [1300, -.02], [1600, -.018], [1950, 0]]),
    tail: t < 360 ? 'tail-rest' : t < 1250 ? 'tail-drag' : t < 1900 ? 'tail-follow' : 'tail-rest',
    drag: track(t, [[0, 0], [260, 0], [530, .042], [1000, .026], [1150, .03], [1300, -.055], [1650, .02], [2000, -.008], [2350, .02], [2700, 0]]),
    bracer: track(t, [[0, 0], [160, 0], [430, 1.03], [770, GRIP_ROLL], [NIGHTBLADE_SLASH.start, GRIP_ROLL],
      [NIGHTBLADE_SLASH.end, .1], [1420, .03], [1650, 0]]),
    checking: GRIP_POSE.checking * progress,
    checkingPalm: GRIP_POSE.checkingPalm * progress,
    near: t < 280 ? 'bracerHand-rest' : t < 730 ? 'bracerHand-roll' : t < 1180 ? 'bracerHand-present'
      : t < 1600 ? 'bracerHand-soften' : 'bracerHand-rest',
    far: t < 300 ? 'checkingHand-rest' : t < 744 ? 'checkingHand-approach' : t <= 1065 ? 'checkingHand-contact'
      : t < 1450 ? 'checkingHand-peel' : 'checkingHand-rest',
    glint: .6 * track(t, [[770, 0], [865, 1], [1065, .08], [1150, 0]]),
    lean: track(t, [[0, 0], [700, -.004], [1150, -.008], [1290, .02], [1550, .006], [2150, .01], [2350, -.004], [2700, 0]]),
    lift: 0,
    squash: track(t, [[0, 0], [1100, .012], [1250, -.01], [1320, .016], [1500, 0], [2150, 0], [2350, .01], [2500, 0], [2700, 0]]),
    pulse: track(t, [[0, 0], [770, 1], [1290, 1], [1700, .7], [2350, .9], [2700, 0]]),
    attack: t,
  };
}

export function nightbladePose(clip: NightbladeClip, time: number, from = 430): Pose {
  'worklet';
  const t = Math.max(0, Math.min(time, NIGHTBLADE_DURATIONS[clip]));
  if (clip === 'signature' || clip === 'focus') return signature(t);
  if (clip === 'recover') {
    if (t === 0) return signature(Math.min(430, from));
    if (t === NIGHTBLADE_DURATIONS.recover) return REST;
    const start = signature(Math.min(430, from));
    const brace = 1 - eased(t / 440), check = 1 - eased(t / 310);
    return { ...REST, expression: relax(start.expression, 1 - brace),
      head: t < 270 ? start.head : 'head-neutral', glance: start.glance * brace,
      bracer: start.bracer * brace, checking: start.checking * check, checkingPalm: start.checkingPalm * check,
      near: t < 125 || start.near === REST.near ? start.near : t < 317 ? 'bracerHand-soften' : REST.near,
      far: t < 80 || start.far === REST.far ? start.far : t < 260 ? 'checkingHand-peel' : REST.far,
      tail: t < 85 ? start.tail : start.tail !== 'tail-rest' && t < 370 ? 'tail-follow' : 'tail-rest', drag: start.drag * brace };
  }
  if (clip === 'acknowledge' && t === NIGHTBLADE_DURATIONS.acknowledge) return REST;
  if (clip === 'acknowledge') return { ...REST, head: t >= 85 && t < 440 ? 'head-glance' : REST.head,
    expression: { blink: blinkAt(t, 120), focus: 0, gaze: -pulse(t, 30, 165, 350, 520), nod: .67 * pulse(t, 45, 210, 215, 540) },
    glance: track(t, [[0, 0], [85, 0], [200, .032], [540, 0]]),
    lean: track(t, [[0, 0], [200, -.008], [540, 0]]), squash: track(t, [[0, 0], [120, .01], [300, -.004], [540, 0]]) };
  if (clip === 'idle') {
    if (t === NIGHTBLADE_DURATIONS.idle || t === 0) return REST;
    // One breath: the scarf catches the air, the arms sway and both crescents brighten.
    const cycle = t / NIGHTBLADE_DURATIONS.idle * Math.PI * 2, s = Math.sin(cycle), breath = (1 - Math.cos(cycle)) / 2;
    return { ...REST, head: t >= 1900 && t < 2000 ? 'head-blink' : REST.head,
      expression: { blink: blinkAt(t, 1950), focus: 0, gaze: -.6 * breath, nod: .24 * pulse(t, 1800, 2020, 2050, 2370) },
      glance: .02 * s, bracer: .03 * s, checking: -.03 * s, checkingPalm: -.03 * s, drag: .045 * s,
      tail: s > .55 ? 'tail-drag' : s < -.55 ? 'tail-follow' : 'tail-rest',
      lean: .005 * s, squash: -.008 * breath, pulse: breath };
  }
  if (clip === 'ready') {
    const p = eased(t / NIGHTBLADE_DURATIONS.ready);
    return { ...REST, head: t >= 135 ? 'head-ready' : REST.head, glance: -.035 * p,
      expression: { ...RELAXED, gaze: easeIn(t, 40, 270), focus: p, nod: -.4 * p },
      bracer: .57 * p, checking: -.36 * p, checkingPalm: -.34 * p,
      near: t >= 220 ? 'bracerHand-ready' : REST.near, far: t >= 220 ? 'checkingHand-ready' : REST.far,
      tail: t < 180 ? 'tail-rest' : t < 510 ? 'tail-drag' : 'tail-follow', drag: track(t, [[0, 0], [390, .038], [630, .019]]) };
  }
  const p = 1 - eased(t / NIGHTBLADE_DURATIONS.arrival);
  if (!p) return REST;
  return { ...REST, head: t < 320 ? 'head-ready' : t < 690 ? 'head-glance' : REST.head, glance: -.025 * p,
    expression: { blink: blinkAt(t, 335), gaze: p - pulse(t, 220, 440, 530, 850), focus: p, nod: -.4 * p },
    bracer: .44 * p, checking: -.28 * p, checkingPalm: -.28 * p,
    near: t < 370 ? 'bracerHand-roll' : t < 700 ? 'bracerHand-soften' : REST.near,
    tail: t < 510 ? 'tail-drag' : t < 850 ? 'tail-follow' : REST.tail, drag: .038 * p };
}

export function nightbladeLayer(layer: NightbladeLayer, pose: Pose) {
  'worklet';
  if (layer === 'head') return { part: pose.head, pivot: joints.neck, origin: joints.neck, angle: pose.glance };
  if (layer === 'tail') return { part: pose.tail, pivot: joints.scarf, origin: joints.scarf, angle: pose.drag };
  if (layer === 'bracerArm' || layer === 'shell') {
    return { part: layer, pivot: joints.bracerElbow, origin: joints.bracerElbow, angle: pose.bracer };
  }
  if (layer === 'checkingArm') return { part: layer, pivot: joints.checkingElbow, origin: joints.checkingElbow, angle: pose.checking };
  if (layer === 'bracerHand') return { part: pose.near, pivot: joints.bracerWrist,
    origin: projectJoint(joints.bracerWrist, joints.bracerElbow, joints.bracerElbow, pose.bracer), angle: pose.bracer };
  if (layer === 'checkingHand') return { part: pose.far, pivot: joints.checkingWrist,
    origin: projectJoint(joints.checkingWrist, joints.checkingElbow, joints.checkingElbow, pose.checking), angle: pose.checkingPalm };
  const pivot = { x: 0, y: 0 };
  return { part: layer, pivot, origin: pivot, angle: 0 };
}

export function nightbladeContact(pose: Pose) {
  'worklet';
  const shell = nightbladeLayer('shell', pose), hand = nightbladeLayer('checkingHand', pose);
  return { housing: projectJoint(joints.bracerContact, shell.pivot, shell.origin, shell.angle),
    thumb: projectJoint(joints.thumbPad, hand.pivot, hand.origin, hand.angle) };
}

export function nightbladeSprite(layer: NightbladeLayer, pose: Pose, layout = { scale: 1, left: 0, top: 0 }) {
  'worklet';
  const { part, pivot, origin, angle } = nightbladeLayer(layer, pose);
  const { rect, position } = art.parts[part];
  const { x, y } = projectJoint(position, pivot, origin, angle);
  return { rect, x: layout.left + x * layout.scale, y: layout.top + y * layout.scale,
    angle, scale: layout.scale / art.pixelRatio };
}

export function nightbladeLayout(width: number, height: number) {
  'worklet';
  const artHeight = Math.max(1, Math.min(height - 4, width * 1.65));
  const scale = Math.min(artHeight / art.stage.height, width / art.stage.width);
  return { scale, left: (width - art.stage.width * scale) / 2, top: height - art.stage.height * scale };
}

export type NightbladeInput = 'tap' | 'body' | 'hold' | 'release' | 'cancel' | 'park';
export function nightbladeInput(clip: NightbladeClip, elapsed: number, input: NightbladeInput) {
  const focus = NIGHTBLADE_DURATIONS.focus;
  if (input === 'park') return { clip: 'idle' as const, offset: 0, from: focus, play: false };
  if (input === 'release' || input === 'cancel') {
    if (clip !== 'focus') return null;
    return input === 'release' && elapsed >= focus
      ? { clip: 'signature' as const, offset: focus, from: focus, play: true }
      : { clip: 'recover' as const, offset: 0, from: Math.min(elapsed, focus), play: true };
  }
  if (clip === 'ready') return null;
  if (clip === 'focus' || (clip !== 'idle' && elapsed < NIGHTBLADE_DURATIONS[clip])) return null;
  const next = input === 'hold' ? 'focus' : input === 'body' ? 'acknowledge' : 'signature';
  return { clip: next, offset: 0, from: focus, play: true } as const;
}
