import type { FighterId } from '../../../game/types/fighter';
import type { HumanJoint } from './human-rig';
import { paintedAnchor, paintedPoint, turned, type PaintedMesh } from './painted-mesh';

type Point = { x: number; y: number };
type Bone = PaintedMesh['bones'][number];
type Transform = { a: number; b: number; c: number; d: number; x: number; y: number };
type Skeleton = Record<HumanJoint, Transform>;

export type MeleePose = {
  weight: number; drop: number; twist: number; guard: number; drive: number; extend: number;
  stride: number; lift: number; rearStride: number; rearLift: number; knee: number; snap: number;
};
export type StrikeFrame = {
  melee?: MeleePose; body: { travel: number }; swing: number; elbowTurn: number; pose: PaintedMesh['rest'];
};

// Grid boundaries in the six 24 x 48 paintings. The cuff includes the hand
// and any floating emblem. Keep scarves and the case clear of the limb cuts.
const CUT = {
  arcane: { shoulder: 14, top: 9, elbow: 16, palm: 17, waist: 20 },
  shadow: { shoulder: 13, top: 9, elbow: 15, palm: 24, waist: 19 },
  sylva:  { shoulder: 15, top: 10, elbow: 15, palm: 17, waist: 20 },
  titan:  { shoulder: 17, top: 8, elbow: 17, palm: 24, waist: 21 },
  ember:  { shoulder: 14, top: 9, elbow: 16, palm: 17, waist: 20 },
  frost:  { shoulder: 14, top: 9, elbow: 16, palm: 16, waist: 21 },
} as const;

type Vertex = { source: number; joint: HumanJoint; next: HumanJoint; mix: number };
type StrikeMesh = { vertices: Vertex[]; textures: Point[]; indices: number[] };

/** Cut along existing cell edges. A small overlap behind each hinge keeps
 * the trousers and sleeves closed when the two bones turn away from each other.
 * Pack the layers in drawing order for one Skia draw. */
export function buildStrikeMesh(id: FighterId, mesh: PaintedMesh): StrikeMesh {
  const cut = CUT[id];
  const layers = {
    torso: [] as number[], backThigh: [] as number[], backShin: [] as number[],
    frontThigh: [] as number[], frontShin: [] as number[], frontArm: [] as number[], frontForearm: [] as number[],
  };
  type Layer = keyof typeof layers;
  const pivot = (joint: HumanJoint) => mesh.bones.find(bone => bone.joint === joint)!.pivot;
  // The coat tails hang past the knee. Let each one follow its thigh as
  // a single piece so the cuff of the trousers can fold beneath it.
  const coat = (lead: boolean, row: number, col: number) => {
    if (id === 'arcane') return lead && col >= 16 && row < 39;
    if (id === 'frost') return row < 36 && (lead ? col >= 14 : col < 5 || col >= 9);
    if (id === 'ember') return row < 34 && (lead ? col >= 17 : col >= 10);
    return false;
  };
  const classify = (indices: number[], lead: boolean) => {
    const knee = Math.round((pivot(lead ? 'frontShin' : 'backShin').y - 66) / 10);
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i], b = indices[i + 1], c = indices[i + 2];
      const row = Math.floor(Math.min(a, b, c) / 25), col = Math.min(a % 25, b % 25, c % 25);
      if (!lead) {
        if (id === 'shadow' && row === 15 && col >= 12 && col <= 13) {
          layers.frontArm.push(a, b, c);
          continue;
        }
        const sleeve = col >= cut.shoulder && row >= cut.top && row < cut.waist &&
          (id !== 'shadow' || col < (row < 12 ? 16 : 18) && row < 15) && (id !== 'titan' || row < 17);
        if ((row < cut.waist && col >= cut.palm) || (sleeve && row >= cut.elbow)) {
          layers.frontForearm.push(a, b, c);
          continue;
        }
        if (sleeve) {
          layers.frontArm.push(a, b, c);
          continue;
        }
        if (row < cut.waist || (id === 'shadow' && (col >= 18 || col < 4 && row < 26)) ||
            (id === 'titan' && col < 7 && row < 37) || (id === 'sylva' && col < 7 && row < 28)) {
          layers.torso.push(a, b, c);
          continue;
        }
      }
      if (row < cut.waist + 4 && col >= 7 && col < 16) layers.torso.push(a, b, c);
      const tail = coat(lead, row, col);
      if (tail || row < knee + 1) layers[lead ? 'frontThigh' : 'backThigh'].push(a, b, c);
      if (!tail && row >= knee - 1) layers[lead ? 'frontShin' : 'backShin'].push(a, b, c);
    }
  };
  classify(mesh.sleeve?.rest ?? mesh.body, false);
  classify(mesh.leg.indices.map(index => mesh.leg.vertices[index]), true);
  if (mesh.sleeve) layers.frontForearm.push(...mesh.sleeve.arm);
  const result: StrikeMesh = { vertices: [], textures: [], indices: [] };
  const vertex = (source: number, layer: Layer): Vertex => {
    const p = mesh.bind[source];
    const skin = (joint: HumanJoint, next = joint, t = 0) => ({ source, joint, next, mix: Math.min(1, Math.max(0, t)) });
    if (layer === 'torso') {
      const neck = pivot('head');
      const head = (neck.y + 28 - p.y - Math.max(0, Math.abs(p.x - neck.x) - 40) * .8) / 53;
      if (head > 0) return skin('torso', 'head', head);
      const back = Math.min((pivot('torso').x - p.x - 18) / 65, (p.y - neck.y - 26) / 75);
      return skin('torso', 'backArm', back);
    }
    if (layer === 'frontShin' || layer === 'backShin') {
      const boot = layer === 'frontShin' ? 'frontFoot' : 'backFoot';
      return skin(layer, boot, (p.y - pivot(boot).y + 46) / 46);
    }
    return skin(layer);
  };
  for (const layer of Object.keys(layers) as Layer[]) {
    const remap = new Map<number, number>();
    for (const source of layers[layer]) {
      if (!remap.has(source)) {
        remap.set(source, result.vertices.length);
        result.vertices.push(vertex(source, layer));
        result.textures.push(mesh.textures[source]);
      }
      result.indices.push(remap.get(source)!);
    }
  }
  return result;
}

