import { Picture, createPicture, Skia, type SkCanvas } from '@shopify/react-native-skia';
import { useMemo } from 'react';
import { useDerivedValue, type SharedValue } from 'react-native-reanimated';

import { SIDES, type Side } from '../../game/battle/types';
import type { FighterId } from '../../game/types/fighter';
import type { HumanJoint } from '../fighters/combat/human-rig';
import { PAINTED_ANATOMY, paintedAnchor, paintedPoint, type PaintedMesh } from '../fighters/combat/painted-mesh';
import { drawBattleSignature, drawFizzle, drawMeleeFx, FIZZLE_FX_MS, shieldBreak, type AttackStage } from '../world/attack-fx';
import { brawlerPropPoint } from '../world/LobbyPaint';
import { bodyPoint, FEET, limbTip, stageFrame, strikeLimb, type StageContext } from './choreography';
import type { CombatCue } from './combatFeedback';
import type { StageGeometry } from './combatGeometry';
import { actorPosition } from './combatGeometry';
import { drawArenaResponse } from './arena-fx';
import { KO_END_MS } from './signature-motion';
import type { StageCommand } from './moves';

type Point = { x: number; y: number };

/** One side as the effects see it: who, what it does, and where it and its rival stand. */
export type FxSide = {
  fighterId: FighterId; commands: StageCommand[]; context: StageContext; mesh: PaintedMesh;
  /** The held prop (or the front hand): its joint and its centre in the painting. */
  prop: { joint: HumanJoint; point: Point };
  position: ReturnType<typeof actorPosition>;
  /** The rival, in this side's rig space. */
  rival: { x: number; chest: number; head: number };
  /** The top of the arena in this side's rig space. */
  top: number;
};
type FxCue = CombatCue & { targetPoint: Point; trail: Point[] };
export type FxScene = { sides: Record<Side, FxSide>; cues: FxCue[]; preview: boolean };

// Sample the sweep once per exchange, instead of solving both the skeleton and the painted
// joint for every trail segment on every display frame. The last sample is exact contact.
const SAMPLE_MS = 10;
export function prepareEffect(side: FxSide, cue: CombatCue): FxCue {
  const trail: Point[] = [];
  if (cue.move === 'punch' || cue.move === 'kick') {
    const limb = strikeLimb(cue.move);
    for (let t = cue.contactMs - 150; t <= cue.contactMs; t += SAMPLE_MS) {
      const frame = stageFrame(side.fighterId, side.commands, t, 0, side.context, true);
      trail.push(limbTip(side.mesh, frame, limb));
    }
  }
  const targetPoint = trail[trail.length - 1] ?? { x: side.rival.x - (cue.blocked ? 40 : 0), y: side.rival.chest };
  return { ...cue, trail, targetPoint };
}

function trailPoint(trail: Point[], beforeContact: number) {
  'worklet';
  const index = Math.max(0, Math.min(trail.length - 1, trail.length - 1 - beforeContact / SAMPLE_MS));
  const start = Math.floor(index), amount = index - start;
  const a = trail[start], b = trail[start + 1] ?? a;
  return { x: a.x + (b.x - a.x) * amount, y: a.y + (b.y - a.y) * amount };
}

/** Where each Brawler's prop sits in its painting: the attachment's centre, or the front hand. */
export function propOf(fighterId: FighterId): FxSide['prop'] {
  return { joint: PAINTED_ANATOMY[fighterId].attachment?.joint ?? 'frontHand', point: brawlerPropPoint(fighterId) };
}

/** The rival's standing chest and crown, `distance` rig units away in this side's space. */
export function rivalMarks(rival: PaintedMesh, distance: number) {
  const chest = paintedAnchor(rival, rival.rest, 'torso', .55), crown = paintedAnchor(rival, rival.rest, 'head', 1);
  return { x: FEET.x + distance, chest: chest.y, head: crown.y };
}

/** Where `cue`'s attacker draws its attack, `ms` into its move: emitter, feet, floor and rival. */
function attackStage(side: FxSide, cue: CombatCue, ms: number): AttackStage {
  'worklet';
  const frameAt = (at: number) => stageFrame(side.fighterId, side.commands, cue.delayMs + at, 0, side.context, true);
  return {
    emitter: (at: number) => {
      const frame = frameAt(at);
      const origin = side.mesh.sleeve && side.prop.joint === 'frontHand'
        ? limbTip(side.mesh, frame, 'frontHand')
        : bodyPoint(frame.body, paintedPoint(side.mesh, frame.pose, side.prop.joint, side.prop.point));
      return { at: origin, angle: frame.body.tilt - .12, scale: 1 };
    },
    feet: bodyPoint(frameAt(ms).body, FEET), floor: FEET.y - 3,
    opponent: { x: side.rival.x, floor: FEET.y, chest: side.rival.chest, head: side.rival.head, top: side.top },
  };
}

