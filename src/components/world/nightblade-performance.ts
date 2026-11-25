import art from '../../../assets/images/fighters/home/nightblade/atlas.json';

export const NIGHTBLADE_ART = art;
export type NightbladePart = keyof typeof art.parts;
type Head = Extract<NightbladePart, `head-${string}`>;
type BracerHand = Extract<NightbladePart, `bracerHand-${string}`>;
type CheckingHand = Extract<NightbladePart, `checkingHand-${string}`>;
type Tail = Extract<NightbladePart, `tail-${string}`>;
type Point = { x: number; y: number };
type Pose = {
  head: Head; glance: number; tail: Tail; drag: number;
  bracer: number; checking: number; checkingPalm: number;
  near: BracerHand; far: CheckingHand; glint: number;
};

export const NIGHTBLADE_DURATIONS = {
  arrival: 950, idle: 7200, acknowledge: 540, focus: 430, signature: 1980, recover: 440, ready: 630,
};
export type NightbladeClip = keyof typeof NIGHTBLADE_DURATIONS;
export const NIGHTBLADE_CLIPS: Record<NightbladeClip, string> = {
  arrival: 'Arrival', idle: 'Quiet idle', acknowledge: 'Acknowledge', focus: 'Wrist roll / hold',
  signature: 'Catch the Edge', recover: 'Cancel / recover', ready: 'Ready to deploy',
};
export const NIGHTBLADE_MARKERS = [
  { at: 150, label: 'Eyes down' }, { at: 430, label: 'Wrist roll' }, { at: 770, label: 'Thumb contact' },
  { at: 1150, label: 'Peel away' }, { at: 1500, label: 'Eye contact' }, { at: 1980, label: 'Rest' },
];
export const NIGHTBLADE_LAYERS = ['tail', 'base', 'head', 'wrap', 'bracerArm', 'shell', 'bracerHand', 'checkingArm', 'checkingHand'] as const;
export type NightbladeLayer = (typeof NIGHTBLADE_LAYERS)[number];
export const NIGHTBLADE_TURNS = [-.035, 0, .071] as const;
export const NIGHTBLADE_CONTACT = { start: 770, end: 1065, tolerance: 1 };

const REST: Pose = {
  head: 'head-neutral', glance: 0, tail: 'tail-rest', drag: 0, bracer: 0, checking: 0, checkingPalm: 0,
  near: 'bracerHand-rest', far: 'checkingHand-rest', glint: 0,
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

function signature(t: number): Pose {
  'worklet';
  if (t <= 0 || t >= 1980) return REST;
  const progress = track(t, [[0, 0], [180, 0], [430, .56], [770, 1], [1065, 1], [1150, .76], [1740, 0]]);
  return {
    head: t < 150 ? 'head-neutral' : t < 1120 ? 'head-down' : t < 1500 ? 'head-track' : t < 1790 ? 'head-glance' : 'head-neutral',
    glance: track(t, [[0, 0], [150, .012], [440, .071], [960, .071], [1260, .04], [1500, -.018], [1830, 0]]),
    tail: t < 360 ? 'tail-rest' : t < 1220 ? 'tail-drag' : t < 1810 ? 'tail-follow' : 'tail-rest',
    drag: track(t, [[0, 0], [260, 0], [530, .042], [1000, .026], [1530, -.016], [1980, 0]]),
    bracer: track(t, [[0, 0], [160, 0], [430, 1.03], [770, GRIP_ROLL], [1150, GRIP_ROLL], [1480, .55], [1840, 0]]),
    checking: GRIP_POSE.checking * progress,
    checkingPalm: GRIP_POSE.checkingPalm * progress,
    near: t < 280 ? 'bracerHand-rest' : t < 730 ? 'bracerHand-roll' : t < 1180 ? 'bracerHand-present'
      : t < 1740 ? 'bracerHand-soften' : 'bracerHand-rest',
    far: t < 300 ? 'checkingHand-rest' : t < 744 ? 'checkingHand-approach' : t <= 1065 ? 'checkingHand-contact'
      : t < 1690 ? 'checkingHand-peel' : 'checkingHand-rest',
    glint: .6 * track(t, [[770, 0], [865, 1], [1065, .08], [1150, 0]]),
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
    return { ...REST, head: t < 270 ? start.head : 'head-neutral', glance: start.glance * brace,
      bracer: start.bracer * brace, checking: start.checking * check, checkingPalm: start.checkingPalm * check,
      near: t < 125 || start.near === REST.near ? start.near : t < 317 ? 'bracerHand-soften' : REST.near,
      far: t < 80 || start.far === REST.far ? start.far : t < 260 ? 'checkingHand-peel' : REST.far,
      tail: t < 85 ? start.tail : start.tail !== 'tail-rest' && t < 370 ? 'tail-follow' : 'tail-rest', drag: start.drag * brace };
  }
  if (clip === 'acknowledge') return { ...REST, head: t >= 85 && t < 440 ? 'head-glance' : REST.head,
    glance: track(t, [[0, 0], [85, 0], [200, .032], [540, 0]]) };
  if (clip === 'idle') {
    const cycle = t / NIGHTBLADE_DURATIONS.idle * Math.PI * 2;
    const angle = Math.sin(cycle) * .015;
    if (t === NIGHTBLADE_DURATIONS.idle || t === 0) return REST;
    return { ...REST, head: t >= 2900 && t < 3000 ? 'head-blink' : REST.head,
      bracer: angle, checking: -angle, checkingPalm: -angle, drag: angle };
  }
  if (clip === 'ready') {
    const p = eased(t / NIGHTBLADE_DURATIONS.ready);
    return { ...REST, head: t >= 135 ? 'head-ready' : REST.head, glance: -.035 * p,
      bracer: .57 * p, checking: -.36 * p, checkingPalm: -.34 * p,
      near: t >= 220 ? 'bracerHand-ready' : REST.near, far: t >= 220 ? 'checkingHand-ready' : REST.far,
      tail: t < 180 ? 'tail-rest' : t < 510 ? 'tail-drag' : 'tail-follow', drag: track(t, [[0, 0], [390, .038], [630, .019]]) };
  }
  const p = 1 - eased(t / NIGHTBLADE_DURATIONS.arrival);
  if (!p) return REST;
  return { ...REST, head: t < 320 ? 'head-ready' : t < 690 ? 'head-glance' : REST.head, glance: -.025 * p,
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