function at(m: Transform, p: Point): Point {
  'worklet';
  return { x: m.a * p.x + m.c * p.y + m.x, y: m.b * p.x + m.d * p.y + m.y };
}

function between(a: Point, b: Point, t: number): Point {
  'worklet';
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

function heading(bone: Bone) {
  'worklet';
  return Math.atan2(bone.end.y - bone.pivot.y, bone.end.x - bone.pivot.x);
}

// Scale only along the bone, keeping a foreshortened sleeve or boot the same width.
function pivoted(bone: Bone, origin: Point, turn: number, stretch = 1): Transform {
  'worklet';
  const cos = Math.cos(turn), sin = Math.sin(turn);
  const angle = heading(bone), sx = Math.cos(angle) * (stretch - 1), sy = Math.sin(angle) * (stretch - 1);
  const dx = Math.cos(angle + turn), dy = Math.sin(angle + turn);
  const a = cos + dx * sx, b = sin + dy * sx, c = -sin + dx * sy, d = cos + dy * sy;
  return { a, b, c, d, x: origin.x - a * bone.pivot.x - c * bone.pivot.y, y: origin.y - b * bone.pivot.x - d * bone.pivot.y };
}

function toPoint(bone: Bone, from: Point, to: Point) {
  'worklet';
  const dx = to.x - from.x, dy = to.y - from.y;
  return pivoted(bone, from, Math.atan2(dy, dx) - heading(bone),
    Math.hypot(dx, dy) / Math.hypot(bone.end.x - bone.pivot.x, bone.end.y - bone.pivot.y));
}

/** Hold the boot in arena space. Let the knee take up the slack as the hips sink. */
function planted(thigh: Bone, shin: Bone, foot: Bone, hip: Point, travel: number, lift: number) {
  'worklet';
  const ankle = { x: foot.pivot.x - travel, y: foot.pivot.y - lift };
  const dx = ankle.x - hip.x, dy = ankle.y - hip.y, distance = Math.hypot(dx, dy);
  const upper = Math.hypot(thigh.end.x - thigh.pivot.x, thigh.end.y - thigh.pivot.y);
  const lower = Math.hypot(shin.end.x - shin.pivot.x, shin.end.y - shin.pivot.y);
  const t = upper / (upper + lower);
  const bend = Math.sqrt(Math.max(0, upper * upper - (distance * t) ** 2)) * .68 / distance;
  const knee = { x: hip.x + dx * t + dy * bend, y: hip.y + dy * t - dx * bend };
  return { thigh: toPoint(thigh, hip, knee), shin: toPoint(shin, knee, ankle), foot: pivoted(foot, ankle, 0) };
}

function blend(a: Transform, b: Transform, t: number): Transform {
  'worklet';
  if (t >= 1) return b;
  return {
    a: a.a + (b.a - a.a) * t, b: a.b + (b.b - a.b) * t, c: a.c + (b.c - a.c) * t,
    d: a.d + (b.d - a.d) * t, x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t,
  };
}

// Use the cuff seam as the elbow on the two lowered-arm paintings.
function strikeBones(mesh: PaintedMesh) {
  'worklet';
  const bones = {} as Record<HumanJoint, Bone>;
  for (const bone of mesh.bones) bones[bone.joint] = bone;
  if (mesh.sleeve) {
    const elbow = mesh.sleeve.elbow;
    const shoulder = bones.frontArm.pivot;
    bones.frontArm = { ...bones.frontArm, pivot: { x: shoulder.x - 10, y: shoulder.y - 10 }, end: elbow };
    bones.frontForearm = { ...bones.frontForearm, pivot: elbow };
  }
  return bones;
}

function skeleton(bones: Record<HumanJoint, Bone>, frame: StrikeFrame, pose: MeleePose, lowered: boolean): Skeleton {
  'worklet';
  const { twist, drop, guard, drive, extend, stride, lift, knee, snap } = pose;
  const down = (p: Point) => ({ x: p.x, y: p.y + drop });
  const torso = pivoted(bones.torso, down(bones.torso.pivot), twist);
  const head = pivoted(bones.head, at(torso, bones.head.pivot), .24 * twist);
  const backArm = pivoted(bones.backArm, at(torso, bones.backArm.pivot), twist * .7 + drive * .28 + knee * .16);

  const shoulder = at(torso, bones.frontArm.pivot);
  const upperTurn = (.08 - heading(bones.frontArm)) * drive + (lowered ? .22 : .28) * guard;
  const frontArm = pivoted(bones.frontArm, shoulder, upperTurn, 1 + drive * .22);
  const elbow = at(frontArm, bones.frontArm.end);
  const palmAngle = Math.atan2(bones.frontHand.end.y - bones.frontForearm.pivot.y, bones.frontHand.end.x - bones.frontForearm.pivot.x);
  const cuffTurn = lowered ? frame.elbowTurn : (-.11 - palmAngle) * extend - .5 * guard;
  const frontForearm = pivoted(bones.frontForearm, elbow, cuffTurn, 1 + .14 * extend - (lowered ? .2 : .08) * guard);

  const rear = planted(bones.backThigh, bones.backShin, bones.backFoot, down(bones.backThigh.pivot),
    frame.body.travel - pose.rearStride, pose.rearLift);
  const hip = down(bones.frontThigh.pivot);
  let lead = planted(bones.frontThigh, bones.frontShin, bones.frontFoot, hip, frame.body.travel - stride, lift);
  if (knee > 0) {
    hip.x -= 16 * knee;
    const thigh = pivoted(bones.frontThigh, hip, frame.swing);
    const shinAngle = (1.96 - heading(bones.frontShin)) * knee - 2.24 * snap;
    const shin = pivoted(bones.frontShin, at(thigh, bones.frontShin.pivot), shinAngle);
    const foot = pivoted(bones.frontFoot, at(shin, bones.frontFoot.pivot), shinAngle + snap * .28);
    const t = Math.min(1, knee * 3);
    lead = { thigh: blend(lead.thigh, thigh, t), shin: blend(lead.shin, shin, t), foot: blend(lead.foot, foot, t) };
  }
  return {
    torso, head, backArm, backForearm: backArm, backHand: backArm, frontArm, frontForearm, frontHand: frontForearm,
    backThigh: rear.thigh, backShin: rear.shin, backFoot: rear.foot,
    frontThigh: lead.thigh, frontShin: lead.shin, frontFoot: lead.foot,
  };
}

/** Use exactly the same joints for the trail, contact solver and drawn painting. */
export function strikeAnchor(mesh: PaintedMesh, frame: StrikeFrame, joint: HumanJoint, along: number): Point {
  'worklet';
  const pose = frame.melee!;
  const bones = strikeBones(mesh), bone = bones[joint];
  const animated = at(skeleton(bones, frame, pose, !!mesh.sleeve)[joint], between(bone.pivot, bone.end, along));
  return pose.weight === 1 ? animated : between(paintedAnchor(mesh, frame.pose, joint, along), animated, pose.weight);
}

export function strikeVertices(mesh: PaintedMesh, layers: StrikeMesh, frame: StrikeFrame, base: readonly Point[]): Point[] {
  'worklet';
  const pose = frame.melee;
  const joints = pose && skeleton(strikeBones(mesh), frame, pose, !!mesh.sleeve);
  const elbow = !pose && frame.elbowTurn && mesh.sleeve && paintedPoint(mesh, frame.pose, 'frontForearm', mesh.sleeve.elbow);
  return layers.vertices.map(({ source, joint, next, mix }) => {
    if (!pose || !joints) {
      return elbow && joint === 'frontForearm' ? turned(base[source], elbow, frame.elbowTurn) : base[source];
    }
    const p = mesh.bind[source];
    const a = at(joints[joint], p);
    const animated = mix ? between(a, at(joints[next], p), mix) : a;
    return pose.weight === 1 ? animated : between(base[source], animated, pose.weight);
  });
}