function activeEffect(cue: FxCue, t: number, behind: boolean) {
  'worklet';
  const end = behind && cue.finishing ? cue.contactMs + KO_END_MS : cue.fxEndMs;
  return t >= cue.delayMs && t <= end;
}

/** Whether anything is drawn at `t`: a cue's effects, or a fizzle's sputter. */
function fxBusy(scene: FxScene, t: number, behind: boolean) {
  'worklet';
  for (const cue of scene.cues) {
    if (activeEffect(cue, t, behind)) return true;
  }
  if (behind) return false;
  for (const side of SIDES) {
    for (const command of scene.sides[side].commands) {
      if (command.action === 'fizzle' && t >= command.atMs && t <= command.atMs + FIZZLE_FX_MS) return true;
    }
  }
  return false;
}

function drawFizzles(canvas: SkCanvas, scene: FxScene, t: number) {
  'worklet';
  for (const name of SIDES) {
    const side = scene.sides[name];
    for (const command of side.commands) {
      if (command.action !== 'fizzle' || t < command.atMs || t > command.atMs + FIZZLE_FX_MS) continue;
      const frame = stageFrame(side.fighterId, side.commands, t, 0, side.context, true);
      const prop = bodyPoint(frame.body, paintedPoint(side.mesh, frame.pose, side.prop.joint, side.prop.point));
      canvas.save();
      canvas.translate(side.position.x, side.position.ground);
      canvas.scale(side.position.direction * side.position.scale, side.position.scale);
      canvas.translate(-FEET.x, -FEET.y);
      drawFizzle(canvas, t - command.atMs, prop, side.fighterId);
      canvas.restore();
    }
  }
}

/** Every effect playing at `t` on the combat clock, each in its attacker's own (mirrored) rig space. */
export function drawBattleFx(canvas: SkCanvas, scene: FxScene, t: number, behind = false) {
  'worklet';
  if (!behind) drawFizzles(canvas, scene, t);
  for (const cue of scene.cues) {
    if (!activeEffect(cue, t, behind) || (!cue.blocked && cue.damage <= 0 && !scene.preview)) continue;
    const side = scene.sides[cue.attacker], { position } = side, ms = t - cue.delayMs, contact = cue.contactMs - cue.delayMs;
    canvas.save();
    canvas.translate(position.x, position.ground);
    canvas.scale(position.direction * position.scale, position.scale);
    canvas.translate(-FEET.x, -FEET.y);
    if (behind) {
      drawArenaResponse(canvas, side.fighterId, cue, ms, cue.targetPoint);
    } else if (cue.move === 'punch' || cue.move === 'kick') {
      drawMeleeFx(canvas, ms, {
        fighter: side.fighterId, move: cue.move, contact, blocked: cue.blocked,
        tip: (at: number) => trailPoint(cue.trail, contact - at),
      });
    } else {
      const stage = attackStage(side, cue, ms);
      // A blocked signature plays up to contact and breaks on the shield.
      if (!cue.blocked || ms < contact) drawBattleSignature(canvas, side.fighterId, ms, stage, cue.move === 'finisher' ? 'full' : 'short');
      if (cue.blocked) shieldBreak(canvas, cue.targetPoint, ms - contact, 70);
    }
    canvas.restore();
  }
}

/** All active moves' effects as one Skia picture per frame; a cached empty picture when the stage is calm. */
export function BattleFx({ scene, elapsed, geometry, behind = false }: {
  scene: FxScene; elapsed: SharedValue<number>; geometry: StageGeometry; behind?: boolean;
}) {
  const bounds = useMemo(() => Skia.XYWHRect(0, 0, geometry.width, geometry.height), [geometry.width, geometry.height]);
  const empty = useMemo(() => createPicture(() => {}, bounds), [bounds]);
  const picture = useDerivedValue(() => {
    const t = elapsed.get();
    return fxBusy(scene, t, behind) ? createPicture(canvas => drawBattleFx(canvas, scene, t, behind), bounds) : empty;
  });
  return <Picture picture={picture} />;
}
